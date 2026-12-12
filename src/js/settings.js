// FireForce — الإعدادات والنسخ الاحتياطي
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

function renderSettings() {
  const c = document.getElementById('content');
  c.innerHTML = '<div class="loading-wrap"><div class="spinner"></div></div>';

  apiCall('/notifications/settings').then(s => {
    DB.settings = s || {};
    c.innerHTML = `
    <div class="section-header">
      <div class="section-title">⚙️ إعدادات النظام</div>
    </div>
    <div class="dash-grid" style="grid-template-columns:1fr 1fr">
        <div class="dash-card">
          <div class="dash-card-title">📱 بوابة الرسائل</div>
          <div class="form-group">
            <label class="form-label">مزود الخدمة</label>
            <select class="form-select" id="default_provider" disabled>
              <option value="sms_gateway" selected>📡 SMS Gateway (Android Local Server)</option>
            </select>
            <p style="font-size:11px;color:var(--gray-light);margin-top:6px">النظام يعمل بمزود SMS Gateway المحلي فقط.</p>
          </div>
          
          <div id="sms_gateway_fields">
            <div class="form-group">
              <label class="form-label">رابط الخادم المحلي</label>
              <input class="form-input" id="sms_gateway_url" value="${s.sms_gateway_url || 'http://localhost:8080'}" placeholder="http://192.168.1.5:8080" dir="ltr">
            </div>
            <div class="form-group">
              <label class="form-label">اسم المستخدم</label>
              <input class="form-input" id="sms_gateway_username" value="${s.sms_gateway_username || ''}" placeholder="admin" dir="ltr">
            </div>
            <div class="form-group">
              <label class="form-label">كلمة المرور</label>
              <input class="form-input" id="sms_gateway_password" type="password" value="${s.sms_gateway_password || ''}" placeholder="••••••••">
            </div>
          </div>
          
          <div class="form-group">
            <label class="form-checkbox">
              <input type="checkbox" id="sms_enabled" ${s.sms_enabled ? 'checked' : ''}>
              <span>تفعيل إرسال الرسائل النصية</span>
            </label>
          </div>
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-ghost" onclick="testConnection()" style="font-size:13px">🔌 اختبار الاتصال</button>
          </div>
        </div>
      <div class="dash-card">
        <div class="dash-card-title">⏰ إعدادات التذكير</div>
        <div class="form-group">
          <label class="form-label">قالب الرسالة</label>
          <textarea class="form-textarea" id="reminder_template" rows="3">${s.default_reminder_template || 'تذكير: صيانة {service_type} للعميل {customer_name} بتاريخ {date}'}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">مهلة الصيانة (أشهر)</label>
          <input class="form-input" id="reminder_delay" type="number" min="1" value="${s.reminder_delay_months || 6}">
        </div>
        <div class="form-group">
          <label class="form-label">فترة التذكير (أيام قبل الموعد)</label>
          <input class="form-input" id="notification_lead_days" type="number" min="1" value="${s.notification_lead_days || 10}">
        </div>
        <div class="dash-card-title" style="margin-top:16px">🛡️ حماية من السبام</div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">انتظار بين الرسائل (ثا)</label>
            <input class="form-input" id="delay_msgs" type="number" value="${s.delay_between_messages_seconds || 7}">
          </div>
          <div class="form-group">
            <label class="form-label">حد رسائل/ساعة</label>
            <input class="form-input" id="max_hourly" type="number" value="${s.max_messages_per_hour || 30}">
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">حد رسائل/يوم</label>
          <input class="form-input" id="max_daily" type="number" value="${s.max_messages_per_day || 200}">
        </div>
      </div>
    </div>
    <div class="dash-card" style="margin-top:16px">
      <div class="dash-card-title">🔧 سجلات الصيانة</div>
      <div id="serviceRecordsList">
        <div class="loading-wrap"><div class="spinner"></div></div>
      </div>
    </div>
    <div class="dash-card" style="margin-top:16px">
      <div class="dash-card-title">💾 النسخ الاحتياطي</div>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <div style="font-size:13px;color:var(--gray-light);margin-bottom:8px">احفظ نسخة من قاعدة البيانات والملفات يمكنك استعادتها لاحقاً</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-primary" onclick="createBackup()" style="font-size:13px;padding:8px 18px">💾 إنشاء نسخة احتياطية</button>
            <button class="btn btn-ghost" onclick="loadBackupsList()" style="font-size:13px;padding:8px 18px">🔄 تحديث القائمة</button>
          </div>
        </div>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <label class="form-checkbox">
            <input type="checkbox" id="auto_backup_enabled" ${s.auto_backup_enabled ? 'checked' : ''}>
            <span>نسخ تلقائي</span>
          </label>
          <select class="form-select" id="auto_backup_frequency" style="width:auto;padding:8px 12px;font-size:13px">
            <option value="daily" ${s.auto_backup_frequency === 'daily' ? 'selected' : ''}>يومياً</option>
            <option value="weekly" ${s.auto_backup_frequency === 'weekly' ? 'selected' : ''}>أسبوعياً</option>
            <option value="on_exit" ${s.auto_backup_frequency === 'on_exit' ? 'selected' : ''}>عند الإغلاق</option>
          </select>
        </div>
      </div>
      <div style="margin-top:12px">
        <div style="font-size:13px;color:var(--gray-light);margin-bottom:6px">مسار حفظ النسخة الاحتياطية (اتركه فارغاً للاستخدام الافتراضي)</div>
        <input class="form-input" id="backup_path" value="${s.backup_path || ''}" placeholder="مثال: D:\FireForceBackup\fireforce_backup.zip" style="width:100%;max-width:500px;padding:8px 12px;font-size:13px">
      </div>
      <div id="backupsList" style="margin-top:16px">
        <div class="loading-wrap"><div class="spinner"></div> جاري تحميل النسخ...</div>
      </div>
    </div>
    <div class="dash-card" style="margin-top:16px">
      <div class="dash-card-title">🗄️ معلومات قاعدة البيانات</div>
      <div id="dbInfo" style="font-size:13px;color:var(--gray-light)">
        <div class="loading-wrap"><div class="spinner"></div></div>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:20px">
      <button class="btn btn-ghost" onclick="renderSettings()">↺ إعادة تحميل</button>
      <button class="btn btn-red" onclick="saveSettings()">💾 حفظ الإعدادات</button>
    </div>`;
  }).catch(e => {
    c.innerHTML = `<div class="empty-state"><div class="empty-icon">⚙️</div><h3>تعذّر تحميل الإعدادات</h3><p>${e.message}</p></div>`;
  });
  loadServiceRecords();
  loadBackupsList();
  loadDbInfo();
}

