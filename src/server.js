require('dotenv').config();
const path = require('path');
const express = require('express');
const morgan = require('morgan');
const db = require('./db');
const cfg = require('./helpers/config');
const numbering = require('./helpers/numbering');
const calc = require('./helpers/calc');
const { renderInvoicePdf } = require('./pdf');
const { sendInvoiceMail } = require('./mailer');
const { createPaymentLink } = require('./stripe');
const { backup } = require('./backup');

const PORT = parseInt(process.env.PORT || '4840', 10);
const HOST = '127.0.0.1'; // localhost only, never 0.0.0.0

const app = express();
app.disable('x-powered-by');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(morgan('tiny'));

app.locals.helpers = cfg;
app.locals.config = cfg.loadConfig();
app.locals.calc = require('./helpers/calc');

// ----- static brand assets (logo) -----
app.use('/brand', express.static(path.join(__dirname, '..', 'brand')));
app.use('/public', express.static(path.join(__dirname, '..', 'public')));

// ----- shared query helpers -----
function getClient(id) {
  return db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
}

function getInvoiceLines(invoiceId) {
  return db.prepare(
    'SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY sort_order, id'
  ).all(invoiceId);
}

function getInvoiceWithClient(id) {
  const inv = db.prepare(`
    SELECT i.*, c.name AS client_name, c.email AS client_email,
           c.address AS client_address, c.currency AS client_currency,
           c.default_rate AS client_default_rate
    FROM invoices i
    JOIN clients c ON c.id = i.client_id
    WHERE i.id = ?
  `).get(id);
  if (!inv) return null;
  const lines = getInvoiceLines(inv.id);
  const totals = calc.computeInvoice(lines);
  return { ...inv, lines, totals };
}

// ----- navigation -----
app.get('/', (req, res) => res.redirect('/dashboard'));

// ----- dashboard: unpaid invoices with days outstanding -----
app.get('/dashboard', (req, res) => {
  const today = cfg.todayISO();
  const rows = db.prepare(`
    SELECT i.id, i.number, i.status, i.issue_date, i.due_date, i.sent_at,
           c.name AS client_name, c.currency
    FROM invoices i
    JOIN clients c ON c.id = i.client_id
    WHERE i.status IN ('draft','sent')
    ORDER BY i.due_date ASC
  `).all();

  const invoices = rows.map(r => {
    const lines = getInvoiceLines(r.id);
    const totals = calc.computeInvoice(lines);
    const daysOutstanding = r.status === 'sent' && r.sent_at
      ? cfg.daysBetween(today, r.sent_at.slice(0, 10))
      : (r.sent_at ? cfg.daysBetween(today, r.sent_at.slice(0, 10)) : 0);
    const overdue = r.status === 'sent' && r.due_date < today;
    const daysPastDue = overdue ? cfg.daysBetween(today, r.due_date) : 0;
    return { ...r, totals, daysOutstanding, overdue, daysPastDue };
  });

  const totalOutstanding = invoices.reduce((s, i) => s + i.totals.total, 0);

  res.render('dashboard', {
    title: 'Dashboard', invoices, today,
    totalOutstanding, helpers: cfg
  });
});

