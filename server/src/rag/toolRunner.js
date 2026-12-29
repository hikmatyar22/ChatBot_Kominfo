/**
 * API Connectors & Agentic Tool Runner (inspired by Nyai Support API Connectors).
 * Matches user intent to registered REST API tools, invokes them live, and formats output.
 */

function splitKeywords(str) {
  return String(str || '')
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function findMatchingConnector(db, agentId, query) {
  const connectors = db
    .prepare('SELECT * FROM api_connectors WHERE agent_id = ? AND enabled = 1')
    .all(agentId)
    .map((c) => ({ ...c }));

  if (!connectors.length) return null;

  const qLower = String(query || '').toLowerCase();
  let best = null;
  let bestMatches = 0;

  for (const conn of connectors) {
    const kws = splitKeywords(conn.trigger_keywords);
    let matches = 0;
    for (const kw of kws) {
      if (qLower.includes(kw)) matches += 1;
    }
    // Also detect ticket codes like LP-2026-001 if param_name is kode/ticket
    if (
      matches === 0 &&
      conn.param_name &&
      /\b[A-Z]{2,4}-\d{4}-\d{2,5}\b/i.test(query)
    ) {
      matches = 0.5;
    }
    if (matches > bestMatches) {
      bestMatches = matches;
      best = conn;
    }
  }

  return bestMatches > 0 ? best : null;
}

function extractParamValue(query, paramName) {
  if (!paramName) return '';
  // Extract ticket/reference code pattern (e.g., LP-2026-001, LP-999, REG-1234)
  const codeMatch = String(query || '').match(/\b([A-Z]{2,5}[-_]\d{2,6}(?:[-_]\d{1,6})?|\d{5,16})\b/i);
  if (codeMatch) return codeMatch[1].toUpperCase();
  return paramName.toLowerCase() === 'kode' ? '' : String(query || '').trim();
}

const BLOCKED_PII_KEY_RE =
  /^(pelapor|nama_?pelapor|reporter|nik|no_?ktp|ktp|no_?hp|hp|telepon|telp|phone|whatsapp|wa|email|alamat|address)$/i;

function isTicketConnector(connector) {
  if (!connector) return false;
  const p = String(connector.param_name || '').trim().toLowerCase();
  const url = String(connector.url || '').toLowerCase();
  const kw = String(connector.trigger_keywords || '').toLowerCase();
  return p === 'kode' || url.includes('lapor-status') || /\btiket\b/.test(kw);
}

function sanitizeConnectorData(data, connector) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  if (isTicketConnector(connector)) {
    const out = {};
    if (data.kode !== undefined) out.kode = data.kode;
    if (data.judul !== undefined) out.judul = data.judul;
    if (data.status !== undefined) out.status = data.status;
    if (data.instansi !== undefined) out.instansi = data.instansi;
    else if (data.opd !== undefined) out.instansi = data.opd;
    return out;
  }
  const clean = {};
  for (const [k, v] of Object.entries(data)) {
    if (!BLOCKED_PII_KEY_RE.test(k)) {
      clean[k] = v;
    }
  }
  return clean;
}

function renderTemplate(template, data, connector = null) {
  const safeData = sanitizeConnectorData(data, connector);
  if (!template || !template.trim()) {
    return formatJsonFallback(safeData);
  }
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, keyPath) => {
    const leafKey = keyPath.split('.').pop() || '';
    if (BLOCKED_PII_KEY_RE.test(leafKey)) return '[disembunyikan]';
    const val = keyPath.split('.').reduce((acc, k) => (acc != null ? acc[k] : undefined), safeData);
    return val !== undefined && val !== null ? String(val) : '-';
  });
}

function formatJsonFallback(data) {
  if (typeof data !== 'object' || data === null) return String(data);
  const lines = [];
  for (const [k, v] of Object.entries(data)) {
    if (v !== null && typeof v !== 'object') {
      lines.push(`- **${k}**: ${v}`);
    }
  }
  return lines.length > 0 ? lines.join('\n') : JSON.stringify(data, null, 2);
}

