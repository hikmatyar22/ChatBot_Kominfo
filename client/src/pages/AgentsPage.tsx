import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  ExternalLink,
  X,
  GitBranch,
  Plug,
  Bot,
  Settings2,
  RotateCcw,
  Copy,
  CopyPlus,
  Check,
  BookOpen,
  Info,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { Agent } from '../types';
import { PageBanner } from '../components/PageBanner';

interface AgentsPageProps {
  isSuperAdmin?: boolean;
  onOpenAgent: (agentId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onAgentsChanged?: () => void;
}

function providerLabel(provider?: string): string {
  if (provider === 'gemini') return 'Gemini Free';
  if (provider === 'groq') return 'Groq Free';
  if (provider === 'ollama') return 'Ollama Lokal';
  return 'AI Belum Diatur';
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  isSuperAdmin = true,
  onOpenAgent,
  onNotify,
  onAgentsChanged,
}) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'super' | 'specialized'>('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 8;
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);

  const [newForm, setNewForm] = useState({
    name: '',
    opd_name: '',
    description: '',
    agent_role: 'specialized' as 'specialized' | 'super',
    enable_router: false,
    routing_keywords: '',
  });

  const apiBase = window.location.origin.includes('5173')
    ? 'http://localhost:3001'
    : window.location.origin;

  async function loadAgents() {
    setLoading(true);
    try {
      const res = await apiRequest<{ agents: Agent[] }>('/api/agents');
      setAgents(res.agents);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAgents();
  }, []);

  function copyEmbed(slug: string, name: string) {
    const snippet = `<script src="${apiBase}/widget.js" data-agent="${slug}"></script>`;
    navigator.clipboard.writeText(snippet);
    setCopiedSlug(slug);
    onNotify(`Kode embed untuk "${name}" berhasil disalin!`);
    setTimeout(() => setCopiedSlug(null), 1800);
  }

  async function handleToggleStatus(agent: Agent) {
    const nextStatus = agent.status === 'active' ? 'inactive' : 'active';
    setTogglingId(agent.id);
    try {
      await apiRequest(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      setAgents((prev) =>
        prev.map((a) => (a.id === agent.id ? { ...a, status: nextStatus } : a))
      );
      onNotify(
        nextStatus === 'active'
          ? `Chatbot "${agent.name}" diaktifkan kembali.`
          : `Chatbot "${agent.name}" dinonaktifkan sementara.`
      );
      onAgentsChanged?.();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDuplicate(agent: Agent) {
    setDuplicatingId(agent.id);
    try {
      const res = await apiRequest<{ agent: Agent }>(
        `/api/agents/${agent.id}/duplicate`,
        { method: 'POST' }
      );
      onNotify(
        `Chatbot "${res.agent.name}" berhasil diduplikasi! Silakan sesuaikan nama & OPD-nya.`
      );
      onAgentsChanged?.();
      onOpenAgent(res.agent.id);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newForm.name.trim()) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ agent: Agent }>('/api/agents', {
        method: 'POST',
        body: JSON.stringify({
          ...newForm,
          tone: 'ramah',
          primaryColor: '#0A3C75',
        }),
      });
      setShowCreate(false);
      setNewForm({
        name: '',
        opd_name: '',
        description: '',
        agent_role: 'specialized',
        enable_router: false,
        routing_keywords: '',
      });
      onNotify(`Chatbot "${res.agent.name}" berhasil dibuat!`);
      onAgentsChanged?.();
      onOpenAgent(res.agent.id);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter]);

  const hasFilter = search.trim() !== '' || roleFilter !== 'all';

  const filtered = agents.filter((a) => {
    const q = search.toLowerCase().trim();
    const matchText =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.opd_name.toLowerCase().includes(q) ||
      a.slug.toLowerCase().includes(q);
    const matchRole = roleFilter === 'all' || a.agent_role === roleFilter;
    return matchText && matchRole;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="space-y-5">
      {/* Page Banner — Single Primary CTA */}
      <PageBanner
        titlePrefix={isSuperAdmin ? 'Data' : 'Chatbot'}
        titleHighlight={isSuperAdmin ? 'Chatbot OPD' : 'OPD Saya'}
        subtitle={
          isSuperAdmin
            ? 'Buat, atur basis pengetahuan, dan kelola kode embed untuk seluruh asisten virtual OPD di lingkungan Pemerintah Kabupaten Sleman.'
            : 'Kelola profil, basis pengetahuan, API live, dan kode embed untuk asisten virtual OPD yang ditugaskan kepada akun Anda.'
        }
        actions={
          isSuperAdmin ? (
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Chatbot Baru
            </button>
          ) : undefined
        }
      />

      {/* Clean Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-[0_2px_10px_rgba(10,60,117,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama chatbot, nama OPD, atau ID embed..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50/70 rounded-xl border border-slate-200 focus:bg-white focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>

          {isSuperAdmin && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="px-3.5 py-2 text-xs sm:text-sm bg-white rounded-xl border border-slate-200 text-slate-700 font-medium focus:border-[#0A3C75] outline-none"
            >
              <option value="all">Semua Jenis Chatbot</option>
              <option value="super">Super Agent (Portal Utama)</option>
              <option value="specialized">Specialized (Khusus 1 OPD)</option>
            </select>
          )}

          <button
            type="button"
            disabled={!hasFilter}
            onClick={() => {
              setSearch('');
              setRoleFilter('all');
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-all shrink-0 ${
              hasFilter
                ? 'bg-[#EEF4FB] border-[#CBD8EA] text-[#0A3C75] hover:bg-[#E2ECF8] cursor-pointer'
                : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="hidden xl:flex items-center gap-2 text-[11.5px] text-slate-500 bg-[#F6F9FC] border border-slate-200/90 px-3 py-2 rounded-xl shrink-0">
          <Info className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
          <span>
            Klik <strong>ID Embed</strong> untuk salin script, atau <strong>Atur Studio</strong> untuk setup lengkap.
          </span>
        </div>
      </div>

      {/* Structured Precision Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-[0_2px_12px_rgba(10,60,117,0.04)]">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Daftar Chatbot OPD Terdaftar
              </h2>
              <p className="text-xs text-slate-500">
                Setiap chatbot memiliki basis pengetahuan terisolasi sesuai tugas pokok masing-masing instansi.
              </p>
            </div>
          </div>
          <span className="px-3.5 py-1.5 rounded-full bg-white border border-[#CBD8EA] text-xs font-bold text-[#0A3C75] self-start sm:self-auto shrink-0">
            Menampilkan {filtered.length} dari {agents.length} Chatbot
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Memuat data chatbot...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700">
              Tidak ada chatbot yang sesuai filter.
            </p>
            <p className="text-xs text-slate-500">
              Coba ubah kata kunci pencarian atau klik Reset untuk melihat semua chatbot OPD.
            </p>
          </div>
        ) : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/70">
                  <th className="py-3 pl-4 pr-2">Chatbot &amp; Instansi</th>
                  <th className="py-3 px-2.5">ID Embed</th>
                  <th className="py-3 px-2.5">Peran &amp; AI</th>
                  <th className="py-3 px-2.5">Basis Data</th>
                  <th className="py-3 px-2.5">Status</th>
                  <th className="py-3 pl-2 pr-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((agent) => {
                  const color = agent.widget_config?.primaryColor || '#0D62BA';
                  const isCopied = copiedSlug === agent.slug;
                  return (
                    <tr
                      key={agent.id}
                      className="hover:bg-[#F6F9FC] transition-colors"
                    >
                      {/* Col 1: Identity */}
                      <td className="py-3.5 pl-4 pr-2 max-w-[260px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#0A3C75] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                            {agent.widget_config?.avatarText || 'SD'}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenAgent(agent.id)}
                              className="font-bold text-slate-900 hover:text-[#0A3C75] text-[13px] text-left truncate block max-w-[205px] cursor-pointer transition-colors"
                            >
                              {agent.name}
                            </button>
                            <div className="text-[11.5px] text-slate-500 truncate max-w-[205px] mt-0.5">
                              {agent.opd_name}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Click-to-copy Embed ID */}
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => copyEmbed(agent.slug, agent.name)}
                          title="Klik untuk menyalin tag <script> embed"
                          className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-bold px-2.5 py-1 rounded-lg bg-[#EEF4FB] hover:bg-[#E2ECF8] text-[#0A3C75] border border-[#CBD8EA] transition-colors cursor-pointer"
                        >
                          <span className="max-w-[130px] truncate">{agent.slug}</span>
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-70 shrink-0" />
                          )}
                        </button>
                      </td>

                      {/* Col 3: Role + AI Engine */}
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        {agent.agent_role === 'super' ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                            <GitBranch className="w-3 h-3" />
                            {agent.enable_router
                              ? 'Super Agent • Router'
                              : 'Super Agent'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            Khusus 1 OPD
                          </span>
                        )}
                        <div className="text-[11px] text-slate-500 mt-1">
                          AI:{' '}
                          <strong className="text-slate-700">
                            {providerLabel(agent.llm_provider)}
                          </strong>
                        </div>
                      </td>

                      {/* Col 4: Human-readable Knowledge & API */}
                      <td className="py-3.5 px-2.5 whitespace-nowrap text-xs">
                        {(agent.source_count || 0) === 0 ? (
                          <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full bg-[#F6F9FC] border border-[#CBD8EA] text-[#0A3C75] text-[10.5px]">
                            <BookOpen className="w-3 h-3 text-[#0A3C75]" />
                            <span>0 Dokumen</span>
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800 text-[12px]">
                            <BookOpen className="w-3.5 h-3.5 text-[#0A3C75]" />
                            <span>{agent.source_count} Dokumen / URL</span>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-[11px] text-[#0A3C75] font-medium mt-0.5">
                          <Plug className="w-3 h-3" />
                          <span>{agent.connector_count || 0} API Live</span>
                        </div>
                      </td>

                      {/* Col 5: Unmistakable Toggle Switch */}
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={agent.status === 'active'}
                            disabled={!isSuperAdmin || togglingId === agent.id}
                            title={
                              isSuperAdmin
                                ? 'Ubah status aktif/nonaktif chatbot'
                                : 'Status aktif/nonaktif dikelola oleh Super Admin Diskominfo'
                            }
                            onClick={() => handleToggleStatus(agent)}
                            className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors ${
                              isSuperAdmin ? 'cursor-pointer' : 'cursor-not-allowed'
                            } disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#0A3C75]/20 ${
                              agent.status === 'active'
                                ? 'bg-[#0A3C75]'
                                : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                                agent.status === 'active'
                                  ? 'translate-x-5'
                                  : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                          <span
                            className={`text-[11.5px] font-bold ${
                              agent.status === 'active'
                                ? 'text-[#0A3C75]'
                                : 'text-slate-500'
                            }`}
                          >
                            {agent.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      </td>

                      {/* Col 6: Compact Clear Actions (Zero Overflow!) */}
                      <td className="py-3.5 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isSuperAdmin && (
                            <button
                              type="button"
                              disabled={duplicatingId === agent.id}
                              onClick={() => handleDuplicate(agent)}
                              title="Duplikat pengaturan chatbot ini ke OPD baru"
                              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-500 hover:text-[#0A3C75] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <a
                            href={`${apiBase}/demo-portal/${agent.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Buka simulasi website OPD dengan widget aktif"
                            className="p-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-500 hover:text-[#0A3C75] transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            onClick={() => onOpenAgent(agent.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                            Atur
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                Halaman <strong className="text-slate-800">{safePage}</strong> dari{' '}
                <strong className="text-slate-800">{totalPages}</strong> ({filtered.length} chatbot)
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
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

      {/* Create Agent Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="sleman-card-header px-6 py-4 border-b border-slate-200/90 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Tambah Chatbot <span className="text-[#0A3C75]">OPD Baru</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chatbot baru memiliki ruang basis pengetahuan terisolasi sendiri.
                </p>
              </div>
              <button
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Chatbot *
                </label>
                <input
                  type="text"
                  required
                  value={newForm.name}
                  onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                  placeholder="Contoh: SIDA Perizinan DPMPTSP Sleman"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Instansi / OPD *
                </label>
                <input
                  type="text"
                  required
                  value={newForm.opd_name}
                  onChange={(e) =>
                    setNewForm({ ...newForm, opd_name: e.target.value })
                  }
                  placeholder="Contoh: Dinas Penanaman Modal dan PTSP Kab. Sleman"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Deskripsi Tugas Chatbot
                </label>
                <textarea
                  rows={2}
                  value={newForm.description}
                  onChange={(e) =>
                    setNewForm({ ...newForm, description: e.target.value })
                  }
                  placeholder="Contoh: Menjawab pertanyaan warga seputar izin usaha, NIB, dan layanan MPP Sleman."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Peran Chatbot
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setNewForm({
                        ...newForm,
                        agent_role: 'specialized',
                        enable_router: false,
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      newForm.agent_role === 'specialized'
                        ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      Specialized Agent (OPD)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Fokus 1 dinas/website dengan basis pengetahuan terisolasi.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setNewForm({
                        ...newForm,
                        agent_role: 'super',
                        enable_router: true,
                        routing_keywords: '',
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      newForm.agent_role === 'super'
                        ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      Super Agent (Portal Utama)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Pintu utama yang bisa meneruskan pertanyaan ke OPD lain via AI Router.
                    </p>
                  </button>
                </div>
              </div>

              {newForm.agent_role === 'specialized' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Kata Kunci Topik OPD (Opsional)
                  </label>
                  <input
                    type="text"
                    value={newForm.routing_keywords}
                    onChange={(e) =>
                      setNewForm({ ...newForm, routing_keywords: e.target.value })
                    }
                    placeholder="Contoh: perizinan, nib, izin usaha, mpp"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Membantu Super Agent mengenali kapan pertanyaan warga harus diarahkan ke OPD ini.
                  </p>
                </div>
              )}

              <p className="text-[11px] text-slate-500 bg-[#F6F9FC] border border-slate-200/90 rounded-xl px-3.5 py-2.5">
                Dokumen/URL, gaya bahasa, mesin AI, API Tool, dan warna widget dapat diatur lengkap di halaman <strong>Studio Setup</strong> setelah chatbot dibuat.
              </p>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Membuat...' : 'Buat & Mulai Setup'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