// ----- clients -----
app.get('/clients', (req, res) => {
  const clients = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM invoices i WHERE i.client_id = c.id) AS invoice_count
    FROM clients c ORDER BY c.name
  `).all();
  res.render('clients', { title: 'Clients', clients, helpers: cfg });
});

app.get('/clients/new', (req, res) => {
  res.render('client-edit', { title: 'New Client', clientModel: {}, helpers: cfg });
});

app.post('/clients', (req, res) => {
  const { name, email, address, currency, default_rate } = req.body;
  if (!name || !email) {
    return res.status(400).render('client-edit', {
      title: 'New Client', client: req.body, error: 'Name and email are required', helpers: cfg
    });
  }
  const info = db.prepare(`
    INSERT INTO clients (name, email, address, currency, default_rate)
    VALUES (?,?,?,?,?)
  `).run(name, email, address || '', currency || 'USD', Number(default_rate) || 0);
  res.redirect('/clients');
});

app.get('/clients/:id/edit', (req, res) => {
  const client = getClient(req.params.id);
  if (!client) return res.status(404).send('Client not found');
  res.render('client-edit', { title: 'Edit Client', clientModel: client, helpers: cfg });
});

app.post('/clients/:id', (req, res) => {
  const id = req.params.id;
  const { name, email, address, currency, default_rate } = req.body;
  db.prepare(`
    UPDATE clients SET name=?, email=?, address=?, currency=?, default_rate=?
    WHERE id=?
  `).run(name, email, address || '', currency || 'USD', Number(default_rate) || 0, id);
  res.redirect('/clients');
});

app.post('/clients/:id/delete', (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM invoices WHERE client_id=?').get(req.params.id).n;
  if (count > 0) {
    return res.status(400).send('Cannot delete a client with existing invoices.');
  }
  db.prepare('DELETE FROM clients WHERE id=?').run(req.params.id);
  res.redirect('/clients');
});

// ----- invoices list -----
app.get('/invoices', (req, res) => {
  const rows = db.prepare(`
    SELECT i.*, c.name AS client_name, c.currency
    FROM invoices i
    JOIN clients c ON c.id = i.client_id
    ORDER BY i.id DESC
  `).all();
  const invoices = rows.map(r => {
    const lines = getInvoiceLines(r.id);
    return { ...r, totals: calc.computeInvoice(lines) };
  });
  res.render('invoices', { title: 'Invoices', invoices, helpers: cfg });
});

app.get('/invoices/new', (req, res) => {
  const clients = db.prepare('SELECT id, name, currency, default_rate FROM clients ORDER BY name').all();
  if (clients.length === 0) {
    return res.redirect('/clients/new');
  }
  const proposedNumber = numbering.generateInvoiceNumber(cfg.todayISO());
  res.render('invoice-edit', {
    title: 'New Invoice',
    invoice: null,
    clients,
    proposedNumber,
    helpers: cfg
  });
});

app.post('/invoices', (req, res) => {
  const {
    client_id, issue_date, due_date, notes,
    stripe_payment_link, lines
  } = req.body;

  if (!client_id || !issue_date || !due_date) {
    return res.status(400).send('client, issue_date, and due_date are required');
  }

  const number = numbering.generateInvoiceNumber(issue_date);
  const client = getClient(client_id);

  const info = db.prepare(`
    INSERT INTO invoices (number, client_id, issue_date, due_date, notes, stripe_payment_link)
    VALUES (?,?,?,?,?,?)
  `).run(number, client_id, issue_date, due_date, notes || '',
        stripe_payment_link || '');

  const invoiceId = info.lastInsertRowid;

  // lines come as parallel arrays from the form
  const desc = lines?.description || [];
  const qty = lines?.qty || [];
  const unit = lines?.unit_price || [];
  const tax = lines?.tax_percent || [];

  const stmt = db.prepare(`
    INSERT INTO invoice_lines (invoice_id, description, qty, unit_price, tax_percent, sort_order)
    VALUES (?,?,?,?,?,?)
  `);
  const max = Math.max(desc.length, qty.length, unit.length, tax.length);
  let order = 0;
  for (let i = 0; i < max; i++) {
    const d = (desc[i] || '').trim();
    if (!d && !qty[i] && !unit[i]) continue;
    stmt.run(invoiceId, d, Number(qty[i]) || 0, Number(unit[i]) || 0,
             Number(tax[i]) || 0, order++);
  }

  res.redirect(`/invoices/${invoiceId}`);
});

app.get('/invoices/:id', (req, res) => {
  const invoice = getInvoiceWithClient(req.params.id);
  if (!invoice) return res.status(404).send('Invoice not found');
  res.render('invoice-view', {
    title: `Invoice ${invoice.number}`,
    invoice, helpers: cfg
  });
});

app.get('/invoices/:id/edit', (req, res) => {
  const invoice = getInvoiceWithClient(req.params.id);
  if (!invoice) return res.status(404).send('Invoice not found');
  const clients = db.prepare('SELECT id, name, currency, default_rate FROM clients ORDER BY name').all();
  res.render('invoice-edit', {
    title: `Edit Invoice ${invoice.number}`,
    invoice, clients,
    proposedNumber: invoice.number,
    helpers: cfg
  });
});

app.post('/invoices/:id', (req, res) => {
  const id = req.params.id;
  const invoice = getInvoiceWithClient(id);
  if (!invoice) return res.status(404).send('Invoice not found');
  if (invoice.status === 'sent') {
    return res.status(400).send('Cannot edit an invoice that has already been sent. Mark it paid or void first.');
  }

  const { client_id, issue_date, due_date, notes, stripe_payment_link, lines } = req.body;

  db.prepare(`
    UPDATE invoices
    SET client_id=?, issue_date=?, due_date=?, notes=?, stripe_payment_link=?
    WHERE id=?
  `).run(client_id, issue_date, due_date, notes || '',
        stripe_payment_link || '', id);

  db.prepare('DELETE FROM invoice_lines WHERE invoice_id=?').run(id);

  const desc = lines?.description || [];
  const qty = lines?.qty || [];
  const unit = lines?.unit_price || [];
  const tax = lines?.tax_percent || [];

  const stmt = db.prepare(`
    INSERT INTO invoice_lines (invoice_id, description, qty, unit_price, tax_percent, sort_order)
    VALUES (?,?,?,?,?,?)
  `);
  const max = Math.max(desc.length, qty.length, unit.length, tax.length);
  let order = 0;
  for (let i = 0; i < max; i++) {
    const d = (desc[i] || '').trim();
    if (!d && !qty[i] && !unit[i]) continue;
    stmt.run(id, d, Number(qty[i]) || 0, Number(unit[i]) || 0,
             Number(tax[i]) || 0, order++);
  }

  res.redirect(`/invoices/${id}`);
});

// generate Stripe payment link for an invoice (drafts allowed)
app.post('/invoices/:id/stripe-link', async (req, res) => {
  const inv = getInvoiceWithClient(req.params.id);
  if (!inv) return res.status(404).send('Invoice not found');
  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(400).send('Stripe not configured. Set STRIPE_SECRET_KEY in .env.');
  }
  const url = await createPaymentLink({
    amount: inv.totals.total,
    currency: inv.client_currency,
    invoiceNumber: inv.number
  });
  if (url) {
    db.prepare('UPDATE invoices SET stripe_payment_link=? WHERE id=?').run(url, inv.id);
  }
  res.redirect(`/invoices/${inv.id}`);
});

// mark invoice paid
app.post('/invoices/:id/mark-paid', (req, res) => {
  db.prepare(`
    UPDATE invoices SET status='paid', paid_at=datetime('now')
    WHERE id=? AND status != 'draft'
  `).run(req.params.id);
  res.redirect(req.get('Referrer') || `/invoices/${req.params.id}`);
});

// mark invoice unpaid (revert to sent)
app.post('/invoices/:id/mark-unpaid', (req, res) => {
  db.prepare(`
    UPDATE invoices SET status='sent', paid_at=NULL
    WHERE id=? AND status='paid'
  `).run(req.params.id);
  res.redirect(req.get('Referrer') || `/invoices/${req.params.id}`);
});

// preview / download PDF (drafts included)
app.get('/invoices/:id/pdf', async (req, res) => {
  const inv = getInvoiceWithClient(req.params.id);
  if (!inv) return res.status(404).send('Invoice not found');
  try {
    const pdf = await renderInvoicePdf(inv, app.locals.config);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${inv.number}.pdf"`);
    res.end(pdf);
  } catch (err) {
    console.error('PDF error:', err);
    res.status(500).send('Failed to generate PDF: ' + err.message);
  }
});

