// FireForce — التصدير وإجراءات صفوف الإشعارات
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── EXPORT ───────────────────────────────────────────────────────────────────
function exportData() {
  const d = {
    exportDate:    new Date().toISOString(),
    customers:     DB.customers,
    products:      DB.products,
    operations:    DB.operations,
    serviceRecords: DB.serviceRecords
  };
  const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fireforce_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  toast('تم تصدير البيانات ✓', 'info');
}

// ─── NOTIFICATION ROW ACTIONS ─────────────────────────────────────────────────
async function editNotification(id) {
  try {
    const n = await apiCall(`/notifications/id/${id}`);
    modal(`
    <div class="modal-box">
      <div class="modal-header">
        <div class="modal-title">✏️ تعديل إشعار #${n.id}</div>
        <button class="modal-close" onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label class="form-label">الرقم</label>
          <input class="form-input" id="editNotifPhone" value="${n.phone_number || ''}" dir="ltr">
        </div>
        <div class="form-group">
          <label class="form-label">الرسالة *</label>
          <textarea class="form-textarea" id="editNotifMessage" rows="3">${n.message || ''}</textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
        <button class="btn btn-primary" onclick="saveNotificationEdit(${n.id})">💾 حفظ</button>
      </div>
    </div>`);
  } catch (e) {
    toast('خطأ في تحميل الإشعار: ' + e.message, 'error');
  }
}

async function saveNotificationEdit(id) {
  const phone_number = document.getElementById('editNotifPhone').value.trim();
  const message = document.getElementById('editNotifMessage').value.trim();
  if (!message) { toast('الرسالة مطلوبة', 'error'); return; }
  closeModal();
  toast('جاري الحفظ...', 'info');
  try {
    await apiCall(`/notifications/id/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ phone_number, message })
    });
    toast('تم تعديل الإشعار ✓', 'success');
    loadData().then(() => renderNotifications(getCurrentFilter()));
  } catch (e) {
    toast('فشل التعديل: ' + e.message, 'error');
  }
}

async function deleteNotification(id) {
  if (!(await uiConfirm('هل تريد حذف هذا الإشعار؟' ))) return;
  try {
    await apiCall(`/notifications/id/${id}`, { method: 'DELETE' });
    toast('تم حذف الإشعار', 'success');
    const currentFilter = getCurrentFilter();
    renderNotifications(currentFilter);
  } catch (e) {
    toast('لم يتم الحذف: ' + e.message, 'error');
  }
}

async function confirmManualSend(id) {
  if (!(await uiConfirm('هل تم إرسال هذه الرسالة يدوياً؟\nبعد التأكيد ستظهر كمرسلة.' ))) return;
  try {
    await apiCall(`/notifications/${id}/confirm-send`, { method: 'POST' });
    toast('تم تأكيد الإرسال اليدوي ✓', 'success');
    loadData().then(() => renderNotifications(getCurrentFilter()));
  } catch (e) {
    toast(e.message, 'error');
  }
}

function scrollTable(containerId, amount) {
  const container = document.getElementById(containerId);
  if (container) {
    container.scrollBy({ left: amount, behavior: 'smooth' });
  }
}
