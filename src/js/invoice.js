// FireForce — محرّر الفاتورة ومحرك التخطيط والطباعة
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── INVOICE DESIGNER (محرّر تصميم الفاتورة) ──────────────────────────────────
const INV_KEY = 'ff_invoice_template_v1';
const INV_DEF = {
  // رأس المحل (فارغ = من الإعدادات)
  shopName: '', owner: '', activity: '', address: '', idsText: '',
  logo: '', logoSize: 90, logoPos: 'right', headAlign: 'center',
  showOwner: true, showActivity: true, showAddress: true, showIds: true, ruleStyle: 'double',
  // العنوان والزبون
  title: 'Facture N°', subtitle: '', showDate: false, dateLabel: 'التاريخ :', clientLabel: 'الزبون :', showClientDetails: true,
  // الجدول
  showNumCol: true, thNum: 'الرقم', thName: 'التعيين', thQty: 'الكمية', thPrice: 'سعر الوحدة', thTotal: 'المجموع',
  tableStyle: 'grid', borderW: 1, headBg: '#eeeeee', rowPad: 8,
  // المجاميع
  showTotals: true, tva: 19, mode: 'HT', showTvaRow: true,
  lblHT: 'المجموع خارج الرسوم', lblTVA: 'القيمة المضافة', lblTTC: 'المجموع بكل الرسوم', totalsWidth: 46, totalsSide: 'left',
  lblTotal: 'المجموع', lblTimbre: 'حق الطابع', lblNet: 'الصافي للدفع',
  // TVA الافتراضية عند الطباعة: company = للشركات فقط، always = دائماً، never = أبداً (تتغير من نافذة الطباعة لكل فاتورة)
  tvaDefault: 'company',
  // حق الطابع (للدفع نقداً): شرائح «الحد:النسبة%» مفصولة بـ ; و * = ما فوق ذلك
  timbreTiers: '30000:1;100000:1.5;*:2', timbreMin: 5,
  showPayMode: true, payLabel: 'طريقة الدفع :',
  // أنواع الوثائق
  titleProforma: 'Facture Proforma N°', titleBL: 'Bon de livraison N°',
  proformaNote: 'هذه الفاتورة الشكلية لا تعتبر وصل دفع، وهي صالحة لمدة 30 يوماً.',
  designRows: 2,
  // بالحروف
  showWords: true, wordsPrefix: 'أغلقت هذه الفاتورة عند مبلغ وقدره', currencyWord: 'دينار جزائري',
  // توقيع وختم
  showSign: true, signLabel: 'Fournisseur', signAlign: 'right', stampText: '', stampColor: '#c4262e', stampRotate: -3,
  footerText: '',
  // خطوط وألوان
  font: 'Cairo', latinFont: 'Times New Roman', baseSize: 14, shopSize: 40, titleSize: 30,
  color: '#111111', accent: '#111111', padX: 40, padY: 34, pageMargin: 12
};
let INVT = (() => {
  try { return Object.assign({}, INV_DEF, JSON.parse(localStorage.getItem(INV_KEY) || '{}')); }
  catch (e) { return Object.assign({}, INV_DEF); }
})();
let INV_SHOP = {};
function invSave() { try { localStorage.setItem(INV_KEY, JSON.stringify(INVT)); } catch (e) {} }

