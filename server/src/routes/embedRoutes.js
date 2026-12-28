const express = require('express');
const { db } = require('../db');

const router = express.Router();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Serves the universal self-hosted floating chat widget script.
 * Usage on any Pemkab/OPD website:
 * <script src="http://localhost:3001/widget.js" data-agent="portal-sleman"></script>
 */
router.get('/widget.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');

  const script = `(function () {
  if (window.__SIDA_WIDGET_LOADED__) return;
  window.__SIDA_WIDGET_LOADED__ = true;

  var scriptEl = document.currentScript || (function () {
    var scripts = document.getElementsByTagName('script');
    return scripts[scripts.length - 1];
  })();

  var agentSlug = (scriptEl && scriptEl.getAttribute('data-agent')) || 'portal-sleman';
  var scriptUrl = (scriptEl && scriptEl.src) ? new URL(scriptEl.src, window.location.href) : new URL(window.location.href);
  var apiBase = (scriptEl && scriptEl.getAttribute('data-api-base')) || scriptUrl.origin;

  var sessionKey = 'sida_session_' + agentSlug;
  var historyKey = 'sida_history_' + agentSlug;
  var sessionId = sessionStorage.getItem(sessionKey);
  if (!sessionId) {
    sessionId = 'web-' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(sessionKey, sessionId);
  }

  function loadStoredHistory() {
    try {
      var raw = sessionStorage.getItem(historyKey);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveStoredHistory(items) {
    try {
      sessionStorage.setItem(historyKey, JSON.stringify(items.slice(-40)));
    } catch (e) {}
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatText(text) {
    var escaped = esc(text);
    var lines = escaped.split('\\n');
    return lines
      .map(function (line) {
        var trimmed = line.trim();
        var formatted = line.replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>');
        if (!trimmed) return '<div style="height:6px"></div>';
        if (/^[-•*]\\s+/.test(trimmed)) {
          var item = trimmed
            .replace(/^[-•*]\\s+/, '')
            .replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>');
          return '<div class="sida-bullet"><span class="sida-dot">&bull;</span><span>' + item + '</span></div>';
        }
        return '<div>' + formatted + '</div>';
      })
      .join('');
  }

  fetch(apiBase + '/api/public/agents/' + encodeURIComponent(agentSlug))
    .then(function (r) {
      if (!r.ok) throw new Error('Agent tidak aktif atau tidak ditemukan');
      return r.json();
    })
    .then(function (config) {
      mountWidget(config);
    })
    .catch(function (err) {
      console.warn('[SIDA Widget]', err.message);
    });

  function mountWidget(config) {
    var w = config.widget || {};
    var color = /^#[0-9a-fA-F]{3,8}$/.test(w.primaryColor || '') ? w.primaryColor : '#0A3C75';
    var pos = w.position === 'bottom-left' ? 'left' : 'right';
    var title = esc(w.headerTitle || config.name || 'SIDA');
    var subtitle = esc(w.headerSubtitle || config.opd_name || 'Asisten Virtual');
    var avatarText = esc(w.avatarText || 'SD');
    var launcherLabel = esc(w.launcherLabel || 'Tanya SIDA');
    var quickPrompts = Array.isArray(w.quickPrompts) ? w.quickPrompts : [];

    var host = document.createElement('div');
    host.id = 'sida-widget-host';
    document.body.appendChild(host);
    var shadow = host.attachShadow({ mode: 'open' });

    var style = document.createElement('style');
    style.textContent = \`
      * { box-sizing: border-box; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      .sida-launcher {
        position: fixed;
        bottom: 22px;
        \${pos}: 22px;
        z-index: 2147483000;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        background: \${color};
        color: #ffffff;
        border: none;
        border-radius: 999px;
        padding: 12px 18px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }
      .sida-launcher:hover { transform: translateY(-2px); box-shadow: 0 14px 32px rgba(15, 23, 42, 0.28); }
      .sida-launcher-dot {
        width: 9px; height: 9px; border-radius: 50%; background: #4ADE80;
        box-shadow: 0 0 0 3px rgba(74, 222, 128, 0.28);
      }
      .sida-panel {
        position: fixed;
        bottom: 84px;
        \${pos}: 22px;
        width: 380px;
        max-width: calc(100vw - 28px);
        height: 540px;
        max-height: calc(100vh - 110px);
        background: #ffffff;
        border-radius: 18px;
        border: 1px solid #E2E8F0;
        box-shadow: 0 22px 54px rgba(15, 23, 42, 0.2);
        z-index: 2147483001;
        display: none;
        flex-direction: column;
        overflow: hidden;
      }
      .sida-panel.open { display: flex; animation: sidaFadeIn 0.2s ease; }
      @keyframes sidaFadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
      .sida-header {
        background: \${color};
        color: #ffffff;
        padding: 16px 18px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .sida-header-left { display: flex; align-items: center; gap: 11px; min-width: 0; }
      .sida-avatar {
        width: 38px; height: 38px; border-radius: 11px;
        background: rgba(255,255,255,0.18);
        border: 1px solid rgba(255,255,255,0.28);
        display: flex; align-items: center; justify-content: center;
        font-weight: 700; font-size: 13px; flex-shrink: 0;
      }
      .sida-title { font-size: 14.5px; font-weight: 700; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sida-sub { font-size: 12px; opacity: 0.88; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sida-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .sida-icon-btn {
        background: rgba(255,255,255,0.16); color: #fff; border: none;
        width: 30px; height: 30px; border-radius: 8px; cursor: pointer;
        font-size: 16px; line-height: 1; display: flex; align-items: center; justify-content: center;
        transition: background 0.15s ease;
      }
      .sida-icon-btn:hover { background: rgba(255,255,255,0.28); }
      .sida-bullet { display: flex; align-items: flex-start; gap: 6px; margin-top: 3px; }
      .sida-dot { opacity: 0.7; font-weight: 700; }
      .sida-body {
        flex: 1; overflow-y: auto; padding: 16px; background: #F8FAFC;
        display: flex; flex-direction: column; gap: 12px;
      }
      .sida-msg { max-width: 86%; padding: 11px 14px; border-radius: 14px; font-size: 13.5px; line-height: 1.55; word-wrap: break-word; }
      .sida-msg.bot { align-self: flex-start; background: #ffffff; color: #0F172A; border: 1px solid #E2E8F0; border-bottom-left-radius: 4px; }
      .sida-msg.user { align-self: flex-end; background: \${color}; color: #ffffff; border-bottom-right-radius: 4px; }
      .sida-citations { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #E2E8F0; display: flex; flex-wrap: wrap; gap: 6px; }
      .sida-cite {
        font-size: 11px; color: #334155; background: #F1F5F9; border: 1px solid #E2E8F0;
        padding: 3px 8px; border-radius: 999px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .sida-route-pill {
        display: inline-block; margin-bottom: 6px; font-size: 10.5px; font-weight: 600;
        color: #1D4ED8; background: #EFF6FF; border: 1px solid #BFDBFE;
        padding: 2px 8px; border-radius: 999px;
      }
      .sida-prompts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
      .sida-prompt-btn {
        background: #ffffff; color: #1E293B; border: 1px solid #CBD5E1;
        border-radius: 999px; padding: 6px 11px; font-size: 12px; cursor: pointer;
        text-align: left; transition: all 0.15s ease;
      }
      .sida-prompt-btn:hover { border-color: \${color}; color: \${color}; background: #F8FAFC; }
      .sida-footer {
        padding: 12px; background: #ffffff; border-top: 1px solid #E2E8F0;
        display: flex; flex-direction: column; gap: 8px;
      }
      .sida-form { display: flex; gap: 8px; }
      .sida-input {
        flex: 1; border: 1px solid #CBD5E1; border-radius: 10px;
        padding: 10px 12px; font-size: 13.5px; outline: none; color: #0F172A;
      }
      .sida-input:focus { border-color: \${color}; }
      .sida-send {
        background: \${color}; color: #fff; border: none; border-radius: 10px;
        padding: 0 15px; font-size: 13px; font-weight: 600; cursor: pointer;
      }
      .sida-send:disabled { opacity: 0.55; cursor: not-allowed; }
      .sida-brand { text-align: center; font-size: 11px; color: #94A3B8; }
      .sida-typing { font-size: 12.5px; color: #64748B; font-style: italic; }
    \`;
    shadow.appendChild(style);

    var container = document.createElement('div');
    container.innerHTML = \`
      <div class="sida-panel" id="sidaPanel" role="dialog" aria-label="SIDA Chat">
        <div class="sida-header">
          <div class="sida-header-left">
            <div class="sida-avatar">\${avatarText}</div>
            <div style="min-width:0">
              <div class="sida-title">\${title}</div>
              <div class="sida-sub">\${subtitle}</div>
            </div>
          </div>
          <div class="sida-header-actions">
            <button class="sida-icon-btn" id="sidaReset" title="Mulai chat baru">&#8635;</button>
            <button class="sida-icon-btn" id="sidaClose" title="Tutup">&times;</button>
          </div>
        </div>
        <div class="sida-body" id="sidaBody"></div>
        <div class="sida-footer">
          <form class="sida-form" id="sidaForm">
            <input class="sida-input" id="sidaInput" type="text" placeholder="Ketik pertanyaan Anda..." autocomplete="off" />
            <button class="sida-send" id="sidaSend" type="submit">Kirim</button>
          </form>
          <div class="sida-brand">Didukung oleh <strong>SIDA</strong> &bull; Diskominfo Kab. Sleman</div>
        </div>
      </div>
      <button class="sida-launcher" id="sidaLauncher" type="button">
        <span class="sida-launcher-dot"></span>
        <span>\${launcherLabel}</span>
      </button>
    \`;
    shadow.appendChild(container);

    var panel = shadow.getElementById('sidaPanel');
    var launcher = shadow.getElementById('sidaLauncher');
    var resetBtn = shadow.getElementById('sidaReset');
    var closeBtn = shadow.getElementById('sidaClose');
    var body = shadow.getElementById('sidaBody');
    var form = shadow.getElementById('sidaForm');
    var input = shadow.getElementById('sidaInput');
    var sendBtn = shadow.getElementById('sidaSend');
    var historyItems = loadStoredHistory();
    var promptWrapEl = null;

    function appendMessage(role, text, citations, meta, persist) {
      var div = document.createElement('div');
      div.className = 'sida-msg ' + (role === 'user' ? 'user' : 'bot');
      var badgeHtml = '';
      if (role !== 'user' && meta && meta.routing && meta.routing.routed && meta.routing.toAgent) {
        badgeHtml += '<div class="sida-route-pill">AI Router &rarr; ' + esc(meta.routing.toAgent.name) + '</div><br/>';
      }
      if (role !== 'user' && meta && meta.toolUsed) {
        badgeHtml += '<div class="sida-route-pill" style="color:#0A3C75;background:#EEF4FB;border-color:#CBD8EA">API Live: ' + esc(meta.toolUsed) + '</div><br/>';
      }
      div.innerHTML = badgeHtml + formatText(text);
      if (role !== 'user' && Array.isArray(citations) && citations.length > 0) {
        var cWrap = document.createElement('div');
        cWrap.className = 'sida-citations';
        citations.forEach(function (c) {
          if (c.url && /^https?:\/\//i.test(c.url)) {
            var link = document.createElement('a');
            link.className = 'sida-cite';
            link.href = c.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.style.textDecoration = 'none';
            link.textContent = 'Sumber: ' + c.title + ' ↗';
            cWrap.appendChild(link);
          } else {
            var chip = document.createElement('span');
            chip.className = 'sida-cite';
            chip.textContent = 'Sumber: ' + c.title;
            cWrap.appendChild(chip);
          }
        });
        div.appendChild(cWrap);
      }
      body.appendChild(div);
      body.scrollTop = body.scrollHeight;
      if (persist) {
        historyItems.push({ role: role, text: text, citations: citations || [], meta: meta || null });
        saveStoredHistory(historyItems);
      }
      return div;
    }

    function renderQuickPrompts() {
      if (quickPrompts.length === 0) return;
      promptWrapEl = document.createElement('div');
      promptWrapEl.className = 'sida-prompts';
      quickPrompts.forEach(function (q) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sida-prompt-btn';
        btn.textContent = q;
        btn.addEventListener('click', function () {
          sendMessage(q);
        });
        promptWrapEl.appendChild(btn);
      });
      body.appendChild(promptWrapEl);
    }

    function initConversationView() {
      body.innerHTML = '';
      promptWrapEl = null;
      appendMessage('bot', config.welcome_message || 'Halo! Ada yang bisa saya bantu?', [], null, false);
      if (historyItems.length > 0) {
        historyItems.forEach(function (item) {
          appendMessage(item.role, item.text, item.citations, item.meta, false);
        });
      } else {
        renderQuickPrompts();
      }
    }

    initConversationView();

    function sendMessage(text) {
      var msg = String(text || '').trim();
      if (!msg) return;
      if (promptWrapEl) {
        promptWrapEl.remove();
        promptWrapEl = null;
      }
      appendMessage('user', msg, [], null, true);
      input.value = '';
      sendBtn.disabled = true;

      var typingEl = document.createElement('div');
      typingEl.className = 'sida-msg bot sida-typing';
      typingEl.textContent = 'SIDA sedang mencari jawaban di basis pengetahuan...';
      body.appendChild(typingEl);
      body.scrollTop = body.scrollHeight;

      fetch(apiBase + '/api/public/agents/' + encodeURIComponent(agentSlug) + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          sessionId: sessionId,
          origin: window.location.href,
        }),
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          typingEl.remove();
          if (data.error) {
            appendMessage('bot', 'Maaf, terjadi kendala: ' + data.error, [], null, true);
          } else {
            appendMessage('bot', data.answer, data.citations || [], {
              routing: data.routing,
              toolUsed: data.toolUsed,
            }, true);
          }
        })
        .catch(function () {
          typingEl.remove();
          appendMessage('bot', 'Maaf, koneksi ke server SIDA terganggu. Silakan coba lagi.', [], null, false);
        })
        .finally(function () {
          sendBtn.disabled = false;
          input.focus();
        });
    }

    resetBtn.addEventListener('click', function () {
      sessionId = 'web-' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem(sessionKey, sessionId);
      historyItems = [];
      saveStoredHistory(historyItems);
      initConversationView();
      input.focus();
    });

    launcher.addEventListener('click', function () {
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) input.focus();
    });
    closeBtn.addEventListener('click', function () {
      panel.classList.remove('open');
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      sendMessage(input.value);
    });
  }
})();`;

  return res.send(script);
});