// send invoice: generate PDF, email it, set status to sent
app.post('/invoices/:id/send', async (req, res) => {
  const inv = getInvoiceWithClient(req.params.id);
  if (!inv) return res.status(404).send('Invoice not found');

  try {
    const pdf = await renderInvoicePdf(inv, app.locals.config);

    const stripeLine = inv.stripe_payment_link
      ? `\n\nPay online: ${inv.stripe_payment_link}`
      : '';

    const text = `Hello ${inv.client_name},

Please find invoice ${inv.number} attached.

Amount due: ${cfg.formatMoney(inv.totals.total, inv.client_currency)}
Due date: ${cfg.formatDate(inv.due_date)}

${app.locals.config.paymentTerms}${stripeLine}

Bank details:
${bankBlock(app.locals.config)}

Thank you,
${app.locals.config.business.name}
${app.locals.config.business.email}
`;

    const html = `<p>Hello ${escapeHtml(inv.client_name)},</p>
<p>Please find invoice <strong>${escapeHtml(inv.number)}</strong> attached.</p>
<p>Amount due: <strong>${escapeHtml(cfg.formatMoney(inv.totals.total, inv.client_currency))}</strong><br>
Due date: ${escapeHtml(cfg.formatDate(inv.due_date))}</p>
<p>${escapeHtml(app.locals.config.paymentTerms)}</p>
${inv.stripe_payment_link ? `<p><a href="${escapeHtml(inv.stripe_payment_link)}">Pay online with Stripe</a></p>` : ''}
<h4>Bank details</h4>
<pre>${escapeHtml(bankBlock(app.locals.config))}</pre>
<p>Thank you,<br>${escapeHtml(app.locals.config.business.name)}<br>${escapeHtml(app.locals.config.business.email)}</p>`;

    await sendInvoiceMail({
      to: inv.client_email,
      subject: `Invoice ${inv.number} from ${app.locals.config.business.name}`,
      text,
      html,
      attachment: { filename: `${inv.number}.pdf`, content: pdf }
    });

    db.prepare(`
      UPDATE invoices SET status='sent', sent_at=datetime('now')
      WHERE id=?
    `).run(inv.id);

    res.redirect(`/invoices/${inv.id}`);
  } catch (err) {
    console.error('Send failed:', err);
    res.status(500).send('Failed to send invoice: ' + err.message);
  }
});