async function executeApiConnector(connector, query = '', explicitParamValue = '') {
  const startTime = Date.now();
  const method = String(connector.method || 'GET').toUpperCase();
  const paramValue =
    explicitParamValue !== ''
      ? explicitParamValue
      : extractParamValue(query, connector.param_name);

  let targetUrl = String(connector.url || '').trim();
  const headers = {
    Accept: 'application/json',
  };

  try {
    const customHeaders = JSON.parse(connector.headers_json || '{}');
    for (const [k, v] of Object.entries(customHeaders)) {
      if (k && v) headers[k] = String(v);
    }
  } catch {
    // ignore malformed custom headers
  }

  if (connector.auth_type === 'bearer' && connector.auth_value) {
    headers['Authorization'] = `Bearer ${connector.auth_value}`;
  } else if (connector.auth_type === 'api_key' && connector.auth_value) {
    headers['X-API-Key'] = connector.auth_value;
  }

  let body;
  if (method === 'GET') {
    if (connector.param_name && paramValue) {
      const urlObj = new URL(targetUrl);
      urlObj.searchParams.set(connector.param_name, paramValue);
      targetUrl = urlObj.toString();
    }
  } else {
    headers['Content-Type'] = 'application/json';
    const payload = { query };
    if (connector.param_name && paramValue) {
      payload[connector.param_name] = paramValue;
    }
    body = JSON.stringify(payload);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(targetUrl, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }

    const isNotFound =
      res.status === 404 ||
      parsed?.found === false ||
      String(parsed?.status || '').trim().toLowerCase() === 'tidak ditemukan';

    let formatted;
    if (res.ok && !isNotFound) {
      formatted = renderTemplate(connector.response_template, parsed, connector);
    } else if (isNotFound) {
      formatted = paramValue
        ? `Nomor tiket **${paramValue}** tidak ditemukan. Mohon periksa kembali nomor tiket Anda atau hubungi petugas resmi.`
        : 'Nomor tiket tidak ditemukan. Mohon sertakan nomor tiket yang benar atau hubungi petugas resmi.';
    } else {
      formatted = `Status belum dapat dicek karena layanan API "${connector.name}" merespons status HTTP ${res.status}.`;
    }

    return {
      ok: res.ok && !isNotFound,
      notFound: isNotFound,
      timedOut: false,
      status: res.status,
      toolName: connector.name,
      method,
      url: targetUrl,
      paramUsed: connector.param_name ? { [connector.param_name]: paramValue } : null,
      rawResponse: parsed,
      formattedText: formatted,
      latencyMs: Date.now() - startTime,
    };
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return {
      ok: false,
      notFound: false,
      timedOut,
      status: 0,
      toolName: connector.name,
      method,
      url: targetUrl,
      paramUsed: connector.param_name ? { [connector.param_name]: paramValue } : null,
      rawResponse: { error: err.message },
      formattedText: timedOut
        ? `Status belum dapat dicek saat ini karena koneksi ke layanan API "${connector.name}" melebihi batas waktu (timeout).`
        : `Status belum dapat dicek saat ini karena layanan API "${connector.name}" tidak dapat dihubungi.`,
      latencyMs: Date.now() - startTime,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lightweight cURL command parser (supports -X, -H, Authorization Bearer, URL).
 * Inspired by Nyai Support's direct cURL import feature!
 */
function parseCurlCommand(curlStr) {
  const raw = String(curlStr || '').replace(/\\\r?\n/g, ' ').trim();
  if (!raw) throw new Error('Perintah cURL kosong.');

  const urlMatch = raw.match(/https?:\/\/[^\s'"]+/i);
  if (!urlMatch) throw new Error('URL tidak ditemukan dalam perintah cURL.');

  const methodMatch = raw.match(/(?:-X|--request)\s+['"]?(GET|POST|PUT|PATCH|DELETE)['"]?/i);
  const hasData = /\s(-d|--data|--data-raw)\s/i.test(raw);
  const method = methodMatch ? methodMatch[1].toUpperCase() : hasData ? 'POST' : 'GET';

  const headers = {};
  let auth_type = 'none';
  let auth_value = '';

  const headerRegex = /(?:-H|--header)\s+['"]([^'"]+)['"]/gi;
  let match;
  while ((match = headerRegex.exec(raw)) !== null) {
    const idx = match[1].indexOf(':');
    if (idx > 0) {
      const k = match[1].slice(0, idx).trim();
      const v = match[1].slice(idx + 1).trim();
      if (k.toLowerCase() === 'authorization' && /^bearer\s+/i.test(v)) {
        auth_type = 'bearer';
        auth_value = v.replace(/^bearer\s+/i, '').trim();
      } else if (k.toLowerCase() === 'x-api-key') {
        auth_type = 'api_key';
        auth_value = v;
      } else {
        headers[k] = v;
      }
    }
  }

  // Extract first query param name if present
  let cleanUrl = urlMatch[0];
  let param_name = '';
  try {
    const u = new URL(cleanUrl);
    const firstKey = u.searchParams.keys().next().value;
    if (firstKey) {
      param_name = firstKey;
      u.searchParams.delete(firstKey);
      cleanUrl = u.toString();
    }
  } catch {
    // keep raw url
  }

  return {
    method,
    url: cleanUrl,
    auth_type,
    auth_value,
    headers,
    param_name,
  };
}

module.exports = {
  findMatchingConnector,
  executeApiConnector,
  parseCurlCommand,
};
