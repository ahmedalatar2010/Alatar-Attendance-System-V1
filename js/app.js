'use strict';
/* ==========================================================================
   app.js — المكوّنات المشتركة بين كل الصفحات:
   الشريط الجانبي والتنقل، البحث السريع، الوضع الليلي، النوافذ، الإشعارات
   ========================================================================== */
const Util = {
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  todayISO: () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  addDays: (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  },
  fmtDate: iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  },
  weekday: iso => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('ar-EG', { weekday: 'long' });
  },
  pct: v => (v === null || v === undefined ? '—' : `${v}%`),
  tel: p => (p
    ? `<a class="tel" dir="ltr" href="tel:${Util.esc(p)}">${Util.esc(p)}</a>`
    : '<span class="muted">—</span>'),
  debounce: (fn, ms = 200) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  },
  // ربط حدث بعنصر ابن عبر Event Delegation
  on: (root, type, selector, handler) => {
    root.addEventListener(type, e => {
      const el = e.target.closest(selector);
      if (el && root.contains(el)) handler(e, el);
    });
  },
  formData: form => Object.fromEntries(new FormData(form).entries()),
  badge: (status) => (status === 'present'
    ? '<span class="badge badge-ok">🟢 حاضر</span>'
    : '<span class="badge badge-bad">🔴 غائب</span>')
};

