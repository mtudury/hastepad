var assert = require('assert');
var fs = require('fs');
var path = require('path');

describe('frontend file icon detection', function() {
  var getFileIconClass;

  before(function() {
    var code = fs.readFileSync(path.join(__dirname, '../static/application.js'), 'utf8');
    var match = code.match(/haste\.prototype\.getFileIconClass\s*=\s*function\s*\([^)]*\)\s*\{[\s\S]*?^\};/m);
    assert.ok(match, 'getFileIconClass must be defined in application.js');
    var funcBody = match[0].replace(/^haste\.prototype\.getFileIconClass\s*=\s*/, '').replace(/;\s*$/, '');
    getFileIconClass = eval('(' + funcBody + ')');
  });

  var cases = [
    { file: 'main.py', expected: 'icon-py' },
    { file: 'module.pyw', expected: 'icon-py' },
    { file: 'README.md', expected: 'icon-md' },
    { file: 'doc.markdown', expected: 'icon-md' },
    { file: 'docker-compose.yaml', expected: 'icon-yaml' },
    { file: 'settings.yml', expected: 'icon-yaml' },
    { file: 'server.js', expected: 'icon-js' },
    { file: 'view.jsx', expected: 'icon-js' },
    { file: 'index.ts', expected: 'icon-ts' },
    { file: 'app.tsx', expected: 'icon-ts' },
    { file: 'data.json', expected: 'icon-json' },
    { file: 'build.sh', expected: 'icon-sh' },
    { file: 'script.bash', expected: 'icon-sh' },
    { file: 'index.html', expected: 'icon-html' },
    { file: 'style.css', expected: 'icon-css' },
    { file: 'schema.sql', expected: 'icon-sql' },
    { file: 'Dockerfile', expected: 'icon-docker' },
    { file: 'notes.txt', expected: 'icon-file' },
    { file: 'plain', expected: 'icon-file' }
  ];

  cases.forEach(function(testCase) {
    it('should map ' + testCase.file + ' to ' + testCase.expected, function() {
      assert.strictEqual(getFileIconClass(testCase.file), testCase.expected);
    });
  });
});
