// FireForce — العملاء: الجدول، القائمة الافتراضية، البيع السريع، ملف العميل
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── CUSTOMERS ────────────────────────────────────────────────────────────────
let customersLastQ = '';
function renderCustomers(filter) {
  filter = filter || '';
  if (filter !== customersLastQ) getPager('customers').page = 1;
  customersLastQ = filter;

  const c = document.getElementById('content');
  const p = getPager('customers');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';
  
  const isTypeFilter = filter === 'company' || filter === 'individual';
  const apiUrl = isTypeFilter
    ? `/customers?customer_type=${encodeURIComponent(filter)}&size=${p.size}&page=${p.page}`
    : `/customers?search=${encodeURIComponent(filter)}&size=${p.size}&page=${p.page}`;
  
  apiCall(apiUrl).then(data => {
    // الخادم يرجع customer_type وليس type — هذا كان سبب ظهور كل الشركات كـ«فرد» واختفاء زر البيع السريع
    const list = (data.items || []).map(cu => ({ ...cu, type: cu.customer_type }));
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || p.page;
    const size = data.size || p.size;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);

    c.innerHTML = `
    <div class="table-wrap">
      <div class="table-toolbar">
        <div class="search-wrapper">
          <input id="customersSearchInput" class="search-input" placeholder="بحث بالاسم أو الهاتف..." oninput="debouncedRenderCustomers(this.value)" value="${filter === 'company' || filter === 'individual' ? '' : esc(filter)}">
        </div>
        <div style="flex:1"></div>
        <div class="filter-tabs">
          <button class="filter-tab ${filter === '' || filter === 'all' ? 'active' : ''}" onclick="renderCustomers('')">الكل${!filter ? ` (${total})` : ''}</button>
          <button class="filter-tab ${filter === 'company' ? 'active' : ''}" onclick="renderCustomers('company')">🏢 شركات${filter === 'company' ? ` (${total})` : ''}</button>
          <button class="filter-tab ${filter === 'individual' ? 'active' : ''}" onclick="renderCustomers('individual')">👤 أفراد${filter === 'individual' ? ` (${total})` : ''}</button>

        </div>
      </div>
        <table>
          <thead><tr>
            <th>#</th><th>الاسم</th><th>الهاتف</th><th>النوع</th><th>معلومات الشركة</th><th>العنوان</th><th>التسجيل</th><th>الإجراءات</th>
          </tr></thead>
          <tbody>
          ${list.length
            ? list.map(cu => `
              <tr>
                <td style="color:var(--gray-light);font-size:11px">${cu.id}</td>
                <td>
                  <div class="entity-link" style="display:flex;align-items:center;gap:8px" onclick="showCustomerProfile(${cu.id})">
                    <div style="width:30px;height:30px;border-radius:50%;background:${cu.type === 'company' ? 'var(--info-bg)' : 'var(--warning-bg)'};display:flex;align-items:center;justify-content:center;font-weight:700;color:${cu.type === 'company' ? 'var(--info)' : 'var(--warning)'};font-size:14px">${(cu.full_name || cu.phone || '?').charAt(0)}</div>
                    <span style="font-weight:600;font-size:13px">${cu.full_name ? esc(cu.full_name) : '<span style="color:var(--gray-light)">بدون اسم</span>'}</span>
                  </div>
                </td>
                <td style="font-size:12px;direction:ltr;text-align:right">${esc(cu.phone || '—')}</td>
                <td><span class="badge ${cu.type === 'company' ? 'badge-info' : 'badge-warning'}" style="font-size:11px">${cu.type === 'company' ? '🏢 شركة' : '👤 فرد'}</span></td>
                <td style="font-size:10.5px;color:var(--gray-light);line-height:1.6;direction:ltr;text-align:right">${cu.type === 'company'
                  ? [['NIF', cu.nif], ['NIS', cu.nis], ['RC', cu.commercial_register]].filter(r => r[1]).map(r => `<div><b>${r[0]}</b> ${esc(r[1])}</div>`).join('') || '—'
                  : '—'}</td>
                <td style="color:var(--gray-light);font-size:11px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(cu.address || '')}">${esc(cu.address || '—')}</td>
                <td style="color:var(--gray-light);font-size:11px">${(cu.created_at || '').slice(0, 10)}</td>
                <td style="white-space:nowrap">
                  <div style="display:flex;flex-wrap:nowrap;gap:4px;justify-content:center">
                    <button class="action-btn view" onclick="showCustomerProfile(${cu.id})" title="ملف العميل" style="padding:4px 8px;font-size:11px">👁️</button>
                    <button class="action-btn edit" onclick="MODALS.customers.edit(${cu.id})" title="تعديل" style="padding:4px 8px;font-size:11px">✏️</button>
                    <button class="action-btn ok" onclick="quickSale(${cu.id})" title="بيع سريع${cu.type === 'company' ? ' (من القائمة الافتراضية)' : ''}" style="padding:4px 8px;font-size:11px">⚡ بيع</button>
                    <button class="action-btn del" onclick="deleteCustomer(${cu.id})" title="حذف" style="padding:4px 8px;font-size:11px">🗑️</button>
                  </div>
                </td>
              </tr>`).join('')
            : (filter && !isTypeFilter
                ? `<tr><td colspan="8"><div class="empty-state"><div class="empty-icon">🔍</div><h3>لا توجد نتائج</h3><p>لا يوجد عملاء مطابقون لـ "${esc(filter)}"</p></div></td></tr>`
                : `<tr><td colspan="8"><div class="empty-state"><div class="empty-icon">👥</div><h3>لا يوجد عملاء</h3><p>أضف عميلاً جديداً للبدء</p></div></td></tr>`)}
          </tbody>
        </table>
        ${paginationBar('customers', { page, size, total, totalPages })}
    </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}
const debouncedRenderCustomers = debounce((v) => keepFocus('customersSearchInput', () => renderCustomers(v)), 300);

async function deleteCustomer(id) {
  if (!(await uiConfirm('هل أنت متأكد من حذف هذا العميل؟' ))) return;
  apiCall(`/customers/${id}`, { method: 'DELETE' })
    .then(() => { loadData().then(() => renderCustomers('')); toast('تم حذف العميل بنجاح'); })
    .catch(e => toast(e.message, 'error'));
}

function toggleCompanyFields() {
  const isCompany = document.getElementById('m_type').value === 'company';
  const fields = document.getElementById('m_company_fields');
  if (fields) fields.style.display = isCompany ? 'block' : 'none';
}

// ─── PENDING DEFAULT PURCHASES (temp list while adding company) ───────────────
function addPendingDefaultPurchase() {
  const productId = parseInt(document.getElementById('m_dp_product').value);
  const qty = parseInt(document.getElementById('m_dp_qty').value) || 1;
  const priceInput = document.getElementById('m_dp_price').value.trim();
  const price = priceInput ? parseFloat(priceInput) : null;

  if (!productId) { toast('اختر منتجاً', 'error'); return; }

  const pending = window.__pendingDefaultPurchases || [];
  const product = DB.products.find(p => p.id === productId);
  const unitPrice = price !== null ? price : (product ? product.price : 0);

  pending.push({ product_id: productId, quantity: qty, unit_price: unitPrice });
  window.__pendingDefaultPurchases = pending;

  renderPendingList();
  document.getElementById('m_dp_price').value = '';
  toast('تمت إضافة المنتج للقائمة المؤقتة', 'success');
}

function renderPendingList() {
  const pending = window.__pendingDefaultPurchases || [];
  const container = document.getElementById('m_dp_list');
  if (!container) return;

  if (pending.length === 0) {
    container.innerHTML = '<p style="font-size:11px;color:var(--gray-light);text-align:center">لا توجد منتجات في القائمة المؤقتة</p>';
    return;
  }

  let html = '<table style="width:100%;font-size:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead><tbody>';
  let total = 0;
  pending.forEach((p, idx) => {
    const product = DB.products.find(pr => pr.id === p.product_id);
    const price = p.unit_price || 0;
    const itemTotal = price * p.quantity;
    total += itemTotal;
    html += `<tr>
      <td>${product ? product.name : '#' + p.product_id}</td>
      <td>${p.quantity}</td>
      <td style="direction:ltr;text-align:right">${price.toLocaleString('ar-DZ')}</td>
      <td style="direction:ltr;text-align:right">${itemTotal.toLocaleString('ar-DZ')}</td>
      <td><button class="action-btn del" onclick="removePendingDefaultPurchase(${idx})" style="font-size:11px;padding:2px 6px">🗑️</button></td>
    </tr>`;
  });
  html += `<tr><td colspan="3" style="font-weight:700">المجموع:</td><td colspan="2" style="direction:ltr;text-align:right;font-weight:700;color:var(--success)">${total.toLocaleString('ar-DZ')} دج</td></tr></tbody></table>`;
  container.innerHTML = html;
}

function removePendingDefaultPurchase(idx) {
  const pending = window.__pendingDefaultPurchases || [];
  pending.splice(idx, 1);
  window.__pendingDefaultPurchases = pending;
  renderPendingList();
}

// ─── PENDING DEFAULT PURCHASES for EDIT modal (per customer) ───────────────────
function addPendingDefaultPurchaseEdit(customerId) {
  const productId = parseInt(document.getElementById('m_dp_product').value);
  const qty = parseInt(document.getElementById('m_dp_qty').value) || 1;
  const priceInput = document.getElementById('m_dp_price').value.trim();
  const price = priceInput ? parseFloat(priceInput) : null;

  if (!productId) { toast('اختر منتجاً', 'error'); return; }

  const pendingKey = `__pendingDefaultPurchasesEdit_${customerId}`;
  const pending = window[pendingKey] || [];
  const product = DB.products.find(p => p.id === productId);
  const unitPrice = price !== null ? price : (product ? product.price : 0);

  pending.push({ product_id: productId, quantity: qty, unit_price: unitPrice });
  window[pendingKey] = pending;

  renderPendingListEdit(customerId);
  document.getElementById('m_dp_price').value = '';
  toast('تمت إضافة المنتج للقائمة المؤقتة', 'success');
}

function renderPendingListEdit(customerId) {
  const pendingKey = `__pendingDefaultPurchasesEdit_${customerId}`;
  const pending = window[pendingKey] || [];
  const container = document.getElementById('m_dp_list_edit');
  if (!container) return;

  let html = '<table style="width:100%;font-size:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead><tbody>';
  let total = 0;
  pending.forEach((p, idx) => {
    const product = DB.products.find(pr => pr.id === p.product_id);
    const price = p.unit_price || 0;
    const itemTotal = price * p.quantity;
    total += itemTotal;
    html += `<tr>
      <td>${product ? product.name : '#' + p.product_id}</td>
      <td>${p.quantity}</td>
      <td style="direction:ltr;text-align:right">${price.toLocaleString('ar-DZ')}</td>
      <td style="direction:ltr;text-align:right">${itemTotal.toLocaleString('ar-DZ')}</td>
      <td><button class="action-btn del" onclick="removePendingDefaultPurchaseEdit(${customerId}, ${idx})" style="font-size:11px;padding:2px 6px">🗑️</button></td>
    </tr>`;
  });
  html += `<tr><td colspan="3" style="font-weight:700">المجموع المؤقت:</td><td colspan="2" style="direction:ltr;text-align:right;font-weight:700;color:var(--success)">${total.toLocaleString('ar-DZ')} دج</td></tr></tbody></table>`;
  container.innerHTML = html;
}

function removePendingDefaultPurchaseEdit(customerId, idx) {
  const pendingKey = `__pendingDefaultPurchasesEdit_${customerId}`;
  const pending = window[pendingKey] || [];
  pending.splice(idx, 1);
  window[pendingKey] = pending;
  renderPendingListEdit(customerId);
}

async function removeDefaultPurchaseEdit(customerId, purchaseId, rowIdx) {
  if (!(await uiConfirm('هل تريد حذف هذا المنتج من القائمة الافتراضية؟' ))) return;
  try {
    await apiCall(`/customers/${customerId}/default-purchases/${purchaseId}`, { method: 'DELETE' });
    toast('تم الحذف ✓', 'success');
    // إعادة تحميل نافذة التعديل وتحديث جدول العملاء
    closeModal(); MODALS.customers.edit(customerId);
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function updateDefaultPurchaseEdit(customerId, purchaseId, productId, rowIdx) {
  const qtyEl = document.getElementById(`dp_qty_${rowIdx}`);
  const priceEl = document.getElementById(`dp_price_${rowIdx}`);
  const totalEl = document.getElementById(`dp_total_${rowIdx}`);
  if (!qtyEl || !priceEl) return;
  const qty = parseInt(qtyEl.value) || 1;
  const price = parseFloat(priceEl.value) || 0;
  if (qty <= 0) { toast('أدخل كمية صالحة', 'error'); return; }
  try {
    await apiCall(`/customers/${customerId}/default-purchases/${purchaseId}`, {
      method: 'PUT',
      body: JSON.stringify({ product_id: productId, quantity: qty, unit_price: price })
    });
    const itemTotal = qty * price;
    if (totalEl) totalEl.textContent = itemTotal.toLocaleString('ar-DZ');
    toast('تم التعديل ✓', 'success');
  } catch (e) {
    toast(e.message, 'error');
  }
}

// ─── QUICK SALE from default purchases ────────────────────────────────────────
async function quickSale(customerId) {
  // البيع السريع لأي عميل: نفتح نافذة العملية مملوءة مسبقاً بالعميل وبقائمته الافتراضية
  // (الكميات والأسعار قابلة للتعديل قبل التأكيد — خصم، سعر خاص... إلخ)
  try {
    const [customer, purchases] = await Promise.all([
      getCustomer(customerId),
      apiCall(`/customers/${customerId}/default-purchases`).catch(() => [])
    ]);
    MODALS.operations.add(null, { customer, items: (purchases || []).map(p => ({ product_id: p.product_id, quantity: p.quantity, unit_price: p.unit_price })) });
    if (!purchases || !purchases.length) {
      toast(customer.type === 'company' ? 'لا توجد قائمة افتراضية لهذه الشركة — أضف المنتجات يدوياً' : 'اختر المنتجات ثم أكّد البيع', 'info');
    }
  } catch (e) {
    toast('فشل تحميل العميل: ' + e.message, 'error');
  }
}

function addQuickSaleExtra() {
  const productId = parseInt(document.getElementById('qs_extra_product').value);
  const qty = parseInt(document.getElementById('qs_extra_qty').value) || 1;
  const priceInput = document.getElementById('qs_extra_price').value.trim();
  const price = priceInput ? parseFloat(priceInput) : null;

  if (!productId) { toast('اختر منتجاً', 'error'); return; }

  const data = window.__quickSaleData;
  if (!data) return;

  const product = DB.products.find(p => p.id === productId);
  const unitPrice = price !== null ? price : (product ? product.price : 0);
  const itemTotal = unitPrice * qty;

  data.extras.push({ product_id: productId, quantity: qty, unit_price: unitPrice, name: product ? product.name : '#' + productId });

  // Re-render extras list
  let html = '<table style="width:100%;font-size:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead><tbody>';
  let extraTotal = 0;
  data.extras.forEach((e, idx) => {
    const et = e.unit_price * e.quantity;
    extraTotal += et;
    html += `<tr>
      <td>${e.name}</td>
      <td>${e.quantity}</td>
      <td style="direction:ltr;text-align:right">${e.unit_price.toLocaleString('ar-DZ')}</td>
      <td style="direction:ltr;text-align:right">${et.toLocaleString('ar-DZ')}</td>
      <td><button class="action-btn del" onclick="removeQuickSaleExtra(${idx})" style="font-size:11px;padding:2px 6px">🗑️</button></td>
    </tr>`;
  });
  html += `</tbody></table>`;
  document.getElementById('qs_extra_list').innerHTML = html;

  // Update total
  const newTotal = data.baseTotal + extraTotal;
  document.getElementById('qs_total_display').textContent = newTotal.toLocaleString('ar-DZ') + ' دج';

  // Clear inputs
  document.getElementById('qs_extra_price').value = '';
  toast('تمت إضافة منتج إضافي', 'success');
}

function removeQuickSaleExtra(idx) {
  const data = window.__quickSaleData;
  if (!data) return;
  data.extras.splice(idx, 1);

  // Re-render extras list
  const productMap = {};
  DB.products.forEach(p => { productMap[p.id] = p; });
  let html = '<table style="width:100%;font-size:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead><tbody>';
  let extraTotal = 0;
  data.extras.forEach((e, idx2) => {
    const prod = productMap[e.product_id];
    const et = e.unit_price * e.quantity;
    extraTotal += et;
    html += `<tr>
      <td>${prod ? prod.name : e.name}</td>
      <td>${e.quantity}</td>
      <td style="direction:ltr;text-align:right">${e.unit_price.toLocaleString('ar-DZ')}</td>
      <td style="direction:ltr;text-align:right">${et.toLocaleString('ar-DZ')}</td>
      <td><button class="action-btn del" onclick="removeQuickSaleExtra(${idx2})" style="font-size:11px;padding:2px 6px">🗑️</button></td>
    </tr>`;
  });
  html += `</tbody></table>`;
  const container = document.getElementById('qs_extra_list');
  if (container) container.innerHTML = html;

  // Update total
  const newTotal = data.baseTotal + extraTotal;
  const display = document.getElementById('qs_total_display');
  if (display) display.textContent = newTotal.toLocaleString('ar-DZ') + ' دج';
}

async function confirmQuickSale(customerId) {
  const data = window.__quickSaleData;
  if (!data) return;
  try {
    // Build items: default purchases + extras
    const items = [];
    (data.purchases || []).forEach(p => {
      items.push({ product_id: p.product_id, quantity: p.quantity, unit_price: p.unit_price });
    });
    (data.extras || []).forEach(e => {
      items.push({ product_id: e.product_id, quantity: e.quantity, unit_price: e.unit_price });
    });

    // Calculate total
    let total = 0;
    items.forEach(it => { total += (it.unit_price || 0) * (it.quantity || 0); });

    await apiCall('/operations', {
      method: 'POST',
      body: JSON.stringify({ customer_id: customerId, operation_type: 'SALE', total_amount: total, items })
    });
    closeModal();
    toast('تم إنشاء عملية البيع السريع ✓', 'success');
    loadData().then(() => renderCustomers(''));
  } catch (e) {
    toast('فشل إنشاء العملية: ' + e.message, 'error');
  }
}

// ─── DEFAULT PURCHASES MANAGEMENT ─────────────────────────────────────────────
async function openDefaultPurchaseModal(customerId) {
  let customer;
  try { customer = await getCustomer(customerId); } catch (e) { toast(e.message, 'error'); return; }

  try {
    const purchases = await apiCall(`/customers/${customerId}/default-purchases`);
    const productMap = {};
    DB.products.forEach(p => { productMap[p.id] = p; });

    let itemsHtml = '';
    (purchases || []).forEach(p => {
      const prod = productMap[p.product_id];
      const price = p.unit_price || 0;
      const itemTotal = price * p.quantity;
      itemsHtml += `
      <tr>
        <td style="font-size:12px">${prod ? prod.name : '#' + p.product_id}</td>
        <td style="font-size:12px">${p.quantity}</td>
        <td style="font-size:12px;direction:ltr;text-align:right">${price.toLocaleString('ar-DZ')}</td>
        <td style="font-size:12px;direction:ltr;text-align:right">${itemTotal.toLocaleString('ar-DZ')}</td>
        <td>
          <button class="action-btn" onclick="editDefaultPurchase(${p.id}, ${customerId}, ${p.product_id}, ${p.quantity}, ${price})" title="تعديل">✏️</button>
          <button class="action-btn del" onclick="deleteDefaultPurchase(${p.id}, ${customerId})" title="حذف">🗑️</button>
        </td>
      </tr>`;
    });

    let optionsHtml = '';
    DB.products.forEach(prod => {
      optionsHtml += `<option value="${prod.id}">${prod.name} (${prod.category}) - ${prod.price.toLocaleString('ar-DZ')} دج</option>`;
    });

    modal(`
    <div class="modal-box" style="max-width:700px">
      <div class="modal-header">
        <div class="modal-title">🛒 قائمة المشتريات الافتراضية — ${customer.name || customer.phone}</div>
        <button class="modal-close" onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div style="margin-bottom:12px">
          <div class="form-row">
            <div class="form-group" style="flex:1">
              <label class="form-label">المنتج</label>
              <select class="form-select" id="dp_product">${optionsHtml}</select>
            </div>
            <div class="form-group">
              <label class="form-label">الكمية</label>
              <input class="form-input" id="dp_qty" type="number" min="1" value="1">
            </div>
            <div class="form-group">
              <label class="form-label">سعر الوحدة (دج)</label>
              <input class="form-input" id="dp_price" type="number" step="0.01">
            </div>
          </div>
          <button class="btn btn-red" style="margin-top:8px" onclick="saveDefaultPurchase(${customerId})">➕ إضافة للقائمة</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>الإجراءات</th></tr></thead>
            <tbody>${itemsHtml || `<tr><td colspan="5" style="text-align:center;color:var(--gray-light)">لا توجد منتجات في القائمة</td></tr>`}</tbody>
          </table>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">إغلاق</button>
      </div>
    </div>`);
  } catch (e) {
    toast('فشل تحميل القائمة: ' + e.message, 'error');
  }
}

async function saveDefaultPurchase(customerId) {
  const productId = parseInt(document.getElementById('dp_product').value);
  const qty = parseInt(document.getElementById('dp_qty').value) || 1;
  const priceInput = document.getElementById('dp_price').value.trim();
  const price = priceInput ? parseFloat(priceInput) : null;

  if (!productId) { toast('اختر منتجاً', 'error'); return; }

  try {
    await apiCall(`/customers/${customerId}/default-purchases`, {
      method: 'POST',
      body: JSON.stringify({ product_id: productId, quantity: qty, unit_price: price })
    });
    closeModal();
    toast('تمت إضافة المنتج للقائمة الافتراضية ✓', 'success');
    loadData().then(() => renderCustomers(''));
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function editDefaultPurchase(purchaseId, customerId, productId, quantity, unitPrice) {
  const newQty = await uiPrompt('الكمية الجديدة:', quantity, 'number');
  if (newQty === null) return;
  const newQtyInt = parseInt(newQty);
  if (!newQtyInt || newQtyInt <= 0) { toast('أدخل كمية صالحة', 'error'); return; }

  const newPrice = await uiPrompt('سعر الوحدة الجديد (دج):', unitPrice, 'number');
  if (newPrice === null) return;
  const newPriceFloat = parseFloat(newPrice);
  if (isNaN(newPriceFloat)) { toast('أدخل سعراً صالحاً', 'error'); return; }

  try {
    await apiCall(`/customers/${customerId}/default-purchases/${purchaseId}`, {
      method: 'PUT',
      body: JSON.stringify({ product_id: productId, quantity: newQtyInt, unit_price: newPriceFloat })
    });
    toast('تم تحديث العنصر ✓', 'success');
    loadData().then(() => renderCustomers(''));
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function deleteDefaultPurchase(purchaseId, customerId) {
  if (!(await uiConfirm('هل تريد حذف هذا المنتج من القائمة الافتراضية؟' ))) return;
  try {
    await apiCall(`/customers/${customerId}/default-purchases/${purchaseId}`, { method: 'DELETE' });
    toast('تم الحذف ✓', 'success');
    loadData().then(() => renderCustomers(''));
  } catch (e) {
    toast(e.message, 'error');
  }
}

// ─── CUSTOMER PROFILE ─────────────────────────────────────────────────────────
async function showCustomerProfile(id) {
  // كل البيانات من الخادم مباشرة (DB.* لا يحتوي إلا الصفحة الأولى → كان يظهر «العميل غير موجود»)
  let cu, ops = [], services = [];
  try {
    const [c, opsData, srData] = await Promise.all([
      getCustomer(id),
      apiCall(`/operations?customer_id=${id}&size=200&page=1`).catch(() => ({ items: [] })),
      apiCall(`/service-records/customer/${id}`).catch(() => [])
    ]);
    cu = c;
    ops = (opsData.items || []).map(o => ({ id: o.id, type: o.operation_type, total: o.total_amount, date: (o.created_at || '').slice(0, 10) }));
    services = (srData || []).map(r => ({ id: r.id, type: r.service_type, serviceDate: r.service_date, nextService: r.next_service_date || '—',
      status: r.reminder_status === 'completed' ? 'completed' : 'upcoming' }));
  } catch (e) { toast('العميل غير موجود: ' + e.message, 'error'); return; }
  const notifCount = DB.notifications.filter(n => n.customer_id === id).length;
  const totalSpent = ops.reduce((a, o) => a + (Number(o.total) || 0), 0);

  const lastOp = [...ops].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const nextService = services
    .filter(s => s.status === 'upcoming' && s.nextService && s.nextService !== '—')
    .sort((a, b) => a.nextService.localeCompare(b.nextService))[0];
  const lastService = [...services]
    .filter(s => s.serviceDate)
    .sort((a, b) => (b.serviceDate || '').localeCompare(a.serviceDate || ''))[0];

  // Build a merged, date-sorted timeline of operations + service records
  const timelineEvents = [
    ...ops.map(o => ({ kind: 'op', date: o.date || '', data: o })),
    ...services.map(s => ({ kind: 'service', date: s.serviceDate || s.nextService || '', data: s }))
  ].filter(e => e.date).sort((a, b) => b.date.localeCompare(a.date));

  const timelineHtml = timelineEvents.length
    ? `<div class="timeline">${timelineEvents.map(e => {
        if (e.kind === 'op') {
          return `<div class="timeline-item">
            <div class="timeline-dot op"></div>
            <div class="timeline-title">${getTypeLabel(e.data.type)} — ${fmt(e.data.total)}</div>
            <div class="timeline-sub">🧾 عملية #${e.data.id} • ${e.data.date}</div>
          </div>`;
        }
        const s = e.data;
        return `<div class="timeline-item">
          <div class="timeline-dot service"></div>
          <div class="timeline-title">${getTypeLabel(s.type)} <span class="badge ${s.status === 'completed' ? 'badge-success' : 'badge-warning'}" style="margin-right:6px">${s.status === 'completed' ? '✓ منجزة' : '⏰ قادمة'}</span></div>
          <div class="timeline-sub">🔧 ${s.serviceDate || 'موعد قادم'} ${s.nextService && s.nextService !== '—' ? '• القادمة: ' + s.nextService : ''}</div>
        </div>`;
      }).join('')}</div>`
    : `<div class="empty-state" style="padding:30px 20px"><div class="empty-icon" style="font-size:36px">📭</div><p>لا يوجد نشاط مسجل لهذا العميل بعد</p></div>`;

  modal(`
  <div class="modal-box" style="max-width:640px">
    <div class="modal-header">
      <div class="modal-title">${cu.type === 'company' ? '🏢' : '👤'} ملف العميل — ${esc(cu.name || cu.phone || ('#' + cu.id))}</div>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm)">
          <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">الهاتف</div>
          <div style="font-weight:700;font-size:14px;direction:ltr;text-align:right">${esc(cu.phone || '—')}</div>
        </div>
        <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm)">
          <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">النوع</div>
          <div><span class="badge ${cu.type === 'company' ? 'badge-info' : 'badge-warning'}">${cu.type === 'company' ? '🏢 شركة' : '👤 فرد'}</span></div>
        </div>
        <div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm);grid-column:1/-1">
          <div style="color:var(--gray-light);font-size:11px;margin-bottom:4px">العنوان</div>
          <div style="font-size:13px">${esc(cu.address || '—')}</div>
        </div>
        ${cu.type === 'company' ? `<div style="background:var(--dark3);padding:14px;border-radius:var(--radius-sm);grid-column:1/-1;font-size:12px;line-height:1.9;direction:ltr;text-align:right">
          ${[['NIF', cu.nif], ['NIS', cu.nis], ['RC', cu.commercial_register], ['RIB', cu.bank_account]].map(([k, v]) => `<span style="margin-inline-end:14px"><b>${k}:</b> ${esc(v || '—')}</span>`).join('')}
        </div>` : ''}
      </div>

      <div class="profile-stats">
        <div class="profile-stat"><div class="profile-stat-val">${ops.length}</div><div class="profile-stat-label">عدد العمليات</div></div>
        <div class="profile-stat"><div class="profile-stat-val" style="font-size:13px;color:var(--success)">${fmt(totalSpent)}</div><div class="profile-stat-label">مجموع المشتريات</div></div>
        <div class="profile-stat"><div class="profile-stat-val" style="font-size:13px">${lastOp ? lastOp.date : '—'}</div><div class="profile-stat-label">آخر زيارة</div></div>
        <div class="profile-stat"><div class="profile-stat-val" style="font-size:13px">${lastService ? lastService.serviceDate : '—'}</div><div class="profile-stat-label">آخر صيانة</div></div>
        <div class="profile-stat"><div class="profile-stat-val" style="font-size:13px;color:${nextService ? 'var(--warning)' : 'inherit'}">${nextService ? nextService.nextService : '—'}</div><div class="profile-stat-label">الصيانة القادمة</div></div>
      </div>
      <div style="font-size:11px;color:var(--gray-light);margin:-8px 0 16px">🔔 ${notifCount} إشعار مرتبط بهذا العميل</div>

      <div style="font-size:12px;color:var(--gray-light);margin-bottom:12px;font-weight:700">السجل الزمني</div>
      ${timelineHtml}
    </div>
    <div class="modal-footer">
      <button class="btn btn-red" onclick="closeModal();quickSale(${cu.id})">⚡ بيع لهذا العميل</button>
      <button class="btn btn-ghost" onclick="closeModal();MODALS.customers.edit(${cu.id})">✏️ تعديل البيانات</button>
      <button class="btn btn-ghost" onclick="closeModal()">إغلاق</button>
    </div>
  </div>`);
}
