// FireForce — الأساس: الإعدادات، الاتصال بالخادم، التنبيهات، البحث عن العملاء، التصفح، تحميل البيانات، التنقل
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const API_BASE = "http://127.0.0.1:8000";

// ─── IN-MEMORY DB ─────────────────────────────────────────────────────────────
const DB = {
  customers: [],
  products: [],
  operations: [],
  serviceRecords: [],
  notifications: [],
  events: [],
  settings: {}
};

// ─── API ──────────────────────────────────────────────────────────────────────
async function apiCall(endpoint, options = {}) {
  if (options.body && typeof options.body === 'string') {
    options.headers = options.headers || {};
    options.headers['Content-Type'] = options.headers['Content-Type'] || 'application/json';
  }
  
  // Add timeout to prevent hanging requests
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
  
  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    
    if (!res.ok) {
      let msg = `خطأ HTTP ${res.status}`;
      try { const e = await res.json(); msg = e.detail || msg; } catch {}
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  } catch (e) {
    clearTimeout(timeoutId);
    if (e.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بالخادم');
    }
    throw e;
  }
}

// ─── TOAST ────────────────────────────────────────────────────────────────────
function toast(msg, type = 'success') {
  const t = document.getElementById('toast');
  if (!t) return;
  const key = type + '|' + msg;
  const dup = [...t.children].find(c => c.dataset.key === key);
  if (dup) { dup.classList.remove('bump'); void dup.offsetWidth; dup.classList.add('bump'); return; }
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
  const dur = type === 'error' ? 6500 : 3600;
  const el = document.createElement('div');
  el.className = `toast-item toast-${type}`;
  el.dataset.key = key;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.style.setProperty('--dur', dur + 'ms');
  el.innerHTML = `<span>${icons[type] || '•'}</span><span class="toast-msg">${msg}</span><button class="toast-x" aria-label="إغلاق">✕</button><i class="toast-bar"></i>`;
  let left = dur, t0 = 0, timer;
  const close = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  const run = () => { t0 = Date.now(); timer = setTimeout(close, left); el.classList.remove('paused'); };
  el.addEventListener('mouseenter', () => { clearTimeout(timer); left -= Date.now() - t0; el.classList.add('paused'); });
  el.addEventListener('mouseleave', run);
  el.querySelector('.toast-x').onclick = close;
  t.appendChild(el);
  while (t.children.length > 4) t.firstElementChild.remove();
  run();
}

// ─── FORMATTERS ───────────────────────────────────────────────────────────────
function fmt(n) { return Number(n || 0).toLocaleString('ar-DZ') + ' دج'; }
// تهريب النصوص قبل وضعها في HTML (أسماء فيها " أو < كانت تكسر النوافذ)
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// ─── نوافذ تأكيد داخلية ───
// confirm()/prompt() الأصلية في Electron على Windows تُفقد الحقول القدرة على الكتابة بعد إغلاقها
// (خلل معروف في Electron) — لذلك نستعمل نافذة داخلية بديلة ترجع Promise.
function uiDialog(msg, { input = null, value = '', type = 'text', okText = 'تأكيد', danger = false } = {}) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'ui-dialog-overlay';
    ov.innerHTML = `<div class="ui-dialog" role="alertdialog" aria-modal="true">
      <div class="ui-dialog-msg">${esc(msg).replace(/\n/g, '<br>')}</div>
      ${input ? `<input class="form-input ui-dialog-input" type="${type}" value="${esc(value)}" ${type === 'number' ? 'step="any"' : ''}>` : ''}
      <div class="ui-dialog-actions">
        <button class="btn btn-ghost" data-r="0">إلغاء</button>
        <button class="btn ${danger ? 'btn-red' : 'btn-blue'}" data-r="1">${okText}</button>
      </div></div>`;
    const prev = document.activeElement;
    const done = ok => {
      const v = input ? ov.querySelector('input').value : true;
      ov.remove();
      document.removeEventListener('keydown', onKey, true);
      try { prev && prev.focus && prev.focus({ preventScroll: true }); } catch (e) {}
      resolve(ok ? v : (input ? null : false));
    };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
    };
    ov.addEventListener('click', e => { if (e.target === ov) done(false); const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    (ov.querySelector('input') || ov.querySelector('[data-r="1"]')).focus();
    if (input) ov.querySelector('input').select();
  });
}
function uiConfirm(msg) { return uiDialog(msg, { danger: /حذف|استعادة/.test(msg) }); }
function uiPrompt(msg, value = '', type = 'text') { return uiDialog(msg, { input: true, value: value == null ? '' : value, type }); }

