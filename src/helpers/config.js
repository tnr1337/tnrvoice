const path = require('path');
const fs = require('fs');

const CONFIG_PATH = path.join(__dirname, '..', '..', 'config.json');

function loadConfig() {
  let raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1); // strip BOM
  return JSON.parse(raw);
}

function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

const CURRENCY_SYMBOLS = {
  USD: '$', EUR: 'EUR ', GBP: 'GBP ', CAD: 'C$ ', AUD: 'A$ ',
  JPY: 'JPY ', INR: 'INR ', CHF: 'CHF ', SEK: 'SEK ', NOK: 'NOK ',
  DKK: 'DKK ', PLN: 'PLN ', ZAR: 'R ', NZD: 'NZD ', SGD: 'S$ '
};

function currencySymbol(code) {
  return CURRENCY_SYMBOLS[code] || (code + ' ');
}

function formatMoney(amount, code) {
  const sym = currencySymbol(code);
  const n = Number(amount || 0);
  const formatted = n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return sym + formatted;
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00Z');
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: '2-digit', timeZone: 'UTC'
  });
}

function daysBetween(a, b) {
  const ms = new Date(a + 'T00:00:00Z').getTime() - new Date(b + 'T00:00:00Z').getTime();
  return Math.round(ms / 86400000);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = {
  loadConfig, saveConfig,
  currencySymbol, formatMoney, formatDate,
  daysBetween, todayISO
};
