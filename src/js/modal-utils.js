// FireForce — أداة النوافذ وبنود العملية
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── MODAL UTILITY ────────────────────────────────────────────────────────────
function modal(html) {
  closeModal();
  const ov = document.createElement('div');
  ov.className = 'modal-overlay';
  ov.innerHTML = html;
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
  window.UX && UX.modalOpened(ov);
  return ov;
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) { el.style.display = 'flex'; window.UX && UX.modalOpened(el); }
}

function closeModal() {
  document.querySelectorAll('.modal-overlay').forEach(el => {
    if (el.hasAttribute('data-persist')) el.style.display = 'none'; else el.remove();
  });
  window.UX && UX.syncModals();
}

// ─── OPERATIONS: multi-product items ─────────────────────────────────────────
// كل شيء يُقرأ من عناصر النافذة مباشرة (المصفوفة القديمة window.opItems كانت تفقد التزامن عند حذف سطر)
function opProduct(id) { return DB.products.find(p => p.id === +id); }

function calcOpTotal() {
  let total = 0;
  document.querySelectorAll('.op-item-row').forEach(row => {
    const qty = parseFloat(row.querySelector('.op-qty')?.value) || 0;
    const price = parseFloat(row.querySelector('.op-price')?.value) || 0;
    const line = qty * price;
    total += line;
    const lt = row.querySelector('.op-line-total'); if (lt) lt.textContent = fmt(line);
    // تنبيه المخزون (البيع والشحن فقط)
    const opType = document.getElementById('op_type')?.value;
    const p = opProduct(row.querySelector('.op-prod')?.value);
    const warn = row.querySelector('.op-stock-warn');
    const extra = +(row.dataset.prevQty || 0);
    if (warn) warn.textContent = (p && opType !== 'EXTINGUISHER_INSPECTION' && qty > (p.qty + extra))
      ? `⚠️ المتوفر في المخزون ${p.qty + extra} فقط` : '';
  });
  const el = document.getElementById('opTotalDisplay');
  if (el) el.textContent = fmt(total);
  return total;
}

function addOpItem(preselect, qty, price, prevQty) {
  const wrap = document.getElementById('opItemsList');
  if (!wrap) return;
  if (!DB.products.length) { toast('لا توجد منتجات — أضف منتجاً أولاً', 'warning'); return; }
  const prod = opProduct(preselect) || DB.products[0];
  const div = document.createElement('div');
  div.className = 'op-item-row';
  if (prevQty) div.dataset.prevQty = prevQty;
  div.innerHTML = `
    <select class="form-select op-prod">
      ${DB.products.map(p => `<option value="${p.id}" ${p.id === prod.id ? 'selected' : ''}>${esc(p.emoji || '')} ${esc(p.name)} — ${fmt(p.price)} (متوفر: ${p.qty})</option>`).join('')}
    </select>
    <input type="number" class="form-input op-qty" min="1" step="1" value="${qty || 1}" oninput="calcOpTotal()">
    <input type="number" class="form-input op-price" min="0" step="0.01" value="${price != null ? price : (prod.price || 0)}" oninput="calcOpTotal()" title="يمكنك تغيير السعر (خصم أو سعر خاص)">
    <span class="op-line-total"></span>
    <button type="button" class="op-delete-btn" title="حذف السطر" onclick="removeOpItem(this)">✕</button>
    <div class="op-stock-warn"></div>`;
  div.querySelector('.op-prod').addEventListener('change', function () {
    const p = opProduct(this.value);
    if (p) div.querySelector('.op-price').value = p.price;
    delete div.dataset.prevQty;
    calcOpTotal();
  });
  wrap.appendChild(div);
  calcOpTotal();
  return div;
}

function removeOpItem(btn) {
  btn.closest('.op-item-row')?.remove();
  calcOpTotal();
}

function readOpItems() {
  const items = [];
  document.querySelectorAll('.op-item-row').forEach(row => {
    const product_id = +row.querySelector('.op-prod')?.value;
    const quantity = Math.max(1, Math.round(+row.querySelector('.op-qty')?.value || 1));
    const unit_price = Math.max(0, +row.querySelector('.op-price')?.value || 0);
    if (product_id) items.push({ product_id, quantity, unit_price });
  });
  return items;
}

// تحميل قائمة المشتريات الافتراضية للعميل المختار في النافذة
async function loadCustomerDefaultsIntoOp() {
  const cid = +document.getElementById('op_cust')?.value;
  if (!cid) { toast('اختر العميل أولاً', 'warning'); return; }
  try {
    const list = await apiCall(`/customers/${cid}/default-purchases`);
    if (!list || !list.length) { toast('لا توجد قائمة افتراضية لهذا العميل', 'info'); return; }
    const wrap = document.getElementById('opItemsList');
    // نزيل السطر الفارغ الافتراضي إذا لم يلمسه المستخدم
    if (wrap.children.length === 1 && !wrap.dataset.touched) wrap.innerHTML = '';
    list.forEach(p => addOpItem(p.product_id, p.quantity, p.unit_price));
    toast(`تم تحميل ${list.length} منتج من القائمة الافتراضية`, 'success');
  } catch (e) { toast(e.message, 'error'); }
}

function onOpCustomerChange() {
  const cid = +document.getElementById('op_cust')?.value;
  const b = document.getElementById('opLoadDefaultsBtn');
  if (b) b.style.display = cid ? '' : 'none';
}

function toggleOpFields() {
  const opType = document.getElementById('op_type')?.value;
  const label = document.getElementById('opCustLabel');
  const quickWrap = document.getElementById('opQuickSaleWrap');
  const isSale = opType === 'SALE';
  if (quickWrap) quickWrap.style.display = isSale ? 'flex' : 'none';
  if (!isSale) {
    const cb = document.getElementById('op_quick_sale');
    if (cb) cb.checked = false;
    toggleOpQuickSale();
  }
  if (label) label.textContent = isSale ? 'العميل (اختياري للبيع)' : 'العميل *';
  calcOpTotal();
}

function toggleOpQuickSale() {
  const quickSale = document.getElementById('op_quick_sale')?.checked;
  const searchWrap = document.querySelector('#opCustGroup .cust-search-wrap');
  if (searchWrap) searchWrap.style.display = quickSale ? 'none' : 'block';
  if (quickSale) {
    const input = document.getElementById('op_cust_search');
    const hidden = document.getElementById('op_cust');
    if (input) input.value = '';
    if (hidden) hidden.value = '';
  }
}
