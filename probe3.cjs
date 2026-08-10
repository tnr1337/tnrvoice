const express = require('express');
const ejs = require('ejs');
const app = express();
app.set('views', 'views');
app.set('view engine', 'ejs');
// Monkey-patch ejs.renderFile to log what it receives
const orig = ejs.renderFile.bind(ejs);
ejs.renderFile = function() {
  const args = Array.from(arguments);
  const data = args[0];
  const opts = args[1];
  console.log('ejs.renderFile called with:');
  console.log('  args.length:', args.length);
  console.log('  data keys:', data ? Object.keys(data) : 'no data');
  console.log('  data.settings:', data && data.settings ? Object.keys(data.settings) : 'NONE');
  console.log('  opts:', opts ? Object.keys(opts) : 'no opts (will derive from data)');
  return orig.apply(ejs, args);
};
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
app.render('client-edit', { title:'X', client: {} }, (err, str) => {
  if (err) console.error('FINAL ERR:', err.message);
  else console.log('OK len=' + str.length);
});