function invEsc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function invNum(n) { return Number(n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// المبلغ بالحروف
function invWords(amount, cur) {
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hund = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  const u1000 = n => {
    const p = [], h = Math.floor(n / 100), r = n % 100;
    if (h) p.push(hund[h]);
    if (r) p.push(r < 20 ? ones[r] : (r % 10 ? ones[r % 10] + ' و' : '') + tens[Math.floor(r / 10)]);
    return p.join(' و');
  };
  const sc = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : (n >= 3 && n <= 10) ? u1000(n) + ' ' + few : u1000(n) + ' ' + many;
  const iw = n => {
    if (n === 0) return 'صفر';
    const p = [], m = Math.floor(n / 1e6), t = Math.floor((n % 1e6) / 1000), r = n % 1000;
    if (m) p.push(sc(m, 'مليون', 'مليونان', 'ملايين', 'مليون'));
    if (t) p.push(sc(t, 'ألف', 'ألفان', 'آلاف', 'ألف'));
    if (r) p.push(u1000(r));
    return p.join(' و');
  };
  const v = Math.round((Number(amount) || 0) * 100), d = Math.floor(v / 100), ct = v % 100;
  let s = iw(d) + (cur ? ' ' + cur : '');
  if (ct) s += ' و ' + iw(ct) + ' سنتيم';
  return s;
}

const PW = 794, PH = 1122;
const INV_BI = ['head', 'ids', 'title', 'date', 'client', 'table', 'totals', 'words', 'sign', 'footer'];
const INV_NAMES = { head: '🏪 رأس المحل', ids: '🔢 بيانات التعريف', title: '📝 العنوان', date: '📅 التاريخ', client: '👤 الزبون', table: '📋 الجدول', totals: '💰 المجاميع و TVA', words: '🔤 المبلغ بالحروف', sign: '✍️ التوقيع والختم', footer: '📎 ذيل الفاتورة', text: '🔠 نص', image: '🖼️ صورة', line: '➖ خط', box: '▭ إطار' };
let INV_SEL = null, INV_Z = 0, INV_TAB = 'el', INV_ROWS = 2, INV_SNAP = 5, INV_GRID = false;
const INV_PREV = { docType: 'facture', tva: true, pay: '', timbre: false };

function invDefaultBlocks() {
  const c = INVT, tw = Math.round(714 * (c.totalsWidth || 46) / 100), sw = 330;
  const B = (id, x, y, w, h, o) => Object.assign({ id, kind: id, x, y, w, h }, o);
  const rs = c.ruleStyle;
  // Calculate dynamic table height based on row count and rowPad
  const tableH = 140; // ارتفاع تقريبي لجدول بسطرين (المرجع designRows)
  // Totals positioned below table with some gap
  const totalsY = 440 + tableH + 20;
  return [
    B('head', 40, 30, 714, 120),
    ...(rs === 'none' ? [] : [{ id: 'ln0', kind: 'line', x: 40, y: 158, w: 714, h: rs === 'single' ? 2 : 6, lstyle: rs === 'single' ? 'solid' : 'double', color: c.accent }]),
    B('ids', 40, 172, 714, 80, { hidden: !c.showIds }),
    B('title', 40, 262, 714, 70),
    B('date', 40, 336, 714, 28, { hidden: !c.showDate }),
    B('client', 40, 372, 714, 60),
    B('table', 40, 440, 714, tableH),
    B('totals', c.totalsSide === 'right' ? 754 - tw : c.totalsSide === 'center' ? Math.round((PW - tw) / 2) : 40, totalsY, tw, 100, { hidden: !c.showTotals }),
    B('words', 40, totalsY + 120, 714, 60, { hidden: !c.showWords }),
    B('sign', c.signAlign === 'left' ? 40 : c.signAlign === 'center' ? 232 : 424, totalsY + 200, sw, 130, { hidden: !c.showSign }),
    B('footer', 40, totalsY + 350, 714, 30)
  ];
}

function invCSS(print) {
  const c = INVT, fam = `'${c.font}','Tajawal',Arial,sans-serif`, lat = `'${c.latinFont}',Georgia,serif`;
  const bw = Number(c.borderW) || 0, b = bw ? `${bw}px solid ${c.accent}` : 'none';
  const cell = c.tableStyle === 'lines' ? `border:0;border-bottom:${b}` : `border:${b}`;
  const al = c.headAlign;
  return `
.inv-paper{position:relative;background:#fff;color:${c.color};width:${PW}px;height:${PH}px;font-family:${fam};font-size:${c.baseSize}px;line-height:1.55;direction:ltr}
.inv-paper *{box-sizing:border-box}
.ib{position:absolute;direction:rtl}
.inv-head{display:flex;align-items:center;gap:18px;${c.logoPos === 'top' ? 'flex-direction:column;' : c.logoPos === 'left' ? 'flex-direction:row-reverse;' : ''}}
.inv-logo{width:${c.logoSize}px;max-height:${c.logoSize * 1.4}px;object-fit:contain;flex-shrink:0}
.inv-htxt{flex:1;text-align:${al};width:100%}
.inv-shop{font-family:${lat};font-size:${c.shopSize}px;font-weight:700;letter-spacing:1px;line-height:1.15}
.inv-owner{font-family:${lat};font-size:${Math.round(c.shopSize * .5)}px;font-weight:700;letter-spacing:.5px;margin-top:2px}
.inv-act{font-size:1em;font-weight:700;text-decoration:underline;margin-top:6px}
.inv-addr{font-size:1em;font-weight:600;margin-top:6px}
.inv-ids{font-size:.9em;line-height:1.7;text-align:right;font-weight:600}
.inv-title{text-align:center;font-family:${lat};font-size:${c.titleSize}px;font-weight:700}
.inv-sub{text-align:center;font-family:${lat};font-size:${Math.round(c.titleSize * .58)}px;font-weight:700}
.inv-date{font-size:1em;font-weight:600}
.inv-client{font-size:1.2em;font-weight:700}
.inv-client-sub{font-size:.9em;opacity:.85;margin-top:4px}
table.inv-t{width:100%;border-collapse:collapse}
table.inv-t th,table.inv-t td{${cell};padding:${c.rowPad}px 10px;text-align:center;vertical-align:middle}
table.inv-t th,table.inv-t td,table.inv-tot td{color:inherit;text-transform:none;letter-spacing:0}
table.inv-t thead tr,table.inv-t tr{background:transparent}
table.inv-t tr:hover td,table.inv-tot tr:hover td{background:transparent}
table.inv-t th{font-weight:700;background:${c.tableStyle === 'filled' ? c.headBg : 'transparent'}}
table.inv-t td,table.inv-tot td{background:transparent}
table.inv-t td{font-size:1.2em;font-weight:600}
table.inv-t td.name{text-align:right;font-size:1.05em}
table.inv-t td.num{direction:ltr;font-variant-numeric:tabular-nums}
table.inv-tot{width:100%;border-collapse:collapse}
table.inv-tot td{${cell};padding:${c.rowPad}px 10px;font-weight:700}
table.inv-tot td.l{text-align:right;width:50%}
table.inv-tot td.v{text-align:center;font-size:1.2em;direction:ltr;font-variant-numeric:tabular-nums}
.inv-words{font-size:1.15em;font-weight:700;line-height:1.8}
.inv-note{font-size:.9em;opacity:.85;margin-top:6px;font-style:italic}
table.inv-tot tr.grand td{font-size:1.08em;background:${c.tableStyle === 'filled' ? c.headBg : 'transparent'}}
table.inv-tot tr.grand td.v{font-size:1.3em}
table.inv-t tr{break-inside:avoid}
${print ? 'table.inv-t thead{display:table-row-group}table.inv-t tr.pb{break-inside:auto}' : ''}
.inv-sign{text-align:${c.signAlign}}
.inv-four{display:inline-block;font-family:${lat};font-size:1.7em;font-weight:700;text-decoration:underline}
.inv-stamp{margin:10px 0 0;display:inline-block;min-width:240px;max-width:320px;color:${c.stampColor};text-align:center;font-weight:700;font-size:.9em;line-height:1.45;transform:rotate(${c.stampRotate}deg);opacity:.88;border-top:2px solid ${c.stampColor};border-bottom:2px solid ${c.stampColor};padding:6px 8px}
.inv-stamp .s1{font-size:1.2em;letter-spacing:.3px}
.inv-foot{text-align:center;font-size:.85em;opacity:.8;border-top:1px solid ${c.accent};padding-top:8px}
.inv-empty{text-align:center;padding:26px;opacity:.6}
.inv-tx{white-space:pre-wrap;word-break:break-word}
.inv-ph{width:100%;height:100%;display:flex;align-items:center;justify-content:center;border:1px dashed #999;color:#999;font-size:28px}
${print ? `@page{size:A4;margin:0}html,body{margin:0;background:#fff}` : ''}`;
}

// ─── محرك التخطيط الديناميكي للفاتورة ───
// 1) التصميم مرجعه «designRows» سطراً. كل عنصر يبدأ تحت أعلى الجدول يُزاح بفرق ارتفاع الجدول الفعلي عن المرجع
//    (يزيد إن كثرت البنود، ويرتفع إن قلّت) → لا تداخل بين الجدول وجدول TVA والمبلغ بالحروف والتوقيع.
// 2) عند الطباعة: إذا تجاوز الجدول الصفحة يُقسَّم على صفحات مع تكرار رأس الجدول، ولا يُقطع أي عنصر بين صفحتين.
// 3) عند الطباعة: أي عنصر نصي كبر (مثل المبلغ بالحروف) يدفع ما تحته بدل أن يركب عليه.
// ملاحظة: هذه الدالة تُنسخ كنص إلى نافذة الطباعة، لذا يجب أن تبقى مستقلة تماماً.
function invFit(root) {
  const PH = 1122, TOP = 48, BOT = 48;
  const p = root.querySelector('.inv-paper'); if (!p) return PH;
  const print = p.dataset.print === '1';
  const els = [...p.querySelectorAll('.ib')];
  const B = els.map(e => ({ e, k: e.dataset.k, x: +e.dataset.x || 0, y: +e.dataset.y || 0, w: +e.dataset.w || 0 }));
  B.forEach(b => { b.ny = b.y; });
  const t = B.find(b => b.k === 'table');
  const FLOW = { head: 1, ids: 1, title: 1, date: 1, client: 1, table: 1, totals: 1, words: 1, sign: 1, footer: 1, text: 1 };

  if (t) {
    const tb = t.e.querySelector('table');
    if (tb && print) {
      // تقسيم الجدول على الصفحات: سطر لا يتسع → فاصل + تكرار رأس الجدول في الصفحة التالية
      const head = tb.tHead && tb.tHead.rows[0];
      const body = tb.tBodies[0];
      let guard = 0;
      for (let i = 0; i < body.rows.length && guard < 500; i++, guard++) {
        const r = body.rows[i];
        if (r.dataset.pb) continue;
        const top = t.y + r.offsetTop, bot = top + r.offsetHeight;
        const page = Math.floor(top / PH), limit = (page + 1) * PH - BOT;
        if (bot > limit && top > page * PH + TOP + 5) {
          const sp = document.createElement('tr'); sp.dataset.pb = 1; sp.className = 'pb';
          sp.innerHTML = `<td colspan="20" style="border:0;padding:0;height:${(page + 1) * PH + TOP - top}px"></td>`;
          body.insertBefore(sp, r);
          if (head) { const h = head.cloneNode(true); h.dataset.pb = 1; h.style.fontWeight = 700; body.insertBefore(h, r); i++; }
          i++;
        }
      }
    }
    if (tb) {
      const rows = [...tb.tBodies[0].rows].filter(r => !r.dataset.pb);
      const headH = tb.tHead ? tb.tHead.offsetHeight : 0;
      const rowH = rows.length ? Math.min(...rows.map(r => r.offsetHeight)) : 32;
      const refH = headH + (+p.dataset.rows || 2) * rowH;
      const delta = tb.offsetHeight - refH;
      B.forEach(b => { if (b !== t && b.y > t.y + 2) b.ny = b.y + delta; });
      p.dataset.delta = delta;
    }
  }

  const H = b => b.e.offsetHeight;
  const ovX = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 10;
  if (print) {
    const order = B.slice().sort((a, b) => a.ny - b.ny);
    // منع التداخل بين العناصر النصية بعد تغيّر أحجامها
    order.forEach((b, i) => {
      if (!FLOW[b.k] || b === t) return;
      for (let j = 0; j < i; j++) {
        const a = order[j];
        if (!FLOW[a.k] || a.y >= b.y || !ovX(a, b)) continue;
        const need = a.ny + H(a) + 4;
        if (b.ny < need) b.ny = need;
      }
    });
    // لا يُقطع أي عنصر بين صفحتين
    let shift = 0;
    order.forEach(b => {
      if (b === t) return;
      b.ny += shift;
      const h = H(b), page = Math.floor(b.ny / PH);
      if (h < PH - TOP - BOT && b.ny + h > (page + 1) * PH - BOT && b.ny > page * PH + TOP) {
        const s2 = (page + 1) * PH + TOP - b.ny; b.ny += s2; shift += s2;
      }
    });
  }
  B.forEach(b => { b.e.style.top = b.ny + 'px'; });

  let bottom = PH;
  B.forEach(b => { bottom = Math.max(bottom, b.ny + H(b) + 10); });
  const total = print ? Math.ceil((bottom - 2) / PH) * PH : bottom;
  p.style.height = total + 'px';
  return total;
}

// حساب حق الطابع حسب الشرائح المعرّفة في التصميم
function invTimbre(amount) {
  const c = INVT, tiers = String(c.timbreTiers || '').split(';').map(t => t.split(':').map(x => x.trim())).filter(t => t.length === 2);
  let pct = 0;
  for (const [lim, p] of tiers) { if (lim === '*' || amount <= Number(lim)) { pct = Number(p) || 0; break; } }
  if (!pct) return 0;
  return Math.max(Number(c.timbreMin) || 0, Math.round(amount * pct) / 100);
}
const INV_PAY = { cash: 'نقداً (Espèces)', cheque: 'صك (Chèque)', transfer: 'تحويل بنكي (Virement)', term: 'آجل (À terme)' };

// d.opts = { docType: 'facture'|'proforma'|'bl', tva: bool, pay: 'cash'|..., timbre: bool }
function buildInvoiceHTML(d) {
  const c = INVT, sh = d.shop || {}, cu = d.customer || {}, ph = d.preview;
  const o = Object.assign({ docType: 'facture', tva: true, pay: '', timbre: false }, d.opts || {});
  const isBL = o.docType === 'bl';
  const rate = o.tva ? (Number(c.tva) || 0) : 0;
  const sum = (d.items || []).reduce((s, it) => s + (Number(it.total) || 0), 0) || Number(d.total) || 0;
  const ht = rate && c.mode === 'TTC' ? sum / (1 + rate / 100) : sum;
  const tva = ht * rate / 100, ttc = ht + tva;
  const timbre = o.timbre && o.pay === 'cash' && o.docType === 'facture' ? invTimbre(ttc) : 0;
  const net = ttc + timbre;

  const name = c.shopName || sh.shop_name || (ph ? 'اسم المحل' : '');
  const owner = c.owner || sh.shop_owner || (ph ? 'صاحب المحل' : '');
  const actTxt = c.activity || sh.shop_activity || (ph ? 'نشاط المحل' : '');
  const addr = c.address || sh.shop_address || '';
  const act = String(actTxt).split(/\n+/).filter(Boolean);
  let idLines;
  if (String(c.idsText || '').trim()) idLines = c.idsText.split(/\n+/).filter(Boolean).map(invEsc);
  else idLines = [
    ['السجل التجاري رقم', sh.shop_commercial_register], ['رقم المادة', sh.shop_tax_number],
    ['الرقم الجبائي', sh.shop_statistical_number], ['الحساب البنكي رقم', sh.shop_bank_account]
  ].filter(r => r[1]).map(r => `${r[0]} : <bdi dir="ltr">${invEsc(r[1])}</bdi>`);
  if (!idLines.length && ph) idLines = ['السجل التجاري رقم : ———', 'رقم المادة : ———', 'الرقم الجبائي : ———', 'الحساب البنكي رقم : ———'];

  const cuSub = [cu.address, cu.nif && 'NIF: ' + cu.nif, cu.nis && 'NIS: ' + cu.nis,
    cu.commercial_register && 'RC: ' + cu.commercial_register, cu.bank_account && 'RIB: ' + cu.bank_account]
    .filter(Boolean).map(invEsc).join(' &nbsp;•&nbsp; ');

  const nc = c.showNumCol ? 1 : 0, cols = nc + (isBL ? 2 : 4);
  const rows = (d.items || []).length
    ? d.items.map((it, i) => `<tr>${nc ? `<td>${String(i + 1).padStart(2, '0')}</td>` : ''}
        <td class="name">${invEsc(it.name)}</td><td>${String(it.qty).padStart(2, '0')}</td>
        ${isBL ? '' : `<td class="num">${invNum(it.price)}</td><td class="num">${invNum(it.total)}</td>`}</tr>`).join('')
    : `<tr><td colspan="${cols}" class="inv-empty">لا توجد بنود</td></tr>`;
  const stampLines = String(c.stampText || '').split(/\n+/).filter(Boolean);
  const words = invWords(net, c.currencyWord);
  const title = o.docType === 'proforma' ? c.titleProforma : isBL ? c.titleBL : c.title;

  // متغيرات يمكن استعمالها داخل العناصر النصية الحرّة
  const T = { num: invEsc(d.num), date: invEsc(d.date || ''), client: invEsc(cu.name || 'زبون'), ht: invNum(ht), tva: invNum(tva), ttc: invNum(ttc),
    timbre: invNum(timbre), net: invNum(net), words, shop: invEsc(name), owner: invEsc(owner), pay: invEsc(INV_PAY[o.pay] || '') };
  const tok = s => invEsc(s).replace(/\{(\w+)\}/g, (m, k) => T[k] != null ? T[k] : m).replace(/\n/g, '<br>');
  const tr = (l, v, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td class="l">${l}</td><td class="v">${invNum(v)}</td></tr>`;

  const R = {
    head: () => `<div class="inv-head">${c.logo ? `<img class="inv-logo" src="${c.logo}" alt="">` : ''}<div class="inv-htxt">
      <div class="inv-shop" dir="auto">${invEsc(name)}</div>
      ${c.showOwner && owner ? `<div class="inv-owner" dir="auto">${invEsc(owner)}</div>` : ''}
      ${c.showActivity ? act.map(a => `<div class="inv-act">${invEsc(a)}</div>`).join('') : ''}
      ${c.showAddress && addr ? `<div class="inv-addr">${invEsc(addr)}</div>` : ''}</div></div>`,
    ids: () => idLines.length ? `<div class="inv-ids">${idLines.map(l => `<div>${l}</div>`).join('')}</div>` : '',
    title: () => `<div class="inv-title" dir="auto">${invEsc(title)} ${invEsc(d.num)}</div>${c.subtitle ? `<div class="inv-sub" dir="auto">${invEsc(c.subtitle)}</div>` : ''}`,
    date: () => d.date ? `<div class="inv-date">${invEsc(c.dateLabel)} ${invEsc(d.date)}</div>` : '',
    client: () => `<div class="inv-client">${invEsc(c.clientLabel)} ${invEsc(cu.name || 'زبون')}</div>${c.showClientDetails && cuSub ? `<div class="inv-client-sub">${cuSub}</div>` : ''}${c.showPayMode && o.pay && !isBL ? `<div class="inv-client-sub">${invEsc(c.payLabel)} ${invEsc(INV_PAY[o.pay])}</div>` : ''}`,
    table: () => `<table class="inv-t"><thead><tr>${nc ? `<th style="width:9%">${invEsc(c.thNum)}</th>` : ''}<th>${invEsc(c.thName)}</th><th style="width:12%">${invEsc(c.thQty)}</th>${isBL ? '' : `<th style="width:20%">${invEsc(c.thPrice)}</th><th style="width:21%">${invEsc(c.thTotal)}</th>`}</tr></thead><tbody>${rows}</tbody></table>`,
    totals: () => isBL ? '' : `<table class="inv-tot">
      ${rate && c.showTvaRow ? tr(invEsc(c.lblHT), ht) + tr(`${invEsc(c.lblTVA)} ${rate}%`, tva) : ''}
      ${tr(invEsc(rate ? c.lblTTC : c.lblTotal), ttc, timbre ? '' : 'grand')}
      ${timbre ? tr(invEsc(c.lblTimbre), timbre) + tr(invEsc(c.lblNet), net, 'grand') : ''}</table>`,
    words: () => isBL ? '' : `<div class="inv-words">${invEsc(c.wordsPrefix)} ${words}</div>${o.docType === 'proforma' && c.proformaNote ? `<div class="inv-note">${invEsc(c.proformaNote)}</div>` : ''}`,
    sign: () => `<div class="inv-sign">${c.signLabel ? `<div class="inv-four" dir="auto">${invEsc(c.signLabel)}</div>` : ''}
      ${stampLines.length ? `<div><div class="inv-stamp"><div class="s1" dir="auto">${invEsc(stampLines[0])}</div>${stampLines.slice(1).map(l => `<div dir="auto">${invEsc(l)}</div>`).join('')}</div></div>` : ''}</div>`,
    footer: () => c.footerText ? `<div class="inv-foot">${tok(c.footerText)}</div>` : '',
    text: b => `<div class="inv-tx" dir="auto" style="${b.fs ? `font-size:${b.fs}px;` : ''}font-weight:${b.bold ? 700 : 400};${b.ital ? 'font-style:italic;' : ''}${b.und ? 'text-decoration:underline;' : ''}text-align:${b.align || 'right'};${b.color ? `color:${b.color};` : ''}${b.lat ? `font-family:'${c.latinFont}',serif;` : ''}">${tok(b.txt || '')}</div>`,
    image: b => b.src ? `<img src="${b.src}" alt="" style="width:100%;height:100%;object-fit:${b.fit || 'contain'};display:block">` : (ph ? '<div class="inv-ph">🖼️</div>' : ''),
    line: b => `<div style="border-top:${Math.max(1, b.h)}px ${b.lstyle || 'solid'} ${b.color || c.accent}"></div>`,
    box: b => `<div style="width:100%;height:100%;border:${b.bwidth || 0}px solid ${b.color || c.accent};border-radius:${b.radius || 0}px;background:${b.bg || 'transparent'}"></div>`
  };

  // الجدول بلا ارتفاع ثابت: يأخذ ارتفاع بنوده، والعناصر تحته تُرتَّب تلقائياً في invFit
  const fixed = { line: 1, box: 1, image: 1 };
  const out = invBlocks().filter(b => !b.hidden && R[b.kind]).map(b =>
    `<div class="ib" data-id="${b.id}" data-k="${b.kind}" data-x="${b.x}" data-y="${b.y}" data-w="${b.w}" data-h="${b.h}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;${b.kind === 'table' ? '' : `${fixed[b.kind] ? 'height' : 'min-height'}:${b.h}px;`}${b.rot ? `transform:rotate(${b.rot}deg);` : ''}">${R[b.kind](b)}</div>`).join('');
  return `<div class="inv-paper" id="invPaper" data-rows="${Number(c.designRows) || 2}" data-print="${d.preview ? 0 : 1}">${out}</div>`;
}

function invSampleData() {
  const it = [];
  for (let i = 0; i < INV_ROWS; i++) { const q = [30, 8, 12, 5][i % 4], p = [1200, 1000, 850, 2500][i % 4]; it.push({ name: 'اسم المنتج أو الخدمة ' + (i + 1), qty: q, price: p, total: q * p }); }
  return {
    num: '01/' + new Date().getFullYear(), date: new Date().toISOString().slice(0, 10),
    customer: { name: 'اسم الزبون', address: 'عنوان الزبون', nif: '000000000000000', nis: '000000000000000' },
    items: it, shop: INV_SHOP, preview: true, opts: Object.assign({}, INV_PREV)
  };
}

// طباعة فاتورة (تُستعمل من زر «طباعة» في العمليات ومن زر التجربة)
function invPrintData(d) {
  const w = window.open('', '_blank');
  if (!w) { toast('يرجى السماح بفتح النوافذ المنبثقة', 'error'); return; }
  w.document.write(`<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">
    <title>${invEsc(d.num)}</title>
    <link href="${new URL('fonts/fonts.css', location.href).href}" rel="stylesheet">
    <style>${invCSS(true)}</style></head>
    <body>${buildInvoiceHTML(d)}<script>${invFit.toString()};window.onload=()=>{(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>{invFit(document);setTimeout(()=>window.print(),400)})}<\/script></body></html>`);
  w.document.close();
}

function _doPrint(id, customer, opType, date, total, items, shop) { printInvoice(id); }

// ─── واجهة المحرّر ───
const INV_FONTS = [['Cairo', 'Cairo'], ['Tajawal', 'Tajawal'], ['Arial', 'Arial'], ['Times New Roman', 'Times New Roman'], ['Courier New', 'Courier New']];
const INV_GROUPS = [
  { t: '🏪 رأس المحل', f: [
    ['shopName', 'text', 'اسم المحل', 'فارغ = من الإعدادات'], ['owner', 'text', 'صاحب المحل', 'فارغ = من الإعدادات'],
    ['activity', 'area', 'النشاط (سطر لكل جملة)', 'فارغ = من الإعدادات'], ['address', 'text', 'العنوان', 'فارغ = من الإعدادات'],
    ['logo', 'logo'], ['logoSize', 'range', 'حجم الشعار', { min: 30, max: 220, step: 5 }],
    ['logoPos', 'select', 'موضع الشعار', [['right', 'يمين'], ['left', 'يسار'], ['top', 'أعلى']]],
    ['headAlign', 'select', 'محاذاة نص الرأس', [['center', 'وسط'], ['right', 'يمين'], ['left', 'يسار']]],
    ['showOwner', 'check', 'إظهار صاحب المحل'], ['showActivity', 'check', 'إظهار النشاط'], ['showAddress', 'check', 'إظهار العنوان'],
    ['ruleStyle', 'select', 'الخط تحت الرأس', [['double', 'مزدوج'], ['single', 'مفرد'], ['none', 'بدون']]]
  ] },
  { t: '🔢 بيانات التعريف', f: [
    ['showIds', 'check', 'إظهار بيانات التعريف'],
    ['idsText', 'area', 'نص حر (سطر لكل بيان)', 'فارغ = من الإعدادات (السجل التجاري، رقم المادة…)']
  ] },
  { t: '📝 العنوان والزبون', f: [
    ['title', 'text', 'عنوان الفاتورة'], ['titleProforma', 'text', 'عنوان الفاتورة الشكلية'], ['titleBL', 'text', 'عنوان وصل التسليم'],
    ['proformaNote', 'area', 'ملاحظة الفاتورة الشكلية'], ['subtitle', 'text', 'عنوان فرعي (اختياري)', 'مثال: Facture pour deux sessions'],
    ['showDate', 'check', 'إظهار التاريخ'], ['dateLabel', 'text', 'نص التاريخ'],
    ['clientLabel', 'text', 'نص الزبون'], ['showClientDetails', 'check', 'إظهار تفاصيل الزبون (NIF, NIS…)']
  ] },
  { t: '📋 الجدول', f: [
    ['showNumCol', 'check', 'عمود الرقم'], ['thNum', 'text', 'عنوان: الرقم'], ['thName', 'text', 'عنوان: التعيين'],
    ['thQty', 'text', 'عنوان: الكمية'], ['thPrice', 'text', 'عنوان: سعر الوحدة'], ['thTotal', 'text', 'عنوان: المجموع'],
    ['tableStyle', 'select', 'نمط الجدول', [['grid', 'شبكة كاملة'], ['lines', 'خطوط أفقية'], ['filled', 'شبكة + رأس ملوّن']]],
    ['borderW', 'range', 'سمك الحدود', { min: 0, max: 4, step: 0.5 }], ['headBg', 'color', 'لون رأس الجدول'],
    ['rowPad', 'range', 'ارتفاع الأسطر', { min: 3, max: 22, step: 1 }]
  ] },
  { t: '💰 المجاميع و TVA', f: [
    ['tva', 'num', 'نسبة TVA %', { min: 0, step: 'any' }],
    ['mode', 'select', 'الأسعار المدخلة', [['HT', 'خارج الرسوم (HT)'], ['TTC', 'بكل الرسوم (TTC)']]],
    ['showTotals', 'check', 'إظهار جدول المجاميع'], ['showTvaRow', 'check', 'إظهار سطري «خارج الرسوم» و«TVA»'],
    ['lblHT', 'text', 'نص: خارج الرسوم'], ['lblTVA', 'text', 'نص: القيمة المضافة'], ['lblTTC', 'text', 'نص: بكل الرسوم'],
    ['lblTotal', 'text', 'نص: المجموع (بدون TVA)'], ['lblTimbre', 'text', 'نص: حق الطابع'], ['lblNet', 'text', 'نص: الصافي للدفع'],
    ['tvaDefault', 'select', 'TVA افتراضياً عند الطباعة', [['company', 'للشركات فقط'], ['always', 'دائماً'], ['never', 'أبداً']]],
    ['timbreTiers', 'text', 'شرائح حق الطابع (الحد:النسبة)', 'مثال: 30000:1;100000:1.5;*:2'], ['timbreMin', 'num', 'أدنى مبلغ للطابع', { min: 0, step: 'any' }],
    ['showPayMode', 'check', 'إظهار طريقة الدفع تحت الزبون'], ['payLabel', 'text', 'نص: طريقة الدفع'],
    ['totalsWidth', 'range', 'عرض جدول المجاميع %', { min: 30, max: 100, step: 2 }],
    ['totalsSide', 'select', 'موضعه', [['left', 'يسار'], ['right', 'يمين'], ['center', 'وسط']]]
  ] },
  { t: '🔤 المبلغ بالحروف', f: [
    ['showWords', 'check', 'إظهار المبلغ بالحروف'], ['wordsPrefix', 'text', 'العبارة التمهيدية'], ['currencyWord', 'text', 'العملة']
  ] },
  { t: '✍️ التوقيع والختم', f: [
    ['showSign', 'check', 'إظهار قسم التوقيع'], ['signLabel', 'text', 'نص التوقيع'],
    ['signAlign', 'select', 'محاذاته', [['right', 'يمين'], ['left', 'يسار'], ['center', 'وسط']]],
    ['stampText', 'area', 'نص الختم (سطر لكل جملة)', 'فارغ = بدون ختم'],
    ['stampColor', 'color', 'لون الختم'], ['stampRotate', 'range', 'ميلان الختم', { min: -15, max: 15, step: 1 }]
  ] },
  { t: '📎 ذيل الفاتورة', f: [['footerText', 'area', 'نص أسفل الصفحة', 'مثال: شكراً لتعاملكم معنا']] },
  { t: '🎨 الخطوط والألوان والصفحة', f: [
    ['font', 'select', 'خط النص', INV_FONTS], ['latinFont', 'select', 'خط العناوين اللاتينية', INV_FONTS],
    ['baseSize', 'range', 'حجم النص', { min: 10, max: 20, step: 1 }], ['shopSize', 'range', 'حجم اسم المحل', { min: 18, max: 64, step: 1 }],
    ['titleSize', 'range', 'حجم عنوان الفاتورة', { min: 16, max: 46, step: 1 }],
    ['color', 'color', 'لون النص'], ['accent', 'color', 'لون الخطوط والحدود'],
    ['padX', 'range', 'هامش جانبي (المعاينة)', { min: 10, max: 80, step: 2 }], ['padY', 'range', 'هامش علوي (المعاينة)', { min: 10, max: 80, step: 2 }],
    ['pageMargin', 'range', 'هامش الطباعة (مم)', { min: 0, max: 30, step: 1 }]
  ] }
];

// ─── اللوحة الحرّة ───
const INV_FB = {
  head: 'shopName owner activity address logo logoSize logoPos headAlign showOwner showActivity showAddress shopSize', ids: 'idsText',
  title: 'title titleProforma titleBL subtitle titleSize', date: 'dateLabel', client: 'clientLabel showClientDetails showPayMode payLabel',
  table: 'showNumCol thNum thName thQty thPrice thTotal tableStyle borderW headBg rowPad', totals: 'tva mode tvaDefault showTvaRow lblHT lblTVA lblTTC lblTotal lblTimbre lblNet timbreTiers timbreMin',
  words: 'wordsPrefix currencyWord proformaNote', sign: 'signLabel signAlign stampText stampColor stampRotate', footer: 'footerText',
  page: 'font latinFont baseSize color accent'
};
const INV_ALL = Object.fromEntries(INV_GROUPS.flatMap(g => g.f).map(f => [f[0], f]));
const INV_AL = [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']];
const INV_CUS = {
  text: [['txt', 'area', 'النص — المتغيرات: {num} {date} {client} {ht} {tva} {ttc} {timbre} {net} {pay} {words} {shop} {owner}'], ['fs', 'range', 'حجم الخط (0 = تلقائي)', { min: 0, max: 90, step: 1 }], ['bold', 'check', 'عريض'], ['ital', 'check', 'مائل'], ['und', 'check', 'تسطير'], ['lat', 'check', 'خط العناوين اللاتينية'], ['align', 'select', 'المحاذاة', INV_AL], ['color', 'color', 'اللون']],
  image: [['src', 'img', 'الصورة'], ['fit', 'select', 'الملاءمة', [['contain', 'احتواء'], ['cover', 'تغطية'], ['fill', 'تمديد']]]],
  line: [['lstyle', 'select', 'نمط الخط', [['solid', 'متصل'], ['dashed', 'متقطع'], ['dotted', 'منقّط'], ['double', 'مزدوج (السمك ≥ 3)']]], ['color', 'color', 'اللون']],
  box: [['bwidth', 'range', 'سمك الحدود', { min: 0, max: 10, step: 1 }], ['radius', 'range', 'استدارة الزوايا', { min: 0, max: 60, step: 1 }], ['color', 'color', 'لون الحدود'], ['bg', 'color', 'لون الخلفية']]
};
const INV_GEO = [['x', 'num', 'X', { min: -400, step: 1 }], ['y', 'num', 'Y', { min: -400, step: 1 }], ['w', 'num', 'العرض', { min: 10, step: 1 }], ['h', 'num', 'الارتفاع', { min: 1, step: 1 }], ['rot', 'num', 'الدوران °', { min: -360, step: 1 }]];

function invBlocks() { if (!Array.isArray(INVT.blocks)) INVT.blocks = invDefaultBlocks(); return INVT.blocks; }
function invBlk(id) { return invBlocks().find(b => b.id === id); }
function invTgt(sc) { return sc === 'b' ? invBlk(INV_SEL) : INVT; }

function invFieldHTML(f, sc) {
  const [k, t, l, o] = f, ob = invTgt(sc) || {}, v = ob[k] == null ? '' : ob[k], id = `invf_${sc}_${k}`;
  const S = (x, n) => `invSet('${k}',${x},${n ? "'n'" : 'null'},'${sc}')`;
  const lab = l ? `<label class="form-label" for="${id}" style="font-size:12px;margin-bottom:4px">${l}</label>` : '';
  const wrap = x => `<div style="margin-bottom:11px">${x}</div>`;
  if (t === 'text') return wrap(`${lab}<input class="form-input" id="${id}" value="${invEsc(v)}" placeholder="${invEsc(o || '')}" oninput="${S('this.value')}">`);
  if (t === 'area') return wrap(`${lab}<textarea class="form-input" id="${id}" rows="3" placeholder="${invEsc(o || '')}" oninput="${S('this.value')}" style="resize:vertical">${invEsc(v)}</textarea>`);
  if (t === 'num') return `<div style="display:inline-block;width:48%;margin:0 1% 9px 0;vertical-align:top">${lab}<input class="form-input" id="${id}" type="number" step="${o.step}" value="${v === '' ? 0 : v}" oninput="${S('this.value', 1)}"></div>`;
  if (t === 'range') return wrap(`${lab}<div style="display:flex;align-items:center;gap:10px"><input id="${id}" type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${v === '' ? 0 : v}" style="flex:1" oninput="${S('this.value', 1)};this.nextElementSibling.textContent=this.value"><span style="font-family:var(--font-mono);font-size:12px;min-width:30px;text-align:left">${v === '' ? 0 : v}</span></div>`);
  if (t === 'color') return wrap(`<div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><label class="form-label" for="${id}" style="margin:0;font-size:12px">${l}</label><span><input id="${id}" type="color" value="${v || '#000000'}" oninput="${S('this.value')}" style="width:44px;height:30px;border:none;background:none;cursor:pointer">${sc === 'b' && v ? `<button class="btn btn-ghost" style="padding:2px 8px;font-size:11px" onclick="${S("''")};invPanel()">↺</button>` : ''}</span></div>`);
  if (t === 'select') return wrap(`${lab}<select class="form-select" id="${id}" onchange="${S('this.value')}">${o.map(x => `<option value="${x[0]}" ${String(v) === String(x[0]) ? 'selected' : ''}>${x[1]}</option>`).join('')}</select>`);
  if (t === 'check') return wrap(`<label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer"><input type="checkbox" id="${id}" ${v ? 'checked' : ''} onchange="${S('this.checked')}"> ${l}</label>`);
  if (t === 'logo' || t === 'img') return wrap(`<label class="form-label" style="font-size:12px;margin-bottom:4px">${t === 'logo' ? 'الشعار (صورة)' : l}</label>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <input type="file" accept="image/*" onchange="invImg(this,'${sc}','${k}')" style="font-size:12px;max-width:190px">
      ${v ? `<img src="${v}" style="height:34px;border-radius:4px;background:#fff"><button class="btn btn-ghost" style="padding:4px 10px;font-size:11px" onclick="${S("''")};invPanel()">إزالة</button>` : ''}
    </div>`);
  return '';
}

function invSet(k, v, kind, sc) {
  const o = invTgt(sc); if (!o) return;
  o[k] = kind === 'n' ? (parseFloat(v) || 0) : v;
  invSave(); invRefresh();
}

function invImg(inp, sc, k) {
  const f = inp.files && inp.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 600 / img.width), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      const o = invTgt(sc); if (o) { o[k] = cv.toDataURL('image/png'); invSave(); invRefresh(); invPanel(); }
    };
    img.src = r.result;
  };
  r.readAsDataURL(f);
}

// ─── عمليات على العناصر ───
function invAfter() { invSave(); invRefresh(); invPanel(); }
function invPick(id) { INV_SEL = id; INV_TAB = 'pr'; invRefresh(); invPanel(); }
function invShow(id, v) { const b = invBlk(id); if (b) { b.hidden = !v; if (!v && INV_SEL === id) INV_SEL = null; invAfter(); } }
function invDel(id) {
  const b = invBlk(id); if (!b) return;
  if (INV_BI.includes(b.kind)) b.hidden = true; else INVT.blocks = invBlocks().filter(x => x.id !== id);
  INV_SEL = null; invAfter();
}
function invDup(id) {
  const b = invBlk(id); if (!b || INV_BI.includes(b.kind)) return;
  const n = Object.assign({}, b, { id: 'c' + Date.now(), x: b.x + 15, y: b.y + 15 });
  invBlocks().push(n); INV_SEL = n.id; invAfter();
}
function invOrder(id, dir) {
  const a = invBlocks(), i = a.findIndex(b => b.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]]; invAfter();
}
function invAdd(kind) {
  const defs = { text: { w: 260, h: 40, txt: 'نص جديد\n{client}', fs: 16, align: 'right' }, image: { w: 120, h: 120, fit: 'contain' }, line: { w: 300, h: 2, lstyle: 'solid' }, box: { w: 220, h: 110, bwidth: 1, radius: 0 } };
  const b = Object.assign({ id: 'c' + Date.now(), kind, x: 220, y: 200 }, defs[kind]);
  invBlocks().push(b); INV_SEL = b.id; INV_TAB = 'pr'; invAfter();
}
function invZoom(d) { INV_Z = d === 0 ? 0 : Math.max(.3, Math.min(1.6, (INV_Z || 1) + d)); invRefresh(); }
function invRows(d) { 
  INV_ROWS = Math.max(1, Math.min(25, INV_ROWS + d)); 
  const e = document.getElementById('invRowsL'); if (e) e.textContent = INV_ROWS; 
  invRefresh(); 
}
function invToggle(k) { if (k === 'grid') INV_GRID = !INV_GRID; invRefresh(); invPanel(); }

