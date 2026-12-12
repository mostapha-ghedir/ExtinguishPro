// FireForce — الإشعارات
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
const NOTIF = { tab: 'pending', q: '' };
let notificationsLastFilter = 'pending'; // للتوافق
const NOTIF_TABS = [
  ['pending', '⏳ بانتظار الإرسال'], ['sent', '✅ تم الإرسال'], ['failed', '❌ فشلت'],
  ['manual', '✍️ إرسال يدوي'], ['scheduled', '📅 مجدولة'], ['all', 'الكل']
];
// أسماء قديمة تُحوَّل للتبويبات الجديدة
function notifTabName(f) { return ({ manual_required: 'manual', confirmed: 'sent', today: 'all', week: 'all', month: 'all' })[f] || f || 'pending'; }

function notifStatusName(st) {
  return ({ pending: 'بانتظار الإرسال', scheduled: 'مجدولة', sending: 'جاري الإرسال', sent: 'تم الإرسال', confirmed: 'مؤكدة', manual_sent: 'أُرسلت يدوياً', failed: 'فشلت', manual_required: 'إرسال يدوي' })[st] || st || '—';
}
function notifStatusBadge(n) {
  if (n.status === 'sent' && n.confirmation_status === 'pending') return '<span class="badge badge-warning">📨 أُرسلت — بانتظار تأكيد الوصول</span>';
  const m = {
    pending: ['badge-warning', '⏳ بانتظار الإرسال'], scheduled: ['badge-info', '📅 مجدولة'],
    sent: ['badge-success', '✅ تم الإرسال'], confirmed: ['badge-success', '✅ تم الإرسال والتأكيد'], manual_sent: ['badge-success', '✅ أُرسلت يدوياً'],
    failed: ['badge-danger', '❌ فشل الإرسال'], manual_required: ['badge-danger', '✍️ تحتاج إرسالاً يدوياً'], sending: ['badge-info', '⌛ جاري الإرسال']
  }[n.status] || ['badge-gray', n.status];
  return `<span class="badge ${m[0]}">${m[1]}</span>`;
}
function notifRecordChip(n) {
  if (!n.service_record_id) return '<span style="color:var(--gray-light);font-size:11px">—</span>';
  const kind = n.service_type === 'INSPECTION' ? 'فحص' : 'إعادة شحن';
  if (n.record_status === 'completed') return `<span class="badge badge-success" title="أُنجز تلقائياً بعد تأكيد إرسال الإشعار">🟢 ${kind}: منجز</span>`;
  return `<span class="badge badge-gray">⏰ ${kind}${n.next_service_date ? ' — ' + n.next_service_date : ''}</span>`;
}
function notifActions(n) {
  const b = (cls, fn, label, title) => `<button class="action-btn ${cls}" onclick="${fn}(${n.id})" title="${title || ''}">${label}</button>`;
  let a = '';
  if (n.status === 'pending') a = b('ok', 'retryNotif', '📤 إرسال الآن', 'إرسال عبر البوابة') + b('', 'manualSendRow', '✍️ أرسلتها بنفسي', 'سجّل أنك أرسلتها يدوياً');
  else if (n.status === 'sent' && n.confirmation_status === 'pending') a = b('ok', 'confirmSent', '✔️ وصلت', 'تأكيد وصول الرسالة — يُنجز سجل الصيانة') + b('', 'confirmNotDelivered', '❌ لم تصل', 'ستعود للمحاولة لاحقاً');
  else if (n.status === 'failed') a = b('ok', 'retryNotif', '🔄 إعادة المحاولة') + b('', 'manualSendRow', '✍️ أرسلتها بنفسي');
  else if (n.status === 'manual_required') a = b('', 'manualSend', '📋 نسخ الرسالة', 'انسخ الرسالة وأرسلها من هاتفك') + b('ok', 'manualSendRow', '✍️ تم الإرسال');
  else if (['sent', 'confirmed', 'manual_sent'].includes(n.status)) a = b('', 'retryNotif', '🔄 إعادة إرسال');
  return a + b('edit', 'editNotification', '✏️', 'تعديل') + b('del', 'deleteNotification', '🗑️', 'حذف');
}

