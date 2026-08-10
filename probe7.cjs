const ejs = require('ejs');
const path = require('path');
ejs.renderFile(
  path.join('views','client-edit.ejs'),
  { title:'X', client: {}, settings: { views: [path.join('views')], 'view cache': false } },
  { _with:false, compileDebug:true, cache:false, filename: path.join('views','client-edit.ejs') },
  function(err, str) {
    if (err) console.error('ERR:', err.message);
    else console.log('OK len=' + str.length);
  }
);
