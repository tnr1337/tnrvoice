# tnrvoice

A small, single-operator invoicing app. Tracks clients and invoices with line
items, renders a clean PDF per invoice, emails it over SMTP, tracks draft /
sent / paid status, and shows a dashboard of unpaid invoices with days
outstanding. Backs up the SQLite database nightly and keeps the last 30.

Runs on **localhost only**. There is no client portal, no user accounts, and
no telemetry.

---

## Why this instead of Invoice Ninja?

[Invoice Ninja](https://invoiceninja.com/) is open source (AGPL) and
self-hostable — it is a full invoicing *platform* with quotes, expenses,
recurring billing, multi-user, client portal, payment reconciliation, and a
mobile/web app. If you need any of that, host Invoice Ninja.

**tnrvoice** is the lighter option for one person who just needs to send
invoices and mark them paid when the money arrives. It is a few hundred lines
of server-rendered Express + SQLite, easy to audit, easy to back up, easy to
delete.

---

## Stack

- Node.js + Express
- better-sqlite3 (single file database at `data/invoice.db`)
- EJS server-rendered pages
- Puppeteer for PDF generation from an HTML template
- nodemailer for SMTP email
- Stripe (optional) for per-invoice payment links

Admin UI: <http://localhost:4840>

---

## Install

```bash
npm install
cp .env.example .env      # then edit with your SMTP creds
node src/server.js
```

Open <http://localhost:4840>.

The first time you visit it, the database will be created automatically under
`data/`.

### Dependencies that download binaries

- `puppeteer` downloads a Chromium build on install (~300 MB). If you already
  have Chrome/Chromium, you can set `PUPPETEER_SKIP_DOWNLOAD=true` and point
  the launch config in `src/pdf.js` at your system Chrome.
- `better-sqlite3` compiles a native binding; needs build tools available.

---

## Configuration: `.env`

Copy `.env.example` to `.env` and fill in:

| Key | Required | Description |
| --- | --- | --- |
| `SMTP_HOST` | yes | SMTP server hostname (e.g. `smtp.fastmail.com`). |
| `SMTP_PORT` | yes | SMTP port (typically `587` for STARTTLS, `465` for implicit TLS). |
| `SMTP_SECURE` | no | `true` for implicit TLS (port 465), `false` otherwise. Default `false`. |
| `SMTP_USER` | no | SMTP username. Leave blank if the server does not require auth. |
| `SMTP_PASS` | no | SMTP password / app password. |
| `MAIL_FROM` | yes | `From` header on outgoing invoice emails, e.g. `"Billing <you@example.com>"`. |
| `STRIPE_SECRET_KEY` | no | Stripe secret key. When set, you can click **Generate Stripe link** on an invoice to create a one-time Stripe Checkout payment link for the outstanding amount. When blank, Stripe is disabled everywhere. |
| `APP_BASE_URL` | no | Base URL used only by Stripe's `success_url` / `cancel_url`. Defaults to `http://localhost:4840`. |
| `PORT` | no | Override the listen port. Default `4840`. The host is always `127.0.0.1`. |

### Secrets handling

`.env` is in `.gitignore`. Do not commit it. The `.env.example` contains only
placeholder values.

---

## Configuration: `config.json`

This is the editable, non-secret business config. It holds your logo path,
payment terms, bank details, and invoice numbering rules. You can edit it from
the UI at <http://localhost:4840/settings> or by editing `config.json` and
restarting.

```json
{
  "business": {
    "name": "Your Name LLC",
    "email": "you@example.com",
    "phone": "+1-555-0100",
    "address": "...",
    "logoUrl": "/brand/logo.png",
    "logoDataUri": ""
  },
  "paymentTerms": "Net 14. Payment due within 14 days of the invoice date.",
  "bankDetails": {
    "bank": "Example Bank",
    "accountName": "Your Name LLC",
    "accountNumber": "...",
    "routing": "...",
    "iban": "",
    "swift": ""
  },
  "currencyDefaults": { "symbol": "$", "code": "USD" },
  "numbering": { "prefix": "INV-", "useInvoiceYear": true, "pad": 3 }
}
```

### Logo

Place a file in `brand/` (for example `brand/logo.png`) and set
`business.logoUrl` to `/brand/logo.png` — it will appear in the admin UI.

For the **PDF**, Puppeteer runs headless and cannot reliably fetch a localhost
URL, so the most robust option is a base64 data URI. Encode your logo:

```bash
node -e "const fs=require('fs');const b=fs.readFileSync('brand/logo.png');console.log('data:image/png;base64,'+b.toString('base64'));"
```

Paste the full `data:image/png;base64,...` string into
`config.json` → `business.logoDataUri` (the UI hides this field). When
`logoDataUri` is set it is used in the PDF; otherwise the business name is
printed as a text header.

---

## How invoice numbers are generated

Numbers look like `INV-2026-001` and are generated server-side the first time
an invoice is saved. The rule, controlled by `config.json` → `numbering`:

1. **Prefix** — `numbering.prefix` (default `INV-`).
2. **Year** — when `numbering.useInvoiceYear` is `true` (default), the year is
   taken from the invoice's **issue date** (not "today"), giving
   `INV-<year>-`. Set `useInvoiceYear` to `false` to omit the year entirely
   (`INV-001`).
3. **Sequence** — the highest existing sequence number for that prefix/year is
   looked up in the database and incremented by one. Zero-padded to
   `numbering.pad` digits (default 3, so `001`).

Examples with the default config (`prefix=INV-`, `useInvoiceYear=true`,
`pad=3`):

- First invoice of 2026 → `INV-2026-001`
- Tenth invoice of 2026 → `INV-2026-010`
- First invoice of 2027 → `INV-2027-001` (sequence resets per year)

Numbers are unique and never reused. If a draft invoice is deleted, its number
is not reissued (the next saved invoice takes the next-highest count for the
prefix/year, which may skip the deleted one).

> The displayed number on the *New invoice* form is the proposed next number;
> the row is only inserted on save, which is also when the number is actually
> assigned, so simultaneous edits cannot collide.

To change the format, edit `config.json` → `numbering` and restart. Existing
invoice numbers are immutable.

---

## How to edit the invoice template

The invoice PDF is produced by rendering the EJS template at:

```
views/invoice-pdf.ejs
```

…to HTML and printing it to PDF with Puppeteer. To change the look:

1. Edit `views/invoice-pdf.ejs`. It is plain HTML + EJS + inline `<style>`.
   Available variables:
   - `invoice.number`, `invoice.issue_date`, `invoice.due_date`,
     `invoice.notes`, `invoice.stripe_payment_link`, `invoice.status`
   - `invoice.client_name`, `invoice.client_email`, `invoice.client_address`,
     `invoice.client_currency`
   - `invoice.lines` — array of `{ description, qty, unit_price, tax_percent }`
   - `invoice.totals` — `{ subtotal, tax, total }` (precomputed)
   - `config` — the parsed `config.json` (`config.business.*`,
     `config.paymentTerms`, `config.bankDetails.*`)
   - `helpers` — formatting helpers from `src/helpers/config.js`:
     - `helpers.formatMoney(amount, currencyCode)` → `$1,234.56`
     - `helpers.formatDate('2026-01-09')` → `Jan 09, 2026`
   - `calc` — `calc.computeLine(line)` returns `{ net, tax, total }`
2. Save the file. **No restart needed** — the template is re-read on every
   PDF render (`fs.readFileSync` at request time in `src/pdf.js`).
3. Open any invoice and click **View PDF** to preview.

The admin UI templates live alongside it in `views/`:
`dashboard.ejs`, `invoices.ejs`, `invoice-edit.ejs`, `invoice-view.ejs`,
`clients.ejs`, `client-edit.ejs`, `settings.ejs`, plus `_head.ejs` /
`_foot.ejs` partials. The shared stylesheet is `public/app.css`.

---

## Daily use

1. **Add a client** at `/clients/new` (name, email, address, currency,
   default rate).
2. **Create an invoice** at `/invoices/new`. Pick the client, set issue and
   due dates, add line items (description, qty, unit price, tax %). Live line
   totals are computed in the browser. Save.
3. (Optional) **Generate Stripe link** to attach a Stripe Checkout URL to the
   invoice. Requires `STRIPE_SECRET_KEY` in `.env`. The link is saved on the
   invoice and included in the PDF and the email body.
4. **View PDF** to preview, then **Send by email**. This renders the PDF,
   attaches it, sends it to the client's email over SMTP, and flips the
   invoice from `draft` to `sent` (records `sent_at`).
5. When the money arrives, open the invoice and click **Mark paid**. You can
   revert a paid invoice to `sent` with **Mark unpaid**.
6. **Dashboard** at `/dashboard` lists every `draft` and `sent` invoice with
   days outstanding (days since `sent_at`) and flags any past-due invoice.

There is no automatic payment reconciliation. Stripe is one-way: it gives the
client a checkout link; whether they paid is not checked back here, and you
mark the invoice paid manually when the funds land in your bank.

---

## Backups

The app copies `data/invoice.db` to `backups/YYYY-MM-DD.db` nightly at 03:00
local time, keeping the 30 most recent backups (older files are deleted; a
hard cap also trims to the 30 newest).

You can trigger a backup manually:

```bash
npm run backup        # or: node src/backup.js
```

or POST to <http://localhost:4840/admin/backup>.

The backup is a file copy after a `WAL` checkpoint, so it is a consistent
snapshot. To restore, stop the app, copy `backups/<date>.db` over
`data/invoice.db` (delete the `-wal` and `-shm` files if present), and
restart.

For offsite safety, mirror the `backups/` folder to whatever you trust
(`rclone` to cloud storage, a NAS, an external drive, etc.). That is out of
scope for this app.

For a scheduled job that does not depend on the app running, on Linux/macOS:

```cron
0 3 * * *  cd /path/to/tnrvoice && npm run backup >> backups/backup.log 2>&1
```

On Windows, use Task Scheduler to run `npm run backup` daily.

---

## Security & network posture

- The app binds to `127.0.0.1` only. It cannot be reached from the LAN or the
  internet. Do not expose it through a tunnel.
- No authentication is implemented because there is nothing to authenticate
  *against* — the only user is you, on the same machine. If you need remote
  access, run it inside an SSH session or a VPN; do not put a reverse proxy in
  front of it without adding auth.
- No analytics, no error reporting, no third-party calls except SMTP and
  (optionally) Stripe.
- The database, `config.json`, and `.env` are local files you control.

---

## Out of scope (deliberately)

- Quotes / proposals
- Expenses
- Multi-user / teams / roles
- Automatic payment reconciliation
- Recurring billing
- Client portal
- Tax reports / VAT filing
- Multiple currencies per business (each client has its own currency, set on
  the client record)

---

## Layout

```
tnrvoice/
  package.json
  config.json              # business config (editable, not secret)
  .env.example             # copy to .env
  brand/                  # drop your logo.png here
  data/                    # SQLite lives here (gitignored)
  backups/                # nightly backups (gitignored)
  public/
    app.css                # admin UI styles
    invoice-edit.js        # line-item live totals on the edit form
  views/
    _head.ejs, _foot.ejs   # shared admin partials
    dashboard.ejs
    clients.ejs
    client-edit.ejs
    invoices.ejs
    invoice-edit.ejs
    invoice-view.ejs
    settings.ejs
    invoice-pdf.ejs        # <- the invoice PDF template
  src/
    server.js             # Express app, all routes
    db.js                 # better-sqlite3 init + schema
    backup.js             # nightly backup (also `npm run backup`)
    pdf.js                # puppeteer PDF render
    mailer.js             # SMTP via nodemailer
    stripe.js             # optional Stripe payment link
    helpers/
      config.js           # config load/save, money & date format
      numbering.js        # INV-YYYY-NNN generator
      calc.js             # line + invoice totals
```