let _notifTimer = null;
function notifSearchInput(v) { clearTimeout(_notifTimer); _notifTimer = setTimeout(() => { NOTIF.q = v.trim(); getPager('notifications').page = 1; loadNotificationsList(); }, 350); }
function notifSetTab(t) { NOTIF.tab = t; notificationsLastFilter = t; getPager('notifications').page = 1; renderNotifications(t); }

function renderNotifications(filter) {
  if (filter) NOTIF.tab = notifTabName(filter);
  notificationsLastFilter = NOTIF.tab;
  const c = document.getElementById('content');
  c.innerHTML = `
  <div class="section-header">
    <div>
      <div class="section-title">🔔 مركز الإشعارات</div>
      <div class="section-sub" id="notifSub">تذكيرات الصيانة التي تُرسل لعملائك</div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-red" id="notifSendBtn" onclick="startSendingAll()">🚀 إرسال المعلّقة</button>
      <button class="btn btn-ghost" onclick="stopSendingAll()" title="إيقاف الإرسال الجاري">⏹ إيقاف</button>
      <details class="more-menu">
        <summary class="btn btn-ghost">⋯ المزيد</summary>
        <div class="more-menu-list">
          <button onclick="openManualSendModal()">✉️ إرسال رسالة جديدة</button>
          <button onclick="openSendAllModal()">📤 إرسال بخيارات مخصصة</button>
          <button onclick="retryAllFailed()">🔄 إعادة إرسال كل الفاشلة</button>
          <button onclick="confirmAllSent()">🟢 تأكيد كل المرسلة (إنجاز الصيانة)</button>
          <button onclick="renderNotificationLog()">📋 سجل محاولات الإرسال</button>
          <hr>
          <button onclick="recoverScheduled()">🛠️ ترميم الجدولة</button>
          <button onclick="fixOldNotifications()">🛠️ إصلاح الإشعارات القديمة</button>
        </div>
      </details>
    </div>
  </div>
  <div class="alert alert-info" style="margin-bottom:14px"><span>💡 عند <b>تأكيد إرسال</b> إشعار تذكير (تلقائياً من البوابة أو بزر «وصلت / أرسلتها بنفسي») يتحول <b>سجل الصيانة المرتبط به إلى «منجز» تلقائياً</b>، وإذا تبيّن أنها لم تصل يعود «قادماً».</span></div>
  <div class="evt-toolbar">
    <div class="search-wrapper" style="flex:1;min-width:220px"><input class="search-input" id="notifSearch" placeholder="ابحث بالاسم أو الهاتف أو نص الرسالة..." value="${esc(NOTIF.q)}" oninput="notifSearchInput(this.value)"></div>
    <div class="filter-tabs" id="notifTabs"></div>
  </div>
  <div id="notifBody"><div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div></div>`;
  loadNotificationsList();
}

