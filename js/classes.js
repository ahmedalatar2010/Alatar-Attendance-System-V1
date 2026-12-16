'use strict';
(() => {
  const list = document.getElementById('classList');

  const nameForm = (label, value = '') => `
    <label class="field"><span>${label}</span>
      <input name="name" required maxlength="80" value="${Util.esc(value)}" autocomplete="off">
    </label>`;

  const render = () => {
    const classes = DB.getClasses();
    if (!classes.length) {
      list.innerHTML = UI.emptyState('لم تضف أي صف بعد. ابدأ بإضافة الصف الأول.');
      return;
    }
    list.innerHTML = classes.map(c => {
      const groups = DB.getGroups(c.classId);
      const total = DB.getStudents({ classId: c.classId }).length;
      return `
      <section class="card class-card" data-class="${Util.esc(c.classId)}">
        <div class="card-head">
          <div>
            <h2>${Util.esc(c.name)}</h2>
            <span class="muted small">${groups.length} مجموعة — ${total} طالب</span>
          </div>
          <div class="actions">
            <button type="button" class="btn btn-sm btn-primary" data-act="add-group">+ مجموعة</button>
            <button type="button" class="btn btn-sm" data-act="edit-class">تعديل</button>
            <button type="button" class="btn btn-sm btn-danger" data-act="del-class">حذف</button>
          </div>
        </div>
        <div class="groups">
          ${groups.length ? groups.map(g => {
            const n = DB.getStudents({ groupId: g.groupId }).length;
            return `
            <div class="group-row" data-group="${Util.esc(g.groupId)}">
              <div><strong>${Util.esc(g.name)}</strong> <span class="badge badge-muted">${n} طالب</span></div>
              <div class="actions">
                <a class="btn btn-sm btn-ok" href="attendance.html?group=${encodeURIComponent(g.groupId)}">الحضور</a>
                <a class="btn btn-sm" href="students.html?group=${encodeURIComponent(g.groupId)}">الطلاب</a>
                <button type="button" class="btn btn-sm" data-act="edit-group">تعديل</button>
                <button type="button" class="btn btn-sm btn-danger" data-act="del-group">حذف</button>
              </div>
            </div>`;
          }).join('') : '<p class="muted">لا توجد مجموعات في هذا الصف بعد.</p>'}
        </div>
      </section>`;
    }).join('');
  };

  const run = (fn, okMsg) => {
    try { fn(); if (okMsg) UI.toast(okMsg, 'success'); render(); }
    catch (e) { UI.toast(e.message, 'error'); }
  };

  const addClass = () => UI.modal({
    title: 'إضافة صف', body: nameForm('اسم الصف'),
    onSubmit: form => { DB.addClass(form.elements.name.value); UI.toast('تمت إضافة الصف', 'success'); render(); }
  });

  document.getElementById('addClassBtn').addEventListener('click', addClass);

  Util.on(list, 'click', '[data-act]', async (e, btn) => {
    const act = btn.dataset.act;
    const classId = btn.closest('[data-class]').dataset.class;
    const groupEl = btn.closest('[data-group]');
    const groupId = groupEl ? groupEl.dataset.group : null;

    if (act === 'add-group') {
      UI.modal({
        title: `إضافة مجموعة إلى ${DB.className(classId)}`, body: nameForm('اسم المجموعة'),
        onSubmit: form => { DB.addGroup(classId, form.elements.name.value); UI.toast('تمت إضافة المجموعة', 'success'); render(); }
      });
    } else if (act === 'edit-class') {
      UI.modal({
        title: 'تعديل الصف', body: nameForm('اسم الصف', DB.className(classId)),
        onSubmit: form => { DB.updateClass(classId, form.elements.name.value); UI.toast('تم حفظ التعديل', 'success'); render(); }
      });
    } else if (act === 'del-class') {
      const i = DB.classImpact(classId);
      const ok = await UI.confirm({
        message: `هل أنت متأكد من حذف "${DB.className(classId)}"؟`,
        detail: `سيتم حذف ${i.groups} مجموعة و${i.students} طالب وكل سجلات حضورهم و${i.exams} امتحان ودرجاتها. لا يمكن التراجع.`
      });
      if (ok) run(() => DB.deleteClass(classId), 'تم حذف الصف');
    } else if (act === 'edit-group') {
      UI.modal({
        title: 'تعديل المجموعة', body: nameForm('اسم المجموعة', DB.groupName(groupId)),
        onSubmit: form => { DB.updateGroup(groupId, form.elements.name.value); UI.toast('تم حفظ التعديل', 'success'); render(); }
      });
    } else if (act === 'del-group') {
      const i = DB.groupImpact(groupId);
      const ok = await UI.confirm({
        message: `هل أنت متأكد من حذف "${DB.groupName(groupId)}"؟`,
        detail: `سيتم حذف ${i.students} طالب وكل سجلات حضورهم ودرجاتهم${i.exams ? ` و${i.exams} امتحان خاص بالمجموعة` : ''}. لا يمكن التراجع.`
      });
      if (ok) run(() => DB.deleteGroup(groupId), 'تم حذف المجموعة');
    }
  });

  render();
})();
