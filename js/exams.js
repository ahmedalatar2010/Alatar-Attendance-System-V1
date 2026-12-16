'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let classFilter = '';

  const scopeLabel = e => (e.groupId ? DB.groupName(e.groupId) : 'جميع المجموعات');

  /* ====================== قائمة الامتحانات ====================== */
  const renderList = () => {
    const exams = DB.getExams(classFilter);
    if (!DB.getClasses().length) {
      $('examList').innerHTML = UI.emptyState('أضف صفًا أولًا لتتمكن من إنشاء امتحانات.', '<a class="btn btn-primary" href="classes.html">الصفوف والمجموعات</a>');
      return;
    }
    if (!exams.length) {
      $('examList').innerHTML = UI.emptyState('لا توجد امتحانات بعد. اضغط "إضافة امتحان".');
      return;
    }
    $('examList').innerHTML = exams.map(e => {
      const sum = DB.examSummary(e.examId);
      return `
      <article class="card exam-card" data-id="${Util.esc(e.examId)}">
        <div>
          <h2>${Util.esc(e.name)}</h2>
          <div class="exam-meta" style="margin-top:.4rem">
            <span class="badge badge-muted">${Util.esc(DB.className(e.classId))}</span>
            <span class="badge badge-muted">${Util.esc(scopeLabel(e))}</span>
            <span class="badge badge-muted">${Util.fmtDate(e.date)}</span>
            <span class="badge badge-muted">الدرجة النهائية ${e.maxScore}</span>
            <span class="badge ${sum.graded ? 'badge-ok' : 'badge-warn'}">تم تسجيل ${sum.graded} من ${sum.eligible}</span>
            ${sum.avgPct !== null ? `<span class="badge badge-ok">المتوسط ${Util.pct(sum.avgPct)}</span>` : ''}
          </div>
          ${e.description ? `<p class="muted small" style="margin-top:.4rem">${Util.esc(e.description)}</p>` : ''}
        </div>
        <div class="actions">
          <a class="btn btn-sm btn-primary" href="exams.html?exam=${encodeURIComponent(e.examId)}">الدرجات</a>
          <button type="button" class="btn btn-sm" data-act="edit">تعديل</button>
          <button type="button" class="btn btn-sm btn-danger" data-act="del">حذف</button>
        </div>
      </article>`;
    }).join('');
  };

  const examForm = e => {
    const x = e || {};
    return `
      <label class="field"><span>اسم الامتحان *</span>
        <input name="name" required maxlength="100" value="${Util.esc(x.name || '')}" autocomplete="off"></label>
      <div class="form-row">
        <label class="field"><span>الصف *</span><select name="classId" required></select></label>
        <label class="field"><span>المجموعة</span><select name="groupId"></select></label>
      </div>
      <div class="form-row">
        <label class="field"><span>التاريخ *</span><input type="date" name="date" required value="${Util.esc(x.date || Util.todayISO())}"></label>
        <label class="field"><span>الدرجة النهائية *</span>
          <input name="maxScore" required inputmode="decimal" dir="ltr" value="${x.maxScore ?? ''}" placeholder="20"></label>
      </div>
      <label class="field"><span>وصف (اختياري)</span><textarea name="description" maxlength="500">${Util.esc(x.description || '')}</textarea></label>`;
  };

  const openExamModal = exam => {
    if (!DB.getClasses().length) { UI.toast('أضف صفًا أولًا', 'error'); return; }
    UI.modal({
      title: exam ? 'تعديل الامتحان' : 'إضافة امتحان',
      body: examForm(exam),
      onOpen: form => {
        const cs = form.elements.classId, gs = form.elements.groupId;
        UI.fillSelect(cs, DB.getClasses(), {
          value: c => c.classId, label: c => c.name, placeholder: 'اختر الصف',
          selected: exam ? exam.classId : classFilter
        });
        const fillG = sel => UI.fillSelect(gs, cs.value ? DB.getGroups(cs.value) : [], {
          value: g => g.groupId, label: g => g.name, placeholder: 'جميع المجموعات', selected: sel
        });
        fillG(exam ? exam.groupId || '' : '');
        cs.addEventListener('change', () => fillG(''));
      },
      onSubmit: form => {
        const d = Util.formData(form);
        if (exam) DB.updateExam(exam.examId, d); else DB.addExam(d);
        UI.toast(exam ? 'تم حفظ التعديل' : 'تمت إضافة الامتحان', 'success');
        renderList();
      }
    });
  };

  /* ====================== تسجيل الدرجات ====================== */
  const renderGrades = exam => {
    $('gTitle').textContent = exam.name;
    $('gMeta').textContent = `${DB.className(exam.classId)} — ${scopeLabel(exam)} — ${Util.fmtDate(exam.date)} — الدرجة النهائية ${exam.maxScore}`;

    const students = DB.examStudents(exam);
    const res = new Map(DB.getResults(exam.examId).map(r => [r.studentId, r.score]));

    const renderSummary = () => {
      const s = DB.examSummary(exam.examId);
      $('gSummary').innerHTML = `
        <article class="stat"><div class="stat-value">${s.graded}/${s.eligible}</div><div class="stat-label">الدرجات المسجلة</div></article>
        <article class="stat stat-ok"><div class="stat-value">${Util.pct(s.avgPct)}</div><div class="stat-label">المتوسط</div></article>
        <article class="stat stat-ok"><div class="stat-value">${Util.pct(s.highPct)}</div><div class="stat-label">الأعلى</div></article>
        <article class="stat stat-bad"><div class="stat-value">${Util.pct(s.lowPct)}</div><div class="stat-label">الأدنى</div></article>`;
    };
    renderSummary();

    if (!students.length) {
      $('gRows').innerHTML = UI.emptyState('لا يوجد طلاب في نطاق هذا الامتحان.');
      return;
    }
    const showGroup = !exam.groupId;
    $('gRows').innerHTML = students.map(s => {
      const v = res.has(s.studentId) ? res.get(s.studentId) : '';
      return `
      <div class="score-row" data-id="${Util.esc(s.studentId)}">
        <div>
          <a href="student.html?id=${encodeURIComponent(s.studentId)}"><strong>${Util.esc(s.name)}</strong></a>
          ${showGroup ? `<div class="muted small">${Util.esc(DB.groupName(s.groupId))}</div>` : ''}
        </div>
        <input class="score-input" inputmode="decimal" autocomplete="off" aria-label="درجة ${Util.esc(s.name)}" value="${v}" placeholder="—">
        <span class="score-pct" data-pct>${v === '' ? '—' : Util.pct(DB.pctOf(v, exam.maxScore))}</span>
      </div>`;
    }).join('');

    const parse = raw => {
      if (String(raw).trim() === '') return null;
      return Number(DB.norm.digits(raw).replace('٫', '.').replace(',', '.'));
    };

    Util.on($('gRows'), 'input', '.score-input', (e, input) => {
      const n = parse(input.value);
      const pctEl = input.closest('.score-row').querySelector('[data-pct]');
      const bad = n !== null && (!Number.isFinite(n) || n < 0 || n > exam.maxScore);
      input.classList.toggle('invalid', bad);
      pctEl.textContent = n === null || bad ? '—' : Util.pct(DB.pctOf(n, exam.maxScore));
    });

    $('saveGrades').onclick = () => {
      const entries = [];
      let firstBad = null;
      $('gRows').querySelectorAll('.score-row').forEach(row => {
        const input = row.querySelector('.score-input');
        const n = parse(input.value);
        const bad = n !== null && (!Number.isFinite(n) || n < 0 || n > exam.maxScore);
        input.classList.toggle('invalid', bad);
        if (bad && !firstBad) firstBad = input;
        entries.push({ studentId: row.dataset.id, score: n });
      });
      if (firstBad) {
        UI.toast(`الدرجة يجب أن تكون رقمًا بين 0 و ${exam.maxScore}`, 'error');
        firstBad.focus();
        return;
      }
      try {
        DB.saveResults(exam.examId, entries);
        UI.toast('تم حفظ الدرجات', 'success');
        renderSummary();
      } catch (err) { UI.toast(err.message, 'error'); }
    };
  };

  /* ====================== الأحداث والبداية ====================== */
  const examId = params.get('exam');
  const exam = examId ? DB.getExam(examId) : null;

  if (examId && !exam) {
    UI.toast('الامتحان غير موجود', 'error');
  }

  if (exam) {
    $('listView').hidden = true;
    $('gradesView').hidden = false;
    renderGrades(exam);
  } else {
    UI.fillSelect($('classFilter'), DB.getClasses(), { value: c => c.classId, label: c => c.name, placeholder: 'كل الصفوف' });
    $('classFilter').addEventListener('change', e => { classFilter = e.target.value; renderList(); });
    $('addExamBtn').addEventListener('click', () => openExamModal(null));

    Util.on($('examList'), 'click', '[data-act]', async (e, btn) => {
      const id = btn.closest('[data-id]').dataset.id;
      const ex = DB.getExam(id);
      if (!ex) return;
      if (btn.dataset.act === 'edit') openExamModal(ex);
      else {
        const sum = DB.examSummary(id);
        const ok = await UI.confirm({
          message: `هل أنت متأكد من حذف "${ex.name}"؟`,
          detail: `سيتم حذف ${sum.graded} درجة مسجلة. لا يمكن التراجع.`
        });
        if (!ok) return;
        try { DB.deleteExam(id); UI.toast('تم حذف الامتحان', 'success'); renderList(); }
        catch (err) { UI.toast(err.message, 'error'); }
      }
    });
    renderList();
  }
})();
