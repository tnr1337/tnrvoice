const express = require('express');
const ejs = require('ejs');
const app = express();
app.set('views', 'views');
app.disable('view cache');
app.engine('ejs', function (path, opts, cb) {
  opts._with = false;
  console.log('engine called with opts._with=', opts._with, 'opts.cache=', opts.cache);
  return ejs.renderFile(path, opts, cb);
});
app.set('view engine', 'ejs');
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
app.render('client-edit', { title:'X', client: {} }, (err, str) => {
  if (err) console.error('FINAL ERR:', err.message);
  else console.log('OK len=' + str.length);
});
