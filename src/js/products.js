// FireForce — المنتجات والمخزون
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── PRODUCTS ─────────────────────────────────────────────────────────────────
function renderProducts(filter) {
  filter = filter || 'all';
  if (filter !== window.productsLastFilter) getPager('products').page = 1;
  window.productsLastFilter = filter;

  const c = document.getElementById('content');
  const p = getPager('products');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';
  
  const apiUrl = `/products?size=${p.size}&page=${p.page}${filter !== 'all' ? '&category=' + encodeURIComponent(filter) : ''}`;
  
  apiCall(apiUrl).then(data => {
    const list = data.items || [];
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || p.page;
    const size = data.size || p.size;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);
    
    const cats = { all: 'الكل', fire_extinguisher: 'طفايات', powder: 'بودرة', equipment: 'معدات', other: 'أخرى' };

    c.innerHTML = `
    <div class="section-header">
      <div>
        <div class="section-title">كتالوج المنتجات</div>
        <div class="section-sub">عرض ${start}–${end} من ${total} • ${filter !== 'all' ? cats[filter] || filter : 'الكل'}</div>
      </div>
      <div class="filter-tabs">
        ${Object.entries(cats).map(([k, v]) => `<button class="filter-tab ${filter === k ? 'active' : ''}" onclick="renderProducts('${k}')">${v}</button>`).join('')}
      </div>
    </div>
    <div class="products-grid">
      ${list.length
        ? list.map(p => {
            const s = p.quantity <= p.min_quantity ? 'badge-danger' : p.quantity <= p.min_quantity * 1.5 ? 'badge-warning' : 'badge-success';
            const sl = p.quantity <= p.min_quantity ? '⚠️ منخفض' : '✓ متوفر';
            return `
            <div class="product-card">
              <div class="product-img">${p.emoji || '🧯'}</div>
              <div class="product-info">
                <div class="product-name">${p.name}</div>
                <div class="product-cat">${getCatLabel(p.category)}</div>
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
                  <div class="product-price">${fmt(p.price || 0)}</div>
                  <span class="badge ${s}">${sl}</span>
                </div>
                <div class="product-stock">مخزون: ${p.quantity} • حد أدنى: ${p.min_quantity}</div>
                <div class="product-actions">
                  <button class="btn btn-ghost" onclick="MODALS.products.edit(${p.id})">✏️ تعديل</button>
                  <button class="btn btn-red" onclick="MODALS.operations.add(${p.id})">⚡ عملية</button>
                  <button class="action-btn del" onclick="deleteProduct(${p.id})" title="حذف المنتج">🗑️</button>
                </div>
              </div>
            </div>`;
          }).join('')
        : `<div style="grid-column:1/-1"><div class="empty-state"><div class="empty-icon">🧯</div><h3>لا توجد منتجات</h3><p>أضف منتجاً جديداً</p></div></div>`}
    </div>
    ${paginationBar('products', { page, size, total, totalPages })}
  `;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}

async function deleteProduct(id) {
  if (!(await uiConfirm('هل أنت متأكد من حذف هذا المنتج؟\nسيتم حذفه من جميع السجلات المرتبطة.' ))) return;
  apiCall(`/products/${id}`, { method: 'DELETE' })
    .then(() => { loadData().then(() => renderProducts('all')); toast('تم حذف المنتج بنجاح'); })
    .catch(e => toast(e.message, 'error'));
}

// ─── INVENTORY ────────────────────────────────────────────────────────────────
function renderInventory() {
  const c = document.getElementById('content');
  const p = getPager('inventory');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';
  
  apiCall(`/products?size=${p.size}&page=${p.page}`).then(data => {
    const list = data.items || [];
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || p.page;
    const size = data.size || p.size;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);
    const lowStockCount = list.filter(p => (p.quantity || 0) <= (p.min_quantity || 0)).length;

    c.innerHTML = `
    <div class="table-wrap">
      <div class="table-toolbar" style="justify-content:space-between">
        <span style="font-size:14px;font-weight:700">مستوى المخزون</span>
        <span class="badge badge-gray">${lowStockCount} منتج منخفض</span>
      </div>
      <table>
        <thead><tr>
          <th>المنتج</th><th>الفئة</th><th>الكمية</th><th>الحد الأدنى</th><th>الحالة</th><th>إضافة / إنقاص</th><th>حذف</th>
        </tr></thead>
        <tbody>
        ${list.length
          ? list.map(p => {
              const ratio = (p.quantity || 0) / Math.max((p.min_quantity || 0), 1);
              const [sc, sl] = ratio <= 1 ? ['badge-danger', '⚠️ منخفض جداً'] : ratio <= 1.5 ? ['badge-warning', '⚡ منخفض'] : ['badge-success', '✓ جيد'];
              const fillCls = ratio > 1.5 ? 'green' : ratio > 1 ? 'blue' : 'red';
              return `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px">
                    <span style="font-size:26px">${p.emoji || '🧯'}</span>
                    <span style="font-weight:600">${p.name}</span>
                  </div>
                </td>
                <td><span class="badge badge-gray">${getCatLabel(p.category)}</span></td>
                <td>
                  <div class="gauge-wrap">
                    ${svgGauge(Math.min(100, ratio * 50), { size: 38, stroke: 4 })}
                    <div style="font-size:17px;font-weight:800;font-family:var(--font-mono)">${p.quantity || 0}</div>
                  </div>
                </td>
                <td style="color:var(--gray-light)">${p.min_quantity || 0}</td>
                <td><span class="badge ${sc}">${sl}</span></td>
                <td>
                  <div style="display:flex;gap:6px;align-items:center">
                    <input id="stock_${p.id}" type="number" min="1" value="1"
                      class="form-input" style="width:70px;padding:6px 10px;font-size:13px">
                    <button class="btn btn-red" style="padding:7px 10px;font-size:12px" onclick="addStock(${p.id})" title="إضافة">+</button>
                    <button class="btn btn-ghost" style="padding:7px 10px;font-size:12px;border-color:var(--warning);color:var(--warning)" onclick="removeStock(${p.id})" title="إنقاص">−</button>
                  </div>
                </td>
                <td>
                  <button class="action-btn del" onclick="deleteProduct(${p.id})" title="حذف المنتج">🗑️</button>
                </td>
              </tr>`;
            }).join('')
          : `<tr><td colspan="7"><div class="empty-state"><div class="empty-icon">📦</div><h3>لا توجد منتجات</h3></div></td></tr>`}
      </tbody>
    </table>
    ${paginationBar('inventory', { page, size, total, totalPages })}
  </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}

function addStock(id) {
  const inp = document.getElementById(`stock_${id}`);
  const qty = parseInt(inp.value) || 0;
  if (qty <= 0) { toast('أدخل كمية صحيحة', 'error'); return; }
  apiCall(`/products/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ quantity_increment: qty })
  })
    .then(() => { loadData().then(renderInventory); toast(`تمت إضافة ${qty} وحدة للمخزون ✓`); })
    .catch(e => toast(e.message, 'error'));
}

function removeStock(id) {
  const inp = document.getElementById(`stock_${id}`);
  const qty = parseInt(inp.value) || 0;
  if (qty <= 0) { toast('أدخل كمية صحيحة', 'error'); return; }
  apiCall(`/products/${id}/decrease-stock?amount=${qty}`, { method: 'PATCH' })
    .then(() => { loadData().then(renderInventory); toast(`تم إنقاص ${qty} وحدة من المخزون ✓`); })
    .catch(e => toast(e.message, 'error'));
}
