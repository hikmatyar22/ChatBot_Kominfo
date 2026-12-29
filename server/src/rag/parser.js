const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const cheerio = require('cheerio');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const { normalizeText, chunkText, tokenize } = require('./chunker');

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
};

const SKIP_LINK_EXT_RE =
  /\.(jpg|jpeg|png|gif|webp|svg|ico|pdf|zip|rar|7z|mp4|mp3|avi|mov|css|js|xml|woff2?|ttf|eot|doc|docx|xls|xlsx|ppt|pptx)(\?|$)/i;

const DOC_LINK_EXT_RE = /\.(pdf|docx|txt|md|csv)(\?|$)/i;

const SKIP_LINK_PATH_RE =
  /\/(wp-admin|wp-login|wp-json|wp-includes|wp-content|feed|comments|cart|checkout|login|register|logout|tag\/|author\/)/i;

const PRIORITY_PATH_RE =
  /(profil|tentang|about|layanan|pelayanan|service|informasi|ppid|faq|kontak|contact|pengaduan|lapor|berita|pengumuman|jadwal|syarat|prosedur|wisata|visi|misi|struktur|akademik|kurikulum|akreditasi|dokumen|unduh|download)/i;

function normalizeUrlInput(rawUrl) {
  let clean = String(rawUrl || '').trim();
  // Strip common trailing punctuation when extracted from prose
  clean = clean.replace(/[.,;!?)\]]+$/, '');
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

function isBlockedInternalHost(hostname) {
  if (process.env.SIDA_ALLOW_LOCAL_CRAWL === 'true') return false;
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !h ||
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('169.254.') ||
    h.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('fe80:')
  ) {
    return true;
  }
  return false;
}

function validateAndParseUrl(rawUrl) {
  const normalized = normalizeUrlInput(rawUrl);
  let parsedUrl;
  try {
    parsedUrl = new URL(normalized);
  } catch {
    throw new Error('Format URL tidak valid. Contoh: https://slemankab.go.id');
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Hanya protokol http:// dan https:// yang diperbolehkan.');
  }

  if (isBlockedInternalHost(parsedUrl.hostname)) {
    throw new Error(
      'URL alamat jaringan lokal/internal tidak diperbolehkan demi keamanan server (proteksi SSRF).'
    );
  }

  return parsedUrl;
}

/**
 * Extracts readable text from an uploaded file (PDF, DOCX, TXT, MD, CSV, JSON, HTML).
 */
async function extractTextFromFile(filePath, originalName = '') {
  const ext = path.extname(originalName || filePath).toLowerCase();

  if (ext === '.pdf') {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);
    return normalizeText(data.text || '');
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ path: filePath });
    return normalizeText(result.value || '');
  }

  if (['.txt', '.md', '.csv', '.json', '.html', '.htm'].includes(ext)) {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (ext === '.html' || ext === '.htm') {
      return extractCleanHtmlText(raw).content;
    }
    return normalizeText(raw);
  }

  throw new Error(
    `Format file "${ext || 'tidak dikenal'}" belum didukung. Gunakan PDF, DOCX, TXT, MD, atau CSV.`
  );
}

/**
 * Collects ALL meaningful hyperlinks BEFORE navigation elements are stripped:
 * - links: same-domain HTML sub-pages
 * - docLinks: linked PDF/DOCX/TXT/MD/CSV documents (including wp-content/uploads)
 * - externalLinks: useful external URLs (forms, maps, portals, subdomains)
 */
function extractAllHyperlinks(html, baseUrl) {
  const $ = cheerio.load(html);
  const base = new URL(baseUrl);
  const baseClean = base.toString().replace(/#.*$/, '').replace(/\/+$/, '');
  const seenHtml = new Set();
  const seenDocs = new Set();
  const seenExt = new Set();
  const links = [];
  const docLinks = [];
  const externalLinks = [];

  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') || '').trim();
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    ) {
      return;
    }
    let resolved;
    try {
      resolved = new URL(href, base);
    } catch {
      return;
    }

    if (!['http:', 'https:'].includes(resolved.protocol)) return;
    if (isBlockedInternalHost(resolved.hostname)) return;

    resolved.hash = '';
    const full = resolved.toString().replace(/\/+$/, '');
    if (full === baseClean) return;

    const anchorText = $(el).text().replace(/\s+/g, ' ').trim();
    const fallbackLabel = decodeURIComponent(resolved.pathname)
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/[-_]+/g, ' ') || full;
    const label = (anchorText || fallbackLabel || full).slice(0, 140);
    if (label.length < 2) return;

    // 1. Downloadable document hyperlinks (PDF, DOCX, TXT, MD, CSV — even inside wp-content/uploads!)
    if (DOC_LINK_EXT_RE.test(resolved.pathname)) {
      if (!seenDocs.has(full)) {
        seenDocs.add(full);
        docLinks.push({ title: label, url: full });
      }
      return;
    }

    const sameHost = resolved.hostname.toLowerCase() === base.hostname.toLowerCase();

    // 2. Same-domain HTML sub-pages
    if (sameHost) {
      if (SKIP_LINK_EXT_RE.test(resolved.pathname)) return;
      if (SKIP_LINK_PATH_RE.test(resolved.pathname)) return;
      if (!seenHtml.has(full)) {
        seenHtml.add(full);
        links.push({ title: label, url: full });
      }
      return;
    }

    // 3. Useful external hyperlinks (ignore social icon noise without clear label)
    if (
      !SKIP_LINK_EXT_RE.test(resolved.pathname) &&
      label.length >= 4 &&
      !/^(facebook|instagram|twitter|youtube|tiktok|linkedin|x|whatsapp)$/i.test(label) &&
      !seenExt.has(full)
    ) {
      seenExt.add(full);
      externalLinks.push({ title: label, url: full });
    }
  });

  return {
    links: links.slice(0, 150),
    docLinks: docLinks.slice(0, 30),
    externalLinks: externalLinks.slice(0, 25),
  };
}

function extractLinksFromHtml(html, baseUrl) {
  return extractAllHyperlinks(html, baseUrl).links;
}

/**
 * Downloads & extracts readable text from a direct document URL (PDF, DOCX, TXT, MD, CSV).
 */
