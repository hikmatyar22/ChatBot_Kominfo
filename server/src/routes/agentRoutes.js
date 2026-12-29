const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { encryptPassword } = require('../passwordVault');
const {
  requireAuth,
  requireSuperAdmin,
  requireAgentAccess,
  normalizeRole,
  validatePasswordComplexity,
} = require('../auth');
const userRoutes = require('./userRoutes');

const router = express.Router();

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function serializeAgent(row) {
  if (!row) return null;
  const plain = { ...row };
  try {
    plain.widget_config = JSON.parse(plain.widget_config_json || '{}');
  } catch {
    plain.widget_config = {};
  }
  plain.enable_router = Boolean(plain.enable_router);
  plain.allow_general_ai = Boolean(plain.allow_general_ai);
  plain.llm_api_key_set = Boolean(plain.llm_api_key);
  plain.llm_api_key = plain.llm_api_key ? '••••••••' + plain.llm_api_key.slice(-4) : '';
  delete plain.widget_config_json;
  return plain;
}

router.get('/', requireAuth, (req, res) => {
  const isSuper = normalizeRole(req.user.role) === 'super_admin';
  if (!isSuper && !req.user.assigned_agent_id) {
    return res.json({ agents: [] });
  }

  const whereClause = isSuper ? '' : 'WHERE a.id = ?';
  const params = isSuper ? [] : [req.user.assigned_agent_id];
  const rows = db
    .prepare(
      `SELECT a.*,
              (SELECT COUNT(*) FROM knowledge_sources ks WHERE ks.agent_id = a.id) AS source_count,
              (SELECT COUNT(*) FROM knowledge_chunks kc WHERE kc.agent_id = a.id) AS chunk_count,
              (SELECT COUNT(*) FROM api_connectors ac WHERE ac.agent_id = a.id AND ac.enabled = 1) AS connector_count,
              (SELECT COUNT(*) FROM conversations c WHERE c.agent_id = a.id) AS conversation_count
       FROM agents a
       ${whereClause}
       ORDER BY CASE WHEN a.agent_role = 'super' THEN 0 ELSE 1 END, a.created_at ASC`
    )
    .all(...params);

  return res.json({ agents: rows.map(serializeAgent) });
});

function attachConnectedSpecialized(serialized, isSuperAdmin = true) {
  if (!serialized) return null;
  if (!isSuperAdmin) {
    serialized.connected_specialized_agents = [];
    return serialized;
  }
  const specialized = db
    .prepare(
      `SELECT a.id, a.name, a.slug, a.opd_name, a.routing_keywords,
              (SELECT COUNT(*) FROM knowledge_sources ks WHERE ks.agent_id = a.id) AS source_count
       FROM agents a
       WHERE a.id != ? AND a.status = 'active' AND a.agent_role = 'specialized'
       ORDER BY a.created_at ASC`
    )
    .all(serialized.id)
    .map((s) => ({ ...s }));
  serialized.connected_specialized_agents = specialized;
  return serialized;
}

router.get('/:id', requireAuth, requireAgentAccess('id'), (req, res) => {
  const row = db
    .prepare(
      `SELECT a.*,
              (SELECT COUNT(*) FROM knowledge_sources ks WHERE ks.agent_id = a.id) AS source_count,
              (SELECT COUNT(*) FROM knowledge_chunks kc WHERE kc.agent_id = a.id) AS chunk_count,
              (SELECT COUNT(*) FROM api_connectors ac WHERE ac.agent_id = a.id AND ac.enabled = 1) AS connector_count,
              (SELECT COUNT(*) FROM conversations c WHERE c.agent_id = a.id) AS conversation_count
       FROM agents a
       WHERE a.id = ?`
    )
    .get(req.targetAgent.id);

  if (!row) {
    return res.status(404).json({ error: 'Agent chatbot tidak ditemukan.' });
  }
  const isSuper = normalizeRole(req.user.role) === 'super_admin';
  return res.json({ agent: attachConnectedSpecialized(serializeAgent(row), isSuper) });
});