const Theme = {
  apply: t => { document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light'; },
  current: () => document.documentElement.dataset.theme || 'light',
  toggle() {
    const next = Theme.current() === 'dark' ? 'light' : 'dark';
    try { DB.updateSettings({ theme: next }); } catch (e) { UI.toast(e.message, 'error'); }
    Theme.apply(next);
    const btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = next === 'dark' ? '☀️' : '🌙';
    window.dispatchEvent(new CustomEvent('theme:change', { detail: next }));
  }
};

const UI = {
  toast(msg, type = 'info') {
    const root = document.getElementById('toasts');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), type === 'error' ? 6000 : 3200);
  },

  fillSelect(sel, items, { value, label, placeholder = '', selected = '' } = {}) {
    const opts = [];
    if (placeholder !== null) opts.push(`<option value="">${Util.esc(placeholder)}</option>`);
    items.forEach(it => {
      const v = value(it);
      opts.push(`<option value="${Util.esc(v)}"${v === selected ? ' selected' : ''}>${Util.esc(label(it))}</option>`);
    });
    sel.innerHTML = opts.join('');
  },

  emptyState(text, actionHtml = '') {
    return `<div class="empty"><p>${Util.esc(text)}</p>${actionHtml}</div>`;
  },

  /**
   * نافذة منبثقة عامة.
   * onSubmit(form, close) — إرجاع false أو رمي خطأ يبقي النافذة مفتوحة.
   */
  modal({ title, body, submitText = 'حفظ', cancelText = 'إلغاء', onSubmit, onOpen, onClose, wide = false, danger = false, hideSubmit = false }) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <form class="modal${wide ? ' modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${Util.esc(title)}" novalidate>
        <div class="modal-head">
          <h2>${Util.esc(title)}</h2>
          <button type="button" class="icon-btn" data-close aria-label="إغلاق">✕</button>
        </div>
        <div class="modal-body">${body}</div>
        <div class="form-error" role="alert" hidden></div>
        <div class="modal-foot">
          <button type="button" class="btn" data-close>${Util.esc(cancelText)}</button>
          ${hideSubmit ? '' : `<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${Util.esc(submitText)}</button>`}
        </div>
      </form>`;
    const form = backdrop.querySelector('form');
    const errBox = backdrop.querySelector('.form-error');
    const previous = document.activeElement;
    let closed = false;

    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('modal-open');
      if (previous && previous.focus) previous.focus();
      if (onClose) onClose();
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const showError = msg => { errBox.textContent = msg; errBox.hidden = !msg; };

    document.addEventListener('keydown', onKey);
    backdrop.addEventListener('mousedown', e => { if (e.target === backdrop) close(); });
    backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      showError('');
      const btn = form.querySelector('button[type=submit]');
      if (btn) btn.disabled = true;
      try {
        const res = onSubmit ? await onSubmit(form, close) : undefined;
        if (res !== false) close();
      } catch (err) {
        showError(err.message || 'حدث خطأ غير متوقع');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.body.appendChild(backdrop);
    document.body.classList.add('modal-open');
    const focusEl = form.querySelector('input:not([type=hidden]), select, textarea') || form.querySelector('[data-close].btn');
    if (focusEl) focusEl.focus();
    if (onOpen) onOpen(form, close);
    return { close, form, showError };
  },

  confirm({ title = 'تأكيد', message, detail = '', confirmText = 'حذف', danger = true }) {
    return new Promise(resolve => {
      let decided = false;
      UI.modal({
        title,
        body: `<p class="confirm-msg">${Util.esc(message)}</p>${detail ? `<p class="muted">${Util.esc(detail)}</p>` : ''}`,
        submitText: confirmText,
        danger,
        onSubmit: () => { decided = true; resolve(true); },
        onClose: () => { if (!decided) resolve(false); }
      });
      const cancel = document.querySelector('.modal-backdrop:last-of-type [data-close].btn');
      if (cancel) cancel.focus();
    });
  },

  refreshBrand() {
    const s = DB.getSettings();
    document.querySelectorAll('.brand-name').forEach(el => { el.textContent = s.appName; });
    const t = document.body.dataset.title;
    document.title = t ? `${t} — ${s.appName}` : s.appName;
  }
};

/* ---------- بناء الهيكل المشترك (التنقل + الشريط العلوي) ---------- */
(() => {
  const NAV = [
    { id: 'index', href: 'index.html', label: 'الرئيسية', icon: '🏠' },
    { id: 'attendance', href: 'attendance.html', label: 'تسجيل الحضور', icon: '✅' },
    { id: 'students', href: 'students.html', label: 'الطلاب', icon: '👥' },
    { id: 'classes', href: 'classes.html', label: 'الصفوف والمجموعات', icon: '🏫' },
    { id: 'exams', href: 'exams.html', label: 'الامتحانات', icon: '📝' },
    { id: 'records', href: 'records.html', label: 'السجلات', icon: '📋' },
    { id: 'statistics', href: 'statistics.html', label: 'الإحصائيات', icon: '📊' },
    { id: 'settings', href: 'settings.html', label: 'الإعدادات', icon: '⚙️' }
  ];
  const BOTTOM = ['index', 'attendance', 'students', 'exams'];

  const settings = DB.getSettings();
  Theme.apply(settings.theme);

  const page = document.body.dataset.page;
  const activeId = page === 'student' ? 'students' : page;
  const main = document.getElementById('main');
  if (!main) return;

  const sidebar = document.createElement('aside');
  sidebar.className = 'sidebar';
  sidebar.id = 'sidebar';
  sidebar.innerHTML = `
    <div class="brand"><span class="brand-mark" aria-hidden="true">✓</span><span class="brand-name"></span></div>
    <nav class="side-nav" aria-label="التنقل الرئيسي">
      ${NAV.map(n => `<a href="${n.href}" class="side-link${n.id === activeId ? ' active' : ''}"${n.id === activeId ? ' aria-current="page"' : ''}><span aria-hidden="true">${n.icon}</span>${n.label}</a>`).join('')}
    </nav>`;

  const scrim = document.createElement('div');
  scrim.className = 'scrim';

  const wrap = document.createElement('div');
  wrap.className = 'main-wrap';
  const topbar = document.createElement('header');
  topbar.className = 'topbar';
  topbar.innerHTML = `
    <button type="button" class="icon-btn menu-btn" id="menuBtn" aria-label="القائمة" aria-controls="sidebar">☰</button>
    <div class="page-title">${Util.esc(document.body.dataset.title || '')}</div>
    <div class="search">
      <input type="search" id="globalSearch" placeholder="ابحث بالاسم أو رقم الهاتف…" autocomplete="off" aria-label="بحث عن طالب">
      <div class="search-results" id="searchResults" hidden></div>
    </div>
    <button type="button" class="icon-btn" id="themeBtn" aria-label="تبديل الوضع الليلي">${settings.theme === 'dark' ? '☀️' : '🌙'}</button>`;

  const app = document.createElement('div');
  app.className = 'app';
  main.parentNode.insertBefore(app, main);
  wrap.append(topbar, main);
  app.append(sidebar, wrap);

  const bottom = document.createElement('nav');
  bottom.className = 'bottom-nav';
  bottom.setAttribute('aria-label', 'تنقل سريع');
  bottom.innerHTML = BOTTOM.map(id => {
    const n = NAV.find(x => x.id === id);
    return `<a href="${n.href}" class="${id === activeId ? 'active' : ''}"><span aria-hidden="true">${n.icon}</span>${n.label.replace('تسجيل ', '')}</a>`;
  }).join('') + '<button type="button" id="moreBtn"><span aria-hidden="true">☰</span>المزيد</button>';

  const toasts = document.createElement('div');
  toasts.className = 'toasts';
  toasts.id = 'toasts';
  toasts.setAttribute('aria-live', 'polite');
  document.body.append(scrim, bottom, toasts);

  UI.refreshBrand();

  const setDrawer = open => {
    sidebar.classList.toggle('open', open);
    scrim.classList.toggle('show', open);
  };
  document.getElementById('menuBtn').addEventListener('click', () => setDrawer(!sidebar.classList.contains('open')));
  document.getElementById('moreBtn').addEventListener('click', () => setDrawer(true));
  scrim.addEventListener('click', () => setDrawer(false));
  document.getElementById('themeBtn').addEventListener('click', Theme.toggle);

  /* ----- البحث السريع ----- */
  const input = document.getElementById('globalSearch');
  const results = document.getElementById('searchResults');
  const renderResults = () => {
    const q = input.value.trim();
    if (!q) { results.hidden = true; return; }
    const list = DB.searchStudents(q);
    results.innerHTML = list.length
      ? list.map(s => `<a class="search-item" href="student.html?id=${encodeURIComponent(s.studentId)}">
          <strong>${Util.esc(s.name)}</strong>
          <span class="muted">${Util.esc(DB.className(s.classId))}، ${Util.esc(DB.groupName(s.groupId))}</span>
          <span class="muted" dir="ltr">${Util.esc(s.phone || s.parentPhone || '')}</span></a>`).join('')
      : '<div class="search-empty">لا توجد نتائج</div>';
    results.hidden = false;
  };
  input.addEventListener('input', Util.debounce(renderResults, 120));
  input.addEventListener('focus', renderResults);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const first = results.querySelector('.search-item');
      if (first) { e.preventDefault(); location.href = first.href; }
    } else if (e.key === 'Escape') { results.hidden = true; }
  });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) results.hidden = true; });

  /* ----- أخطاء التخزين ----- */
  window.addEventListener('db:error', () => UI.toast('تعذر حفظ البيانات. تحقق من مساحة التخزين في المتصفح.', 'error'));
  if (DB.loadFailed()) {
    UI.toast('تعذرت قراءة البيانات المحفوظة. تم حفظ نسخة منها وبدء بيانات جديدة.', 'error');
  }
})();