function saveSettings() {
  const body = {
    sms_gateway_url:                document.getElementById('sms_gateway_url').value,
    sms_gateway_username:           document.getElementById('sms_gateway_username').value,
    sms_gateway_password:           document.getElementById('sms_gateway_password').value,
    sms_enabled:                    document.getElementById('sms_enabled').checked,
    default_provider:               "sms_gateway",
    default_reminder_template:      document.getElementById('reminder_template').value,
    reminder_delay_months:          +document.getElementById('reminder_delay').value,
    notification_lead_days:         +document.getElementById('notification_lead_days').value,
    delay_between_messages_seconds: +document.getElementById('delay_msgs').value,
    max_messages_per_hour:          +document.getElementById('max_hourly').value,
    max_messages_per_day:           +document.getElementById('max_daily').value,
    retry_enabled: true,
    retry_max_attempts: 3,
    retry_delay_minutes: 5,
    auto_backup_enabled:            document.getElementById('auto_backup_enabled').checked,
    auto_backup_frequency:          document.getElementById('auto_backup_frequency').value,
    backup_path:                    document.getElementById('backup_path').value.trim()
  };
  apiCall('/notifications/settings', { method: 'PUT', body: JSON.stringify(body) })
    .then(() => apiCall('/backup/settings', { method: 'PUT', body: JSON.stringify({ auto_backup_enabled: body.auto_backup_enabled, auto_backup_frequency: body.auto_backup_frequency, backup_path: body.backup_path }) }))
    .then(() => toast('تم حفظ الإعدادات ✓'))
    .catch(e => toast(e.message, 'error'));
}

