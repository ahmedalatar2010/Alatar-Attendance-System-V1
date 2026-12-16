'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const form = $('settingsForm');

  const fill = () => {
    const s = DB.getSettings();
    form.elements.appName.value = s.appName;
    form.elements.teacherName.value = s.teacherName;
    form.elements.absenceThreshold.value = s.absenceThreshold;
    form.elements.absenceMode.value = s.absenceMode;
    $('darkSwitch').checked = Theme.current() === 'dark';
    const d = DB.getData();
    $('dataLine').textContent =
      `الحالي: ${d.classes.length} صف، ${d.groups.length} مجموعة، ${d.students.length} طالب، ${d.attendance.length} سجل حضور، ${d.exams.length} امتحان.`;
    $('seedBtn').disabled = DB.hasDemo();
    $('clearDemoBtn').disabled = !DB.hasDemo();
  };

  /* ---------- حفظ الإعدادات ---------- */
  form.addEventListener('submit', e => {
    e.preventDefault();
    try {
      DB.updateSettings({
        appName: form.elements.appName.value,
        teacherName: form.elements.teacherName.value,
        absenceThreshold: form.elements.absenceThreshold.value,
        absenceMode: form.elements.absenceMode.value
      });
      UI.refreshBrand();
      UI.toast('تم حفظ الإعدادات', 'success');
      fill();
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  $('darkSwitch').addEventListener('change', () => {
    if (($('darkSwitch').checked ? 'dark' : 'light') !== Theme.current()) Theme.toggle();
  });
  window.addEventListener('theme:change', () => { $('darkSwitch').checked = Theme.current() === 'dark'; });

  /* ---------- التصدير ---------- */
  $('exportBtn').addEventListener('click', () => {
    try {
      const blob = new Blob([DB.exportBackup()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-backup-${Util.todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      UI.toast('تم تنزيل النسخة الاحتياطية', 'success');
    } catch (err) { UI.toast('تعذر إنشاء النسخة الاحتياطية', 'error'); }
  });

  /* ---------- الاستيراد ---------- */
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    let parsed;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('size');
      parsed = JSON.parse(await file.text());
    } catch (err) {
      UI.toast('الملف غير صالح: يجب أن يكون ملف JSON سليمًا', 'error');
      return;
    }

    const res = DB.validateBackup(parsed);
    if (!res.ok) {
      const shown = res.errors.slice(0, 6);
      UI.modal({
        title: 'تعذر استيراد الملف',
        body: `<p>الملف يحتوي على أخطاء، ولم يتم تغيير أي بيانات:</p>
          <ul>${shown.map(x => `<li>${Util.esc(x)}</li>`).join('')}</ul>
          ${res.errors.length > shown.length ? `<p class="muted">و${res.errors.length - shown.length} أخطاء أخرى.</p>` : ''}`,
        hideSubmit: true, cancelText: 'إغلاق'
      });
      return;
    }
    const d = res.data;
    const ok = await UI.confirm({
      title: 'استيراد نسخة احتياطية',
      message: 'سيتم استبدال كل البيانات الحالية بمحتوى الملف.',
      detail: `الملف يحتوي على ${d.classes.length} صف، ${d.students.length} طالب، ${d.attendance.length} سجل حضور، ${d.exams.length} امتحان.`,
      confirmText: 'استبدال البيانات'
    });
    if (!ok) return;
    try {
      DB.importBackup(parsed);
      Theme.apply(DB.getSettings().theme);
      UI.refreshBrand();
      UI.toast('تم استيراد البيانات بنجاح', 'success');
      fill();
    } catch (err) { UI.toast(err.message, 'error'); }
  });

  /* ---------- البيانات التجريبية وإعادة الضبط ---------- */
  $('seedBtn').addEventListener('click', () => {
    try { DB.seedDemo(); UI.toast('تم تحميل البيانات التجريبية', 'success'); fill(); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  $('clearDemoBtn').addEventListener('click', async () => {
    const ok = await UI.confirm({
      message: 'هل أنت متأكد من حذف البيانات التجريبية؟',
      detail: 'لن تتأثر البيانات التي أضفتها بنفسك.'
    });
    if (!ok) return;
    try { DB.clearDemo(); UI.toast('تم حذف البيانات التجريبية', 'success'); fill(); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  $('resetBtn').addEventListener('click', async () => {
    const ok = await UI.confirm({
      title: 'حذف جميع البيانات',
      message: 'هل أنت متأكد من حذف جميع البيانات؟',
      detail: 'سيتم حذف الصفوف والمجموعات والطلاب والحضور والامتحانات والدرجات. تبقى الإعدادات. يُنصح بتصدير نسخة احتياطية أولًا.',
      confirmText: 'حذف الكل'
    });
    if (!ok) return;
    try { DB.resetAll(); UI.toast('تم حذف جميع البيانات', 'success'); fill(); }
    catch (err) { UI.toast(err.message, 'error'); }
  });

  fill();
})();
