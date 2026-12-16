'use strict';
(() => {
  const $ = id => document.getElementById(id);

  const render = () => {
    const today = Util.todayISO();
    const s = DB.getSettings();
    const o = DB.overview(today);

    $('greeting').textContent = s.teacherName ? `مرحبًا أ. ${s.teacherName}` : 'مرحبًا';
    $('todayLine').textContent = `${Util.weekday(today)} ${Util.fmtDate(today)}`;

    $('statStudents').textContent = o.students;
    $('statPresent').textContent = o.presentToday;
    $('statAbsent').textContent = o.absentToday;
    $('statFlagged').textContent = o.flaggedCount;
    $('flaggedLabel').textContent = s.absenceMode === 'consecutive'
      ? `غياب متتالٍ أكثر من ${s.absenceThreshold} أيام`
      : `غياب أكثر من ${s.absenceThreshold} أيام`;

    $('emptyBanner').hidden = o.students > 0 || DB.getClasses().length > 0;

    const recorded = o.presentToday + o.absentToday;
    if (recorded) {
      $('todayBar').innerHTML = `<i class="r-ok" style="width:${o.todayRate}%"></i><i class="r-bad" style="width:${o.todayAbsentRate}%"></i>`;
      $('todayNote').textContent = `نسبة الحضور ${Util.pct(o.todayRate)} — لم يُسجَّل ${o.notRecordedToday} طالب`;
    } else {
      $('todayBar').innerHTML = '';
      $('todayNote').textContent = o.students ? 'لم يُسجَّل حضور اليوم بعد' : 'لا يوجد طلاب';
    }

    const flagged = DB.flaggedStudents().slice(0, 6);
    $('flaggedList').innerHTML = flagged.length
      ? flagged.map(f => `
        <div class="list-row warn-row">
          <div class="who">
            <a href="student.html?id=${encodeURIComponent(f.student.studentId)}"><strong>⚠ ${Util.esc(f.student.name)}</strong></a>
            <div class="muted small">${Util.esc(DB.className(f.student.classId))}، ${Util.esc(DB.groupName(f.student.groupId))}</div>
          </div>
          <span class="badge badge-warn">عدد أيام الغياب: ${f.count}</span>
        </div>`).join('')
      : UI.emptyState(o.students ? 'لا يوجد طلاب تجاوزوا حد الغياب.' : 'ستظهر هنا أسماء الطلاب كثيري الغياب.');
  };

  $('seedBtn').addEventListener('click', () => {
    try {
      DB.seedDemo();
      UI.toast('تم تحميل البيانات التجريبية', 'success');
      render();
    } catch (e) { UI.toast(e.message, 'error'); }
  });

  render();
})();