async function createBackup() {
  const btn = event.target;
  const originalText = btn.textContent;
  btn.textContent = 'جاري النسخ...';
  btn.disabled = true;

  try {
    const res = await apiCall('/backup/create', { method: 'POST' });
    const size = (res.size / 1024).toFixed(1);
    toast(`تم إنشاء نسخة احتياطية ✓\n${res.filename}\n${size} KB\n${res.path || ''}`, 'success');
    loadBackupsList();
    loadDbInfo();
  } catch (e) {
    toast('فشل النسخ: ' + e.message, 'error');
  } finally {
    btn.textContent = originalText;
    btn.disabled = false;
  }
}

async function loadBackupsList() {
  const container = document.getElementById('backupsList');
  if (!container) return;
  container.innerHTML = '<div class="loading-wrap"><div class="spinner"></div></div>';

  try {
    const backups = await apiCall('/backup/list');
    if (!backups || backups.length === 0) {
      container.innerHTML = '<div style="color:var(--gray-light);text-align:center;padding:16px;font-size:13px">لا توجد نسخ احتياطية. اضغط "إنشاء نسخة احتياطية" لإنشاء أول نسخة.</div>';
      return;
    }

    const b = backups[0];
    container.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>#</th><th>اسم الملف</th><th>الحجم</th><th>تاريخ الإنشاء</th><th>الإجراءات</th></tr></thead>
        <tbody>
          <tr>
            <td style="color:var(--gray-light);font-size:11px">1</td>
            <td style="font-weight:600;font-size:12px">${b.filename}</td>
            <td style="font-size:12px;color:var(--gray-light)">${(b.size / 1024).toFixed(1)} KB</td>
            <td style="font-size:12px;color:var(--gray-light)">${new Date(b.created_at).toLocaleString('ar-DZ')}</td>
            <td>
              <button class="action-btn" onclick="downloadBackup('${b.filename}')" title="تحميل">📥</button>
              <button class="action-btn ok" onclick="restoreBackup('${b.filename}')" title="استعادة">♻️</button>
              <button class="action-btn del" onclick="deleteBackup('${b.filename}')" title="حذف">🗑️</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>`;
  } catch (e) {
    container.innerHTML = `<div style="color:var(--danger);text-align:center;padding:16px">خطأ: ${e.message}</div>`;
  }
}

function downloadBackup(filename) {
  window.open(API_BASE + '/backup/download/' + encodeURIComponent(filename), '_blank');
}

async function restoreBackup(filename) {
  if (!(await uiConfirm(`هل تريد استعادة النسخة الاحتياطية:\n${filename}\n\nسيتم استبدال قاعدة البيانات الحالية بالنسخة المحفوظة.\nسيتم إعادة تشغيل النظام تلقائياً.` ))) return;
  
  apiCall(`/backup/restore/${encodeURIComponent(filename)}`, { method: 'POST' })
    .then(res => {
      toast('تمت الاستعادة بنجاح ✓ - جاري إعادة التحميل...', 'success');
      setTimeout(() => location.reload(), 2000);
    })
    .catch(e => toast('فشل الاستعادة: ' + e.message, 'error'));
}

async function deleteBackup(filename) {
  if (!(await uiConfirm(`هل تريد حذف النسخة الاحتياطية:\n${filename}?` ))) return;
  apiCall(`/backup/${encodeURIComponent(filename)}`, { method: 'DELETE' })
    .then(() => {
      toast('تم حذف النسخة ✓', 'success');
      loadBackupsList();
      loadDbInfo();
    })
    .catch(e => toast(e.message, 'error'));
}

async function loadDbInfo() {
  const container = document.getElementById('dbInfo');
  if (!container) return;

  try {
    const info = await apiCall('/backup/info');
    const lastBackupSize = info.last_backup_size ? (info.last_backup_size / 1024).toFixed(1) + ' KB' : '—';
    container.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div><span style="color:var(--gray-light)">قاعدة البيانات:</span> <span style="font-weight:600">${info.filename || 'app.db'}</span></div>
        <div><span style="color:var(--gray-light)">الحجم:</span> <span style="font-weight:600">${info.size_mb || 0} MB</span></div>
        <div><span style="color:var(--gray-light)">آخر نسخة:</span> <span style="font-weight:600">${info.last_backup_at ? new Date(info.last_backup_at).toLocaleString('ar-DZ') : 'لا توجد'}</span></div>
        <div><span style="color:var(--gray-light)">حجم آخر نسخة:</span> <span style="font-weight:600">${lastBackupSize}</span></div>
        <div style="grid-column:1/-1"><span style="color:var(--gray-light)">مسار النسخة:</span> <span style="font-weight:600;font-size:12px">${info.backup_path || 'الافتراضي'}</span></div>
      </div>
    `;
  } catch (e) {
    container.innerHTML = '<span style="color:var(--danger)">تعذّر تحميل المعلومات</span>';
  }
}

