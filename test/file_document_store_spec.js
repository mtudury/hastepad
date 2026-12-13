var assert = require('assert');
var fs = require('fs');
var path = require('path');
var FileDocumentStore = require('../lib/document_stores/file');

describe('file_document_store', function() {
  var testPath = path.join(__dirname, 'tmp_data');
  var store = new FileDocumentStore({ path: testPath });

  beforeEach(function(done) {
    fs.rm(testPath, { recursive: true, force: true }, function() {
      fs.mkdir(testPath, { recursive: true }, done);
    });
  });

  afterEach(function(done) {
    fs.rm(testPath, { recursive: true, force: true }, done);
  });

  it('should set and get a file at root', function(done) {
    store.set('doc1.txt', 'hello root', function(success, created) {
      assert.strictEqual(success, true);
      assert.strictEqual(created, true);
      store.get('doc1.txt', function(data) {
        assert.strictEqual(data, 'hello root');
        done();
      });
    });
  });

  it('should implicitly create directories when saving in a subfolder', function(done) {
    store.set('folderA/subB/doc2.txt', 'hello sub', function(success, created) {
      assert.strictEqual(success, true);
      assert.strictEqual(created, true);
      store.get('folderA/subB/doc2.txt', function(data) {
        assert.strictEqual(data, 'hello sub');
        done();
      });
    });
  });

  it('should prevent path traversal attempts', function(done) {
    store.set('../../traversal.txt', 'bad', function(success) {
      assert.strictEqual(success, false);
      store.get('../../traversal.txt', function(data) {
        assert.strictEqual(data, false);
        done();
      });
    });
  });

  it('should list only the specified folder with items and types', function(done) {
    store.set('root.txt', '1', function() {
      store.set('sub/child.txt', '2', function() {
        store.set('sub/sub2/grandchild.txt', '3', function() {
          // List root
          store.list('', function(rootEntries) {
            assert.deepStrictEqual(rootEntries, [
              { name: 'sub', type: 'dir' },
              { name: 'root.txt', type: 'file' }
            ]);

            // List sub
            store.list('sub', function(subEntries) {
              assert.deepStrictEqual(subEntries, [
                { name: 'sub2', type: 'dir' },
                { name: 'child.txt', type: 'file' }
              ]);
              done();
            });
          });
        });
      });
    });
  });

  it('should delete a file but refuse to delete a directory', function(done) {
    store.set('folder/doc.txt', 'content', function() {
      // Trying to delete a directory should fail
      store.delete('folder', function(successDir) {
        assert.strictEqual(successDir, false);

        // Deleting the file should succeed
        store.delete('folder/doc.txt', function(successFile) {
          assert.strictEqual(successFile, true);
          store.get('folder/doc.txt', function(data) {
            assert.strictEqual(data, false);
            done();
          });
        });
      });
    });
  });
});
