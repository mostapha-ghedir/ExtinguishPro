// FireForce — طبقة تجربة الاستخدام والتشغيل
// ملاحظة: كل الملفات سكربتات عادية تتشارك النطاق العام وتُحمَّل بالترتيب في index.html

// ─── UX LAYER ─────────────────────────────────────────────────────────────────
window.UX = (function () {
  const content = document.getElementById('content');


  // modals: scroll lock, focus in/out, dialog semantics
  let lastFocus = null;
  const openModals = () => [...document.querySelectorAll('.modal-overlay')].filter(el => getComputedStyle(el).display !== 'none');
  function syncModals() {
    const open = openModals().length > 0;
    document.body.classList.toggle('modal-open', open);
    if (!open && lastFocus && document.contains(lastFocus)) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} lastFocus = null; }
  }
  new MutationObserver(syncModals).observe(document.body, { childList: true });
  function modalOpened(ov) {
    if (!lastFocus && document.activeElement !== document.body) lastFocus = document.activeElement;
    const box = ov.querySelector('.modal-box');
    if (box) { box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); }
    ov.querySelectorAll('.modal-close').forEach(b => b.setAttribute('aria-label', 'إغلاق'));
    document.body.classList.add('modal-open');
    if (!matchMedia('(pointer:coarse)').matches)
      requestAnimationFrame(() => ov.querySelector('input:not([type=hidden]):not([disabled]), select, textarea')?.focus({ preventScroll: true }));
  }

  // section change: fade in + back to top (not when the same section just refreshes)
  let lastSec = null;
  function viewEnter(sec) {
    if (sec === lastSec) return;
    lastSec = sec;
    content.classList.remove('view-enter'); void content.offsetWidth; content.classList.add('view-enter');
    window.scrollTo({ top: 0, behavior: 'auto' });
    const t = document.getElementById('topbarTitle')?.textContent;
    document.title = (t ? t + ' — ' : '') + 'FireForce';
  }

  // keyboard: Esc closes dialogs/menu, "/" or Ctrl+K jumps to search, nav items work with Enter/Space
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (openModals().length) { closeModal(); e.preventDefault(); } else closeSidebar();
      return;
    }
    const typing = /^(input|textarea|select)$/i.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      const s = document.querySelector('#content .search-input');
      if (s) { e.preventDefault(); s.focus(); s.select(); }
    }
  });
  document.querySelectorAll('.nav-item').forEach(el => { el.tabIndex = 0; el.setAttribute('role', 'button'); });
  document.getElementById('sidebar').addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('nav-item')) { e.preventDefault(); e.target.click(); }
  });
  document.getElementById('menuBtn')?.setAttribute('aria-label', 'القائمة');
  document.getElementById('toast')?.setAttribute('aria-live', 'polite');

  return { modalOpened, syncModals, viewEnter };
})();

// ─── INIT ─────────────────────────────────────────────────────────────────────
loadData().then(() => showSection('dashboard'));

// إغلاق قوائم «المزيد» عند النقر على أي عنصر منها أو خارجها
document.addEventListener('click', e => {
  document.querySelectorAll('details.more-menu[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.more-menu-list button')) d.removeAttribute('open'); });
});
