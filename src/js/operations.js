// FireForce — قائمة العمليات والطباعة
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── OPERATIONS ───────────────────────────────────────────────────────────────
let operationsLastQ = '';
function renderOperations(filter) {
  filter = filter || '';
  if (filter !== operationsLastQ) getPager('operations').page = 1;
  operationsLastQ = filter;

  const c = document.getElementById('content');
  const p = getPager('operations');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';
  
  const apiUrl = `/operations?search=${encodeURIComponent(filter)}&size=${p.size}&page=${p.page}`;
  
  apiCall(apiUrl).then(data => {
    const list = data.items || [];
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || p.page;
    const size = data.size || p.size;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);
    
    const typeColors = {
      SALE: 'badge-success',
      EXTINGUISHER_INSPECTION: 'badge-info',
      EXTINGUISHER_REFILL: 'badge-warning'
    };
    
    const totalAmount = list.reduce((s, op) => s + (parseFloat(op.total_amount) || 0), 0);

    c.innerHTML = `
    <div class="table-wrap">
      <div class="table-toolbar" style="justify-content:space-between">
        <div class="search-wrapper">
          <input id="operationsSearchInput" class="search-input" placeholder="بحث برقم العملية أو العميل أو النوع..." oninput="debouncedRenderOperations(this.value)" value="${filter}">
        </div>
        <div style="display:flex;align-items:center;gap:14px">
          <span style="font-size:12px;color:var(--gray-light)">عرض ${start}–${end} من ${total} عملية</span>
          <span style="font-size:13px;font-weight:700;color:var(--success)">${fmt(totalAmount)}</span>
        </div>
      </div>
      <table>
        <thead><tr>
          <th>#</th><th>العميل</th><th>النوع</th><th>الإجمالي</th><th>التاريخ</th><th>الإجراءات</th>
        </tr></thead>
        <tbody>
        ${list.length
          ? list.map(op => `
            <tr>
              <td style="color:var(--gray-light);font-size:11px">${op.id}</td>
              <td>${op.customer_id ? `<span class="entity-link" style="font-weight:600" onclick="showCustomerProfile(${op.customer_id})">${esc(op.customer_name || '—')}</span>` : `<span style="color:var(--gray-light);font-size:12px">⚡ بيع سريع</span>`}</td>
              <td><span class="badge ${typeColors[op.operation_type] || 'badge-gray'}">${getTypeLabel(op.operation_type)}</span></td>
              <td><span style="font-weight:700;color:var(--success)">${fmt(op.total_amount || 0)}</span></td>
              <td style="font-size:12px;color:var(--gray-light)">${(op.created_at || '').slice(0, 10)}</td>
              <td>
                <button class="action-btn view" onclick="showOperationDetails(${op.id})">📋 تفاصيل</button>
                <button class="action-btn edit" onclick="editOperation(${op.id})" title="تعديل">✏️</button>
                <button class="action-btn" onclick="printInvoice(${op.id})" style="border-color:rgba(245,158,11,0.3);color:var(--warning)">🖨️ طباعة</button>
                <button class="action-btn del" onclick="deleteOperation(${op.id})">🗑️</button>
              </td>
            </tr>`).join('')
          : (filter
              ? `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon">🔍</div><h3>لا توجد نتائج</h3><p>لا توجد عمليات مطابقة لـ "${filter}"</p></div></td></tr>`
              : `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon">⚡</div><h3>لا توجد عمليات</h3></div></td></tr>`)}
        </tbody>
      </table>
      ${paginationBar('operations', { page, size, total, totalPages })}
    </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}
const debouncedRenderOperations = debounce((v) => keepFocus('operationsSearchInput', () => renderOperations(v)), 300);

