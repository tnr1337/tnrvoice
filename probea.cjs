const express = require('express');
const ejs = require('ejs');
const app = express();
app.set('views', 'views');
app.set('view engine', 'ejs');
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
// Patch compile
const origCompile = ejs.compile;
ejs.compile = function() {
  const args = Array.from(arguments);
  console.log('compile opts:', JSON.stringify(args[1]));
  return origCompile.apply(ejs, args);
};
app.render('client-edit', { title:'X', client: {} }, (err, str) => {
  if (err) console.error('FINAL ERR:', err.message);
  else console.log('OK len=' + str.length);
});
