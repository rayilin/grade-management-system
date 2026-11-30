const dbStatusBadge = document.getElementById('dbStatusBadge');
const setupBanner = document.getElementById('setupBanner');
const kpiTotal = document.getElementById('kpiTotal');
const kpiStudents = document.getElementById('kpiStudents');
const kpiAverage = document.getElementById('kpiAverage');
const kpiPassRate = document.getElementById('kpiPassRate');
const distributionChart = document.getElementById('distributionChart');
const subjectChart = document.getElementById('subjectChart');
const subjectRows = document.getElementById('subjectRows');
const addRowBtn = document.getElementById('addRowBtn');
const gradeForm = document.getElementById('gradeForm');
const formFeedback = document.getElementById('formFeedback');
const searchInput = document.getElementById('searchInput');
const subjectFilter = document.getElementById('subjectFilter');
const semesterFilter = document.getElementById('semesterFilter');
const statusFilter = document.getElementById('statusFilter');
const sortSelect = document.getElementById('sortSelect');
const gradesTableBody = document.getElementById('gradesTableBody');
const resultCount = document.getElementById('resultCount');
const exportCsvBtn = document.getElementById('exportCsvBtn');

const editModal = document.getElementById('editModal');
const editForm = document.getElementById('editForm');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const editFeedback = document.getElementById('editFeedback');

let currentGrades = [];
let searchTimer = null;

function createSubjectRow(subject = '', score = '', note = '') {
  const row = document.createElement('div');
  row.className = 'subject-row';

  const subjectField = document.createElement('label');
  subjectField.className = 'field';
  subjectField.innerHTML = '<span>科目 *</span>';
  const subjectInput = document.createElement('input');
  subjectInput.type = 'text';
  subjectInput.required = true;
  subjectInput.maxLength = 100;
  subjectInput.setAttribute('list', 'subjectSuggestions');
  subjectInput.placeholder = '例如：數學';
  subjectInput.value = subject;
  subjectInput.className = 'row-subject';
  subjectField.appendChild(subjectInput);

  const scoreField = document.createElement('label');
  scoreField.className = 'field';
  scoreField.innerHTML = '<span>分數 (0–100) *</span>';
  const scoreInput = document.createElement('input');
  scoreInput.type = 'number';
  scoreInput.min = '0';
  scoreInput.max = '100';
  scoreInput.step = '0.01';
  scoreInput.required = true;
  scoreInput.placeholder = '例如：88';
  scoreInput.value = score;
  scoreInput.className = 'row-score';
  scoreField.appendChild(scoreInput);

  const noteField = document.createElement('label');
  noteField.className = 'field';
  noteField.innerHTML = '<span>備註</span>';
  const noteInput = document.createElement('input');
  noteInput.type = 'text';
  noteInput.maxLength = 200;
  noteInput.placeholder = '例如：期中考';
  noteInput.value = note;
  noteInput.className = 'row-note';
  noteField.appendChild(noteInput);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-danger-ghost';
  removeBtn.textContent = '移除';
  removeBtn.addEventListener('click', () => {
    if (subjectRows.children.length > 1) {
      row.remove();
    }
  });

  row.append(subjectField, scoreField, noteField, removeBtn);
  return row;
}

function resetSubjectRows() {
  subjectRows.innerHTML = '';
  subjectRows.appendChild(createSubjectRow());
}

function setFeedback(el, text, isError = false) {
  el.textContent = text;
  el.className = `feedback-text ${isError ? 'feedback-err' : 'feedback-ok'}`;
}

function getFilterParams() {
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set('q', searchInput.value.trim());
  if (subjectFilter.value) params.set('subject', subjectFilter.value);
  if (semesterFilter.value) params.set('semester', semesterFilter.value);
  if (statusFilter.value) params.set('status', statusFilter.value);
  if (sortSelect.value) params.set('sort', sortSelect.value);
  return params;
}

function updateFilterOptions(selectEl, items, defaultLabel) {
  const prev = selectEl.value;
  selectEl.innerHTML = '';
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = defaultLabel;
  selectEl.appendChild(defaultOpt);

  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item;
    opt.textContent = item;
    selectEl.appendChild(opt);
  }
  if (items.includes(prev)) {
    selectEl.value = prev;
  }
}

