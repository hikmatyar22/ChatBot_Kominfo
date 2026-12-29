const { tokenize } = require('./chunker');

// Compact Indonesian civic-service synonym expansion for higher local RAG recall
const SYNONYM_MAP = {
  bikin: ['pembuatan', 'buat', 'urus', 'mengurus'],
  buat: ['pembuatan', 'mengurus'],
  urus: ['mengurus', 'pengurusan', 'pembuatan'],
  ktp: ['ektp', 'kependudukan', 'dukcapil'],
  ektp: ['ktp', 'kependudukan'],
  kk: ['keluarga', 'dukcapil'],
  akta: ['kelahiran', 'dukcapil'],
  buka: ['operasional', 'jadwal', 'layanan'],
  tutup: ['operasional', 'jadwal', 'jam'],
  jam: ['operasional', 'jadwal', 'waktu'],
  biaya: ['tarif', 'gratis', 'retribusi'],
  bayar: ['biaya', 'tarif', 'gratis'],
  syarat: ['persyaratan', 'berkas', 'dokumen'],
  lapor: ['pengaduan', 'aduan', 'keluhan', 'tiket'],
  aduan: ['pengaduan', 'lapor', 'keluhan'],
  keluhan: ['pengaduan', 'lapor'],
  wisata: ['pariwisata', 'destinasi', 'merapi', 'candi'],
  izin: ['perizinan', 'nib', 'dpmptsp'],
  kontak: ['telepon', 'telp', 'whatsapp', 'email', 'hubungi'],
  alamat: ['lokasi', 'kantor'],
  juara: ['1st', 'champion', 'champions', 'pemenang', 'winner'],
  pemenang: ['juara', '1st', 'champion', 'winner'],
  peringkat: ['rank', '1st', '2nd', '3rd', 'klasemen'],
  klasemen: ['standing', 'standings', 'peringkat', 'regular'],
  musim: ['season'],
  tim: ['team', 'teams', 'roster'],
  jadwal: ['schedule', 'tanggal', 'match'],
  tiket: ['ticket', 'harga'],
  berita: ['news', 'artikel', 'pengumuman'],
  mvp: ['penghargaan', 'awards', 'finals'],
};

function expandTermList(uniqueTerms) {
  const expanded = new Map();
  for (const t of uniqueTerms) {
    expanded.set(t, 1.0);
    // Support compact season shorthand like "s16" -> "season" + "16"
    const seasonShort = t.match(/^s(\d{1,2})$/i);
    if (seasonShort) {
      if (!expanded.has('season')) expanded.set('season', 0.85);
      if (!expanded.has(seasonShort[1])) expanded.set(seasonShort[1], 0.95);
    }
    const syns = SYNONYM_MAP[t];
    if (syns) {
      for (const s of syns) {
        if (!expanded.has(s)) expanded.set(s, 0.65);
      }
    }
  }
  return expanded;
}

/**
 * Shared IDF-weighted BM25 + heading boost + Indonesian synonym scorer for a list of chunk rows.
 */
