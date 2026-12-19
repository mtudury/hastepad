/* global $, window, document */

///// represents a single document

var haste_document = function() {
  this.locked = false;
};

// Escapes HTML tag characters
haste_document.prototype.htmlEscape = function(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/>/g, '&gt;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
};

haste_document.prototype.getBasePath = function() {
  var base = (typeof config !== 'undefined' && config.baseHref) ? config.baseHref : '/';
  if (!base.endsWith('/')) base += '/';
  return base;
};

// Get this document from the server and lock it here
haste_document.prototype.load = function(key, callback, lang) {
  var _this = this;
  $.ajax(_this.getBasePath() + 'documents/' + key, {
    type: 'get',
    dataType: 'json',
    success: function(res) {
      _this.locked = true;
      _this.key = key;
      _this.data = res.data;
      callback({
        value: res.data,
        key: key
      });
    },
    error: function() {
      callback(false);
    }
  });
};

// Save this document to the server and lock it here
haste_document.prototype.save = function(key, data, callback) {
  if (this.locked) {
    return false;
  }
  this.data = data;
  var _this = this;
  $('.logo').addClass('logo_save');
  window.setTimeout(function() { $('.logo').removeClass('logo_save'); }, 300);
  $.ajax(_this.getBasePath() + 'documents/' + key, {
    type: 'post',
    data: data,
    dataType: 'json',
    contentType: 'text/plain; charset=utf-8',
    success: function(res, statustxt, xhr) {
      _this.key = res.key;
      callback(null, {
        value: res.data,
        key: res.key,
        statusCode: xhr.status
      });
      $('#box1').removeClass('errorsave');
    },
    error: function(res) {
      $('#box1').addClass('errorsave');
      try {
        callback($.parseJSON(res.responseText));
      }
      catch (e) {
        callback({message: 'Something went wrong!'});
      }
    }
  });
};

// Save this document to the server and lock it here
haste_document.prototype.deleteDocument = function(key, callback) {
  if (!this.locked) {
    return false;
  }
  var _this = this;
  $.ajax(_this.getBasePath() + 'documents/' + key, {
    type: 'delete',
    success: function(res) {
      callback(null, res);
    },
    error: function(res) {
      try {
        callback($.parseJSON(res.responseText));
      }
      catch (e) {
        callback({message: 'Something went wrong!'});
      }
    }
  });
};

// get a valid key from server
haste_document.prototype.getkey = function(callback, folder) {
  var url = this.getBasePath() + 'key';
  if (folder) {
    url += '?folder=' + encodeURIComponent(folder);
  }
  $.ajax(url, {
    type: 'get',
    success: function(res) {
      callback(null, res);
    },
    error: function(res) {
      try {
        callback($.parseJSON(res.responseText));
      }
      catch (e) {
        callback({message: 'Something went wrong!'});
      }
    }
  });
};

///// represents the paste application

var haste = function(appName, options) {
  this.appName = appName;
  this.$textarea = $('textarea');
  this.options = options;
  this.currentDir = '';
  this.configureShortcuts();
  this.configureButtons();
  this.showKeys = true;
  // If twitter is disabled, hide the button
  if (!options.twitter) {
    $('#box2 .twitter').hide();
  }
  _this = this;
  $('#toggle-file-icons').click(function (e) {
    e.preventDefault();
    _this.toggleFileIcons();
  });
  this.updateFileIconsButton();
  $('.logo').click(function (e) {
    e.preventDefault();
    if (_this.showKeys) {
      _this.showKeys = false;
      $('#key').css('height', '40px');
      _this.updateKeySize();
    } else {
      _this.showKeys = true;
      $('#key').css('height', 'auto');
      _this.updateKeySize();
    }
  });
};

// Set the page title - include the appName
haste.prototype.setTitle = function(ext) {
  var title = ext ? this.appName + ' - ' + ext : this.appName;
  document.title = title;
};

haste.prototype.updateKeySize = function () {
  if (this.showKeys) {
    $("#container").css("right", $("#key").outerWidth());
  } else {
    $("#container").css("right", '0');
  }
};

// Show a message box
haste.prototype.showMessage = function(msg, cls) {
  var msgBox = $('<li class="'+(cls || 'info')+'">'+msg+'</li>');
  $('#messages').prepend(msgBox);
  setTimeout(function() {
    msgBox.slideUp('fast', function() { $(this).remove(); });
  }, 3000);
};