async function scrapeDocumentUrl(rawUrl, fallbackTitle = '', { timeoutMs = 15000 } = {}) {
  const parsedUrl = validateAndParseUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const MAX_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

  try {
    const res = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: BROWSER_HEADERS,
    });
    if (!res.ok) {
      throw new Error(`Dokumen merespons HTTP ${res.status}`);
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > MAX_BYTES) {
      throw new Error('Ukuran dokumen tautan melebihi batas 10 MB.');
    }

    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength > MAX_BYTES) {
      throw new Error('Ukuran dokumen tautan melebihi batas 10 MB.');
    }
    const buffer = Buffer.from(arrBuf);

    const finalUrl = res.url || parsedUrl.toString();
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const ext = path.extname(new URL(finalUrl).pathname).toLowerCase();
    const fileName = decodeURIComponent(path.basename(new URL(finalUrl).pathname) || 'dokumen');

    let content = '';
    if (ext === '.pdf' || contentType.includes('application/pdf')) {
      const parsed = await pdfParse(buffer);
      content = normalizeText(parsed.text || '');
    } else if (
      ext === '.docx' ||
      contentType.includes('officedocument.wordprocessingml')
    ) {
      const parsed = await mammoth.extractRawText({ buffer });
      content = normalizeText(parsed.value || '');
    } else if (['.txt', '.md', '.csv'].includes(ext) || contentType.includes('text/plain')) {
      content = normalizeText(buffer.toString('utf8'));
    } else {
      throw new Error('Format file tautan belum didukung untuk ekstraksi otomatis.');
    }

    if (!content || content.length < 25) {
      throw new Error('Dokumen tidak mengandung teks yang dapat dibaca (kemungkinan hasil scan gambar).');
    }

    if (content.length > 60000) content = content.slice(0, 60000);

    const cleanBaseName = fileName.replace(/\.(pdf|docx|txt|md|csv)$/i, '').replace(/[-_]+/g, ' ').trim();
    return {
      url: finalUrl,
      fileName,
      title: String(fallbackTitle || cleanBaseName || fileName).slice(0, 140),
      content,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Discovers published same-domain page URLs from sitemap.xml / wp-sitemap.xml (fast, optional).
 */
async function discoverSitemapUrls(origin, { maxUrls = 60 } = {}) {
  const candidates = [`${origin}/wp-sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/sitemap.xml`];
  const baseHost = new URL(origin).hostname.toLowerCase();
  const discovered = [];
  const seen = new Set();

  async function fetchXmlText(url) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: BROWSER_HEADERS });
      if (!r.ok) return '';
      const txt = await r.text();
      return txt.includes('<loc>') ? txt : '';
    } catch {
      return '';
    } finally {
      clearTimeout(t);
    }
  }

  function extractLocs(xml) {
    return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
  }

  for (const smUrl of candidates) {
    const xml = await fetchXmlText(smUrl);
    if (!xml) continue;
    const locs = extractLocs(xml);
    const childSitemaps = locs.filter((u) => /\.xml(\?|$)/i.test(u)).slice(0, 4);
    const pageUrls = locs.filter((u) => !/\.xml(\?|$)/i.test(u));

    const allPageUrls = [...pageUrls];
    if (childSitemaps.length > 0) {
      // Prioritize page sitemaps (e.g., wp-sitemap-posts-page-1.xml) over tags/authors
      const prioritizedMaps = [...childSitemaps].sort((a, b) => {
        const sA = /page|post/i.test(a) ? 2 : /tax|tag|user|author/i.test(a) ? -1 : 0;
        const sB = /page|post/i.test(b) ? 2 : /tax|tag|user|author/i.test(b) ? -1 : 0;
        return sB - sA;
      });
      const childXmls = await Promise.all(prioritizedMaps.slice(0, 3).map(fetchXmlText));
      for (const cx of childXmls) {
        if (cx) allPageUrls.push(...extractLocs(cx));
      }
    }

    for (const raw of allPageUrls) {
      if (discovered.length >= maxUrls) break;
      try {
        const u = new URL(raw);
        if (u.hostname.toLowerCase() !== baseHost) continue;
        if (SKIP_LINK_EXT_RE.test(u.pathname) || SKIP_LINK_PATH_RE.test(u.pathname)) continue;
        const clean = u.toString().replace(/#.*$/, '').replace(/\/+$/, '');
        if (!seen.has(clean)) {
          seen.add(clean);
          const slugLabel = decodeURIComponent(u.pathname).replace(/[-_/]+/g, ' ').trim() || clean;
          discovered.push({ title: slugLabel.slice(0, 120), url: clean });
        }
      } catch {
        // ignore invalid loc
      }
    }
    if (discovered.length > 0) break;
  }

  return discovered;
}

/**
 * Detects whether a response is gated by an anti-bot / CAPTCHA challenge (never bypass).
 */
function isAntiBotChallenge(html, status = 200) {
  const sample = String(html || '').slice(0, 12000).toLowerCase();
  const hasMarker =
    sample.includes('__cf_chl_opt') ||
    sample.includes('/cdn-cgi/challenge-platform/') ||
    sample.includes('cf-turnstile') ||
    sample.includes('g-recaptcha') ||
    sample.includes('hcaptcha.com') ||
    sample.includes('verify you are human') ||
    (sample.includes('<title>just a moment...</title>') && sample.includes('enable javascript and cookies'));
  if (!hasMarker) return false;
  if ([403, 429, 503].includes(status)) return true;
  const plainLen = sample.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;
  return plainLen < 500;
}

function findLocalBrowserExecutable() {
  const candidates = [
    process.env.SIDA_BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function renderWithHeadlessBrowser(targetUrl, timeoutMs = 15000) {
  const exe = findLocalBrowserExecutable();
  if (!exe) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(
      exe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--virtual-time-budget=5000',
        '--dump-dom',
        targetUrl,
      ],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout || stdout.length < 100) {
          return resolve('');
        }
        return resolve(stdout);
      }
    );
  });
}

function looksLikeJsRenderedShell(html, extractedLen) {
  if (extractedLen >= 400) return false;
  const low = String(html || '').toLowerCase();
  return (
    low.includes('id="root"') ||
    low.includes("id='root'") ||
    low.includes('id="app"') ||
    low.includes('id="__next"') ||
    low.includes('__next_data__') ||
    low.includes('data-reactroot') ||
    low.includes('ng-version') ||
    low.includes('type="module"') ||
    low.includes('please enable javascript')
  );
}

