require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const { pool, isConfigured, initDb } = require('./db');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

let dbReady = false;
let dbError = null;

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

async function ensureDbReady() {
  if (!isConfigured || !pool) {
    return {
      ok: false,
      message: '尚未設定 DATABASE_URL，請在 .env 填入 Render PostgreSQL 的 External Database URL。',
    };
  }
  if (dbReady) return { ok: true };

  try {
    await initDb();
    dbReady = true;
    dbError = null;
    return { ok: true };
  } catch (err) {
    dbError = err.message;
    return { ok: false, message: `資料庫連線失敗：${err.message}` };
  }
}

function buildFilterQuery(query) {
  const conditions = [];
  const params = [];

  const q = (query.q || '').trim();
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    conditions.push(`(student_id ILIKE $${idx} OR student_name ILIKE $${idx} OR class_name ILIKE $${idx})`);
  }

  const subject = (query.subject || '').trim();
  if (subject) {
    params.push(subject);
    conditions.push(`subject = $${params.length}`);
  }

  const semester = (query.semester || '').trim();
  if (semester) {
    params.push(semester);
    conditions.push(`semester = $${params.length}`);
  }

  if (query.status === 'pass') {
    conditions.push('score >= 60');
  } else if (query.status === 'fail') {
    conditions.push('score < 60');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  let orderClause = 'ORDER BY created_at DESC, id DESC';
  switch (query.sort) {
    case 'score_desc':
      orderClause = 'ORDER BY score DESC, id DESC';
      break;
    case 'score_asc':
      orderClause = 'ORDER BY score ASC, id DESC';
      break;
    case 'student_id':
      orderClause = 'ORDER BY student_id ASC, subject ASC, id DESC';
      break;
    default:
      orderClause = 'ORDER BY created_at DESC, id DESC';
      break;
  }

  return { whereClause, orderClause, params };
}

function computeStats(rows) {
  const totalCount = rows.length;
  const studentSet = new Set(rows.map((r) => r.student_id));
  const distribution = {
    '90-100': 0,
    '80-89': 0,
    '70-79': 0,
    '60-69': 0,
    '0-59': 0,
  };

  if (totalCount === 0) {
    return {
      totalCount: 0,
      studentCount: 0,
      averageScore: 0,
      passCount: 0,
      failCount: 0,
      passRate: 0,
      highestScore: null,
      lowestScore: null,
      distribution,
      subjectAverages: [],
    };
  }

  let sum = 0;
  let passCount = 0;
  let highestScore = -Infinity;
  let lowestScore = Infinity;
  const subjectMap = new Map();

  for (const row of rows) {
    const score = Number(row.score);
    sum += score;
    if (score >= 60) passCount += 1;
    if (score > highestScore) highestScore = score;
    if (score < lowestScore) lowestScore = score;

    if (score >= 90) distribution['90-100'] += 1;
    else if (score >= 80) distribution['80-89'] += 1;
    else if (score >= 70) distribution['70-79'] += 1;
    else if (score >= 60) distribution['60-69'] += 1;
    else distribution['0-59'] += 1;

    const entry = subjectMap.get(row.subject) || { sum: 0, count: 0 };
    entry.sum += score;
    entry.count += 1;
    subjectMap.set(row.subject, entry);
  }

  const subjectAverages = Array.from(subjectMap.entries())
    .map(([subject, data]) => ({
      subject,
      avg: Number((data.sum / data.count).toFixed(1)),
      count: data.count,
    }))
    .sort((a, b) => b.avg - a.avg);

  const failCount = totalCount - passCount;

  return {
    totalCount,
    studentCount: studentSet.size,
    averageScore: Number((sum / totalCount).toFixed(1)),
    passCount,
    failCount,
    passRate: Number(((passCount / totalCount) * 100).toFixed(1)),
    highestScore: Number(highestScore.toFixed(1)),
    lowestScore: Number(lowestScore.toFixed(1)),
    distribution,
    subjectAverages,
  };
}

function validateScore(rawScore) {
  const num = Number(rawScore);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return null;
  }
  return Number(num.toFixed(2));
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

app.get('/api/health', async (_req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(isConfigured ? 500 : 200).json({
      ok: false,
      configured: isConfigured,
      dbConnected: false,
      message: status.message,
    });
  }

  try {
    await pool.query('SELECT 1');
    return res.json({
      ok: true,
      configured: true,
      dbConnected: true,
      message: '已連線至 Render PostgreSQL（題庫系統）',
    });
  } catch (err) {
    dbReady = false;
    return res.status(500).json({
      ok: false,
      configured: true,
      dbConnected: false,
      message: `資料庫查詢失敗：${err.message}`,
    });
  }
});

app.get('/api/grades', async (req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(503).json({ error: status.message });
  }

  try {
    const { whereClause, orderClause, params } = buildFilterQuery(req.query);
    const [listResult, metaResult] = await Promise.all([
      pool.query(
        `SELECT id, student_id, student_name, class_name, subject, semester, score::float8 AS score, note, created_at, updated_at
         FROM grades
         ${whereClause}
         ${orderClause}`,
        params
      ),
      pool.query(`
        SELECT
          ARRAY(SELECT DISTINCT subject FROM grades WHERE subject <> '' ORDER BY subject) AS subjects,
          ARRAY(SELECT DISTINCT semester FROM grades WHERE semester <> '' ORDER BY semester DESC) AS semesters
      `),
    ]);

    const grades = listResult.rows;
    const meta = metaResult.rows[0] || { subjects: [], semesters: [] };

    return res.json({
      grades,
      subjects: meta.subjects || [],
      semesters: meta.semesters || [],
      stats: computeStats(grades),
    });
  } catch (err) {
    return res.status(500).json({ error: `讀取成績失敗：${err.message}` });
  }
});

