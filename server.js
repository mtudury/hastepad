var http = require('http');
var fs = require('fs');

var uglify = require('uglify-js');
var winston = require('winston');
var connect = require('connect');
var route = require('connect-route');
var connect_st = require('st');
var connect_rate_limit = require('connect-ratelimit');

var DocumentHandler = require('./lib/document_handler');

// Load the configuration and set some defaults
const configPath = process.argv.length <= 2 ? 'config.json' : process.argv[2];
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
config.port = process.env.PORT || config.port || 7777;
config.host = process.env.HOST || config.host || 'localhost';
if (process.env.SHOW_FILE_ICONS !== undefined) {
  config.showFileIcons = process.env.SHOW_FILE_ICONS === 'true';
} else if (process.env.FILE_ICONS !== undefined) {
  config.showFileIcons = process.env.FILE_ICONS === 'true';
} else if (config.showFileIcons === undefined) {
  config.showFileIcons = true;
}

config.baseHref = process.env.BASE_HREF || process.env.BASE_PATH || process.env.BASE_URL || config.baseHref || '/';
if (!config.baseHref.startsWith('/')) {
  config.baseHref = '/' + config.baseHref;
}
if (!config.baseHref.endsWith('/')) {
  config.baseHref = config.baseHref + '/';
}

// Set up the logger
if (config.logging) {
  try {
    winston.remove(winston.transports.Console);
  } catch(e) {
    /* was not present */
  }

  var detail, type;
  for (var i = 0; i < config.logging.length; i++) {
    detail = config.logging[i];
    type = detail.type;
    delete detail.type;
    winston.add(winston.transports[type], detail);
  }
}

// build the store from the config on-demand - so that we don't load it
// for statics
if (!config.storage) {
  config.storage = { type: 'file' };
}
if (!config.storage.type) {
  config.storage.type = 'file';
}

var Store, preferredStore;

if (process.env.REDISTOGO_URL && config.storage.type === 'redis') {
  var redisClient = require('redis-url').connect(process.env.REDISTOGO_URL);
  Store = require('./lib/document_stores/redis');
  preferredStore = new Store(config.storage, redisClient);
}
else {
  Store = require('./lib/document_stores/' + config.storage.type);
  preferredStore = new Store(config.storage);
}

// Compress the static javascript assets
if (config.recompressStaticAssets) {
  var list = fs.readdirSync('./static');
  for (var j = 0; j < list.length; j++) {
    var item = list[j];
    if ((item.indexOf('.js') === item.length - 3) && (item.indexOf('.min.js') === -1)) {
      var dest = item.substring(0, item.length - 3) + '.min' + item.substring(item.length - 3);
      var orig_code = fs.readFileSync('./static/' + item, 'utf8');

      fs.writeFileSync('./static/' + dest, uglify.minify(orig_code).code, 'utf8');
      winston.info('compressed ' + item + ' into ' + dest);
    }
  }
}

// Send the static documents into the preferred store, skipping expirations
var path, data;
for (var name in config.documents) {
  path = config.documents[name];
  data = fs.readFileSync(path, 'utf8');
  winston.info('loading static document', { name: name, path: path });
  if (data) {
    preferredStore.set(name, data, function(cb) {
      winston.debug('loaded static document', { success: cb });
    }, true);
  }
  else {
    winston.warn('failed to load static document', { name: name, path: path });
  }
}

// Pick up a key generator
var pwOptions = config.keyGenerator || {};
pwOptions.type = pwOptions.type || 'random';
var gen = require('./lib/key_generators/' + pwOptions.type);
var keyGenerator = new gen(pwOptions);

// Configure the document handler
var documentHandler = new DocumentHandler({
  store: preferredStore,
  maxLength: config.maxLength,
  keyLength: config.keyLength,
  keyGenerator: keyGenerator,
  keyDefaultExtension: config.keyDefaultExtension
});

var clientconf = JSON.stringify({
  allowList: config.storage.allowList,
  allowDelete: config.storage.allowDelete,
  showFileIcons: config.showFileIcons !== undefined ? config.showFileIcons : true,
  baseHref: config.baseHref
});

var app = connect();

// If baseHref is a subpath (e.g. /hastepad/), strip the prefix from incoming request URLs
if (config.baseHref && config.baseHref !== '/') {
  var prefix = config.baseHref.substring(0, config.baseHref.length - 1);
  app.use(function(request, response, next) {
    if (request.url === prefix) {
      request.url = '/';
    } else if (request.url.indexOf(prefix + '/') === 0) {
      request.url = request.url.substring(prefix.length);
    }
    next();
  });
}

// Rate limit all requests
if (config.rateLimits) {
  config.rateLimits.end = true;
  app.use(connect_rate_limit(config.rateLimits));
}

// API calls for /documents (supporting arbitrary folder depth)
app.use('/documents', function(request, response, next) {
  var urlParts = request.url.split('?');
  var pathPart = urlParts[0];
  if (pathPart.charAt(0) === '/') {
    pathPart = pathPart.substring(1);
  }
  try {
    pathPart = decodeURIComponent(pathPart);
  } catch (e) {
    // ignore malformed URI
  }

  // Listing or posting without a specified key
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

  // Document operations with key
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

// API calls for /raw (supporting arbitrary folder depth)
app.use('/raw', function(request, response, next) {
  var urlParts = request.url.split('?');
  var pathPart = urlParts[0];
  if (pathPart.charAt(0) === '/') {
    pathPart = pathPart.substring(1);
  }
  try {
    pathPart = decodeURIComponent(pathPart);
  } catch (e) {
    // ignore malformed URI
  }

  if (pathPart && (request.method === 'GET' || request.method === 'HEAD')) {
    request.params = { id: pathPart };
    return documentHandler.handleRawGet(request, response, config);
  }

  next();
});

// Static and parameter-less API routes
app.use(route(function(router) {
  // get key
  router.get('/key', function(request, response) {
    return documentHandler.handleGetKey(request, response, config);
  });

  router.get('/env', function(request, response) {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end("var config = " + clientconf +";");
  });
}));

// Otherwise, try to match static files
app.use(connect_st({
  path: __dirname + '/static',
  content: { maxAge: config.staticMaxAge },
  passthrough: true,
  index: false
}));

// Prepare index.html with configured baseHref
var indexHtmlTemplate = fs.readFileSync(__dirname + '/static/index.html', 'utf8');
var indexHtml = indexHtmlTemplate.replace(/<base\s+href="[^"]*"\s*\/?>/i, '<base href="' + config.baseHref + '" />');

// Fallback: any other GET/HEAD request routes back to index.html for client-side SPA routing
app.use(function(request, response, next) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-length': Buffer.byteLength(indexHtml)
    });
    if (request.method === 'HEAD') {
      return response.end();
    }
    return response.end(indexHtml);
  }
  next();
});

http.createServer(app).listen(config.port, config.host);

winston.info('listening on ' + config.host + ':' + config.port);
