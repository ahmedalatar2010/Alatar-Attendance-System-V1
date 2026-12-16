'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const PAGE = 100;
  const f = { classId: '', groupId: '', studentId: '', status: '', from: '', to: '' };
  let limit = PAGE;

  /* ---------- القوائم ---------- */
  const fillClass = () => UI.fillSelect($('fClass'), DB.getClasses(), {
    value: c => c.classId, label: c => c.name, placeholder: 'كل الصفوف', selected: f.classId
  });
  const fillGroup = () => UI.fillSelect($('fGroup'), f.classId ? DB.getGroups(f.classId) : DB.getGroups(), {
    value: g => g.groupId, label: g => (f.classId ? g.name : `${DB.className(g.classId)} — ${g.name}`),
    placeholder: 'كل المجموعات', selected: f.groupId
  });
  const fillStudent = () => UI.fillSelect($('fStudent'), DB.getStudents({ classId: f.classId, groupId: f.groupId }), {
    value: s => s.studentId, label: s => s.name, placeholder: 'كل الطلاب', selected: f.studentId
  });

  /* ---------- التصفية ---------- */
  const filtered = () => {
    const students = new Map(DB.getData().students.map(s => [s.studentId, s]));
    return DB.getData().attendance
      .filter(a =>
        students.has(a.studentId) &&
        (!f.classId || a.classId === f.classId) &&
        (!f.groupId || a.groupId === f.groupId) &&
        (!f.studentId || a.studentId === f.studentId) &&
        (!f.status || a.status === f.status) &&
        (!f.from || a.date >= f.from) &&
        (!f.to || a.date <= f.to))
      .map(a => ({ a, name: students.get(a.studentId).name }))
      .sort((x, y) => y.a.date.localeCompare(x.a.date) || x.name.localeCompare(y.name, 'ar'));
  };

  const render = () => {
    const rows = filtered();
    const p = rows.filter(r => r.a.status === 'present').length;
    $('summaryLine').textContent = rows.length
      ? `${rows.length} سجل — حاضر ${p} — غائب ${rows.length - p}`
      : '';

    if (!rows.length) {
      $('tableWrap').innerHTML = UI.emptyState(
        DB.getData().attendance.length ? 'لا توجد سجلات مطابقة للتصفية.' : 'لا توجد سجلات حضور بعد. سجّل الحضور من صفحة "تسجيل الحضور".',
        DB.getData().attendance.length ? '' : '<a class="btn btn-primary" href="attendance.html">تسجيل الحضور</a>');
      $('moreWrap').hidden = true;
      return;
    }
    const shown = rows.slice(0, limit);
    $('tableWrap').innerHTML = `
      <table class="table stack">
        <thead><tr><th>التاريخ</th><th>الطالب</th><th>المجموعة</th><th>الحالة</th><th><span class="sr">إجراءات</span></th></tr></thead>
        <tbody>${shown.map(({ a, name }) => `
          <tr data-id="${Util.esc(a.attendanceId)}">
            <td data-label="التاريخ" class="nowrap">${Util.fmtDate(a.date)}</td>
            <td data-label="الطالب"><a href="student.html?id=${encodeURIComponent(a.studentId)}">${Util.esc(name)}</a></td>
            <td data-label="المجموعة">${Util.esc(DB.groupName(a.groupId))}</td>
            <td data-label="الحالة">${Util.badge(a.status)}</td>
            <td class="actions-cell"><div class="row-actions">
              <button type="button" class="btn btn-sm" data-act="edit">تعديل</button>
              <button type="button" class="btn btn-sm btn-danger" data-act="del">حذف</button>
            </div></td>
          </tr>`).join('')}
        </tbody>
      </table>`;
    $('moreWrap').hidden = rows.length <= limit;
  };

  const rerender = () => { limit = PAGE; render(); };

  /* ---------- الأحداث ---------- */
  $('fClass').addEventListener('change', e => {
    f.classId = e.target.value; f.groupId = ''; f.studentId = '';
    fillGroup(); fillStudent(); rerender();
  });
  $('fGroup').addEventListener('change', e => {
    f.groupId = e.target.value; f.studentId = '';
    const g = DB.getGroup(f.groupId);
    if (g && f.classId !== g.classId) { f.classId = g.classId; fillClass(); }
    fillStudent(); rerender();
  });
  $('fStudent').addEventListener('change', e => { f.studentId = e.target.value; rerender(); });
  $('fStatus').addEventListener('change', e => { f.status = e.target.value; rerender(); });
  $('fFrom').addEventListener('change', e => { f.from = e.target.value; rerender(); });
  $('fTo').addEventListener('change', e => { f.to = e.target.value; rerender(); });
  $('moreBtnRec').addEventListener('click', () => { limit += PAGE; render(); });

  document.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => {
    const t = Util.todayISO();
    const r = b.dataset.range;
    if (r === 'all') { f.from = ''; f.to = ''; }
    else if (r === 'today') { f.from = t; f.to = t; }
    else { f.from = Util.addDays(t, -(Number(r) - 1)); f.to = t; }
    $('fFrom').value = f.from;
    $('fTo').value = f.to;
    rerender();
  }));

  Util.on($('tableWrap'), 'click', '[data-act]', async (e, btn) => {
    const id = btn.closest('tr').dataset.id;
    const rec = DB.getData().attendance.find(a => a.attendanceId === id);
    if (!rec) return;
    const st = DB.getStudent(rec.studentId);

    if (btn.dataset.act === 'edit') {
      UI.modal({
        title: 'تعديل سجل الحضور',
        body: `
          <p><strong>${Util.esc(st ? st.name : '')}</strong> — ${Util.fmtDate(rec.date)}</p>
          <div class="radio-row" role="radiogroup" aria-label="الحالة">
            <label><input type="radio" name="status" value="present" ${rec.status === 'present' ? 'checked' : ''}><span>🟢 حاضر</span></label>
            <label><input type="radio" name="status" value="absent" ${rec.status === 'absent' ? 'checked' : ''}><span>🔴 غائب</span></label>
          </div>`,
        onSubmit: form => {
          DB.updateAttendanceStatus(id, form.elements.status.value);
          UI.toast('تم تعديل السجل', 'success');
          render();
        }
      });
    } else {
      const ok = await UI.confirm({
        message: `هل أنت متأكد من حذف سجل ${st ? st.name : ''} بتاريخ ${Util.fmtDate(rec.date)}؟`
      });
      if (!ok) return;
      try { DB.deleteAttendance(id); UI.toast('تم حذف السجل', 'success'); render(); }
      catch (err) { UI.toast(err.message, 'error'); }
    }
  });

  /* ---------- البداية ---------- */
  fillClass(); fillGroup(); fillStudent();
  render();
})();