/**
 * Extracts clean title and full readable text from HTML markup without truncating multi-article
 * or div/table-heavy pages.
 */
function extractCleanHtmlText(html) {
  const $ = cheerio.load(html);
  const title =
    $('title').first().text().trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('h1').first().text().trim() ||
    'Halaman Website';

  const metaDesc =
    $('meta[name="description"]').attr('content')?.trim() ||
    $('meta[property="og:description"]').attr('content')?.trim() ||
    '';

  // Extract structured JSON from __NEXT_DATA__ if present before stripping scripts
  let nextDataText = '';
  const nextScript = $('script#__NEXT_DATA__').html();
  if (nextScript && nextScript.length > 20) {
    try {
      const parsedNext = JSON.parse(nextScript);
      const pieces = [];
      const seenNext = new Set();
      const walkNext = (obj, depth = 0) => {
        if (depth > 6 || obj == null || pieces.length > 180) return;
        if (typeof obj === 'string') {
          const clean = obj.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (clean.length >= 12 && !/^https?:\/\//i.test(clean) && !/^[a-z0-9_-]+$/i.test(clean) && !seenNext.has(clean)) {
            seenNext.add(clean);
            pieces.push(clean);
          }
        } else if (Array.isArray(obj)) {
          obj.slice(0, 40).forEach((item) => walkNext(item, depth + 1));
        } else if (typeof obj === 'object') {
          for (const [k, v] of Object.entries(obj)) {
            if (/^(buildId|assetPrefix|scriptLoader|runtimeConfig|__N_|gssp|isFallback)/i.test(k)) continue;
            walkNext(v, depth + 1);
          }
        }
      };
      walkNext(parsedNext?.props?.pageProps || parsedNext);
      nextDataText = pieces.join('\n');
    } catch {
      // ignore invalid Next.js JSON
    }
  }

  // Strip strictly non-readable technical elements and site chrome (preserve headers/footers inside <article>/<main>)
  $('script, style, noscript, iframe, svg, canvas, template, form, .cookie, .popup, .modal, .breadcrumb, .breadcrumbs').remove();
  $('body > header, body > footer, nav, .site-header, .site-footer, #masthead, #colophon').remove();

  function formatTableMarkdown($table) {
    const rows = [];
    $table.find('tr').each((_, tr) => {
      const cells = [];
      $(tr)
        .children('th, td')
        .each((__, cell) => {
          const txt = $(cell).text().replace(/\s+/g, ' ').trim().replace(/\|/g, '/');
          cells.push(txt);
        });
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    });
    if (!rows.length) return '';
    const colCount = Math.max(...rows.map((r) => r.length));
    const md = [];
    rows.forEach((r, idx) => {
      const padded = [...r, ...Array(Math.max(0, colCount - r.length)).fill('')];
      md.push(`| ${padded.join(' | ')} |`);
      if (idx === 0) {
        md.push(`| ${Array(colCount).fill('---').join(' | ')} |`);
      }
    });
    return md.join('\n');
  }

  function collectFullBlocks($root) {
    const seen = new Set();
    const out = [];
    const blockTags = new Set([
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'p', 'li', 'blockquote', 'pre', 'dt', 'dd', 'summary', 'figcaption',
      'table', 'section', 'article', 'div', 'ul', 'ol', 'dl', 'main', 'aside', 'details',
    ]);

    function addLine(line) {
      const clean = String(line || '').trim();
      if (clean.length >= 2 && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }

    function walk($el) {
      if (!$el || !$el.length) return;
      const tag = ($el.prop('tagName') || '').toLowerCase();

      if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
        const txt = $el.text().replace(/\s+/g, ' ').trim();
        if (txt) {
          const prefix = tag === 'h1' ? '# ' : tag === 'h2' ? '## ' : '### ';
          addLine(`${prefix}${txt}`);
        }
        return;
      }

      if (tag === 'table') {
        const md = formatTableMarkdown($el);
        if (md) addLine(md);
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items = [];
        let num = 1;
        $el.children('li').each((_, li) => {
          const liText = $(li).text().replace(/\s+/g, ' ').trim();
          if (liText) {
            items.push(tag === 'ol' ? `${num}. ${liText}` : `- ${liText}`);
            num += 1;
          }
        });
        if (items.length) addLine(items.join('\n'));
        return;
      }

      if (['p', 'blockquote', 'pre', 'dt', 'dd', 'summary', 'figcaption'].includes(tag)) {
        const txt = $el.text().replace(/\s+/g, ' ').trim();
        if (txt) addLine(txt);
        return;
      }

      const children = $el.children();
      const hasNestedBlock = children.toArray().some((ch) => blockTags.has((ch.tagName || '').toLowerCase()));
      if (!hasNestedBlock) {
        const txt = $el.text().replace(/\s+/g, ' ').trim();
        if (txt) addLine(txt);
        return;
      }

      // Walk children in document order, also capturing direct bare text nodes when mixed with blocks
      $el.contents().each((_, node) => {
        if (node.type === 'text') {
          const t = String(node.data || '').replace(/\s+/g, ' ').trim();
          if (t.length >= 4) addLine(t);
        } else if (node.type === 'tag') {
          walk($(node));
        }
      });
    }

    walk($root);
    return out;
  }

  // Prefer <main> or explicit content wrapper if it covers the page, otherwise extract ALL <article> / full <body>
  let lines = [];
  const mainEl = $('main, [role="main"], #main, #content, .site-main').first();
  if (mainEl.length) {
    lines = collectFullBlocks(mainEl);
  } else if ($('article').length >= 1) {
    $('article').each((_, art) => {
      lines.push(...collectFullBlocks($(art)));
    });
  }

  // Compare with cleaned <body>: if chosen root missed significant page sections (< 55% of body text), take full body!
  $('aside, .sidebar, #sidebar, .widget-area').remove();
  const bodyLines = collectFullBlocks($('body'));
  const selectedJoined = lines.join('\n\n');
  const bodyJoined = bodyLines.join('\n\n');

  if (bodyJoined.length > selectedJoined.length * 1.45 || selectedJoined.length < 220) {
    lines = bodyLines;
  }

  let content = normalizeText(
    lines.length > 0 ? lines.join('\n\n') : $('body').text().replace(/\s+/g, ' ')
  );

  if (nextDataText && nextDataText.length > content.length) {
    content = normalizeText(`${content}\n\n${nextDataText}`);
  }

  if (metaDesc && !content.toLowerCase().includes(metaDesc.toLowerCase().slice(0, 40))) {
    content = normalizeText(`${metaDesc}\n\n${content}`);
  }

  // Cap single page extraction at 60,000 chars to support multi-tab/rich websites
  if (content.length > 60000) {
    content = content.slice(0, 60000);
  }

  return { title, content };
}