router.post('/', requireAuth, requireSuperAdmin, async (req, res) => {
  const {
    name,
    opd_name,
    description,
    tone,
    primaryColor,
    agent_role = 'specialized',
    enable_router = false,
    routing_keywords = '',
    create_admin = false,
    admin_name = '',
    admin_email = '',
    admin_password = '',
  } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Nama chatbot wajib diisi.' });
  }

  const cleanName = String(name).trim();
  const cleanOpd = String(opd_name || 'Dinas Komunikasi dan Informatika Kab. Sleman').trim();

  if (agent_role === 'super') {
    return res.status(400).json({
      error: 'Portal Utama (Super Agent) sudah tersedia. Penambahan hanya untuk Chatbot OPD baru.',
    });
  }

  const wantsAdmin =
    Boolean(create_admin) ||
    Boolean(String(admin_email || '').trim()) ||
    Boolean(String(admin_password || ''));

  if (!wantsAdmin) {
    return res.status(400).json({
      error: 'Pembuatan Chatbot OPD baru wajib didahului pembuatan Akun Admin Dinas pengelolanya.',
    });
  }

  let adminPayload = null;
  {
    const cleanAdminName = String(admin_name || '').trim() || `Admin ${cleanName}`;
    const emailCheck = await userRoutes.validateAdminEmail(admin_email);
    if (!emailCheck.ok) {
      return res.status(400).json({ error: emailCheck.error });
    }
    const cleanPass = String(admin_password || '');
    const pwCheck = validatePasswordComplexity(cleanPass, emailCheck.email);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.error });
    }
    const dupEmail = db
      .prepare('SELECT id, name FROM users WHERE lower(email) = ?')
      .get(emailCheck.email);
    if (dupEmail) {
      return res.status(409).json({
        error: `Username "${emailCheck.email}" sudah terdaftar pada akun "${dupEmail.name}". Gunakan username lain.`,
      });
    }
    adminPayload = {
      id: crypto.randomUUID(),
      name: cleanAdminName,
      email: emailCheck.email,
      password_hash: bcrypt.hashSync(cleanPass, 10),
      password_enc: encryptPassword(cleanPass),
      unit: cleanOpd,
    };
  }

  const baseSlug = slugify(req.body.slug || cleanName) || `agent-${Date.now()}`;

  let slug = baseSlug;
  let counter = 1;
  while (db.prepare('SELECT id FROM agents WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const id = `agent-${crypto.randomUUID().slice(0, 8)}`;
  const initials = cleanName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SD';

  const widgetConfig = {
    primaryColor: primaryColor || '#1D4ED8',
    headerTitle: cleanName,
    headerSubtitle: `Asisten Virtual ${cleanOpd}`,
    avatarText: initials,
    position: 'bottom-right',
    launcherLabel: 'Tanya SIDA',
    quickPrompts: [
      `Layanan apa saja yang tersedia di ${cleanOpd}?`,
      'Bagaimana jam operasional pelayanannya?',
      'Bagaimana cara menghubungi petugas resmi?',
    ],
  };

  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO agents (
        id, slug, name, opd_name, description, status, agent_role, enable_router, routing_keywords,
        system_prompt, tone, llm_provider, llm_model, temperature, welcome_message, fallback_message,
        escalation_info, allowed_domains, widget_config_json
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 'local_rag', '', 0.3, ?, ?, ?, '*', ?)`
    ).run(
      id,
      slug,
      cleanName,
      cleanOpd,
      String(description || '').trim(),
      agent_role === 'super' ? 'super' : 'specialized',
      agent_role === 'super' && enable_router ? 1 : 0,
      String(routing_keywords || '').trim(),
      `Anda adalah ${cleanName}, asisten virtual resmi dari ${cleanOpd}. Jawab pertanyaan warga secara akurat, jelas, dan sopan berdasarkan basis pengetahuan resmi yang telah diunggah.`,
      tone || 'ramah',
      `Halo! Saya ${cleanName} dari ${cleanOpd}. Ada yang bisa saya bantu hari ini?`,
      `Mohon maaf, informasi mengenai pertanyaan tersebut belum tersedia di basis pengetahuan ${cleanName}.`,
      `Silakan hubungi layanan resmi ${cleanOpd} atau Diskominfo Sleman (kominfo@slemankab.go.id).`,
      JSON.stringify(widgetConfig)
    );

    if (adminPayload) {
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active)
         VALUES (?, ?, ?, ?, ?, 'dinas_admin', ?, ?, 1)`
      ).run(
        adminPayload.id,
        adminPayload.name,
        adminPayload.email,
        adminPayload.password_hash,
        adminPayload.password_enc,
        adminPayload.unit,
        id
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  const created = db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
  const createdAdmin = adminPayload
    ? db
        .prepare(
          `SELECT id, name, email, role, unit, assigned_agent_id, is_active, created_at
           FROM users WHERE id = ?`
        )
        .get(adminPayload.id)
    : null;

  return res.status(201).json({
    agent: serializeAgent(created),
    created_admin: createdAdmin ? { ...createdAdmin, is_active: Boolean(createdAdmin.is_active) } : null,
  });
});

