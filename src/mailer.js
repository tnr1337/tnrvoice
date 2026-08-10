const nodemailer = require('nodemailer');

let transport = null;

function getTransport() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;

  if (transport) return transport;

  transport = nodemailer.createTransport({
    host,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined
  });

  return transport;
}

async function sendInvoiceMail({ to, subject, text, html, attachment }) {
  const t = getTransport();
  if (!t) throw new Error('SMTP not configured. Set SMTP_* in .env.');

  const from = process.env.MAIL_FROM || 'Billing <no-reply@example.com>';

  const message = {
    from,
    to,
    subject,
    text,
    html
  };

  if (attachment) {
    message.attachments = [{
      filename: attachment.filename,
      content: attachment.content,
      contentType: 'application/pdf'
    }];
  }

  return t.sendMail(message);
}

module.exports = { sendInvoiceMail };
