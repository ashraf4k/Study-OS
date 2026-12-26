const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8');
let count = 0;
for (const match of html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) {
  new vm.Script(match[1], { filename: `index.html inline script ${++count}` });
}
if (!count) throw new Error('No inline scripts found');
console.log(`Checked ${count} inline script(s)`);