router.put('/:id', requireAuth, requireAgentAccess('id'), (req, res) => {
  const existing = req.targetAgent;
  const isSuper = normalizeRole(req.user.role) === 'super_admin';

  if (!isSuper) {
    const triedChangeRestricted =
      (req.body.status !== undefined && req.body.status !== existing.status) ||
      (req.body.agent_role !== undefined && req.body.agent_role !== (existing.agent_role || 'specialized')) ||
      (req.body.enable_router !== undefined && Boolean(req.body.enable_router) !== Boolean(existing.enable_router)) ||
      (req.body.routing_keywords !== undefined &&
        String(req.body.routing_keywords) !== String(existing.routing_keywords || ''));

    if (triedChangeRestricted) {
      return res.status(403).json({
        error:
          'Akses ditolak. Hanya Super Admin Diskominfo yang dapat mengubah status aktif, peran AI Router, atau kata kunci routing lintas OPD.',
      });
    }
  }

  // Strict field validations
  if (req.body.name !== undefined && !String(req.body.name).trim()) {
    return res.status(400).json({ error: 'Nama chatbot tidak boleh kosong.' });
  }
  if (req.body.opd_name !== undefined && !String(req.body.opd_name).trim()) {
    return res.status(400).json({ error: 'Nama instansi / OPD tidak boleh kosong.' });
  }
  if (req.body.status !== undefined && !['active', 'inactive'].includes(req.body.status)) {
    return res.status(400).json({ error: 'Status chatbot harus "active" atau "inactive".' });
  }
  if (req.body.temperature !== undefined) {
    const t = Number(req.body.temperature);
    if (Number.isNaN(t) || t < 0 || t > 1) {
      return res.status(400).json({ error: 'Nilai temperature harus berada di antara 0.0 dan 1.0.' });
    }
  }

  const currentWidget = JSON.parse(existing.widget_config_json || '{}');
  const nextWidget = req.body.widget_config
    ? { ...currentWidget, ...req.body.widget_config }
    : currentWidget;

  const nextRole = isSuper
    ? req.body.agent_role ?? existing.agent_role ?? 'specialized'
    : existing.agent_role ?? 'specialized';
  const nextEnableRouter = isSuper
    ? req.body.enable_router !== undefined
      ? req.body.enable_router
        ? 1
        : 0
      : existing.enable_router
    : existing.enable_router;
  const nextStatus = isSuper ? req.body.status ?? existing.status : existing.status;
  const nextRoutingKeywords = isSuper
    ? req.body.routing_keywords ?? existing.routing_keywords ?? ''
    : existing.routing_keywords ?? '';

  const nextProvider = req.body.llm_provider ?? existing.llm_provider ?? 'gemini';
  if (req.body.llm_provider === 'local_rag') {
    return res.status(400).json({
      error: 'Opsi Dokumen Offline sudah dihapus. Silakan pilih Google Gemini, Groq AI, atau Ollama Lokal.',
    });
  }
  const nextApiKey =
    req.body.llm_api_key !== undefined && !String(req.body.llm_api_key).startsWith('••••')
      ? String(req.body.llm_api_key).trim()
      : existing.llm_api_key || '';

  // Require an API key if saving cloud LLM provider (Gemini / Groq)
  if ((nextProvider === 'gemini' || nextProvider === 'groq') && !nextApiKey) {
    return res.status(400).json({
      error: `API Key wajib diisi saat memilih mode ${
        nextProvider === 'gemini' ? 'Google Gemini' : 'Groq AI'
      }.`,
    });
  }

  const nextAllowGeneral =
    req.body.allow_general_ai !== undefined
      ? req.body.allow_general_ai
        ? 1
        : 0
      : existing.allow_general_ai || 0;

  db.prepare(
    `UPDATE agents SET
      name = ?,
      opd_name = ?,
      description = ?,
      status = ?,
      agent_role = ?,
      enable_router = ?,
      routing_keywords = ?,
      system_prompt = ?,
      tone = ?,
      llm_provider = ?,
      llm_model = ?,
      llm_api_key = ?,
      llm_base_url = ?,
      allow_general_ai = ?,
      temperature = ?,
      welcome_message = ?,
      fallback_message = ?,
      escalation_info = ?,
      allowed_domains = ?,
      widget_config_json = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    req.body.name !== undefined ? String(req.body.name).trim() : existing.name,
    req.body.opd_name !== undefined ? String(req.body.opd_name).trim() : existing.opd_name,
    req.body.description !== undefined ? String(req.body.description).trim() : existing.description,
    nextStatus,
    nextRole,
    nextRole === 'super' ? nextEnableRouter : 0,
    nextRoutingKeywords,
    req.body.system_prompt ?? existing.system_prompt,
    req.body.tone ?? existing.tone,
    nextProvider,
    req.body.llm_model ?? existing.llm_model,
    nextApiKey,
    req.body.llm_base_url ?? existing.llm_base_url ?? '',
    nextAllowGeneral,
    req.body.temperature !== undefined ? Number(req.body.temperature) : existing.temperature,
    req.body.welcome_message ?? existing.welcome_message,
    req.body.fallback_message ?? existing.fallback_message,
    req.body.escalation_info ?? existing.escalation_info,
    req.body.allowed_domains ?? existing.allowed_domains,
    JSON.stringify(nextWidget),
    existing.id
  );

  const updated = db
    .prepare(
      `SELECT a.*,
              (SELECT COUNT(*) FROM knowledge_sources ks WHERE ks.agent_id = a.id) AS source_count,
              (SELECT COUNT(*) FROM knowledge_chunks kc WHERE kc.agent_id = a.id) AS chunk_count,
              (SELECT COUNT(*) FROM api_connectors ac WHERE ac.agent_id = a.id AND ac.enabled = 1) AS connector_count,
              (SELECT COUNT(*) FROM conversations c WHERE c.agent_id = a.id) AS conversation_count
       FROM agents a WHERE a.id = ?`
    )
    .get(existing.id);

  return res.json({ agent: attachConnectedSpecialized(serializeAgent(updated), isSuper) });
});

// Duplicate an existing chatbot's style, persona, and AI settings (strictly isolated empty knowledge base)
router.post('/:id/duplicate', requireAuth, requireSuperAdmin, (req, res) => {
  const src = db.prepare('SELECT * FROM agents WHERE id = ?').get(req.params.id);
  if (!src) {
    return res.status(404).json({ error: 'Agent chatbot sumber tidak ditemukan.' });
  }

  const newName = `${src.name} (Salinan)`;
  const baseSlug = slugify(`${src.slug}-copy`) || `agent-${Date.now()}`;
  let slug = baseSlug;
  let counter = 1;
  while (db.prepare('SELECT id FROM agents WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const id = `agent-${crypto.randomUUID().slice(0, 8)}`;
  let widgetConfig = {};
  try {
    widgetConfig = JSON.parse(src.widget_config_json || '{}');
  } catch {
    widgetConfig = {};
  }
  widgetConfig = {
    ...widgetConfig,
    headerTitle: newName,
  };

  db.prepare(
    `INSERT INTO agents (
      id, slug, name, opd_name, description, status, agent_role, enable_router, routing_keywords,
      system_prompt, tone, llm_provider, llm_model, llm_api_key, llm_base_url, allow_general_ai,
      temperature, welcome_message, fallback_message, escalation_info, allowed_domains, widget_config_json
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    slug,
    newName,
    src.opd_name,
    src.description || '',
    'specialized',
    0,
    src.routing_keywords || '',
    src.system_prompt || '',
    src.tone || 'ramah',
    src.llm_provider || 'local_rag',
    src.llm_model || '',
    src.llm_api_key || '',
    src.llm_base_url || '',
    src.allow_general_ai ? 1 : 0,
    src.temperature ?? 0.3,
    src.welcome_message || '',
    src.fallback_message || '',
    src.escalation_info || '',
    src.allowed_domains || '*',
    JSON.stringify(widgetConfig)
  );

  const created = db
    .prepare(
      `SELECT a.*,
              0 AS source_count,
              0 AS chunk_count,
              0 AS connector_count,
              0 AS conversation_count
       FROM agents a WHERE a.id = ?`
    )
    .get(id);

  return res.status(201).json({ agent: attachConnectedSpecialized(serializeAgent(created)) });
});

async function fetchLiveModels({ provider, apiKey, ollamaUrl, signal }) {
  if (provider === 'gemini') {
    if (!apiKey) throw new Error('API Key Gemini belum diisi.');
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal }
    );
    if (!r.ok) {
      const errData = await r.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `HTTP ${r.status}`);
    }
    const data = await r.json();
    const models = (data.models || [])
      .filter((item) => {
        const name = String(item.name || '').toLowerCase();
        const methods = Array.isArray(item.supportedGenerationMethods)
          ? item.supportedGenerationMethods
          : [];
        return (
          methods.includes('generateContent') &&
          name.includes('gemini') &&
          !name.includes('embedding') &&
          !name.includes('imagen') &&
          !name.includes('veo') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('robotics')
        );
      })
      .map((item) => ({
        id: String(item.name).replace(/^models\//, ''),
        label: item.displayName || String(item.name).replace(/^models\//, ''),
      }))
      // Sort newest flash-lite / flash models to the top
      .sort((a, b) => {
        const score = (id) =>
          (id.includes('flash-lite') ? 4 : id.includes('flash') ? 3 : id.includes('pro') ? 2 : 1);
        return score(b.id) - score(a.id) || b.id.localeCompare(a.id);
      });
    return models;
  }

  if (provider === 'groq') {
    if (!apiKey) throw new Error('API Key Groq belum diisi.');
    const r = await fetch('https://api.groq.com/openai/v1/models', {
      signal,
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!r.ok) {
      const errData = await r.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `HTTP ${r.status}`);
    }
    const data = await r.json();
    const models = (data.data || [])
      .filter((item) => {
        const id = String(item.id || '').toLowerCase();
        return (
          item.active !== false &&
          !id.includes('whisper') &&
          !id.includes('tts') &&
          !id.includes('guard') &&
          !id.includes('safeguard')
        );
      })
      .map((item) => ({
        id: item.id,
        label: item.id,
      }))
      .sort((a, b) => {
        const score = (id) =>
          (id.includes('llama-3.3') ? 4 : id.includes('llama-3.1') ? 3 : id.includes('qwen') ? 2 : 1);
        return score(b.id) - score(a.id) || a.id.localeCompare(b.id);
      });
    return models;
  }

  if (provider === 'ollama') {
    const base = String(ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '');
    const r = await fetch(`${base}/api/tags`, { signal });
    if (!r.ok) throw new Error(`Ollama HTTP ${r.status}`);
    const data = await r.json();
    return (data.models || []).map((m) => ({ id: m.name, label: m.name }));
  }

  return [];
}

