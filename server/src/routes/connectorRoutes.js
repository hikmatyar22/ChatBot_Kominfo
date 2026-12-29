const express = require('express');
const crypto = require('crypto');
const { db } = require('../db');
const { requireAuth, requireAgentAccess } = require('../auth');
const { executeApiConnector, parseCurlCommand } = require('../rag/toolRunner');

const router = express.Router();

function validateHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function hasBlockedTemplatePlaceholder(template) {
  const piiRe =
    /\{\{\s*(?:[a-zA-Z0-9_.-]+\.)?(pelapor|nama_?pelapor|reporter|nik|no_?ktp|ktp|no_?hp|hp|telepon|telp|phone|whatsapp|wa|email|alamat|address)\s*\}\}/i;
  const m = String(template || '').match(piiRe);
  return m ? m[1] : null;
}

function serializeConnector(row) {
  if (!row) return null;
  const plain = { ...row };
  try {
    plain.headers = JSON.parse(plain.headers_json || '{}');
  } catch {
    plain.headers = {};
  }
  plain.enabled = Boolean(plain.enabled);
  plain.auth_value_set = Boolean(plain.auth_value);
  plain.auth_value = plain.auth_value ? '••••••••' + plain.auth_value.slice(-4) : '';
  delete plain.headers_json;
  return plain;
}

router.get('/:agentId/connectors', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const rows = db
    .prepare('SELECT * FROM api_connectors WHERE agent_id = ? ORDER BY created_at DESC')
    .all(req.targetAgent.id);
  return res.json({ connectors: rows.map(serializeConnector) });
});

router.post('/:agentId/connectors/parse-curl', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  try {
    const parsed = parseCurlCommand(req.body?.curl || '');
    return res.json({ parsed });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.post('/:agentId/connectors', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const agent = req.targetAgent;

  const {
    name,
    description = '',
    method = 'GET',
    url,
    auth_type = 'none',
    auth_value = '',
    headers = {},
    trigger_keywords = '',
    param_name = '',
    response_template = '',
    enabled = true,
  } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Nama API Connector wajib diisi.' });
  }
  if (!validateHttpUrl(url)) {
    return res
      .status(400)
      .json({ error: 'URL Endpoint API tidak valid. Harus diawali http:// atau https://' });
  }
  if (!String(trigger_keywords || '').trim()) {
    return res.status(400).json({
      error: 'Kata kunci pemicu wajib diisi agar chatbot tahu kapan harus memanggil API ini.',
    });
  }
  if (!['GET', 'POST'].includes(String(method).toUpperCase())) {
    return res.status(400).json({ error: 'Method API hanya mendukung GET atau POST.' });
  }
  const blockedField = hasBlockedTemplatePlaceholder(response_template);
  if (blockedField) {
    return res.status(400).json({
      error: `Template jawaban tidak boleh menampilkan data pribadi ("{{${blockedField}}}").`,
    });
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO api_connectors (
      id, agent_id, name, description, method, url, auth_type, auth_value,
      headers_json, trigger_keywords, param_name, response_template, enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    agent.id,
    String(name).trim(),
    String(description).trim(),
    String(method).toUpperCase(),
    String(url).trim(),
    auth_type,
    String(auth_value || '').trim(),
    JSON.stringify(headers || {}),
    String(trigger_keywords).trim(),
    String(param_name).trim(),
    String(response_template).trim(),
    enabled ? 1 : 0
  );

  const created = db.prepare('SELECT * FROM api_connectors WHERE id = ?').get(id);
  return res.status(201).json({ connector: serializeConnector(created) });
});

router.put('/:agentId/connectors/:connectorId', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const existing = db
    .prepare('SELECT * FROM api_connectors WHERE id = ? AND agent_id = ?')
    .get(req.params.connectorId, req.targetAgent.id);
  if (!existing) return res.status(404).json({ error: 'API Connector tidak ditemukan.' });

  if (req.body.name !== undefined && !String(req.body.name).trim()) {
    return res.status(400).json({ error: 'Nama API Connector tidak boleh kosong.' });
  }
  if (req.body.url !== undefined && !validateHttpUrl(req.body.url)) {
    return res
      .status(400)
      .json({ error: 'URL Endpoint API tidak valid. Harus diawali http:// atau https://' });
  }
  if (req.body.trigger_keywords !== undefined && !String(req.body.trigger_keywords).trim()) {
    return res.status(400).json({ error: 'Kata kunci pemicu tidak boleh kosong.' });
  }
  if (req.body.response_template !== undefined) {
    const blockedField = hasBlockedTemplatePlaceholder(req.body.response_template);
    if (blockedField) {
      return res.status(400).json({
        error: `Template jawaban tidak boleh menampilkan data pribadi ("{{${blockedField}}}").`,
      });
    }
  }

  const nextAuthType = req.body.auth_type ?? existing.auth_type;
  const nextAuthValue =
    nextAuthType === 'none'
      ? ''
      : req.body.auth_value !== undefined && !String(req.body.auth_value).startsWith('••••')
      ? String(req.body.auth_value).trim()
      : existing.auth_value || '';

  db.prepare(
    `UPDATE api_connectors SET
      name = ?, description = ?, method = ?, url = ?, auth_type = ?, auth_value = ?,
      headers_json = ?, trigger_keywords = ?, param_name = ?, response_template = ?,
      enabled = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    req.body.name !== undefined ? String(req.body.name).trim() : existing.name,
    req.body.description !== undefined ? String(req.body.description).trim() : existing.description,
    String(req.body.method ?? existing.method).toUpperCase(),
    req.body.url !== undefined ? String(req.body.url).trim() : existing.url,
    nextAuthType,
    nextAuthValue,
    req.body.headers ? JSON.stringify(req.body.headers) : existing.headers_json,
    req.body.trigger_keywords !== undefined
      ? String(req.body.trigger_keywords).trim()
      : existing.trigger_keywords,
    req.body.param_name !== undefined ? String(req.body.param_name).trim() : existing.param_name,
    req.body.response_template !== undefined
      ? String(req.body.response_template).trim()
      : existing.response_template,
    req.body.enabled !== undefined ? (req.body.enabled ? 1 : 0) : existing.enabled,
    existing.id
  );

  const updated = db.prepare('SELECT * FROM api_connectors WHERE id = ?').get(existing.id);
  return res.json({ connector: serializeConnector(updated) });
});

router.post('/:agentId/connectors/:connectorId/test', requireAuth, requireAgentAccess('agentId'), async (req, res) => {
  const connector = db
    .prepare('SELECT * FROM api_connectors WHERE id = ? AND agent_id = ?')
    .get(req.params.connectorId, req.targetAgent.id);
  if (!connector) return res.status(404).json({ error: 'API Connector tidak ditemukan.' });

  const testParam = String(req.body?.paramValue || '');
  const result = await executeApiConnector({ ...connector }, testParam, testParam);
  return res.json({ result });
});

router.delete('/:agentId/connectors/:connectorId', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  db.prepare('DELETE FROM api_connectors WHERE id = ? AND agent_id = ?').run(
    req.params.connectorId,
    req.targetAgent.id
  );
  return res.json({ deleted: true });
});

module.exports = router;
