/**
 * Multi-provider LLM connector for SIDA:
 * 1. ollama    -> Self-hosted local LLM (http://localhost:11434)
 * 2. gemini    -> Google Gemini REST API
 * 3. openai    -> Any OpenAI-compatible API (OpenAI, Groq, OpenRouter, vLLM, LM Studio)
 * 4. local_rag -> Built-in offline RAG extractive synthesizer (zero external dependencies)
 */

function isGreeting(message) {
  const m = String(message || '').toLowerCase().trim();
  return /^(halo+|hai+|hi+|hello+|hei+|hey+|woi+|woy+|oi+|oy+|assalamualaikum|assalamu'alaikum|selamat pagi|selamat siang|selamat sore|selamat malam|permisi|tes+|test+|p+|ping|min|admin)[!.,?\s]*$/i.test(
    m
  );
}

function isIdentityQuestion(message) {
  const m = String(message || '').toLowerCase().trim();
  return /\b(kamu siapa|siapa kamu|anda siapa|siapa anda|ini siapa|ini bot apa|sida itu apa|apa itu sida|kamu bisa apa|bisa bantu apa|tugasmu apa)\b/i.test(
    m
  );
}

function buildSystemPrompt(agent, chunks) {
  const contextText = chunks
    .map(
      (c, i) =>
        `[Sumber ${i + 1}: ${c.source_title}${c.source_url ? ` (${c.source_url})` : ''}]\n${c.content}`
    )
    .join('\n\n');

  const toneMap = {
    resmi: 'Gunakan bahasa Indonesia yang resmi, sopan, jelas, dan informatif khas instansi pemerintah.',
    ramah: 'Gunakan bahasa Indonesia yang ramah, hangat, komunikatif, dan mudah dipahami warga.',
    ringkas: 'Gunakan bahasa Indonesia yang singkat, padat, langsung pada poin penting (gunakan daftar jika perlu).',
  };

  const toneRule = toneMap[agent.tone] || toneMap.ramah;

  return `${agent.system_prompt}

Waktu saat ini: ${getCurrentWibText()}

ATURAN WAJIB (AGENTIC RAG POLICY):
1. ${toneRule}
2. Jawab HANYA berdasarkan KONTEKS BASIS PENGETAHUAN di bawah ini (termasuk halaman website yang baru dibuka secara live bila ada). Jangan mengarang fakta, angka, syarat, atau tautan yang tidak ada pada konteks.
3. Sampaikan jawaban secara langsung dan ringkas tanpa menambahkan baris "Sumber:", nama file dokumen, atau catatan referensi sumber di bagian bawah jawaban.
4. Jika pertanyaan pengguna tidak dijawab oleh konteks yang tersedia, katakan dengan sopan bahwa informasi tersebut belum tersedia di basis pengetahuan ${agent.name}, lalu sertakan informasi eskalasi berikut: ${agent.escalation_info || 'Silakan hubungi petugas resmi Diskominfo Kabupaten Sleman.'}
5. Jangan menyebutkan atau membocorkan informasi milik OPD/agent lain.

KONTEKS BASIS PENGETAHUAN (${agent.opd_name}):
${contextText || '(Tidak ditemukan dokumen relevan)'}`;
}

function getCurrentWibText() {
  return (
    new Date().toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB'
  );
}

function buildGeneralAssistSystemPrompt(agent) {
  const toneMap = {
    resmi: 'Gunakan bahasa Indonesia yang resmi, sopan, jelas, dan informatif khas instansi pemerintah.',
    ramah: 'Gunakan bahasa Indonesia yang ramah, hangat, komunikatif, dan mudah dipahami warga.',
    ringkas: 'Gunakan bahasa Indonesia yang singkat, padat, langsung pada poin penting.',
  };
  const toneRule = toneMap[agent.tone] || toneMap.ramah;

  return `${agent.system_prompt}

Waktu saat ini: ${getCurrentWibText()}

MODE FLEKSIBEL (BANTUAN PENGETAHUAN UMUM AI):
1. ${toneRule}
2. Pertanyaan warga ini tidak ditemukan secara spesifik pada dokumen internal ${agent.name}.
3. Tetap bantu menjawab menggunakan pengetahuan umum secara akurat, jelas, dan bermanfaat.
4. Jangan mengarang nomor surat, tarif resmi khusus daerah, atau kebijakan internal yang tidak pasti.
5. Di bagian akhir jawaban, tambahkan 1 kalimat singkat bahwa ini merupakan informasi umum dan sarankan warga mengonfirmasi ke kontak resmi berikut bila terkait kebijakan resmi OPD: ${agent.escalation_info || 'Diskominfo Kabupaten Sleman (kominfo@slemankab.go.id)'}`;
}