// Show the light key
haste.prototype.lightKey = function() {
  this.configureKey(['new', 'save']);
};

// Show the full key
haste.prototype.fullKey = function() {
  var keys = ['new', 'duplicate', 'edit', 'raw'];
  if (config.allowDelete) {
    keys.push('delete');
  }
  this.configureKey(keys);
};

// Show all the keys
haste.prototype.allKey = function() {
  var keys = ['new', 'save', 'duplicate', 'edit', 'raw'];
  if (config.allowDelete) {
    keys.push('delete');
  }
  this.configureKey(keys);
};

haste.prototype.setReadOnly = function (ro) {
  if (this.editor)
    this.editor.updateOptions({readOnly: ro});
};

haste.prototype.showEditor = function(key) {
  var _this = this;
  var data = (_this.doc && _this.doc.data) ? _this.doc.data : '';
  var uri = key ? monaco.Uri.file(key) : null;
  var model = uri ? monaco.editor.getModel(uri) : null;

  if (!model) {
    model = monaco.editor.createModel(data, undefined, uri);
  } else {
    model.setValue(data);
  }

  if (!this.editor) {
    this.editor = monaco.editor.create(document.getElementById('container'), {
      model: model,
      automaticLayout: true,
      lineNumbers: 'on',
      roundedSelection: false,
      scrollBeyondLastLine: false,
      readOnly: _this.doc ? _this.doc.locked : false,
      theme: 'vs-dark'
    });
    this.editor.onDidChangeModelContent(function (e) {
      if (_this.doc) {
        if (_this.editor.getValue().replace(/^\s+|\s+$/g, '') !== '')
          _this.doc.changed = true;
      }
    });
    this.updateKeySize();
  } else {
    var oldModel = this.editor.getModel();
    this.editor.setModel(model);
    if (oldModel && oldModel !== model) {
      oldModel.dispose();
    }
    this.setReadOnly(_this.doc ? _this.doc.locked : false);
  }
};

// Set the key up for certain things to be enabled
haste.prototype.configureKey = function(enable) {
  var $this, i = 0;
  $('#box2 .function').each(function() {
    $this = $(this);
    for (i = 0; i < enable.length; i++) {
      if ($this.hasClass(enable[i])) {
        $this.addClass('enabled');
        return true;
      }
    }
    $this.removeClass('enabled');
  });
};

haste.prototype.getBasePath = function() {
  var base = (typeof config !== 'undefined' && config.baseHref) ? config.baseHref : '/';
  if (!base.endsWith('/')) base += '/';
  return base;
};

haste.prototype.getCurrentKey = function () {
  var key = window.location.pathname;
  var base = (this.getBasePath ? this.getBasePath() : ((typeof config !== 'undefined' && config.baseHref) ? config.baseHref : '/'));
  if (!base.endsWith('/')) base += '/';
  if (key.indexOf(base) === 0) {
    key = key.substring(base.length);
  } else if (key.charAt(0) === '/') {
    key = key.substring(1);
  }
  if (!key || key === '/') {
    key = null;
  } else {
    try {
      key = decodeURIComponent(key);
    } catch (e) {}
  }

  return key;
};


// Get this document list from the server for a specific folder
haste.prototype.getList = function(dir, callback) {
  var _this = this;
  if (!config.allowList)
    return;
  if (typeof dir === 'function') {
    callback = dir;
    dir = '';
  }
  dir = dir || '';
  var url = _this.getBasePath() + 'documents';
  if (dir) {
    url += '?dir=' + encodeURIComponent(dir);
  }
  $.ajax(url, {
    type: 'get',
    dataType: 'json',
    success: function(res) {
      callback(res);
    },
    error: function() {
      callback(false);
    }
  });
};

haste.prototype.getDirFromKey = function(key) {
  if (!key) return '';
  var lastSlash = key.lastIndexOf('/');
  if (lastSlash === -1) return '';
  return key.substring(0, lastSlash);
};