/**
 * Extracts compact readable lines from an HTML fragment (including flex/div rows like "ONIC 1st" or "Finals MVP Kairi").
 */
function extractReadableFragment(htmlFragment) {
  const $ = cheerio.load(String(htmlFragment || ''));
  $('script, style, noscript, iframe, svg, video, audio, img').remove();

  // Add clean line breaks after block containers so flex/table rows stay grouped on one line
  const lines = [];
  const seen = new Set();

  function walkBlock(el) {
    const $el = $(el);
    const children = $el.children();
    const hasBlockChild = children.toArray().some((ch) => {
      const tag = (ch.tagName || '').toLowerCase();
      return ['div', 'section', 'article', 'ul', 'ol', 'li', 'table', 'tr', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag);
    });

    const className = String($el.attr('class') || '');
    const isRowContainer =
      /\bd-flex\b|\bflex\b|\brow\b|\bitem\b|\brank\b/i.test(className) &&
      $el.text().replace(/\s+/g, ' ').trim().length <= 120;

    if (!hasBlockChild || isRowContainer) {
      const txt = $el.text().replace(/\s+/g, ' ').trim();
      if (txt.length >= 2 && !seen.has(txt)) {
        seen.add(txt);
        lines.push(txt);
      }
      return;
    }

    children.each((_, ch) => walkBlock(ch));
  }

  $('body').children().each((_, ch) => walkBlock(ch));

  if (lines.length === 0) {
    const fallback = $('body').text().replace(/\s+/g, ' ').trim();
    return fallback;
  }
  return normalizeText(lines.join('\n'));
}

/**
 * Extracts text from embedded structured JSON scripts (Next.js __NEXT_DATA__, JSON-LD)
 * AND automatically discovers/fetches same-domain GET AJAX tab loaders (e.g. $.ajax({ url, method: 'GET', data: { key: arg } })).
 */
