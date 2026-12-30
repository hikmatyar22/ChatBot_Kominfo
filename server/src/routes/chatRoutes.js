const express = require('express');
const crypto = require('crypto');
const { db, getGlobalSettings } = require('../db');
const { requireAuth, requireAgentAccess } = require('../auth');
const { retrieveRelevantChunks, retrieveAcrossAllAgents } = require('../rag/retriever');
const { routeToSpecializedAgent } = require('../rag/router');
const { findMatchingConnector, executeApiConnector } = require('../rag/toolRunner');
const {
  extractUrlsFromText,
  readDirectUrlsInQuery,
  liveSearchAgentUrls,
} = require('../rag/parser');
const { generateAgentResponse } = require('../llm/provider');

const router = express.Router();

// Lightweight sliding-window rate limiter for public citizen chat (anti-spam & quota guard)
const PUBLIC_RATE_WINDOW_MS = 60 * 1000;
const PUBLIC_RATE_MAX = Math.max(5, Number(process.env.SIDA_PUBLIC_RATE_LIMIT || 20));
const publicRateHits = new Map();

function checkPublicRateLimit(req, slug) {
  const ip =
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  const key = `${ip}:${slug}`;
  const now = Date.now();
  const windowStart = now - PUBLIC_RATE_WINDOW_MS;

  const recent = (publicRateHits.get(key) || []).filter((ts) => ts > windowStart);
  if (recent.length >= PUBLIC_RATE_MAX) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((recent[0] + PUBLIC_RATE_WINDOW_MS - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  publicRateHits.set(key, recent);

  // Prune stale keys occasionally
  if (publicRateHits.size > 500) {
    for (const [k, list] of publicRateHits.entries()) {
      if (list.every((ts) => ts <= windowStart)) publicRateHits.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function isOriginAllowed(allowedDomainsStr, originHeader) {
  const allowed = String(allowedDomainsStr || '*').trim();
  if (!allowed || allowed === '*') return true;
  if (!originHeader) return true;

  const list = allowed
    .split(/[\n,]+/)
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  if (list.includes('*')) return true;

  let host = '';
  try {
    host = new URL(originHeader).hostname.toLowerCase();
  } catch {
    host = originHeader.toLowerCase();
  }

  if (host === 'localhost' || host === '127.0.0.1') return true;

  return list.some((pattern) => {
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(1);
      return host.endsWith(suffix) || host === pattern.slice(2);
    }
    return host === pattern || host.endsWith(`.${pattern}`);
  });
}

async function handleChatExecution({ agent, message, sessionId, visitorOrigin, saveLogs = true }) {
  const startTime = Date.now();
  const cleanMessage = String(message || '').trim();
  if (!cleanMessage) {
    throw new Error('Pesan tidak boleh kosong.');
  }
  if (cleanMessage.length > 1500) {
    throw new Error('Pesan terlalu panjang (maksimal 1.500 karakter).');
  }

  // Ensure or fetch conversation session on entry agent
  let conversationId = null;
  let history = [];

  if (saveLogs) {
    const sess = String(sessionId || `sess-${crypto.randomUUID().slice(0, 8)}`);
    let conv = db
      .prepare('SELECT id FROM conversations WHERE agent_id = ? AND session_id = ?')
      .get(agent.id, sess);

    if (!conv) {
      conversationId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO conversations (id, agent_id, session_id, visitor_origin, status)
         VALUES (?, ?, ?, ?, 'active')`
      ).run(conversationId, agent.id, sess, visitorOrigin || 'Widget Embed');
    } else {
      conversationId = conv.id;
      history = db
        .prepare(
          `SELECT role, content FROM messages
           WHERE conversation_id = ?
           ORDER BY created_at DESC LIMIT 6`
        )
        .all(conversationId)
        .reverse();
    }

    db.prepare(
      `INSERT INTO messages (id, conversation_id, agent_id, role, content)
       VALUES (?, ?, ?, 'user', ?)`
    ).run(crypto.randomUUID(), conversationId, agent.id, cleanMessage);
  }

  // Step 1: AI Router (if entry agent is a Super Agent with enable_router = 1)
  const isSuperHub = agent.agent_role === 'super' && Boolean(agent.enable_router);
  const routeResult = routeToSpecializedAgent(db, agent, cleanMessage);
  let activeAgent = routeResult.targetAgent;

  // Step 2: Check Agentic API Connectors on the active agent (or active OPD agents when Super Hub)
  let matchedConnector = findMatchingConnector(db, activeAgent.id, cleanMessage);
  if (!matchedConnector && isSuperHub && activeAgent.id === agent.id) {
    const activeOpds = db
      .prepare("SELECT * FROM agents WHERE agent_role = 'specialized' AND status = 'active'")
      .all();
    for (const opd of activeOpds) {
      const conn = findMatchingConnector(db, opd.id, cleanMessage);
      if (conn) {
        matchedConnector = conn;
        activeAgent = { ...opd };
        break;
      }
    }
  }
  let toolExecution = null;
  let chunks = [];
  let result;

  if (matchedConnector) {
    toolExecution = await executeApiConnector(matchedConnector, cleanMessage);
    const contactNote = activeAgent.escalation_info ? `\n\nKontak petugas: ${activeAgent.escalation_info}` : '';
    let apiAnswer = toolExecution.formattedText;

    if (!toolExecution.ok) {
      if (toolExecution.notFound) {
        const kode = toolExecution.paramUsed?.kode;
        apiAnswer = kode
          ? `Nomor tiket **${kode}** tidak ditemukan. Silakan periksa kembali nomor tiket Anda atau hubungi petugas resmi.${contactNote}`
          : `Nomor tiket tidak ditemukan. Silakan periksa kembali nomor tiket Anda atau hubungi petugas resmi.${contactNote}`;
      } else {
        apiAnswer = `Status tiket belum dapat dicek saat ini karena layanan API sedang tidak dapat diakses atau mengalami timeout. Silakan coba beberapa saat lagi atau hubungi petugas resmi.${contactNote}`;
      }
    }

    result = {
      answer: apiAnswer,
      answered: toolExecution.ok,
      providerUsed: 'agentic_api_connector',
      modelUsed: `API Tool: ${toolExecution.toolName}`,
      citations: [
        {
          title: `API Live: ${toolExecution.toolName}`,
          type: 'api',
          url: toolExecution.url,
          confidence: 0.99,
        },
      ],
      confidence: toolExecution.ok ? 0.99 : 0.2,
      fallbackReason: toolExecution.ok
        ? null
        : toolExecution.notFound
        ? 'Nomor tiket tidak ditemukan.'
        : 'Endpoint API gagal atau timeout.',
      latencyMs: Date.now() - startTime,
    };
  } else {
    // Step 2.5: If user pasted a direct URL in chat, open & read it live
    const directUrls = extractUrlsFromText(cleanMessage);
    let directChunks = [];
    if (directUrls.length > 0) {
      directChunks = await readDirectUrlsInQuery(cleanMessage);
    }

    // Step 3: RAG retrieval —
    // - Specialized OPD agent: STRICTLY isolated to activeAgent.id only
    // - Super Agent (Portal Utama): covers its own knowledge AND all active OPD chatbots seamlessly!
    let indexedChunks = isSuperHub
      ? retrieveAcrossAllAgents(db, agent.id, cleanMessage, { topK: 5 })
      : retrieveRelevantChunks(db, activeAgent.id, cleanMessage, { topK: 4 });

    // If Super Agent was routed to a specific OPD via keywords, prefer chunks from that OPD first
    // while keeping cross-OPD recall if that OPD alone didn't match
    if (isSuperHub && routeResult.routed) {
      const routedChunks = retrieveRelevantChunks(db, activeAgent.id, cleanMessage, { topK: 4 });
      if (routedChunks.length > 0 && (routedChunks[0].confidence || 0) >= 0.45) {
        indexedChunks = routedChunks;
      }
    }

    // Step 3.5: Live Website URL Lookup — if indexed match is missing/weak and agent has URL sources,
    // automatically search & open the best matching sub-page URL(s) on the registered website(s)!
    let liveUrlChunks = [];
    const topIndexedConf = indexedChunks[0]?.confidence || 0;
    if (directChunks.length === 0 && (indexedChunks.length === 0 || topIndexedConf < 0.55)) {
      liveUrlChunks = await liveSearchAgentUrls(db, activeAgent.id, cleanMessage);
    }

    if (directChunks.length > 0) {
      chunks = [...directChunks, ...indexedChunks].slice(0, 4);
    } else if (liveUrlChunks.length > 0) {
      chunks = [...liveUrlChunks, ...indexedChunks].slice(0, 4);
    } else {
      chunks = indexedChunks;
    }

    const globalSettings = getGlobalSettings();

    result = await generateAgentResponse({
      agent: activeAgent,
      query: cleanMessage,
      chunks,
      history,
      globalSettings,
    });
  }

  if (saveLogs && conversationId) {
    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, agent_id, role, content, citations_json,
        confidence, answered, provider_used, latency_ms
      ) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      conversationId,
      activeAgent.id,
      result.answer,
      JSON.stringify(result.citations || []),
      result.confidence || 0,
      result.answered ? 1 : 0,
      result.providerUsed || '',
      result.latencyMs || 0
    );

    db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(
      conversationId
    );

    if (!result.answered && !matchedConnector) {
      const words = cleanMessage.trim().split(/\s+/).filter(Boolean);
      const isMeaningfulQuestion = cleanMessage.length >= 8 && words.length >= 2;
      if (isMeaningfulQuestion) {
        const existsOpen = db
          .prepare(
            `SELECT id FROM missing_questions
             WHERE agent_id = ? AND lower(question) = lower(?) AND status = 'open'`
          )
          .get(activeAgent.id, cleanMessage);

        if (existsOpen) {
          db.prepare(
            `UPDATE missing_questions
             SET ask_count = COALESCE(ask_count, 1) + 1,
                 created_at = datetime('now')
             WHERE id = ?`
          ).run(existsOpen.id);
        } else {
          db.prepare(
            `INSERT INTO missing_questions (id, agent_id, question, visitor_origin, status, ask_count)
             VALUES (?, ?, ?, ?, 'open', 1)`
          ).run(crypto.randomUUID(), activeAgent.id, cleanMessage, visitorOrigin || 'Widget Embed');
        }
      }
    }
  }

  return {
    answer: result.answer,
    answered: result.answered,
    citations: result.citations,
    confidence: result.confidence,
    providerUsed: result.providerUsed,
    modelUsed: result.modelUsed,
    fallbackReason: result.fallbackReason,
    latencyMs: result.latencyMs,
    retrievedChunks: chunks,
    routing: routeResult.routed
      ? {
          routed: true,
          fromAgent: routeResult.fromAgent,
          toAgent: routeResult.toAgent,
          reason: routeResult.reason,
          score: routeResult.score,
          candidates: routeResult.candidates,
        }
      : {
          routed: false,
          reason: routeResult.reason,
          candidates: routeResult.candidates,
        },
    toolExecution,
    conversationId,
  };
}

// Authenticated Playground endpoint (returns full RAG, AI Router & API Tool Inspector metadata)
router.post('/agents/:agentId/playground', requireAuth, requireAgentAccess('agentId'), async (req, res) => {
  const agent = req.targetAgent;

  try {
    const result = await handleChatExecution({
      agent: { ...agent },
      message: req.body?.message,
      sessionId: req.body?.sessionId || `playground-${agent.slug}`,
      visitorOrigin: 'SIDA Playground (Admin)',
      saveLogs: req.body?.saveLogs !== false,
    });
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// Public Widget configuration endpoint
router.get('/public/agents/:slug', (req, res) => {
  const agent = db
    .prepare('SELECT * FROM agents WHERE slug = ? OR id = ?')
    .get(req.params.slug, req.params.slug);

  if (!agent) {
    return res.status(404).json({ error: 'Chatbot tidak ditemukan.' });
  }
  if (agent.status !== 'active') {
    return res.status(403).json({ error: 'Chatbot sedang dinonaktifkan oleh admin.' });
  }

  const origin = req.headers.origin || req.headers.referer || '';
  if (!isOriginAllowed(agent.allowed_domains, origin)) {
    return res.status(403).json({ error: 'Domain ini tidak diizinkan memuat widget chatbot.' });
  }

  const widgetConfig = JSON.parse(agent.widget_config_json || '{}');
  return res.json({
    id: agent.id,
    slug: agent.slug,
    name: agent.name,
    opd_name: agent.opd_name,
    agent_role: agent.agent_role,
    enable_router: Boolean(agent.enable_router),
    welcome_message: agent.welcome_message,
    widget: widgetConfig,
  });
});

// Public Citizen Chat endpoint
router.post('/public/agents/:slug/chat', async (req, res) => {
  const rate = checkPublicRateLimit(req, req.params.slug);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({
      error: `Terlalu banyak pertanyaan dalam waktu singkat. Mohon tunggu ${rate.retryAfterSec} detik sebelum mengirim lagi.`,
    });
  }

  const agent = db
    .prepare('SELECT * FROM agents WHERE slug = ? OR id = ?')
    .get(req.params.slug, req.params.slug);

  if (!agent) {
    return res.status(404).json({ error: 'Chatbot tidak ditemukan.' });
  }
  if (agent.status !== 'active') {
    return res.status(403).json({ error: 'Chatbot sedang dinonaktifkan sementara.' });
  }

  const originHeader = req.headers.origin || req.headers.referer || '';
  const origin = originHeader || req.body?.origin || 'Website Eksternal';
  if (!isOriginAllowed(agent.allowed_domains, originHeader)) {
    return res.status(403).json({ error: 'Domain asal tidak terdaftar pada whitelist chatbot ini.' });
  }

  try {
    const result = await handleChatExecution({
      agent: { ...agent },
      message: req.body?.message,
      sessionId: req.body?.sessionId,
      visitorOrigin: origin,
      saveLogs: true,
    });

    return res.json({
      answer: result.answer,
      answered: result.answered,
      citations: result.citations,
      confidence: result.confidence,
      latencyMs: result.latencyMs,
      routing: result.routing?.routed ? result.routing : null,
      toolUsed: result.toolExecution ? result.toolExecution.toolName : null,
      conversationId: result.conversationId,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

module.exports = router;