// Remove the current document (if there is one)
// and set up for a new one
haste.prototype.newDocument = function(forcenewkey, callback) {
  var _this = this;

  var key = this.getCurrentKey();
  var newdoc = function(k) {
    window.history.pushState(null, _this.appName, _this.getBasePath() + k);
    _this.doc = new haste_document();
    _this.setTitle();
    _this.lightKey();
    _this.showEditor(k);
    _this.editor.focus();
    _this.setReadOnly(false);
    _this.currentDir = _this.getDirFromKey(k);
    _this.updateList(_this.currentDir);
    if (callback) {
      callback(_this.doc);
    }
  };

  if (key && !forcenewkey) {
    if (key.charAt(key.length - 1) === '/') {
      var folder = key.substring(0, key.length - 1);
      _this.currentDir = folder;
      haste_document.prototype.getkey(function (err, generatedKey) {
        newdoc(generatedKey);
      }, folder);
    } else {
      newdoc(key);
    }
  } else {
    haste_document.prototype.getkey(function (err, generatedKey) {
      newdoc(generatedKey);
    }, _this.currentDir);
  }
};

// Load a document and show it
haste.prototype.loadDocument = function(key) {
  var _this = this;
  _this.doc = new haste_document();
  _this.doc.load(key, function(ret) {
    if (ret) {
      _this.showEditor(key);
      _this.editor.setValue(ret.value);
      _this.setTitle(ret.key);
      _this.fullKey();
      _this.setReadOnly(true);
      _this.doc.changed = false;
      _this.currentDir = _this.getDirFromKey(key);
      _this.updateList(_this.currentDir);
    }
    else {
      _this.newDocument();
    }
  });
};

// Duplicate the current document - only if locked
haste.prototype.duplicateDocument = function() {
  var _this = this;
  if (_this.doc.locked) {
    var currentData = _this.doc.data;
    _this.newDocument(true, function () {
      _this.editor.setValue(currentData);
    });
  }
};

// Lock the current document
haste.prototype.lockDocument = function() {
  var _this = this;
  this.doc.save(this.getCurrentKey(), this.editor.getValue(), function(err, ret) {
    if (err) {
      _this.showMessage(err.message, 'error');
    }
    else if (ret) {
      _this.doc.locked = true;
      _this.setReadOnly(true);
      _this.fullKey();
      if (ret.statusCode == 201)
        _this.updateList(_this.currentDir);
    }
  });
};

// UnLock the current document
haste.prototype.unlockDocument = function() {
  var _this = this;
  _this.doc.locked = false;
  _this.setReadOnly(false);
  _this.editor.focus();
  _this.lightKey();
};

haste.prototype.configureButtons = function() {
  var _this = this;
  this.buttons = [
    {
      $where: $('#box2 .save'),
      label: 'Save',
      shortcutDescription: 'control + s',
      shortcut: function(evt) {
        return evt.ctrlKey && (evt.keyCode === 83);
      },
      action: function() {
        if (_this.editor.getValue().replace(/^\s+|\s+$/g, '') !== '') {
          _this.lockDocument();
        }
      }
    },
    {
      $where: $('#box2 .new'),
      label: 'New',
      shortcut: function(evt) {
        return evt.ctrlKey && evt.keyCode === 78;
      },
      shortcutDescription: 'control + n',
      action: function() {
        _this.newDocument(true);
      }
    },
    {
      $where: $('#box2 .duplicate'),
      label: 'Duplicate & Edit',
      shortcut: function(evt) {
        return _this.doc.locked && evt.ctrlKey && evt.keyCode === 68;
      },
      shortcutDescription: 'control + d',
      action: function() {
        _this.duplicateDocument();
      }
    },
    {
      $where: $('#box2 .raw'),
      label: 'Just Text',
      shortcut: function(evt) {
        return evt.ctrlKey && evt.shiftKey && evt.keyCode === 82;
      },
      shortcutDescription: 'control + shift + r',
      action: function() {
        window.location.href = _this.getBasePath() + 'raw/' + _this.doc.key;
      }
    },
    {
      $where: $('#box2 .edit'),
      label: 'Edit',
      shortcut: function(evt) {
        return _this.doc.locked && evt.shiftKey && evt.ctrlKey && evt.keyCode == 84;
      },
      shortcutDescription: 'control + shift + t',
      action: function() {
        _this.unlockDocument();
      }
    },
    {
      $where: $('#box2 .delete'),
      label: 'Delete',
      shortcut: function(evt) {
        return false;
      },
      shortcutDescription: 'none',
      action: function() {
        _this.doc.deleteDocument(_this.getCurrentKey(), function () {
          _this.editor.setValue('');
          _this.showMessage("Deleted");
          _this.updateList(_this.currentDir);
        });
      },
      shown: function() {
        return config.allowDelete;
      }
    }
  ];
  for (var i = 0; i < this.buttons.length; i++) {
    this.configureButton(this.buttons[i]);
  }
};