function scoreChunkRows(rows, query, { topK = 4, minScore = 0.25 } = {}) {
  if (!rows.length) {
    return [];
  }

  const queryTokens = tokenize(query);
  const queryLower = String(query || '').toLowerCase().trim();
  if (!queryTokens.length) {
    return [];
  }

  const docs = rows.map((r) => {
    let tokens = [];
    try {
      tokens = JSON.parse(r.tokens_json || '[]');
    } catch {
      tokens = tokenize(r.content);
    }
    const freq = new Map();
    for (const t of tokens) {
      freq.set(t, (freq.get(t) || 0) + 1);
    }
    return {
      ...r,
      tokens,
      freq,
      len: Math.max(tokens.length, 1),
      lowerContent: `${r.source_title || ''} ${r.agent_opd_name || ''} ${r.content || ''}`.toLowerCase(),
    };
  });

  const N = docs.length;
  const avgLen = docs.reduce((sum, d) => sum + d.len, 0) / N;

  // Document frequency for each query term + lightweight civic synonyms
  const uniqueQueryTerms = [...new Set(queryTokens)];
  const weightedTerms = expandTermList(uniqueQueryTerms);
  const df = new Map();
  for (const term of weightedTerms.keys()) {
    let count = 0;
    for (const d of docs) {
      if (hasTermMatch(d, term)) count += 1;
    }
    df.set(term, count);
  }

  const k1 = 1.5;
  const b = 0.75;

  const idfMap = new Map();
  let totalOriginalIdf = 0;
  for (const [term, weight] of weightedTerms.entries()) {
    const docFreq = df.get(term) || 0;
    const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
    idfMap.set(term, idf);
    if (weight === 1.0) totalOriginalIdf += idf;
  }
  totalOriginalIdf = Math.max(totalOriginalIdf, 0.001);

  const scored = docs
    .map((d) => {
      let bm25 = 0;
      let matchedOriginal = 0;
      let matchedAny = 0;
      let matchedIdfSum = 0;
      let headingHits = 0;

      for (const [term, weight] of weightedTerms.entries()) {
        const tf = countTermFrequency(d, term);
        if (tf > 0) {
          matchedAny += weight;
          const idf = idfMap.get(term) || 0.5;
          if (weight === 1.0) {
            matchedOriginal += 1;
            matchedIdfSum += idf;
            const headingRe = new RegExp(`(?:^|\\n)\\s*${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
            if (headingRe.test(d.content || '')) headingHits += 1;
          } else {
            matchedIdfSum += idf * 0.55;
          }
          const num = tf * (k1 + 1);
          const den = tf + k1 * (1 - b + b * (d.len / avgLen));
          bm25 += idf * (num / den) * weight;
        }
      }

      if (matchedAny === 0) {
        return { doc: d, score: 0, coverage: 0 };
      }

      const effectiveMatches = Math.min(
        uniqueQueryTerms.length,
        matchedOriginal + (matchedAny - matchedOriginal) * 0.85
      );
      const rawCoverage = effectiveMatches / uniqueQueryTerms.length;
      const idfCoverage = Math.min(1, matchedIdfSum / totalOriginalIdf);
      const coverage = rawCoverage * 0.45 + idfCoverage * 0.55;

      let boost = 1.0;
      if (queryLower.length >= 5 && d.lowerContent.includes(queryLower)) {
        boost += 0.45;
      }
      if (headingHits > 0) {
        boost += 0.3 * Math.min(1, headingHits / uniqueQueryTerms.length);
      }
      const titleLower = String(d.source_title || '').toLowerCase();
      const titleMatches = uniqueQueryTerms.filter((t) => titleLower.includes(t)).length;
      if (titleMatches > 0) {
        boost += 0.25 * (titleMatches / uniqueQueryTerms.length);
      }
      if (d.source_type === 'faq') {
        boost += 0.1;
      }

      const rawScore = (bm25 * 0.8 + coverage * 1.4) * boost;
      return {
        doc: d,
        score: Number(rawScore.toFixed(4)),
        coverage: Number(coverage.toFixed(2)),
      };
    })
    .filter((item) => item.score >= minScore && item.coverage >= 0.25)
    .sort((a, bItem) => bItem.score - a.score)
    .slice(0, topK);

  return scored.map((item) => {
    const normalizedConfidence = Math.min(
      0.99,
      Number((item.coverage * 0.65 + Math.min(item.score / 3.5, 1) * 0.35).toFixed(2))
    );
    const displayTitle =
      item.doc.is_cross_opd && item.doc.agent_opd_name
        ? `${item.doc.source_title} — ${item.doc.agent_opd_name}`
        : item.doc.source_title;
    return {
      chunk_id: item.doc.id,
      source_id: item.doc.source_id,
      source_title: displayTitle,
      source_type: item.doc.source_type,
      source_url: item.doc.source_url,
      source_agent_id: item.doc.agent_id || null,
      source_agent_name: item.doc.agent_name || null,
      source_opd_name: item.doc.agent_opd_name || null,
      content: item.doc.content,
      score: item.score,
      confidence: normalizedConfidence,
    };
  });
}

/**
 * Retrieves top-K relevant knowledge chunks STRICTLY isolated to a single agent_id.
 */
function retrieveRelevantChunks(db, agentId, query, { topK = 4, minScore = 0.25 } = {}) {
  const rows = db
    .prepare(
      `SELECT kc.id, kc.source_id, kc.agent_id, kc.content, kc.tokens_json,
              ks.title AS source_title, ks.type AS source_type, ks.source_url
       FROM knowledge_chunks kc
       JOIN knowledge_sources ks ON ks.id = kc.source_id
       WHERE kc.agent_id = ? AND ks.status = 'indexed'`
    )
    .all(agentId);

  return scoreChunkRows(rows, query, { topK, minScore });
}

/**
 * Retrieves top-K relevant knowledge chunks for a Super Agent across its own
 * knowledge base AND all active specialized OPD chatbots.
 */
function retrieveAcrossAllAgents(db, superAgentId, query, { topK = 5, minScore = 0.25 } = {}) {
  const rows = db
    .prepare(
      `SELECT kc.id, kc.source_id, kc.agent_id, kc.content, kc.tokens_json,
              ks.title AS source_title, ks.type AS source_type, ks.source_url,
              a.name AS agent_name, a.opd_name AS agent_opd_name,
              CASE WHEN a.id != ? THEN 1 ELSE 0 END AS is_cross_opd
       FROM knowledge_chunks kc
       JOIN knowledge_sources ks ON ks.id = kc.source_id
       JOIN agents a ON a.id = kc.agent_id
       WHERE ks.status = 'indexed'
         AND (a.id = ? OR (a.agent_role = 'specialized' AND a.status = 'active'))`
    )
    .all(superAgentId, superAgentId);

  return scoreChunkRows(rows, query, { topK, minScore });
}

function hasTermMatch(doc, term) {
  if (doc.freq.has(term)) return true;
  if (term.length >= 4) {
    for (const token of doc.freq.keys()) {
      if (token.startsWith(term) || (token.length >= 4 && term.startsWith(token))) {
        return true;
      }
    }
  }
  return false;
}

function countTermFrequency(doc, term) {
  let count = doc.freq.get(term) || 0;
  if (count > 0) return count;
  if (term.length >= 4) {
    for (const [token, tf] of doc.freq.entries()) {
      if (token.startsWith(term) || (token.length >= 4 && term.startsWith(token))) {
        count += tf * 0.75;
      }
    }
  }
  return count;
}

module.exports = {
  retrieveRelevantChunks,
  retrieveAcrossAllAgents,
};
