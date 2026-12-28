// Indonesian + English lightweight stopwords for cleaner BM25/RAG tokenization
const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini',
  'itu', 'atau', 'juga', 'dalam', 'akan', 'tidak', 'ada', 'sudah', 'saya', 'kami',
  'kita', 'anda', 'mereka', 'bisa', 'dapat', 'oleh', 'sebagai', 'seperti', 'telah',
  'agar', 'karena', 'jika', 'bila', 'apabila', 'bahwa', 'tersebut', 'bagi', 'para',
  'satu', 'dua', 'lebih', 'hanya', 'masih', 'saat', 'ketika', 'secara', 'tentang',
  'melalui', 'serta', 'maupun', 'antara', 'hingga', 'sampai', 'namun', 'tetapi',
  'tapi', 'kalau', 'apa', 'bagaimana', 'dimana', 'kapan', 'siapa', 'mengapa',
  'kenapa', 'berapa', 'tolong', 'mohon', 'halo', 'hai', 'selamat', 'pagi', 'siang',
  'sore', 'malam', 'terima', 'kasih', 'ya', 'dong', 'nih', 'kak', 'min', 'admin',
  'the', 'is', 'are', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by',
]);

function normalizeText(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[ \u00A0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function tokenize(text) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const raw = cleaned.split(' ').filter((w) => w.length >= 2 || /^\d$/.test(w));
  const filtered = raw.filter((w) => !STOPWORDS.has(w));
  return filtered.length > 0 ? filtered : raw;
}

/**
 * Splits clean text into overlapping chunks suitable for RAG indexing.
 * Preserves paragraph boundaries when possible.
 */
function chunkText(rawText, { maxChars = 700, overlapChars = 120 } = {}) {
  const text = normalizeText(rawText);
  if (!text) return [];
  if (text.length <= maxChars) {
    return [text];
  }

  const paragraphs = text
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks = [];
  let current = '';

  const pushChunk = (content) => {
    const trimmed = content.trim();
    if (trimmed.length >= 20) {
      chunks.push(trimmed);
    }
  };

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        pushChunk(current);
        current = '';
      }
      // Split long paragraph by sentences or character windows
      const sentences = para.split(/(?<=[.!?])\s+/);
      let buf = '';
      for (const sentence of sentences) {
        if ((buf + ' ' + sentence).trim().length <= maxChars) {
          buf = (buf ? buf + ' ' : '') + sentence;
        } else {
          if (buf) pushChunk(buf);
          if (sentence.length > maxChars) {
            let start = 0;
            while (start < sentence.length) {
              const slice = sentence.slice(start, start + maxChars);
              pushChunk(slice);
              start += Math.max(100, maxChars - overlapChars);
            }
            buf = '';
          } else {
            buf = sentence;
          }
        }
      }
      if (buf) pushChunk(buf);
      continue;
    }

    if ((current + '\n\n' + para).trim().length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      pushChunk(current);
      const overlap = current.slice(-overlapChars).trim();
      current = overlap && (overlap + '\n\n' + para).length <= maxChars + 100
        ? `${overlap}\n\n${para}`
        : para;
    }
  }

  if (current) pushChunk(current);
  return chunks.length > 0 ? chunks : [text.slice(0, maxChars)];
}

module.exports = {
  normalizeText,
  tokenize,
  chunkText,
};