function testConnection() {
  const btn = event.target;
  const originalText = btn.textContent;
  btn.textContent = 'جاري الفحص...';
  btn.disabled = true;

  apiCall('/notifications/health/test', { method: 'POST' })
    .then(res => {
      if (res.status === 'healthy') {
        toast(`✅ الاتصال يعمل بشكل جيد\nالمزود: ${res.provider || 'SMS'}\nالرقم: ${res.phone_number || 'غير محدد'}`, 'success');
      } else if (res.status === 'degraded') {
        toast(`⚠️ الاتصال غير مستقر\nالسبب: ${res.reason || 'فشل التحقق'}`, 'warning');
      } else {
        toast(`❌ الاتصال غير متصل\nالسبب: ${res.reason || 'غير معروف'}`, 'error');
      }
    })
    .catch(e => toast('فشل اختبار الاتصال: ' + e.message, 'error'))
    .finally(() => {
      btn.textContent = originalText;
      btn.disabled = false;
    });
}

function testSMS() {
  const phone = document.getElementById('sms_phone')?.value;
  if (!phone) { toast('أدخل رقم الهاتف أولاً', 'error'); return; }
  apiCall('/notifications/test', {
    method: 'POST',
    body: JSON.stringify({ phone_number: phone, message: 'رسالة اختبار من نظام FireForce 🔥' })
  })
    .then(() => toast('تم إرسال رسالة الاختبار ✓'))
    .catch(e => toast(e.message, 'error'));
}

function loadServiceRecords() {
  const container = document.getElementById('serviceRecordsList');
  if (!container) return;
  
  apiCall('/service-records/').then(records => {
    if (!records || records.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">🔧</div><h3>لا توجد سجلات صيانة</h3></div>';
      return;
    }
    
    container.innerHTML = `
    <div style="max-height:400px;overflow-y:auto">
      <table style="width:100%;font-size:13px">
        <thead><tr><th>العميل</th><th>النوع</th><th>الخدمة القادمة</th><th>الحالة</th><th>إجراء</th></tr></thead>
        <tbody>
        ${records.map(r => `
          <tr>
            <td style="font-weight:600">${r.customer_name || '—'}</td>
            <td>${r.service_type === 'INSPECTION' ? 'فحص' : r.service_type === 'REFILL' ? 'إعادة شحن' : r.service_type}</td>
            <td>${r.next_service_date || '—'}</td>
            <td><span class="badge ${r.reminder_status === 'completed' ? 'badge-success' : r.reminder_status === 'pending' ? 'badge-warning' : 'badge-gray'}">${r.reminder_status || 'pending'}</span></td>
            <td>
              ${r.reminder_status !== 'completed' ? `<button class="btn btn-red" style="font-size:11px;padding:5px 10px" onclick="renewServiceRecord(${r.id})">🔄 تجديد</button>` : '<span style="color:var(--gray-light);font-size:11px">—</span>'}
            </td>
          </tr>
        `).join('')}
        </tbody>
      </table>
    </div>`;
  }).catch(e => {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><h3>خطأ في التحميل</h3><p>${e.message}</p></div>`;
  });
}

async function renewServiceRecord(id) {
  if (!(await uiConfirm('هل تريد تجديد هذا السجل؟\nسيتم تعيين تاريخ خدمة جديد وتحديث الإشعار المرتبط.' ))) return;
  apiCall(`/service-records/${id}/renew`, { method: 'POST' })
    .then(() => {
      toast('تم تجديد السجل بنجاح ✓');
      loadServiceRecords();
      loadData();
    })
    .catch(e => toast(e.message, 'error'));
}
