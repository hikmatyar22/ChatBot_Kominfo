const express = require('express');
const { db, indexKnowledgeSource } = require('../db');
const { requireAuth, canAccessAgent, normalizeRole } = require('../auth');

const router = express.Router();

function buildPeriodClause(period, columnExpr) {
  if (period === 'today') {
    return `date(${columnExpr}, '+7 hours') = date('now', '+7 hours')`;
  }
  if (period === '7d') {
    return `${columnExpr} >= datetime('now', '-7 days')`;
  }
  if (period === '30d') {
    return `${columnExpr} >= datetime('now', '-30 days')`;
  }
  return '';
}

const IGNORED_TOP_QUESTIONS = new Set([
  'halo',
  'hai',
  'hi',
  'hello',
  'selamat pagi',
  'selamat siang',
  'selamat sore',
  'selamat malam',
  'tes',
  'test',
  'apa',
  'terima kasih',
  'makasih',
]);

router.get('/conversations', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const effectiveAgentId = isSuper
    ? req.query.agentId || null
    : req.user?.assigned_agent_id || '__none__';

  const cleanSearch = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');
  const period = String(req.query.period || 'all');
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const hasExplicitLimit = req.query.limit !== undefined || req.query.page !== undefined;
  const limit = hasExplicitLimit
    ? Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 8))
    : 100;
  const offset = (page - 1) * limit;

  const clauses = [];
  const params = [];

  if (effectiveAgentId) {
    clauses.push('c.agent_id = ?');
    params.push(effectiveAgentId);
  }

  const periodSql = buildPeriodClause(period, 'c.updated_at');
  if (periodSql) clauses.push(periodSql);

  if (status === 'unanswered') {
    clauses.push(
      "EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.role = 'assistant' AND m.answered = 0)"
    );
  } else if (status === 'answered') {
    clauses.push(
      "NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.role = 'assistant' AND m.answered = 0)"
    );
  }

  if (cleanSearch) {
    const like = `%${cleanSearch}%`;
    clauses.push(
      `(lower(a.name) LIKE ? OR lower(a.opd_name) LIKE ? OR lower(c.visitor_origin) LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND lower(m.content) LIKE ?))`
    );
    params.push(like, like, like, like);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const totalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM conversations c
       JOIN agents a ON a.id = c.agent_id
       ${where}`
    )
    .get(...params);
  const total = Number(totalRow?.cnt || 0);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const safeOffset = (safePage - 1) * limit;

  const rows = db
    .prepare(
      `SELECT c.*, a.name AS agent_name, a.opd_name,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.role = 'assistant' AND m.answered = 0) AS unanswered_count,
              (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at DESC LIMIT 1) AS last_question
       FROM conversations c
       JOIN agents a ON a.id = c.agent_id
       ${where}
       ORDER BY c.updated_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, safeOffset)
    .map((r) => ({ ...r }));

  // Frequent citizen questions summary for quick topic overview
  const topClauses = ["m.role = 'user'", 'length(trim(m.content)) >= 5'];
  const topParams = [];
  if (effectiveAgentId) {
    topClauses.push('m.agent_id = ?');
    topParams.push(effectiveAgentId);
  }
  const msgPeriodSql = buildPeriodClause(period, 'm.created_at');
  if (msgPeriodSql) topClauses.push(msgPeriodSql);

  const rawTopRows = db
    .prepare(
      `SELECT lower(trim(m.content)) AS norm_q, MIN(trim(m.content)) AS sample_question, COUNT(*) AS ask_count
       FROM messages m
       WHERE ${topClauses.join(' AND ')}
       GROUP BY norm_q
       ORDER BY ask_count DESC, MAX(m.created_at) DESC
       LIMIT 20`
    )
    .all(...topParams);

  const topQuestions = [];
  for (const r of rawTopRows) {
    if (IGNORED_TOP_QUESTIONS.has(r.norm_q)) continue;
    topQuestions.push({
      question: String(r.sample_question || ''),
      count: Number(r.ask_count || 0),
    });
    if (topQuestions.length >= 5) break;
  }

  return res.json({
    conversations: rows,
    total,
    page: safePage,
    totalPages,
    topQuestions,
  });
});

router.delete('/conversations', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const requestedAgentId = req.query.agentId ? String(req.query.agentId) : null;
  const effectiveAgentId = isSuper
    ? requestedAgentId
    : req.user?.assigned_agent_id || '__none__';

  if (requestedAgentId && !canAccessAgent(req.user, requestedAgentId)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat membersihkan percakapan milik OPD Anda.',
    });
  }

  db.exec('BEGIN');
  try {
    let del;
    if (effectiveAgentId) {
      db.prepare('DELETE FROM messages WHERE agent_id = ?').run(effectiveAgentId);
      del = db.prepare('DELETE FROM conversations WHERE agent_id = ?').run(effectiveAgentId);
    } else {
      db.prepare('DELETE FROM messages').run();
      del = db.prepare('DELETE FROM conversations').run();
    }
    db.exec('COMMIT');
    return res.json({ deleted: true, deletedCount: Number(del?.changes || 0) });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    return res.status(500).json({ error: err?.message || 'Gagal membersihkan riwayat percakapan.' });
  }
});