async function invReset() {
  if (!(await uiConfirm('إعادة التصميم إلى الإعدادات الافتراضية؟' ))) return;
  INVT = Object.assign({}, INV_DEF); INV_SEL = null; invSave(); invRefresh(); invPanel(); 
}
function invExport() {
  invBlocks();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(INVT, null, 2)], { type: 'application/json' }));
  a.download = 'invoice-template.json'; a.click(); URL.revokeObjectURL(a.href);
}
function invImport(inp) {
  const f = inp.files && inp.files[0]; if (!f) return;
  f.text().then(t => { INVT = Object.assign({}, INV_DEF, JSON.parse(t)); INV_SEL = null; invAfter(); toast('تم استيراد التصميم ✓'); }).catch(() => toast('ملف غير صالح', 'error'));
  inp.value = '';
}
function invTestPrint() { const d = invSampleData(); d.preview = false; invPrintData(d); }

// ─── العرض ───
function invRefresh() {
  const s = document.getElementById('invStage'); if (!s) return;
  if (!INV_Z) INV_Z = Math.max(.3, Math.min(1, (s.clientWidth - 34) / PW));
  const z = INV_Z;
  s.innerHTML = `<style>${invCSS(false)}${INV_GRID ? '#invPaper{background-image:linear-gradient(#0001 1px,transparent 1px),linear-gradient(90deg,#0001 1px,transparent 1px);background-size:20px 20px}' : ''}</style>
    <div id="invZW" style="position:relative;margin:0 auto"><div style="transform:scale(${z});transform-origin:0 0;width:${PW}px;position:absolute;left:0;top:0;box-shadow:0 2px 22px rgba(0,0,0,.45)">${buildInvoiceHTML(invSampleData())}</div></div>`;
  const H = invFit(s), w = document.getElementById('invZW');
  w.style.width = PW * z + 'px'; w.style.height = H * z + 'px';
  const zl = document.getElementById('invZl'); if (zl) zl.textContent = Math.round(z * 100) + '%';
  const e = INV_SEL && s.querySelector(`.ib[data-id="${INV_SEL}"]`);
  if (e) { e.classList.add('sel'); ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(h => e.insertAdjacentHTML('beforeend', `<i class="hd hd-${h}" data-hd="${h}"></i>`)); }
}