async function showOperationDetails(id) {
  try {
    const op = await apiCall(`/operations/${id}`);
    modal(`
    <div class="modal-box" style="max-width:640px">
      <div class="modal-header">
        <div class="modal-title">📋 تفاصيل العملية #${op.id}</div>
        <button class="modal-close" onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px">
          <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm)">
            <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">العميل</div>
            <div style="font-weight:700;font-size:15px">${op.customer_name || (op.customer_id ? '—' : '⚡ بيع سريع (بدون عميل)')}</div>
          </div>
          <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm)">
            <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">النوع</div>
            <div><span class="badge ${op.operation_type === 'SALE' ? 'badge-success' : op.operation_type === 'EXTINGUISHER_INSPECTION' ? 'badge-info' : 'badge-warning'}">${getTypeLabel(op.operation_type)}</span></div>
          </div>
          <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm)">
            <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">التاريخ</div>
            <div style="font-size:14px">${(op.created_at || '').slice(0, 10) || '—'}</div>
          </div>
          <div style="background:linear-gradient(135deg,rgba(34,197,94,0.1),rgba(34,197,94,0.05));padding:14px;border-radius:var(--radius-sm);border:1px solid rgba(34,197,94,0.2)">
            <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">الإجمالي</div>
            <div style="font-weight:900;color:var(--success);font-size:20px">${fmt(op.total_amount)}</div>
          </div>
        </div>
        ${op.items && op.items.length
          ? `<div style="font-size:12px;color:var(--gray-light);margin-bottom:10px;font-weight:700">المنتجات (${op.items.length})</div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>#</th><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead>
              <tbody>
              ${op.items.map((it, i) => {
                const prod = DB.products.find(p => p.id === it.product_id);
                return `<tr>
                  <td style="color:var(--gray-light)">${i + 1}</td>
                  <td style="font-weight:600">${prod ? prod.name : '#' + it.product_id}</td>
                  <td>${it.quantity}</td>
                  <td>${fmt(it.unit_price)}</td>
                  <td style="font-weight:700">${fmt(it.total_price)}</td>
                </tr>`;
              }).join('')}
              </tbody>
            </table>
          </div>`
          : '<div style="color:var(--gray-light);text-align:center;padding:16px;font-size:13px">لا توجد منتجات مفصّلة</div>'}
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="printInvoice(${op.id})">🖨️ طباعة</button>
        <button class="btn btn-red" onclick="closeModal()">إغلاق</button>
      </div>
    </div>`);
  } catch (e) { toast('خطأ: ' + e.message, 'error'); }
}

async function printInvoice(id) {
  try {
    const [op, shop] = await Promise.all([apiCall(`/operations/${id}`), apiCall('/notifications/settings').catch(() => ({}))]);
    let customer = null;
    if (op.customer_id) { try { customer = await getCustomer(op.customer_id); } catch (e) {} }
    const date = (op.created_at || '').slice(0, 10);
    openPrintDialog({
      num: `${op.id}/${date.slice(0, 4) || new Date().getFullYear()}`, date, shop: shop || {},
      customer: customer ? { ...customer, name: custLabel(customer) } : { name: op.customer_name || 'زبون' },
      items: (op.items || []).map(it => { const p = (DB.products || []).find(x => x.id === it.product_id); return { name: p ? p.name : '#' + it.product_id, qty: it.quantity, price: it.unit_price, total: it.total_price != null ? it.total_price : it.unit_price * it.quantity }; })
    });
  } catch (e) { toast('تعذّر تحميل العملية: ' + e.message, 'error'); }
}

