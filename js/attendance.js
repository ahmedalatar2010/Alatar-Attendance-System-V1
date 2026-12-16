'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = { date: Util.todayISO(), classId: '', groupId: '', students: [], status: new Map(), hadRecords: false, dirty: false };

  /* ---------- مساعدات ---------- */
  const fillClasses = () => UI.fillSelect($('classSel'), DB.getClasses(), {
    value: c => c.classId, label: c => c.name, placeholder: 'اختر الصف', selected: state.classId
  });
  const fillGroups = () => {
    if (!state.classId) {
      UI.fillSelect($('groupSel'), [], { value: () => '', label: () => '', placeholder: 'اختر الصف أولًا' });
      return;
    }
    UI.fillSelect($('groupSel'), DB.getGroups(state.classId), {
      value: g => g.groupId, label: g => g.name, placeholder: 'اختر المجموعة', selected: state.groupId
    });
  };

  // يسأل المستخدم قبل تجاهل تغييرات غير محفوظة
  const guard = async revert => {
    if (!state.dirty) return true;
    const ok = await UI.confirm({
      title: 'تغييرات غير محفوظة', message: 'لديك تغييرات لم تُحفظ. هل تريد تجاهلها؟',
      confirmText: 'تجاهل التغييرات'
    });
    if (!ok) revert();
    return ok;
  };

  const counts = () => {
    let p = 0, a = 0;
    state.students.forEach(s => {
      const v = state.status.get(s.studentId);
      if (v === 'present') p++; else if (v === 'absent') a++;
    });
    $('cntPresent').textContent = p;
    $('cntAbsent').textContent = a;
    $('cntUnset').textContent = state.students.length - p - a;
    return { p, a, unset: state.students.length - p - a };
  };

  const paintRow = (row, status) => {
    row.dataset.status = status || '';
    row.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.status === status)));
  };

  /* ---------- العرض ---------- */
  const renderHeader = () => {
    $('dateInput').value = state.date;
    $('dateBig').textContent = Util.fmtDate(state.date);
    $('dateDay').textContent = Util.weekday(state.date) + (state.date === Util.todayISO() ? ' — اليوم' : '');
  };

  const render = () => {
    renderHeader();
    const has = state.groupId && state.students.length;
    $('tools').hidden = !has;
    $('saveBar').hidden = !has;
    $('statusNote').hidden = true;

    if (!DB.getClasses().length) {
      $('listArea').innerHTML = UI.emptyState('لا توجد صفوف بعد. أضف صفًا ومجموعة وطلابًا للبدء.', '<a class="btn btn-primary" href="classes.html">الصفوف والمجموعات</a>');
      return;
    }
    if (!state.groupId) {
      $('listArea').innerHTML = UI.emptyState('اختر الصف ثم المجموعة لعرض الطلاب.');
      return;
    }
    if (!state.students.length) {
      $('listArea').innerHTML = UI.emptyState('لا يوجد طلاب في هذه المجموعة.', `<a class="btn btn-primary" href="students.html?group=${encodeURIComponent(state.groupId)}">إضافة طلاب</a>`);
      return;
    }

    $('statusNote').hidden = false;
    $('statusNote').textContent = state.hadRecords
      ? `تم تحميل سجل محفوظ بتاريخ ${Util.fmtDate(state.date)}. يمكنك تعديله ثم الضغط على "حفظ الحضور".`
      : 'سجل جديد لهذا اليوم. حدّد حالة كل طالب أو استخدم أزرار التسجيل الجماعي.';

    $('listArea').innerHTML = `<ul class="att-list">${state.students.map(s => {
      const v = state.status.get(s.studentId) || '';
      return `
      <li class="att-row" data-id="${Util.esc(s.studentId)}" data-status="${v}">
        <div class="att-who">
          <a class="att-name" href="student.html?id=${encodeURIComponent(s.studentId)}">${Util.esc(s.name)}</a>
          <div>${Util.tel(s.phone)}</div>
        </div>
        <div class="seg" role="group" aria-label="حالة ${Util.esc(s.name)}">
          <button type="button" class="seg-btn seg-present" data-status="present" aria-pressed="${v === 'present'}">🟢 حاضر</button>
          <button type="button" class="seg-btn seg-absent" data-status="absent" aria-pressed="${v === 'absent'}">🔴 غائب</button>
        </div>
      </li>`;
    }).join('')}</ul>`;
    counts();
  };

  const load = () => {
    state.dirty = false;
    state.status = new Map();
    state.students = [];
    state.hadRecords = false;
    if (state.groupId) {
      state.students = DB.getStudents({ groupId: state.groupId });
      const rec = DB.getAttendance(state.date, state.groupId); // يحمّل السجل السابق تلقائيًا
      rec.forEach(r => state.status.set(r.studentId, r.status));
      state.hadRecords = rec.length > 0;
    }
    render();
  };

  /* ---------- الأحداث ---------- */
  $('classSel').addEventListener('change', async () => {
    const prev = state.classId;
    if (!(await guard(() => { $('classSel').value = prev; }))) return;
    state.classId = $('classSel').value;
    state.groupId = '';
    fillGroups();
    load();
  });

  $('groupSel').addEventListener('change', async () => {
    const prev = state.groupId;
    if (!(await guard(() => { $('groupSel').value = prev; }))) return;
    state.groupId = $('groupSel').value;
    load();
  });

  $('dateInput').addEventListener('change', async () => {
    const prev = state.date;
    const next = $('dateInput').value;
    if (!DB.validDate(next)) { $('dateInput').value = prev; return; }
    if (!(await guard(() => { $('dateInput').value = prev; }))) return;
    state.date = next;
    load();
  });

  $('todayBtn').addEventListener('click', async () => {
    if (state.date === Util.todayISO()) return;
    if (!(await guard(() => {}))) return;
    state.date = Util.todayISO();
    load();
  });

  Util.on($('listArea'), 'click', '.seg-btn', (e, btn) => {
    const row = btn.closest('.att-row');
    const id = row.dataset.id;
    state.status.set(id, btn.dataset.status);
    state.dirty = true;
    paintRow(row, btn.dataset.status);
    counts();
  });

  const markAll = status => {
    state.students.forEach(s => state.status.set(s.studentId, status));
    state.dirty = true;
    document.querySelectorAll('.att-row').forEach(r => paintRow(r, status));
    counts();
  };
  $('allPresent').addEventListener('click', () => markAll('present'));
  $('allAbsent').addEventListener('click', () => markAll('absent'));

  $('saveBtn').addEventListener('click', () => {
    const { unset } = counts();
    if (unset > 0) {
      UI.toast(`حدّد حالة جميع الطلاب أولًا (متبقٍ ${unset})`, 'error');
      const first = state.students.find(s => !state.status.get(s.studentId));
      const row = first && document.querySelector(`.att-row[data-id="${first.studentId}"]`);
      if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    try {
      const entries = state.students.map(s => ({ studentId: s.studentId, status: state.status.get(s.studentId) }));
      const res = DB.saveAttendance({ date: state.date, groupId: state.groupId, entries });
      state.dirty = false;
      state.hadRecords = true;
      UI.toast(res.updated && !res.created ? 'تم تحديث سجل الحضور' : 'تم حفظ الحضور', 'success');
      render();
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  window.addEventListener('beforeunload', e => {
    if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ---------- البداية ---------- */
  const g = params.get('group') ? DB.getGroup(params.get('group')) : null;
  if (g) { state.classId = g.classId; state.groupId = g.groupId; }
  fillClasses();
  fillGroups();
  load();
})();
