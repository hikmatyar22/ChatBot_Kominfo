import React, { useEffect, useState } from 'react';
import {
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Trash2,
  PlusCircle,
  Search,
  X,
  Clock,
  Globe,
  Download,
  Bot,
  Save,
  Inbox,
} from 'lucide-react';
import { apiRequest } from '../api';
import { PageBanner } from '../components/PageBanner';
import type {
  Agent,
  ConversationItem,
  ChatMessageRecord,
  MissingQuestion,
} from '../types';

interface ConversationsPageProps {
  mode: 'logs' | 'missing';
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onRefreshBadge: () => void;
}

function formatDateTimeId(raw?: string): string {
  if (!raw) return '-';
  // SQLite datetime('now') is UTC "YYYY-MM-DD HH:MM:SS"
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTimeShort(raw?: string): string {
  if (!raw) return '';
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderFormattedText(text: string) {
  const lines = String(text || '').split('\n');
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

function csvEscape(value: unknown): string {
  const s = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export const ConversationsPage: React.FC<ConversationsPageProps> = ({
  mode,
  onNotify,
  onRefreshBadge,
}) => {
  const subTab = mode;
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [loading, setLoading] = useState(true);

  // Conversations state
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [convSearch, setConvSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Missing questions state
  const [missingList, setMissingList] = useState<MissingQuestion[]>([]);
  const [missingFilter, setMissingFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [missingSearch, setMissingSearch] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveAnswer, setResolveAnswer] = useState('');
  const [submittingResolve, setSubmittingResolve] = useState(false);

  // Branded Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'conversation' | 'missing';
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function selectConversation(id: string) {
    setActiveConvId(id);
    setLoadingMsgs(true);
    try {
      const res = await apiRequest<{ messages: ChatMessageRecord[] }>(
        `/api/conversations/${id}/messages`
      );
      setMessages(res.messages);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoadingMsgs(false);
    }
  }

  async function loadAll(preferredConvId?: string | null) {
    setLoading(true);
    try {
      const [agRes, convRes, mqRes] = await Promise.all([
        apiRequest<{ agents: Agent[] }>('/api/agents'),
        apiRequest<{ conversations: ConversationItem[] }>(
          `/api/conversations${selectedAgentId ? `?agentId=${selectedAgentId}` : ''}`
        ),
        apiRequest<{ missingQuestions: MissingQuestion[] }>(
          `/api/missing-questions${selectedAgentId ? `?agentId=${selectedAgentId}` : ''}`
        ),
      ]);
      setAgents(agRes.agents);
      setConversations(convRes.conversations);
      setMissingList(mqRes.missingQuestions);

      const candidateId =
        preferredConvId !== undefined ? preferredConvId : activeConvId;
      const existsInList =
        candidateId && convRes.conversations.some((c) => c.id === candidateId);

      if (existsInList && candidateId) {
        await selectConversation(candidateId);
      } else if (convRes.conversations.length > 0) {
        await selectConversation(convRes.conversations[0].id);
      } else {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setActiveConvId(null);
    setMessages([]);
    loadAll(null);
  }, [selectedAgentId]);

  async function handleResolveMissing(mq: MissingQuestion) {
    if (!resolveAnswer.trim()) return;
    setSubmittingResolve(true);
    try {
      await apiRequest(`/api/missing-questions/${mq.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ answer: resolveAnswer.trim() }),
      });
      setResolvingId(null);
      setResolveAnswer('');
      onNotify(
        `Jawaban resmi berhasil ditambahkan sebagai FAQ ke ${mq.agent_name}!`
      );
      await loadAll();
      onRefreshBadge();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSubmittingResolve(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'conversation') {
        await apiRequest(`/api/conversations/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onNotify('Riwayat sesi percakapan berhasil dihapus.');
        setDeleteTarget(null);
        await loadAll(null);
      } else {
        await apiRequest(`/api/missing-questions/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onNotify('Item pertanyaan berhasil dihapus.');
        setDeleteTarget(null);
        await loadAll();
      }
      onRefreshBadge();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  // Filtering
  const filteredConvs = conversations.filter((c) => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.agent_name.toLowerCase().includes(q) ||
      c.opd_name.toLowerCase().includes(q) ||
      (c.last_question || '').toLowerCase().includes(q) ||
      (c.visitor_origin || '').toLowerCase().includes(q)
    );
  });

  const filteredMissing = missingList.filter((m) => {
    const matchStatus = missingFilter === 'all' || m.status === missingFilter;
    const q = missingSearch.trim().toLowerCase();
    const matchText =
      !q ||
      m.question.toLowerCase().includes(q) ||
      m.agent_name.toLowerCase().includes(q) ||
      (m.visitor_origin || '').toLowerCase().includes(q);
    return matchStatus && matchText;
  });

  const openCount = missingList.filter((m) => m.status === 'open').length;
  const resolvedCount = missingList.filter((m) => m.status === 'resolved').length;
  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  function handleExportCsv() {
    const bom = '\uFEFF';
    let rows: string[] = [];
    let filename = 'rekap-sida.csv';

    if (subTab === 'logs') {
      filename = `sida-riwayat-percakapan-${new Date().toISOString().slice(0, 10)}.csv`;
      rows = [
        [
          'Chatbot',
          'OPD',
          'Pertanyaan Terakhir',
          'Jumlah Pesan',
          'Belum Terjawab',
          'Asal Halaman',
          'Waktu Diperbarui',
        ]
          .map(csvEscape)
          .join(','),
        ...filteredConvs.map((c) =>
          [
            c.agent_name,
            c.opd_name,
            c.last_question || '-',
            c.message_count,
            c.unanswered_count || 0,
            c.visitor_origin,
            formatDateTimeId(c.updated_at),
          ]
            .map(csvEscape)
            .join(',')
        ),
      ];
    } else {
      filename = `sida-pertanyaan-belum-terjawab-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      rows = [
        ['Status', 'Chatbot', 'OPD', 'Pertanyaan Warga', 'Asal Halaman', 'Waktu']
          .map(csvEscape)
          .join(','),
        ...filteredMissing.map((m) =>
          [
            m.status === 'open' ? 'Perlu Jawaban' : 'Sudah Jadi FAQ',
            m.agent_name,
            m.opd_name,
            m.question,
            m.visitor_origin,
            formatDateTimeId(m.created_at),
          ]
            .map(csvEscape)
            .join(',')
        ),
      ];
    }

    const blob = new Blob([bom + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Rekap data berhasil diekspor ke file CSV.');
  }

  return (
    <div className="space-y-5">
      <PageBanner
        titlePrefix={subTab === 'logs' ? 'Riwayat' : 'Evaluasi &'}
        titleHighlight={subTab === 'logs' ? 'Percakapan Warga' : 'FAQ Resmi AI'}
        subtitle={
          subTab === 'logs'
            ? 'Pantau seluruh sesi percakapan warga beserta tingkat kecocokan dan sumber dokumen yang digunakan chatbot.'
            : 'Tinjau pertanyaan warga yang belum ditemukan di dokumen dan ubah menjadi FAQ resmi dalam 1 klik.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="px-3.5 py-2.5 text-xs font-bold bg-white rounded-xl border border-[#CBD8EA] text-slate-700 outline-none focus:border-[#0A3C75]"
            >
              <option value="">Semua Chatbot OPD</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={
                subTab === 'logs'
                  ? filteredConvs.length === 0
                  : filteredMissing.length === 0
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold cursor-pointer disabled:opacity-45 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
          </div>
        }
      />

      {/* TAB 1: RIWAYAT PERCAKAPAN */}
      {subTab === 'logs' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Session List (4 cols) */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden h-[620px] flex flex-col">
            <div className="sleman-card-header px-4 py-3.5 border-b border-slate-200/90 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                    <MessageSquare className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-bold text-slate-900">
                    Daftar Sesi Warga
                  </span>
                </div>
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-[#0A3C75]">
                  {filteredConvs.length} sesi
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="Cari pertanyaan atau asal halaman..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-white rounded-xl border border-[#CBD8EA] focus:border-[#0A3C75] outline-none"
                />
                {convSearch && (
                  <button
                    type="button"
                    onClick={() => setConvSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Memuat riwayat percakapan...
                </div>
              ) : filteredConvs.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                  <div className="w-11 h-11 rounded-2xl bg-[#EEF4FB] border border-slate-200/90 text-[#0A3C75] flex items-center justify-center mb-3">
                    <Inbox className="w-5 h-5" />
                  </div>
                  <p className="text-xs font-bold text-slate-700">
                    Belum ada riwayat percakapan
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 max-w-[220px]">
                    Interaksi warga dari widget website OPD atau uji coba Studio akan otomatis muncul di sini.
                  </p>
                </div>
              ) : (
                filteredConvs.map((c) => {
                  const isActive = activeConvId === c.id;
                  const hasUnanswered = (c.unanswered_count || 0) > 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectConversation(c.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#EEF4FB] border-l-[4px] border-l-[#0A3C75]'
                          : 'hover:bg-[#F6F9FC] border-l-[4px] border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {c.agent_name}
                        </span>
                        {hasUnanswered ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F6F9FC] text-[#0A3C75] border border-[#CBD8EA] shrink-0">
                            {c.unanswered_count} belum terjawab
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                            {c.message_count} pesan
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed">
                        {c.last_question || '(Sesi baru dimulai)'}
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                        <span className="inline-flex items-center gap-1 truncate">
                          <Globe className="w-3 h-3 shrink-0" />
                          <span className="truncate">{c.visitor_origin}</span>
                        </span>
                        <span className="shrink-0">
                          {formatDateTimeId(c.updated_at)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Formatted Message Transcript (8 cols) */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden h-[620px] flex flex-col">
            <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200/90 flex items-center justify-between gap-3 shrink-0">
              {activeConv ? (
                <>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {activeConv.agent_name}
                        </h3>
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#CBD8EA] text-[#0A3C75]">
                          {activeConv.message_count} pesan
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center flex-wrap gap-2 mt-0.5">
                        <span className="truncate">{activeConv.opd_name}</span>
                        <span className="text-slate-300">•</span>
                        <span className="inline-flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          {activeConv.visitor_origin}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDateTimeId(activeConv.updated_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({
                        type: 'conversation',
                        id: activeConv.id,
                        label: `sesi percakapan pada ${activeConv.agent_name}`,
                      })
                    }
                    title="Hapus sesi percakapan ini"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-[#F6F9FC] text-slate-600 text-xs font-bold shrink-0 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Sesi
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Transkrip Percakapan &amp; Sumber Jawaban
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pilih salah satu sesi warga di sebelah kiri untuk membaca isi percakapan.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 bg-slate-50/60 space-y-4">
              {!activeConv ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6">
                  <div className="w-12 h-12 rounded-2xl bg-[#EEF4FB] border border-slate-200/90 text-[#0A3C75] flex items-center justify-center mb-3">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-slate-700">
                    Belum Ada Sesi Dipilih
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                    Klik salah satu sesi percakapan di panel kiri untuk melihat pertanyaan warga, jawaban AI, tingkat kecocokan, dan sumber dokumennya.
                  </p>
                </div>
              ) : loadingMsgs ? (
                <div className="py-20 text-center text-xs text-slate-500">
                  Memuat transkrip percakapan...
                </div>
              ) : (
                messages.map((m) => {
                  const isUser = m.role === 'user';
                  const pct = Math.round((m.confidence || 0) * 100);
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`text-[10.5px] font-semibold mb-1 px-1 ${
                          isUser ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {isUser ? 'Warga' : activeConv.agent_name} •{' '}
                        {formatTimeShort(m.created_at)}
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed shadow-2xs ${
                          isUser
                            ? 'bg-[#0A3C75] text-white rounded-br-sm'
                            : 'bg-white border border-slate-200/90 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        <div>{renderFormattedText(m.content)}</div>

                        {!isUser && (
                          <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                            {m.answered ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                Terjawab {pct > 0 ? `• ${pct}%` : ''}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F6F9FC] text-[#0A3C75] border border-[#CBD8EA] font-bold">
                                <AlertCircle className="w-3 h-3" />
                                Belum Ditemukan di Dokumen
                              </span>
                            )}

                            {m.latency_ms > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-medium">
                                <Clock className="w-2.5 h-2.5" />
                                {m.latency_ms} ms
                              </span>
                            )}

                            {m.citations?.map((c, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-slate-200/90 font-medium"
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                {c.title}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: PERTANYAAN BELUM TERJAWAB */
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Daftar Pertanyaan Belum Terjawab ({filteredMissing.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lengkapi jawaban resmi untuk pertanyaan warga yang belum ada di dokumen agar chatbot langsung mempelajarinya.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={missingSearch}
                  onChange={(e) => setMissingSearch(e.target.value)}
                  placeholder="Cari pertanyaan warga atau nama chatbot..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-white rounded-xl border border-[#CBD8EA] focus:border-[#0A3C75] outline-none"
                />
                {missingSearch && (
                  <button
                    type="button"
                    onClick={() => setMissingSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200/90 gap-1 self-start md:self-auto">
                {(
                  [
                    { id: 'all', label: `Semua (${missingList.length})` },
                    { id: 'open', label: `Perlu Jawaban (${openCount})` },
                    { id: 'resolved', label: `Sudah Jadi FAQ (${resolvedCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMissingFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      missingFilter === f.id
                        ? 'bg-[#0A3C75] text-white'
                        : 'text-slate-600 hover:bg-[#EEF4FB]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Memuat daftar pertanyaan...
            </div>
          ) : filteredMissing.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-[#EEF4FB] border border-slate-200 text-[#0A3C75] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                Tidak ada pertanyaan pada kategori ini
              </p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Semua pertanyaan warga sudah terjawab dengan baik atau belum ada data yang cocok dengan filter pencarian.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredMissing.map((mq) => (
                <div
                  key={mq.id}
                  className="p-5 hover:bg-[#F6F9FC] transition-colors space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-2">
                        {mq.status === 'open' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F6F9FC] text-[#0A3C75] border border-[#CBD8EA]">
                            <AlertCircle className="w-3 h-3 text-[#0A3C75]" />
                            Perlu Jawaban
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                            <CheckCircle2 className="w-3 h-3" />
                            Sudah Jadi FAQ
                          </span>
                        )}
                        <span className="text-xs font-bold text-[#0A3C75]">
                          {mq.agent_name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          • {formatDateTimeId(mq.created_at)}
                        </span>
                      </div>

                      <div className="mt-2.5 px-3.5 py-2.5 rounded-xl bg-[#F6F9FC] border border-slate-200/90 text-sm font-bold text-slate-900">
                        &ldquo;{mq.question}&rdquo;
                      </div>

                      <div className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1.5">
                        <Globe className="w-3 h-3" />
                        <span>Asal halaman: {mq.visitor_origin}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {mq.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => {
                            setResolvingId(resolvingId === mq.id ? null : mq.id);
                            setResolveAnswer('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          {resolvingId === mq.id ? 'Tutup Form' : 'Jadikan FAQ'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            type: 'missing',
                            id: mq.id,
                            label: `"${mq.question.slice(0, 60)}"`,
                          })
                        }
                        title="Hapus pertanyaan ini"
                        className="p-2 rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-slate-600 hover:border-slate-300 hover:bg-[#F6F9FC] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {resolvingId === mq.id && (
                    <div className="p-4 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-[#0A3C75]">
                          Tulis Jawaban Resmi untuk {mq.agent_name}
                        </label>
                        <span className="text-[11px] text-slate-500">
                          {resolveAnswer.trim().length} karakter
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        value={resolveAnswer}
                        onChange={(e) => setResolveAnswer(e.target.value)}
                        placeholder="Tuliskan jawaban resmi OPD secara jelas. Setelah disimpan, chatbot akan langsung bisa menjawab pertanyaan ini."
                        className="w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setResolvingId(null)}
                          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={submittingResolve || !resolveAnswer.trim()}
                          onClick={() => handleResolveMissing(mq)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {submittingResolve
                            ? 'Menyimpan...'
                            : 'Simpan sebagai FAQ Resmi'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Branded Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EEF4FB] text-slate-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {deleteTarget.type === 'conversation'
                      ? 'Hapus Sesi Percakapan?'
                      : 'Hapus Item Pertanyaan?'}
                  </h3>
                  <p className="text-[11.5px] text-slate-600">
                    Data yang dihapus tidak dapat dikembalikan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Anda yakin ingin menghapus <strong>{deleteTarget.label}</strong>?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={confirmDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A3C75] hover:bg-[#082F5E] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