async function extractDynamicAjaxContent(html, pageUrl, signal) {
  const base = new URL(pageUrl);
  const $ = cheerio.load(html);
  const sections = [];

  // 1. Check JSON-LD structured data if informative
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text() || '{}');
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item?.description && String(item.description).length >= 30) {
          sections.push(`${item.name || item.headline || ''}\n${item.description}`.trim());
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  });

  // 2. Discover inline same-domain GET AJAX tab/data loaders
  const inlineScripts = [];
  $('script:not([src])').each((_, el) => {
    const code = $(el).html() || '';
    if (code.length > 30) inlineScripts.push(code);
  });

  const combinedScripts = inlineScripts.join('\n');
  const endpointsToFetch = [];
  const seenUrls = new Set();

  // Pattern A: function fnName(argName) { ... $.ajax({ url: "...", method/type: "GET", data: { paramKey: argName } }) ... }
  const fnAjaxRe =
    /function\s+([a-zA-Z0-9_$]+)\s*\(\s*([a-zA-Z0-9_$]+)\s*\)\s*\{[\s\S]{0,1200}?\$\.ajax\s*\(\s*\{([\s\S]{0,600}?)\}\s*\)/g;
  let match;
  while ((match = fnAjaxRe.exec(combinedScripts)) !== null) {
    const [, fnName, argName, ajaxBody] = match;
    const urlMatch = ajaxBody.match(/url\s*:\s*["'`]([^"'`]+)["'`]/i);
    if (!urlMatch) continue;
    const methodMatch = ajaxBody.match(/(?:method|type)\s*:\s*["'`]([^"'`]+)["'`]/i);
    const method = (methodMatch ? methodMatch[1] : 'GET').toUpperCase();
    if (method !== 'GET') continue;

    let endpoint;
    try {
      endpoint = new URL(urlMatch[1], base);
    } catch {
      continue;
    }
    if (endpoint.hostname.toLowerCase() !== base.hostname.toLowerCase()) continue;
    if (isBlockedInternalHost(endpoint.hostname)) continue;

    // Extract parameter name mapped to argName
    const paramMatch = ajaxBody.match(
      new RegExp(`([a-zA-Z0-9_]+)\\s*:\\s*${argName}\\b`)
    );
    const paramKey = paramMatch ? paramMatch[1] : argName;

    // Find all literal values passed to fnName('val') / fnName("val") / fnName(16) in HTML
    const callRe = new RegExp(
      `\\b${fnName}\\s*\\(\\s*["']?([a-zA-Z0-9_-]{1,32})["']?\\s*\\)`,
      'g'
    );
    const argValues = [];
    const seenArgs = new Set();
    let cMatch;
    while ((cMatch = callRe.exec(html)) !== null) {
      const val = cMatch[1];
      if (!seenArgs.has(val)) {
        seenArgs.add(val);
        argValues.push(val);
      }
      if (argValues.length >= 18) break;
    }

    for (const val of argValues) {
      const target = new URL(endpoint.toString());
      target.searchParams.set(paramKey, val);
      const uStr = target.toString();
      if (!seenUrls.has(uStr)) {
        seenUrls.add(uStr);
        endpointsToFetch.push(uStr);
      }
    }
  }

  // Pattern B: Direct same-domain fetch('/api/...') or $.get('/api/...') with no dynamic vars
  const directGetRe =
    /(?:\$\.get|fetch)\s*\(\s*["'`]((?:https?:\/\/[^"'`]+|\/[^"'`]+))["'`]\s*[,)]/g;
  while ((match = directGetRe.exec(combinedScripts)) !== null) {
    if (endpointsToFetch.length >= 20) break;
    try {
      const target = new URL(match[1], base);
      if (target.hostname.toLowerCase() !== base.hostname.toLowerCase()) continue;
      if (isBlockedInternalHost(target.hostname)) continue;
      if (SKIP_LINK_EXT_RE.test(target.pathname)) continue;
      const uStr = target.toString();
      if (!seenUrls.has(uStr)) {
        seenUrls.add(uStr);
        endpointsToFetch.push(uStr);
      }
    } catch {
      // ignore invalid relative URL
    }
  }

  if (endpointsToFetch.length > 0) {
    // Fetch discovered same-domain AJAX endpoints in small parallel batches
    const BATCH = 5;
    for (let i = 0; i < endpointsToFetch.length; i += BATCH) {
      const slice = endpointsToFetch.slice(i, i + BATCH);
      const results = await Promise.all(
        slice.map(async (u) => {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 6000);
          try {
            const r = await fetch(u, {
              signal: signal?.aborted ? signal : ctrl.signal,
              headers: {
                ...BROWSER_HEADERS,
                'X-Requested-With': 'XMLHttpRequest',
                Referer: pageUrl,
              },
            });
            if (!r.ok) return '';
            const ctype = (r.headers.get('content-type') || '').toLowerCase();
            const raw = await r.text();
            if (ctype.includes('json') || raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
              try {
                const parsed = JSON.parse(raw);
                const pieces = [];
                const collectFromObj = (obj, depth = 0) => {
                  if (depth > 3 || obj == null) return;
                  if (typeof obj === 'string') {
                    if (/<[a-z][\s\S]*>/i.test(obj)) {
                      const clean = extractReadableFragment(obj);
                      if (clean.length >= 10) pieces.push(clean);
                    } else if (obj.length >= 3 && !/^https?:\/\//i.test(obj)) {
                      pieces.push(obj);
                    }
                  } else if (Array.isArray(obj)) {
                    obj.slice(0, 30).forEach((it) => collectFromObj(it, depth + 1));
                  } else if (typeof obj === 'object') {
                    for (const [k, v] of Object.entries(obj)) {
                      if (/video|image|banner|avatar|logo|icon|thumb|token|status/i.test(k)) continue;
                      collectFromObj(v, depth + 1);
                    }
                  }
                };
                collectFromObj(parsed);
                return pieces.join('\n');
              } catch {
                return extractReadableFragment(raw);
              }
            }
            return extractReadableFragment(raw);
          } catch {
            return '';
          } finally {
            clearTimeout(t);
          }
        })
      );

      for (const txt of results) {
        if (txt && txt.trim().length >= 15) {
          sections.push(txt.trim());
        }
      }
    }
  }

  return normalizeText(sections.join('\n\n'));
}

/**
 * WordPress REST API fallback when a site's HTML is JS-rendered or thin.
 */
async function tryFetchWordPressFallback(origin, signal) {
  try {
    const [pagesRes, postsRes] = await Promise.all([
      fetch(`${origin}/wp-json/wp/v2/pages?per_page=5`, {
        signal,
        headers: BROWSER_HEADERS,
      }).catch(() => null),
      fetch(`${origin}/wp-json/wp/v2/posts?per_page=5`, {
        signal,
        headers: BROWSER_HEADERS,
      }).catch(() => null),
    ]);

    const sections = [];
    const links = [];

    for (const r of [pagesRes, postsRes]) {
      if (!r || !r.ok) continue;
      const items = await r.json().catch(() => null);
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const t = cheerio.load(item?.title?.rendered || '').text().trim();
        const body = cheerio.load(item?.content?.rendered || item?.excerpt?.rendered || '').text().replace(/\s+/g, ' ').trim();
        if (t && body) {
          sections.push(`${t}\n${body.slice(0, 1200)}`);
        }
        if (item?.link && t) {
          links.push({ title: t, url: String(item.link).replace(/\/+$/, '') });
        }
      }
    }

    if (sections.length > 0) {
      return { content: normalizeText(sections.join('\n\n')), links };
    }
  } catch {
    // ignore fallback errors
  }
  return null;
}

/**
 * Fetches a remote website URL and extracts clean readable text + internal same-domain links.
 */
async function scrapeUrl(rawUrl, { timeoutMs = 25000 } = {}) {
  const parsedUrl = validateAndParseUrl(rawUrl);

  // If the URL itself points directly to a PDF/DOCX/TXT/CSV document, extract it directly!
  if (DOC_LINK_EXT_RE.test(parsedUrl.pathname)) {
    const doc = await scrapeDocumentUrl(parsedUrl.toString(), '', { timeoutMs });
    return {
      url: doc.url,
      title: doc.title,
      content: doc.content,
      links: [],
      docLinks: [],
      externalLinks: [],
      isDocument: true,
      fileName: doc.fileName,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: BROWSER_HEADERS,
    });

    const finalUrl = res.url || parsedUrl.toString();
    const contentType = (res.headers.get('content-type') || '').toLowerCase();

    // Handle direct PDF/DOCX served without extension in URL path
    if (
      contentType.includes('application/pdf') ||
      contentType.includes('officedocument.wordprocessingml')
    ) {
      const doc = await scrapeDocumentUrl(finalUrl, '', { timeoutMs });
      return {
        url: doc.url,
        title: doc.title,
        content: doc.content,
        links: [],
        docLinks: [],
        externalLinks: [],
        isDocument: true,
        fileName: doc.fileName,
      };
    }

    const body = await res.text();

    if (isAntiBotChallenge(body, res.status)) {
      throw new Error(
        'Situs tujuan dilindungi verifikasi anti-bot/CAPTCHA sehingga tidak dapat diambil otomatis.'
      );
    }

    if (!res.ok) {
      throw new Error(`Website merespons dengan status HTTP ${res.status}`);
    }

    if (contentType.includes('text/plain') || contentType.includes('application/json')) {
      return {
        url: finalUrl,
        title: parsedUrl.hostname + parsedUrl.pathname,
        content: normalizeText(body).slice(0, 60000),
        links: [],
        docLinks: [],
        externalLinks: [],
      };
    }

    let effectiveHtml = body;
    let { links, docLinks, externalLinks } = extractAllHyperlinks(effectiveHtml, finalUrl);
    let extracted = extractCleanHtmlText(effectiveHtml);

    // Also inspect dynamic inline AJAX tab/data loaders (e.g., interactive season/service tabs)
    let dynamicContent = '';
    try {
      dynamicContent = await extractDynamicAjaxContent(effectiveHtml, finalUrl, controller.signal);
    } catch {
      dynamicContent = '';
    }

    // Preserve important hyperlink references (external forms/maps/portals & linked docs) in searchable text
    const importantRefs = [];
    for (const d of docLinks.slice(0, 15)) {
      importantRefs.push(`- Dokumen ${d.title}: ${d.url}`);
    }
    for (const ext of externalLinks.slice(0, 12)) {
      importantRefs.push(`- ${ext.title}: ${ext.url}`);
    }
    const refBlock =
      importantRefs.length > 0
        ? `Tautan & Dokumen Terkait pada Halaman Ini:\n${importantRefs.join('\n')}`
        : '';

    let combinedContent = normalizeText(
      [extracted.content, dynamicContent, refBlock].filter(Boolean).join('\n\n')
    );

    // If page looks like a client-rendered JS SPA shell (not anti-bot), render full DOM once via headless browser
    if (looksLikeJsRenderedShell(effectiveHtml, combinedContent.length)) {
      const renderedDom = await renderWithHeadlessBrowser(finalUrl, 15000);
      if (renderedDom && !isAntiBotChallenge(renderedDom, 200)) {
        const renderedHyperlinks = extractAllHyperlinks(renderedDom, finalUrl);
        const renderedExtracted = extractCleanHtmlText(renderedDom);
        if (renderedExtracted.content.length > combinedContent.length) {
          extracted = renderedExtracted;
          combinedContent = renderedExtracted.content;
          if (renderedHyperlinks.links.length > links.length) {
            links = renderedHyperlinks.links;
          }
          if (renderedHyperlinks.docLinks.length > docLinks.length) {
            docLinks = renderedHyperlinks.docLinks;
          }
          if (renderedHyperlinks.externalLinks.length > externalLinks.length) {
            externalLinks = renderedHyperlinks.externalLinks;
          }
        }
      }
    }

    if (!combinedContent || combinedContent.length < 40) {
      const wpFallback = await tryFetchWordPressFallback(parsedUrl.origin, controller.signal);
      if (wpFallback && wpFallback.content.length >= 40) {
        return {
          url: finalUrl,
          title: extracted.title || parsedUrl.hostname,
          content: wpFallback.content,
          links: wpFallback.links.length ? wpFallback.links : links,
          docLinks,
          externalLinks,
        };
      }
      throw new Error(
        'Konten teks tidak berhasil diekstrak dari halaman tersebut (kemungkinan memerlukan JavaScript penuh atau dilindungi firewall).'
      );
    }

    if (combinedContent.length > 60000) {
      combinedContent = combinedContent.slice(0, 60000);
    }

    return {
      url: finalUrl,
      title: extracted.title,
      content: combinedContent,
      links,
      docLinks,
      externalLinks,
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Waktu koneksi ke URL habis (timeout ${Math.round(timeoutMs / 1000)} detik).`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function rankLinkPriority(link) {
  return (
    (PRIORITY_PATH_RE.test(link.url) || PRIORITY_PATH_RE.test(link.title) ? 3 : 0) +
    (link.title.length >= 4 && link.title.length <= 65 ? 1 : 0)
  );
}

/**
 * Full BFS Multi-Level Hyperlink Crawler (Depth 0 -> Depth 1 -> Depth 2 + Sitemap + Linked PDF/DOCX).
 */
async function crawlWebsitePages(
  rawUrl,
  { maxPages = 15, includeDocs = true, maxDocs = 8 } = {}
) {
  const pageLimit = Math.max(1, Math.min(Number(maxPages) || 1, 50));
  const docLimit = includeDocs ? Math.max(0, Math.min(Number(maxDocs) || 8, 12)) : 0;

  const rootPage = await scrapeUrl(rawUrl);
  const rootCanonical = (rootPage.url || normalizeUrlInput(rawUrl)).replace(/\/+$/, '');
  const visitedPages = new Set([rootCanonical.toLowerCase()]);
  const pages = [rootPage];

  const discoveredDocMap = new Map();
  for (const d of rootPage.docLinks || []) {
    discoveredDocMap.set(d.url.toLowerCase(), d);
  }

  const allLinkUrls = new Set((rootPage.links || []).map((l) => l.url.toLowerCase()));

  if (pageLimit > 1 && !rootPage.isDocument) {
    // Queue items: { url, title, depth }
    const queue = [];
    const enqueued = new Set([rootCanonical.toLowerCase()]);

    const enqueueLinks = (linkList, depth) => {
      const sorted = [...(linkList || [])].sort(
        (a, b) => rankLinkPriority(b) - rankLinkPriority(a)
      );
      for (const lk of sorted) {
        const key = String(lk.url || '').replace(/\/+$/, '').toLowerCase();
        if (!key || enqueued.has(key) || visitedPages.has(key)) continue;
        enqueued.add(key);
        allLinkUrls.add(key);
        queue.push({ url: lk.url, title: lk.title, depth });
      }
    };

    enqueueLinks(rootPage.links || [], 1);

    // Also discover pages from sitemap.xml / wp-sitemap.xml so hidden sub-pages aren't missed
    try {
      const origin = new URL(rootCanonical).origin;
      const sitemapLinks = await discoverSitemapUrls(origin, { maxUrls: pageLimit * 2 });
      enqueueLinks(sitemapLinks, 1);
    } catch {
      // ignore sitemap errors
    }

    const CONCURRENCY = 4;
    while (queue.length > 0 && pages.length < pageLimit) {
      const remaining = pageLimit - pages.length;
      const batch = queue.splice(0, Math.min(CONCURRENCY, remaining + 2));

      const fetched = await Promise.all(
        batch.map(async (item) => {
          const key = item.url.replace(/\/+$/, '').toLowerCase();
          if (visitedPages.has(key)) return null;
          visitedPages.add(key);
          try {
            const sub = await scrapeUrl(item.url, { timeoutMs: 12000 });
            return { item, sub };
          } catch {
            return null;
          }
        })
      );

      for (const entry of fetched) {
        if (!entry || pages.length >= pageLimit) continue;
        const { item, sub } = entry;
        if (sub.content && sub.content.length >= 45) {
          pages.push({
            ...sub,
            title:
              sub.title && sub.title !== 'Halaman Website'
                ? sub.title
                : item.title,
          });
        }
        // Collect linked PDF/DOCX discovered on this sub-page
        for (const d of sub.docLinks || []) {
          const dk = d.url.toLowerCase();
          if (!discoveredDocMap.has(dk)) discoveredDocMap.set(dk, d);
        }
        // BFS Depth 2: follow links discovered inside Depth 1 pages!
        if (item.depth < 2 && pages.length < pageLimit) {
          enqueueLinks(sub.links || [], item.depth + 1);
        }
      }
    }
  }

  // Extract linked PDF / DOCX / TXT / CSV documents discovered across crawled pages
  const docs = [];
  if (docLimit > 0 && discoveredDocMap.size > 0) {
    const docCandidates = [...discoveredDocMap.values()].slice(0, docLimit + 4);
    const DOC_BATCH = 3;
    for (let i = 0; i < docCandidates.length && docs.length < docLimit; i += DOC_BATCH) {
      const slice = docCandidates.slice(i, i + DOC_BATCH);
      const parsedDocs = await Promise.all(
        slice.map(async (d) => {
          try {
            return await scrapeDocumentUrl(d.url, d.title, { timeoutMs: 12000 });
          } catch {
            return null;
          }
        })
      );
      for (const pd of parsedDocs) {
        if (pd && docs.length < docLimit) {
          docs.push(pd);
        }
      }
    }
  }

  return {
    pages,
    docs,
    totalLinksDiscovered: allLinkUrls.size,
  };
}

/**
 * Extracts explicit URLs typed by a user inside a chat message.
 */
function extractUrlsFromText(text) {
  const raw = String(text || '');
  const matches = raw.match(/(?:https?:\/\/|www\.)[^\s<>"'`]+/gi) || [];
  const cleaned = [];
  const seen = new Set();
  for (const m of matches) {
    const u = normalizeUrlInput(m);
    if (u && !seen.has(u)) {
      seen.add(u);
      cleaned.push(u);
    }
  }
  return cleaned;
}