haste.prototype.configureButton = function(options) {
  if (options.shown && !options.shown()) {
    options.$where.hide();
  }
  // Handle the click action
  options.$where.click(function(evt) {
    evt.preventDefault();
    if (!options.clickDisabled && $(this).hasClass('enabled')) {
      options.action();
    }
  });
  // Show the label
  options.$where.mouseenter(function() {
    $('#box3 .label').text(options.label);
    $('#box3 .shortcut').text(options.shortcutDescription || '');
    $('#box3').show();
    $(this).append($('#pointer').remove().show());
  });
  // Hide the label
  options.$where.mouseleave(function() {
    $('#box3').hide();
    $('#pointer').hide();
  });
};

haste.prototype.getFileIconClass = function(filename) {
  if (!filename) return 'icon-file';
  var lower = filename.toLowerCase();
  var ext = '';
  var dotIndex = lower.lastIndexOf('.');
  if (dotIndex !== -1) {
    ext = lower.substring(dotIndex + 1);
  }

  // Exact name checks
  if (lower === 'dockerfile' || lower.indexOf('dockerfile') !== -1) {
    return 'icon-docker';
  }

  // Extension mappings
  switch (ext) {
    case 'py':
    case 'pyw':
      return 'icon-py';
    case 'md':
    case 'markdown':
      return 'icon-md';
    case 'yaml':
    case 'yml':
      return 'icon-yaml';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'icon-js';
    case 'ts':
    case 'tsx':
      return 'icon-ts';
    case 'json':
      return 'icon-json';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'icon-sh';
    case 'html':
    case 'htm':
      return 'icon-html';
    case 'css':
    case 'scss':
    case 'less':
      return 'icon-css';
    case 'sql':
      return 'icon-sql';
    default:
      return 'icon-file';
  }
};

haste.prototype.shouldShowFileIcons = function() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      var stored = window.localStorage.getItem('hastepad_show_file_icons');
      if (stored === null) {
        stored = window.localStorage.getItem('showFileIcons');
      }
      if (stored !== null) {
        return stored === 'true';
      }
    }
  } catch (e) {
    // ignore storage access errors
  }

  if (this.options && typeof this.options.showFileIcons !== 'undefined') {
    return !!this.options.showFileIcons;
  }

  if (typeof config !== 'undefined' && typeof config.showFileIcons !== 'undefined') {
    return !!config.showFileIcons;
  }

  return true;
};

haste.prototype.setShowFileIcons = function(show) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (show === null || typeof show === 'undefined') {
        window.localStorage.removeItem('hastepad_show_file_icons');
        window.localStorage.removeItem('showFileIcons');
      } else {
        window.localStorage.setItem('hastepad_show_file_icons', show ? 'true' : 'false');
      }
    }
  } catch (e) {
    // ignore storage errors
  }

  this.updateFileIconsButton();
  this.updateList();
};

haste.prototype.toggleFileIcons = function() {
  var nextState = !this.shouldShowFileIcons();
  this.setShowFileIcons(nextState);
  this.showMessage(nextState ? 'File icons enabled' : 'File icons disabled');
  return nextState;
};

haste.prototype.updateFileIconsButton = function() {
  var $btn = $('#toggle-file-icons');
  if ($btn.length) {
    var enabled = this.shouldShowFileIcons();
    if (enabled) {
      $btn.addClass('active').removeClass('disabled');
      $btn.attr('title', 'File icons: on (click to disable)');
    } else {
      $btn.addClass('disabled').removeClass('active');
      $btn.attr('title', 'File icons: off (click to enable)');
    }
  }
};

