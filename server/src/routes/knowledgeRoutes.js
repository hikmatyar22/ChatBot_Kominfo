const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { db, UPLOAD_DIR, indexKnowledgeSource } = require('../db');
const { requireAuth, requireAgentAccess } = require('../auth');
const {
  extractTextFromFile,
  scrapeUrl,
  crawlWebsitePages,
  normalizeUrlInput,
} = require('../rag/parser');
const { chunkText, tokenize } = require('../rag/chunker');
const crypto = require('crypto');

const router = express.Router();

const ALLOWED_UPLOAD_EXTS = new Set(['.pdf', '.docx', '.txt', '.md', '.csv', '.html', '.htm']);

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
});

function handleSingleUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Ukuran file melebihi batas maksimal 15 MB.' });
    }
    return res.status(400).json({ error: err.message || 'Gagal mengunggah file dokumen.' });
  });
}

router.get('/:agentId/knowledge', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const agent = req.targetAgent;

  const sources = db
    .prepare(
      `SELECT id, agent_id, type, title, source_url, file_name,
              substr(raw_content, 1, 450) AS preview,
              raw_content, links_json, status, chunk_count, char_count, created_at, updated_at
       FROM knowledge_sources
       WHERE agent_id = ?
       ORDER BY created_at DESC`
    )
    .all(agent.id)
    .map((r) => {
      let linkCount = 0;
      try {
        const parsedLinks = JSON.parse(r.links_json || '[]');
        linkCount = Array.isArray(parsedLinks) ? parsedLinks.length : 0;
      } catch {
        linkCount = 0;
      }
      const out = { ...r, link_count: linkCount };
      delete out.links_json;
      return out;
    });

  return res.json({ sources });
});

// 1. Add Website URL (Deep Multi-Level Hyperlink Crawl + Sitemap + Linked PDF/DOCX Extraction)
router.post('/:agentId/knowledge/url', requireAuth, requireAgentAccess('agentId'), async (req, res) => {
  const agent = req.targetAgent;

  const {
    url,
    title,
    crawlSubpages = true,
    maxPages = 25,
    includeDocs = true,
  } = req.body || {};
  const cleanUrl = normalizeUrlInput(url);
  if (!cleanUrl) {
    return res.status(400).json({ error: 'URL website wajib diisi.' });
  }

  const effectiveMaxPages = crawlSubpages
    ? Math.max(2, Math.min(Number(maxPages) || 25, 50))
    : 1;

  // Prevent duplicate single-page URL (for deep crawls, allow discovering new sub-pages & skipping already indexed ones)
  const duplicateRoot = db
    .prepare(
      `SELECT id, title FROM knowledge_sources
       WHERE agent_id = ? AND type = 'url' AND lower(rtrim(source_url, '/')) = lower(rtrim(?, '/'))`
    )
    .get(agent.id, cleanUrl);
  if (duplicateRoot && effectiveMaxPages === 1 && !includeDocs) {
    return res.status(409).json({
      error: `URL tersebut sudah terdaftar ("${duplicateRoot.title}"). Gunakan tombol perbarui ulang (refresh) untuk menyinkronkan konten terbarunya.`,
    });
  }

  try {
    const crawlResult = await crawlWebsitePages(cleanUrl, {
      maxPages: effectiveMaxPages,
      includeDocs: Boolean(includeDocs),
      maxDocs: effectiveMaxPages > 1 ? 8 : 5,
    });

    const createdPages = [];
    const createdDocs = [];

    for (let i = 0; i < crawlResult.pages.length; i++) {
      const p = crawlResult.pages[i];
      const pageUrl = (p.url || cleanUrl).replace(/\/+$/, '');
      const dup = db
        .prepare(
          `SELECT id FROM knowledge_sources
           WHERE agent_id = ? AND lower(rtrim(COALESCE(source_url, ''), '/')) = lower(rtrim(?, '/'))`
        )
        .get(agent.id, pageUrl);
      if (dup) continue;

      const finalTitle =
        i === 0 && String(title || '').trim()
          ? String(title).trim()
          : p.title || pageUrl;

      const indexed = indexKnowledgeSource({
        agentId: agent.id,
        type: p.isDocument ? 'file' : 'url',
        title: finalTitle,
        sourceUrl: pageUrl,
        fileName: p.fileName || null,
        rawContent: p.content,
        links: p.links || [],
      });

      const source = db
        .prepare('SELECT * FROM knowledge_sources WHERE id = ?')
        .get(indexed.id);
      if (source) createdPages.push({ ...source });
    }

    for (const d of crawlResult.docs || []) {
      const docUrl = (d.url || '').replace(/\/+$/, '');
      if (!docUrl) continue;
      const dupDoc = db
        .prepare(
          `SELECT id FROM knowledge_sources
           WHERE agent_id = ? AND lower(rtrim(COALESCE(source_url, ''), '/')) = lower(rtrim(?, '/'))`
        )
        .get(agent.id, docUrl);
      if (dupDoc) continue;

      const indexed = indexKnowledgeSource({
        agentId: agent.id,
        type: 'file',
        title: d.title || d.fileName || docUrl,
        sourceUrl: docUrl,
        fileName: d.fileName || null,
        rawContent: d.content,
        links: [],
      });

      const source = db
        .prepare('SELECT * FROM knowledge_sources WHERE id = ?')
        .get(indexed.id);
      if (source) createdDocs.push({ ...source });
    }

    const allCreated = [...createdPages, ...createdDocs];
    if (allCreated.length === 0 && duplicateRoot) {
      return res.status(409).json({
        error: `URL tersebut beserta seluruh tautannya sudah terdaftar ("${duplicateRoot.title}"). Gunakan tombol Perbarui Semua URL untuk menyinkronkan ulang.`,
      });
    }

    return res.status(201).json({
      source: allCreated[0],
      sources: allCreated,
      crawledCount: createdPages.length,
      crawledDocsCount: createdDocs.length,
      discoveredLinksCount: crawlResult.totalLinksDiscovered || 0,
    });
  } catch (err) {
    return res.status(400).json({
      error: `Gagal mengambil konten dari URL: ${err.message}`,
    });
  }
});

