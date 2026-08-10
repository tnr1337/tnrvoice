const ejs = require('ejs');
const path = require('path');
const fs = require('fs');
const tpl = fs.readFileSync(path.join('views','client-edit.ejs'),'utf8');
const fn = ejs.compile(tpl, { filename: path.join('views','client-edit.ejs'), _with:true, compileDebug:true });
// Manual data WITHOUT an include prop
const data = { title: 'X', client: {} };
console.log('include prop in data?', 'include' in data);
try {
  const html = fn(data);
  console.log('OK len=' + html.length);
} catch (e) {
  console.error('ERR:', e.message);
}
// Now add the same data Express would add via app.locals merge
const data2 = { title: 'X', client: {}, settings: { views:['views'], 'view cache': false } };
try {
  const html = fn(data2);
  console.log('OK with settings, len=' + html.length);
} catch (e) {
  console.error('ERR with settings:', e.message);
}
