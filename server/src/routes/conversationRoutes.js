const express = require('express');
const { db, indexKnowledgeSource } = require('../db');
const { requireAuth, canAccessAgent, normalizeRole } = require('../auth');

const router = express.Router();

router.get('/conversations', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const effectiveAgentId = isSuper
    ? req.query.agentId || null
    : req.user?.assigned_agent_id || '__none__';

  const query = effectiveAgentId
    ? `SELECT c.*, a.name AS agent_name, a.opd_name,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.role = 'assistant' AND m.answered = 0) AS unanswered_count,
              (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at DESC LIMIT 1) AS last_question
       FROM conversations c
       JOIN agents a ON a.id = c.agent_id
       WHERE c.agent_id = ?
       ORDER BY c.updated_at DESC
       LIMIT 100`
    : `SELECT c.*, a.name AS agent_name, a.opd_name,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.role = 'assistant' AND m.answered = 0) AS unanswered_count,
              (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at DESC LIMIT 1) AS last_question
       FROM conversations c
       JOIN agents a ON a.id = c.agent_id
       ORDER BY c.updated_at DESC
       LIMIT 100`;

  const rows = effectiveAgentId ? db.prepare(query).all(effectiveAgentId) : db.prepare(query).all();
  return res.json({ conversations: rows.map((r) => ({ ...r })) });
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
       ORDER BY mq.status ASC, mq.created_at DESC`
    )
    .all(...params)
    .map((r) => ({ ...r }));

  return res.json({ missingQuestions: rows });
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
