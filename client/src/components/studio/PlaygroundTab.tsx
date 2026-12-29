import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  RotateCcw,
  Sparkles,
  FileSearch,
  Clock,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Plug,
  BookOpen,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Plus,
  Save,
} from 'lucide-react';
import { apiRequest } from '../../api';
import type { Agent, PlaygroundResponse, Citation } from '../../types';

interface PlaygroundTabProps {
  agent: Agent;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
  onKnowledgeAdded?: () => void;
}

interface LocalMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  question?: string;
  time: string;
  citations?: Citation[];
  meta?: PlaygroundResponse;
}

function nowTime() {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, lIdx) => {
    const trimmed = line.trim();
    const isBullet = /^[-•*]\s+/.test(trimmed);
    const contentLine = isBullet ? trimmed.replace(/^[-•*]\s+/, '') : line;

    const parts = contentLine.split(/(\*\*.*?\*\*)/g).map((part, pIdx) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={pIdx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <React.Fragment key={pIdx}>{part}</React.Fragment>
      )
    );

    if (!trimmed) {
      return <div key={lIdx} className="h-2" />;
    }

    if (isBullet) {
      return (
        <div key={lIdx} className="flex items-start gap-2 mt-1">
          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current opacity-55 shrink-0" />
          <span className="flex-1">{parts}</span>
        </div>
      );
    }

    return (
      <div key={lIdx} className={lIdx > 0 ? 'mt-1' : ''}>
        {parts}
      </div>
    );
  });
}

