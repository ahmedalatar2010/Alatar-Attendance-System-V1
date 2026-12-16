'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const f = { classId: '', groupId: '', sort: 'name' };

  const stat = (value, label, cls = '') =>
    `<article class="stat ${cls}"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></article>`;

  const renderOverview = () => {
    const o = DB.overview(Util.todayISO());
    $('overview').innerHTML = [
      stat(o.students, 'إجمالي الطلاب'),
      stat(o.classes, 'إجمالي الصفوف'),
      stat(o.groups, 'إجمالي المجموعات'),
      stat(o.presentToday, 'الحاضرون اليوم', 'stat-ok'),
      stat(o.absentToday, 'الغائبون اليوم', 'stat-bad'),
      stat(Util.pct(o.todayRate), 'نسبة الحضور اليوم', 'stat-ok'),
      stat(Util.pct(o.todayAbsentRate), 'نسبة الغياب اليوم', 'stat-bad'),
      stat(Util.pct(o.overallRate), 'نسبة الحضور الإجمالية', 'stat-ok')
    ].join('');
  };

  const renderFlagged = () => {
    const s = DB.getSettings();
    $('thresholdLine').textContent = s.absenceMode === 'consecutive'
      ? `يُنبَّه عند الغياب المتتالي لأكثر من ${s.absenceThreshold} أيام (يمكن تغيير ذلك من الإعدادات)`
      : `يُنبَّه عند الغياب لأكثر من ${s.absenceThreshold} أيام (يمكن تغيير ذلك من الإعدادات)`;
    const list = DB.flaggedStudents();
    $('flaggedList').innerHTML = list.length
      ? list.map(x => `
        <div class="list-row warn-row">
          <div class="who">
            <a href="student.html?id=${encodeURIComponent(x.student.studentId)}"><strong>⚠ ${Util.esc(x.student.name)}</strong></a>
            <div class="muted small">${Util.esc(DB.className(x.student.classId))}، ${Util.esc(DB.groupName(x.student.groupId))}</div>
          </div>
          <div class="actions">
            <span class="badge badge-warn">عدد أيام الغياب: ${x.count}</span>
            ${Util.tel(x.student.parentPhone)}
          </div>
        </div>`).join('')
      : UI.emptyState('لا يوجد طلاب تجاوزوا حد الغياب.');
  };

  const renderGroups = () => {
    const rates = DB.groupRates();
    $('groupRates').innerHTML = rates.length
      ? rates.map(r => {
        const cls = r.rate === null ? '' : r.rate < 60 ? 'bad' : r.rate < 80 ? 'warn' : '';
        return `
        <div class="list-row">
          <div class="who" style="flex:1;min-width:180px">
            <strong>${Util.esc(r.group.name)}</strong>
            <span class="muted small"> — ${Util.esc(r.className)}</span>
          </div>
          <div style="flex:2;min-width:160px;display:flex;align-items:center;gap:.7rem">
            <div class="bar ${cls}" style="flex:1"><i style="width:${r.rate || 0}%"></i></div>
            <b style="min-width:52px;text-align:end">${Util.pct(r.rate)}</b>
          </div>
        </div>`;
      }).join('')
      : UI.emptyState('لا توجد مجموعات بعد.');
  };

  const renderTable = () => {
    const stats = DB.allStats();
    const th = DB.getSettings().absenceThreshold;
    let rows = DB.getStudents({ classId: f.classId, groupId: f.groupId }).map(s => ({ s, st: stats.get(s.studentId) }));
    if (f.sort === 'absent') rows.sort((a, b) => DB.absenceCount(b.st) - DB.absenceCount(a.st));
    else if (f.sort === 'rate') rows.sort((a, b) => (a.st.presentPct ?? 101) - (b.st.presentPct ?? 101));

    if (!rows.length) {
      $('studentTable').innerHTML = UI.emptyState('لا يوجد طلاب لعرض إحصائياتهم.');
      return;
    }
    $('studentTable').innerHTML = `
      <table class="table min">
        <thead><tr>
          <th>الطالب</th><th>الحضور</th><th>الغياب</th><th>نسبة الحضور</th><th>نسبة الغياب</th>
          <th>غياب متتالٍ</th><th>آخر حضور</th><th>آخر غياب</th>
        </tr></thead>
        <tbody>${rows.map(({ s, st }) => {
          const flag = DB.absenceCount(st) > th;
          return `
          <tr>
            <td>${flag ? '<span title="تجاوز حد الغياب">⚠</span> ' : ''}<a href="student.html?id=${encodeURIComponent(s.studentId)}"><strong>${Util.esc(s.name)}</strong></a></td>
            <td>${st.present}</td>
            <td>${flag ? `<span class="badge badge-warn">${st.absent}</span>` : st.absent}</td>
            <td>${Util.pct(st.presentPct)}</td>
            <td>${Util.pct(st.absentPct)}</td>
            <td>${st.streak}</td>
            <td class="nowrap">${Util.fmtDate(st.lastPresent)}</td>
            <td class="nowrap">${Util.fmtDate(st.lastAbsent)}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
  };

  /* ---------- الأحداث ---------- */
  const fillClass = () => UI.fillSelect($('fClass'), DB.getClasses(), {
    value: c => c.classId, label: c => c.name, placeholder: 'كل الصفوف', selected: f.classId
  });
  const fillGroup = () => UI.fillSelect($('fGroup'), DB.getGroups(f.classId), {
    value: g => g.groupId, label: g => (f.classId ? g.name : `${DB.className(g.classId)} — ${g.name}`),
    placeholder: 'كل المجموعات', selected: f.groupId
  });
  $('fClass').addEventListener('change', e => { f.classId = e.target.value; f.groupId = ''; fillGroup(); renderTable(); });
  $('fGroup').addEventListener('change', e => {
    f.groupId = e.target.value;
    const g = DB.getGroup(f.groupId);
    if (g && f.classId !== g.classId) { f.classId = g.classId; fillClass(); fillGroup(); }
    renderTable();
  });
  $('fSort').addEventListener('change', e => { f.sort = e.target.value; renderTable(); });

  fillClass();
  fillGroup();
  renderOverview();
  renderFlagged();
  renderGroups();
  renderTable();
})();
