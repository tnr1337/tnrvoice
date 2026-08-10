const express = require('express');
const app = express();
app.set('views', 'views');
app.set('view engine', 'ejs');
app.locals.calc = require('./src/helpers/calc');
app.locals.helpers = require('./src/helpers/config');
const orig = app.render.bind(app);
app.render = function(name, opts, cb) {
  console.log('Settings view cache:', app.enabled('view cache'));
  console.log('cache option in opts:', opts.cache);
  console.log('settings in data:', !!opts.settings);
  return orig(name, opts, cb);
};
app.render('client-edit', { title:'X', client: {} }, () => {});