// 2. Upload Document (PDF, DOCX, TXT, MD, CSV)
router.post('/:agentId/knowledge/upload', requireAuth, requireAgentAccess('agentId'), handleSingleUpload, async (req, res) => {
  const agent = req.targetAgent;

  if (!req.file) {
    return res.status(400).json({ error: 'File dokumen belum dipilih.' });
  }

  const ext = path.extname(req.file.originalname || '').toLowerCase();
  if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
    try {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(400).json({
      error: 'Format file tidak didukung. Gunakan PDF, DOCX, TXT, MD, CSV, atau HTML.',
    });
  }

  try {
    const extracted = await extractTextFromFile(req.file.path, req.file.originalname);
    if (!extracted || extracted.length < 15) {
      throw new Error('Dokumen tidak mengandung teks yang dapat dibaca (pastikan PDF bukan hasil scan gambar murni).');
    }

    const finalTitle =
      String(req.body.title || '').trim() ||
      path.basename(req.file.originalname, path.extname(req.file.originalname));

    const indexed = indexKnowledgeSource({
      agentId: agent.id,
      type: 'file',
      title: finalTitle,
      fileName: req.file.originalname,
      rawContent: extracted,
    });

    const source = db
      .prepare('SELECT * FROM knowledge_sources WHERE id = ?')
      .get(indexed.id);

    return res.status(201).json({ source: { ...source } });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  } finally {
    // Clean up temporary uploaded file after extracting text to DB
    try {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    } catch {
      // ignore cleanup error
    }
  }
});

// 3. Add FAQ (Q&A Pair)
router.post('/:agentId/knowledge/faq', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const agent = req.targetAgent;

  const { question, answer, title } = req.body || {};
  if (!question || !answer) {
    return res.status(400).json({ error: 'Pertanyaan dan jawaban FAQ wajib diisi.' });
  }

  const finalTitle = String(title || '').trim() || `FAQ: ${String(question).trim().slice(0, 90)}`;
  const rawContent = `Pertanyaan: ${String(question).trim()}\nJawaban: ${String(answer).trim()}`;

  const indexed = indexKnowledgeSource({
    agentId: agent.id,
    type: 'faq',
    title: finalTitle,
    rawContent,
  });

  const source = db
    .prepare('SELECT * FROM knowledge_sources WHERE id = ?')
    .get(indexed.id);

  return res.status(201).json({ source: { ...source } });
});

// 4. Add Manual Text / SOP
router.post('/:agentId/knowledge/text', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const agent = req.targetAgent;

  const { title, content, sourceUrl } = req.body || {};
  if (!title || !content || String(content).trim().length < 15) {
    return res.status(400).json({ error: 'Judul dan isi teks (min. 15 karakter) wajib diisi.' });
  }

  const indexed = indexKnowledgeSource({
    agentId: agent.id,
    type: 'text',
    title: String(title).trim(),
    sourceUrl: sourceUrl ? String(sourceUrl).trim() : null,
    rawContent: String(content).trim(),
  });

  const source = db
    .prepare('SELECT * FROM knowledge_sources WHERE id = ?')
    .get(indexed.id);

  return res.status(201).json({ source: { ...source } });
});