router.get('/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = db
    .prepare(
      `SELECT c.*, a.name AS agent_name, a.opd_name
       FROM conversations c
       JOIN agents a ON a.id = c.agent_id
       WHERE c.id = ?`
    )
    .get(req.params.id);

  if (!conv) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });
  if (!canAccessAgent(req.user, conv.agent_id)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda tidak memiliki izin melihat percakapan OPD lain.',
    });
  }

  const messages = db
    .prepare(
      `SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`
    )
    .all(conv.id)
    .map((m) => ({
      ...m,
      citations: JSON.parse(m.citations_json || '[]'),
    }));

  return res.json({ conversation: { ...conv }, messages });
});

router.delete('/conversations/:id', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, agent_id FROM conversations WHERE id = ?')
    .get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Sesi percakapan tidak ditemukan.' });
  }
  if (!canAccessAgent(req.user, existing.agent_id)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat menghapus percakapan milik OPD Anda.',
    });
  }
  db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(req.params.id);
  db.prepare('DELETE FROM conversations WHERE id = ?').run(req.params.id);
  return res.json({ deleted: true });
});

router.get('/missing-questions', requireAuth, (req, res) => {
  const { agentId, status } = req.query;
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const effectiveAgentId = isSuper ? agentId : req.user?.assigned_agent_id || '__none__';
  const clauses = [];
  const params = [];

  if (effectiveAgentId) {
    clauses.push('mq.agent_id = ?');
    params.push(effectiveAgentId);
  }
  if (status) {
    clauses.push('mq.status = ?');
    params.push(status);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT mq.*, a.name AS agent_name, a.opd_name
       FROM missing_questions mq
       JOIN agents a ON a.id = mq.agent_id
       ${where}
       ORDER BY mq.status ASC, COALESCE(mq.ask_count, 1) DESC, mq.created_at DESC
       LIMIT 300`
    )
    .all(...params)
    .map((r) => ({ ...r }));

  return res.json({ missingQuestions: rows });
});

router.delete('/missing-questions', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const requestedAgentId = req.query.agentId ? String(req.query.agentId) : null;
  const effectiveAgentId = isSuper
    ? requestedAgentId
    : req.user?.assigned_agent_id || '__none__';

  if (requestedAgentId && !canAccessAgent(req.user, requestedAgentId)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat membersihkan evaluasi milik OPD Anda.',
    });
  }

  const del = effectiveAgentId
    ? db.prepare('DELETE FROM missing_questions WHERE agent_id = ?').run(effectiveAgentId)
    : db.prepare('DELETE FROM missing_questions').run();

  return res.json({ deleted: true, deletedCount: Number(del?.changes || 0) });
});

// 1-click turn a missing question into an indexed FAQ source for that agent
router.post('/missing-questions/:id/resolve', requireAuth, (req, res) => {
  const mq = db
    .prepare('SELECT * FROM missing_questions WHERE id = ?')
    .get(req.params.id);

  if (!mq) return res.status(404).json({ error: 'Pertanyaan tidak ditemukan.' });
  if (!canAccessAgent(req.user, mq.agent_id)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat menindaklanjuti pertanyaan milik OPD Anda.',
    });
  }

  const { answer, title } = req.body || {};
  if (!answer || String(answer).trim().length < 10) {
    return res.status(400).json({ error: 'Jawaban resmi wajib diisi minimal 10 karakter agar jelas bagi warga.' });
  }

  const rawContent = `Pertanyaan: ${mq.question}\nJawaban: ${String(answer).trim()}`;
  const indexed = indexKnowledgeSource({
    agentId: mq.agent_id,
    type: 'faq',
    title: String(title || '').trim() || `FAQ: ${mq.question.slice(0, 85)}`,
    rawContent,
  });

  db.prepare(
    `UPDATE missing_questions
     SET status = 'resolved', resolved_source_id = ?
     WHERE id = ?`
  ).run(indexed.id, mq.id);

  return res.json({ resolved: true, sourceId: indexed.id });
});

router.delete('/missing-questions/:id', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT id, agent_id FROM missing_questions WHERE id = ?')
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Pertanyaan tidak ditemukan.' });
  if (!canAccessAgent(req.user, existing.agent_id)) {
    return res.status(403).json({
      error: 'Akses ditolak. Anda hanya dapat menghapus pertanyaan milik OPD Anda.',
    });
  }
  db.prepare('DELETE FROM missing_questions WHERE id = ?').run(existing.id);
  return res.json({ deleted: true });
});

module.exports = router;