/**
 * Scores a chunk/text against query tokens (lightweight BM25-like relevance for live-fetched pages).
 */
function scoreTextAgainstTokens(text, title, queryTokens) {
  if (!queryTokens.length) return 0;
  const hay = `${title || ''} ${text || ''}`.toLowerCase();
  const titleLower = String(title || '').toLowerCase();
  let matched = 0;
  let titleHits = 0;

  for (const t of queryTokens) {
    if (hay.includes(t)) {
      matched += 1;
      if (titleLower.includes(t)) titleHits += 1;
    } else if (t.length >= 4) {
      // Lightweight prefix match for Indonesian affixes
      const stem = t.slice(0, Math.max(4, t.length - 2));
      if (hay.includes(stem)) matched += 0.65;
    }
  }

  if (matched === 0) return 0;
  const coverage = Math.min(1, matched / queryTokens.length);
  const titleBonus = titleHits > 0 ? 0.25 * (titleHits / queryTokens.length) : 0;
  return Number((coverage + titleBonus).toFixed(3));
}

/**
 * Tries WordPress REST search or standard ?s= search on a registered website origin
 * to discover sub-pages that match the user's question in real time.
 */
async function discoverLiveMatchingLinksOnOrigin(origin, query, queryTokens) {
  const found = [];
  const seen = new Set();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    // 1. WordPress standard REST search (fast JSON, used by most Pemda/OPD portals)
    const searchPhrase = queryTokens.slice(0, 4).join(' ') || query;
    const wpUrl = `${origin}/wp-json/wp/v2/search?search=${encodeURIComponent(
      searchPhrase
    )}&per_page=4`;
    const wpRes = await fetch(wpUrl, {
      signal: controller.signal,
      headers: BROWSER_HEADERS,
    }).catch(() => null);

    if (wpRes && wpRes.ok) {
      const items = await wpRes.json().catch(() => null);
      if (Array.isArray(items)) {
        for (const it of items) {
          if (it?.url) {
            const clean = String(it.url).replace(/\/+$/, '');
            if (!seen.has(clean)) {
              seen.add(clean);
              found.push({
                title: String(it.title || clean),
                url: clean,
                score: 1.2 + scoreTextAgainstTokens(clean, it.title, queryTokens),
              });
            }
          }
        }
      }
    }

    // 2. Fallback: HTML site search (/?s=keyword) if WordPress REST didn't yield links
    if (found.length === 0) {
      const htmlSearchUrl = `${origin}/?s=${encodeURIComponent(searchPhrase)}`;
      const sRes = await fetch(htmlSearchUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: BROWSER_HEADERS,
      }).catch(() => null);
      if (sRes && sRes.ok) {
        const html = await sRes.text();
        const links = extractLinksFromHtml(html, sRes.url || origin);
        for (const lk of links) {
          const sc = scoreTextAgainstTokens(lk.url, lk.title, queryTokens);
          if (sc >= 0.35 && !seen.has(lk.url)) {
            seen.add(lk.url);
            found.push({ title: lk.title, url: lk.url, score: sc + 0.3 });
          }
        }
      }
    }
  } catch {
    // Silent graceful fallback
  } finally {
    clearTimeout(timer);
  }

  return found;
}

