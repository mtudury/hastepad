var assert = require('assert');
var fs = require('fs');
var path = require('path');
var http = require('http');
var connect = require('connect');
var route = require('connect-route');
var { execSync } = require('child_process');

describe('Base href / subpath configuration', function() {

  describe('docker-entrypoint.js environment variables', function() {
    it('should default baseHref to "/" when unset', function() {
      var cleanEnv = Object.assign({}, process.env);
      delete cleanEnv.BASE_HREF;
      delete cleanEnv.BASE_PATH;
      delete cleanEnv.BASE_URL;
      var output = execSync('node ./docker-entrypoint.js', {
        env: cleanEnv,
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.baseHref, '/');
    });

    it('should normalize BASE_HREF="/hastepad" to "/hastepad/"', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { BASE_HREF: '/hastepad' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.baseHref, '/hastepad/');
    });

    it('should normalize BASE_PATH="pad" to "/pad/"', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { BASE_PATH: 'pad' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.baseHref, '/pad/');
    });

    it('should preserve already normalized BASE_HREF="/my/sub/path/"', function() {
      var output = execSync('node ./docker-entrypoint.js', {
        env: Object.assign({}, process.env, { BASE_HREF: '/my/sub/path/' }),
        encoding: 'utf8'
      });
      var conf = JSON.parse(output);
      assert.strictEqual(conf.baseHref, '/my/sub/path/');
    });
  });

  describe('server dynamic base href injection in index.html and /env', function() {
    var server;
    var port;

    before(function(done) {
      var config = {
        baseHref: '/custompad/',
        storage: { allowList: true, allowDelete: true },
        staticMaxAge: 0
      };

      var clientconf = JSON.stringify({
        allowList: config.storage.allowList,
        allowDelete: config.storage.allowDelete,
        showFileIcons: true,
        baseHref: config.baseHref
      });

      var app = connect();

      // Prefix stripping middleware
      if (config.baseHref && config.baseHref !== '/') {
        var prefix = config.baseHref.substring(0, config.baseHref.length - 1);
        app.use(function(req, res, next) {
          if (req.url === prefix) {
            req.url = '/';
          } else if (req.url.indexOf(prefix + '/') === 0) {
            req.url = req.url.substring(prefix.length);
          }
          next();
        });
      }

      app.use(route(function(router) {
        router.get('/env', function(req, res) {
          res.writeHead(200, { 'content-type': 'text/javascript' });
          res.end("var config = " + clientconf + ";");
        });
      }));

      var indexHtmlTemplate = fs.readFileSync(path.join(__dirname, '../static/index.html'), 'utf8');
      var indexHtml = indexHtmlTemplate.replace(/<base\s+href="[^"]*"\s*\/?>/i, '<base href="' + config.baseHref + '" />');

      app.use(function(req, res, next) {
        if (req.method === 'GET' || req.method === 'HEAD') {
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'content-length': Buffer.byteLength(indexHtml)
          });
          return res.end(indexHtml);
        }
        next();
      });

      server = app.listen(0, function() {
        port = server.address().port;
        done();
      });
    });

    after(function(done) {
      if (server) {
        server.close(done);
      } else {
        done();
      }
    });

    it('should serve index.html with <base href="/custompad/" />', function(done) {
      http.get('http://localhost:' + port + '/', function(res) {
        var body = '';
        res.on('data', function(chunk) { body += chunk; });
        res.on('end', function() {
          assert.ok(body.includes('<base href="/custompad/" />'), 'Must include injected base href');
          done();
        });
      });
    });

    it('should serve /env with baseHref configured when accessed under prefix', function(done) {
      http.get('http://localhost:' + port + '/custompad/env', function(res) {
        var body = '';
        res.on('data', function(chunk) { body += chunk; });
        res.on('end', function() {
          assert.ok(body.includes('"baseHref":"/custompad/"'), 'Must expose baseHref in env');
          done();
        });
      });
    });

    it('should route deep paths under subfolder to index.html with custom base href', function(done) {
      http.get('http://localhost:' + port + '/custompad/myfolder/notes.md', function(res) {
        var body = '';
        res.on('data', function(chunk) { body += chunk; });
        res.on('end', function() {
          assert.strictEqual(res.statusCode, 200);
          assert.ok(body.includes('<base href="/custompad/" />'));
          done();
        });
      });
    });
  });

  describe('frontend getCurrentKey() with baseHref', function() {
    var hasteCode;

    before(function() {
      hasteCode = fs.readFileSync(path.join(__dirname, '../static/application.js'), 'utf8');
    });

    function createHasteInstance(baseHref, pathname) {
      var fakeWindow = {
        location: {
          pathname: pathname
        }
      };

      var sandboxFn = new Function('window', '$', 'document', 'config', hasteCode + '; return haste;');
      var HasteClass = sandboxFn(fakeWindow, function() { return { on: function() {}, off: function() {} }; }, {}, { baseHref: baseHref });
      var inst = Object.create(HasteClass.prototype);
      return inst;
    }

    it('should extract correct key when baseHref is "/"', function() {
      var inst = createHasteInstance('/', '/test/test.md');
      assert.strictEqual(inst.getCurrentKey(), 'test/test.md');

      var instRoot = createHasteInstance('/', '/');
      assert.strictEqual(instRoot.getCurrentKey(), null);
    });

    it('should extract correct key when baseHref is "/hastepad/"', function() {
      var inst = createHasteInstance('/hastepad/', '/hastepad/test/test.md');
      assert.strictEqual(inst.getCurrentKey(), 'test/test.md');

      var instRoot = createHasteInstance('/hastepad/', '/hastepad/');
      assert.strictEqual(instRoot.getCurrentKey(), null);

      var instNested = createHasteInstance('/hastepad/', '/hastepad/work/projects/notes.md');
      assert.strictEqual(instNested.getCurrentKey(), 'work/projects/notes.md');
    });

    it('should decode URL-encoded keys with subpath', function() {
      var inst = createHasteInstance('/subpath/', '/subpath/dossier%20secret/mon%20fichier.txt');
      assert.strictEqual(inst.getCurrentKey(), 'dossier secret/mon fichier.txt');
    });
  });

});
