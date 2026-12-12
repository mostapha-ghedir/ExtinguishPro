// FireForce — سجلات الصيانة
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── SERVICE RECORDS ──────────────────────────────────────────────────────────
let serviceRecordsLastFilter = 'all';
function renderServiceRecords(filter) {
  filter = filter || 'all';
  if (filter !== serviceRecordsLastFilter) getPager('serviceRecords').page = 1;
  serviceRecordsLastFilter = filter;

  const c = document.getElementById('content');
  
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div> جاري التحميل...</div>';
  
  Promise.all([
    apiCall('/service-records/stats'),
    apiCall(`/service-records/?filter=${encodeURIComponent(filter === 'all' ? '' : filter)}&size=${getPager('serviceRecords').size}&page=${getPager('serviceRecords').page}`)
  ]).then(([stats, data]) => {
    const list = data.items || [];
    const total = data.total || 0;
    const totalPages = data.total_pages || 1;
    const page = data.page || 1;
    const size = data.size || 25;
    const start = total ? (page - 1) * size + 1 : 0;
    const end = Math.min(page * size, total);
    
    const upcomingCount = stats.upcoming || 0;
    const noNotifCount = stats.no_notification || 0;
    const hasNotifCount = stats.has_notification || 0;

    c.innerHTML = `
    <div class="section-header">
      <div>
        <div class="section-title">سجلات الصيانة</div>
        <div class="section-sub">عرض ${start}–${end} من ${total} • ${upcomingCount} موعد قادم • تصبح «منجزة» تلقائياً عند تأكيد إرسال إشعارها</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button class="btn btn-red" onclick="generateMaintenanceNotifications()" style="font-size:13px;padding:8px 18px">🔔 إنشاء إشعارات الصيانة</button>
        <div class="filter-tabs">
          <button class="filter-tab ${filter === 'all' ? 'active' : ''}" onclick="renderServiceRecords('all')">الكل (${total})</button>
          <button class="filter-tab ${filter === 'upcoming' ? 'active' : ''}" onclick="renderServiceRecords('upcoming')">⏰ القادمة (${upcomingCount})</button>
          <button class="filter-tab ${filter === 'completed' ? 'active' : ''}" onclick="renderServiceRecords('completed')" title="تُنجز تلقائياً عند تأكيد إرسال إشعارها">✓ المنجزة (${stats.completed || 0})</button>
          <button class="filter-tab ${filter === 'no-notification' ? 'active' : ''}" onclick="renderServiceRecords('no-notification')">🔕 بدون إشعار (${noNotifCount})</button>
          <button class="filter-tab ${filter === 'has-notification' ? 'active' : ''}" onclick="renderServiceRecords('has-notification')">🔔 تم إنشاء إشعار (${hasNotifCount})</button>
        </div>
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th>#</th><th>العميل</th><th>النوع</th><th>تاريخ الخدمة</th><th>الخدمة القادمة</th><th>الحالة</th><th>الإجراءات</th>
        </tr></thead>
        <tbody>
        ${list.length
          ? list.map(r => `
            <tr>
              <td style="color:var(--gray-light);font-size:11px">${r.id}</td>
              <td><span class="entity-link" style="font-weight:600" onclick="showCustomerProfile(${r.customer_id})">${r.customer_name || '—'}</span></td>
              <td><span class="badge badge-info">${getTypeLabel(r.service_type)}</span></td>
              <td style="font-size:12px">${r.service_date || '—'}</td>
              <td style="font-size:12px;color:var(--gray-light)">${r.next_service_date || '—'}</td>
              <td><span class="badge ${r.reminder_status === 'completed' ? 'badge-success' : 'badge-warning'}">${r.reminder_status === 'completed' ? '✓ منجز' : '⏰ قادم'}</span></td>
              <td>
                ${r.reminder_status !== 'completed' ? `<button class="action-btn ok" onclick="completeService(${r.id})">✓ إتمام</button>` : ''}
                <button class="action-btn edit" onclick="editServiceRecord(${r.id})" title="تعديل">✏️</button>
                <button class="action-btn del" onclick="deleteServiceRecord(${r.id})">🗑️</button>
              </td>
            </tr>`).join('')
          : `<tr><td colspan="7"><div class="empty-state"><div class="empty-icon">🔧</div><h3>لا توجد سجلات</h3><p>أضف سجل صيانة جديداً</p></div></td></tr>`}
        </tbody>
      </table>
      ${paginationBar('serviceRecords', { page, size, total, totalPages })}
    </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}

function completeService(id) {
  apiCall(`/service-records/${id}/status?status=completed`, { method: 'PUT' })
    .then(() => { loadData().then(() => renderServiceRecords('all')); toast('تم تأكيد إتمام الصيانة ✓'); })
    .catch(e => toast(e.message, 'error'));
}

async function generateMaintenanceNotifications() {
  try {
    const btn = event.target;
    const originalText = btn.textContent;
    btn.textContent = 'جاري الفحص...';
    btn.disabled = true;

    const res = await apiCall('/service-records/generate-notifications', { method: 'POST' });
    const msg = `تم فحص: ${res.checked} سجل\nمؤهل للإشعار: ${res.qualified}\nتم إنشاء: ${res.created}\nتم تجاوزها (موجودة مسبقاً): ${res.skipped_existing}\nتم تجاوزها (لا يوجد هاتف): ${res.skipped_no_phone}`;
    toast(msg, 'success');
    loadData().then(() => {
      renderServiceRecords('all');
      const currentSection = document.querySelector('.nav-item.active')?.dataset?.section;
      if (currentSection === 'notifications') {
        renderNotifications('pending');
      }
    });
  } catch (e) {
    toast('فشل إنشاء الإشعارات: ' + e.message, 'error');
  } finally {
    const btn = document.querySelector('[onclick="generateMaintenanceNotifications()"]');
    if (btn) {
      btn.textContent = '🔔 إنشاء إشعارات الصيانة';
      btn.disabled = false;
    }
  }
}

async function deleteServiceRecord(id) {
  if (!(await uiConfirm('هل تريد حذف هذا السجل؟' ))) return;
  apiCall(`/service-records/${id}`, { method: 'DELETE' })
    .then(() => { loadData().then(() => renderServiceRecords('all')); toast('تم حذف السجل'); })
    .catch(e => toast('لم يتم الحذف: ' + e.message, 'error'));
}

async function editServiceRecord(id) {
  try {
    const record = await apiCall(`/service-records/${id}`);
    modal(`
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">✏️ تعديل سجل الصيانة #${record.id}</div>
        <button class="modal-close" onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <input type="hidden" id="editSrCustomerId" value="${record.customer_id}">
        <div class="form-group">
          <label class="form-label">نوع الخدمة</label>
          <select class="form-select" id="editSrType">
            <option value="INSPECTION" ${record.service_type === 'INSPECTION' ? 'selected' : ''}>فحص</option>
            <option value="REFILL" ${record.service_type === 'REFILL' ? 'selected' : ''}>إعادة شحن</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">تاريخ الخدمة</label>
          <input class="form-input" id="editSrServiceDate" type="date" value="${record.service_date || ''}">
        </div>
        <div class="form-group">
          <label class="form-label">الخدمة القادمة</label>
          <input class="form-input" id="editSrNextDate" type="date" value="${record.next_service_date || ''}">
        </div>
        <div class="form-group">
          <label class="form-label">ملاحظات</label>
          <textarea class="form-textarea" id="editSrNotes" rows="3">${record.notes || ''}</textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-primary" onclick="saveServiceRecordEdit(${record.id})">💾 حفظ التعديلات</button>
      </div>
    </div>`);
  } catch (e) {
    toast('خطأ في تحميل السجل: ' + e.message, 'error');
  }
}

async function saveServiceRecordEdit(id) {
  const customer_id = parseInt(document.getElementById('editSrCustomerId').value) || null;
  const service_type = document.getElementById('editSrType').value;
  const service_date = document.getElementById('editSrServiceDate').value || null;
  const next_service_date = document.getElementById('editSrNextDate').value || null;
  const notes = document.getElementById('editSrNotes').value.trim() || null;

  if (!customer_id) { toast('العميل مطلوب', 'error'); return; }

  closeModal();
  toast('جاري الحفظ...', 'info');

  try {
    await apiCall(`/service-records/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ customer_id, service_type, service_date, next_service_date, notes })
    });
    toast('تم تعديل سجل الصيانة بنجاح ✓', 'success');
    loadData().then(() => renderServiceRecords('all'));
  } catch (e) {
    toast('فشل التعديل: ' + e.message, 'error');
  }
}