// Fetch live available models for Gemini, Groq, or Ollama
router.post('/:id/fetch-models', requireAuth, requireAgentAccess('id'), async (req, res) => {
  const existing = req.targetAgent;

  const provider = String(req.body?.provider || existing.llm_provider || '');
  const rawKey = String(req.body?.apiKey || '').trim();
  const effectiveKey =
    rawKey && !rawKey.startsWith('••••') ? rawKey : existing.llm_api_key || '';
  const ollamaUrl = String(req.body?.ollamaUrl || existing.llm_base_url || 'http://localhost:11434');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const models = await fetchLiveModels({
      provider,
      apiKey: effectiveKey,
      ollamaUrl,
      signal: controller.signal,
    });
    return res.json({ ok: true, models });
  } catch (err) {
    return res.json({
      ok: false,
      models: [],
      error:
        err.name === 'AbortError'
          ? 'Waktu koneksi habis (timeout).'
          : err.message,
    });
  } finally {
    clearTimeout(timer);
  }
});

// Test Ollama local connection & list installed models (accessible by both Super Admin & assigned OPD Admin)
router.post('/:id/test-ollama', requireAuth, requireAgentAccess('id'), async (req, res) => {
  const existing = req.targetAgent;
  const baseUrl = String(
    req.body?.ollama_url || existing.llm_base_url || 'http://localhost:11434'
  )
    .trim()
    .replace(/\/+$/, '');

  if (!/^https?:\/\/.+/i.test(baseUrl)) {
    return res.status(400).json({
      connected: false,
      models: [],
      error: 'URL server Ollama wajib diawali http:// atau https://.',
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!response.ok) {
      return res.json({
        connected: false,
        models: [],
        error: `Ollama merespons dengan status HTTP ${response.status}.`,
      });
    }
    const data = await response.json();
    const models = (data.models || []).map((m) => m.name);
    return res.json({
      connected: true,
      models,
      message:
        models.length > 0
          ? `Terhubung ke Ollama lokal. Ditemukan ${models.length} model siap pakai.`
          : 'Terhubung ke Ollama, namun belum ada model yang terpasang (jalankan: ollama pull llama3.2).',
    });
  } catch {
    return res.json({
      connected: false,
      models: [],
      error: `Tidak dapat menjangkau Ollama di ${baseUrl}. Pastikan layanan Ollama aktif di server.`,
    });
  } finally {
    clearTimeout(timer);
  }
});

// Live test endpoint for Gemini or Groq API Key right inside Studio AI Config
router.post('/:id/test-llm', requireAuth, requireAgentAccess('id'), async (req, res) => {
  const existing = req.targetAgent;

  const provider = String(req.body?.provider || existing.llm_provider || '');
  const model = String(req.body?.model || existing.llm_model || '');
  const rawKey = String(req.body?.apiKey || '').trim();
  const effectiveKey =
    rawKey && !rawKey.startsWith('••••') ? rawKey : existing.llm_api_key || '';

  if (!effectiveKey) {
    return res.json({
      connected: false,
      availableModels: [],
      error: 'API Key belum diisi. Silakan tempel API Key terlebih dahulu.',
    });
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    // Always fetch live available models for this key so dropdown stays 100% accurate
    let liveModels = [];
    try {
      liveModels = await fetchLiveModels({
        provider,
        apiKey: effectiveKey,
        signal: controller.signal,
      });
    } catch {
      liveModels = [];
    }

    const chosenModel = model || liveModels[0]?.id || '';

    if (provider === 'gemini') {
      const m = chosenModel || 'gemini-3.5-flash-lite';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        m
      )}:generateContent?key=${encodeURIComponent(effectiveKey)}`;
      const r = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Balas dengan satu kata: OK' }] }],
          generationConfig: { maxOutputTokens: 10 },
        }),
      });
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${r.status}`;
        return res.json({
          connected: false,
          availableModels: liveModels,
          error: `Gagal terhubung ke Google Gemini (${m}): ${msg}`,
        });
      }
      return res.json({
        connected: true,
        latencyMs: Date.now() - start,
        availableModels: liveModels,
        selectedModel: m,
        message: `Terhubung ke Google Gemini (${m}) dalam ${Date.now() - start} ms. Ditemukan ${liveModels.length} model aktif untuk API Key ini!`,
      });
    }

    if (provider === 'groq') {
      const m = chosenModel || 'llama-3.3-70b-versatile';
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${effectiveKey}`,
        },
        body: JSON.stringify({
          model: m,
          messages: [{ role: 'user', content: 'Balas satu kata: OK' }],
          max_tokens: 8,
        }),
      });
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${r.status}`;
        return res.json({
          connected: false,
          availableModels: liveModels,
          error: `Gagal terhubung ke Groq AI (${m}): ${msg}`,
        });
      }
      return res.json({
        connected: true,
        latencyMs: Date.now() - start,
        availableModels: liveModels,
        selectedModel: m,
        message: `Terhubung ke Groq AI (${m}) dalam ${Date.now() - start} ms. Ditemukan ${liveModels.length} model aktif!`,
      });
    }

    return res.json({
      connected: false,
      availableModels: [],
      error: 'Provider tidak mendukung tes API Key ini.',
    });
  } catch (err) {
    return res.json({
      connected: false,
      availableModels: [],
      error:
        err.name === 'AbortError'
          ? 'Koneksi timeout (15 detik). Periksa koneksi internet server.'
          : `Gagal menghubungi server AI: ${err.message}`,
    });
  } finally {
    clearTimeout(timer);
  }
});

router.delete('/:id', requireAuth, requireSuperAdmin, (req, res) => {
  const existing = db.prepare('SELECT id, agent_role FROM agents WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Agent chatbot tidak ditemukan.' });
  }
  if (existing.agent_role === 'super') {
    return res.status(400).json({ error: 'Portal Utama (Super Agent) tidak dapat dihapus.' });
  }
  db.exec('BEGIN');
  try {
    const deletedUsers = db.prepare(
      "DELETE FROM users WHERE assigned_agent_id = ? AND role = 'dinas_admin' AND id != ?"
    ).run(existing.id, req.user.id);
    db.prepare('DELETE FROM agents WHERE id = ?').run(existing.id);
    db.exec('COMMIT');
    return res.json({ deleted: true, deleted_users: deletedUsers.changes || 0 });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    return res.status(500).json({ error: err?.message || 'Gagal menghapus layanan chatbot.' });
  }
});

module.exports = router;
