'use strict';
/* ==========================================================================
   storage.js — الطبقة المركزية للبيانات (LocalStorage)
   كل قراءة/كتابة تمر من هنا فقط. لا تستخدم الصفحات localStorage مباشرة.
   مفتاح التخزين الوحيد: attendanceApp_v1
   ========================================================================== */
const DB = (() => {
  const KEY = 'attendanceApp_v1';
  const APP_ID = 'attendance-manager';
  const VERSION = 1;
  const COLLECTIONS = ['classes', 'groups', 'students', 'attendance', 'exams', 'results'];
  const DEFAULT_SETTINGS = {
    appName: 'متابعة الطلاب',
    teacherName: '',
    absenceThreshold: 3,
    absenceMode: 'total', // total = إجمالي أيام الغياب | consecutive = الغياب المتتالي
    theme: 'light'
  };
  const PHONE_RE = /^\+?\d{7,15}$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  let cache = null;
  let loadFailed = false;
  let counter = 0;

  /* ---------- أدوات النصوص والأرقام ---------- */
  const norm = {
    digits: s => String(s ?? '')
      .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x06F0)),
    text: s => norm.digits(s).toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim(),
    phone: s => norm.digits(s).replace(/[\s\-().]/g, '')
  };

  const req = (cond, msg) => { if (!cond) throw new Error(msg); };
  const uid = prefix => `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const round1 = n => Math.round(n * 10) / 10;
  const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const validDate = s => {
    if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };

  /* ---------- التحميل والحفظ ---------- */
  const emptyData = () => ({
    version: VERSION,
    settings: { ...DEFAULT_SETTINGS },
    classes: [], groups: [], students: [], attendance: [], exams: [], results: []
  });

  const normalize = raw => {
    const base = emptyData();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    COLLECTIONS.forEach(k => { base[k] = Array.isArray(raw[k]) ? raw[k] : []; });
    if (raw.settings && typeof raw.settings === 'object') {
      base.settings = { ...DEFAULT_SETTINGS, ...raw.settings };
    }
    return base;
  };

  const loadData = () => {
    try {
      const txt = localStorage.getItem(KEY);
      cache = txt ? normalize(JSON.parse(txt)) : emptyData();
    } catch (err) {
      console.error('Failed to load data', err);
      loadFailed = true;
      try { localStorage.setItem(KEY + '_corrupt', localStorage.getItem(KEY) || ''); } catch (e) { /* ignore */ }
      cache = emptyData();
    }
    return cache;
  };

  const getData = () => cache || loadData();

  const saveData = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(getData()));
      return true;
    } catch (err) {
      console.error('Failed to save data', err);
      window.dispatchEvent(new CustomEvent('db:error', { detail: err }));
      return false;
    }
  };

  const commit = () => {
    if (!saveData()) {
      cache = null; // تجاهل التغييرات غير المحفوظة
      throw new Error('تعذر حفظ البيانات في المتصفح (قد تكون المساحة ممتلئة أو التخزين معطّل).');
    }
  };

  /* ---------- قراءة عامة ---------- */
  const find = (arr, key, id) => arr.find(x => x[key] === id) || null;
  const byName = (a, b) => a.name.localeCompare(b.name, 'ar');

  const getClasses = () => getData().classes.slice();
  const getClass = id => find(getData().classes, 'classId', id);
  const getGroups = classId => getData().groups.filter(g => !classId || g.classId === classId);
  const getGroup = id => find(getData().groups, 'groupId', id);
  const getStudent = id => find(getData().students, 'studentId', id);
  const getStudents = (f = {}) => getData().students
    .filter(s => (!f.classId || s.classId === f.classId) && (!f.groupId || s.groupId === f.groupId))
    .sort(byName);
  const className = id => (getClass(id) || {}).name || '—';
  const groupName = id => (getGroup(id) || {}).name || '—';

  /* ---------- أدوات الحذف المتسلسل (بدون حفظ) ---------- */
  const purgeStudents = (data, ids) => {
    const s = new Set(ids);
    data.students = data.students.filter(x => !s.has(x.studentId));
    data.attendance = data.attendance.filter(x => !s.has(x.studentId));
    data.results = data.results.filter(x => !s.has(x.studentId));
  };
  const purgeExams = (data, pred) => {
    const gone = new Set(data.exams.filter(pred).map(e => e.examId));
    data.exams = data.exams.filter(e => !gone.has(e.examId));
    data.results = data.results.filter(r => !gone.has(r.examId));
  };
  const purgeGroup = (data, groupId) => {
    purgeStudents(data, data.students.filter(s => s.groupId === groupId).map(s => s.studentId));
    data.attendance = data.attendance.filter(a => a.groupId !== groupId);
    purgeExams(data, e => e.groupId === groupId);
    data.groups = data.groups.filter(g => g.groupId !== groupId);
  };

  /* ---------- الصفوف ---------- */
  const addClass = name => {
    name = String(name || '').trim();
    req(name, 'اكتب اسم الصف');
    const data = getData();
    req(!data.classes.some(c => norm.text(c.name) === norm.text(name)), 'يوجد صف بهذا الاسم بالفعل');
    const item = { classId: uid('class'), name, createdAt: new Date().toISOString() };
    data.classes.push(item);
    commit();
    return item;
  };
  const updateClass = (id, name) => {
    name = String(name || '').trim();
    req(name, 'اكتب اسم الصف');
    const data = getData();
    const item = find(data.classes, 'classId', id);
    req(item, 'الصف غير موجود');
    req(!data.classes.some(c => c.classId !== id && norm.text(c.name) === norm.text(name)), 'يوجد صف بهذا الاسم بالفعل');
    item.name = name;
    commit();
    return item;
  };
  const classImpact = id => {
    const data = getData();
    const gids = data.groups.filter(g => g.classId === id).map(g => g.groupId);
    return {
      groups: gids.length,
      students: data.students.filter(s => s.classId === id || gids.includes(s.groupId)).length,
      exams: data.exams.filter(e => e.classId === id).length
    };
  };
  const deleteClass = id => {
    const data = getData();
    req(find(data.classes, 'classId', id), 'الصف غير موجود');
    data.groups.filter(g => g.classId === id).forEach(g => purgeGroup(data, g.groupId));
    purgeStudents(data, data.students.filter(s => s.classId === id).map(s => s.studentId));
    purgeExams(data, e => e.classId === id);
    data.attendance = data.attendance.filter(a => a.classId !== id);
    data.classes = data.classes.filter(c => c.classId !== id);
    commit();
  };

  /* ---------- المجموعات ---------- */
  const addGroup = (classId, name) => {
    name = String(name || '').trim();
    req(name, 'اكتب اسم المجموعة');
    const data = getData();
    req(find(data.classes, 'classId', classId), 'الصف غير موجود');
    req(!data.groups.some(g => g.classId === classId && norm.text(g.name) === norm.text(name)), 'توجد مجموعة بهذا الاسم في نفس الصف');
    const item = { groupId: uid('group'), classId, name, createdAt: new Date().toISOString() };
    data.groups.push(item);
    commit();
    return item;
  };
  const updateGroup = (id, name) => {
    name = String(name || '').trim();
    req(name, 'اكتب اسم المجموعة');
    const data = getData();
    const item = find(data.groups, 'groupId', id);
    req(item, 'المجموعة غير موجودة');
    req(!data.groups.some(g => g.groupId !== id && g.classId === item.classId && norm.text(g.name) === norm.text(name)), 'توجد مجموعة بهذا الاسم في نفس الصف');
    item.name = name;
    commit();
    return item;
  };
  const groupImpact = id => {
    const data = getData();
    return {
      students: data.students.filter(s => s.groupId === id).length,
      exams: data.exams.filter(e => e.groupId === id).length
    };
  };
  const deleteGroup = id => {
    const data = getData();
    req(find(data.groups, 'groupId', id), 'المجموعة غير موجودة');
    purgeGroup(data, id);
    commit();
  };

  /* ---------- الطلاب ---------- */
  const cleanStudent = inp => {
    const name = String(inp.name || '').trim();
    req(name, 'اكتب اسم الطالب');
    const phone = norm.phone(inp.phone);
    const parentPhone = norm.phone(inp.parentPhone);
    req(!phone || PHONE_RE.test(phone), 'رقم هاتف الطالب غير صحيح (أرقام فقط، من 7 إلى 15 رقمًا)');
    req(!parentPhone || PHONE_RE.test(parentPhone), 'رقم هاتف ولي الأمر غير صحيح (أرقام فقط، من 7 إلى 15 رقمًا)');
    const group = getGroup(inp.groupId);
    req(group, 'اختر الصف والمجموعة');
    return { name, phone, parentPhone, classId: group.classId, groupId: group.groupId, notes: String(inp.notes || '').trim() };
  };
  const addStudent = inp => {
    const item = { studentId: uid('student'), ...cleanStudent(inp), createdAt: new Date().toISOString() };
    getData().students.push(item);
    commit();
    return item;
  };
  const updateStudent = (id, inp) => {
    const item = getStudent(id);
    req(item, 'الطالب غير موجود');
    Object.assign(item, cleanStudent(inp));
    commit();
    return item;
  };
  const moveStudent = (id, groupId) => {
    const item = getStudent(id);
    req(item, 'الطالب غير موجود');
    const group = getGroup(groupId);
    req(group, 'اختر المجموعة');
    item.groupId = group.groupId;
    item.classId = group.classId;
    commit();
    return item;
  };
  const studentImpact = id => {
    const data = getData();
    return {
      attendance: data.attendance.filter(a => a.studentId === id).length,
      results: data.results.filter(r => r.studentId === id).length
    };
  };
  const deleteStudent = id => {
    const data = getData();
    req(find(data.students, 'studentId', id), 'الطالب غير موجود');
    purgeStudents(data, [id]);
    commit();
  };
  const searchStudents = (q, limit = 8) => {
    const t = norm.text(q);
    const d = norm.phone(q);
    if (!t) return [];
    return getData().students.filter(s =>
      norm.text(s.name).includes(t) ||
      (d.length >= 2 && (norm.phone(s.phone).includes(d) || norm.phone(s.parentPhone).includes(d)))
    ).sort(byName).slice(0, limit);
  };

  /* ---------- الحضور ---------- */
  const getAttendance = (date, groupId) =>
    getData().attendance.filter(a => a.date === date && a.groupId === groupId);

  // يمنع التكرار: المفتاح الفريد = التاريخ + المجموعة + الطالب
  const saveAttendance = ({ date, groupId, entries }) => {
    req(validDate(date), 'التاريخ غير صحيح');
    const data = getData();
    const group = find(data.groups, 'groupId', groupId);
    req(group, 'اختر المجموعة');
    req(Array.isArray(entries) && entries.length, 'لا يوجد طلاب لحفظ حضورهم');
    let created = 0, updated = 0;
    const now = new Date().toISOString();
    entries.forEach(({ studentId, status }) => {
      req(status === 'present' || status === 'absent', 'حالة الحضور غير صحيحة');
      const st = find(data.students, 'studentId', studentId);
      req(st && st.groupId === groupId, 'طالب غير موجود في هذه المجموعة');
      const rec = data.attendance.find(a => a.date === date && a.groupId === groupId && a.studentId === studentId);
      if (rec) { rec.status = status; rec.updatedAt = now; updated++; }
      else {
        data.attendance.push({ attendanceId: uid('att'), date, classId: group.classId, groupId, studentId, status, createdAt: now });
        created++;
      }
    });
    commit();
    return { created, updated };
  };
  const updateAttendanceStatus = (id, status) => {
    req(status === 'present' || status === 'absent', 'حالة الحضور غير صحيحة');
    const rec = find(getData().attendance, 'attendanceId', id);
    req(rec, 'السجل غير موجود');
    rec.status = status;
    rec.updatedAt = new Date().toISOString();
    commit();
    return rec;
  };
  const deleteAttendance = id => {
    const data = getData();
    req(find(data.attendance, 'attendanceId', id), 'السجل غير موجود');
    data.attendance = data.attendance.filter(a => a.attendanceId !== id);
    commit();
  };

  /* ---------- الامتحانات والدرجات ---------- */
  const getExams = (classId) => getData().exams
    .filter(e => !classId || e.classId === classId)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const getExam = id => find(getData().exams, 'examId', id);
  const examStudents = exam => getData().students
    .filter(s => s.classId === exam.classId && (!exam.groupId || s.groupId === exam.groupId))
    .sort(byName);
  const getResults = examId => getData().results.filter(r => r.examId === examId);

  const cleanExam = inp => {
    const name = String(inp.name || '').trim();
    req(name, 'اكتب اسم الامتحان');
    req(getClass(inp.classId), 'اختر الصف');
    const groupId = inp.groupId || null;
    if (groupId) {
      const g = getGroup(groupId);
      req(g && g.classId === inp.classId, 'المجموعة لا تنتمي إلى هذا الصف');
    }
    req(validDate(inp.date), 'اختر تاريخ الامتحان');
    const maxScore = Number(norm.digits(inp.maxScore).replace('٫', '.').replace(',', '.'));
    req(Number.isFinite(maxScore) && maxScore > 0, 'الدرجة النهائية يجب أن تكون رقمًا أكبر من صفر');
    return { name, classId: inp.classId, groupId, date: inp.date, maxScore, description: String(inp.description || '').trim() };
  };
  const addExam = inp => {
    const item = { examId: uid('exam'), ...cleanExam(inp), createdAt: new Date().toISOString() };
    getData().exams.push(item);
    commit();
    return item;
  };
  const updateExam = (id, inp) => {
    const data = getData();
    const item = find(data.exams, 'examId', id);
    req(item, 'الامتحان غير موجود');
    const clean = cleanExam(inp);
    const scopeChanged = clean.classId !== item.classId || clean.groupId !== item.groupId;
    req(!data.results.some(r => r.examId === id && r.score > clean.maxScore), 'توجد درجات مسجلة أكبر من الدرجة النهائية الجديدة');
    Object.assign(item, clean);
    if (scopeChanged) {
      const allowed = new Set(examStudents(item).map(s => s.studentId));
      data.results = data.results.filter(r => r.examId !== id || allowed.has(r.studentId));
    }
    commit();
    return item;
  };
  const deleteExam = id => {
    const data = getData();
    req(find(data.exams, 'examId', id), 'الامتحان غير موجود');
    purgeExams(data, e => e.examId === id);
    commit();
  };
  const parseScore = v => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(norm.digits(v).replace('٫', '.').replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  };
  // score فارغ = حذف الدرجة
  const saveResults = (examId, entries) => {
    const data = getData();
    const exam = find(data.exams, 'examId', examId);
    req(exam, 'الامتحان غير موجود');
    const allowed = new Set(examStudents(exam).map(s => s.studentId));
    const now = new Date().toISOString();
    entries.forEach(({ studentId, score }) => {
      req(allowed.has(studentId), 'طالب لا ينتمي لهذا الامتحان');
      const n = parseScore(score);
      const idx = data.results.findIndex(r => r.examId === examId && r.studentId === studentId);
      if (n === null) { if (idx >= 0) data.results.splice(idx, 1); return; }
      req(!Number.isNaN(n) && n >= 0 && n <= exam.maxScore, `الدرجة يجب أن تكون بين 0 و ${exam.maxScore}`);
      if (idx >= 0) { data.results[idx].score = n; data.results[idx].updatedAt = now; }
      else data.results.push({ resultId: uid('result'), examId, studentId, score: n, createdAt: now });
    });
    commit();
  };
  const pctOf = (score, max) => (max > 0 ? round1(score / max * 100) : null);
  const examSummary = examId => {
    const exam = getExam(examId);
    const res = getResults(examId);
    const eligible = exam ? examStudents(exam).length : 0;
    if (!exam || !res.length) return { eligible, graded: 0, avgPct: null, highPct: null, lowPct: null };
    const pcts = res.map(r => pctOf(r.score, exam.maxScore));
    return {
      eligible, graded: res.length,
      avgPct: round1(pcts.reduce((a, b) => a + b, 0) / pcts.length),
      highPct: Math.max(...pcts), lowPct: Math.min(...pcts)
    };
  };
  const studentExams = studentId => {
    const st = getStudent(studentId);
    if (!st) return [];
    const data = getData();
    return data.exams
      .map(e => ({ exam: e, result: data.results.find(r => r.examId === e.examId && r.studentId === studentId) || null }))
      .filter(x => x.result || (x.exam.classId === st.classId && (!x.exam.groupId || x.exam.groupId === st.groupId)))
      .map(x => ({ ...x, pct: x.result ? pctOf(x.result.score, x.exam.maxScore) : null }))
      .sort((a, b) => (b.exam.date || '').localeCompare(a.exam.date || ''));
  };

  /* ---------- الإعدادات ---------- */
  const getSettings = () => ({ ...getData().settings });
  const updateSettings = patch => {
    const data = getData();
    const next = { ...data.settings, ...patch };
    next.appName = String(next.appName || '').trim();
    req(next.appName, 'اكتب اسم البرنامج');
    next.teacherName = String(next.teacherName || '').trim();
    const th = Number(norm.digits(next.absenceThreshold));
    req(Number.isInteger(th) && th >= 1 && th <= 365, 'حد الغياب يجب أن يكون عددًا صحيحًا بين 1 و 365');
    next.absenceThreshold = th;
    req(['total', 'consecutive'].includes(next.absenceMode), 'طريقة احتساب الغياب غير صحيحة');
    req(['light', 'dark'].includes(next.theme), 'الوضع غير صحيح');
    data.settings = next;
    commit();
    return { ...next };
  };

  /* ---------- الإحصائيات ---------- */
  const pct = (a, b) => (b > 0 ? round1(a / b * 100) : null);

  const computeStats = records => {
    const byDate = new Map();
    records.forEach(r => byDate.set(r.date, r.status)); // آخر سجل لنفس اليوم يغلب
    const dates = [...byDate.keys()].sort();
    let present = 0, absent = 0, lastPresent = null, lastAbsent = null;
    dates.forEach(d => {
      if (byDate.get(d) === 'present') { present++; lastPresent = d; }
      else { absent++; lastAbsent = d; }
    });
    let streak = 0;
    for (let i = dates.length - 1; i >= 0 && byDate.get(dates[i]) === 'absent'; i--) streak++;
    const total = present + absent;
    return {
      present, absent, total, streak, lastPresent, lastAbsent,
      presentPct: pct(present, total), absentPct: pct(absent, total),
      history: dates.map(d => ({ date: d, status: byDate.get(d) }))
    };
  };

  const allStats = () => {
    const data = getData();
    const map = new Map();
    data.attendance.forEach(a => {
      if (!map.has(a.studentId)) map.set(a.studentId, []);
      map.get(a.studentId).push(a);
    });
    const out = new Map();
    data.students.forEach(s => out.set(s.studentId, computeStats(map.get(s.studentId) || [])));
    return out;
  };
  const studentStats = id => computeStats(getData().attendance.filter(a => a.studentId === id));
  const absenceCount = st => (getData().settings.absenceMode === 'consecutive' ? st.streak : st.absent);
  const flaggedStudents = (stats = allStats()) => {
    const th = getData().settings.absenceThreshold;
    return getData().students
      .map(s => ({ student: s, stats: stats.get(s.studentId), count: absenceCount(stats.get(s.studentId)) }))
      .filter(x => x.count > th)
      .sort((a, b) => b.count - a.count);
  };
  const overview = date => {
    const data = getData();
    const stats = allStats();
    const ids = new Set(data.students.map(s => s.studentId));
    const today = new Map();
    data.attendance.forEach(a => { if (a.date === date && ids.has(a.studentId)) today.set(a.studentId, a.status); });
    let pt = 0, at = 0, op = 0, oa = 0;
    today.forEach(v => (v === 'present' ? pt++ : at++));
    stats.forEach(s => { op += s.present; oa += s.absent; });
    return {
      students: data.students.length, classes: data.classes.length, groups: data.groups.length,
      presentToday: pt, absentToday: at, notRecordedToday: data.students.length - pt - at,
      todayRate: pct(pt, pt + at), todayAbsentRate: pct(at, pt + at),
      overallRate: pct(op, op + oa), overallAbsentRate: pct(oa, op + oa),
      flaggedCount: flaggedStudents(stats).length
    };
  };
  const groupRates = () => {
    const stats = allStats();
    return getData().groups.map(g => {
      let p = 0, a = 0;
      getData().students.filter(s => s.groupId === g.groupId).forEach(s => {
        const st = stats.get(s.studentId); p += st.present; a += st.absent;
      });
      return { group: g, className: className(g.classId), present: p, absent: a, rate: pct(p, p + a) };
    });
  };

  /* ---------- النسخ الاحتياطي ---------- */
  const exportBackup = () => JSON.stringify({
    app: APP_ID, version: VERSION, exportedAt: new Date().toISOString(), data: getData()
  }, null, 2);

  const validateBackup = obj => {
    const errors = [];
    const raw = obj && typeof obj === 'object' && obj.app === APP_ID && obj.data ? obj.data : obj;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, errors: ['الملف ليس نسخة احتياطية صالحة'] };
    }
    COLLECTIONS.forEach(k => { if (!Array.isArray(raw[k])) errors.push(`القسم "${k}" مفقود أو غير صحيح`); });
    if (errors.length) return { ok: false, errors };

    const check = (arr, label, idKey, fn) => {
      const seen = new Set();
      arr.forEach((it, i) => {
        const where = `${label} رقم ${i + 1}`;
        if (!it || typeof it !== 'object' || Array.isArray(it)) { errors.push(`${where}: عنصر غير صالح`); return; }
        if (typeof it[idKey] !== 'string' || !it[idKey]) { errors.push(`${where}: المعرّف مفقود`); return; }
        if (seen.has(it[idKey])) errors.push(`${where}: معرّف مكرر`);
        seen.add(it[idKey]);
        fn(it, where);
      });
      return seen;
    };
    const str = v => typeof v === 'string' && v.trim() !== '';

    const classIds = check(raw.classes, 'صف', 'classId', (c, w) => { if (!str(c.name)) errors.push(`${w}: الاسم مفقود`); });
    const groupIds = check(raw.groups, 'مجموعة', 'groupId', (g, w) => {
      if (!str(g.name)) errors.push(`${w}: الاسم مفقود`);
      if (!classIds.has(g.classId)) errors.push(`${w}: مرتبطة بصف غير موجود`);
    });
    const studentIds = check(raw.students, 'طالب', 'studentId', (s, w) => {
      if (!str(s.name)) errors.push(`${w}: الاسم مفقود`);
      if (!groupIds.has(s.groupId)) errors.push(`${w}: مرتبط بمجموعة غير موجودة`);
      if (!classIds.has(s.classId)) errors.push(`${w}: مرتبط بصف غير موجود`);
    });
    check(raw.attendance, 'سجل حضور', 'attendanceId', (a, w) => {
      if (!validDate(a.date)) errors.push(`${w}: التاريخ غير صحيح`);
      if (a.status !== 'present' && a.status !== 'absent') errors.push(`${w}: الحالة غير صحيحة`);
      if (!studentIds.has(a.studentId)) errors.push(`${w}: مرتبط بطالب غير موجود`);
      if (!groupIds.has(a.groupId)) errors.push(`${w}: مرتبط بمجموعة غير موجودة`);
    });
    const examMax = new Map();
    const examIds = check(raw.exams, 'امتحان', 'examId', (e, w) => {
      if (!str(e.name)) errors.push(`${w}: الاسم مفقود`);
      if (!classIds.has(e.classId)) errors.push(`${w}: مرتبط بصف غير موجود`);
      if (e.groupId && !groupIds.has(e.groupId)) errors.push(`${w}: مرتبط بمجموعة غير موجودة`);
      if (!validDate(e.date)) errors.push(`${w}: التاريخ غير صحيح`);
      if (typeof e.maxScore !== 'number' || !(e.maxScore > 0)) errors.push(`${w}: الدرجة النهائية غير صحيحة`);
      else examMax.set(e.examId, e.maxScore);
    });
    check(raw.results, 'درجة', 'resultId', (r, w) => {
      if (!examIds.has(r.examId)) errors.push(`${w}: مرتبطة بامتحان غير موجود`);
      if (!studentIds.has(r.studentId)) errors.push(`${w}: مرتبطة بطالب غير موجود`);
      if (typeof r.score !== 'number' || r.score < 0 || (examMax.has(r.examId) && r.score > examMax.get(r.examId))) {
        errors.push(`${w}: الدرجة غير صحيحة`);
      }
    });
    if (raw.settings !== undefined && (typeof raw.settings !== 'object' || raw.settings === null || Array.isArray(raw.settings))) {
      errors.push('قسم الإعدادات غير صحيح');
    }
    if (errors.length) return { ok: false, errors };
    const data = normalize(raw);
    const th = Number(data.settings.absenceThreshold);
    if (!Number.isInteger(th) || th < 1 || th > 365) data.settings.absenceThreshold = DEFAULT_SETTINGS.absenceThreshold;
    if (!['total', 'consecutive'].includes(data.settings.absenceMode)) data.settings.absenceMode = DEFAULT_SETTINGS.absenceMode;
    if (!['light', 'dark'].includes(data.settings.theme)) data.settings.theme = DEFAULT_SETTINGS.theme;
    if (!str(data.settings.appName)) data.settings.appName = DEFAULT_SETTINGS.appName;
    return { ok: true, errors: [], data };
  };

  const importBackup = obj => {
    const res = validateBackup(obj);
    req(res.ok, 'ملف النسخة الاحتياطية غير صالح');
    cache = res.data;
    commit();
    return {
      students: cache.students.length, classes: cache.classes.length,
      attendance: cache.attendance.length, exams: cache.exams.length
    };
  };

  /* ---------- البيانات التجريبية وإعادة الضبط ---------- */
  const hasDemo = () => COLLECTIONS.some(k => getData()[k].some(x => x.demo));

  const seedDemo = () => {
    req(!hasDemo(), 'البيانات التجريبية محمّلة بالفعل');
    const data = getData();
    const now = new Date().toISOString();
    const first = ['أحمد', 'محمد', 'محمود', 'علي', 'يوسف', 'عمر', 'خالد', 'حسن', 'إبراهيم', 'مصطفى', 'كريم', 'ياسين',
      'طارق', 'سعيد', 'هيثم', 'مازن', 'زياد', 'بلال', 'أنس', 'رامي', 'سامح', 'وليد', 'فادي', 'عادل'];
    const last = ['محمد', 'علي', 'حسن', 'أحمد', 'خالد', 'محمود', 'إبراهيم', 'سعيد', 'عمر', 'يوسف'];
    const phone = () => '01' + ['0', '1', '2', '5'][Math.floor(Math.random() * 4)] + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const days = [];
    for (let i = 1; days.length < 12; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      if (d.getDay() !== 5) days.push(isoDate(d));
    }
    days.reverse();
    let n = 0;
    ['الصف الأول الثانوي', 'الصف الثاني الثانوي'].forEach(cname => {
      const cls = { classId: uid('class'), name: cname, createdAt: now, demo: true };
      data.classes.push(cls);
      ['المجموعة الأولى', 'المجموعة الثانية'].forEach(gname => {
        const grp = { groupId: uid('group'), classId: cls.classId, name: gname, createdAt: now, demo: true };
        data.groups.push(grp);
        for (let i = 0; i < 6; i++, n++) {
          const st = {
            studentId: uid('student'), name: `${first[n % first.length]} ${last[(n * 3 + 1) % last.length]}`,
            phone: phone(), parentPhone: phone(), classId: cls.classId, groupId: grp.groupId,
            notes: '', createdAt: now, demo: true
          };
          data.students.push(st);
          days.forEach((d, di) => {
            let absent = Math.random() < 0.1;
            if (i === 0 && di >= days.length - 4) absent = true; // غياب متتالي لتجربة التنبيه
            if (i === 1) absent = Math.random() < 0.4;
            data.attendance.push({
              attendanceId: uid('att'), date: d, classId: cls.classId, groupId: grp.groupId,
              studentId: st.studentId, status: absent ? 'absent' : 'present', createdAt: now, demo: true
            });
          });
        }
      });
      const exam = {
        examId: uid('exam'), name: 'امتحان الشهر الأول', classId: cls.classId, groupId: null,
        date: days[3], maxScore: 20, description: 'بيانات تجريبية', createdAt: now, demo: true
      };
      data.exams.push(exam);
      data.students.filter(s => s.classId === cls.classId).forEach(s => {
        data.results.push({
          resultId: uid('result'), examId: exam.examId, studentId: s.studentId,
          score: 8 + Math.floor(Math.random() * 13), createdAt: now, demo: true
        });
      });
    });
    commit();
  };

  const clearDemo = () => {
    const data = getData();
    data.results = data.results.filter(x => !x.demo);
    data.attendance = data.attendance.filter(x => !x.demo);
    const examGone = new Set(data.exams.filter(x => x.demo).map(x => x.examId));
    data.exams = data.exams.filter(x => !x.demo);
    data.results = data.results.filter(r => !examGone.has(r.examId));
    purgeStudents(data, data.students.filter(x => x.demo).map(x => x.studentId));
    data.groups = data.groups.filter(g => !g.demo || data.students.some(s => s.groupId === g.groupId));
    data.classes = data.classes.filter(c => !c.demo || data.groups.some(g => g.classId === c.classId));
    commit();
  };

  const resetAll = () => {
    const settings = getData().settings; // تبقى الإعدادات
    cache = emptyData();
    cache.settings = settings;
    commit();
  };

  return {
    norm, uid, validDate, loadFailed: () => loadFailed,
    getData, saveData, loadData,
    getClasses, getClass, addClass, updateClass, deleteClass, classImpact, className,
    getGroups, getGroup, addGroup, updateGroup, deleteGroup, groupImpact, groupName,
    getStudents, getStudent, addStudent, updateStudent, moveStudent, deleteStudent, studentImpact, searchStudents,
    getAttendance, saveAttendance, updateAttendanceStatus, deleteAttendance,
    getExams, getExam, addExam, updateExam, deleteExam, examStudents, getResults, saveResults, examSummary, studentExams, pctOf,
    getSettings, updateSettings,
    studentStats, allStats, absenceCount, flaggedStudents, overview, groupRates,
    exportBackup, validateBackup, importBackup,
    hasDemo, seedDemo, clearDemo, resetAll
  };
})();
