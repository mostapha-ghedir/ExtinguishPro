// FireForce — لوحة التحكم
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
function renderDashboard() {
  const c = document.getElementById('content');
  const totalRevenue = DB.operations.reduce((s, o) => s + (o.total || 0), 0);
  const lowStock = DB.products.filter(p => (p.qty || 0) <= (p.minQty || 0)).length;
  const upcomingService = DB.serviceRecords.filter(r => r.status === 'upcoming').length;
  const productsHealth = DB.products.length ? Math.round(100 - (lowStock / DB.products.length) * 100) : 100;
  const serviceHealth = DB.serviceRecords.length ? Math.round(100 - (upcomingService / DB.serviceRecords.length) * 100) : 100;
  const manualRequired = DB.notifications.filter(n => n.status === 'manual_required').length;

  const alerts = [];
  if (lowStock > 0) alerts.push({ type: 'warning', icon: '📦', text: `يوجد ${lowStock} منتج بمخزون منخفض`, action: "showSection('inventory')" });
  if (upcomingService > 0) alerts.push({ type: 'info', icon: '🔧', text: `يوجد ${upcomingService} صيانة قادمة`, action: "showSection('serviceRecords')" });
  if (manualRequired > 0) alerts.push({ type: 'danger', icon: '⚠️', text: `يوجد ${manualRequired} إشعار يحتاج تدخل يدوي`, action: "showSection('notifications')" });

  c.innerHTML = `
  <!-- Stats Grid -->
  <div class="stats-grid" style="margin-bottom:24px">
    <div class="stat-card">
      <div class="stat-icon blue">👥</div>
      <div>
        <div class="stat-val">${DB.customers.length}</div>
        <div class="stat-label">إجمالي العملاء</div>
      </div>
    </div>
    <div class="stat-card">
      <div class="stat-icon green">💰</div>
      <div>
        <div class="stat-val">${totalRevenue >= 1000 ? (totalRevenue / 1000).toFixed(1) + 'K' : totalRevenue}</div>
        <div class="stat-label">إجمالي الإيرادات (دج)</div>
      </div>
    </div>
    <div class="stat-card">
      <div class="stat-icon orange">📦</div>
      <div>
        <div class="stat-val">${DB.products.length}</div>
        <div class="stat-label">المنتجات</div>
        <div class="stat-change ${lowStock > 0 ? 'down' : 'up'}">${lowStock > 0 ? '⚠️ ' + lowStock + ' منخفض' : '✓ جيد'}</div>
      </div>
    </div>
    <div class="stat-card">
      <div class="stat-icon red">🔔</div>
      <div>
        <div class="stat-val">${upcomingService}</div>
        <div class="stat-label">صيانة قادمة</div>
        <div class="stat-change ${upcomingService > 0 ? 'down' : 'up'}">${upcomingService > 0 ? 'تحتاج جدولة' : '✓ لا توجد'}</div>
      </div>
    </div>
  </div>

  <!-- Quick Actions -->
  <div class="dash-card" style="margin-bottom:20px">
    <div class="dash-card-title">⚡ إجراءات سريعة</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
      <button class="btn btn-primary" onclick="MODALS.operations.add()" style="font-size:13px;padding:10px 18px">📝 عملية جديدة</button>
      <button class="btn btn-primary" onclick="showSection('customers')" style="font-size:13px;padding:10px 18px">👥 عميل جديد</button>
      <button class="btn btn-primary" onclick="showSection('products')" style="font-size:13px;padding:10px 18px">🧯 منتج جديد</button>
      <button class="btn btn-primary" onclick="showSection('serviceRecords')" style="font-size:13px;padding:10px 18px">🔧 سجل صيانة</button>
      <button class="btn btn-red" onclick="showSection('notifications')" style="font-size:13px;padding:10px 18px">🔔 الإشعارات</button>
    </div>
  </div>

  <!-- Needs Attention -->
  ${alerts.length > 0 ? `
  <div class="dash-card" style="margin-bottom:20px">
    <div class="dash-card-title">🚨 يحتاج انتباهك</div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
      ${alerts.map(a => `
        <div class="alert alert-${a.type}" style="cursor:pointer" onclick="${a.action}">
          <span style="font-size:18px;margin-left:10px">${a.icon}</span>
          <span style="flex:1">${a.text}</span>
          <span style="font-size:12px;opacity:0.8">اضغط للانتقال ←</span>
        </div>
      `).join('')}
    </div>
  </div>
  ` : ''}

  <div class="dash-grid">
    <!-- Recent Operations -->
    <div class="dash-card">
      <div class="dash-card-title">📋 آخر العمليات</div>
      ${DB.operations.length === 0
        ? '<div class="empty-state" style="padding:30px 20px"><div class="empty-icon" style="font-size:36px">📭</div><p>لا توجد عمليات بعد</p></div>'
        : DB.operations.slice(-5).reverse().map(op => `
          <div class="activity-item">
            <div class="activity-dot ${op.type === 'SALE' ? 'green' : op.type === 'EXTINGUISHER_INSPECTION' ? 'blue' : 'orange'}"></div>
            <div style="flex:1;min-width:0">
              <div class="activity-text"><b>${op.customerName || (op.customerId ? 'عميل #' + op.customerId : '⚡ بيع سريع')}</b> — ${getTypeLabel(op.type)}</div>
              <div class="activity-time">${fmt(op.total)} • ${op.date || ''}</div>
            </div>
          </div>
        `).join('')}
    </div>

    <!-- Inventory Status -->
    <div class="dash-card">
      <div class="dash-card-title">📦 حالة المخزون</div>
      ${DB.products.length === 0
        ? '<div class="empty-state" style="padding:30px 20px"><div class="empty-icon" style="font-size:36px">📭</div><p>لا توجد منتجات</p></div>'
        : DB.products.slice(0, 6).map(p => {
            const qty = p.qty || 0;
            const minQty = p.minQty || 0;
            const pct = Math.min(100, Math.round((qty / Math.max(minQty * 2, 1)) * 100));
            const cls = qty === 0 ? 'red' : qty <= minQty ? 'red' : pct < 80 ? 'blue' : 'green';
            const statusText = qty === 0 ? 'نفذ' : qty <= minQty ? 'منخفض' : 'جيد';
            return `
            <div style="margin-bottom:14px">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:6px">
                <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%">${p.name}</span>
                <span style="font-size:11px;color:var(--gray-light);display:flex;align-items:center;gap:6px">
                  <span class="badge badge-${cls === 'red' ? 'danger' : cls === 'blue' ? 'warning' : 'success'}" style="font-size:10px;padding:2px 8px">${statusText}</span>
                  ${qty} وحدة
                </span>
              </div>
              <div class="progress-bar" style="height:6px;background:var(--dark3);border-radius:3px;overflow:hidden">
                <div class="progress-fill ${cls}" style="width:${pct}%;height:100%;border-radius:3px;transition:width .5s"></div>
              </div>
            </div>`;
          }).join('')}
    </div>
  </div>`;
}
