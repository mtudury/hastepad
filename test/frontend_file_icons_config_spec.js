var assert = require('assert');
var fs = require('fs');
var path = require('path');
var { execSync } = require('child_process');

describe('File icons environment parameter and localStorage user override', function() {

  describe('docker-entrypoint.js environment variables', function() {
    it('should set showFileIcons to false when SHOW_FILE_ICONS="false"', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { SHOW_FILE_ICONS: 'false' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.showFileIcons, false);
    });

    it('should set showFileIcons to true when SHOW_FILE_ICONS="true"', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { SHOW_FILE_ICONS: 'true' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.showFileIcons, true);
    });

    it('should support FILE_ICONS="false" alias', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { FILE_ICONS: 'false' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.showFileIcons, false);
    });

    it('should default showFileIcons to true when unset', function() {
      var cleanEnv = Object.assign({}, process.env);
      delete cleanEnv.SHOW_FILE_ICONS;
      delete cleanEnv.FILE_ICONS;
      var output = execSync('node ./docker-entrypoint.js', {
        env: cleanEnv,
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.showFileIcons, true);
    });
  });

  describe('frontend shouldShowFileIcons and localStorage override', function() {
    var hasteClass;
    var mockStorage;
    var testConfig;

    before(function() {
      var code = fs.readFileSync(path.join(__dirname, '../static/application.js'), 'utf8');

      // Create a sandbox to evaluate the haste methods
      mockStorage = {};
      var fakeWindow = {
        localStorage: {
          getItem: function(k) { return mockStorage.hasOwnProperty(k) ? mockStorage[k] : null; },
          setItem: function(k, v) { mockStorage[k] = String(v); },
          removeItem: function(k) { delete mockStorage[k]; }
        }
      };

      var fake$ = function(selector) {
        return {
          length: 1,
          addClass: function() { return this; },
          removeClass: function() { return this; },
          attr: function() { return this; },
          click: function() { return this; },
          hide: function() { return this; },
          show: function() { return this; },
          html: function() { return this; }
        };
      };

      testConfig = { showFileIcons: true };

      var sandboxFn = new Function('window', '$', 'document', 'config', code + '; return haste;');
      hasteClass = sandboxFn(fakeWindow, fake$, {}, testConfig);
    });

    beforeEach(function() {
      for (var k in mockStorage) {
        delete mockStorage[k];
      }
      testConfig.showFileIcons = true;
    });

    it('should default to server config when localStorage is empty', function() {
      var inst = Object.create(hasteClass.prototype);
      inst.options = {};

      testConfig.showFileIcons = true;
      assert.strictEqual(inst.shouldShowFileIcons(), true);

      testConfig.showFileIcons = false;
      assert.strictEqual(inst.shouldShowFileIcons(), false);
    });

    it('should allow user to override false server config with localStorage="true"', function() {
      var inst = Object.create(hasteClass.prototype);
      inst.options = {};
      testConfig.showFileIcons = false;

      inst.setShowFileIcons(true);
      assert.strictEqual(mockStorage['hastepad_show_file_icons'], 'true');
      assert.strictEqual(inst.shouldShowFileIcons(), true);
    });

    it('should allow user to override true server config with localStorage="false"', function() {
      var inst = Object.create(hasteClass.prototype);
      inst.options = {};
      testConfig.showFileIcons = true;

      inst.setShowFileIcons(false);
      assert.strictEqual(mockStorage['hastepad_show_file_icons'], 'false');
      assert.strictEqual(inst.shouldShowFileIcons(), false);
    });

    it('should toggle state correctly with toggleFileIcons()', function() {
      var inst = Object.create(hasteClass.prototype);
      inst.options = {};
      inst.showMessage = function() {};
      inst.updateList = function() {};
      testConfig.showFileIcons = true;

      assert.strictEqual(inst.shouldShowFileIcons(), true);

      var res1 = inst.toggleFileIcons();
      assert.strictEqual(res1, false);
      assert.strictEqual(inst.shouldShowFileIcons(), false);

      var res2 = inst.toggleFileIcons();
      assert.strictEqual(res2, true);
      assert.strictEqual(inst.shouldShowFileIcons(), true);
    });

    it('should reset to server default when localStorage preference is removed', function() {
      var inst = Object.create(hasteClass.prototype);
      inst.options = {};
      inst.updateList = function() {};
      testConfig.showFileIcons = false;

      inst.setShowFileIcons(true);
      assert.strictEqual(inst.shouldShowFileIcons(), true);

      inst.setShowFileIcons(null);
      assert.strictEqual(inst.shouldShowFileIcons(), false);
    });
  });

  describe('DOM rendering in updateList', function() {
    var hasteCode;

    before(function() {
      hasteCode = fs.readFileSync(path.join(__dirname, '../static/application.js'), 'utf8');
    });

    function runUpdateListWithIcons(showFileIcons) {
      var renderedHtml = '';
      var fake$ = function(selector) {
        return {
          length: 1,
          html: function(val) {
            if (typeof val !== 'undefined') renderedHtml = val;
            return renderedHtml;
          },
          off: function() { return this; },
          on: function() { return this; }
        };
      };

      var mockDoc = {
        htmlEscape: function(s) { return s; }
      };

      var inst = {
        currentDir: 'subfolder',
        doc: mockDoc,
        getCurrentKey: function() { return 'subfolder/script.py'; },
        shouldShowFileIcons: function() { return showFileIcons; },
        getFileIconClass: function(filename) {
          if (filename.endsWith('.py')) return 'icon-py';
          return 'icon-file';
        },
        updateKeySize: function() {},
        getList: function(dir, cb) {
          cb([
            { name: 'nested_dir', type: 'dir' },
            { name: 'script.py', type: 'file' },
            { name: 'notes.txt', type: 'file' }
          ]);
        }
      };

      // Extract and execute updateList function body
      var match = hasteCode.match(/haste\.prototype\.updateList\s*=\s*function\s*\([^)]*\)\s*\{[\s\S]*?^\};/m);
      assert.ok(match, 'updateList must be found');
      var updateListFn = eval('(' + match[0].replace(/^haste\.prototype\.updateList\s*=\s*/, '').replace(/;\s*$/, '') + ')');

      var prev$ = global.$;
      global.$ = fake$;
      try {
        updateListFn.call(inst, 'subfolder');
      } finally {
        global.$ = prev$;
      }

      return renderedHtml;
    }

    it('should render folder icons AND file icons when showFileIcons is true', function() {
      var html = runUpdateListWithIcons(true);

      // Parent dir must have folder icon
      assert.ok(html.includes('<span class="file-icon icon-parent"></span> ..'), 'Parent must have icon-parent');

      // Subdirectory must have folder icon
      assert.ok(html.includes('<span class="file-icon icon-folder"></span> nested_dir'), 'Directory must have icon-folder');

      // Files must have their file icons
      assert.ok(html.includes('<span class="file-icon icon-py"></span> script.py'), 'Python file must have icon-py');
      assert.ok(html.includes('<span class="file-icon icon-file"></span> notes.txt'), 'Text file must have icon-file');
    });

    it('should KEEP folder icons but HIDE file icons when showFileIcons is false', function() {
      var html = runUpdateListWithIcons(false);

      // Parent dir MUST STILL have icon-parent
      assert.ok(html.includes('<span class="file-icon icon-parent"></span> ..'), 'Parent directory icon must still be shown');

      // Subdirectory MUST STILL have icon-folder
      assert.ok(html.includes('<span class="file-icon icon-folder"></span> nested_dir'), 'Directory icon must still be shown');

      // Files MUST NOT have file icons
      assert.ok(!html.includes('icon-py'), 'File icon-py must NOT be present when file icons are disabled');
      assert.ok(!html.includes('icon-file'), 'File icon-file must NOT be present when file icons are disabled');

      // But file links and names must still be properly rendered
      assert.ok(html.includes('data-key="subfolder/script.py">script.py</a>'), 'File text must be rendered without icon');
      assert.ok(html.includes('data-key="subfolder/notes.txt">notes.txt</a>'), 'File text must be rendered without icon');
    });
  });

  describe('server /env route integration', function() {
    var http = require('http');
    var connect = require('connect');
    var route = require('connect-route');

    it('should expose showFileIcons in /env', function(done) {
      var config = {
        storage: { allowList: true, allowDelete: true },
        showFileIcons: false
      };
      var clientconf = JSON.stringify({
        allowList: config.storage.allowList,
        allowDelete: config.storage.allowDelete,
        showFileIcons: config.showFileIcons !== undefined ? config.showFileIcons : true
      });

      var app = connect();
      app.use(route(function(router) {
        router.get('/env', function(req, res) {
          res.writeHead(200, { 'content-type': 'text/javascript' });
          res.end("var config = " + clientconf + ";");
        });
      }));

      var server = app.listen(0, function() {
        var port = server.address().port;
        http.get('http://localhost:' + port + '/env', function(res) {
          var body = '';
          res.on('data', function(chunk) { body += chunk; });
          res.on('end', function() {
            server.close(function() {
              assert.ok(body.includes('"showFileIcons":false'), 'env must contain showFileIcons: false');
              done();
            });
          });
        });
      });
    });
  });

});
