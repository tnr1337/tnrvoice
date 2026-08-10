const path = require('path');
const fs = require('fs');
const ejs = require('ejs');
const puppeteer = require('puppeteer');
const helpers = require('./helpers/config');
const calc = require('./helpers/calc');

const TEMPLATE_PATH = path.join(__dirname, '..', 'views', 'invoice-pdf.ejs');

async function renderInvoicePdf(invoice, config) {
  const html = ejs.render(fs.readFileSync(TEMPLATE_PATH, 'utf8'), {
    invoice, config, helpers, calc
  });

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', bottom: '16mm', left: '16mm', right: '16mm' }
    });
    return pdf;
  } finally {
    await browser.close();
  }
}

module.exports = { renderInvoicePdf };
