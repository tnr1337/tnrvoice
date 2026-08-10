const ejs = require('ejs');
const path = require('path');
const fs = require('fs');
const tpl = fs.readFileSync(path.join('views','_head.ejs'),'utf8');
const fn = ejs.compile(tpl, { filename: path.join('views','_head.ejs'), _with:false, compileDebug:true, client:true });
console.log(fn.toString().split(String.fromCharCode(10)).slice(40, 55).join(String.fromCharCode(10)));
