var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var winston = require('winston');

// For storing in files
// options[type] = file
// options[path] - Where to store

var FileDocumentStore = function(options) {
  this.basePath = options.path || './data';
  this.expire = options.expire;
};

// Generate md5 of a string
FileDocumentStore.md5 = function(str) {
  var md5sum = crypto.createHash('md5');
  md5sum.update(str);
  return md5sum.digest('hex');
};

// Resolve path safely to prevent directory traversal
FileDocumentStore.prototype._resolvePath = function(key) {
  if (typeof key !== 'string') {
    return null;
  }
  var base = path.resolve(this.basePath);
  var target = path.resolve(base, key);
  if (target !== base && !target.startsWith(base + path.sep)) {
    return null;
  }
  return target;
};

// Save data in a file, creating parent directories recursively if needed
FileDocumentStore.prototype.set = function(key, data, callback, skipExpire) {
  try {
    var _this = this;
    var fn = this._resolvePath(key);
    if (!fn) {
      return callback(false);
    }

    var dir = path.dirname(fn);
    fs.mkdir(dir, { recursive: true, mode: 0o700 }, function(err) {
      if (err) {
        return callback(false);
      }
      fs.access(fn, fs.constants.F_OK, function(err) {
        var created = !!err;
        fs.writeFile(fn, data, 'utf8', function(err) {
          if (err) {
            callback(false);
          } else {
            callback(true, created);
            if (_this.expire && !skipExpire) {
              winston.warn('file store cannot set expirations on keys');
            }
          }
        });
      });
    });
  } catch(err) {
    callback(false);
  }
};

// Get data from a file from key
FileDocumentStore.prototype.get = function(key, callback, skipExpire) {
  var _this = this;
  var fn = this._resolvePath(key);
  if (!fn) {
    return callback(false);
  }

  fs.stat(fn, function(err, stats) {
    if (err || !stats.isFile()) {
      return callback(false);
    }
    fs.readFile(fn, 'utf8', function(err, data) {
      if (err) {
        callback(false);
      } else {
        callback(data);
        if (_this.expire && !skipExpire) {
          winston.warn('file store cannot set expirations on keys');
        }
      }
    });
  });
};

// Delete a file from key - prevents deleting directories
FileDocumentStore.prototype.delete = function(key, callback) {
  var fn = this._resolvePath(key);
  if (!fn) {
    return callback(false);
  }

  fs.stat(fn, function(err, stats) {
    if (err) {
      return callback(false);
    }
    if (stats.isDirectory()) {
      winston.warn('attempted to delete a directory', { key: key });
      return callback(false);
    }
    fs.unlink(fn, function(err) {
      if (err) {
        callback(false);
      } else {
        callback(true);
      }
    });
  });
};

// List files and directories in a specific folder (defaults to root)
FileDocumentStore.prototype.list = function(dir, callback) {
  if (typeof dir === 'function') {
    callback = dir;
    dir = '';
  }
  dir = dir || '';

  var targetDir = this._resolvePath(dir);
  if (!targetDir) {
    return callback(false);
  }

  fs.readdir(targetDir, { withFileTypes: true }, function(err, entries) {
    if (err) {
      callback(false);
    } else {
      var result = [];
      for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        if (entry.name.charAt(0) === '.') {
          continue;
        }
        if (entry.isDirectory()) {
          result.push({ name: entry.name, type: 'dir' });
        } else if (entry.isFile()) {
          result.push({ name: entry.name, type: 'file' });
        }
      }
      result.sort(function(a, b) {
        if (a.type !== b.type) {
          return a.type === 'dir' ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
      callback(result);
    }
  });
};

module.exports = FileDocumentStore;