// نافذة خيارات الطباعة: نوع الوثيقة، TVA، طريقة الدفع وحق الطابع — لكل فاتورة على حدة
function openPrintDialog(data, defaults = {}) {
  const last = (() => { try { return JSON.parse(localStorage.getItem('ff_print_opts') || '{}'); } catch (e) { return {}; } })();
  const isCo = (data.customer || {}).type === 'company' || (data.customer || {}).customer_type === 'company';
  const tvaDef = INVT.tvaDefault === 'always' ? true : INVT.tvaDefault === 'never' ? false : isCo;
  const docType = defaults.docType || 'facture';
  const pay = last.pay || 'cash';
  window.__printData = data;
  modal(`
  <div class="modal-box" style="max-width:460px">
    <div class="modal-header"><div class="modal-title">🖨️ خيارات الطباعة</div><button class="modal-close" onclick="closeModal()">✕</button></div>
    <div class="modal-body">
      <div class="form-group"><label class="form-label">نوع الوثيقة</label>
        <select class="form-select" id="pr_doc" onchange="prSync()">
          <option value="facture" ${docType === 'facture' ? 'selected' : ''}>🧾 فاتورة (Facture)</option>
          <option value="proforma" ${docType === 'proforma' ? 'selected' : ''}>📄 فاتورة شكلية (Proforma)</option>
          <option value="bl" ${docType === 'bl' ? 'selected' : ''}>📦 وصل تسليم (Bon de livraison)</option>
        </select></div>
      <div class="form-row">
        <div class="form-group"><label class="form-label">الرقم</label><input class="form-input" id="pr_num" dir="ltr" value="${esc(data.num)}"></div>
        <div class="form-group"><label class="form-label">التاريخ</label><input class="form-input" id="pr_date" type="date" value="${esc(data.date || new Date().toISOString().slice(0, 10))}"></div>
      </div>
      <div id="pr_money">
        <label style="display:flex;align-items:center;gap:8px;margin:4px 0 12px;cursor:pointer;font-size:13px">
          <input type="checkbox" id="pr_tva" ${tvaDef ? 'checked' : ''} onchange="prSync()"> تطبيق TVA (${Number(INVT.tva) || 0}%)</label>
        <div class="form-group"><label class="form-label">طريقة الدفع</label>
          <select class="form-select" id="pr_pay" onchange="prSync()">
            ${Object.entries(INV_PAY).map(([k, v]) => `<option value="${k}" ${pay === k ? 'selected' : ''}>${v}</option>`).join('')}
            <option value="" ${pay === '' ? 'selected' : ''}>— لا تظهر —</option>
          </select></div>
        <label id="pr_timbre_wrap" style="display:flex;align-items:center;gap:8px;margin:4px 0;cursor:pointer;font-size:13px">
          <input type="checkbox" id="pr_timbre" ${last.timbre !== false ? 'checked' : ''} onchange="prSync()"> إضافة حق الطابع (الدفع نقداً)</label>
      </div>
      <div class="price-summary"><span class="price-summary-label" id="pr_sum_l">الصافي للدفع</span><span class="price-summary-val" id="pr_sum">—</span></div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-red" onclick="prGo()">🖨️ طباعة</button>
    </div>
  </div>`);
  prSync();
}
function prOpts() {
  return { docType: document.getElementById('pr_doc').value, tva: document.getElementById('pr_tva').checked,
    pay: document.getElementById('pr_pay').value, timbre: document.getElementById('pr_timbre').checked };
}
function prSync() {
  const o = prOpts(), d = window.__printData || {};
  document.getElementById('pr_money').style.display = o.docType === 'bl' ? 'none' : '';
  document.getElementById('pr_timbre_wrap').style.display = o.pay === 'cash' && o.docType === 'facture' ? 'flex' : 'none';
  const sum = (d.items || []).reduce((a, it) => a + (Number(it.total) || 0), 0);
  const rate = o.tva ? (Number(INVT.tva) || 0) : 0;
  const ht = rate && INVT.mode === 'TTC' ? sum / (1 + rate / 100) : sum, ttc = ht * (1 + rate / 100);
  const tim = o.timbre && o.pay === 'cash' && o.docType === 'facture' ? invTimbre(ttc) : 0;
  document.getElementById('pr_sum').textContent = o.docType === 'bl' ? 'بدون أسعار' : fmt(Math.round((ttc + tim) * 100) / 100);
  document.getElementById('pr_sum_l').textContent = tim ? `الصافي (منه طابع ${fmt(tim)})` : 'المجموع';
}
function prGo() {
  const o = prOpts(), d = Object.assign({}, window.__printData, { opts: o, num: document.getElementById('pr_num').value, date: document.getElementById('pr_date').value });
  try { localStorage.setItem('ff_print_opts', JSON.stringify({ pay: o.pay, timbre: o.timbre })); } catch (e) {}
  closeModal();
  invPrintData(d);
}

async function deleteOperation(id) {
  if (!(await uiConfirm('هل أنت متأكد من حذف هذه العملية؟\nسيتم حذف جميع المنتجات والسجلات المرتبطة بها.' ))) return;
  apiCall(`/operations/${id}`, { method: 'DELETE' })
    .then(() => { toast('تم حذف العملية بنجاح'); loadData().then(renderOperations); })
    .catch(e => toast(e.message, 'error'));
}

async function editOperation(id) {
  try {
    const op = await apiCall(`/operations/${id}`);
    let customer = null;
    if (op.customer_id) { try { customer = await getCustomer(op.customer_id); } catch (e) {} }
    MODALS.operations.add(null, { editId: op.id, type: op.operation_type, customer, items: op.items || [] });
  } catch (e) { toast('خطأ: ' + e.message, 'error'); }
}