app.post('/api/grades', async (req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(503).json({ error: status.message });
  }

  const studentId = String(req.body.student_id || '').trim();
  const studentName = String(req.body.student_name || '').trim();
  const className = String(req.body.class_name || '').trim();
  const semester = String(req.body.semester || '115-1').trim() || '115-1';

  if (!studentId || !studentName) {
    return res.status(400).json({ error: '學號與學生姓名為必填欄位。' });
  }

  const rawItems = Array.isArray(req.body.items)
    ? req.body.items
    : [{ subject: req.body.subject, score: req.body.score, note: req.body.note }];

  if (rawItems.length === 0) {
    return res.status(400).json({ error: '請至少輸入一筆科目成績。' });
  }

  const normalizedItems = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i] || {};
    const subject = String(item.subject || '').trim();
    const score = validateScore(item.score);
    const note = String(item.note || '').trim();

    if (!subject) {
      return res.status(400).json({ error: `第 ${i + 1} 筆成績缺少科目名稱。` });
    }
    if (score === null) {
      return res.status(400).json({ error: `第 ${i + 1} 筆「${subject}」分數必須介於 0 到 100 之間。` });
    }
    normalizedItems.push({ subject, score, note });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = [];
    for (const item of normalizedItems) {
      const result = await client.query(
        `INSERT INTO grades (student_id, student_name, class_name, subject, semester, score, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, student_id, student_name, class_name, subject, semester, score::float8 AS score, note, created_at, updated_at`,
        [studentId, studentName, className, item.subject, semester, item.score, item.note]
      );
      inserted.push(result.rows[0]);
    }
    await client.query('COMMIT');
    return res.status(201).json({ inserted, count: inserted.length });
  } catch (err) {
    await client.query('ROLLBACK');
    return res.status(500).json({ error: `新增成績失敗：${err.message}` });
  } finally {
    client.release();
  }
});

app.put('/api/grades/:id', async (req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(503).json({ error: status.message });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的成績 ID。' });
  }

  const studentId = String(req.body.student_id || '').trim();
  const studentName = String(req.body.student_name || '').trim();
  const className = String(req.body.class_name || '').trim();
  const subject = String(req.body.subject || '').trim();
  const semester = String(req.body.semester || '115-1').trim() || '115-1';
  const score = validateScore(req.body.score);
  const note = String(req.body.note || '').trim();

  if (!studentId || !studentName || !subject) {
    return res.status(400).json({ error: '學號、姓名與科目為必填欄位。' });
  }
  if (score === null) {
    return res.status(400).json({ error: '分數必須介於 0 到 100 之間。' });
  }

  try {
    const result = await pool.query(
      `UPDATE grades
       SET student_id = $1,
           student_name = $2,
           class_name = $3,
           subject = $4,
           semester = $5,
           score = $6,
           note = $7,
           updated_at = NOW()
       WHERE id = $8
       RETURNING id, student_id, student_name, class_name, subject, semester, score::float8 AS score, note, created_at, updated_at`,
      [studentId, studentName, className, subject, semester, score, note, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: '找不到指定的成績紀錄。' });
    }
    return res.json({ grade: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: `更新成績失敗：${err.message}` });
  }
});

app.delete('/api/grades/:id', async (req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(503).json({ error: status.message });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: '無效的成績 ID。' });
  }

  try {
    const result = await pool.query('DELETE FROM grades WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: '找不到指定的成績紀錄。' });
    }
    return res.json({ deletedId: id });
  } catch (err) {
    return res.status(500).json({ error: `刪除成績失敗：${err.message}` });
  }
});

app.get('/api/grades/export', async (req, res) => {
  const status = await ensureDbReady();
  if (!status.ok) {
    return res.status(503).json({ error: status.message });
  }

  try {
    const { whereClause, orderClause, params } = buildFilterQuery(req.query);
    const result = await pool.query(
      `SELECT student_id, student_name, class_name, semester, subject, score::float8 AS score, note, created_at
       FROM grades
       ${whereClause}
       ${orderClause}`,
      params
    );

    const headers = ['學號', '姓名', '班級', '學期', '科目', '分數', '及格狀態', '備註', '建立時間'];
    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const row of result.rows) {
      const passLabel = Number(row.score) >= 60 ? '及格' : '不及格';
      lines.push(
        [
          row.student_id,
          row.student_name,
          row.class_name,
          row.semester,
          row.subject,
          row.score,
          passLabel,
          row.note,
          new Date(row.created_at).toISOString(),
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="grades-export.csv"');
    return res.send(csvContent);
  } catch (err) {
    return res.status(500).json({ error: `匯出 CSV 失敗：${err.message}` });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, async () => {
  const status = await ensureDbReady();
  console.log(`成績管理系統已啟動：http://localhost:${PORT}`);
  if (status.ok) {
    console.log('PostgreSQL 資料表初始化完成，資料庫連線正常。');
  } else {
    console.warn(`注意：${status.message}`);
  }
});