// 5. Edit Knowledge Source (FAQ, Text/SOP, or Title/Content) & Auto Re-index RAG Chunks
router.put('/:agentId/knowledge/:sourceId', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const existing = db
    .prepare('SELECT * FROM knowledge_sources WHERE id = ? AND agent_id = ?')
    .get(req.params.sourceId, req.targetAgent.id);

  if (!existing) {
    return res.status(404).json({ error: 'Sumber pengetahuan tidak ditemukan.' });
  }

  let nextTitle = String(req.body?.title ?? existing.title).trim();
  let nextContent = String(req.body?.content ?? existing.raw_content).trim();
  const nextSourceUrl =
    req.body?.sourceUrl !== undefined
      ? String(req.body.sourceUrl).trim() || null
      : existing.source_url;

  if (existing.type === 'faq' && (req.body?.question !== undefined || req.body?.answer !== undefined)) {
    const q = String(req.body?.question || '').trim();
    const a = String(req.body?.answer || '').trim();
    if (!q || !a) {
      return res.status(400).json({ error: 'Pertanyaan dan jawaban FAQ tidak boleh kosong.' });
    }
    nextTitle = nextTitle || `FAQ: ${q.slice(0, 90)}`;
    nextContent = `Pertanyaan: ${q}\nJawaban: ${a}`;
  }

  if (!nextTitle) {
    return res.status(400).json({ error: 'Judul sumber pengetahuan wajib diisi.' });
  }
  if (nextContent.length < 15) {
    return res.status(400).json({ error: 'Isi konten minimal 15 karakter agar dapat diindeks.' });
  }

  const chunks = chunkText(nextContent);
  db.prepare('DELETE FROM knowledge_chunks WHERE source_id = ?').run(existing.id);

  const insertChunk = db.prepare(
    `INSERT INTO knowledge_chunks (id, source_id, agent_id, chunk_index, content, tokens_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  chunks.forEach((c, idx) => {
    insertChunk.run(
      crypto.randomUUID(),
      existing.id,
      existing.agent_id,
      idx,
      c,
      JSON.stringify(tokenize(c))
    );
  });

  db.prepare(
    `UPDATE knowledge_sources
     SET title = ?, source_url = ?, raw_content = ?, chunk_count = ?, char_count = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextTitle, nextSourceUrl, nextContent, chunks.length, nextContent.length, existing.id);

  const updated = db.prepare('SELECT * FROM knowledge_sources WHERE id = ?').get(existing.id);
  return res.json({ source: { ...updated } });
});

// 6. Re-sync URL source
router.post('/:agentId/knowledge/:sourceId/resync', requireAuth, requireAgentAccess('agentId'), async (req, res) => {
  const source = db
    .prepare('SELECT * FROM knowledge_sources WHERE id = ? AND agent_id = ?')
    .get(req.params.sourceId, req.targetAgent.id);

  if (!source) return res.status(404).json({ error: 'Sumber pengetahuan tidak ditemukan.' });
  if (source.type !== 'url' || !source.source_url) {
    return res.status(400).json({ error: 'Hanya sumber bertipe Website URL yang dapat disinkronisasi ulang.' });
  }

  try {
    const scraped = await scrapeUrl(source.source_url);
    const chunks = chunkText(scraped.content);

    db.prepare('DELETE FROM knowledge_chunks WHERE source_id = ?').run(source.id);
    const insertChunk = db.prepare(
      `INSERT INTO knowledge_chunks (id, source_id, agent_id, chunk_index, content, tokens_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    chunks.forEach((c, idx) => {
      insertChunk.run(crypto.randomUUID(), source.id, source.agent_id, idx, c, JSON.stringify(tokenize(c)));
    });

    db.prepare(
      `UPDATE knowledge_sources
       SET raw_content = ?, links_json = ?, chunk_count = ?, char_count = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      scraped.content,
      JSON.stringify(Array.isArray(scraped.links) ? scraped.links.slice(0, 80) : []),
      chunks.length,
      scraped.content.length,
      source.id
    );

    const updated = db.prepare('SELECT * FROM knowledge_sources WHERE id = ?').get(source.id);
    return res.json({ source: { ...updated } });
  } catch (err) {
    return res.status(400).json({ error: `Gagal sinkronisasi ulang: ${err.message}` });
  }
});

// 6. Delete Knowledge Source
router.delete('/:agentId/knowledge/:sourceId', requireAuth, requireAgentAccess('agentId'), (req, res) => {
  const existing = db
    .prepare('SELECT id FROM knowledge_sources WHERE id = ? AND agent_id = ?')
    .get(req.params.sourceId, req.targetAgent.id);

  if (!existing) {
    return res.status(404).json({ error: 'Sumber pengetahuan tidak ditemukan.' });
  }

  db.prepare('DELETE FROM knowledge_sources WHERE id = ?').run(existing.id);
  return res.json({ deleted: true });
});

module.exports = router;
