const express = require('express');
const ejs = require('ejs');
const app = express();
app.set('views', 'views');
app.engine('ejs', function (path, opts, cb) {
  // Force _with=false so locals never shadow the include/escapeFn parameters
  opts._with = false;
  return ejs.renderFile(path, opts, cb);
});
app.set('view engine', 'ejs');
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
app.render('client-edit', { title:'X', client: {} }, (err, str) => {
  if (err) console.error('FINAL ERR:', err.message);
  else console.log('OK len=' + str.length);
});