/**
 * Live URL Search & Reader:
 * When an agent has registered Website URLs, finds the sub-page URL(s) most relevant
 * to the citizen's question, opens them live, extracts matching passages, and returns RAG chunks!
 */
async function liveSearchAgentUrls(db, agentId, query) {
  const urlSources = db
    .prepare(
      `SELECT id, title, source_url, links_json
       FROM knowledge_sources
       WHERE agent_id = ? AND type = 'url' AND source_url IS NOT NULL`
    )
    .all(agentId)
    .map((r) => ({ ...r }));

  if (!urlSources.length) return [];

  const queryTokens = [...new Set(tokenize(query))];
  if (!queryTokens.length) return [];

  const candidateMap = new Map();
  const origins = new Set();

  for (const src of urlSources) {
    try {
      const parsed = new URL(normalizeUrlInput(src.source_url));
      if (isBlockedInternalHost(parsed.hostname)) continue;
      origins.add(parsed.origin);

      // Score the registered URL itself (in case live content was updated)
      const rootClean = parsed.toString().replace(/\/+$/, '');
      const rootScore = scoreTextAgainstTokens(rootClean, src.title, queryTokens);
      if (rootScore >= 0.35) {
        candidateMap.set(rootClean, {
          title: src.title,
          url: rootClean,
          score: rootScore,
          sourceId: src.id,
        });
      }

      // Score all discovered internal sub-links stored on this URL source
      let storedLinks = [];
      try {
        storedLinks = JSON.parse(src.links_json || '[]');
      } catch {
        storedLinks = [];
      }
      for (const lk of storedLinks) {
        if (!lk?.url) continue;
        const sc = scoreTextAgainstTokens(lk.url, lk.title, queryTokens);
        if (sc >= 0.3) {
          const prev = candidateMap.get(lk.url);
          if (!prev || sc > prev.score) {
            candidateMap.set(lk.url, {
              title: lk.title,
              url: lk.url,
              score: sc + 0.25,
              sourceId: src.id,
            });
          }
        }
      }
    } catch {
      // ignore invalid stored URL
    }
  }

  // Also query live site search on up to 2 registered website origins
  const originList = [...origins].slice(0, 2);
  const liveDiscoveredBatches = await Promise.all(
    originList.map((orig) => discoverLiveMatchingLinksOnOrigin(orig, query, queryTokens))
  );
  for (const batch of liveDiscoveredBatches) {
    for (const item of batch) {
      const prev = candidateMap.get(item.url);
      if (!prev || item.score > prev.score) {
        candidateMap.set(item.url, {
          title: item.title,
          url: item.url,
          score: item.score,
          sourceId: urlSources[0].id,
        });
      }
    }
  }

  // Pick top 2 matching candidate URLs to open live
  const topCandidates = [...candidateMap.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  if (!topCandidates.length) return [];

  const liveChunks = [];
  await Promise.all(
    topCandidates.map(async (cand) => {
      try {
        const page = await scrapeUrl(cand.url, { timeoutMs: 8000 });
        const pageChunks = chunkText(page.content);
        const scoredChunks = pageChunks
          .map((cText, idx) => {
            const rel = scoreTextAgainstTokens(cText, page.title, queryTokens);
            return { cText, idx, rel };
          })
          .filter((x) => x.rel >= 0.25)
          .sort((a, b) => b.rel - a.rel)
          .slice(0, 2);

        // If the page URL itself matched strongly (e.g., /profil) even with few overlapping words, include top chunk
        if (scoredChunks.length === 0 && cand.score >= 0.6 && pageChunks.length > 0) {
          scoredChunks.push({ cText: pageChunks[0], idx: 0, rel: 0.55 });
        }

        for (const sc of scoredChunks) {
          liveChunks.push({
            chunk_id: `live-${crypto.randomUUID().slice(0, 8)}`,
            source_id: cand.sourceId,
            source_title: `${page.title} (Live Web)`,
            source_type: 'url',
            source_url: page.url || cand.url,
            content: sc.cText,
            score: Number((sc.rel * 2.2).toFixed(3)),
            confidence: Math.min(0.95, Number(Math.max(0.55, sc.rel * 0.85).toFixed(2))),
            liveFetched: true,
          });
        }
      } catch {
        // Graceful skip if a live URL is slow or unreachable
      }
    })
  );

  return liveChunks.sort((a, b) => b.score - a.score).slice(0, 3);
}

/**
 * Direct Live URL Reader when a user pastes a URL directly into their chat message.
 */
async function readDirectUrlsInQuery(query) {
  const urls = extractUrlsFromText(query);
  if (!urls.length) return [];

  const queryWithoutUrl = String(query || '')
    .replace(/(?:https?:\/\/|www\.)[^\s<>"'`]+/gi, ' ')
    .trim();
  const queryTokens = [...new Set(tokenize(queryWithoutUrl))];

  const liveChunks = [];
  for (const u of urls.slice(0, 2)) {
    try {
      const page = await scrapeUrl(u, { timeoutMs: 10000 });
      const pageChunks = chunkText(page.content);
      let picked = [];
      if (queryTokens.length > 0) {
        picked = pageChunks
          .map((cText, idx) => ({
            cText,
            idx,
            rel: scoreTextAgainstTokens(cText, page.title, queryTokens),
          }))
          .sort((a, b) => b.rel - a.rel || a.idx - b.idx)
          .slice(0, 8);
      } else {
        picked = pageChunks.slice(0, 8).map((cText) => ({ cText, rel: 0.9 }));
      }

      for (const p of picked) {
        liveChunks.push({
          chunk_id: `direct-${crypto.randomUUID().slice(0, 8)}`,
          source_id: 'direct-url',
          source_title: `${page.title} (Dibuka Langsung)`,
          source_type: 'url',
          source_url: page.url || u,
          content: p.cText,
          score: Number((Math.max(0.75, p.rel) * 2.5).toFixed(3)),
          confidence: Math.min(0.96, Number(Math.max(0.78, p.rel).toFixed(2))),
          liveFetched: true,
        });
      }
    } catch (err) {
      // Return a clear diagnostic note if the user explicitly asked to open an unreachable URL
      liveChunks.push({
        chunk_id: `direct-err-${crypto.randomUUID().slice(0, 8)}`,
        source_id: 'direct-url',
        source_title: `Gagal Membuka URL`,
        source_type: 'url',
        source_url: u,
        content: `Sistem tidak dapat membuka URL ${u}: ${err.message}`,
        score: 0.4,
        confidence: 0.4,
        liveFetched: true,
        fetchError: true,
      });
    }
  }
  return liveChunks;
}

module.exports = {
  normalizeUrlInput,
  extractTextFromFile,
  extractCleanHtmlText,
  extractAllHyperlinks,
  extractLinksFromHtml,
  scrapeDocumentUrl,
  discoverSitemapUrls,
  scrapeUrl,
  crawlWebsitePages,
  extractUrlsFromText,
  liveSearchAgentUrls,
  readDirectUrlsInQuery,
};
