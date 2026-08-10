const db = require('../db');

function generateInvoiceNumber(issueDate) {
  const issue = issueDate || new Date().toISOString().slice(0, 10);
  const year = issue.slice(0, 4);
  const cfg = require('../helpers/config').loadConfig();
  const prefix = (cfg.numbering && cfg.numbering.prefix) || 'INV-';
  const useYear = cfg.numbering ? cfg.numbering.useInvoiceYear !== false : true;
  const pad = (cfg.numbering && cfg.numbering.pad) || 3;

  const base = useYear ? `${prefix}${year}-` : `${prefix}`;

  const row = db.prepare(`
    SELECT number FROM invoices
    WHERE number LIKE ? ESCAPE '\\'
    ORDER BY id DESC LIMIT 1
  `).get(`${base}%`.replace(/%/g, '\\%')) ;

  let next = 1;
  if (row && row.number) {
    const tail = row.number.slice(base.length);
    const parsed = parseInt(tail, 10);
    if (!isNaN(parsed)) next = parsed + 1;
  }

  return `${base}${String(next).padStart(pad, '0')}`;
}

module.exports = { generateInvoiceNumber };