function renderBarChart(container, rows, emptyText) {
  container.innerHTML = '';
  if (!rows || rows.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }

  for (const item of rows) {
    const row = document.createElement('div');
    row.className = 'bar-row';

    const label = document.createElement('span');
    label.className = 'bar-label';
    label.title = item.label;
    label.textContent = item.label;

    const track = document.createElement('div');
    track.className = 'bar-track';

    const fill = document.createElement('div');
    fill.className = `bar-fill ${item.isFail ? 'fail-bar' : ''}`;
    fill.style.width = `${Math.max(0, Math.min(100, item.percent))}%`;
    track.appendChild(fill);

    const val = document.createElement('span');
    val.className = 'bar-value';
    val.textContent = item.display;

    row.append(label, track, val);
    container.appendChild(row);
  }
}

function renderStats(stats) {
  kpiTotal.textContent = String(stats.totalCount ?? 0);
  kpiStudents.textContent = String(stats.studentCount ?? 0);
  kpiAverage.textContent = stats.totalCount > 0 ? `${stats.averageScore}` : '-';
  kpiPassRate.textContent = stats.totalCount > 0 ? `${stats.passRate}%` : '-';

  const total = stats.totalCount || 0;
  const distOrder = ['90-100', '80-89', '70-79', '60-69', '0-59'];
  const distRows = distOrder.map((bucket) => {
    const count = (stats.distribution && stats.distribution[bucket]) || 0;
    return {
      label: `${bucket} 分`,
      percent: total > 0 ? (count / total) * 100 : 0,
      display: `${count} 筆`,
      isFail: bucket === '0-59',
    };
  });
  renderBarChart(distributionChart, total > 0 ? distRows : [], '尚無成績資料');

  const subjRows = (stats.subjectAverages || []).map((s) => ({
    label: s.subject,
    percent: s.avg,
    display: `${s.avg} 分`,
    isFail: s.avg < 60,
  }));
  renderBarChart(subjectChart, subjRows, '尚無科目平均資料');
}

function renderTable(grades) {
  currentGrades = grades;
  resultCount.textContent = `共 ${grades.length} 筆`;
  gradesTableBody.innerHTML = '';

  if (grades.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 9;
    td.className = 'empty-cell';
    td.textContent = '目前沒有符合條件的成績紀錄';
    tr.appendChild(td);
    gradesTableBody.appendChild(tr);
    return;
  }

  for (const g of grades) {
    const tr = document.createElement('tr');
    const isPass = Number(g.score) >= 60;

    const cells = [
      g.student_id,
      g.student_name,
      g.class_name || '-',
      g.semester || '-',
      g.subject,
      Number(g.score).toFixed(1).replace(/\.0$/, ''),
    ];

    for (const text of cells) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.appendChild(td);
    }

    const statusTd = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = `pill ${isPass ? 'pill-pass' : 'pill-fail'}`;
    pill.textContent = isPass ? '及格' : '不及格';
    statusTd.appendChild(pill);
    tr.appendChild(statusTd);

    const noteTd = document.createElement('td');
    noteTd.textContent = g.note || '-';
    tr.appendChild(noteTd);

    const actionTd = document.createElement('td');
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-edit-ghost';
    editBtn.textContent = '編輯';
    editBtn.addEventListener('click', () => openEditModal(g));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger-ghost';
    delBtn.textContent = '刪除';
    delBtn.addEventListener('click', () => deleteGrade(g));

    actionTd.append(editBtn, delBtn);
    tr.appendChild(actionTd);
    gradesTableBody.appendChild(tr);
  }
}

async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (data.dbConnected) {
      dbStatusBadge.textContent = '已連線 Render PostgreSQL';
      dbStatusBadge.className = 'status-badge status-ok';
      setupBanner.classList.add('hidden');
      return true;
    }

    dbStatusBadge.textContent = '資料庫未連線';
    dbStatusBadge.className = 'status-badge status-warn';
    setupBanner.textContent = data.message || '請檢查 .env 中的 DATABASE_URL 設定。';
    setupBanner.classList.remove('hidden');
    return false;
  } catch (err) {
    dbStatusBadge.textContent = '後端連線異常';
    dbStatusBadge.className = 'status-badge status-warn';
    setupBanner.textContent = `無法連線到後端 API：${err.message}`;
    setupBanner.classList.remove('hidden');
    return false;
  }
}

