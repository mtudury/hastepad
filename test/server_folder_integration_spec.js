var assert = require('assert');
var http = require('http');
var fs = require('fs');
var path = require('path');
var connect = require('connect');
var route = require('connect-route');
var connect_st = require('st');

var DocumentHandler = require('../lib/document_handler');
var FileDocumentStore = require('../lib/document_stores/file');
var RandomKeyGenerator = require('../lib/key_generators/random');

describe('server full integration with folders', function() {
  var server;
  var port;
  var testDataDir = path.join(__dirname, 'tmp_server_data');

  before(function(done) {
    fs.rm(testDataDir, { recursive: true, force: true }, function() {
      fs.mkdir(testDataDir, { recursive: true }, function() {
        var store = new FileDocumentStore({ path: testDataDir });
        var keyGenerator = new RandomKeyGenerator({ type: 'random' });
        var documentHandler = new DocumentHandler({
          store: store,
          maxLength: 4000000,
          keyLength: 8,
          keyGenerator: keyGenerator,
          keyDefaultExtension: '.txt'
        });

        var config = {
          storage: { allowList: true, allowDelete: true },
          documents: {},
          staticMaxAge: 0
        };

        var app = connect();

        // /documents API
        app.use('/documents', function(request, response, next) {
          var urlParts = request.url.split('?');
          var pathPart = urlParts[0];
          if (pathPart.charAt(0) === '/') {
            pathPart = pathPart.substring(1);
          }
          try {
            pathPart = decodeURIComponent(pathPart);
          } catch (e) {}

          if (!pathPart) {
            if (request.method === 'GET') {
              return documentHandler.handleList(request, response, config);
            }
            if (request.method === 'POST') {
              request.params = { id: null };
              return documentHandler.handlePost(request, response);
            }
            return next();
          }

          request.params = { id: pathPart };
          if (request.method === 'GET' || request.method === 'HEAD') {
            return documentHandler.handleGet(request, response, config);
          }
          if (request.method === 'POST') {
            return documentHandler.handlePost(request, response);
          }
          if (request.method === 'DELETE') {
            return documentHandler.handleDelete(request, response, config);
          }
          next();
        });

        // /raw API
        app.use('/raw', function(request, response, next) {
          var urlParts = request.url.split('?');
          var pathPart = urlParts[0];
          if (pathPart.charAt(0) === '/') {
            pathPart = pathPart.substring(1);
          }
          try {
            pathPart = decodeURIComponent(pathPart);
          } catch (e) {}

          if (pathPart && (request.method === 'GET' || request.method === 'HEAD')) {
            request.params = { id: pathPart };
            return documentHandler.handleRawGet(request, response, config);
          }
          next();
        });

        // /key API
        app.use(route(function(router) {
          router.get('/key', function(request, response) {
            return documentHandler.handleGetKey(request, response, config);
          });
        }));

        // Static files
        app.use(connect_st({
          path: path.join(__dirname, '../static'),
          content: { maxAge: 0 },
          passthrough: true,
          index: false
        }));

        // SPA Fallback
        app.use(function(request, response, next) {
          if (request.method === 'GET' || request.method === 'HEAD') {
            request.sturl = '/';
          }
          next();
        });

        // Index
        app.use(connect_st({
          path: path.join(__dirname, '../static'),
          content: { maxAge: 0 },
          index: 'index.html'
        }));

        server = app.listen(0, function() {
          port = server.address().port;
          done();
        });
      });
    });
  });

  after(function(done) {
    if (server) {
      server.close(function() {
        fs.rm(testDataDir, { recursive: true, force: true }, done);
      });
    } else {
      done();
    }
  });

  function makeRequest(options, postData, callback) {
    if (typeof postData === 'function') {
      callback = postData;
      postData = null;
    }
    options.host = 'localhost';
    options.port = port;

    var req = http.request(options, function(res) {
      var body = '';
      res.on('data', function(chunk) {
        body += chunk;
      });
      res.on('end', function() {
        callback(null, res, body);
      });
    });

    req.on('error', function(err) {
      callback(err);
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  }

  it('POST /documents/work/projects/notes.md should create document in subfolders', function(done) {
    makeRequest({
      method: 'POST',
      path: '/documents/work/projects/notes.md',
      headers: { 'Content-Type': 'text/plain' }
    }, 'My notes content', function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 201);
      var json = JSON.parse(body);
      assert.strictEqual(json.key, 'work/projects/notes.md');
      done();
    });
  });

  it('GET /documents/work/projects/notes.md should retrieve the created document', function(done) {
    makeRequest({
      method: 'GET',
      path: '/documents/work/projects/notes.md'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      var json = JSON.parse(body);
      assert.strictEqual(json.data, 'My notes content');
      assert.strictEqual(json.key, 'work/projects/notes.md');
      done();
    });
  });

  it('GET /raw/work/projects/notes.md should return raw content', function(done) {
    makeRequest({
      method: 'GET',
      path: '/raw/work/projects/notes.md'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(body, 'My notes content');
      done();
    });
  });

  it('GET /documents?dir=work should list the projects folder', function(done) {
    makeRequest({
      method: 'GET',
      path: '/documents?dir=work'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      var json = JSON.parse(body);
      assert.deepStrictEqual(json, [
        { name: 'projects', type: 'dir' }
      ]);
      done();
    });
  });

  it('GET /documents?dir=work/projects should list notes.md file', function(done) {
    makeRequest({
      method: 'GET',
      path: '/documents?dir=work/projects'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      var json = JSON.parse(body);
      assert.deepStrictEqual(json, [
        { name: 'notes.md', type: 'file' }
      ]);
      done();
    });
  });

  it('GET /key?folder=work/projects should generate a key in that folder', function(done) {
    makeRequest({
      method: 'GET',
      path: '/key?folder=work/projects'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(body.startsWith('work/projects/'), true);
      assert.strictEqual(body.endsWith('.txt'), true);
      done();
    });
  });

  it('DELETE /documents/work should refuse to delete a directory', function(done) {
    makeRequest({
      method: 'DELETE',
      path: '/documents/work'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 404);
      done();
    });
  });

  it('DELETE /documents/work/projects/notes.md should delete the file', function(done) {
    makeRequest({
      method: 'DELETE',
      path: '/documents/work/projects/notes.md'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      done();
    });
  });

  it('GET /work/projects/notes.md should route to SPA index.html', function(done) {
    makeRequest({
      method: 'GET',
      path: '/work/projects/notes.md'
    }, function(err, res, body) {
      assert.ifError(err);
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(body.includes('<title>hastepad</title>'), true);
      done();
    });
  });
});
