const ejs = require('ejs');
const path = require('path');
const fs = require('fs');
const tpl = fs.readFileSync(path.join('views','client-edit.ejs'),'utf8');
const fn = ejs.compile(tpl, { filename: path.join('views','client-edit.ejs'), _with:false, compileDebug:true, client:true });
const src = fn.toString();
const lines = src.split(String.fromCharCode(10));
for (let i = 45; i < 60; i++) console.log((i) + ': ' + lines[i]);