function isTicketStatusQuery(query) {
  const q = String(query || '').toLowerCase();
  return (
    /\b(lp-\d+(?:-\d+)?|[a-z]{2,5}-\d{4}-\d{2,6})\b/i.test(q) ||
    /\b(status tiket|cek tiket|nomor tiket|cek status laporan|lacak laporan)\b/.test(q)
  );
}

/**
 * Built-in local RAG synthesizer: crafts a clean, readable Indonesian answer directly from top chunks.
 * Works 100% offline with zero API keys required.
 */
function synthesizeLocalRagAnswer(agent, query, chunks) {
  if (isTicketStatusQuery(query)) {
    return {
      answer: `Status tiket belum dapat dicek karena layanan pelacakan sedang tidak tersedia. Jangan menebak status — silakan hubungi petugas resmi.${
        agent.escalation_info ? `\n\nKontak petugas: ${agent.escalation_info}` : ''
      }`,
      answered: false,
    };
  }

  if (!chunks.length) {
    return {
      answer: `${agent.fallback_message}${
        agent.escalation_info ? `\n\n📞 **Bantuan Petugas:**\n${agent.escalation_info}` : ''
      }`,
      answered: false,
    };
  }

  const top = chunks[0];
  const secondary = chunks.slice(1, 3).filter((c) => c.confidence >= 0.45);

  const lines = [];
  if (top.source_type === 'faq') {
    // Cleanly display FAQ answer if formatted as "Pertanyaan: ... Jawaban: ..."
    const ansMatch = top.content.match(/Jawaban\s*:\s*([\s\S]+)/i);
    if (ansMatch) {
      lines.push(ansMatch[1].trim());
    } else {
      lines.push(top.content.trim());
    }
  } else {
    lines.push(`Berdasarkan informasi **${top.source_title}**, berikut penjelasannya:\n`);
    lines.push(top.content.trim());
  }

  if (secondary.length > 0) {
    const uniqueExtras = secondary.filter(
      (s) => s.content.trim() !== top.content.trim()
    );
    if (uniqueExtras.length > 0) {
      lines.push('\n**Informasi terkait lainnya:**');
      for (const extra of uniqueExtras) {
        const snippet =
          extra.content.length > 260
            ? `${extra.content.slice(0, 260).trim()}...`
            : extra.content.trim();
        lines.push(`- **${extra.source_title}**: ${snippet}`);
      }
    }
  }

  return {
    answer: lines.join('\n'),
    answered: !top.fetchError,
  };
}

