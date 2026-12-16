'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const state = { q: '', classId: '', groupId: '' };

  const classOpts = (sel, selected, placeholder) =>
    UI.fillSelect(sel, DB.getClasses(), { value: c => c.classId, label: c => c.name, placeholder, selected });
  const groupOpts = (sel, classId, selected, placeholder) =>
    UI.fillSelect(sel, DB.getGroups(classId), {
      value: g => g.groupId,
      label: g => (classId ? g.name : `${DB.className(g.classId)} — ${g.name}`),
      placeholder, selected
    });

  /* ---------- القائمة ---------- */
  const filtered = () => {
    const t = DB.norm.text(state.q);
    const d = DB.norm.phone(state.q);
    return DB.getStudents({ classId: state.classId, groupId: state.groupId }).filter(s =>
      !t || DB.norm.text(s.name).includes(t) ||
      (d.length >= 2 && (DB.norm.phone(s.phone).includes(d) || DB.norm.phone(s.parentPhone).includes(d))));
  };

  const render = () => {
    const rows = filtered();
    $('countLine').textContent = `عدد الطلاب: ${rows.length}`;
    if (!DB.getClasses().length) {
      $('tableWrap').innerHTML = UI.emptyState('أضف صفًا ومجموعة أولًا قبل إضافة الطلاب.', '<a class="btn btn-primary" href="classes.html">الصفوف والمجموعات</a>');
      return;
    }
    if (!rows.length) {
      $('tableWrap').innerHTML = UI.emptyState(state.q || state.classId || state.groupId ? 'لا يوجد طلاب مطابقون للبحث.' : 'لا يوجد طلاب بعد. اضغط "إضافة طالب" للبدء.');
      return;
    }
    $('tableWrap').innerHTML = `
      <table class="table stack">
        <thead><tr>
          <th>الاسم</th><th>هاتف الطالب</th><th>هاتف ولي الأمر</th><th>الصف</th><th>المجموعة</th><th><span class="sr">إجراءات</span></th>
        </tr></thead>
        <tbody>${rows.map(s => `
          <tr data-id="${Util.esc(s.studentId)}">
            <td data-label="الاسم"><a href="student.html?id=${encodeURIComponent(s.studentId)}"><strong>${Util.esc(s.name)}</strong></a></td>
            <td data-label="هاتف الطالب">${Util.tel(s.phone)}</td>
            <td data-label="هاتف ولي الأمر">${Util.tel(s.parentPhone)}</td>
            <td data-label="الصف">${Util.esc(DB.className(s.classId))}</td>
            <td data-label="المجموعة">${Util.esc(DB.groupName(s.groupId))}</td>
            <td class="actions-cell"><div class="row-actions">
              <button type="button" class="btn btn-sm" data-act="edit">تعديل</button>
              <button type="button" class="btn btn-sm" data-act="move">نقل</button>
              <button type="button" class="btn btn-sm btn-danger" data-act="del">حذف</button>
            </div></td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  };

  /* ---------- نموذج الطالب ---------- */
  const studentForm = st => {
    const s = st || {};
    return `
      <label class="field"><span>اسم الطالب *</span>
        <input name="name" required maxlength="100" value="${Util.esc(s.name || '')}" autocomplete="off"></label>
      <div class="form-row">
        <label class="field"><span>هاتف الطالب</span>
          <input name="phone" type="tel" inputmode="tel" dir="ltr" value="${Util.esc(s.phone || '')}" autocomplete="off"></label>
        <label class="field"><span>هاتف ولي الأمر</span>
          <input name="parentPhone" type="tel" inputmode="tel" dir="ltr" value="${Util.esc(s.parentPhone || '')}" autocomplete="off"></label>
      </div>
      <div class="form-row">
        <label class="field"><span>الصف *</span><select name="classId" required></select></label>
        <label class="field"><span>المجموعة *</span><select name="groupId" required></select></label>
      </div>
      <label class="field"><span>ملاحظات (اختياري)</span>
        <textarea name="notes" maxlength="500">${Util.esc(s.notes || '')}</textarea></label>
      ${s.createdAt ? `<p class="muted small">تاريخ الإضافة: ${Util.fmtDate(s.createdAt)}</p>` : ''}`;
  };

  // يربط قائمتي الصف والمجموعة داخل النافذة
  const wireClassGroup = (form, classId, groupId) => {
    const cs = form.elements.classId, gs = form.elements.groupId;
    classOpts(cs, classId, 'اختر الصف');
    const fillGroups = sel => {
      if (!cs.value) { UI.fillSelect(gs, [], { value: () => '', label: () => '', placeholder: 'اختر الصف أولًا' }); return; }
      groupOpts(gs, cs.value, sel, 'اختر المجموعة');
    };
    fillGroups(groupId);
    cs.addEventListener('change', () => fillGroups(''));
  };

  const openStudentModal = st => {
    if (!DB.getGroups().length) {
      UI.toast('أضف صفًا ومجموعة أولًا من صفحة الصفوف والمجموعات', 'error');
      return;
    }
    UI.modal({
      title: st ? 'تعديل بيانات الطالب' : 'إضافة طالب',
      body: studentForm(st),
      onOpen: form => wireClassGroup(form, st ? st.classId : state.classId, st ? st.groupId : state.groupId),
      onSubmit: form => {
        const data = Util.formData(form);
        if (st) DB.updateStudent(st.studentId, data); else DB.addStudent(data);
        UI.toast(st ? 'تم حفظ التعديل' : 'تمت إضافة الطالب', 'success');
        render();
      }
    });
  };

  const openMoveModal = st => {
    UI.modal({
      title: `نقل ${st.name}`,
      body: `
        <p class="muted">المجموعة الحالية: ${Util.esc(DB.className(st.classId))} — ${Util.esc(DB.groupName(st.groupId))}</p>
        <div class="form-row">
          <label class="field"><span>الصف الجديد</span><select name="classId" required></select></label>
          <label class="field"><span>المجموعة الجديدة</span><select name="groupId" required></select></label>
        </div>`,
      submitText: 'نقل',
      onOpen: form => wireClassGroup(form, st.classId, st.groupId),
      onSubmit: form => {
        DB.moveStudent(st.studentId, form.elements.groupId.value);
        UI.toast('تم نقل الطالب', 'success');
        render();
      }
    });
  };

  /* ---------- الأحداث ---------- */
  $('addStudentBtn').addEventListener('click', () => openStudentModal(null));
  $('q').addEventListener('input', Util.debounce(e => { state.q = e.target.value; render(); }, 150));
  $('classFilter').addEventListener('change', e => {
    state.classId = e.target.value;
    state.groupId = '';
    groupOpts($('groupFilter'), state.classId, '', 'كل المجموعات');
    render();
  });
  $('groupFilter').addEventListener('change', e => { state.groupId = e.target.value; render(); });

  Util.on($('tableWrap'), 'click', '[data-act]', async (e, btn) => {
    const id = btn.closest('tr').dataset.id;
    const st = DB.getStudent(id);
    if (!st) return;
    if (btn.dataset.act === 'edit') openStudentModal(st);
    else if (btn.dataset.act === 'move') openMoveModal(st);
    else if (btn.dataset.act === 'del') {
      const i = DB.studentImpact(id);
      const ok = await UI.confirm({
        message: `هل أنت متأكد من حذف الطالب "${st.name}"؟`,
        detail: `سيتم حذف ${i.attendance} سجل حضور و${i.results} درجة امتحان مرتبطة به. لا يمكن التراجع.`
      });
      if (!ok) return;
      try { DB.deleteStudent(id); UI.toast('تم حذف الطالب', 'success'); render(); }
      catch (err) { UI.toast(err.message, 'error'); }
    }
  });

  /* ---------- البداية ---------- */
  const initGroup = params.get('group') ? DB.getGroup(params.get('group')) : null;
  if (initGroup) { state.classId = initGroup.classId; state.groupId = initGroup.groupId; }
  classOpts($('classFilter'), state.classId, 'كل الصفوف');
  groupOpts($('groupFilter'), state.classId, state.groupId, 'كل المجموعات');
  render();

  const editId = params.get('edit');
  if (editId && DB.getStudent(editId)) openStudentModal(DB.getStudent(editId));
})();
