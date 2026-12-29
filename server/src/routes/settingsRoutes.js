const express = require('express');
const { getGlobalSettings, setGlobalSetting, DB_PATH } = require('../db');
const { requireAuth, requireSuperAdmin } = require('../auth');

const router = express.Router();

router.use(requireAuth, requireSuperAdmin);

router.get('/', (req, res) => {
  const settings = getGlobalSettings();
  return res.json({
    settings: {
      ...settings,
      gemini_api_key_set: Boolean(settings.gemini_api_key),
      openai_api_key_set: Boolean(settings.openai_api_key),
      gemini_api_key: settings.gemini_api_key ? '••••••••' + settings.gemini_api_key.slice(-4) : '',
      openai_api_key: settings.openai_api_key ? '••••••••' + settings.openai_api_key.slice(-4) : '',
    },
    system: {
      mode: 'Self-Hosted Local Server',
      database: 'SQLite (Local File)',
      dbPath: DB_PATH,
      nodeVersion: process.version,
    },
  });
});

router.put('/', (req, res) => {
  const allowedKeys = [
    'llm_provider',
    'ollama_url',
    'ollama_model',
    'gemini_api_key',
    'gemini_model',
    'openai_base_url',
    'openai_api_key',
    'openai_model',
    'organization_name',
    'public_base_url',
  ];

  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      const val = String(req.body[key]);
      // Don't overwrite existing secret with masked placeholder
      if ((key === 'gemini_api_key' || key === 'openai_api_key') && val.startsWith('••••')) {
        continue;
      }
      setGlobalSetting(key, val.trim());
    }
  }

  return res.json({ saved: true });
});

router.post('/test-ollama', async (req, res) => {
  const settings = getGlobalSettings();
  const baseUrl = String(req.body?.ollama_url || settings.ollama_url || 'http://localhost:11434').replace(
    /\/+$/,
    ''
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!response.ok) {
      return res.status(400).json({
        connected: false,
        error: `Ollama merespons dengan status HTTP ${response.status}`,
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
          : 'Terhubung ke Ollama, namun belum ada model yang diunduh (jalankan: ollama pull llama3.2).',
    });
  } catch (err) {
    return res.json({
      connected: false,
      models: [],
      error: `Tidak dapat menjangkau Ollama di ${baseUrl}. Pastikan layanan Ollama aktif, atau gunakan Mode Local RAG / Gemini API.`,
    });
  } finally {
    clearTimeout(timer);
  }
});

module.exports = router;
