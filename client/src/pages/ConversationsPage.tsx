import React, { useEffect, useState } from 'react';
import {
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Search,
  X,
  Clock,
  Globe,
  Bot,
  Save,
  Inbox,
  Eye,
  RotateCcw,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  PenLine,
} from 'lucide-react';
import { apiRequest } from '../api';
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

const PAGE_SIZE = 8;

function formatDateTimeId(raw?: string): string {
  if (!raw) return '-';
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

export const ConversationsPage: React.FC<ConversationsPageProps> = ({
  mode,
  onNotify,
  onRefreshBadge,
}) => {
  const isLogs = mode === 'logs';
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [loading, setLoading] = useState(true);

  // Conversations state (server-side filtered & paginated)
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [convTotal, setConvTotal] = useState(0);
  const [convTotalPages, setConvTotalPages] = useState(1);
  const [topQuestions, setTopQuestions] = useState<
    Array<{ question: string; count: number }>
  >([]);
  const [convSearch, setConvSearch] = useState('');
  const [debouncedConvSearch, setDebouncedConvSearch] = useState('');
  const [convStatusFilter, setConvStatusFilter] = useState<
    'all' | 'answered' | 'unanswered'
  >('all');
  const [convPeriod, setConvPeriod] = useState<'all' | 'today' | '7d' | '30d'>(
    'all'
  );
  const [convPage, setConvPage] = useState(1);

  // Transcript detail modal
  const [viewingConv, setViewingConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Missing questions state
  const [missingList, setMissingList] = useState<MissingQuestion[]>([]);
  const [missingFilter, setMissingFilter] = useState<'all' | 'open' | 'resolved'>(
    'all'
  );
  const [missingSearch, setMissingSearch] = useState('');
  const [missingPage, setMissingPage] = useState(1);

  // Answer modal for missing question
  const [resolvingItem, setResolvingItem] = useState<MissingQuestion | null>(
    null
  );
  const [resolveAnswer, setResolveAnswer] = useState('');
  const [resolveError, setResolveError] = useState('');
  const [submittingResolve, setSubmittingResolve] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'conversation' | 'bulk_conversations' | 'missing' | 'bulk_missing';
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!convSearch.trim()) {
      setDebouncedConvSearch('');
      return;
    }
    const timer = setTimeout(() => setDebouncedConvSearch(convSearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [convSearch]);

  async function loadAll() {
    setLoading(true);
    try {
      const convParams = new URLSearchParams({
        page: String(convPage),
        limit: String(PAGE_SIZE),
        status: convStatusFilter,
        period: convPeriod,
      });
      if (selectedAgentId) convParams.set('agentId', selectedAgentId);
      if (debouncedConvSearch) convParams.set('search', debouncedConvSearch);

      const [agRes, convRes, mqRes] = await Promise.all([
        apiRequest<{ agents: Agent[] }>('/api/agents'),
        apiRequest<{
          conversations: ConversationItem[];
          total?: number;
          totalPages?: number;
          topQuestions?: Array<{ question: string; count: number }>;
        }>(`/api/conversations?${convParams.toString()}`),
        apiRequest<{ missingQuestions: MissingQuestion[] }>(
          `/api/missing-questions${selectedAgentId ? `?agentId=${encodeURIComponent(selectedAgentId)}` : ''}`
        ),
      ]);
      setAgents(agRes.agents);
      setConversations(convRes.conversations);
      setConvTotal(convRes.total ?? convRes.conversations.length);
      setConvTotalPages(Math.max(1, convRes.totalPages ?? 1));
      setTopQuestions(convRes.topQuestions || []);
      setMissingList(mqRes.missingQuestions);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [selectedAgentId, convPage, convStatusFilter, convPeriod, debouncedConvSearch]);

  useEffect(() => {
    setConvPage(1);
  }, [debouncedConvSearch, convStatusFilter, convPeriod, selectedAgentId]);

  useEffect(() => {
    setMissingPage(1);
  }, [missingSearch, missingFilter, selectedAgentId]);

  async function openTranscript(conv: ConversationItem) {
    setViewingConv(conv);
    setMessages([]);
    setLoadingMsgs(true);
    try {
      const res = await apiRequest<{ messages: ChatMessageRecord[] }>(
        `/api/conversations/${conv.id}/messages`
      );
      setMessages(res.messages);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoadingMsgs(false);
    }
  }

  function openResolveModal(mq: MissingQuestion) {
    setResolvingItem(mq);
    setResolveAnswer('');
    setResolveError('');
  }

  async function handleResolveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resolvingItem) return;
    setResolveError('');
    if (resolveAnswer.trim().length < 10) {
      setResolveError(
        'Jawaban resmi wajib diisi minimal 10 karakter agar jelas bagi warga.'
      );
      return;
    }
    setSubmittingResolve(true);
    try {
      await apiRequest(`/api/missing-questions/${resolvingItem.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ answer: resolveAnswer.trim() }),
      });
      onNotify(
        `Jawaban resmi disimpan ke Tanya Jawab ${resolvingItem.agent_name}.`
      );
      setResolvingItem(null);
      setResolveAnswer('');
      await loadAll();
      onRefreshBadge();
    } catch (err: any) {
      setResolveError(err.message || 'Gagal menyimpan jawaban resmi.');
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
        if (viewingConv?.id === deleteTarget.id) {
          setViewingConv(null);
        }
        onNotify('Riwayat percakapan berhasil dihapus.');
      } else if (deleteTarget.type === 'bulk_conversations') {
        const q = selectedAgentId
          ? `?agentId=${encodeURIComponent(selectedAgentId)}`
          : '';
        const res = await apiRequest<{ deletedCount?: number }>(
          `/api/conversations${q}`,
          { method: 'DELETE' }
        );
        setViewingConv(null);
        setConvPage(1);
        onNotify(
          `${res.deletedCount ?? 0} sesi percakapan berhasil dibersihkan.`
        );
      } else if (deleteTarget.type === 'bulk_missing') {
        const q = selectedAgentId
          ? `?agentId=${encodeURIComponent(selectedAgentId)}`
          : '';
        const res = await apiRequest<{ deletedCount?: number }>(
          `/api/missing-questions${q}`,
          { method: 'DELETE' }
        );
        setMissingPage(1);
        onNotify(
          `${res.deletedCount ?? 0} pertanyaan evaluasi berhasil dibersihkan.`
        );
      } else {
        await apiRequest(`/api/missing-questions/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onNotify('Pertanyaan berhasil dihapus.');
      }
      setDeleteTarget(null);
      await loadAll();
      onRefreshBadge();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  const hasConvFilter =
    convSearch.trim() !== '' ||
    convStatusFilter !== 'all' ||
    convPeriod !== 'all' ||
    selectedAgentId !== '';

  const safeConvPage = Math.min(convPage, convTotalPages);

  // Filtering: Missing Questions
  const hasMissingFilter =
    missingSearch.trim() !== '' ||
    missingFilter !== 'all' ||
    selectedAgentId !== '';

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

  const missingTotalPages = Math.max(
    1,
    Math.ceil(filteredMissing.length / PAGE_SIZE)
  );
  const safeMissingPage = Math.min(missingPage, missingTotalPages);
  const paginatedMissing = filteredMissing.slice(
    (safeMissingPage - 1) * PAGE_SIZE,
    safeMissingPage * PAGE_SIZE
  );

  const openCount = missingList.filter((m) => m.status === 'open').length;

  return (
    <div className="space-y-5">
      {/* Formal Diskominfo Masthead */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/20 text-white flex items-center justify-center shrink-0">
              {isLogs ? (
                <MessageSquare className="w-5 h-5" />
              ) : (
                <AlertCircle className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/90">
                Pemantauan Layanan Informasi Publik
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                {isLogs ? 'Riwayat Percakapan' : 'Evaluasi & Tanya Jawab'}
              </h1>
              <p className="text-xs sm:text-[13px] text-sky-100/85 mt-0.5">
                {isLogs
                  ? 'Daftar percakapan warga dengan chatbot. Klik tombol Lihat untuk membaca isi percakapan lengkap.'
                  : 'Daftar pertanyaan warga yang belum bisa dijawab chatbot. Klik Jawab untuk menambahkannya ke basis pengetahuan.'}
              </p>
            </div>
          </div>

          {agents.length > 1 && (
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="px-3.5 py-2 text-xs font-bold bg-white rounded-lg border border-white/20 text-[#0A3C75] outline-none shadow-2xs self-start md:self-auto shrink-0"
            >
              <option value="">Semua Chatbot OPD</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* VIEW 1: RIWAYAT PERCAKAPAN (1 Kartu Tabel Bersih + Modal Detail) */}
      {isLogs ? (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    Daftar Sesi Percakapan Warga
                  </h2>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0 tabular-nums">
                    {convTotal}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Klik ikon mata untuk membaca detail tanya-jawab dan sumber dokumennya
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={(e) => setConvSearch(e.target.value)}
                  placeholder="Cari pertanyaan atau chatbot..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>

              <select
                value={convPeriod}
                onChange={(e) => setConvPeriod(e.target.value as any)}
                className="px-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] text-slate-700 font-semibold focus:border-[#0A3C75] outline-none"
              >
                <option value="all">Semua Waktu</option>
                <option value="today">Hari Ini</option>
                <option value="7d">7 Hari Terakhir</option>
                <option value="30d">30 Hari Terakhir</option>
              </select>

              <select
                value={convStatusFilter}
                onChange={(e) => setConvStatusFilter(e.target.value as any)}
                className="px-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] text-slate-700 font-semibold focus:border-[#0A3C75] outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="answered">Terjawab</option>
                <option value="unanswered">Ada Belum Terjawab</option>
              </select>

              <button
                type="button"
                disabled={!hasConvFilter}
                onClick={() => {
                  setConvSearch('');
                  setDebouncedConvSearch('');
                  setConvStatusFilter('all');
                  setConvPeriod('all');
                  setSelectedAgentId('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold shrink-0 transition-colors ${
                  hasConvFilter
                    ? 'bg-white border-[#0A3C75] text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer'
                    : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Atur Ulang
              </button>

              {convTotal > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const scopeName = selectedAgentId
                      ? agents.find((a) => a.id === selectedAgentId)?.name || 'chatbot terpilih'
                      : 'semua chatbot yang tampil';
                    setDeleteTarget({
                      type: 'bulk_conversations',
                      id: selectedAgentId || 'all',
                      label: `seluruh riwayat percakapan pada ${scopeName}`,
                    });
                  }}
                  title="Bersihkan seluruh riwayat percakapan pada cakupan chatbot aktif"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-600 hover:border-red-600 text-red-700 hover:text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {topQuestions.length > 0 && (
            <div className="px-5 py-2.5 bg-[#F8FAFD] border-b border-slate-200/70 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                Pertanyaan Terbanyak:
              </span>
              {topQuestions.map((tq) => {
                const isSelected =
                  convSearch.trim().toLowerCase() === tq.question.toLowerCase();
                return (
                  <button
                    key={tq.question}
                    type="button"
                    onClick={() =>
                      setConvSearch(isSelected ? '' : tq.question)
                    }
                    title={`Klik untuk menyaring sesi dengan "${tq.question}"`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer max-w-[260px] ${
                      isSelected
                        ? 'bg-[#0A3C75] text-white border-[#0A3C75]'
                        : 'bg-white border-[#CBD8EA] text-slate-700 hover:border-[#0A3C75] hover:text-[#0A3C75]'
                    }`}
                  >
                    <span className="truncate">{tq.question}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-[#EEF4FB] text-[#0A3C75]'
                      }`}
                    >
                      {tq.count}x
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Memuat riwayat percakapan...
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#EEF4FB] border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center mx-auto mb-3">
                <Inbox className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Belum Ada Riwayat Percakapan
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Percakapan warga dari widget website OPD maupun uji coba akan tampil otomatis di sini.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-[#F8FAFD]">
                      <th className="py-3 pl-5 pr-3">Pertanyaan &amp; Layanan</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Waktu</th>
                      <th className="py-3 pl-3 pr-5 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {conversations.map((c) => {
                      const hasUnanswered = (c.unanswered_count || 0) > 0;
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-[#F8FBFF] transition-colors"
                        >
                          <td className="py-3.5 pl-5 pr-3 max-w-md">
                            <button
                              type="button"
                              onClick={() => openTranscript(c)}
                              className="text-left group cursor-pointer block w-full"
                            >
                              <div className="font-bold text-slate-900 group-hover:text-[#0A3C75] text-[13.5px] line-clamp-1 transition-colors">
                                {c.last_question || '(Sesi percakapan baru)'}
                              </div>
                              <div className="mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
                                <span className="font-semibold text-[#0A3C75]">
                                  {c.agent_name}
                                </span>
                                <span className="text-slate-300">•</span>
                                <span className="inline-flex items-center gap-1">
                                  <Globe className="w-3 h-3" />
                                  {c.visitor_origin}
                                </span>
                                <span className="text-slate-300">•</span>
                                <span>{c.message_count} pesan</span>
                              </div>
                            </button>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {hasUnanswered ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                {c.unanswered_count} Belum Terjawab
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                Terjawab
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              {formatDateTimeId(c.updated_at)}
                            </span>
                          </td>

                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openTranscript(c)}
                                title="Lihat isi percakapan"
                                aria-label="Lihat isi percakapan"
                                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-[#0A3C75] hover:bg-[#082F5E] text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" strokeWidth={2.2} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'conversation',
                                    id: c.id,
                                    label: `sesi percakapan pada ${c.agent_name}`,
                                  })
                                }
                                title="Hapus sesi percakapan"
                                aria-label="Hapus sesi percakapan"
                                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-red-600 hover:bg-red-700 text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={2.2} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {convTotalPages > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 bg-[#F8FAFD] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    Halaman <strong className="text-slate-800">{safeConvPage}</strong> dari{' '}
                    <strong className="text-slate-800">{convTotalPages}</strong> ({convTotal} sesi)
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeConvPage <= 1}
                      onClick={() => setConvPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={safeConvPage >= convTotalPages}
                      onClick={() =>
                        setConvPage((p) => Math.min(convTotalPages, p + 1))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                    >
                      Berikutnya
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* VIEW 2: EVALUASI & TANYA JAWAB (1 Kartu Tabel Bersih + Modal Jawab) */
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    Daftar Pertanyaan Belum Terjawab
                  </h2>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0 tabular-nums">
                    {openCount} perlu dijawab
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Klik tombol Jawab agar chatbot langsung mempelajari jawaban resminya
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={missingSearch}
                  onChange={(e) => setMissingSearch(e.target.value)}
                  placeholder="Cari pertanyaan atau chatbot..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>

              <select
                value={missingFilter}
                onChange={(e) => setMissingFilter(e.target.value as any)}
                className="px-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] text-slate-700 font-semibold focus:border-[#0A3C75] outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="open">Perlu Jawaban</option>
                <option value="resolved">Sudah Dijawab</option>
              </select>

              <button
                type="button"
                disabled={!hasMissingFilter}
                onClick={() => {
                  setMissingSearch('');
                  setMissingFilter('all');
                  setSelectedAgentId('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold shrink-0 transition-colors ${
                  hasMissingFilter
                    ? 'bg-white border-[#0A3C75] text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer'
                    : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Atur Ulang
              </button>

              {missingList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const scopeName = selectedAgentId
                      ? agents.find((a) => a.id === selectedAgentId)?.name || 'chatbot terpilih'
                      : 'semua chatbot yang tampil';
                    setDeleteTarget({
                      type: 'bulk_missing',
                      id: selectedAgentId || 'all',
                      label: `seluruh daftar evaluasi pada ${scopeName}`,
                    });
                  }}
                  title="Bersihkan seluruh daftar evaluasi pada cakupan chatbot aktif"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-600 hover:border-red-600 text-red-700 hover:text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Memuat daftar pertanyaan...
            </div>
          ) : filteredMissing.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Tidak Ada Pertanyaan yang Menunggu Jawaban
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Semua pertanyaan warga sudah terjawab dengan baik atau belum ada data yang cocok dengan filter.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-[#F8FAFD]">
                      <th className="py-3 pl-5 pr-3">Pertanyaan Warga</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Waktu</th>
                      <th className="py-3 pl-3 pr-5 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedMissing.map((mq) => (
                      <tr
                        key={mq.id}
                        className="hover:bg-[#F8FBFF] transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 max-w-md">
                          <div className="font-bold text-slate-900 text-[13.5px] leading-snug">
                            &ldquo;{mq.question}&rdquo;
                          </div>
                          <div className="mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-semibold text-[#0A3C75]">
                              {mq.agent_name}
                            </span>
                            {(mq.ask_count || 1) > 1 && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="px-2 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] text-[10.5px] font-bold tabular-nums">
                                  Ditanyakan {mq.ask_count}x
                                </span>
                              </>
                            )}
                            <span className="text-slate-300">•</span>
                            <span className="inline-flex items-center gap-1">
                              <Globe className="w-3 h-3" />
                              {mq.visitor_origin}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {mq.status === 'open' ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                              Perlu Jawaban
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Sudah Dijawab
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {formatDateTimeId(mq.created_at)}
                          </span>
                        </td>

                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {mq.status === 'open' && (
                              <button
                                type="button"
                                onClick={() => openResolveModal(mq)}
                                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg sleman-btn-primary text-xs font-bold cursor-pointer"
                              >
                                <PenLine className="w-3.5 h-3.5" />
                                Jawab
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
                              title="Hapus pertanyaan"
                              aria-label="Hapus pertanyaan"
                              className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-red-600 hover:bg-red-700 text-white shadow-xs transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" strokeWidth={2.2} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {missingTotalPages > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 bg-[#F8FAFD] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    Halaman <strong className="text-slate-800">{safeMissingPage}</strong> dari{' '}
                    <strong className="text-slate-800">{missingTotalPages}</strong> ({filteredMissing.length} pertanyaan)
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeMissingPage <= 1}
                      onClick={() => setMissingPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={safeMissingPage >= missingTotalPages}
                      onClick={() =>
                        setMissingPage((p) => Math.min(missingTotalPages, p + 1))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                    >
                      Berikutnya
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal Detail Transkrip Percakapan */}
      {viewingConv && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    {viewingConv.agent_name}
                  </h3>
                  <div className="text-[11.5px] text-slate-500 flex items-center flex-wrap gap-1.5 mt-0.5">
                    <span>{viewingConv.visitor_origin}</span>
                    <span>•</span>
                    <span>{formatDateTimeId(viewingConv.updated_at)}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingConv(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-[#F8FAFD] space-y-4">
              {loadingMsgs ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Memuat isi percakapan...
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Tidak ada pesan pada sesi ini.
                </div>
              ) : (
                messages.map((m) => {
                  const isUser = m.role === 'user';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div className="text-[10.5px] font-semibold text-slate-400 mb-1 px-1">
                        {isUser ? 'Warga' : viewingConv.agent_name} •{' '}
                        {formatTimeShort(m.created_at)}
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed shadow-2xs ${
                          isUser
                            ? 'bg-[#0A3C75] text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        <div>{renderFormattedText(m.content)}</div>

                        {!isUser && (
                          <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {m.answered ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                Terjawab
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                <AlertCircle className="w-3 h-3 text-amber-600" />
                                Belum Terjawab
                              </span>
                            )}

                            {m.citations && m.citations.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA] font-medium">
                                <BookOpen className="w-3 h-3" />
                                Sumber: {m.citations.map((c) => c.title).join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setViewingConv(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Jawaban Resmi */}
      {resolvingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleResolveSubmit}
            noValidate
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Tambah Jawaban Resmi
                </h3>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  Jawaban otomatis tersimpan ke basis pengetahuan {resolvingItem.agent_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResolvingItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA]">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#0A3C75]">
                  Pertanyaan Warga
                </div>
                <p className="text-sm font-bold text-slate-900 mt-1">
                  &ldquo;{resolvingItem.question}&rdquo;
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Jawaban Resmi Instansi *
                  </label>
                  <span
                    className={`text-[11px] font-medium ${
                      resolveError ? 'text-red-600' : 'text-slate-500'
                    }`}
                  >
                    {resolveAnswer.trim().length} karakter (min. 10)
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={resolveAnswer}
                  onChange={(e) => {
                    setResolveAnswer(e.target.value);
                    if (resolveError) setResolveError('');
                  }}
                  placeholder="Tuliskan jawaban resmi yang jelas dan mudah dipahami warga..."
                  className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                    resolveError
                      ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                      : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                  }`}
                />
                {resolveError && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {resolveError}
                  </p>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-[#F8FAFD] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolvingItem(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingResolve}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg sleman-btn-primary text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {submittingResolve ? 'Menyimpan...' : 'Simpan Jawaban'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                {deleteTarget.type === 'missing' || deleteTarget.type === 'bulk_missing'
                  ? 'Hapus Pertanyaan'
                  : 'Hapus Riwayat Percakapan'}
              </h3>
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
                Anda yakin ingin menghapus <strong>{deleteTarget.label}</strong>? Data yang dihapus tidak dapat dikembalikan.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={confirmDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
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
