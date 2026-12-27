// "npm version" runs this, so the website and the apps can show which version they are.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(root, 'web', 'version.js'), `// Written by "npm version". Don't change it by hand.\nwindow.ROOST_VERSION = '${version}';\n`);