haste.prototype.updateList = function (dir) {
  var _this = this;
  if (typeof dir === 'undefined') {
    dir = _this.currentDir || '';
  }
  _this.currentDir = dir;

  _this.getList(dir, function (lst) {
    if (lst) {
      var lis = "";

      // If in a sub-folder, display ".." at the top to navigate to parent directory
      if (dir !== '') {
        var parentDir = '';
        var lastSlash = dir.lastIndexOf('/');
        if (lastSlash !== -1) {
          parentDir = dir.substring(0, lastSlash);
        }
        lis += '<li class="item-dir item-parent"><a href="#" data-dir="' + _this.doc.htmlEscape(parentDir) + '"><span class="file-icon icon-parent"></span> ..</a></li>';
      }

      var cnt = 0;
      var currentKey = _this.getCurrentKey();
      var showFileIcons = _this.shouldShowFileIcons();
      var basePath = _this.getBasePath ? _this.getBasePath() : '/';

      lst.forEach(function (item) {
        if (cnt < 150) {
          var name = typeof item === 'string' ? item : item.name;
          var type = (typeof item === 'object' && item.type) ? item.type : 'file';

          if (type === 'dir') {
            var targetDir = dir ? dir + '/' + name : name;
            lis += '<li class="item-dir"><a href="#" data-dir="' + _this.doc.htmlEscape(targetDir) + '"><span class="file-icon icon-folder"></span> ' + _this.doc.htmlEscape(name) + '</a></li>';
          } else {
            var fullKey = dir ? dir + '/' + name : name;
            var isActive = (currentKey === fullKey) ? ' active' : '';
            var iconClass = _this.getFileIconClass(name);
            var iconHtml = showFileIcons ? '<span class="file-icon ' + iconClass + '"></span> ' : '';
            lis += '<li class="item-file' + isActive + '"><a href="' + basePath + encodeURI(fullKey) + '" data-key="' + _this.doc.htmlEscape(fullKey) + '">' + iconHtml + _this.doc.htmlEscape(name) + '</a></li>';
          }
          cnt++;
        }
      });

      $('#list').html(lis);

      // Folder navigation: clicking a folder or ".." reloads list for that folder without altering the editor
      $('#list .item-dir a').off('click').on('click', function (e) {
        e.preventDefault();
        var targetDir = $(this).attr('data-dir');
        _this.updateList(targetDir);
      });

      // File navigation: clicking a file loads it into the editor
      $('#list .item-file a').off('click').on('click', function (e) {
        e.preventDefault();
        var targetKey = $(this).attr('data-key');
        if (targetKey !== _this.getCurrentKey()) {
          window.history.pushState(null, _this.appName, basePath + encodeURI(targetKey));
          _this.loadDocument(targetKey);
        }
      });

      _this.updateKeySize();
    }
  });
};

// Configure keyboard shortcuts for the textarea
haste.prototype.configureShortcuts = function() {
  var _this = this;
  $(document.body).keydown(function(evt) {
    var button;
    for (var i = 0 ; i < _this.buttons.length; i++) {
      button = _this.buttons[i];
      if (button.shortcut && button.shortcut(evt)) {
        evt.preventDefault();
        button.action();
        return;
      }
    }
  });
};

haste.prototype.autosave = function() {
  var _this = this;
  var cycle = function () {
    if ((_this.doc)&&(!_this.doc.locked)&&(_this.doc.changed)) {
      _this.doc.save(_this.getCurrentKey(), _this.editor.getValue(), function (err, data) {
        if (err) {
          if (err.message) {
            _this.showMessage("Error "+err.message);
          } else {
            _this.showMessage("Error "+err);
          }
        } else {
          if (data.statusCode == 201)
            _this.updateList(_this.currentDir);
        }
      });
      _this.doc.changed = false;
    }
    window.setTimeout(cycle, 5000);
  };

  window.setTimeout(cycle, 5000);
};

///// Tab behavior in the textarea - 2 spaces per tab
$(function() {

  $('textarea').keydown(function(evt) {
    if (evt.keyCode === 9) {
      evt.preventDefault();
      var myValue = '  ';
      // http://stackoverflow.com/questions/946534/insert-text-into-textarea-with-jquery
      // For browsers like Internet Explorer
      if (document.selection) {
        this.focus();
        var sel = document.selection.createRange();
        sel.text = myValue;
        this.focus();
      }
      // Mozilla and Webkit
      else if (this.selectionStart || this.selectionStart == '0') {
        var startPos = this.selectionStart;
        var endPos = this.selectionEnd;
        var scrollTop = this.scrollTop;
        this.value = this.value.substring(0, startPos) + myValue +
          this.value.substring(endPos,this.value.length);
        this.focus();
        this.selectionStart = startPos + myValue.length;
        this.selectionEnd = startPos + myValue.length;
        this.scrollTop = scrollTop;
      }
      else {
        this.value += myValue;
        this.focus();
      }
    }
  });

});