async function loadGrades() {
  const params = getFilterParams();
  try {
    const res = await fetch(`/api/grades?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '讀取失敗');
    }

    updateFilterOptions(subjectFilter, data.subjects || [], '全部科目');
    updateFilterOptions(semesterFilter, data.semesters || [], '全部學期');
    renderStats(data.stats || {});
    renderTable(data.grades || []);
  } catch (err) {
    gradesTableBody.innerHTML = '';
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 9;
    td.className = 'empty-cell';
    td.textContent = err.message;
    tr.appendChild(td);
    gradesTableBody.appendChild(tr);
  }
}

function openEditModal(grade) {
  document.getElementById('editId').value = grade.id;
  document.getElementById('editStudentId').value = grade.student_id;
  document.getElementById('editStudentName').value = grade.student_name;
  document.getElementById('editClassName').value = grade.class_name || '';
  document.getElementById('editSemester').value = grade.semester || '115-1';
  document.getElementById('editSubject').value = grade.subject;
  document.getElementById('editScore').value = grade.score;
  document.getElementById('editNote').value = grade.note || '';
  editFeedback.textContent = '';
  editModal.classList.remove('hidden');
}

function closeEditModal() {
  editModal.classList.add('hidden');
}

async function deleteGrade(grade) {
  if (!window.confirm(`確定要刪除「${grade.student_name}」的「${grade.subject}（${grade.score} 分）」成績嗎？`)) {
    return;
  }

  try {
    const res = await fetch(`/api/grades/${grade.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '刪除失敗');
    await loadGrades();
  } catch (err) {
    window.alert(err.message);
  }
}

addRowBtn.addEventListener('click', () => {
  subjectRows.appendChild(createSubjectRow());
});

gradeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  formFeedback.textContent = '';

  const student_id = document.getElementById('studentIdInput').value.trim();
  const student_name = document.getElementById('studentNameInput').value.trim();
  const class_name = document.getElementById('classNameInput').value.trim();
  const semester = document.getElementById('semesterInput').value.trim() || '115-1';

  const items = Array.from(subjectRows.querySelectorAll('.subject-row')).map((row) => ({
    subject: row.querySelector('.row-subject').value.trim(),
    score: row.querySelector('.row-score').value,
    note: row.querySelector('.row-note').value.trim(),
  }));

  try {
    const res = await fetch('/api/grades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ student_id, student_name, class_name, semester, items }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '新增失敗');

    setFeedback(formFeedback, `成功儲存 ${data.count} 筆成績！`);
    gradeForm.reset();
    document.getElementById('semesterInput').value = semester;
    resetSubjectRows();
    await loadGrades();
  } catch (err) {
    setFeedback(formFeedback, err.message, true);
  }
});

editForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editId').value;
  const payload = {
    student_id: document.getElementById('editStudentId').value.trim(),
    student_name: document.getElementById('editStudentName').value.trim(),
    class_name: document.getElementById('editClassName').value.trim(),
    semester: document.getElementById('editSemester').value.trim() || '115-1',
    subject: document.getElementById('editSubject').value.trim(),
    score: document.getElementById('editScore').value,
    note: document.getElementById('editNote').value.trim(),
  };

  try {
    const res = await fetch(`/api/grades/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '更新失敗');

    closeEditModal();
    await loadGrades();
  } catch (err) {
    setFeedback(editFeedback, err.message, true);
  }
});

closeModalBtn.addEventListener('click', closeEditModal);
cancelEditBtn.addEventListener('click', closeEditModal);
editModal.addEventListener('click', (e) => {
  if (e.target === editModal) closeEditModal();
});

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadGrades, 250);
});
subjectFilter.addEventListener('change', loadGrades);
semesterFilter.addEventListener('change', loadGrades);
statusFilter.addEventListener('change', loadGrades);
sortSelect.addEventListener('change', loadGrades);

exportCsvBtn.addEventListener('click', () => {
  const params = getFilterParams();
  window.location.href = `/api/grades/export?${params.toString()}`;
});

(async function init() {
  resetSubjectRows();
  const connected = await checkHealth();
  if (connected) {
    await loadGrades();
  } else {
    renderStats({ totalCount: 0, studentCount: 0, distribution: {}, subjectAverages: [] });
    renderTable([]);
  }
})();
