let _stripe = null;

function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (_stripe) return _stripe;
  const Stripe = require('stripe');
  _stripe = Stripe(key);
  return _stripe;
}

async function createPaymentLink({ amount, currency, description, invoiceNumber }) {
  const stripe = getStripe();
  if (!stripe) return '';

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: (currency || 'USD').toLowerCase(),
          product_data: { name: `Invoice ${invoiceNumber}` },
          unit_amount: Math.round(Number(amount) * 100)
        },
        quantity: 1
      }],
      metadata: { invoice_number: invoiceNumber },
      success_url: process.env.APP_BASE_URL || 'http://localhost:4840',
      cancel_url: process.env.APP_BASE_URL || 'http://localhost:4840'
    });
    return session.url;
  } catch (err) {
    console.error('Stripe payment link failed:', err.message);
    return '';
  }
}

module.exports = { createPaymentLink };
