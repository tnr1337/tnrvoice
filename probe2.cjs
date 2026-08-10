const express = require('express');
const app = express();
app.set('views', 'views');
app.set('view engine', 'ejs');
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
app.render('client-edit', { title:'X', client: {} }, (err, str) => {
  if (err) console.error('FINAL ERR:', err.message);
  else console.log('OK len=' + str.length);
});
