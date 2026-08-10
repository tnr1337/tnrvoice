(function () {
  const body = document.getElementById('linesBody');
  if (!body) return;

  function recalcRow(tr) {
    const qty = parseFloat(tr.querySelector('[data-for="qty"]').value) || 0;
    const unit = parseFloat(tr.querySelector('[data-for="unit"]').value) || 0;
    const tax = parseFloat(tr.querySelector('[data-for="tax"]').value) || 0;
    const net = qty * unit;
    const total = net * (1 + tax / 100);
    const cell = tr.querySelector('.line-total');
    if (cell) cell.textContent = total.toFixed(2);
  }

  function recalcAll() {
    body.querySelectorAll('tr').forEach(recalcRow);
  }

  body.addEventListener('input', function (e) {
    if (e.target.matches('input')) recalcRow(e.target.closest('tr'));
  });

  window.addLine = function () {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" name="lines[description][]" placeholder="Description"></td>
      <td><input type="number" step="0.01" name="lines[qty][]" value="1" class="num" data-for="qty"></td>
      <td><input type="number" step="0.01" name="lines[unit_price][]" value="0" class="num" data-for="unit"></td>
      <td><input type="number" step="0.01" name="lines[tax_percent][]" value="0" class="num" data-for="tax"></td>
      <td class="num line-total">0.00</td>
      <td><button type="button" class="btn-link" onclick="removeLine(this)">Remove</button></td>
    `;
    body.appendChild(tr);
    recalcRow(tr);
  };

  window.removeLine = function (btn) {
    const tr = btn.closest('tr');
    if (body.querySelectorAll('tr').length <= 1) {
      // clear the only row instead of removing it so the form still submits something
      tr.querySelectorAll('input[type="text"], input[type="number"]').forEach(i => {
        if (i.type === 'number') i.value = i.dataset.for === 'qty' ? 1 : 0;
        else i.value = '';
      });
    } else {
      tr.remove();
    }
  };

  recalcAll();
})();