async function loadNotificationsList() {
  const body = document.getElementById('notifBody'); if (!body) return;
  const p = getPager('notifications');
  try {
    const q = new URLSearchParams({ tab: NOTIF.tab, page: p.page, size: p.size });
    if (NOTIF.q) q.set('search', NOTIF.q);
    const [data, counts] = await Promise.all([apiCall('/notifications/list?' + q.toString()), apiCall('/notifications/counts')]);
    if (!document.getElementById('notifBody')) return;
    const list = data.items || [];
    DB.notifications = list; // تستعملها دوال الإجراءات (إعادة إرسال، نسخ الرسالة...)
    const badge = document.getElementById('notifBadge');
    if (badge) { const need = (counts.manual || 0) + (counts.failed || 0); badge.style.display = need > 0 ? 'inline-flex' : 'none'; badge.textContent = need; }
    document.getElementById('notifTabs').innerHTML = NOTIF_TABS.map(([k, l]) =>
      `<button class="filter-tab ${NOTIF.tab === k ? 'active' : ''}" onclick="notifSetTab('${k}')">${l}${counts[k] ? ` (${counts[k]})` : ''}</button>`).join('');
    document.getElementById('notifSub').textContent = `${counts.pending || 0} بانتظار الإرسال • ${counts.failed || 0} فشلت • ${counts.manual || 0} تحتاج إرسالاً يدوياً`;
    const sendBtn = document.getElementById('notifSendBtn');
    if (sendBtn) sendBtn.textContent = counts.pending ? `🚀 إرسال المعلّقة (${counts.pending})` : '🚀 إرسال المعلّقة';
    if (!list.length) {
      const msgs = { pending: ['🎉', 'لا توجد إشعارات بانتظار الإرسال', 'عندما يقترب موعد صيانة عميل سيظهر تذكيره هنا (أو أنشئها من «سجلات الصيانة»).'],
        failed: ['✅', 'لا توجد إشعارات فاشلة', ''], manual: ['✅', 'لا شيء يحتاج إرسالاً يدوياً', ''] };
      const m = NOTIF.q ? ['🔍', 'لا توجد نتائج مطابقة', 'جرّب كلمة بحث أخرى.'] : (msgs[NOTIF.tab] || ['🔔', 'لا توجد إشعارات', '']);
      body.innerHTML = `<div class="empty-state"><div class="empty-icon">${m[0]}</div><h3>${m[1]}</h3><p>${m[2]}</p></div>`;
      return;
    }
    body.innerHTML = `<div class="table-wrap"><div class="scroll-x"><table>
      <thead><tr><th>العميل</th><th>الرسالة</th><th>حالة الإشعار</th><th>سجل الصيانة</th><th>التاريخ</th><th>الإجراءات</th></tr></thead><tbody>
      ${list.map(n => {
        const when = n.sent_at || n.failed_at || n.created_at;
        const err = n.last_error && ['failed', 'manual_required'].includes(n.status) ? `<div class="notif-err" title="${esc(n.last_error)}">⚠️ ${esc(n.last_error.length > 70 ? n.last_error.slice(0, 70) + '…' : n.last_error)}</div>` : '';
        return `<tr>
          <td><div style="font-weight:600">${n.customer_name ? esc(n.customer_name) : '—'}</div><div style="direction:ltr;text-align:right;font-size:11.5px;color:var(--gray-light)">${esc(n.phone_number || '—')}</div></td>
          <td class="notif-msg" title="${esc(n.message || '')}">${esc(n.message || '—')}${err}</td>
          <td>${notifStatusBadge(n)}${n.retry_count ? `<div style="font-size:11px;color:var(--gray-light);margin-top:3px">محاولات: ${n.retry_count}/${n.max_retries || 3}</div>` : ''}</td>
          <td>${notifRecordChip(n)}</td>
          <td style="font-size:12px;color:var(--gray-light);white-space:nowrap">${when ? new Date(when).toLocaleString('ar-DZ', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
          <td><div class="notif-actions">${notifActions(n)}</div></td>
        </tr>`;
      }).join('')}
      </tbody></table></div>
      ${paginationBar('notifications', { page: data.page, size: data.size, total: data.total, totalPages: data.total_pages })}
    </div>`;
  } catch (e) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${esc(e.message)}</p></div>`;
  }
}
// ترقيم الصفحات العام يستدعي PAGE_RENDERERS.notifications → نحدّث القائمة فقط
PAGE_RENDERERS.notifications = () => (document.getElementById('notifBody') ? loadNotificationsList() : renderNotifications());

function renderNotificationLog() {
  const c = document.getElementById('content');
  const p = getPager('logs');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';

  apiCall(`/logs?page=${p.page}&size=${p.size}`).then(data => {
    const logs = data.items || [];
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || p.page;
    const size = data.size || p.size;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);

    c.innerHTML = `
    <div class="section-header">
      <div>
        <div class="section-title">📋 سجل الإشعارات</div>
        <div class="section-sub">عرض ${start}–${end} من ${total} محاولة</div>
      </div>
      <button class="btn btn-ghost" onclick="renderNotifications('pending')">🔙 رجوع للإشعارات</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>#</th><th>إشعار ID</th><th>الرقم</th><th>المحاولة</th><th>الحالة قبل</th><th>الحالة بعد</th><th>ناجح</th><th>الخطأ</th><th>التاريخ</th></tr></thead>
        <tbody>
        ${logs.length
          ? logs.map(l => `
            <tr>
              <td style="color:var(--gray-light);font-size:11px">${l.id}</td>
              <td>${l.notification_id}</td>
              <td style="direction:ltr;font-size:11px">${l.phone_number || '—'}</td>
              <td>${l.attempt_number}</td>
              <td><span class="badge badge-gray">${notifStatusName(l.status_before)}</span></td>
              <td><span class="badge ${l.status_after === 'sent' ? 'badge-success' : l.status_after === 'failed' || l.status_after === 'manual_required' ? 'badge-danger' : 'badge-warning'}">${l.status_after || '—'}</span></td>
              <td>${l.success ? '✅' : '❌'}</td>
              <td style="font-size:11px;color:var(--gray-light);max-width:200px;overflow:hidden;text-overflow:ellipsis">${l.error_message || '—'}</td>
              <td style="font-size:11px;color:var(--gray-light)">${l.created_at ? new Date(l.created_at).toLocaleString('ar-DZ') : '—'}</td>
            </tr>`).join('')
          : `<tr><td colspan="9"><div class="empty-state"><div class="empty-icon">📋</div><h3>لا توجد سجلات</h3></div></td></tr>`}
        </tbody>
      </table>
      ${paginationBar('logs', { page, size, total, totalPages })}
    </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}

let sendAbortController = null;

async function startSendingAll() {
  if (sendAbortController) {
    toast('الإرسال جاري بالفعل', 'warning');
    return;
  }
  if (!(await uiConfirm('هل تريد بدء إرسال جميع الاشعارات المعلقة؟\nسيتم إرسالها تلقائياً باستخدام الإعدادات المحفوظة واحترام الحدود.' ))) return;
  sendAbortController = new AbortController();
  toast('جاري بدء الإرسال...', 'info');
  apiCall('/notifications/send-all', {
    method: 'POST',
    body: JSON.stringify({ providers: null }),
    signal: sendAbortController.signal
  }).then(res => {
    sendAbortController = null;
    const msg = res.sent > 0 ? `تم إرسال ${res.sent} إشعار بنجاح` : '';
    const failMsg = res.failed > 0 ? `فشل إرسال ${res.failed} إشعار` : '';
    const totalMsg = res.total > 0 ? `من أصل ${res.total} إشعار` : '';
    toast([msg, failMsg, totalMsg, res.message].filter(Boolean).join(' • ') || 'تم الإرسال', res.sent > 0 ? 'success' : 'info');
    loadData().then(() => renderNotifications(getCurrentFilter()));
  }).catch(e => {
    sendAbortController = null;
    if (e.name === 'AbortError') {
      toast('تم إيقاف الإرسال', 'warning');
    } else {
      toast(e.message, 'error');
    }
  });
}

function stopSendingAll() {
  if (sendAbortController) {
    sendAbortController.abort();
    sendAbortController = null;
    toast('تم إيقاف الإرسال', 'warning');
  } else {
    toast('لا يوجد إرسال جاري', 'info');
  }
}

function openManualSendModal() {
  modal(`
  <div class="modal-box">
    <div class="modal-header">
      <div class="modal-title">✉️ إرسال إشعار جديد</div>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body">
      <div class="form-group">
        <label class="form-label">رقم المستلم *</label>
        <input class="form-input" id="ms_phone" placeholder="+213xxxxxxxxx" dir="ltr" required>
      </div>
      <div class="form-group">
        <label class="form-label">الرسالة *</label>
        <textarea class="form-textarea" id="ms_message" rows="3" placeholder="أدخل نص الرسالة..."></textarea>
      </div>
      <div class="form-group">
        <label class="form-label">المزود</label>
        <select class="form-select" id="ms_provider">
          <option value="sms_gateway" selected>📡 SMS Gateway (Android Local Server)</option>
          <option value="test">🧪 Test Mode (Simulation - no real SMS)</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">تاريخ الجدولة (اختياري)</label>
        <input class="form-input" id="ms_scheduled" type="datetime-local">
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-red" onclick="sendManual()">✓ إرسال</button>
    </div>
  </div>`);
}

function sendManual() {
  const phone = document.getElementById('ms_phone').value.trim();
  const message = document.getElementById('ms_message').value.trim();
  const provider = document.getElementById('ms_provider').value;
  const scheduled = document.getElementById('ms_scheduled').value;
  
  if (!phone || !message) { toast('أدخل الرقم والرسالة', 'error'); return; }
  
  const body = {
    phone_number: phone,
    message: message,
    provider: provider,
    scheduled_at: scheduled || null
  };
  
  apiCall('/notifications/send-manual', { method: 'POST', body: JSON.stringify(body) })
    .then(res => {
      closeModal();
      toast('تم إرسال الإشعار بنجاح ✓', 'success');
      loadData();
    })
    .catch(e => toast(e.message, 'error'));
}

function openResendModal(id) {
  const n = DB.notifications.find(x => x.id === id);
  if (!n) return;
  
  modal(`
  <div class="modal-box">
    <div class="modal-header">
      <div class="modal-title">📲 إعادة إرسال المرسل إلى: ${n.phone_number || '—'}</div>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body">
      <p style="margin-bottom:12px;color:var(--gray-light)">أدخل بيانات المزود لإعادة الإرسال. سيتم استخدام هذه البيانات فقط لهذا الإرسال.</p>
      <div class="form-group">
        <label class="form-label">مفتاح API *</label>
        <input class="form-input" id="rs_api_key" type="password" placeholder="uk_..." dir="ltr" required>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">رقم المرسل *</label>
          <input class="form-input" id="rs_sender" placeholder="+213xxxxxxxxx" dir="ltr" required>
        </div>
        <div class="form-group">
          <label class="form-label">رقم المستلم *</label>
          <input class="form-input" id="rs_recipient" placeholder="+213xxxxxxxxx" dir="ltr" required value="${n.phone_number || ''}">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">رسائل التغيير (اختياري)</label>
        <textarea class="form-textarea" id="rs_message" rows="2" placeholder="اترك فارغاً لاستخدام الرسالة الأصلية">${n.message || ''}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label">رابط الخادم</label>
        <input class="form-input" id="rs_server" type="password" value="https://api.httpsms.com" dir="ltr">
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-red" onclick="doResend(${id})">✓ إعادة إرسال</button>
    </div>
  </div>`);
}

function doResend(id) {
  const body = {
    api_key: document.getElementById('rs_api_key').value.trim(),
    sender_phone: document.getElementById('rs_sender').value.trim(),
    recipient_phone: document.getElementById('rs_recipient').value.trim(),
    message: document.getElementById('rs_message').value.trim() || null,
    server_url: document.getElementById('rs_server').value.trim() || null
  };
  
  if (!body.api_key || !body.sender_phone || !body.recipient_phone) {
    toast('املأ جميع الحقول المطلوبة', 'error'); return;
  }
  
  closeModal();
  toast('جاري إعادة الإرسال...', 'info');
  
  apiCall(`/notifications/${id}/resend`, { method: 'POST', body: JSON.stringify(body) })
    .then(res => {
      if (res.status === 'sent') {
        toast('تم إعادة الإرسال بنجاح ✓', 'success');
        loadData().then(() => renderNotifications('failed'));
      } else {
        toast('فشل الإرسال: ' + (res.error || 'خطأ غير محدد'), 'error');
      }
    })
    .catch(e => toast(e.message, 'error'));
}

async function manualSendRow(id) {
  const n = DB.notifications.find(x => x.id === id);
  if (!n) return;
  if (!(await uiConfirm('هل أرسلت هذه الرسالة بنفسك للعميل؟\nسيُسجَّل كمُرسَل، ويصبح سجل الصيانة المرتبط «منجزاً» تلقائياً.' ))) return;
  apiCall(`/notifications/${id}/confirm-send`, { method: 'POST' })
    .then(() => {
      toast('تم تسجيل الإرسال ✓ — سجل الصيانة أصبح منجزاً', 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

function getCurrentFilter() { return NOTIF.tab; }

async function markAsSent(id) {
  if (!(await uiConfirm('هل تم إرسال هذه الرسالة فعلياً؟\nسيصبح سجل الصيانة المرتبط «منجزاً» تلقائياً.' ))) return;
  apiCall(`/notifications/${id}/confirm-send`, { method: 'POST' })
    .then(() => {
      toast('تم تأكيد الإرسال ✓ — سجل الصيانة أصبح منجزاً', 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

async function confirmSent(id) {
  if (!(await uiConfirm('هل وصلت هذه الرسالة للعميل فعلاً؟\nسيصبح سجل الصيانة المرتبط «منجزاً» تلقائياً.' ))) return;
  apiCall(`/notifications/${id}/confirm-send`, { method: 'POST' })
    .then(() => {
      toast('تم تأكيد الوصول ✓ — سجل الصيانة أصبح منجزاً', 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

async function confirmNotDelivered(id) {
  if (!(await uiConfirm('هل لم تصل هذه الرسالة للهاتف فعلياً؟\nسيتم تحديث الحالة إلى "فشل" لإعادة الإرسال لاحقاً.' ))) return;
  apiCall(`/notifications/${id}/confirm-not-delivered`, { method: 'POST' })
    .then(() => {
      toast('تم تسجيل عدم الوصول ✓', 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

async function confirmAllSent() {
  if (!(await uiConfirm('هل تريد تأكيد كل الإشعارات المرسلة بانتظار التأكيد؟\nستصبح سجلات الصيانة المرتبطة بها «منجزة».' ))) return;
  apiCall('/notifications/confirm-all', { method: 'POST' })
    .then(res => {
      toast(`تم تأكيد ${res.updated} إشعار ✓`, 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

async function confirmDelivery(id, status) {
  if (!(await uiConfirm('هل تريد تأكيد وصول هذه الرسالة؟' ))) return;
  apiCall(`/notifications/confirm`, {
    method: 'POST',
    body: JSON.stringify({ notification_id: id, confirmation_status: status, confirmation_provider: 'manual' })
  }).then(() => {
    toast('تم تأكيد التسليم ✓');
    loadData().then(() => renderNotifications(getCurrentFilter()));
  }).catch(e => toast(e.message, 'error'));
}

function openSendAllModal() {
  modal(`
  <div class="modal-box">
    <div class="modal-header">
      <div class="modal-title">📤 إرسال جميع الإشعارات المعلقة</div>
      <button class="modal-close" onclick="closeModal()">✕</button>
    </div>
    <div class="modal-body">
      <p style="margin-bottom:12px;color:var(--gray-light)">اختر مزود/مزودي الرسائل لإرسال الإشعارات المعلقة:</p>
      <div class="form-group">
        <label class="form-label">المزود</label>
        <div style="display:flex;flex-direction:column;gap:8px">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" id="sendall_sms_gateway" checked>
            <span>📡 SMS Gateway (Android Local Server)</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" id="sendall_test">
            <span>🧪 Test Mode (Simulation - no real SMS)</span>
          </label>
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
      <button class="btn btn-red" onclick="sendAllNotifications()">✓ بدء الإرسال</button>
    </div>
  </div>`);
}

function applySendAllPreset(preset) {
  const httpsms = document.getElementById('sendall_httpsms');
  const smsGateway = document.getElementById('sendall_sms_gateway');
  if (!smsGateway || !test) return;

  smsGateway.checked = preset.includes('sms_gateway');
  if (test) test.checked = preset.includes('test');
}

async function sendAllNotifications() {
  const providers = [];
  if (document.getElementById('sendall_sms_gateway')?.checked) providers.push('sms_gateway');
  if (document.getElementById('sendall_test')?.checked) providers.push('test');

  if (providers.length === 0) {
    toast('اختر مزود واحد على الأقل', 'error');
    return;
  }

  if (!(await uiConfirm(`هل تريد إرسال جميع الإشعارات المعلقة عبر ${providers.length > 1 ? 'المزودات المختارة' : 'المزود المختار'}؟\nسيتم إرسال الإشعارات تلقائيًا واحترام الحدود اليومية والساعية.` ))) return;

  closeModal();
  toast('جاري بدء إرسال الإشعارات...', 'info');

  apiCall('/notifications/send-all', {
    method: 'POST',
    body: JSON.stringify({ providers: providers })
  }).then(res => {
    const msg = res.sent > 0 ? `تم إرسال ${res.sent} إشعار بنجاح` : '';
    const failMsg = res.failed > 0 ? `فشل إرسال ${res.failed} إشعار` : '';
    const totalMsg = res.total > 0 ? `من أصل ${res.total} إشعار معلق` : '';
    toast([msg, failMsg, totalMsg, res.message].filter(Boolean).join(' • ') || 'لا توجد إشعارات معلقة', res.sent > 0 ? 'success' : 'info');
    loadData().then(() => renderNotifications('pending'));
  }).catch(e => toast(e.message, 'error'));
}

async function recoverScheduled() {
  if (!(await uiConfirm('هل تريد ترميم الإشعارات؟\nسيتم تحويل الإشعارات المرتبطة بسجلات صيانة مستقبلية إلى حالة مجدول.' ))) return;
  apiCall('/notifications/recover-scheduled', { method: 'POST' })
    .then(res => {
      toast(res.message || 'تم الترميم بنجاح ✓');
      loadData().then(() => renderNotifications('all'));
    })
    .catch(e => toast(e.message, 'error'));
}

async function fixOldNotifications() {
  if (!(await uiConfirm('هل تريد إصلاح الإشعارات القديمة؟\nسيتم تحويل الإشعارات المرتبطة بخدمات مستقبلية إلى مجدول، وتلك المتأخرة إلى يدوي.' ))) return;
  apiCall('/notifications/fix-old-notifications', { method: 'POST' })
    .then(res => {
      toast(res.message || 'تم الإصلاح ✓');
      renderNotifications('pending');
    })
    .catch(e => toast(e.message, 'error'));
}

async function retryAllFailed() {
  if (!(await uiConfirm('هل تريد إعادة إرسال جميع الإشعارات الفاشلة؟'))) return;
  try {
    const d = await apiCall('/notifications/list?tab=failed&size=500&page=1');
    let ok = 0;
    for (const n of d.items || []) { try { await apiCall(`/notifications/${n.id}/retry`, { method: 'POST' }); ok++; } catch (e) {} }
    toast(`تمت إعادة محاولة ${ok} من ${(d.items || []).length} إشعار`, ok ? 'success' : 'warning');
    renderNotifications('failed');
  } catch (e) { toast(e.message, 'error'); }
}

async function retryNotif(id) {
  const n = DB.notifications.find(x => x.id === id);
  if (!n) return;
  const msg = n.status === 'pending'
    ? 'هل تريد إعادة إرسال هذا الإشعار؟'
    : 'هل تريد إعادة إرسال هذا الإشعار المرسل؟\nسيتم إعادة المحاولة بنفس مزود الخدمة.';
  if (!(await uiConfirm(msg ))) return;
  apiCall(`/notifications/${id}/retry`, { method: 'POST' })
    .then(() => {
      toast('تمت إعادة الإرسال ✓', 'success');
      loadData().then(() => renderNotifications(getCurrentFilter()));
    })
    .catch(e => toast(e.message, 'error'));
}

function manualSend(id) {
  const n = DB.notifications.find(n => n.id === id);
  if (!n) return;
  navigator.clipboard.writeText(n.message).then(
    () => toast('تم نسخ الرسالة — أرسلها يدوياً إلى ' + n.phone_number, 'info')
  ).catch(() => {
    uiPrompt('الرسالة (انسخها يدوياً):', n.message);
  });
}
