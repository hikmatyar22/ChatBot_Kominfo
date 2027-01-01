const express = require('express');
const { db, getGlobalSettings } = require('../db');
const { requireAuth, normalizeRole } = require('../auth');

const router = express.Router();

const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function buildLast7DaysStats(scopedAgentId = null) {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const dayName = SHORT_DAYS[d.getDay()];

    days.push({
      dateKey,
      dayName,
      dateLabel: `${dd}/${mm}`,
      shortLabel: `${dayName} ${dd}/${mm}`,
      isToday: i === 0,
      messageCount: 0,
      answeredCount: 0,
      conversationCount: 0,
    });
  }

  const startKey = days[0].dateKey;
  const agentClause = scopedAgentId ? ' AND agent_id = ?' : '';
  const msgParams = scopedAgentId ? [startKey, scopedAgentId] : [startKey];

  // Query real user questions & assistant answered count per day
  const msgRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day_key,
              SUM(CASE WHEN role = 'user' THEN 1 ELSE 0 END) AS user_msgs,
              SUM(CASE WHEN role = 'assistant' AND answered = 1 THEN 1 ELSE 0 END) AS answered_msgs
       FROM messages
       WHERE substr(created_at, 1, 10) >= ?${agentClause}
       GROUP BY day_key`
    )
    .all(...msgParams);

  const convRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day_key, COUNT(*) AS conv_cnt
       FROM conversations
       WHERE substr(created_at, 1, 10) >= ?${agentClause}
       GROUP BY day_key`
    )
    .all(...msgParams);

  const msgMap = new Map(msgRows.map((r) => [r.day_key, r]));
  const convMap = new Map(convRows.map((r) => [r.day_key, r.conv_cnt]));

  for (const day of days) {
    const m = msgMap.get(day.dateKey);
    day.messageCount = m ? Number(m.user_msgs || 0) : 0;
    day.answeredCount = m ? Number(m.answered_msgs || 0) : 0;
    day.conversationCount = Number(convMap.get(day.dateKey) || 0);
  }

  return days;
}

