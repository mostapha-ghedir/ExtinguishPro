// FireForce — سجل الأحداث (جدول زمني مقروء)
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── EVENTS ───────────────────────────────────────────────────────────────────
let currentEventFilter = 'all'; // يُستعمل من core.js للتوافق
const EVT = { q: '', cat: '', period: 'week', start: '', end: '', tech: false };

const EVT_CATS = {
  operations:      { icon: '⚡', label: 'العمليات' },
  customers:       { icon: '👥', label: 'العملاء' },
  products:        { icon: '🧯', label: 'المنتجات' },
  notifications:   { icon: '🔔', label: 'الإشعارات' },
  service_records: { icon: '🔧', label: 'الصيانة' },
  expenses:        { icon: '💸', label: 'المصاريف' },
  settings:        { icon: '⚙️', label: 'الإعدادات' },
  backup:          { icon: '💾', label: 'النسخ الاحتياطي' },
};
const EVT_PERIODS = [['today', 'اليوم'], ['week', '7 أيام'], ['month', '30 يوماً'], ['all', 'الكل'], ['custom', 'فترة محددة']];

// لون النقطة حسب طبيعة الحدث
function evtTone(type = '') {
  if (/delet|fail|error|remov/.test(type)) return 'danger';
  if (/creat|added|success|sent|complet/.test(type)) return 'success';
  if (/updat|edit|renew|settings/.test(type)) return 'info';
  return 'gray';
}
function evtLocalDate(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
function evtRange() {
  const today = new Date(), day = ms => evtLocalDate(new Date(today.getTime() - ms * 86400000));
  if (EVT.period === 'today') return { start: evtLocalDate(today), end: evtLocalDate(today) };
  if (EVT.period === 'week') return { start: day(6), end: evtLocalDate(today) };
  if (EVT.period === 'month') return { start: day(29), end: evtLocalDate(today) };
  if (EVT.period === 'custom') return { start: EVT.start, end: EVT.end };
  return { start: '', end: '' };
}
function evtParams(extra = {}) {
  const r = evtRange(), p = new URLSearchParams(extra);
  if (EVT.cat) p.set('category', EVT.cat);
  if (EVT.q) p.set('search', EVT.q);
  if (r.start) p.set('start_date', r.start);
  if (r.end) p.set('end_date', r.end);
  if (EVT.tech) p.set('include_technical', 'true');
  return p;
}
function evtDayLabel(key) {
  const today = evtLocalDate(new Date()), yest = evtLocalDate(new Date(Date.now() - 86400000));
  if (key === today) return 'اليوم';
  if (key === yest) return 'أمس';
  return new Date(key + 'T12:00:00').toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function renderEvents() {
  const c = document.getElementById('content');
  if (!document.getElementById('eventsShell')) {
    c.innerHTML = `
    <div id="eventsShell">
      <div class="section-header">
        <div>
          <div class="section-title">📋 سجل الأحداث</div>
          <div class="section-sub" id="evtSub">ما الذي حدث في المحل ومتى</div>
        </div>
        <button class="btn btn-ghost" onclick="exportEventsCSV()">📤 تصدير Excel</button>
      </div>
      <div class="evt-toolbar">
        <div class="search-wrapper" style="flex:1;min-width:220px"><input class="search-input" id="eventSearch" placeholder="ابحث: اسم عميل، منتج، رقم عملية..." value="${esc(EVT.q)}" oninput="evtSearchInput(this.value)"></div>
        <div class="filter-tabs" id="evtPeriods"></div>
        <label class="evt-tech"><input type="checkbox" id="evtTech" ${EVT.tech ? 'checked' : ''} onchange="EVT.tech=this.checked;evtReset()"> إظهار الأحداث التقنية</label>
      </div>
      <div id="evtCustom" class="evt-custom" style="display:none">
        من <input type="date" class="form-input" id="eventStartDate" value="${EVT.start}" onchange="EVT.start=this.value;evtReset()">
        إلى <input type="date" class="form-input" id="eventEndDate" value="${EVT.end}" onchange="EVT.end=this.value;evtReset()">
      </div>
      <div class="filter-tabs" id="evtCats" style="margin:12px 0 16px"></div>
      <div id="eventsBody"><div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div></div>
    </div>`;
  }
  evtDrawChips();
  loadEventsList();
}

let _evtTimer = null;
function evtSearchInput(v) { clearTimeout(_evtTimer); _evtTimer = setTimeout(() => { EVT.q = v.trim(); evtReset(); }, 350); }
function evtReset() { getPager('events').page = 1; evtDrawChips(); loadEventsList(); }

function evtDrawChips(counts) {
  const per = document.getElementById('evtPeriods');
  if (per) per.innerHTML = EVT_PERIODS.map(([k, l]) => `<button class="filter-tab ${EVT.period === k ? 'active' : ''}" onclick="EVT.period='${k}';document.getElementById('evtCustom').style.display='${k === 'custom' ? 'flex' : 'none'}';evtReset()">${l}</button>`).join('');
  const cu = document.getElementById('evtCustom'); if (cu) cu.style.display = EVT.period === 'custom' ? 'flex' : 'none';
  const cats = document.getElementById('evtCats');
  if (cats) {
    const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null;
    cats.innerHTML = `<button class="filter-tab ${!EVT.cat ? 'active' : ''}" onclick="EVT.cat='';evtReset()">الكل${total != null ? ` (${total})` : ''}</button>` +
      Object.entries(EVT_CATS).filter(([k]) => !counts || counts[k] || EVT.cat === k).map(([k, v]) =>
        `<button class="filter-tab ${EVT.cat === k ? 'active' : ''}" onclick="EVT.cat='${k}';evtReset()">${v.icon} ${v.label}${counts && counts[k] ? ` (${counts[k]})` : ''}</button>`).join('');
  }
}

async function loadEventsList() {
  const body = document.getElementById('eventsBody'); if (!body) return;
  const p = getPager('events');
  try {
    const [data, counts] = await Promise.all([
      apiCall('/events?' + evtParams({ page: p.page, size: p.size })),
      apiCall('/events/categories?' + (() => { const q = evtParams(); q.delete('category'); return q.toString(); })())
    ]);
    if (!document.getElementById('eventsBody')) return;
    evtDrawChips(counts);
    const list = data.items || [];
    document.getElementById('evtSub').textContent = data.total ? `${data.total} حدث` : 'ما الذي حدث في المحل ومتى';
    if (!list.length) {
      body.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><h3>لا توجد أحداث في هذه الفترة</h3><p>جرّب توسيع الفترة أو إزالة التصفية.</p></div>`;
      return;
    }
    // تجميع حسب اليوم
    const groups = [];
    list.forEach(e => {
      const key = e.timestamp ? evtLocalDate(e.timestamp) : '—';
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) { g = { key, items: [] }; groups.push(g); }
      g.items.push(e);
    });
    body.innerHTML = `<div class="evt-list">` + groups.map(g => `
      <div class="evt-day">
        <div class="evt-day-title">${evtDayLabel(g.key)} <span>${g.items.length}</span></div>
        ${g.items.map(e => {
          const cat = EVT_CATS[e.category] || { icon: '•', label: e.category || 'أخرى' };
          const t = e.timestamp ? new Date(e.timestamp).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }) : '';
          return `<div class="evt-row tone-${evtTone(e.event_type)}">
            <div class="evt-ico">${cat.icon}</div>
            <div class="evt-main"><div class="evt-msg">${esc(e.message || '—')}</div><div class="evt-meta">${esc(cat.label)}</div></div>
            <div class="evt-time">${t}</div>
          </div>`;
        }).join('')}
      </div>`).join('') + `</div>` + paginationBar('events', { page: data.page, size: data.size, total: data.total, totalPages: data.total_pages });
  } catch (e) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${esc(e.message)}</p></div>`;
  }
}

function exportEventsCSV() {
  window.open(API_BASE + '/events/export?' + evtParams().toString(), '_blank');
}
