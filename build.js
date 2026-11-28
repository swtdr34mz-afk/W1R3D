// Baut src/ zu einer einzigen Datei index.html (für GitHub Pages und zum Teilen).
// Aufruf: node build.js
const fs = require('fs');
const path = require('path');
const src = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');

let html = src('index.template.html');
html = html.replace('<!--STYLE-->', () => `<style>\n${src('style.css')}\n</style>`);
const scripts = ['i18n.js', 'devices.js', 'engine.js', 'wizard.js', 'render.js', 'app.js'].map(f => `<script>\n${src(f)}\n</script>`).join('\n');
html = html.replace('<!--SCRIPTS-->', () => scripts);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('index.html gebaut:', (html.length / 1024).toFixed(0), 'KB');
