function computeLine(ls) {
  const qty = Number(ls.qty) || 0;
  const unit = Number(ls.unit_price) || 0;
  const taxPct = Number(ls.tax_percent) || 0;
  const net = qty * unit;
  const tax = net * (taxPct / 100);
  return { qty, unit, taxPct, net, tax, total: net + tax };
}

function computeInvoice(lines) {
  let subtotal = 0, tax = 0;
  for (const l of lines) {
    const c = computeLine(l);
    subtotal += c.net;
    tax += c.tax;
  }
  return { subtotal, tax, total: subtotal + tax };
}

module.exports = { computeLine, computeInvoice };
