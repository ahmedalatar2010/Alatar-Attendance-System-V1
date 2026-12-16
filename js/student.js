'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const id = new URLSearchParams(location.search).get('id');
  const st = id ? DB.getStudent(id) : null;

  if (!st) {
    $('notFound').hidden = false;
    $('notFound').innerHTML = UI.emptyState('لم يتم العثور على هذا الطالب. ربما تم حذفه.', '<a class="btn btn-primary" href="students.html">العودة إلى الطلاب</a>');
    return;
  }

  $('detail').hidden = false;
  document.title = `${st.name} — ${DB.getSettings().appName}`;
  $('sName').textContent = st.name;
  $('sClassGroup').textContent = `${DB.className(st.classId)} — ${DB.groupName(st.groupId)}`;
  $('editLink').href = `students.html?edit=${encodeURIComponent(st.studentId)}`;
  $('sPhone').innerHTML = Util.tel(st.phone);
  $('sParent').innerHTML = Util.tel(st.parentPhone);
  $('sCreated').textContent = Util.fmtDate(st.createdAt);
  $('sNotes').textContent = st.notes || '—';

  /* ---------- الحضور ---------- */
  const stats = DB.studentStats(st.studentId);
  const settings = DB.getSettings();
  const count = DB.absenceCount(stats);
  if (count > settings.absenceThreshold) {
    $('flagBox').hidden = false;
    $('flagBox').innerHTML = `<strong>⚠ تنبيه غياب:</strong> عدد أيام الغياب ${count}، وهو أكبر من الحد المسموح (${settings.absenceThreshold}).`;
  }

  const stat = (v, l, c = '') => `<article class="stat ${c}"><div class="stat-value">${v}</div><div class="stat-label">${l}</div></article>`;
  $('attStats').innerHTML = [
    stat(stats.present, 'عدد أيام الحضور', 'stat-ok'),
    stat(stats.absent, 'عدد أيام الغياب', 'stat-bad'),
    stat(Util.pct(stats.presentPct), 'نسبة الحضور', 'stat-ok'),
    stat(Util.pct(stats.absentPct), 'نسبة الغياب', 'stat-bad')
  ].join('');

  const hist = stats.history.slice().reverse();
  $('attTable').innerHTML = hist.length
    ? `<table class="table">
        <thead><tr><th>التاريخ</th><th>الحالة</th></tr></thead>
        <tbody>${hist.map(h => `<tr><td class="nowrap">${Util.fmtDate(h.date)} <span class="muted small">${Util.weekday(h.date)}</span></td><td>${Util.badge(h.status)}</td></tr>`).join('')}</tbody>
      </table>`
    : UI.emptyState('لا توجد سجلات حضور لهذا الطالب بعد.');

  /* ---------- الامتحانات ---------- */
  const exams = DB.studentExams(st.studentId);
  $('examTable').innerHTML = exams.length
    ? `<table class="table stack">
        <thead><tr><th>الامتحان</th><th>التاريخ</th><th>الدرجة</th><th>الدرجة النهائية</th><th>النسبة</th></tr></thead>
        <tbody>${exams.map(x => `
          <tr>
            <td data-label="الامتحان"><strong>${Util.esc(x.exam.name)}</strong></td>
            <td data-label="التاريخ" class="nowrap">${Util.fmtDate(x.exam.date)}</td>
            <td data-label="الدرجة">${x.result ? x.result.score : '<span class="muted">لم تُسجَّل</span>'}</td>
            <td data-label="الدرجة النهائية">${x.exam.maxScore}</td>
            <td data-label="النسبة">${x.pct === null ? '—' : `<span class="badge ${x.pct >= 50 ? 'badge-ok' : 'badge-bad'}">${Util.pct(x.pct)}</span>`}</td>
          </tr>`).join('')}
        </tbody>
      </table>`
    : UI.emptyState('لا توجد امتحانات لهذا الطالب بعد.');
})();