export const PlaygroundTab: React.FC<PlaygroundTabProps> = ({
  agent,
  onNotify,
  onKnowledgeAdded,
}) => {
  const [sessionId, setSessionId] = useState(
    () => `pg-${agent.slug}-${Date.now().toString(36)}`
  );
  const [messages, setMessages] = useState<LocalMsg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: agent.welcome_message,
      time: nowTime(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [showRawApi, setShowRawApi] = useState(false);
  const [showQuickFaq, setShowQuickFaq] = useState(false);
  const [faqAnswerDraft, setFaqAnswerDraft] = useState('');
  const [faqError, setFaqError] = useState('');
  const [savingFaq, setSavingFaq] = useState(false);
  const [savedFaqIds, setSavedFaqIds] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: agent.welcome_message,
        time: nowTime(),
      },
    ]);
    setSelectedMsgId(null);
    setShowRawApi(false);
    setSessionId(`pg-${agent.slug}-${Date.now().toString(36)}`);
  }, [agent.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  async function sendQuestion(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg: LocalMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      time: nowTime(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setShowRawApi(false);

    try {
      const res = await apiRequest<PlaygroundResponse>(
        `/api/agents/${agent.id}/playground`,
        {
          method: 'POST',
          body: JSON.stringify({ message: clean, sessionId }),
        }
      );
      const botId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: botId,
          role: 'assistant',
          content: res.answer,
          question: clean,
          time: nowTime(),
          citations: res.citations,
          meta: res,
        },
      ]);
      setSelectedMsgId(botId);
      setShowQuickFaq(false);
      setFaqAnswerDraft('');
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Terjadi kendala saat pengujian: ${err.message}`,
          time: nowTime(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function resetChat() {
    setSessionId(`pg-${agent.slug}-${Date.now().toString(36)}`);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: agent.welcome_message,
        time: nowTime(),
      },
    ]);
    setSelectedMsgId(null);
    setShowRawApi(false);
    setShowQuickFaq(false);
    setFaqAnswerDraft('');
  }

  async function handleSaveQuickFaq(e: React.FormEvent) {
    e.preventDefault();
    if (!inspectedMsg?.question) return;
    if (faqAnswerDraft.trim().length < 10) {
      setFaqError('Jawaban resmi wajib diisi minimal 10 karakter.');
      return;
    }
    setFaqError('');
    setSavingFaq(true);
    try {
      await apiRequest(`/api/agents/${agent.id}/knowledge/faq`, {
        method: 'POST',
        body: JSON.stringify({
          question: inspectedMsg.question,
          answer: faqAnswerDraft.trim(),
        }),
      });
      setSavedFaqIds((prev) => ({ ...prev, [inspectedMsg.id]: true }));
      setShowQuickFaq(false);
      setFaqAnswerDraft('');
      setFaqError('');
      onNotify?.('Pertanyaan & jawaban resmi berhasil ditambahkan ke Tanya Jawab!');
      onKnowledgeAdded?.();
    } catch (err: any) {
      setFaqError(err.message || 'Gagal menyimpan jawaban resmi.');
      onNotify?.(err.message, 'error');
    } finally {
      setSavingFaq(false);
    }
  }

  const configuredPrompts = agent.widget_config?.quickPrompts || [];
  const quickPrompts =
    configuredPrompts.length > 0
      ? configuredPrompts
      : agent.agent_role === 'super'
      ? [
          'Jam layanan Pemerintah Kabupaten Sleman',
          'Cek status tiket LP-2026-001',
          'Syarat mengurus KTP elektronik',
        ]
      : ['Informasi layanan utama OPD ini', 'Jam operasional & kontak resmi'];

  const primaryColor = agent.widget_config?.primaryColor || '#0D62BA';

  const providerLabel = (() => {
    if (agent.llm_provider === 'gemini') {
      return `Gemini (${agent.llm_model || 'otomatis'})`;
    }
    if (agent.llm_provider === 'groq') {
      return `Groq (${agent.llm_model || 'otomatis'})`;
    }
    if (agent.llm_provider === 'ollama') {
      return `Ollama (${agent.llm_model || 'lokal'})`;
    }
    return 'AI Belum Diatur';
  })();

  const modeLabel =
    agent.llm_provider === 'local_rag'
      ? 'Mode Dasar'
      : agent.allow_general_ai
      ? 'Mode Fleksibel'
      : 'Mode Ketat';

  const inspectedMsg =
    messages.find((m) => m.id === selectedMsgId && m.meta) ||
    [...messages].reverse().find((m) => m.meta) ||
    null;
  const activeMeta = inspectedMsg?.meta || null;

  const hasTested = messages.length > 1;
  const confidencePct = activeMeta
    ? Math.round((activeMeta.confidence || 0) * 100)
    : 0;

  return (
    <div className="space-y-4">
      {agent.status === 'inactive' && (
        <div className="px-4 py-3 rounded-2xl bg-[#F6F9FC] border border-[#CBD8EA] flex items-center gap-2.5 text-xs text-[#0A3C75]">
          <AlertTriangle className="w-4 h-4 text-[#0A3C75] shrink-0" />
          <span>
            <strong>Status chatbot sedang Nonaktif</strong> — widget saat ini disembunyikan dari website OPD, namun Anda tetap dapat menguji percakapan di sini.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Chat Simulation (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden flex flex-col h-[620px]">
          {/* Clean Header */}
          <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-lg text-white flex items-center justify-center font-bold text-xs shrink-0"
                style={{ backgroundColor: primaryColor }}
              >
                {agent.widget_config?.avatarText || 'SD'}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Uji Coba Interaktif
                </h3>
                <p className="text-[11.5px] text-slate-500 truncate mt-0.5">
                  Simulasi tanya jawab sebelum chatbot dipasang ke website OPD
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={resetChat}
              disabled={!hasTested && !loading}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold shrink-0 transition-colors ${
                hasTested
                  ? 'bg-white border-[#0A3C75] text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer'
                  : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Atur Ulang
            </button>
          </div>

          {/* Active Engine & Mode Strip (no clipping!) */}
          <div className="px-5 py-2 bg-[#F6F9FC] border-b border-slate-200/80 flex items-center flex-wrap gap-2 text-[11px] shrink-0">
            <span className="inline-flex items-center gap-1.5 font-semibold px-2.5 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-[#0A3C75]">
              <Cpu className="w-3 h-3 shrink-0" />
              {providerLabel}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
              {modeLabel}
            </span>
            {agent.agent_role === 'super' && agent.enable_router && (
              <span className="inline-flex items-center gap-1 font-semibold px-2.5 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75]">
                <GitBranch className="w-3 h-3 shrink-0" />
                Lintas OPD Aktif
              </span>
            )}
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto px-5 py-4 bg-slate-50/60 space-y-4">
            {messages.map((m) => {
              const isUser = m.role === 'user';
              const isInspectable = !isUser && Boolean(m.meta);
              const isSelected = isInspectable && inspectedMsg?.id === m.id;

              return (
                <div
                  key={m.id}
                  className={`flex items-end gap-2.5 ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isUser && (
                    <div
                      className="w-7 h-7 rounded-lg text-white flex items-center justify-center font-bold text-[10px] shrink-0 mb-0.5 shadow-2xs"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {agent.widget_config?.avatarText || 'SD'}
                    </div>
                  )}

                  <div
                    onClick={() => {
                      if (isInspectable) {
                        setSelectedMsgId(m.id);
                        setShowRawApi(false);
                      }
                    }}
                    className={`max-w-[82%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed transition-all ${
                      isUser
                        ? 'text-white rounded-br-sm shadow-2xs'
                        : `bg-white border rounded-bl-sm shadow-2xs ${
                            isSelected
                              ? 'border-[#0A3C75] ring-2 ring-[#0A3C75]/15'
                              : 'border-slate-200/90 hover:border-[#0A3C75]'
                          } ${isInspectable ? 'cursor-pointer' : ''}`
                    }`}
                    style={
                      isUser ? { backgroundColor: primaryColor } : undefined
                    }
                  >
                    {/* Routing / API Tags */}
                    {!isUser &&
                      (m.meta?.routing?.routed || m.meta?.toolExecution) && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {m.meta?.routing?.routed && m.meta.routing.toAgent && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                              <GitBranch className="w-3 h-3" />
                              Dialihkan ke → {m.meta.routing.toAgent.name}
                            </span>
                          )}
                          {m.meta?.toolExecution && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                              <Plug className="w-3 h-3" />
                              API Aktif: {m.meta.toolExecution.toolName}
                            </span>
                          )}
                        </div>
                      )}

                    <div className={isUser ? 'text-white' : 'text-slate-800'}>
                      {renderFormattedText(m.content)}
                    </div>

                    {/* Citations */}
                    {!isUser && m.citations && m.citations.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 flex flex-wrap gap-1.5">
                        {m.citations.map((c, i) =>
                          c.url ? (
                            <a
                              key={i}
                              href={c.url}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] hover:underline"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-[#0A3C75]" />
                              {c.title} ↗
                            </a>
                          ) : (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-[#0A3C75]" />
                              {c.title}
                            </span>
                          )
                        )}
                      </div>
                    )}

                    {/* Message Footer (Time + Inspector Hint) */}
                    <div
                      className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] ${
                        isUser ? 'text-white/75 justify-end' : 'text-slate-400'
                      }`}
                    >
                      <span>{m.time}</span>
                      {isInspectable && (
                        <span
                          className={`font-semibold ${
                            isSelected ? 'text-[#0A3C75]' : 'text-slate-400'
                          }`}
                        >
                          {isSelected ? 'Sedang diperiksa →' : 'Klik untuk cek sumber'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-end gap-2.5 justify-start">
                <div
                  className="w-7 h-7 rounded-lg text-white flex items-center justify-center font-bold text-[10px] shrink-0 mb-0.5"
                  style={{ backgroundColor: primaryColor }}
                >
                  {agent.widget_config?.avatarText || 'SD'}
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 text-xs text-slate-500 flex items-center gap-2.5 shadow-2xs">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75] animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75] animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75] animate-bounce" />
                  </span>
                  <span>Menelusuri basis pengetahuan {agent.opd_name}...</span>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Quick Prompt Bar (shown neatly when no chat yet) */}
          {!hasTested && quickPrompts.length > 0 && (
            <div className="px-4 py-2.5 bg-white border-t border-slate-100 shrink-0">
              <div className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                Contoh Pertanyaan Cepat
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendQuestion(p)}
                    className="text-xs font-medium px-3 py-1.5 rounded-full bg-[#F6F9FC] border border-[#CBD8EA] hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-700 hover:text-[#0A3C75] transition-colors cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="p-3.5 bg-white border-t border-slate-100 flex items-center gap-2.5 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tulis pertanyaan pengujian di sini..."
              className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none transition-all"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-white text-sm font-bold shadow-xs disabled:opacity-45 transition-opacity cursor-pointer shrink-0"
              style={{ backgroundColor: primaryColor }}
            >
              <Send className="w-4 h-4" />
              Kirim
            </button>
          </form>
        </div>

        {/* Right: Answer & Source Inspector (5 cols) */}
        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden h-[620px] flex flex-col">
          <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200/80 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
              <FileSearch className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Pemeriksa Jawaban &amp; Sumber
              </h3>
              <p className="text-[11.5px] text-slate-500 truncate mt-0.5">
                Lacak sumber dokumen, integrasi API, dan pengalihan lintas OPD
              </p>
            </div>
          </div>

          <div className="p-5 overflow-y-auto flex-1">
            {!activeMeta ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF4FB] border border-slate-200/90 text-[#0A3C75] flex items-center justify-center mb-3.5">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  Belum Ada Pengujian
                </h4>
                <p className="text-xs text-slate-500 max-w-xs mt-1 leading-relaxed">
                  Kirim pertanyaan di panel kiri atau klik salah satu contoh pertanyaan cepat untuk melihat asal jawaban chatbot.
                </p>

                <div className="mt-5 w-full max-w-xs space-y-2 text-left">
                  <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F6F9FC] border border-slate-200/90 text-xs text-slate-600">
                    <Cpu className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
                    <span>Mesin AI aktif &amp; kecepatan respons</span>
                  </div>
                  <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F6F9FC] border border-slate-200/90 text-xs text-slate-600">
                    <BookOpen className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
                    <span>Referensi dokumen &amp; tingkat kecocokan</span>
                  </div>
                  <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F6F9FC] border border-slate-200/90 text-xs text-slate-600">
                    <GitBranch className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
                    <span>Jejak pengalihan lintas OPD &amp; integrasi API</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Summary Metrics */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F6F9FC] border border-slate-200/90">
                    <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-[#0A3C75]" />
                      Mesin AI
                    </div>
                    <div
                      className="text-xs font-bold text-slate-900 mt-1.5 truncate"
                      title={activeMeta.modelUsed}
                    >
                      {activeMeta.modelUsed}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F6F9FC] border border-slate-200/90">
                    <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#0A3C75]" />
                      Respons &amp; Kecocokan
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        {activeMeta.latencyMs} ms
                      </span>
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                          confidencePct >= 60
                            ? 'bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]'
                            : confidencePct >= 30
                            ? 'bg-[#F6F9FC] text-[#0A3C75] border border-[#CBD8EA]'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {confidencePct}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Grounding / Answer Source Status */}
                {activeMeta.answered ? (
                  activeMeta.retrievedChunks.length === 0 &&
                  !activeMeta.toolExecution ? (
                    <div className="p-3.5 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] flex items-start gap-2.5 text-xs text-slate-800">
                      <Sparkles className="w-4 h-4 text-[#0A3C75] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-[#0A3C75]">
                          Dijawab oleh AI (Sapaan / Mode Fleksibel)
                        </div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">
                          Jawaban tidak memerlukan dokumen khusus atau dibantu pengetahuan umum AI karena tidak ditemukan di dokumen OPD.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] flex items-start gap-2.5 text-xs text-slate-800">
                      <CheckCircle2 className="w-4 h-4 text-[#0A3C75] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-[#0A3C75]">
                          Terjawab dari Sumber Resmi OPD
                        </div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">
                          Konteks diambil khusus dari basis pengetahuan{' '}
                          {activeMeta.routing?.toAgent?.name || agent.name}.
                        </p>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] space-y-2.5 text-xs text-slate-800">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-[#0A3C75] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-[#0A3C75]">
                          Belum Ditemukan di Dokumen OPD
                        </div>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">
                          Chatbot memberi pesan bantuan petugas dan otomatis mencatat pertanyaan ini ke menu{' '}
                          <strong>Evaluasi &amp; Tanya Jawab</strong> agar admin dapat menambahkannya.
                        </p>
                      </div>
                    </div>

                    {inspectedMsg?.question && (
                      <div className="pt-2 border-t border-[#CBD8EA]">
                        {savedFaqIds[inspectedMsg.id] ? (
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0A3C75]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Sudah ditambahkan ke Tanya Jawab — silakan uji ulang pertanyaan ini!
                          </div>
                        ) : !showQuickFaq ? (
                          <button
                            type="button"
                            onClick={() => setShowQuickFaq(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-[11px] font-bold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Tambahkan ke Tanya Jawab Sekarang
                          </button>
                        ) : (
                          <form onSubmit={handleSaveQuickFaq} noValidate className="space-y-2">
                            <div className="text-[11px] font-bold text-slate-700">
                              Pertanyaan:{' '}
                              <span className="font-normal text-slate-600">
                                &ldquo;{inspectedMsg.question}&rdquo;
                              </span>
                            </div>
                            <div>
                              <textarea
                                rows={3}
                                value={faqAnswerDraft}
                                onChange={(e) => {
                                  setFaqAnswerDraft(e.target.value);
                                  if (faqError) setFaqError('');
                                }}
                                placeholder="Tulis jawaban resmi OPD untuk pertanyaan ini..."
                                className={`w-full px-3 py-2 text-xs bg-white rounded-xl border outline-none text-slate-800 ${
                                  faqError
                                    ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                                    : 'border-[#CBD8EA] focus:border-[#0A3C75]'
                                }`}
                              />
                              {faqError && (
                                <p className="mt-1 text-[11px] font-medium text-red-600">
                                  {faqError}
                                </p>
                              )}
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowQuickFaq(false);
                                  setFaqError('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                              >
                                Batal
                              </button>
                              <button
                                type="submit"
                                disabled={savingFaq}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg sleman-btn-primary text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-3 h-3" />
                                {savingFaq ? 'Menyimpan...' : 'Simpan ke Tanya Jawab'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Cross-OPD Routing Trace */}
                {activeMeta.routing?.routed && activeMeta.routing.toAgent && (
                  <div className="p-3.5 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] space-y-1 text-xs text-slate-800">
                    <div className="flex items-center gap-1.5 font-bold text-[#0A3C75]">
                      <GitBranch className="w-3.5 h-3.5" />
                      Dialihkan Lintas OPD
                    </div>
                    <div className="text-[11.5px]">
                      <strong>{activeMeta.routing.fromAgent?.name}</strong> →{' '}
                      <strong>{activeMeta.routing.toAgent.name}</strong>
                    </div>
                    {activeMeta.routing.reason && (
                      <div className="text-[11px] text-slate-600">
                        {activeMeta.routing.reason}
                      </div>
                    )}
                  </div>
                )}

                {/* API Live Execution Trace */}
                {activeMeta.toolExecution && (
                  <div className="p-3.5 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] space-y-2 text-xs text-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#0A3C75]">
                        <Plug className="w-3.5 h-3.5" />
                        API Aktif: {activeMeta.toolExecution.toolName}
                      </span>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-[#0A3C75]">
                        {activeMeta.toolExecution.method} • HTTP{' '}
                        {activeMeta.toolExecution.status}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono truncate text-slate-600">
                      {activeMeta.toolExecution.url}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRawApi(!showRawApi)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0A3C75] hover:underline cursor-pointer"
                    >
                      {showRawApi ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" /> Sembunyikan data mentah API
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" /> Lihat data mentah API (JSON)
                        </>
                      )}
                    </button>
                    {showRawApi && (
                      <pre className="p-2.5 rounded-xl bg-white border border-[#CBD8EA] text-[10.5px] font-mono overflow-x-auto max-h-36 text-slate-700">
                        {JSON.stringify(activeMeta.toolExecution.rawResponse, null, 2)}
                      </pre>
                    )}
                  </div>
                )}

                {activeMeta.fallbackReason && activeMeta.answered && (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-600">
                    <strong>Catatan Sistem:</strong> {activeMeta.fallbackReason}
                  </div>
                )}

                {/* Retrieved Knowledge References */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800">
                      Referensi Dokumen yang Dipakai
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-slate-200/90">
                      {activeMeta.retrievedChunks.length} sumber
                    </span>
                  </div>

                  {activeMeta.retrievedChunks.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500 text-center">
                      Tidak ada referensi dokumen yang digunakan pada jawaban ini.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeMeta.retrievedChunks.map((c, idx) => (
                        <div
                          key={c.chunk_id}
                          className="p-3.5 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#0A3C75] truncate">
                              {idx + 1}. {c.source_title}
                            </span>
                            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-slate-600 shrink-0">
                              Cocok {Math.round(c.confidence * 100)}%
                            </span>
                          </div>
                          {c.source_url && (
                            <a
                              href={c.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="block text-[10.5px] font-semibold text-[#0A3C75] hover:underline truncate"
                            >
                              {c.source_url} ↗
                            </a>
                          )}
                          <p className="text-[11.5px] text-slate-600 leading-relaxed line-clamp-4">
                            {c.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