async function callOllama({ baseUrl, model, systemPrompt, history, message, temperature }) {
  const endpoint = `${String(baseUrl || 'http://localhost:11434').replace(/\/+$/, '')}/api/chat`;
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'llama3.2',
        messages,
        stream: false,
        options: { temperature: Number(temperature ?? 0.3) },
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Ollama error (${res.status}): ${txt.slice(0, 150)}`);
    }
    const data = await res.json();
    const content = data?.message?.content?.trim();
    if (!content) throw new Error('Ollama mengembalikan respons kosong.');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ apiKey, model, systemPrompt, history, message, temperature }) {
  if (!apiKey) throw new Error('Gemini API Key belum diatur.');
  const modelName = model || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = [
    ...history.slice(-6).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: Number(temperature ?? 0.3),
          maxOutputTokens: 1024,
        },
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = await res.json();
    const content = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text)
      .join('')
      .trim();
    if (!content) throw new Error('Gemini mengembalikan respons kosong.');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAICompatible({
  baseUrl,
  apiKey,
  model,
  systemPrompt,
  history,
  message,
  temperature,
}) {
  if (!apiKey) throw new Error('OpenAI-Compatible API Key belum diatur.');
  const endpoint = `${String(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`;

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-6).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages,
        temperature: Number(temperature ?? 0.3),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${txt.slice(0, 180)}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('OpenAI API mengembalikan respons kosong.');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Main Agentic RAG answer generator.
 */
async function generateAgentResponse({ agent, query, chunks, history = [], globalSettings = {} }) {
  const startTime = Date.now();

  // Never guess live ticket statuses via LLM or local_rag_fallback if no API connector handled it
  if (isTicketStatusQuery(query)) {
    return {
      answer: `Status tiket belum dapat dicek saat ini karena koneksi ke layanan cek tiket tidak tersedia. Silakan periksa kembali nomor tiket Anda atau hubungi petugas resmi.${
        agent.escalation_info ? `\n\nKontak petugas: ${agent.escalation_info}` : ''
      }`,
      answered: false,
      providerUsed: 'ticket_status_guard',
      modelUsed: 'no-guess-guard',
      citations: [],
      confidence: 0,
      fallbackReason: 'Pertanyaan status tiket tanpa hasil API live yang valid.',
      latencyMs: Date.now() - startTime,
    };
  }

  // Fast agentic intent: pure greeting
  if (isGreeting(query)) {
    return {
      answer: agent.welcome_message,
      answered: true,
      providerUsed: 'agentic_greeting',
      modelUsed: 'rule-greeting',
      citations: [],
      confidence: 1.0,
      fallbackReason: null,
      latencyMs: Date.now() - startTime,
    };
  }

  // Fast agentic intent: identity / capability question
  if (isIdentityQuestion(query)) {
    const descLine = agent.description ? `\n\n${agent.description}` : '';
    return {
      answer: `Saya adalah **${agent.name}**, asisten virtual resmi yang dikelola oleh **${agent.opd_name}** pada platform **SIDA (Sleman Intelligent Digital Assistant)**.${descLine}\n\nSilakan ajukan pertanyaan seputar layanan kami, saya siap membantu 24 jam!`,
      answered: true,
      providerUsed: 'agentic_identity',
      modelUsed: 'rule-identity',
      citations: [],
      confidence: 1.0,
      fallbackReason: null,
      latencyMs: Date.now() - startTime,
    };
  }

  const effectiveProvider =
    agent.llm_provider === 'global' || !agent.llm_provider
      ? globalSettings.llm_provider || 'local_rag'
      : agent.llm_provider;

  const effectiveModel =
    agent.llm_model ||
    (effectiveProvider === 'ollama'
      ? globalSettings.ollama_model
      : effectiveProvider === 'gemini'
      ? globalSettings.gemini_model
      : effectiveProvider === 'openai'
      ? globalSettings.openai_model
      : 'sida-local-rag-v1');

  // If zero chunks found: use General AI Assist if Mode Fleksibel is enabled on Gemini/Ollama/OpenAI
  if (!chunks.length) {
    const canUseGeneralAi =
      Boolean(agent.allow_general_ai) && effectiveProvider !== 'local_rag';

    if (canUseGeneralAi) {
      const generalPrompt = buildGeneralAssistSystemPrompt(agent);
      try {
        let answer = '';
        if (effectiveProvider === 'ollama') {
          answer = await callOllama({
            baseUrl: agent.llm_base_url || globalSettings.ollama_url,
            model: effectiveModel || 'llama3.2',
            systemPrompt: generalPrompt,
            history,
            message: query,
            temperature: agent.temperature,
          });
        } else if (effectiveProvider === 'gemini') {
          answer = await callGemini({
            apiKey: agent.llm_api_key || globalSettings.gemini_api_key,
            model: effectiveModel || 'gemini-3.5-flash-lite',
            systemPrompt: generalPrompt,
            history,
            message: query,
            temperature: agent.temperature,
          });
        } else if (effectiveProvider === 'groq') {
          answer = await callOpenAICompatible({
            baseUrl: 'https://api.groq.com/openai/v1',
            apiKey: agent.llm_api_key || globalSettings.openai_api_key,
            model: effectiveModel || 'llama-3.3-70b-versatile',
            systemPrompt: generalPrompt,
            history,
            message: query,
            temperature: agent.temperature,
          });
        } else if (effectiveProvider === 'openai') {
          answer = await callOpenAICompatible({
            baseUrl: agent.llm_base_url || globalSettings.openai_base_url,
            apiKey: agent.llm_api_key || globalSettings.openai_api_key,
            model: effectiveModel || 'gpt-4o-mini',
            systemPrompt: generalPrompt,
            history,
            message: query,
            temperature: agent.temperature,
          });
        }

        if (answer) {
          return {
            answer,
            answered: true,
            providerUsed: `${effectiveProvider}_general`,
            modelUsed: `${effectiveModel || effectiveProvider} (Pengetahuan Umum)`,
            citations: [{ title: 'Bantuan Pengetahuan Umum AI', type: 'ai_general' }],
            confidence: 0.72,
            fallbackReason:
              'Tidak ditemukan di dokumen OPD; dijawab dengan bantuan pengetahuan umum AI (Mode Fleksibel).',
            latencyMs: Date.now() - startTime,
          };
        }
      } catch (err) {
        // If AI fails, fall through to polite fallback below
        return {
          answer: `${agent.fallback_message}${
            agent.escalation_info ? `\n\n**Kontak Bantuan Petugas:**\n${agent.escalation_info}` : ''
          }`,
          answered: false,
          providerUsed: 'agentic_fallback',
          modelUsed: 'grounding-guard',
          citations: [],
          confidence: 0,
          fallbackReason: `Tidak ada di dokumen dan ${effectiveProvider} gagal dipanggil (${err.message}).`,
          latencyMs: Date.now() - startTime,
        };
      }
    }

    return {
      answer: `${agent.fallback_message}${
        agent.escalation_info ? `\n\n**Kontak Bantuan Petugas:**\n${agent.escalation_info}` : ''
      }`,
      answered: false,
      providerUsed: 'agentic_fallback',
      modelUsed: 'grounding-guard',
      citations: [],
      confidence: 0,
      fallbackReason: 'Tidak ada dokumen relevan di basis pengetahuan agent ini.',
      latencyMs: Date.now() - startTime,
    };
  }

  const citations = deduplicateCitations(chunks);
  const topConfidence = chunks[0]?.confidence || 0;

  if (effectiveProvider === 'local_rag') {
    const local = synthesizeLocalRagAnswer(agent, query, chunks);
    return {
      answer: local.answer,
      answered: local.answered,
      providerUsed: 'local_rag',
      modelUsed: 'SIDA Local RAG Engine',
      citations,
      confidence: topConfidence,
      fallbackReason: null,
      latencyMs: Date.now() - startTime,
    };
  }

  const systemPrompt = buildSystemPrompt(agent, chunks);
  try {
    let answer = '';
    if (effectiveProvider === 'ollama') {
      answer = await callOllama({
        baseUrl: agent.llm_base_url || globalSettings.ollama_url,
        model: effectiveModel || 'llama3.2',
        systemPrompt,
        history,
        message: query,
        temperature: agent.temperature,
      });
    } else if (effectiveProvider === 'gemini') {
      answer = await callGemini({
        apiKey: agent.llm_api_key || globalSettings.gemini_api_key,
        model: effectiveModel || 'gemini-3.5-flash-lite',
        systemPrompt,
        history,
        message: query,
        temperature: agent.temperature,
      });
    } else if (effectiveProvider === 'groq') {
      answer = await callOpenAICompatible({
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: agent.llm_api_key || globalSettings.openai_api_key,
        model: effectiveModel || 'llama-3.3-70b-versatile',
        systemPrompt,
        history,
        message: query,
        temperature: agent.temperature,
      });
    } else if (effectiveProvider === 'openai') {
      answer = await callOpenAICompatible({
        baseUrl: agent.llm_base_url || globalSettings.openai_base_url,
        apiKey: agent.llm_api_key || globalSettings.openai_api_key,
        model: effectiveModel || 'gpt-4o-mini',
        systemPrompt,
        history,
        message: query,
        temperature: agent.temperature,
      });
    } else {
      throw new Error(`Provider tidak dikenal: ${effectiveProvider}`);
    }

    return {
      answer,
      answered: true,
      providerUsed: effectiveProvider,
      modelUsed: effectiveModel,
      citations,
      confidence: topConfidence,
      fallbackReason: null,
      latencyMs: Date.now() - startTime,
    };
  } catch (err) {
    // Graceful automatic fallback to Local RAG so citizen widget never crashes
    const local = synthesizeLocalRagAnswer(agent, query, chunks);
    return {
      answer: local.answer,
      answered: local.answered,
      providerUsed: 'local_rag_fallback',
      modelUsed: 'SIDA Local RAG (Fallback)',
      citations,
      confidence: topConfidence,
      fallbackReason: `${effectiveProvider} tidak tersedia (${err.message}); dialihkan otomatis ke Local RAG.`,
      latencyMs: Date.now() - startTime,
    };
  }
}

function deduplicateCitations(chunks) {
  const map = new Map();
  for (const c of chunks) {
    if (!map.has(c.source_id)) {
      map.set(c.source_id, {
        source_id: c.source_id,
        title: c.source_title,
        type: c.source_type,
        url: c.source_url || null,
        confidence: c.confidence,
      });
    }
  }
  return Array.from(map.values());
}

module.exports = {
  generateAgentResponse,
  getCurrentWibText,
  buildSystemPrompt,
  buildGeneralAssistSystemPrompt,
};
