var assert = require('assert');
var fs = require('fs');
var path = require('path');

describe('frontend Quirks Mode and Monaco model lifecycle', function() {

  it('static/index.html must start with <!DOCTYPE html> to prevent Quirks Mode', function() {
    var html = fs.readFileSync(path.join(__dirname, '../static/index.html'), 'utf8');
    var firstLine = html.trim().split('\n')[0].trim().toLowerCase();
    assert.strictEqual(firstLine, '<!doctype html>', 'index.html must declare <!DOCTYPE html>');
  });

  it('static/index.html must not contain malformed closing script tag on link element', function() {
    var html = fs.readFileSync(path.join(__dirname, '../static/index.html'), 'utf8');
    assert.ok(!html.includes('editor.main.css"></script>'), 'editor.main.css should not have </script>');
  });

  it('static/index.html must use absolute asset paths and base href to support deep routes (e.g. /test/test.md)', function() {
    var html = fs.readFileSync(path.join(__dirname, '../static/index.html'), 'utf8');
    assert.ok(html.includes('<base href="/" />'), 'index.html must declare <base href="/" />');
    assert.ok(html.includes('src="/jquery.min.js"'), 'jquery must have absolute path /jquery.min.js');
    assert.ok(html.includes('src="/application.js"'), 'application.js must have absolute path /application.js');
    assert.ok(html.includes('href="/application.css"'), 'application.css must have absolute path /application.css');
    assert.ok(html.includes('src="/env"'), 'env must have absolute path /env');
    assert.ok(html.includes("paths: { vs: '/monaco/vs' }"), 'Monaco paths must be absolute /monaco/vs');
  });

  describe('showEditor model reuse and disposal lifecycle', function() {
    var hasteCode;
    var mockMonaco;
    var mockEditor;
    var modelsCreated;
    var modelsDisposed;
    var hasteInstance;

    beforeEach(function() {
      modelsCreated = {};
      modelsDisposed = {};

      mockEditor = {
        _model: null,
        _options: {},
        getModel: function() {
          return this._model;
        },
        setModel: function(m) {
          this._model = m;
        },
        updateOptions: function(opts) {
          Object.assign(this._options, opts);
        },
        onDidChangeModelContent: function(cb) {
          this._changeCb = cb;
        },
        getValue: function() {
          return this._model ? this._model.value : '';
        }
      };

      mockMonaco = {
        Uri: {
          file: function(p) {
            return {
              path: p,
              toString: function() { return 'file:///' + p; }
            };
          }
        },
        editor: {
          _models: {},
          getModel: function(uri) {
            if (!uri) return null;
            return this._models[uri.toString()] || null;
          },
          createModel: function(value, lang, uri) {
            var uriKey = uri ? uri.toString() : 'inmemory://' + Math.random();
            if (this._models[uriKey]) {
              throw new Error('ModelService: Cannot add model because it already exists!');
            }
            var modelObj = {
              uri: uri,
              uriKey: uriKey,
              value: value,
              isDisposed: false,
              setValue: function(val) {
                this.value = val;
              },
              dispose: function() {
                this.isDisposed = true;
                delete mockMonaco.editor._models[uriKey];
                modelsDisposed[uriKey] = (modelsDisposed[uriKey] || 0) + 1;
              }
            };
            this._models[uriKey] = modelObj;
            modelsCreated[uriKey] = (modelsCreated[uriKey] || 0) + 1;
            return modelObj;
          },
          create: function(domElem, opts) {
            mockEditor._model = opts.model;
            mockEditor._options = opts;
            return mockEditor;
          }
        }
      };

      var code = fs.readFileSync(path.join(__dirname, '../static/application.js'), 'utf8');
      var matchShowEditor = code.match(/haste\.prototype\.showEditor\s*=\s*function\s*\([^)]*\)\s*\{[\s\S]*?^\};/m);
      assert.ok(matchShowEditor, 'showEditor must be found in application.js');

      var matchSetReadOnly = code.match(/haste\.prototype\.setReadOnly\s*=\s*function\s*\([^)]*\)\s*\{[\s\S]*?^\};/m);
      assert.ok(matchSetReadOnly, 'setReadOnly must be found in application.js');

      var matchGetCurrentKey = code.match(/haste\.prototype\.getCurrentKey\s*=\s*function\s*\([^)]*\)\s*\{[\s\S]*?^\};/m);
      assert.ok(matchGetCurrentKey, 'getCurrentKey must be found in application.js');

      hasteInstance = {
        editor: null,
        doc: { data: 'initial content', locked: true },
        updateKeySize: function() {}
      };

      var fnShowEditor = eval('(' + matchShowEditor[0].replace(/^haste\.prototype\.showEditor\s*=\s*/, '').replace(/;\s*$/, '') + ')');
      var fnSetReadOnly = eval('(' + matchSetReadOnly[0].replace(/^haste\.prototype\.setReadOnly\s*=\s*/, '').replace(/;\s*$/, '') + ')');
      var fnGetCurrentKey = eval('(' + matchGetCurrentKey[0].replace(/^haste\.prototype\.getCurrentKey\s*=\s*/, '').replace(/;\s*$/, '') + ')');

      hasteInstance.showEditor = fnShowEditor.bind(hasteInstance);
      hasteInstance.setReadOnly = fnSetReadOnly.bind(hasteInstance);
      hasteInstance.getCurrentKey = fnGetCurrentKey.bind(hasteInstance);
    });

    it('should create initial model and editor on first showEditor call', function() {
      global.monaco = mockMonaco;
      global.document = { getElementById: function() { return {}; } };

      hasteInstance.showEditor('ASMD.md');

      assert.ok(hasteInstance.editor, 'editor should be created');
      assert.strictEqual(hasteInstance.editor.getModel().uri.path, 'ASMD.md');
      assert.strictEqual(hasteInstance.editor.getModel().value, 'initial content');
      assert.strictEqual(modelsCreated['file:///ASMD.md'], 1);
    });

    it('should switch models and dispose old model without ModelService error when switching files', function() {
      global.monaco = mockMonaco;
      global.document = { getElementById: function() { return {}; } };

      // Open ASMD.md
      hasteInstance.showEditor('ASMD.md');
      assert.strictEqual(hasteInstance.editor.getModel().uri.path, 'ASMD.md');

      // Switch to notes.txt
      hasteInstance.doc = { data: 'notes text', locked: false };
      hasteInstance.showEditor('notes.txt');
      assert.strictEqual(hasteInstance.editor.getModel().uri.path, 'notes.txt');
      assert.strictEqual(hasteInstance.editor.getModel().value, 'notes text');
      assert.strictEqual(modelsDisposed['file:///ASMD.md'], 1, 'ASMD.md model should be disposed');

      // Switch back to ASMD.md: must not throw "Cannot add model because it already exists!"
      hasteInstance.doc = { data: 'updated ASMD content', locked: true };
      assert.doesNotThrow(function() {
        hasteInstance.showEditor('ASMD.md');
      }, /Cannot add model because it already exists/);

      assert.strictEqual(hasteInstance.editor.getModel().uri.path, 'ASMD.md');
      assert.strictEqual(hasteInstance.editor.getModel().value, 'updated ASMD content');
      assert.strictEqual(modelsDisposed['file:///notes.txt'], 1, 'notes.txt model should be disposed');
    });

    it('should reuse and update existing model when showEditor is called again for the same key', function() {
      global.monaco = mockMonaco;
      global.document = { getElementById: function() { return {}; } };

      hasteInstance.showEditor('ASMD.md');
      assert.strictEqual(modelsCreated['file:///ASMD.md'], 1);

      hasteInstance.doc = { data: 'reloaded content', locked: true };
      assert.doesNotThrow(function() {
        hasteInstance.showEditor('ASMD.md');
      });

      assert.strictEqual(modelsCreated['file:///ASMD.md'], 1, 'should not create duplicate model');
      assert.strictEqual(hasteInstance.editor.getModel().value, 'reloaded content');
      assert.strictEqual(modelsDisposed['file:///ASMD.md'] || 0, 0, 'should not dispose active model');
    });

    it('getCurrentKey should decode URL-encoded keys and handle root properly', function() {
      global.window = { location: { pathname: '/ASMD.md' } };
      assert.strictEqual(hasteInstance.getCurrentKey(), 'ASMD.md');

      global.window = { location: { pathname: '/work/my%20notes.md' } };
      assert.strictEqual(hasteInstance.getCurrentKey(), 'work/my notes.md');

      global.window = { location: { pathname: '/' } };
      assert.strictEqual(hasteInstance.getCurrentKey(), null);
    });
  });
});