/**
 * Standalone iframe-ready chat page (/embed/:slug)
 */
router.get('/embed/:slug', (req, res) => {
  const agent = db
    .prepare('SELECT * FROM agents WHERE slug = ? OR id = ?')
    .get(req.params.slug, req.params.slug);

  if (!agent) {
    return res.status(404).send('<h3>Chatbot SIDA tidak ditemukan.</h3>');
  }

  const w = JSON.parse(agent.widget_config_json || '{}');
  const color = escapeHtml(w.primaryColor || '#1D4ED8');
  const title = escapeHtml(w.headerTitle || agent.name);
  const subtitle = escapeHtml(w.headerSubtitle || agent.opd_name);
  const avatar = escapeHtml(w.avatarText || 'SD');
  const welcome = JSON.stringify(agent.welcome_message || 'Halo! Ada yang bisa saya bantu?');
  const prompts = JSON.stringify(Array.isArray(w.quickPrompts) ? w.quickPrompts : []);
  const slug = JSON.stringify(agent.slug);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — SIDA Embed</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    html, body { height: 100%; background: #F8FAFC; }
    .app { height: 100%; display: flex; flex-direction: column; }
    .header { background: ${color}; color: #fff; padding: 14px 18px; display: flex; align-items: center; gap: 12px; }
    .avatar { width: 38px; height: 38px; border-radius: 10px; background: rgba(255,255,255,0.2); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px; }
    .title { font-size: 15px; font-weight: 700; }
    .sub { font-size: 12px; opacity: 0.9; margin-top: 2px; }
    .body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
    .msg { max-width: 85%; padding: 11px 14px; border-radius: 14px; font-size: 13.5px; line-height: 1.55; }
    .msg.bot { align-self: flex-start; background: #fff; color: #0F172A; border: 1px solid #E2E8F0; border-bottom-left-radius: 4px; }
    .msg.user { align-self: flex-end; background: ${color}; color: #fff; border-bottom-right-radius: 4px; }
    .cites { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #E2E8F0; display: flex; flex-wrap: wrap; gap: 6px; }
    .cite { font-size: 11px; background: #F1F5F9; border: 1px solid #E2E8F0; color: #334155; padding: 2px 8px; border-radius: 999px; }
    .prompts { display: flex; flex-wrap: wrap; gap: 6px; }
    .pbtn { background: #fff; border: 1px solid #CBD5E1; color: #1E293B; padding: 6px 12px; border-radius: 999px; font-size: 12px; cursor: pointer; }
    .pbtn:hover { border-color: ${color}; color: ${color}; }
    .footer { background: #fff; border-top: 1px solid #E2E8F0; padding: 12px; }
    form { display: flex; gap: 8px; }
    input { flex: 1; border: 1px solid #CBD5E1; border-radius: 10px; padding: 10px 12px; font-size: 13.5px; outline: none; }
    input:focus { border-color: ${color}; }
    button[type=submit] { background: ${color}; color: #fff; border: none; border-radius: 10px; padding: 0 16px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="app">
    <div class="header">
      <div class="avatar">${avatar}</div>
      <div>
        <div class="title">${title}</div>
        <div class="sub">${subtitle}</div>
      </div>
    </div>
    <div class="body" id="body"></div>
    <div class="footer">
      <form id="form">
        <input id="input" placeholder="Tulis pertanyaan Anda di sini..." autocomplete="off" />
        <button type="submit" id="send">Kirim</button>
      </form>
    </div>
  </div>
  <script>
    const slug = ${slug};
    const welcome = ${welcome};
    const prompts = ${prompts};
    const sessionId = 'iframe-' + Math.random().toString(36).slice(2, 10);
    const body = document.getElementById('body');
    const form = document.getElementById('form');
    const input = document.getElementById('input');
    const send = document.getElementById('send');

    function fmt(t) {
      return String(t || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\\*\\*(.+?)\\*\\*/g,'<strong>$1</strong>').replace(/\\n/g,'<br/>');
    }
    function add(role, text, cites) {
      const el = document.createElement('div');
      el.className = 'msg ' + (role === 'user' ? 'user' : 'bot');
      el.innerHTML = fmt(text);
      if (role !== 'user' && cites && cites.length) {
        const cw = document.createElement('div'); cw.className = 'cites';
        cites.forEach(c => { const s = document.createElement('span'); s.className='cite'; s.textContent='Sumber: ' + c.title; cw.appendChild(s); });
        el.appendChild(cw);
      }
      body.appendChild(el);
      body.scrollTop = body.scrollHeight;
      return el;
    }
    add('bot', welcome, []);
    if (prompts.length) {
      const pw = document.createElement('div'); pw.className = 'prompts';
      prompts.forEach(p => {
        const b = document.createElement('button'); b.type='button'; b.className='pbtn'; b.textContent=p;
        b.onclick = () => ask(p);
        pw.appendChild(b);
      });
      body.appendChild(pw);
    }
    async function ask(text) {
      const msg = String(text || '').trim();
      if (!msg) return;
      add('user', msg);
      input.value = ''; send.disabled = true;
      const t = add('bot', 'Sedang memproses...');
      try {
        const r = await fetch('/api/public/agents/' + encodeURIComponent(slug) + '/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: msg, sessionId, origin: window.location.href })
        });
        const d = await r.json();
        t.remove();
        add('bot', d.error ? ('Maaf: ' + d.error) : d.answer, d.citations || []);
      } catch {
        t.remove(); add('bot', 'Gagal terhubung ke server SIDA.');
      } finally { send.disabled = false; input.focus(); }
    }
    form.onsubmit = (e) => { e.preventDefault(); ask(input.value); };
  </script>
</body>
</html>`);
});

/**
 * Live Simulated Pemkab/OPD Website that embeds the REAL /widget.js script!
 */
router.get('/demo-portal/:slug', (req, res) => {
  const agent = db
    .prepare('SELECT * FROM agents WHERE slug = ? OR id = ?')
    .get(req.params.slug, req.params.slug);

  if (!agent) {
    return res.status(404).send('<h3>Agent tidak ditemukan.</h3>');
  }

  const w = JSON.parse(agent.widget_config_json || '{}');
  const color = escapeHtml(w.primaryColor || '#0A3C75');
  const slug = escapeHtml(agent.slug);
  const opdName = escapeHtml(agent.opd_name);
  const agentName = escapeHtml(agent.name);
  const desc = escapeHtml(agent.description);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/jpeg" href="/logo-sleman.jpg" />
  <title>Simulasi Website OPD — ${opdName}</title>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }
    body { background: #F4F6FA; color: #0F172A; min-height: 100vh; }
    .banner { background: #0A3C75; color: #EEF4FB; padding: 10px 24px; font-size: 12.5px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
    .banner code { background: rgba(255,255,255,0.14); padding: 3px 10px; border-radius: 8px; color: #FFFFFF; font-size: 12px; }
    nav { background: #ffffff; border-bottom: 1px solid #E2E8F0; padding: 14px 32px; display: flex; align-items: center; justify-content: space-between; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .crest { width: 42px; height: 46px; border-radius: 10px; background: #ffffff; border: 1px solid #E2E8F0; padding: 3px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .crest img { width: 100%; height: 100%; object-fit: contain; }
    .brand h1 { font-size: 15.5px; font-weight: 800; color: #0F172A; }
    .brand p { font-size: 12px; color: #0A3C75; font-weight: 600; margin-top: 2px; }
    .links { display: flex; gap: 22px; font-size: 13.5px; color: #475569; font-weight: 600; }
    .hero { max-width: 1040px; margin: 32px auto; padding: 0 24px 64px; }
    .hero-card { background: linear-gradient(135deg, #0C4482 0%, #0A3C75 60%, #062246 100%); color: #fff; border-radius: 18px; padding: 38px; box-shadow: 0 16px 36px rgba(10,60,117,0.16); }
    .pill { display: inline-block; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.22); padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; margin-bottom: 14px; }
    .hero-card h2 { font-size: 28px; font-weight: 800; line-height: 1.25; max-width: 680px; }
    .hero-card p { margin-top: 12px; font-size: 14.5px; opacity: 0.9; max-width: 650px; line-height: 1.6; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; margin-top: 24px; }
    .card { background: #fff; border: 1px solid #E2E8F0; border-top: 3px solid #0A3C75; border-radius: 14px; padding: 22px; }
    .card h3 { font-size: 15px; font-weight: 700; margin-bottom: 8px; color: #0A3C75; }
    .card p { font-size: 13.5px; color: #64748B; line-height: 1.6; }
    .tip { margin-top: 24px; background: #EEF4FB; border: 1px solid #CBD8EA; color: #0A3C75; border-radius: 14px; padding: 16px 20px; font-size: 13.5px; line-height: 1.55; }
  </style>
</head>
<body>
  <div class="banner">
    <span><strong>Mode Simulasi Embed Website OPD</strong> &mdash; Halaman ini memasang script embed asli dari SIDA</span>
    <code>&lt;script src="/widget.js" data-agent="${slug}"&gt;&lt;/script&gt;</code>
  </div>

  <nav>
    <div class="brand">
      <div class="crest"><img src="/logo-sleman.jpg" alt="Lambang Kabupaten Sleman" /></div>
      <div>
        <h1>${opdName}</h1>
        <p>Portal Resmi Pemerintah Kabupaten Sleman &bull; Sleman Sembada</p>
      </div>
    </div>
    <div class="links">
      <span>Beranda</span>
      <span>Profil</span>
      <span>Layanan Publik</span>
      <span>PPID</span>
      <span>Pengaduan</span>
    </div>
  </nav>

  <main class="hero">
    <div class="hero-card">
      <div class="pill">Layanan Informasi Publik Terintegrasi SIDA</div>
      <h2>Selamat Datang di Portal Layanan ${opdName}</h2>
      <p>${desc || 'Akses informasi layanan publik Kabupaten Sleman dengan cepat dan interaktif menggunakan asisten virtual SIDA yang terpasang pada portal ini.'}</p>
    </div>

    <div class="tip">
      <strong>Cara Pengujian:</strong> Klik tombol melayang <strong>"${escapeHtml(w.launcherLabel || 'Tanya SIDA')}"</strong> di pojok bawah halaman ini untuk mencoba langsung percakapan sebagai warga. Chatbot <strong>${agentName}</strong> hanya menjawab berdasarkan dokumen &amp; URL yang terisolasi pada agent ini.
    </div>

    <div class="grid">
      <div class="card">
        <h3>Informasi Layanan 24 Jam</h3>
        <p>Warga dapat bertanya kapan saja tanpa menunggu jam kerja kantor. Jawaban bersumber langsung dari dokumen resmi instansi.</p>
      </div>
      <div class="card">
        <h3>Integrasi 1 Baris Script</h3>
        <p>Website OPD berbasis WordPress, Laravel, maupun HTML statis cukup menambahkan satu baris tag script untuk menampilkan SIDA.</p>
      </div>
      <div class="card">
        <h3>Knowledge Isolation</h3>
        <p>Basis pengetahuan agent ini terpisah dari OPD lain sehingga jawaban tetap akurat sesuai tugas pokok dan fungsi instansi terkait.</p>
      </div>
    </div>
  </main>

  <!-- REAL SIDA EMBED SCRIPT -->
  <script src="/widget.js" data-agent="${slug}"></script>
</body>
</html>`);
});

module.exports = router;