router.get('/overview', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user?.role) === 'super_admin';
  const requestedAgentId = req.query.agentId ? String(req.query.agentId).trim() : null;
  const scopedAgentId = isSuper ? requestedAgentId || null : req.user?.assigned_agent_id || '__none__';

  const agentOptions = isSuper
    ? db
        .prepare(
          `SELECT id, name FROM agents
           ORDER BY CASE WHEN agent_role = 'super' THEN 0 ELSE 1 END, created_at ASC`
        )
        .all()
        .map((a) => ({ id: a.id, name: a.name }))
    : [];
  const p = scopedAgentId ? [scopedAgentId] : [];
  const wAgent = scopedAgentId ? 'WHERE agent_id = ?' : '';
  const andAgent = scopedAgentId ? 'AND agent_id = ?' : '';

  const totalAgents = db
    .prepare(`SELECT COUNT(*) AS cnt FROM agents ${scopedAgentId ? 'WHERE id = ?' : ''}`)
    .get(...p).cnt;
  const activeAgents = db
    .prepare(`SELECT COUNT(*) AS cnt FROM agents WHERE status = 'active' ${scopedAgentId ? 'AND id = ?' : ''}`)
    .get(...p).cnt;
  const superAgents = db
    .prepare(`SELECT COUNT(*) AS cnt FROM agents WHERE agent_role = 'super' ${scopedAgentId ? 'AND id = ?' : ''}`)
    .get(...p).cnt;
  const totalSources = db.prepare(`SELECT COUNT(*) AS cnt FROM knowledge_sources ${wAgent}`).get(...p).cnt;
  const totalChunks = db.prepare(`SELECT COUNT(*) AS cnt FROM knowledge_chunks ${wAgent}`).get(...p).cnt;
  const totalConnectors = db
    .prepare(`SELECT COUNT(*) AS cnt FROM api_connectors WHERE enabled = 1 ${andAgent}`)
    .get(...p).cnt;
  const totalConversations = db.prepare(`SELECT COUNT(*) AS cnt FROM conversations ${wAgent}`).get(...p).cnt;
  const totalUserMsgs = db
    .prepare(`SELECT COUNT(*) AS cnt FROM messages WHERE role = 'user' ${andAgent}`)
    .get(...p).cnt;
  const totalAssistantMsgs = db
    .prepare(`SELECT COUNT(*) AS cnt FROM messages WHERE role = 'assistant' ${andAgent}`)
    .get(...p).cnt;
  const answeredAssistantMsgs = db
    .prepare(`SELECT COUNT(*) AS cnt FROM messages WHERE role = 'assistant' AND answered = 1 ${andAgent}`)
    .get(...p).cnt;
  const openMissingQuestions = db
    .prepare(`SELECT COUNT(*) AS cnt FROM missing_questions WHERE status = 'open' ${andAgent}`)
    .get(...p).cnt;

  const answerRate =
    totalAssistantMsgs > 0
      ? Math.round((answeredAssistantMsgs / totalAssistantMsgs) * 100)
      : 100;

  const agentsSummary = db
    .prepare(
      `SELECT a.id, a.slug, a.name, a.opd_name, a.status, a.agent_role, a.enable_router,
              a.llm_provider, a.widget_config_json,
              (SELECT COUNT(*) FROM knowledge_sources ks WHERE ks.agent_id = a.id) AS source_count,
              (SELECT COUNT(*) FROM knowledge_chunks kc WHERE kc.agent_id = a.id) AS chunk_count,
              (SELECT COUNT(*) FROM api_connectors ac WHERE ac.agent_id = a.id AND ac.enabled = 1) AS connector_count,
              (SELECT COUNT(*) FROM conversations c WHERE c.agent_id = a.id) AS conversation_count,
              (SELECT COUNT(*) FROM messages m WHERE m.agent_id = a.id AND m.role = 'assistant') AS response_count,
              (SELECT COUNT(*) FROM missing_questions mq WHERE mq.agent_id = a.id AND mq.status = 'open') AS open_missing_count
       FROM agents a
       ${scopedAgentId ? 'WHERE a.id = ?' : ''}
       ORDER BY CASE WHEN a.agent_role = 'super' THEN 0 ELSE 1 END, a.created_at ASC`
    )
    .all(...p)
    .map((a) => ({
      ...a,
      enable_router: Boolean(a.enable_router),
      widget_config: JSON.parse(a.widget_config_json || '{}'),
    }));

  const recentMissing = db
    .prepare(
      `SELECT mq.id, mq.agent_id, mq.question, mq.visitor_origin, mq.status, mq.created_at,
              a.name AS agent_name, a.opd_name
       FROM missing_questions mq
       JOIN agents a ON a.id = mq.agent_id
       WHERE mq.status = 'open' ${scopedAgentId ? 'AND mq.agent_id = ?' : ''}
       ORDER BY mq.created_at DESC
       LIMIT 5`
    )
    .all(...p)
    .map((r) => ({ ...r }));

  const sourceTypeRows = db
    .prepare(
      `SELECT type, COUNT(*) AS cnt
       FROM knowledge_sources
       ${wAgent}
       GROUP BY type`
    )
    .all(...p);
  const sourceBreakdown = { url: 0, file: 0, faq: 0, text: 0 };
  for (const r of sourceTypeRows) {
    if (Object.prototype.hasOwnProperty.call(sourceBreakdown, r.type)) {
      sourceBreakdown[r.type] = Number(r.cnt || 0);
    }
  }

  const superAdminCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role IN ('super_admin', 'admin') AND is_active = 1")
    .get().cnt;
  const dinasAdminCount = isSuper
    ? db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'dinas_admin' AND is_active = 1")
        .get().cnt
    : db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'dinas_admin' AND is_active = 1 AND assigned_agent_id = ?")
        .get(scopedAgentId).cnt;

  const readyAgents = agentsSummary.filter(
    (a) => a.status === 'active' && (a.source_count || 0) > 0
  ).length;

  const dailyStats = buildLast7DaysStats(scopedAgentId);
  const settings = getGlobalSettings();

  return res.json({
    metrics: {
      totalAgents,
      activeAgents,
      superAgents,
      totalSources,
      totalChunks,
      totalConnectors,
      totalConversations,
      totalUserMsgs,
      totalAssistantMsgs,
      answerRate,
      openMissingQuestions,
    },
    sourceBreakdown,
    governance: {
      superAdminCount,
      dinasAdminCount,
      readyAgents,
    },
    activeProvider: settings.llm_provider,
    dailyStats,
    agentOptions,
    agents: agentsSummary,
    recentMissing,
  });
});

module.exports = router;
