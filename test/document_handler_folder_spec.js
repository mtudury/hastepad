var assert = require('assert');
var DocumentHandler = require('../lib/document_handler');

describe('document_handler folder support', function() {
  var mockStore = {
    data: {},
    get: function(key, cb) {
      cb(this.data[key] || false);
    },
    set: function(key, val, cb) {
      var created = !this.data[key];
      this.data[key] = val;
      cb(true, created);
    },
    delete: function(key, cb) {
      if (this.data[key]) {
        delete this.data[key];
        cb(true);
      } else {
        cb(false);
      }
    },
    list: function(dir, cb) {
      if (typeof dir === 'function') {
        cb = dir;
        dir = '';
      }
      if (dir === 'work') {
        cb([
          { name: 'project', type: 'dir' },
          { name: 'todo.txt', type: 'file' }
        ]);
      } else if (dir === '') {
        cb([
          { name: 'work', type: 'dir' },
          { name: 'readme.md', type: 'file' }
        ]);
      } else {
        cb(false);
      }
    }
  };

  var dh = new DocumentHandler({
    store: mockStore,
    keyGenerator: { createKey: function() { return 'rand123'; } },
    keyDefaultExtension: '.txt'
  });

  var config = {
    documents: {},
    storage: { allowList: true, allowDelete: true }
  };

  it('should retrieve a document in a nested folder', function(done) {
    mockStore.data['work/todo.txt'] = 'my tasks';
    var req = { params: { id: 'work/todo.txt' }, method: 'GET' };
    var res = {
      writeHead: function(status, headers) {
        assert.strictEqual(status, 200);
      },
      end: function(body) {
        var parsed = JSON.parse(body);
        assert.strictEqual(parsed.data, 'my tasks');
        assert.strictEqual(parsed.key, 'work/todo.txt');
        done();
      }
    };
    dh.handleGet(req, res, config);
  });

  it('should reject invalid keys with directory traversal', function(done) {
    var req = { params: { id: 'work/../secret.txt' }, method: 'GET' };
    var res = {
      writeHead: function(status) {
        assert.strictEqual(status, 400);
      },
      end: function(body) {
        var parsed = JSON.parse(body);
        assert.strictEqual(parsed.message, 'Invalid key');
        done();
      }
    };
    dh.handleGet(req, res, config);
  });

  it('should list a specific folder with ?dir=work', function(done) {
    var req = { url: '/documents?dir=work', method: 'GET' };
    var res = {
      writeHead: function(status) {
        assert.strictEqual(status, 200);
      },
      end: function(body) {
        var parsed = JSON.parse(body);
        assert.deepStrictEqual(parsed, [
          { name: 'project', type: 'dir' },
          { name: 'todo.txt', type: 'file' }
        ]);
        done();
      }
    };
    dh.handleList(req, res, config);
  });

  it('should generate a key inside a folder when ?folder=work is requested', function(done) {
    var req = { url: '/key?folder=work', method: 'GET' };
    var res = {
      writeHead: function(status) {
        assert.strictEqual(status, 200);
      },
      end: function(body) {
        assert.strictEqual(body, 'work/rand123.txt');
        done();
      }
    };
    dh.handleGetKey(req, res, config);
  });
});
