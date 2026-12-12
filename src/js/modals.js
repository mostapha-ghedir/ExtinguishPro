// FireForce — نوافذ الإضافة والتعديل (عملاء، منتجات، عمليات، صيانة)
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── MODALS ───────────────────────────────────────────────────────────────────
const MODALS = {

  // ── CUSTOMERS ──
    customers: {
    add() {
      window.__pendingDefaultPurchases = [];
      const productMap = {};
      DB.products.forEach(p => { productMap[p.id] = p; });
      let optionsHtml = '';
      DB.products.forEach(prod => {
        optionsHtml += `<option value="${prod.id}">${esc(prod.name)} — ${fmt(prod.price)}</option>`;
      });
      modal(`
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">👥 إضافة عميل جديد</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group"><label class="form-label">الاسم الكامل</label><input class="form-input" id="m_name" placeholder="اختياري إن توفر رقم الهاتف" autofocus></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">رقم الهاتف *</label><input class="form-input" id="m_phone" placeholder="0555000000" dir="ltr"></div>
            <div class="form-group"><label class="form-label">النوع</label>
              <select class="form-select" id="m_type" onchange="toggleCompanyFields()">
                <option value="individual">👤 فرد</option>
                <option value="company">🏢 شركة</option>
              </select>
            </div>
          </div>
          <div id="m_company_fields" style="display:none;margin-top:12px;padding:12px;background:var(--dark3);border-radius:var(--radius-sm);border:1px solid var(--border)">
            <div style="font-size:11px;color:var(--gray-light);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">معلومات الشركة</div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">NIS</label><input class="form-input" id="m_nis" placeholder="رقم التعريف الإحصائي" dir="ltr"></div>
              <div class="form-group"><label class="form-label">NIF</label><input class="form-input" id="m_nif" placeholder="رقم التعريف الجبائي" dir="ltr"></div>
            </div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">السجل التجاري</label><input class="form-input" id="m_commercial_register" placeholder="رقم السجل التجاري"></div>
              <div class="form-group"><label class="form-label">الحساب البنكي</label><input class="form-input" id="m_bank_account" placeholder="رقم الحساب البنكي"></div>
            </div>
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
              <div style="font-size:11px;color:var(--gray-light);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">قائمة المشتريات الافتراضية (ثابتة لكل فاتورة)</div>
              <div class="form-row">
                <div class="form-group" style="flex:1">
                  <label class="form-label">المنتج</label>
                  <select class="form-select" id="m_dp_product">${optionsHtml}</select>
                </div>
                <div class="form-group">
                  <label class="form-label">الكمية</label>
                  <input class="form-input" id="m_dp_qty" type="number" min="1" value="1">
                </div>
                <div class="form-group">
                  <label class="form-label">سعر الوحدة (دج)</label>
                  <input class="form-input" id="m_dp_price" type="number" step="0.01">
                </div>
              </div>
              <button class="btn btn-red" style="margin-top:8px" onclick="addPendingDefaultPurchase()">➕ إضافة للقائمة المؤقتة</button>
              <div id="m_dp_list" style="margin-top:10px"></div>
              <p style="font-size:11px;color:var(--gray-light);margin-top:8px">سيتم حفظ هذه المنتجات تلقائياً للشركة عند الضغط على "إضافة".</p>
            </div>
          </div>
          <div class="form-group"><label class="form-label">العنوان</label><textarea class="form-textarea" id="m_address" placeholder="المدينة، الحي..."></textarea></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-red" onclick="MODALS.customers.save()">✓ إضافة</button>
        </div>
      </div>`);
    },
    save() {
      const name = document.getElementById('m_name').value.trim();
      const phone = document.getElementById('m_phone').value.trim();
      if (!name && !phone) { toast('أدخل الاسم أو رقم الهاتف على الأقل', 'error'); return; }

      // تحديث بيانات العميل الأساسية - حفظ جميع الحقول بغض النظر عن النوع
      const body = {
        full_name:     name || null,
        phone:         phone || null,
        customer_type: document.getElementById('m_type').value,
        address:       document.getElementById('m_address').value || null,
        nis:           document.getElementById('m_nis').value.trim() || null,
        nif:           document.getElementById('m_nif').value.trim() || null,
        commercial_register: document.getElementById('m_commercial_register').value.trim() || null,
        bank_account:  document.getElementById('m_bank_account').value.trim() || null,
      };
      const isCompany = body.customer_type === 'company';
      if (!isCompany) { body.nis = body.nif = body.commercial_register = body.bank_account = null; }
      // قائمة المشتريات الافتراضية تُحفظ للشركات فقط
      const pending = isCompany ? (window.__pendingDefaultPurchases || []).slice() : [];
      const btn = [...document.querySelectorAll('.modal-overlay:not([data-persist]) .modal-footer .btn-red')].pop();
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري الحفظ...'; }
      apiCall('/customers/', { method: 'POST', body: JSON.stringify(body) }).then(res => {
        // ملاحظة: كان الكود يقرأ m_type بعد إغلاق النافذة → خطأ → لا تُحفظ القائمة الافتراضية ولا يتحدث الجدول
        closeModal();
        toast('تم إضافة العميل ✓');
        window.__pendingDefaultPurchases = [];
        let saveChain = Promise.resolve();
        pending.forEach(p => {
          saveChain = saveChain.then(() => apiCall(`/customers/${res.id}/default-purchases`, {
            method: 'POST',
            body: JSON.stringify(p)
          }));
        });
        saveChain.then(() => {
          loadData().then(() => {
            renderCustomers('');
            if (isCompany && pending.length > 0) {
              toast('تم حفظ ' + pending.length + ' منتج في القائمة الافتراضية ✓', 'success');
            } else if (isCompany) {
              toast('أضف منتجات القائمة الافتراضية للشركة من تعديل العميل', 'info');
            }
          });
        });
      })
        .catch(e => { toast(e.message, 'error'); if (btn) { btn.disabled = false; btn.textContent = '✓ إضافة'; } });
    },
    async edit(id) {
      // جلب أحدث بيانات العميل من الخادم لتجنب التضارب مع الكاش المحلي
      let cu;
      try {
        const res = await apiCall(`/customers/${id}`);
        cu = res;
      } catch (e) {
        toast('فشل تحميل بيانات العميل: ' + e.message, 'error');
        return;
      }
      if (!cu) return;
      const productMap = {};
      DB.products.forEach(p => { productMap[p.id] = p; });
      let optionsHtml = '';
      DB.products.forEach(prod => {
        optionsHtml += `<option value="${prod.id}">${esc(prod.name)} — ${fmt(prod.price)}</option>`;
      });

      // جلب المنتجات الحالية في القائمة الافتراضية
      let purchasesHtml = `<tr><td colspan="6" style="text-align:center;color:var(--gray-light)">لا توجد منتجات في القائمة الافتراضية</td></tr>`;
      try {
        const purchases = await apiCall(`/customers/${id}/default-purchases`) || [];
        if (purchases.length > 0) {
          purchasesHtml = purchases.map((p, idx) => {
            const prod = productMap[p.product_id];
            const price = p.unit_price || 0;
            const itemTotal = price * p.quantity;
            return `<tr>
              <td style="font-size:12px">${prod ? prod.name : '#'+p.product_id}</td>
              <td><input type="number" class="form-input" id="dp_qty_${idx}" min="1" value="${p.quantity}" style="width:70px"></td>
              <td><input type="number" class="form-input" id="dp_price_${idx}" step="0.01" value="${price}" style="width:100px"></td>
              <td style="font-size:12px;direction:ltr;text-align:right" id="dp_total_${idx}">${itemTotal.toLocaleString('ar-DZ')}</td>
              <td><button class="action-btn del" onclick="removeDefaultPurchaseEdit(${id}, ${p.id}, ${idx})" title="حذف">🗑️</button></td>
              <td><button class="action-btn ok" onclick="updateDefaultPurchaseEdit(${id}, ${p.id}, ${p.product_id}, ${idx})" title="تعديل">✏️</button></td>
            </tr>`;
          }).join('');
        }
      } catch (e) {}

      // قائمة مؤقتة جديدة في كل فتح (القديمة كانت تبقى بعد «إلغاء» وتُحفظ لاحقاً بالخطأ)
      const pendingKey = `__pendingDefaultPurchasesEdit_${id}`;
      window[pendingKey] = [];
      const isCo = cu.customer_type === 'company';

      modal(`
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">✏️ تعديل بيانات العميل</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group"><label class="form-label">الاسم الكامل</label><input class="form-input" id="m_name" value="${esc(cu.full_name || '')}" placeholder="اختياري إن توفر رقم الهاتف"></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">الهاتف</label><input class="form-input" id="m_phone" value="${esc(cu.phone || '')}" dir="ltr"></div>
            <div class="form-group"><label class="form-label">النوع</label>
              <select class="form-select" id="m_type" onchange="toggleCompanyFields()">
                <option value="individual" ${cu.customer_type === 'individual' ? 'selected' : ''}>👤 فرد</option>
                <option value="company"    ${cu.customer_type === 'company'    ? 'selected' : ''}>🏢 شركة</option>
              </select>
            </div>
          </div>
          <div id="m_company_fields" style="display:${isCo ? 'block' : 'none'};margin-top:12px;padding:12px;background:var(--dark3);border-radius:var(--radius-sm);border:1px solid var(--border)">
            <div style="font-size:11px;color:var(--gray-light);text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">معلومات الشركة</div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">NIS</label><input class="form-input" id="m_nis" value="${esc(cu.nis || '')}" placeholder="رقم التعريف الإحصائي" dir="ltr"></div>
              <div class="form-group"><label class="form-label">NIF</label><input class="form-input" id="m_nif" value="${esc(cu.nif || '')}" placeholder="رقم التعريف الجبائي" dir="ltr"></div>
            </div>
            <div class="form-row">
              <div class="form-group"><label class="form-label">السجل التجاري</label><input class="form-input" id="m_commercial_register" value="${esc(cu.commercial_register || '')}" placeholder="رقم السجل التجاري" dir="ltr"></div>
              <div class="form-group"><label class="form-label">الحساب البنكي</label><input class="form-input" id="m_bank_account" value="${esc(cu.bank_account || '')}" placeholder="RIB" dir="ltr"></div>
            </div>
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
              <div style="font-weight:700;color:var(--gray-light);font-size:12px;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px">قائمة المشتريات الافتراضية (ثابتة لكل فاتورة)</div>
              <table style="width:100%;font-size:12px;border-collapse:collapse">
                <thead>
                  <tr>
                    <th style="border:1px solid var(--border);padding:6px">المنتج</th>
                    <th style="border:1px solid var(--border);padding:6px;text-align:center">الكمية</th>
                    <th style="border:1px solid var(--border);padding:6px;text-align:right">سعر الوحدة (دج)</th>
                    <th style="border:1px solid var(--border);padding:6px;text-align:right">الإجمالي (دج)</th>
                    <th style="border:1px solid var(--border);padding:6px;text-align:center">حذف</th>
                    <th style="border:1px solid var(--border);padding:6px;text-align:center">تعديل</th>
                  </tr>
                </thead>
                <tbody id="dp_current_list">${purchasesHtml}</tbody>
              </table>
              <div class="form-row" style="margin-top:10px;margin-bottom:8px">
                <div class="form-group" style="flex:1">
                  <label class="form-label">إضافة منتج جديد</label>
                  <select class="form-select" id="m_dp_product">${optionsHtml}</select>
                </div>
                <div class="form-group">
                  <label class="form-label">الكمية</label>
                  <input class="form-input" id="m_dp_qty" type="number" min="1" value="1">
                </div>
                <div class="form-group">
                  <label class="form-label">سعر الوحدة (دج)</label>
                  <input class="form-input" id="m_dp_price" type="number" step="0.01">
                </div>
              </div>
              <button class="btn btn-red" style="margin-top:6px;font-size:12px;padding:6px 14px" onclick="addPendingDefaultPurchaseEdit(${cu.id})">➕ إضافة للقائمة المؤقتة</button>
              <div id="m_dp_list_edit" style="margin-top:10px"></div>
              <p style="font-size:11px;color:var(--gray-light);margin-top:8px">سيتم حفظ جميع التعديلات تلقائياً عند الضغط على "حفظ".</p>
              <button class="btn btn-ghost" style="font-size:11px;padding:6px 12px;margin-top:8px" onclick="openDefaultPurchaseModal(${cu.id})">⚙️ إدارة القائمة الكاملة</button>
            </div>
          </div>
          <div class="form-group"><label class="form-label">العنوان</label><textarea class="form-textarea" id="m_address">${esc(cu.address || '')}</textarea></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-red" onclick="MODALS.customers.update(${id})">💾 حفظ</button>
        </div>
      </div>`);
      renderPendingListEdit(id);
    },
    async update(id) {
      const name = document.getElementById('m_name').value.trim();
      const phone = document.getElementById('m_phone').value.trim();

      // تحديث بيانات العميل الأساسية - حفظ جميع الحقول بغض النظر عن النوع
      const body = {
        full_name:     name || null,
        phone:         phone || null,
        customer_type: document.getElementById('m_type').value,
        address:       document.getElementById('m_address').value || null,
        nis:           document.getElementById('m_nis').value.trim() || null,
        nif:           document.getElementById('m_nif').value.trim() || null,
        commercial_register: document.getElementById('m_commercial_register').value.trim() || null,
        bank_account:  document.getElementById('m_bank_account').value.trim() || null,
      };

      if (!name && !phone) { toast('أدخل الاسم أو رقم الهاتف على الأقل', 'error'); return; }
      if (body.customer_type !== 'company') { body.nis = body.nif = body.commercial_register = body.bank_account = null; }

      try {
        await apiCall(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(body) });

        // معالجة المنتجات الحالية (تعديل/حذف) والمنتجات المؤقتة (إضافة جديدة)
        const pendingKey = `__pendingDefaultPurchasesEdit_${id}`;
        const pending = body.customer_type === 'company' ? (window[pendingKey] || []) : [];

        // إضافة المنتجات الجديدة المؤقتة
        let saveChain = Promise.resolve();
        pending.forEach(p => {
          saveChain = saveChain.then(() => apiCall(`/customers/${id}/default-purchases`, {
            method: 'POST',
            body: JSON.stringify(p)
          }));
        });
        await saveChain;
        window[pendingKey] = [];

        closeModal();
        toast('تم تحديث العميل ✓');
        loadData().then(() => renderCustomers(''));
      } catch (e) {
        toast(e.message, 'error');
      }
    }
  },

  // ── PRODUCTS ──
  products: {
    add() {
      modal(`
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">🧯 إضافة منتج جديد</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group"><label class="form-label">اسم المنتج *</label><input class="form-input" id="p_name" placeholder="مثال: طفاية بودرة ABC 6 كغ" autofocus></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">الفئة</label>
              <select class="form-select" id="p_cat">
                <option value="fire_extinguisher">🧯 طفاية حريق</option>
                <option value="powder">⚗️ بودرة</option>
                <option value="equipment">🔧 معدات</option>
                <option value="other">📦 أخرى</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">الأيقونة</label>
              <select class="form-select" id="p_emoji">
                <option>🧯</option><option>⚗️</option><option>🔧</option><option>🚨</option><option>📦</option><option>🔴</option>
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">سعر البيع (دج)</label><input class="form-input" id="p_price" type="number" min="0" value="0"></div>
            <div class="form-group"><label class="form-label">سعر التكلفة (دج)</label><input class="form-input" id="p_cost" type="number" min="0" value="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">الكمية الأولية</label><input class="form-input" id="p_qty" type="number" min="0" value="0"></div>
            <div class="form-group"><label class="form-label">الحد الأدنى</label><input class="form-input" id="p_min" type="number" min="0" value="5"></div>
          </div>
          <div class="form-group">
            <label class="form-checkbox" style="margin-bottom:8px">
              <input type="checkbox" id="p_svc">
              <span style="font-size:13px">تفعيل متابعة الصيانة الدورية</span>
            </label>
          </div>
          <div class="form-group"><label class="form-label">فترة الصيانة (أيام)</label><input class="form-input" id="p_interval" type="number" min="0" value="365"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-red" onclick="MODALS.products.save()">✓ إضافة</button>
        </div>
      </div>`);
    },
    save() {
      const name = document.getElementById('p_name').value.trim();
      if (!name) { toast('اسم المنتج مطلوب', 'error'); return; }
      apiCall('/products', {
        method: 'POST',
        body: JSON.stringify({
          name,
          category:                 document.getElementById('p_cat').value,
          emoji:                    document.getElementById('p_emoji').value,
          price:                    +document.getElementById('p_price').value,
          cost_price:               +document.getElementById('p_cost').value,
          quantity:                 +document.getElementById('p_qty').value,
          min_quantity:             +document.getElementById('p_min').value,
          requires_service_tracking: document.getElementById('p_svc').checked ? 1 : 0,
          service_tracking_interval: +document.getElementById('p_interval').value
        })
      }).then(() => { closeModal(); toast('تم إضافة المنتج ✓'); loadData().then(() => renderProducts('all')); })
        .catch(e => toast(e.message, 'error'));
    },
    edit(id) {
      const p = DB.products.find(p => p.id === id);
      if (!p) return;
      modal(`
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">✏️ تعديل المنتج</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group"><label class="form-label">الاسم *</label><input class="form-input" id="p_name" value="${p.name}"></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">سعر البيع (دج)</label><input class="form-input" id="p_price" type="number" value="${p.price}"></div>
            <div class="form-group"><label class="form-label">سعر التكلفة (دج)</label><input class="form-input" id="p_cost" type="number" value="${p.cost}"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">الكمية</label><input class="form-input" id="p_qty" type="number" value="${p.qty}"></div>
            <div class="form-group"><label class="form-label">الحد الأدنى</label><input class="form-input" id="p_min" type="number" value="${p.minQty}"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-red" onclick="MODALS.products.update(${id})">💾 حفظ</button>
        </div>
      </div>`);
    },
    update(id) {
      const name = document.getElementById('p_name').value.trim();
      if (!name) { toast('الاسم مطلوب', 'error'); return; }
      apiCall(`/products/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name,
          price:        +document.getElementById('p_price').value,
          cost_price:   +document.getElementById('p_cost').value,
          quantity:     +document.getElementById('p_qty').value,
          min_quantity: +document.getElementById('p_min').value
        })
      }).then(() => { closeModal(); toast('تم تحديث المنتج ✓'); loadData().then(() => renderProducts('all')); })
        .catch(e => toast(e.message, 'error'));
    }
  },

  // ── OPERATIONS ──
  // add(preselectProductId, { customer, items, editId, type })
  // نفس النافذة تُستعمل للإضافة، التعديل، البيع السريع والفاتورة الشكلية
  operations: {
    add(preselect, opts = {}) {
      const editId = opts.editId || null;
      const cust = opts.customer || null;
      const type = opts.type || 'SALE';
      modal(`
      <div class="modal-box" style="max-width:720px">
        <div class="modal-header">
          <div class="modal-title">${editId ? `✏️ تعديل العملية #${editId}` : (cust ? `⚡ بيع — ${esc(custLabel(cust))}` : '⚡ عملية جديدة')}</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">نوع العملية</label>
              <select class="form-select" id="op_type" onchange="toggleOpFields()">
                <option value="SALE" ${type === 'SALE' ? 'selected' : ''}>💰 بيع</option>
                <option value="EXTINGUISHER_INSPECTION" ${type === 'EXTINGUISHER_INSPECTION' ? 'selected' : ''}>🔍 فحص طفاية (تجديد ملصق)</option>
                <option value="EXTINGUISHER_REFILL" ${type === 'EXTINGUISHER_REFILL' ? 'selected' : ''}>⚗️ إعادة شحن</option>
              </select>
            </div>
            <div class="form-group" id="opCustGroup">
              <label class="form-label" id="opCustLabel">العميل *</label>
              <div class="cust-search-wrap">
                <input class="cust-search-input" id="op_cust_search" placeholder="ابحث بالاسم أو الهاتف...">
                <input type="hidden" id="op_cust">
              </div>
              <label id="opQuickSaleWrap" style="display:none;align-items:center;gap:6px;margin-top:6px;font-size:12px;color:var(--gray-light);cursor:pointer">
                <input type="checkbox" id="op_quick_sale" onchange="toggleOpQuickSale()">
                بيع سريع بدون عميل (زبون عابر)
              </label>
            </div>
          </div>

          <div id="saleItems">
            <label class="form-label" style="margin-bottom:8px">المنتجات</label>
            <div class="op-item-head"><span>المنتج</span><span>الكمية</span><span>سعر الوحدة</span><span>المجموع</span><span></span></div>
            <div id="opItemsList" oninput="this.dataset.touched=1"></div>
            <div class="op-tools">
              <button type="button" class="btn btn-blue" onclick="addOpItem();document.getElementById('opItemsList').dataset.touched=1">+ إضافة منتج</button>
              <button type="button" class="btn btn-ghost" id="opLoadDefaultsBtn" style="display:none" onclick="loadCustomerDefaultsIntoOp()">📋 تحميل قائمة العميل</button>
            </div>
            <div class="price-summary" style="margin-top:14px">
              <span class="price-summary-label">الإجمالي</span>
              <span class="price-summary-val" id="opTotalDisplay">0 دج</span>
            </div>
            <label style="display:flex;align-items:center;gap:8px;margin-top:12px;font-size:12.5px;cursor:pointer">
              <input type="checkbox" id="op_print_after" ${localStorage.getItem('ff_print_after') === '1' ? 'checked' : ''} onchange="localStorage.setItem('ff_print_after', this.checked ? '1' : '0')">
              🖨️ طباعة الفاتورة مباشرة بعد الحفظ
            </label>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-ghost" onclick="MODALS.operations.proforma()" title="طباعة فاتورة شكلية بدون تسجيل عملية ولا خصم من المخزون">🧾 فاتورة شكلية</button>
          <button class="btn btn-red" id="opSaveBtn" onclick="MODALS.operations.save(${editId || 'null'})">${editId ? '💾 حفظ التعديلات' : '✓ تسجيل العملية'}</button>
        </div>
      </div>`);

      setupCustomerSearch('op_cust_search', 'op_cust', cust ? custLabel(cust) : '', cust ? cust.id : 0);
      document.getElementById('op_cust').addEventListener('change', onOpCustomerChange);
      if (editId && !cust && type === 'SALE') {
        const cb = document.getElementById('op_quick_sale'); if (cb) cb.checked = true;
      }
      if (opts.items && opts.items.length) opts.items.forEach(it => addOpItem(it.product_id, it.quantity, it.unit_price, editId ? it.quantity : 0));
      else addOpItem(preselect);
      toggleOpFields();
      toggleOpQuickSale();
      onOpCustomerChange();
    },

    _collect() {
      const quickSale = document.getElementById('op_quick_sale')?.checked;
      const custId = quickSale ? null : (+document.getElementById('op_cust').value || null);
      const opType = document.getElementById('op_type').value;
      const items = readOpItems();
      if (items.length === 0) { toast('أضف منتجاً واحداً على الأقل', 'error'); return null; }
      if (!custId && opType !== 'SALE') { toast('هذا النوع يتطلب اختيار عميل (لإنشاء تذكير الصيانة)', 'error'); return null; }
      if (!custId && opType === 'SALE' && !quickSale) {
        if (document.getElementById('op_cust_search').value.trim()) { toast('اختر العميل من القائمة المنسدلة', 'error'); return null; }
        toast('اختر عميلاً أو فعّل «بيع سريع بدون عميل»', 'error'); return null;
      }
      return { customer_id: custId, operation_type: opType, items };
    },

    async save(editId) {
      const body = this._collect(); if (!body) return;
      const printAfter = document.getElementById('op_print_after')?.checked;
      const btn = document.getElementById('opSaveBtn');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري الحفظ...'; }
      try {
        const res = await apiCall(editId ? `/operations/${editId}` : '/operations/', {
          method: editId ? 'PUT' : 'POST', body: JSON.stringify(body)
        });
        closeModal();
        toast(editId ? 'تم تعديل العملية ✓' : `تم تسجيل العملية #${res.id} ✓`);
        await loadData();
        if (['dashboard', 'operations', 'customers', 'products', 'inventory', 'serviceRecords'].includes(currentSection)) renderSection(currentSection);
        if (printAfter) printInvoice(res.id);
      } catch (e) {
        toast(e.message, 'error');
        if (btn) { btn.disabled = false; btn.textContent = editId ? '💾 حفظ التعديلات' : '✓ تسجيل العملية'; }
      }
    },

    // فاتورة شكلية: تُطبع من محتوى النافذة دون حفظ أي شيء
    async proforma() {
      const items = readOpItems();
      if (!items.length) { toast('أضف منتجاً واحداً على الأقل', 'error'); return; }
      const cid = +document.getElementById('op_cust').value || null;
      const name = document.getElementById('op_cust_search').value.trim();
      let customer = { name: name || 'زبون' };
      if (cid) { try { const c = await getCustomer(cid); customer = { ...c, name: custLabel(c) }; } catch (e) {} }
      const today = new Date().toISOString().slice(0, 10);
      openPrintDialog({
        num: 'P' + Date.now().toString().slice(-6), date: today, customer,
        items: items.map(it => { const p = opProduct(it.product_id); return { name: p ? p.name : '#' + it.product_id, qty: it.quantity, price: it.unit_price, total: it.quantity * it.unit_price }; })
      }, { docType: 'proforma' });
    }
  },

  // ── SERVICE RECORDS ──
  serviceRecords: {
    add() {
      modal(`
      <div class="modal-box">
        <div class="modal-header">
          <div class="modal-title">🔧 إضافة سجل صيانة</div>
          <button class="modal-close" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label class="form-label">العميل *</label>
            <div class="cust-search-wrap">
              <input class="cust-search-input" id="sr_cust_search" placeholder="ابحث عن العميل بالاسم أو الهاتف...">
              <input type="hidden" id="sr_cust">
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">نوع الخدمة</label>
            <select class="form-select" id="sr_type">
              <option value="INSPECTION">🔍 فحص</option>
              <option value="REFILL">⚗️ شحن</option>
            </select>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">تاريخ الخدمة *</label><input class="form-input" id="sr_date" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
            <div class="form-group"><label class="form-label">الخدمة القادمة</label><input class="form-input" id="sr_next" type="date"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-ghost" onclick="closeModal()">إلغاء</button>
          <button class="btn btn-red" onclick="MODALS.serviceRecords.save()">✓ إضافة السجل</button>
        </div>
      </div>`);
      setTimeout(() => setupCustomerSearch('sr_cust_search', 'sr_cust'), 50);
    },
    save() {
      const custId = +document.getElementById('sr_cust').value;
      const sdate  = document.getElementById('sr_date').value;
      if (!sdate) { toast('تاريخ الخدمة مطلوب', 'error'); return; }
      apiCall('/service-records', {
        method: 'POST',
        body: JSON.stringify({
          customer_id:      custId,
          service_type:     document.getElementById('sr_type').value,
          service_date:     sdate,
          next_service_date: document.getElementById('sr_next').value || null
        })
      }).then(() => { closeModal(); toast('تم إضافة سجل الصيانة ✓'); loadData().then(() => renderServiceRecords('all')); })
        .catch(e => toast(e.message, 'error'));
    }
  },

  // inventory → products add
  inventory: { add() { MODALS.products.add(); } }
};