app.post('/invoices/:id/delete', (req, res) => {
  const inv = getInvoiceWithClient(req.params.id);
  if (!inv) return res.status(404).send('Invoice not found');
  if (inv.status === 'paid') {
    return res.status(400).send('Cannot delete a paid invoice.');
  }
  db.prepare('DELETE FROM invoices WHERE id=?').run(req.params.id);
  res.redirect('/invoices');
});

// ---- config edit (logo, payment terms, bank details) ----
app.get('/settings', (req, res) => {
  res.render('settings', { title: 'Settings', config: app.locals.config, helpers: cfg, saved: false });
});

app.post('/settings', (req, res) => {
  const current = app.locals.config;
  const b = req.body;
  const next = {
    ...current,
    business: {
      ...current.business,
      name: b.business_name || current.business.name,
      email: b.business_email || current.business.email,
      phone: b.business_phone || current.business.phone,
      address: b.business_address || current.business.address,
      logoUrl: b.business_logoUrl !== undefined ? b.business_logoUrl : current.business.logoUrl
    },
    paymentTerms: b.paymentTerms || current.paymentTerms,
    bankDetails: {
      bank: b.bank_bank !== undefined ? b.bank_bank : current.bankDetails.bank,
      accountName: b.bank_accountName !== undefined ? b.bank_accountName : current.bankDetails.accountName,
      accountNumber: b.bank_accountNumber !== undefined ? b.bank_accountNumber : current.bankDetails.accountNumber,
      routing: b.bank_routing !== undefined ? b.bank_routing : current.bankDetails.routing,
      iban: b.bank_iban !== undefined ? b.bank_iban : current.bankDetails.iban,
      swift: b.bank_swift !== undefined ? b.bank_swift : current.bankDetails.swift
    },
    currencyDefaults: {
      symbol: b.currency_symbol !== undefined ? b.currency_symbol : current.currencyDefaults.symbol,
      code: b.currency_code !== undefined ? b.currency_code : current.currencyDefaults.code
    },
    numbering: current.numbering
  };
  cfg.saveConfig(next);
  app.locals.config = next;
  res.render('settings', { title: 'Settings', config: next, helpers: cfg, saved: true });
});

// ---- nightly backup endpoint (also usable via cron / npm run backup) ----
app.post('/admin/backup', (req, res) => {
  try {
    backup();
    res.send('Backup complete.');
  } catch (err) {
    res.status(500).send('Backup failed: ' + err.message);
  }
});

// ----- scheduling nightly backup -----
const BACKUP_HOUR = 3; // 03:00 local
function scheduleBackup() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(BACKUP_HOUR, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  const ms = next - now;
  setTimeout(() => {
    try { backup(); } catch (e) { console.error('Scheduled backup failed:', e); }
    setInterval(() => {
      try { backup(); } catch (e) { console.error('Scheduled backup failed:', e); }
    }, 24 * 60 * 60 * 1000);
  }, ms);
  console.log(`Nightly backup scheduled for ${next.toISOString()}`);
}

// ----- helpers -----
function bankBlock(config) {
  const b = config.bankDetails || {};
  const parts = [];
  if (b.accountName) parts.push(`Account name: ${b.accountName}`);
  if (b.bank) parts.push(`Bank: ${b.bank}`);
  if (b.accountNumber) parts.push(`Account number: ${b.accountNumber}`);
  if (b.routing) parts.push(`Routing: ${b.routing}`);
  if (b.iban) parts.push(`IBAN: ${b.iban}`);
  if (b.swift) parts.push(`SWIFT/BIC: ${b.swift}`);
  return parts.join('\n');
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.use((req, res) => res.status(404).send('Not found'));

const server = app.listen(PORT, HOST, () => {
  console.log(`tnrvoice running on http://${HOST}:${PORT}`);
  scheduleBackup();
});

server.on('error', err => {
  console.error('Server error:', err);
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log('\nShutting down...');
  server.close(() => process.exit(0));
});

module.exports = app;
