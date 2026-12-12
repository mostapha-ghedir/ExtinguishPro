// FireForce — المالية: قائمة دخل حقيقية (إيرادات − تكلفة بضاعة − مصاريف) ومقارنة بالفترة السابقة
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── FINANCE ───────────────────────────────────────────────────────────────────
const FIN = { period: 'month', start: '', end: '', txPage: 1, exPage: 1, txSearch: '', txType: '' };
let financePeriod = 'month'; // للتوافق
const FIN_PERIODS = [['day', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['last_month', 'الشهر الماضي'], ['year', 'هذه السنة'], ['all', 'الكل'], ['custom', 'فترة محددة']];
const FIN_CATS = ['إيجار', 'رواتب وأجور', 'كهرباء وماء', 'هاتف وإنترنت', 'نقل ووقود', 'صيانة معدات', 'ضرائب ورسوم', 'تأمين', 'مشتريات متفرقة', 'أخرى'];

// ── أدوات ──
const finNum = n => Number(n || 0).toLocaleString('ar-DZ', { maximumFractionDigits: 0 });
function finDelta(cur, prev, inverse = false) {
  if (prev == null) return '';
  if (!prev && !cur) return '<span class="fin-delta flat">— لا تغيير</span>';
  if (!prev) return `<span class="fin-delta ${inverse ? 'down' : 'up'}">جديد هذه الفترة</span>`;
  const pct = (cur - prev) / Math.abs(prev) * 100;
  if (Math.abs(pct) < 0.5) return '<span class="fin-delta flat">≈ نفس الفترة السابقة</span>';
  const good = inverse ? pct < 0 : pct > 0;
  return `<span class="fin-delta ${good ? 'up' : 'down'}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}% عن الفترة السابقة</span>`;
}
function finQuery() {
  const p = new URLSearchParams({ period: FIN.period });
  if (FIN.period === 'custom') { if (FIN.start) p.set('start', FIN.start); if (FIN.end) p.set('end', FIN.end || FIN.start); }
  return p;
}
function finRange(ov) { return { start_date: ov.start, end_date: ov.end }; }
function finTypeLabel(t) { return ({ SALE: 'بيع', EXTINGUISHER_INSPECTION: 'فحص طفاية', EXTINGUISHER_REFILL: 'إعادة شحن' })[t] || t; }

function finBars(rows, max, color) {
  if (!rows.length) return '<div class="fin-empty">لا توجد بيانات في هذه الفترة</div>';
  return rows.map(r => `<div class="fin-bar-row"><div class="fin-bar-top"><span>${esc(r.label)}</span><b>${fmt(r.value)}</b></div>
    <div class="fin-bar"><i style="width:${max ? Math.max(2, r.value / max * 100) : 0}%;background:${color}"></i></div>${r.sub ? `<div class="fin-bar-sub">${r.sub}</div>` : ''}</div>`).join('');
}

// ── مخطط أعمدة SVG: إيرادات مقابل تكاليف ──
function finChart(series, granularity) {
  if (!series.length) return '<div class="fin-empty">لا توجد معاملات في هذه الفترة</div>';
  const W = 760, H = 220, padL = 8, padB = 26, padT = 10, n = series.length;
  const max = Math.max(1, ...series.map(s => Math.max(s.revenue, s.costs)));
  const bw = Math.min(26, (W - padL) / n * 0.75), step = (W - padL) / n;
  const y = v => padT + (H - padT - padB) * (1 - v / max);
  const every = Math.ceil(n / 12);
  const bars = series.map((s, i) => {
    const cx = padL + step * i + step / 2, h1 = (H - padB) - y(s.revenue), h2 = (H - padB) - y(s.costs);
    const lbl = granularity === 'month' ? s.label.slice(2) : s.label.slice(5);
    return `<g><title>${s.label}\nالإيرادات: ${fmt(s.revenue)}\nالتكاليف: ${fmt(s.costs)}</title>
      <rect x="${cx - bw / 2 - 1}" y="${y(s.revenue)}" width="${bw / 2}" height="${h1}" rx="2" fill="#3FA66B"/>
      <rect x="${cx + 1}" y="${y(s.costs)}" width="${bw / 2}" height="${h2}" rx="2" fill="#E2432B"/>
      ${i % every === 0 ? `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#7C818B">${lbl}</text>` : ''}</g>`;
  }).join('');
  const grid = [0.25, 0.5, 0.75, 1].map(f => `<line x1="0" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="rgba(255,255,255,.06)"/>
    <text x="${W - 2}" y="${y(max * f) - 3}" text-anchor="end" font-size="9.5" fill="#7C818B">${finNum(max * f)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;direction:ltr" role="img" aria-label="الإيرادات مقابل التكاليف">${grid}${bars}</svg>
    <div class="fin-legend"><span><i style="background:#3FA66B"></i> الإيرادات</span><span><i style="background:#E2432B"></i> التكاليف (بضاعة + مصاريف)</span></div>`;
}

// ── الصفحة ──
function renderFinance(period) {
  if (period) FIN.period = period;
  financePeriod = FIN.period;
  const c = document.getElementById('content');
  c.innerHTML = `
  <div class="section-header">
    <div><div class="section-title">💰 المالية</div><div class="section-sub" id="finSub">قائمة الدخل: الإيرادات − تكلفة البضاعة − المصاريف = صافي الربح</div></div>
    <button class="btn btn-red" onclick="openExpenseModal()">+ إضافة مصروف</button>
  </div>
  <div class="filter-tabs" id="finPeriods" style="margin-bottom:12px">
    ${FIN_PERIODS.map(([k, l]) => `<button class="filter-tab ${FIN.period === k ? 'active' : ''}" onclick="finSetPeriod('${k}')">${l}</button>`).join('')}
  </div>
  <div id="finCustom" class="evt-custom" style="display:${FIN.period === 'custom' ? 'flex' : 'none'}">
    من <input type="date" class="form-input" value="${FIN.start}" onchange="FIN.start=this.value;finReload()">
    إلى <input type="date" class="form-input" value="${FIN.end}" onchange="FIN.end=this.value;finReload()">
  </div>
  <div id="finOverview"><div class="loading-wrap"><div class="spinner"></div> جاري الحساب...</div></div>
  <div class="dash-card" style="margin-top:20px">
    <div class="dash-card-title">💸 المصاريف التشغيلية <span style="text-transform:none;font-weight:500">(إيجار، رواتب، كهرباء... — لا تشمل شراء البضاعة)</span></div>
    <div id="finExpenses"></div>
  </div>
  <div class="dash-card" style="margin-top:20px">
    <div class="dash-card-title">📒 السجل المالي</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <input class="search-input" id="finTxSearch" placeholder="بحث في السجل..." style="width:220px" oninput="finTxSearchInput(this.value)" value="${esc(FIN.txSearch)}">
      <div class="filter-tabs" id="finTxTabs"></div>
      <button class="btn btn-ghost" style="margin-inline-start:auto;font-size:12px;padding:7px 14px" onclick="finExportCSV()">📤 تصدير Excel</button>
    </div>
    <div id="finTransactions"></div>
  </div>`;
  finDrawTabs();
  finReload();
}
function finDrawTabs() {
  const t = document.getElementById('finTxTabs'); if (!t) return;
  t.innerHTML = [['', 'الكل'], ['revenue', 'إيرادات'], ['expense', 'مصاريف']].map(([k, l]) =>
    `<button class="filter-tab ${FIN.txType === k ? 'active' : ''}" onclick="FIN.txType='${k}';FIN.txPage=1;finDrawTabs();loadTransactions()">${l}</button>`).join('');
}
function finSetPeriod(k) {
  FIN.period = k; FIN.txPage = 1; FIN.exPage = 1;
  document.querySelectorAll('#finPeriods .filter-tab').forEach((b, i) => b.classList.toggle('active', FIN_PERIODS[i][0] === k));
  document.getElementById('finCustom').style.display = k === 'custom' ? 'flex' : 'none';
  if (k !== 'custom' || (FIN.start)) finReload();
}
let _finTimer = null;
function finTxSearchInput(v) { clearTimeout(_finTimer); _finTimer = setTimeout(() => { FIN.txSearch = v.trim(); FIN.txPage = 1; loadTransactions(); }, 350); }

let FIN_OV = null;
async function finReload() {
  const box = document.getElementById('finOverview'); if (!box) return;
  try {
    const ov = await apiCall('/finance/overview?' + finQuery().toString());
    FIN_OV = ov;
    if (!document.getElementById('finOverview')) return;
    const cu = ov.current, pv = ov.previous;
    document.getElementById('finSub').textContent = `الفترة: ${ov.start} → ${ov.end}`;
    const netColor = cu.net_profit >= 0 ? 'var(--success)' : 'var(--danger)';
    const maxType = Math.max(0, ...ov.by_type.map(t => t.total));
    const maxCat = Math.max(0, ...ov.opex_by_category.map(t => t.total));
    box.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-icon green">💰</div><div><div class="stat-val">${fmt(cu.revenue)}</div><div class="stat-label">الإيرادات (${cu.operations_count} عملية)</div>${finDelta(cu.revenue, pv && pv.revenue)}</div></div>
      <div class="stat-card"><div class="stat-icon orange">📦</div><div><div class="stat-val">${fmt(cu.cogs)}</div><div class="stat-label">تكلفة البضاعة المباعة</div>${finDelta(cu.cogs, pv && pv.cogs, true)}</div></div>
      <div class="stat-card"><div class="stat-icon red">💸</div><div><div class="stat-val">${fmt(cu.opex)}</div><div class="stat-label">المصاريف التشغيلية</div>${finDelta(cu.opex, pv && pv.opex, true)}</div></div>
      <div class="stat-card"><div class="stat-icon blue">📈</div><div><div class="stat-val" style="color:${netColor}">${fmt(cu.net_profit)}</div><div class="stat-label">صافي الربح</div>${finDelta(cu.net_profit, pv && pv.net_profit)}</div></div>
    </div>

    <div class="dash-grid">
      <div class="dash-card">
        <div class="dash-card-title">🧾 قائمة الدخل</div>
        <div class="fin-pl">
          <div class="fin-pl-row"><span>الإيرادات</span><b style="color:var(--success)">${fmt(cu.revenue)}</b></div>
          <div class="fin-pl-row sub"><span>− تكلفة البضاعة المباعة</span><b>${fmt(cu.cogs)}</b></div>
          <div class="fin-pl-row total"><span>= الربح الإجمالي <small>(هامش ${cu.margin_pct.toFixed(1)}%)</small></span><b>${fmt(cu.gross_profit)}</b></div>
          <div class="fin-pl-row sub"><span>− المصاريف التشغيلية</span><b>${fmt(cu.opex)}</b></div>
          <div class="fin-pl-row net ${cu.net_profit >= 0 ? 'pos' : 'neg'}"><span>= صافي الربح</span><b>${fmt(cu.net_profit)}</b></div>
        </div>
        <div class="fin-kv">
          <div><span>متوسط قيمة العملية</span><b>${fmt(cu.avg_ticket)}</b></div>
          <div><span>قيمة المخزون (بسعر الشراء)</span><b>${fmt(ov.inventory.cost_value)}</b></div>
          <div><span>قيمة المخزون (بسعر البيع)</span><b>${fmt(ov.inventory.retail_value)}</b></div>
          <div><span>منتجات تحت الحد الأدنى</span><b style="color:${ov.inventory.low_stock ? 'var(--warning)' : 'inherit'}">${ov.inventory.low_stock}</b></div>
        </div>
      </div>
      <div class="dash-card">
        <div class="dash-card-title">📊 الإيرادات مقابل التكاليف ${ov.granularity === 'month' ? '(شهرياً)' : '(يومياً)'}</div>
        ${finChart(ov.series, ov.granularity)}
      </div>
    </div>

    <div class="dash-grid">
      <div class="dash-card"><div class="dash-card-title">⚡ الإيرادات حسب النوع</div>
        ${finBars(ov.by_type.map(t => ({ label: `${finTypeLabel(t.type)} (${t.count})`, value: t.total })), maxType, '#3FA66B')}
        <div class="dash-card-title" style="margin-top:20px">💸 المصاريف حسب التصنيف</div>
        ${finBars(ov.opex_by_category.map(t => ({ label: t.category, value: t.total })), maxCat, '#E2432B')}
      </div>
      <div class="dash-card"><div class="dash-card-title">🏆 الأكثر ربحاً</div>
        ${ov.top_products.length ? `<table class="fin-mini"><thead><tr><th>المنتج</th><th>الكمية</th><th>الإيراد</th><th>الربح</th></tr></thead><tbody>
          ${ov.top_products.map(p => `<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${fmt(p.revenue)}</td><td style="color:${p.profit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(p.profit)}</td></tr>`).join('')}</tbody></table>` : '<div class="fin-empty">لا توجد مبيعات</div>'}
        <div class="dash-card-title" style="margin-top:20px">👥 أفضل الزبائن</div>
        ${ov.top_customers.length ? `<table class="fin-mini"><thead><tr><th>الزبون</th><th>العمليات</th><th>الإجمالي</th></tr></thead><tbody>
          ${ov.top_customers.map(p => `<tr><td>${esc(p.name)}</td><td>${p.count}</td><td>${fmt(p.total)}</td></tr>`).join('')}</tbody></table>` : '<div class="fin-empty">لا توجد مبيعات لزبائن مسجلين</div>'}
      </div>
    </div>`;
    loadExpenses(); loadTransactions();
  } catch (e) {
    box.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>تعذّر تحميل البيانات المالية</h3><p>${esc(e.message)}</p></div>`;
  }
}

// ── المصاريف اليدوية ──
async function loadExpenses(page) {
  if (page) FIN.exPage = page;
  const box = document.getElementById('finExpenses'); if (!box || !FIN_OV) return;
  try {
    const q = new URLSearchParams({ page: FIN.exPage, size: 10, ...finRange(FIN_OV) });
    const data = await apiCall('/expenses/?' + q.toString());
    const list = data.expenses || [];
    box.innerHTML = list.length ? `
      <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>التصنيف</th><th>الوصف</th><th>المبلغ</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr><td style="white-space:nowrap">${new Date(e.expense_date).toLocaleDateString('ar-DZ')}</td><td><span class="badge badge-gray">${esc(e.category)}</span></td>
        <td>${esc(e.description)}${e.notes ? `<div style="font-size:11px;color:var(--gray-light)">${esc(e.notes)}</div>` : ''}</td>
        <td style="font-weight:700;color:var(--danger)">${fmt(e.amount)}</td>
        <td style="white-space:nowrap"><button class="action-btn" onclick="editExpense(${e.id})">✏️</button> <button class="action-btn danger" onclick="deleteExpense(${e.id})">🗑️</button></td></tr>`).join('')}
      </tbody></table>
      ${paginationBar('finEx', { page: data.page, size: 10, total: data.total, totalPages: data.total_pages })}</div>
      <div class="fin-total-line">مجموع مصاريف الفترة: <b>${fmt(data.sum_amount)}</b></div>`
      : `<div class="fin-empty">لا توجد مصاريف مسجلة في هذه الفترة. سجّل الإيجار والرواتب والكهرباء... لتحصل على صافي ربح حقيقي.</div>`;
  } catch (e) { box.innerHTML = `<div class="fin-empty">${esc(e.message)}</div>`; }
}

// ── السجل المالي ──
async function loadTransactions(page) {
  if (page) FIN.txPage = page;
  const box = document.getElementById('finTransactions'); if (!box || !FIN_OV) return;
  try {
    const q = new URLSearchParams({ page: FIN.txPage, size: 15, ...finRange(FIN_OV) });
    if (FIN.txSearch) q.set('search', FIN.txSearch);
    if (FIN.txType) q.set('type_filter', FIN.txType);
    const data = await apiCall('/finance/transactions?' + q.toString());
    const list = data.transactions || [];
    box.innerHTML = list.length ? `
      <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>النوع</th><th>المبلغ</th><th>التكلفة</th><th>الربح</th></tr></thead><tbody>
      ${list.map(t => `<tr>
        <td style="white-space:nowrap;font-size:12px">${new Date(t.date).toLocaleDateString('ar-DZ')}</td>
        <td>${esc(t.description)}${t.operation_id ? ` <span style="color:var(--gray-light);font-size:11px">#${t.operation_id}</span>` : ''}</td>
        <td><span class="badge ${t.type === 'revenue' ? 'badge-success' : 'badge-danger'}">${t.type === 'revenue' ? 'إيراد' : 'مصروف'}</span></td>
        <td style="font-weight:700;color:${t.type === 'revenue' ? 'var(--success)' : 'var(--danger)'}">${t.type === 'revenue' ? '+' : '−'} ${fmt(t.amount)}</td>
        <td style="color:var(--gray-light)">${t.type === 'revenue' ? fmt(t.cost) : '—'}</td>
        <td style="color:${t.profit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmt(t.profit)}</td></tr>`).join('')}
      </tbody></table>
      ${paginationBar('finTx', { page: data.page, size: 15, total: data.total, totalPages: data.total_pages })}</div>
      <div class="fin-total-line">إيرادات: <b style="color:var(--success)">${fmt(data.sum_revenue)}</b> &nbsp;•&nbsp; مصاريف: <b style="color:var(--danger)">${fmt(data.sum_expense)}</b></div>`
      : '<div class="fin-empty">لا توجد معاملات مطابقة</div>';
  } catch (e) { box.innerHTML = `<div class="fin-empty">${esc(e.message)}</div>`; }
}
// أزرار الترقيم العامة تستدعي PAGE_RENDERERS[key]
PAGE_RENDERERS.finEx = () => loadExpenses(getPager('finEx').page);
PAGE_RENDERERS.finTx = () => loadTransactions(getPager('finTx').page);

async function finExportCSV() {
  if (!FIN_OV) return;
  try {
    const q = new URLSearchParams({ page: 1, size: 100000, ...finRange(FIN_OV) });
    if (FIN.txSearch) q.set('search', FIN.txSearch);
    if (FIN.txType) q.set('type_filter', FIN.txType);
    const d = await apiCall('/finance/transactions?' + q.toString());
    const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['التاريخ', 'البيان', 'النوع', 'المبلغ', 'التكلفة', 'الربح'].map(cell).join(',')].concat(
      d.transactions.map(t => [t.date.slice(0, 10), t.description, t.type === 'revenue' ? 'إيراد' : 'مصروف', t.amount, t.cost, t.profit].map(cell).join(',')));
    const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `finance_${FIN_OV.start}_${FIN_OV.end}.csv`; a.click(); URL.revokeObjectURL(a.href);
  } catch (e) { toast('فشل التصدير: ' + e.message, 'error'); }
}

// ── نافذة المصروف ──
async function saveExpense() {
  const category = document.getElementById('expenseCategory').value.trim();
  const description = document.getElementById('expenseDescription').value.trim() || category;
  const amount = parseFloat(document.getElementById('expenseAmount').value);
  const date = document.getElementById('expenseDate').value;
  const notes = document.getElementById('expenseNotes').value.trim();
  if (!category || !(amount > 0) || !date) { toast('أدخل التصنيف والمبلغ (أكبر من صفر) والتاريخ', 'error'); return; }
  try {
    const id = document.getElementById('expenseId')?.value;
    // التاريخ كنص محلي (الظهر) حتى لا يتحول لليوم السابق بفرق التوقيت
    const body = { category, description, amount, expense_date: `${date}T12:00:00`, notes };
    await apiCall(id ? `/expenses/${id}` : '/expenses/', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
    toast(id ? 'تم تعديل المصروف ✓' : 'تمت إضافة المصروف ✓', 'success');
    closeModal();
    FIN.exPage = 1; finReload();
  } catch (e) { toast('فشل حفظ المصروف: ' + e.message, 'error'); }
}
function editExpense(id) {
  apiCall(`/expenses/${id}`).then(x => {
    document.getElementById('expenseId').value = x.id;
    document.getElementById('expenseCategory').value = x.category;
    document.getElementById('expenseDescription').value = x.description;
    document.getElementById('expenseAmount').value = x.amount;
    document.getElementById('expenseDate').value = String(x.expense_date).slice(0, 10);
    document.getElementById('expenseNotes').value = x.notes || '';
    document.getElementById('expenseModalTitle').textContent = 'تعديل مصروف';
    openModal('expenseModal');
  }).catch(e => toast('فشل تحميل المصروف: ' + e.message, 'error'));
}
async function deleteExpense(id) {
  if (!(await uiConfirm('هل تريد حذف هذا المصروف؟'))) return;
  apiCall(`/expenses/${id}`, { method: 'DELETE' })
    .then(() => { toast('تم حذف المصروف', 'success'); finReload(); })
    .catch(e => toast('لم يتم الحذف: ' + e.message, 'error'));
}
function openExpenseModal() {
  ['expenseId', 'expenseCategory', 'expenseDescription', 'expenseAmount', 'expenseNotes'].forEach(i => document.getElementById(i).value = '');
  const d = new Date(); document.getElementById('expenseDate').value = evtLocalDate(d);
  document.getElementById('expenseModalTitle').textContent = 'إضافة مصروف';
  openModal('expenseModal');
}