function invPanel() {
  const box = document.getElementById('invPanel'); if (!box) return;
  const tabs = [['el', '🧩 العناصر'], ['pr', '⚙️ الخصائص'], ['pg', '🎨 الصفحة']];
  let h = `<div class="inv-tabs">${tabs.map(t => `<button class="${INV_TAB === t[0] ? 'on' : ''}" onclick="INV_TAB='${t[0]}';invPanel()">${t[1]}</button>`).join('')}</div>`;
  const b = INV_SEL && invBlk(INV_SEL);
  if (INV_TAB === 'el') {
    h += `<div style="font-size:11.5px;color:var(--gray-light);line-height:1.7;margin-bottom:8px">اسحب أي عنصر على الورقة وغيّر حجمه من المقابض. أسهم لوحة المفاتيح تحرّك بدقة (Shift = ×10)، Delete يحذف.</div>
      <div class="inv-add">${[['text', '🔠 نص'], ['image', '🖼️ صورة'], ['line', '➖ خط'], ['box', '▭ إطار']].map(x => `<button class="btn btn-ghost" onclick="invAdd('${x[0]}')">${x[1]}</button>`).join('')}</div>
      ${invBlocks().slice().reverse().map(x => `<div class="inv-row ${x.id === INV_SEL ? 'on' : ''} ${x.hidden ? 'off' : ''}" onclick="invPick('${x.id}')"><span>${INV_NAMES[x.kind]}${x.kind === 'text' ? ' : ' + invEsc((x.txt || '').replace(/\n/g, ' ').slice(0, 16)) : ''}</span><span>
        <button title="${x.hidden ? 'إظهار' : 'إخفاء'}" onclick="event.stopPropagation();invShow('${x.id}',${!!x.hidden})">${x.hidden ? '🚫' : '👁️'}</button>
        ${INV_BI.includes(x.kind) ? '' : `<button title="حذف" onclick="event.stopPropagation();invDel('${x.id}')">🗑️</button>`}</span></div>`).join('')}
      <div style="font-size:11px;color:var(--gray-light);margin-top:8px">العناصر الأساسية عند إزالتها تُخفى فقط، ويمكن إرجاعها من هنا بزر 🚫.</div>`;
  } else if (INV_TAB === 'pr') {
    if (!b) h += `<div style="padding:24px 6px;text-align:center;color:var(--gray-light);font-size:13px">اختر عنصراً من الورقة أو من تبويب «العناصر»</div>`;
    else {
      const bi = INV_BI.includes(b.kind);
      h += `<div style="font-weight:700;margin:4px 0 10px">${INV_NAMES[b.kind]}</div>
        <div class="inv-add">${bi ? '' : `<button class="btn btn-ghost" onclick="invDup('${b.id}')">⧉ تكرار</button>`}
        <button class="btn btn-ghost" onclick="invOrder('${b.id}',1)">⬆ للأمام</button><button class="btn btn-ghost" onclick="invOrder('${b.id}',-1)">⬇ للخلف</button>
        <button class="btn btn-ghost" onclick="invDel('${b.id}')">🗑️ ${bi ? 'إخفاء' : 'حذف'}</button></div>
        <div>${INV_GEO.map(f => invFieldHTML(f, 'b')).join('')}</div>
        ${b.kind === 'table' ? '<div style="font-size:11.5px;color:var(--gray-light);line-height:1.7;margin-bottom:10px">ارتفاع الجدول يتبع عدد البنود تلقائياً. التصميم مرجعه ${INVT.designRows || 2} سطر؛ كل سطر إضافي يدفع العناصر التي تحته (جرّب زر «بنود المعاينة» في الأعلى).</div>' : ''}
        <hr style="border:0;border-top:1px solid var(--border);margin:6px 0 12px">
        ${bi ? (INV_FB[b.kind] || '').split(' ').map(k => INV_ALL[k]).filter(Boolean).map(f => invFieldHTML(f, 'g')).join('') : INV_CUS[b.kind].map(f => invFieldHTML(f, 'b')).join('')}`;
    }
  } else {
    h += INV_FB.page.split(' ').map(k => INV_ALL[k]).filter(Boolean).map(f => invFieldHTML(f, 'g')).join('') + `
      <div style="margin:6px 0 11px"><label class="form-label" style="font-size:12px;margin-bottom:4px">مغناطيس الشبكة (px)</label>
        <select class="form-select" onchange="INV_SNAP=+this.value"><option value="0" ${INV_SNAP === 0 ? 'selected' : ''}>بدون</option>${[1, 5, 10, 20].map(n => `<option value="${n}" ${INV_SNAP === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;margin-bottom:14px"><input type="checkbox" ${INV_GRID ? 'checked' : ''} onchange="invToggle('grid')"> إظهار الشبكة</label>
      <div class="inv-add"><button class="btn btn-ghost" onclick="invReset()">↺ افتراضي</button><button class="btn btn-ghost" onclick="invExport()">⬇ تصدير</button>
      <label class="btn btn-ghost" style="cursor:pointer">⬆ استيراد<input type="file" accept=".json" hidden onchange="invImport(this)"></label></div>`;
  }
  box.innerHTML = h;
}

function invInitDnD() {
  const P = document.getElementById('invStage');
  P.onpointerdown = ev => {
    const hd = ev.target.dataset && ev.target.dataset.hd, el = ev.target.closest && ev.target.closest('.ib');
    if (!el) { if (INV_SEL) { INV_SEL = null; invRefresh(); invPanel(); } return; }
    const b = invBlk(el.dataset.id); if (!b) return;
    ev.preventDefault();
    if (INV_SEL !== b.id) { INV_SEL = b.id; if (INV_TAB === 'pg') INV_TAB = 'pr'; invRefresh(); invPanel(); }
    const z = INV_Z || 1, sx = ev.clientX, sy = ev.clientY, o = { x: b.x, y: b.y, w: b.w, h: b.h }, S = INV_SNAP, sn = v => S ? Math.round(v / S) * S : Math.round(v);
    let moved = false;
    const mv = e => {
      const dx = (e.clientX - sx) / z, dy = (e.clientY - sy) / z; moved = true;
      if (!hd) { b.x = sn(o.x + dx); b.y = sn(o.y + dy); }
      else {
        let x = o.x, y = o.y, w = o.w, h = o.h;
        if (hd.includes('e')) w = Math.max(10, sn(o.w + dx));
        if (hd.includes('s')) h = Math.max(1, sn(o.h + dy));
        if (hd.includes('w')) { w = Math.max(10, o.x + o.w - sn(o.x + dx)); x = o.x + o.w - w; }
        if (hd.includes('n')) { h = Math.max(1, o.y + o.h - sn(o.y + dy)); y = o.y + o.h - h; }
        Object.assign(b, { x, y, w, h });
      }
      invRefresh();
    };
    const up = () => { window.removeEventListener('pointermove', mv); if (moved) { invSave(); invPanel(); } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up, { once: true });
  };
  if (!window._invKey) {
    window._invKey = 1;
    document.addEventListener('keydown', e => {
      if (!document.getElementById('invStage') || !INV_SEL || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const b = invBlk(INV_SEL); if (!b) return; const st = e.shiftKey ? 10 : 1;
      const m = { ArrowLeft: ['x', -st], ArrowRight: ['x', st], ArrowUp: ['y', -st], ArrowDown: ['y', st] }[e.key];
      if (m) { b[m[0]] += m[1]; invSave(); invRefresh(); invPanel(); e.preventDefault(); }
      else if (e.key === 'Delete') { invDel(INV_SEL); e.preventDefault(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'd') { invDup(INV_SEL); e.preventDefault(); }
    });
  }
}

async function renderInvoices() {
  const c = document.getElementById('content');
  try { INV_SHOP = await apiCall('/notifications/settings') || {}; } catch (e) { INV_SHOP = {}; }
  INV_Z = 0;
  c.innerHTML = `
  <style>
    .inv-layout{display:grid;grid-template-columns:minmax(300px,360px) 1fr;gap:18px;align-items:start}
    .inv-side{position:sticky;top:12px;max-height:calc(100vh - 150px);overflow:auto;padding:14px 16px}
    .inv-tabs{display:flex;gap:4px;margin-bottom:12px}
    .inv-tabs button{flex:1;padding:8px 4px;font-size:12.5px;font-weight:700;border:1px solid var(--border);background:transparent;color:inherit;border-radius:8px;cursor:pointer;font-family:inherit}
    .inv-tabs button.on{background:var(--primary,#dc2626);color:#fff;border-color:transparent}
    .inv-add{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.inv-add .btn{font-size:12px;padding:6px 10px}
    .inv-row{display:flex;justify-content:space-between;align-items:center;padding:7px 8px;border:1px solid var(--border);border-radius:8px;margin-bottom:5px;font-size:12.5px;cursor:pointer}
    .inv-row.on{border-color:#2563eb;background:rgba(37,99,235,.12)}.inv-row.off{opacity:.5}
    .inv-row button{background:none;border:0;cursor:pointer;font-size:14px;padding:0 3px}
    .inv-tool{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px;font-size:12px}
    .inv-tool button{padding:4px 10px;font-size:13px}
    #invStage{background:#4b5563;padding:16px;border-radius:12px;overflow:auto;max-height:calc(100vh - 200px);user-select:none;touch-action:none}
    #invStage .ib{cursor:move}#invStage .ib:hover{outline:1px dashed #60a5fa}#invStage .ib.sel{outline:2px solid #2563eb}
    .hd{position:absolute;width:10px;height:10px;background:#fff;border:2px solid #2563eb;border-radius:2px;z-index:5}
    .hd-nw{left:-6px;top:-6px;cursor:nwse-resize}.hd-n{left:calc(50% - 5px);top:-6px;cursor:ns-resize}.hd-ne{right:-6px;top:-6px;cursor:nesw-resize}
    .hd-e{right:-6px;top:calc(50% - 5px);cursor:ew-resize}.hd-se{right:-6px;bottom:-6px;cursor:nwse-resize}.hd-s{left:calc(50% - 5px);bottom:-6px;cursor:ns-resize}
    .hd-sw{left:-6px;bottom:-6px;cursor:nesw-resize}.hd-w{left:-6px;top:calc(50% - 5px);cursor:ew-resize}
    @media (max-width:1000px){.inv-layout{grid-template-columns:1fr}.inv-side{position:static;max-height:none}}
  </style>
  <div class="inv-layout">
    <div class="table-wrap inv-side"><div id="invPanel"></div></div>
    <div>
      <div class="inv-tool">
        <button class="btn btn-primary" onclick="invTestPrint()">🖨️ تجربة طباعة</button>
        <span>🔍 <button class="btn btn-ghost" onclick="invZoom(-.1)">−</button> <b id="invZl" style="display:inline-block;min-width:42px;text-align:center"></b> <button class="btn btn-ghost" onclick="invZoom(.1)">+</button> <button class="btn btn-ghost" onclick="invZoom(0)">ملاءمة</button></span>
        <span>بنود المعاينة: <button class="btn btn-ghost" onclick="invRows(-1)">−</button> <b id="invRowsL">${INV_ROWS}</b> <button class="btn btn-ghost" onclick="invRows(1)">+</button></span>
        <span>الوثيقة: <select class="form-select" style="width:auto;display:inline-block;padding:4px 8px;font-size:12px" onchange="INV_PREV.docType=this.value;invRefresh()">
          <option value="facture">فاتورة</option><option value="proforma">فاتورة شكلية</option><option value="bl">وصل تسليم</option></select></span>
        <label style="cursor:pointer"><input type="checkbox" checked onchange="INV_PREV.tva=this.checked;invRefresh()"> TVA</label>
        <label style="cursor:pointer"><input type="checkbox" onchange="INV_PREV.pay=this.checked?'cash':'';INV_PREV.timbre=this.checked;invRefresh()"> نقداً + طابع</label>
      </div>
      <div id="invStage"></div>
      <div style="font-size:11.5px;color:var(--gray-light);margin-top:8px">كل تعديل يُحفظ تلقائياً في هذا المتصفح ويُطبَّق على كل فاتورة تُطبع من زر «🖨️ طباعة» في صفحة العمليات. يمكنك تصدير التصميم لنقله إلى جهاز آخر.</div>
    </div>
  </div>`;
  invInitDnD(); invRefresh(); invPanel();
}