function custLabel(c) { return (c && (c.full_name || c.name || c.phone)) || (c && c.id ? 'عميل #' + c.id : 'زبون'); }
// جلب عميل واحد من الخادم (DB.customers يحتوي الصفحة الأولى فقط)
async function getCustomer(id) {
  const c = await apiCall(`/customers/${id}`);
  return { ...c, name: c.full_name || '', type: c.customer_type };
}
function getTypeLabel(t) {
  return { SALE: 'بيع', EXTINGUISHER_INSPECTION: 'فحص طفاية', EXTINGUISHER_REFILL: 'إعادة شحن', INSPECTION: 'فحص', REFILL: 'شحن' }[t] || t;
}
function getCatLabel(c) {
  return { fire_extinguisher: 'طفاية حريق', powder: 'بودرة', equipment: 'معدات', other: 'أخرى' }[c] || c;
}

// ─── GAUGE ────────────────────────────────────────────────────────────────────
// Radial dial indicator inspired by extinguisher pressure gauges: a colored
// ring (green/amber/red zone) that fills clockwise from the top. percent: 0-100.
function svgGauge(percent, opts = {}) {
  const size = opts.size || 44;
  const stroke = opts.stroke || 5;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent || 0));
  const dash = circumference * (p / 100);
  const zoneColor = opts.color || (p >= 66 ? 'var(--zone-safe)' : p >= 33 ? 'var(--zone-caution)' : 'var(--zone-danger)');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="gauge-svg" style="flex-shrink:0">
    <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="${stroke}"/>
    <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${zoneColor}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${(circumference - dash).toFixed(2)}"
      transform="rotate(-90 ${size/2} ${size/2})"/>
  </svg>`;
}

// ─── DEBOUNCE ─────────────────────────────────────────────────────────────────
function debounce(fn, wait) {
  let t;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

// Track whether global mousedown listener is already attached
let _customerSearchGlobalListener = false;

function setupCustomerSearch(inputId, hiddenId, preselectName, preselectId) {
  const input = document.getElementById(inputId);
  const hidden = document.getElementById(hiddenId);
  if (!input || !hidden) return;
  let dropdown = null;
  let timer = null;

  if (preselectName) input.value = preselectName;
  if (preselectId) hidden.value = String(preselectId);

  function ensureDropdown() {
    if (dropdown) return;
    dropdown = document.createElement('div');
    dropdown.className = 'cust-search-dropdown';
    hidden.parentElement.appendChild(dropdown);
  }

  async function doSearch(q) {
    ensureDropdown();
    if (!q || q.trim().length === 0) {
      dropdown.style.display = 'none';
      return;
    }
    try {
      const data = await apiCall(`/customers?search=${encodeURIComponent(q)}&size=20`);
      const list = data.items || [];
      if (list.length === 0) {
        dropdown.innerHTML = '<div class="cust-search-empty">لا توجد نتائج</div>';
      } else {
        dropdown.innerHTML = list.map(c => `
          <div class="cust-search-item" data-id="${c.id}" data-name="${esc(custLabel(c))}">
            <span class="cust-name">${c.customer_type === 'company' ? '🏢 ' : ''}${esc(c.full_name || 'بدون اسم')}</span>
            <span class="cust-phone">${esc(c.phone || '')}</span>
          </div>
        `).join('');
        dropdown.querySelectorAll('.cust-search-item').forEach(el => {
          el.addEventListener('mousedown', (e) => {
            e.preventDefault();
            newInput.value = el.dataset.name;
            hidden.value = el.dataset.id;
            dropdown.style.display = 'none';
            hidden.dispatchEvent(new Event('change'));
          });
        });
      }
      dropdown.style.display = 'block';
    } catch (e) {
      console.error('customer search error', e);
    }
  }

  // Remove old listeners before adding new ones to prevent accumulation
  const newInput = input.cloneNode(false);
  input.parentNode.replaceChild(newInput, input);

  newInput.addEventListener('input', () => {
    hidden.value = '';
    clearTimeout(timer);
    timer = setTimeout(() => doSearch(newInput.value), 200);
  });

  newInput.addEventListener('focus', () => {
    ensureDropdown();
    if (newInput.value && !hidden.value) doSearch(newInput.value);
  });
  // إغلاق القائمة عند مغادرة الحقل (المستمع العام القديم كان يعمل لأول نافذة فقط)
  newInput.addEventListener('blur', () => setTimeout(() => { if (dropdown) dropdown.style.display = 'none'; }, 150));

  // Attach global click listener only once
  if (!_customerSearchGlobalListener) {
    document.addEventListener('mousedown', (e) => {
      if (dropdown && !newInput.contains(e.target) && !dropdown.contains(e.target)) {
        dropdown.style.display = 'none';
      }
    });
    _customerSearchGlobalListener = true;
  }
}

// Restores focus + caret position to a search input after a full innerHTML re-render
let _lastRenderTime = 0;
function keepFocus(inputId, fn) {
  const now = Date.now();
  // Avoid re-rendering more than once every 200ms to prevent input lag
  if (now - _lastRenderTime < 200) {
    fn();
    return;
  }
  _lastRenderTime = now;
  const el = document.getElementById(inputId);
  const hadFocus = el && document.activeElement === el;
  const pos = hadFocus ? el.selectionStart : null;
  fn();
  if (hadFocus) {
    const ni = document.getElementById(inputId);
    if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch {} }
  }
}

// ─── PAGINATION ───────────────────────────────────────────────────────────────
const PAGER = {};
function getPager(key) {
  if (!PAGER[key]) PAGER[key] = { page: 1, size: 25 };
  return PAGER[key];
}
function paginateList(key, list) {
  const p = getPager(key);
  const totalPages = Math.max(1, Math.ceil(list.length / p.size));
  if (p.page > totalPages) p.page = totalPages;
  if (p.page < 1) p.page = 1;
  const start = (p.page - 1) * p.size;
  return {
    pageItems: list.slice(start, start + p.size),
    page: p.page, size: p.size, total: list.length, totalPages,
    start: list.length ? start + 1 : 0,
    end: Math.min(start + p.size, list.length)
  };
}
// Renderers registered per-section so pagination controls know how to redraw
const PAGE_RENDERERS = {
  customers:      () => renderCustomers(customersLastQ),
  products:       () => renderProducts('all'),
  inventory:      () => renderInventory(),
  operations:     () => renderOperations(operationsLastQ),
  serviceRecords: () => renderServiceRecords(serviceRecordsLastFilter),
  notifications:  () => renderNotifications(notificationsLastFilter),
  events:         () => renderEvents(),
  expenses:       () => loadExpenses(financePager.page),
  transactions:   () => loadTransactions(financePager.page)
};
function paginationBar(key, meta) {
  if (!meta.total) return '';
  const sizes = [10, 25, 50, 100];
  const start = (meta.page - 1) * meta.size + 1;
  const end = Math.min(meta.page * meta.size, meta.total);
  return `
  <div class="pagination-bar">
    <div class="pagination-info">عرض ${start}–${end} من ${meta.total}</div>
    <div class="pagination-controls">
      <select class="pagination-size" onchange="getPager('${key}').size=parseInt(this.value);getPager('${key}').page=1;PAGE_RENDERERS['${key}']();">
        ${sizes.map(s => `<option value="${s}" ${meta.size === s ? 'selected' : ''}>${s} / صفحة</option>`).join('')}
      </select>
      <button class="pagination-btn" ${meta.page <= 1 ? 'disabled' : ''} onclick="getPager('${key}').page=1;PAGE_RENDERERS['${key}']();">« الأولى</button>
      <button class="pagination-btn" ${meta.page <= 1 ? 'disabled' : ''} onclick="getPager('${key}').page--;PAGE_RENDERERS['${key}']();">‹ السابق</button>
      <span class="pagination-current">صفحة ${meta.page} من ${meta.total_pages || meta.totalPages}</span>
      <button class="pagination-btn" ${meta.page >= meta.total_pages || meta.page >= meta.totalPages ? 'disabled' : ''} onclick="getPager('${key}').page++;PAGE_RENDERERS['${key}']();">التالي ›</button>
      <button class="pagination-btn" ${meta.page >= meta.total_pages || meta.page >= meta.totalPages ? 'disabled' : ''} onclick="getPager('${key}').page=${meta.total_pages || meta.totalPages};PAGE_RENDERERS['${key}']();">الأخيرة »</button>
    </div>
  </div>`;
}

// ─── MOBILE SIDEBAR ───────────────────────────────────────────────────────────
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('active');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('active');
}

// ─── LOAD DATA ────────────────────────────────────────────────────────────────
async function loadData() {
  try {
    // Load core data with individual error handling so one failure doesn't block everything
    const [customers, products, operations, serviceRecords, notifications, health] = await Promise.allSettled([
      apiCall('/customers?size=25&page=1'),
      apiCall('/products?size=1000&page=1'),
      apiCall('/operations?size=25&page=1'),
      apiCall('/service-records?size=25&page=1'),
      apiCall('/notifications/?size=25&page=1'),
      apiCall('/notifications/health').catch(() => ({ status: 'unknown' }))
    ]);

    // Extract values, use empty arrays for failed requests
    const getValue = (result, fallback) => result.status === 'fulfilled' ? result.value : fallback;
    
    const customersData = getValue(customers, { items: [] });
    const productsData = getValue(products, { items: [] });
    const operationsData = getValue(operations, { items: [] });
    const serviceRecordsData = getValue(serviceRecords, { items: [] });
    const notificationsData = getValue(notifications, { items: [] });
    const healthData = getValue(health, { status: 'unknown' });

    DB.customers = (customersData.items || []).map(c => ({
      id: c.id,
      name: c.full_name,
      phone: c.phone || '',
      type: c.customer_type,
      address: c.address || '',
      nis: c.nis || '',
      nif: c.nif || '',
      commercial_register: c.commercial_register || '',
      bank_account: c.bank_account || '',
      created: (c.created_at || '').slice(0, 10)
    }));

    DB.products = (productsData.items || []).map(p => ({
      id: p.id,
      name: p.name,
      category: p.category,
      emoji: p.emoji || '🧯',
      price: p.price || 0,
      cost: p.cost_price || 0,
      qty: p.quantity || 0,
      minQty: p.min_quantity || 0,
      requiresService: p.requires_service_tracking || 0,
      serviceInterval: p.service_tracking_interval || 0
    }));

    DB.operations = (operationsData.items || []).map(o => ({
      id: o.id,
      customerId: o.customer_id,
      customerName: o.customer_name || '—',
      type: o.operation_type,
      total: o.total_amount || 0,
      date: (o.created_at || '').slice(0, 10),
      items: o.items || []
    }));

    DB.serviceRecords = (serviceRecordsData.items || []).map(r => ({
      id: r.id,
      customerId: r.customer_id,
      customerName: r.customer_name || '—',
      type: r.service_type,
      serviceDate: r.service_date,
      nextService: r.next_service_date || '—',
      status: r.reminder_status || 'upcoming'
    }));

    DB.notifications = notificationsData.items || [];

    // Update notification badge
    const manualCount = DB.notifications.filter(n => n.status === 'manual_required').length;
    const badge = document.getElementById('notifBadge');
    badge.style.display = manualCount > 0 ? 'inline-flex' : 'none';
    badge.textContent = manualCount;

    // Update connection status
    document.getElementById('connStatus').textContent = 'متصل بالخادم';

    // Update health status
    const healthDot = document.getElementById('healthDot');
    const healthDotTop = document.getElementById('healthDotTop');
    const healthText = document.getElementById('healthText');
    if (healthData && healthData.status === 'healthy') {
      if (healthDot) { healthDot.style.background = 'var(--success)'; healthDot.style.boxShadow = '0 0 6px var(--success)'; }
      if (healthDotTop) { healthDotTop.style.background = 'var(--success)'; healthDotTop.style.boxShadow = '0 0 6px var(--success)'; }
      if (healthText) healthText.textContent = `🟢 المزود متصل (${healthData.provider || 'SMS'})`;
      document.getElementById('connStatus').textContent = `🟢 المزود متصل (${healthData.provider || 'SMS'})`;
    } else if (healthData && healthData.status === 'down') {
      if (healthDot) { healthDot.style.background = 'var(--danger)'; healthDot.style.boxShadow = '0 0 6px var(--danger)'; }
      if (healthDotTop) { healthDotTop.style.background = 'var(--danger)'; healthDotTop.style.boxShadow = '0 0 6px var(--danger)'; }
      if (healthText) healthText.textContent = '🔴 المزود غير متصل';
      document.getElementById('connStatus').textContent = '🔴 المزود غير متصل';
    } else {
      if (healthDot) { healthDot.style.background = 'var(--warning)'; healthDot.style.boxShadow = '0 0 6px var(--warning)'; }
      if (healthDotTop) { healthDotTop.style.background = 'var(--warning)'; healthDotTop.style.boxShadow = '0 0 6px var(--warning)'; }
      if (healthText) healthText.textContent = '🟡 حالة غير معروفة';
      document.getElementById('connStatus').textContent = '🟡 حالة غير معروفة';
    }

    // Update DB info topbar (non-blocking)
    try {
      const dbInfo = await apiCall('/backup/info');
      if (dbInfo) {
        const dbName = document.getElementById('dbName');
        const dbSize = document.getElementById('dbSize');
        const lastBackup = document.getElementById('lastBackup');
        const backupCount = document.getElementById('backupCount');
        if (dbName) dbName.textContent = dbInfo.filename || 'app.db';
        if (dbSize) dbSize.textContent = (dbInfo.size_mb || 0) + ' MB';
        if (lastBackup) lastBackup.textContent = dbInfo.last_backup_at ? new Date(dbInfo.last_backup_at).toLocaleString('ar-DZ') : 'لا توجد';
        if (backupCount) backupCount.textContent = dbInfo.backup_count || 0;
      }
    } catch (e) {
      // ignore
    }

    return true;
  } catch (e) {
    document.getElementById('connStatus').textContent = 'خطأ في التحميل';
    toast('تعذّر تحميل البيانات: ' + e.message, 'error');
    
    // Show retry button in content area
    const content = document.getElementById('content');
    if (content) {
      content.innerHTML = `
        <div class="empty-state" style="padding:40px;text-align:center">
          <div class="empty-icon" style="font-size:48px">⚠️</div>
          <h3>فشل تحميل البيانات</h3>
          <p style="color:var(--gray-light);margin:12px 0">${e.message}</p>
          <button class="btn btn-red" id="retryLoadBtn" style="margin-top:16px">🔄 إعادة المحاولة</button>
        </div>
      `;
      document.getElementById('retryLoadBtn').onclick = () => {
        loadData().then(ok => { if (ok) showSection('dashboard'); });
      };
    }
    return false;
  }
}

// ─── NAVIGATION ───────────────────────────────────────────────────────────────
let currentSection = 'dashboard';

const SECTION_META = {
  dashboard:      { title: 'لوحة التحكم',        sub: 'نظرة شاملة على النشاط',          addLabel: '' },
  customers:      { title: 'العملاء',              sub: 'إدارة بيانات العملاء',            addLabel: '+ عميل جديد' },
  products:       { title: 'المنتجات',             sub: 'كتالوج المنتجات والأسعار',        addLabel: '+ منتج جديد' },
  inventory:      { title: 'المخزون',              sub: 'متابعة مستوى المخزون',            addLabel: '+ مخزون' },
  operations:     { title: 'العمليات',             sub: 'عمليات البيع والصيانة',           addLabel: '+ عملية جديدة' },
  serviceRecords: { title: 'سجلات الصيانة',       sub: 'جدولة ومتابعة الصيانة',           addLabel: '+ سجل صيانة' },
  notifications:  { title: 'الإشعارات',           sub: 'إرسال ومتابعة الرسائل',           addLabel: '' },
  events:         { title: 'سجل الأحداث',          sub: 'جميع الأحداث والعمليات',           addLabel: '' },
  invoices:       { title: 'تصميم الفاتورة',    sub: 'صمّم قالب الفاتورة الذي يُطبع من العمليات', addLabel: '' },
  finance:        { title: 'المالية',             sub: 'الإيرادات والمصروفات والأرباح',   addLabel: '' },
  settings:       { title: 'الإعدادات',           sub: 'إعدادات النظام والبوابات',         addLabel: '' }
};

function showSection(sec) {
  currentSection = sec;
  closeSidebar();

  // Active nav
  document.querySelectorAll('.nav-item').forEach(el => {
    const on = !!el.getAttribute('onclick')?.includes(`'${sec}'`);
    el.classList.toggle('active', on);
    if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });

  // Topbar
  const m = SECTION_META[sec] || {};
  document.getElementById('topbarTitle').textContent = m.title || sec;
  document.getElementById('topbarSub').textContent = m.sub || '';
  const addBtn = document.getElementById('addBtn');
  addBtn.textContent = m.addLabel || '';
  addBtn.style.display = m.addLabel ? '' : 'none';

  renderSection(sec);
  window.UX && UX.viewEnter(sec);
}

function openAddModal() {
  MODALS[currentSection]?.add();
}

// ─── RENDER SECTION ───────────────────────────────────────────────────────────
function renderSection(sec) {
  const c = document.getElementById('content');
  c.innerHTML = '';
  const map = {
    dashboard:      renderDashboard,
    customers:      () => renderCustomers(''),
    products:       () => renderProducts('all'),
    inventory:      renderInventory,
    operations:     renderOperations,
    serviceRecords: () => renderServiceRecords('all'),
    notifications:  () => renderNotifications('pending'),
    events:         () => renderEvents(),
    invoices:       renderInvoices,
    finance:        () => renderFinance('month'),
    settings:       renderSettings
  };
  (map[sec] || (() => { c.innerHTML = '<div class="empty-state"><div class="empty-icon">🚧</div><h3>قيد التطوير</h3></div>'; }))();
}
