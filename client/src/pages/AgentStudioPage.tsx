import React, { useEffect, useRef, useState } from 'react';
import {
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Search,
  Check,
  X,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { Agent } from '../types';
import { BasicTab } from '../components/studio/BasicTab';
import { KnowledgeTab } from '../components/studio/KnowledgeTab';
import { ConfigTab } from '../components/studio/ConfigTab';
import { WidgetEmbedTab } from '../components/studio/WidgetEmbedTab';
import { PlaygroundTab } from '../components/studio/PlaygroundTab';

export type StudioTab =
  | 'basic'
  | 'knowledge'
  | 'config'
  | 'widget_embed'
  | 'playground';

interface AgentStudioPageProps {
  agentId: string;
  agents: Agent[];
  isSuperAdmin?: boolean;
  activeTab: StudioTab;
  onSelectAgent: (agentId: string) => void;
  onTabChange: (tab: StudioTab) => void;
  onOpenAgent: (agentId: string) => void;
  onBack: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onDirtyChange: (dirty: boolean) => void;
  onAgentMutated: () => void;
}

const SECTION_LABELS: Record<
  StudioTab,
  { prefix: string; highlight: string; subtitle: string }
> = {
  basic: {
    prefix: 'Profil &',
    highlight: 'Sambutan',
    subtitle: 'Atur identitas chatbot, instansi OPD, sapaan awal, dan kontak petugas.',
  },
  knowledge: {
    prefix: 'Basis',
    highlight: 'Pengetahuan',
    subtitle: 'Kelola website URL, dokumen PDF/DOCX, FAQ, teks SOP, dan API real-time OPD.',
  },
  config: {
    prefix: 'Pengaturan',
    highlight: 'AI & Router',
    subtitle: 'Pilih cara menyusun jawaban gratis, atur AI Router lintas OPD, dan gaya bahasa.',
  },
  widget_embed: {
    prefix: 'Tampilan &',
    highlight: 'Embed Website',
    subtitle: 'Salin 1 baris script untuk website OPD dan sesuaikan tampilan widget.',
  },
  playground: {
    prefix: 'Uji Coba',
    highlight: 'Chatbot',
    subtitle: 'Simulasikan pertanyaan warga dan lacak sumber dokumen, API, atau AI Router.',
  },
};

export const AgentStudioPage: React.FC<AgentStudioPageProps> = ({
  agentId,
  agents,
  isSuperAdmin = true,
  activeTab,
  onSelectAgent,
  onTabChange,
  onOpenAgent,
  onBack,
  onNotify,
  onDirtyChange,
  onAgentMutated,
}) => {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Clean searchable OPD switcher popover inside the single header
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherQuery, setSwitcherQuery] = useState('');
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(e.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setSwitcherOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [switcherOpen]);

  async function loadAgent() {
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agentId}`);
      setAgent(res.agent);
    } catch (err: any) {
      onNotify(err.message, 'error');
      onBack();
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    onDirtyChange(false);
    loadAgent();
  }, [agentId]);

  function handleAgentUpdated(updated: Agent) {
    setAgent(updated);
    onAgentMutated();
  }

  async function confirmDeleteAgent() {
    if (!agent) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/agents/${agent.id}`, { method: 'DELETE' });
      setShowDeleteModal(false);
      onDirtyChange(false);
      onAgentMutated();
      onNotify(`Chatbot "${agent.name}" telah dihapus.`);
      onBack();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  if (loading || !agent) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Memuat pengaturan chatbot...
      </div>
    );
  }

  const apiBase = window.location.origin.includes('5173')
    ? 'http://localhost:3001'
    : window.location.origin;

  const currentSection = SECTION_LABELS[activeTab];

  // Compact Readiness Checks
  const hasProfile = Boolean(agent.name?.trim() && agent.opd_name?.trim());
  const totalKnowledge =
    (agent.source_count || 0) + (agent.connector_count || 0);
  const hasKnowledge = totalKnowledge > 0;
  const aiReady =
    agent.llm_provider === 'ollama' || Boolean(agent.llm_api_key_set);
  const isPublished = agent.status === 'active';

  const readinessItems: Array<{
    ok: boolean;
    label: string;
    targetTab: StudioTab;
  }> = [
    {
      ok: hasProfile,
      label: hasProfile ? 'Profil lengkap' : 'Lengkapi profil',
      targetTab: 'basic',
    },
    {
      ok: hasKnowledge,
      label: hasKnowledge ? `${totalKnowledge} sumber siap` : 'Belum ada dokumen',
      targetTab: 'knowledge',
    },
    {
      ok: aiReady,
      label: aiReady
        ? agent.llm_provider === 'gemini'
          ? 'Gemini siap'
          : agent.llm_provider === 'groq'
          ? 'Groq siap'
          : 'Ollama Lokal'
        : agent.llm_provider === 'local_rag'
        ? 'AI belum diatur'
        : 'API Key belum diisi',
      targetTab: 'config',
    },
    {
      ok: isPublished,
      label: isPublished ? 'Aktif di website' : 'Nonaktif di website',
      targetTab: 'widget_embed',
    },
  ];

  const filteredSwitcherAgents = agents.filter((opd) => {
    const q = switcherQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      opd.name.toLowerCase().includes(q) ||
      opd.opd_name.toLowerCase().includes(q) ||
      opd.slug.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* ONE Clean Unified Institutional Header Card */}
      <div className="relative bg-white rounded-xl border border-slate-200/90 border-l-[4.5px] border-l-[#0A3C75] px-5 py-4 shadow-[0_1px_8px_rgba(10,60,117,0.05)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Clean Page Title & 1-Line Subtitle */}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              {currentSection.prefix}{' '}
              <span className="text-[#0A3C75]">{currentSection.highlight}</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {currentSection.subtitle}
            </p>
          </div>

          {/* Right: Compact Searchable Chatbot Switcher + Simulasi + Hapus */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {agents.length > 0 && isSuperAdmin ? (
              <div ref={switcherRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen((v) => !v);
                    setSwitcherQuery('');
                  }}
                  className={`inline-flex items-center gap-2.5 pl-2.5 pr-3 py-1.5 rounded-xl border text-left transition-all cursor-pointer max-w-[270px] ${
                    switcherOpen
                      ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                      : 'border-[#CBD8EA] bg-[#F6F9FC] hover:border-[#0A3C75] hover:bg-[#EEF4FB]'
                  }`}
                >
                  <span className="w-6 h-6 rounded-lg bg-[#0A3C75] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                    {agent.widget_config?.avatarText || 'SD'}
                  </span>
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {agent.name}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#0A3C75] shrink-0 transition-transform ${
                      switcherOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {/* Clean Floating Dropdown (Search only appears if > 4 OPDs, keeping small lists ultra-clean!) */}
                {switcherOpen && (
                  <div className="absolute right-0 mt-2 w-72 sm:w-80 z-40 bg-white rounded-2xl border border-[#CBD8EA] shadow-[0_14px_36px_rgba(10,60,117,0.16)] overflow-hidden">
                    {agents.length > 4 && (
                      <div className="p-2.5 border-b border-slate-200/90 bg-[#F6F9FC]">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            autoFocus
                            value={switcherQuery}
                            onChange={(e) => setSwitcherQuery(e.target.value)}
                            placeholder={`Cari dari ${agents.length} chatbot OPD...`}
                            className="w-full pl-8 pr-8 py-1.5 text-xs bg-white rounded-xl border border-[#CBD8EA] focus:border-[#0A3C75] outline-none"
                          />
                          {switcherQuery && (
                            <button
                              type="button"
                              onClick={() => setSwitcherQuery('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {filteredSwitcherAgents.length === 0 ? (
                        <div className="p-5 text-center text-xs text-slate-400">
                          Chatbot tidak ditemukan.
                        </div>
                      ) : (
                        filteredSwitcherAgents.map((opd) => {
                          const selected = opd.id === agent.id;
                          return (
                            <button
                              key={opd.id}
                              type="button"
                              onClick={() => {
                                setSwitcherOpen(false);
                                onSelectAgent(opd.id);
                              }}
                              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                selected ? 'bg-[#EEF4FB]' : 'hover:bg-[#F6F9FC]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-[#0A3C75] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                                  {opd.widget_config?.avatarText || 'SD'}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                      {opd.name}
                                    </span>
                                    {opd.status === 'inactive' && (
                                      <span className="text-[9.5px] font-bold px-1.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] shrink-0">
                                        Nonaktif
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 truncate">
                                    {opd.opd_name}
                                  </div>
                                </div>
                              </div>
                              {selected && (
                                <Check className="w-4 h-4 text-[#0A3C75] shrink-0" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-xl border border-[#CBD8EA] bg-[#F6F9FC] max-w-[270px]">
                <span className="w-6 h-6 rounded-lg bg-[#0A3C75] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                  {agent.widget_config?.avatarText || 'SD'}
                </span>
                <span className="text-xs font-bold text-slate-800 truncate">
                  {agent.name}
                </span>
              </div>
            )}

            <a
              href={`${apiBase}/demo-portal/${agent.slug}`}
              target="_blank"
              rel="noreferrer"
              title="Buka simulasi website OPD"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CBD8EA] text-[#0A3C75] hover:bg-[#EEF4FB] text-xs font-bold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Simulasi</span>
            </a>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                title="Hapus chatbot ini"
                className="p-2 rounded-xl bg-white border border-slate-300 text-slate-600 hover:bg-[#F6F9FC] cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Minimal Single-Line Status Strip */}
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
          {readinessItems.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onTabChange(item.targetTab)}
              className={`inline-flex items-center gap-1.5 font-semibold transition-colors cursor-pointer ${
                item.ok
                  ? 'text-slate-600 hover:text-[#0A3C75]'
                  : 'text-[#0A3C75] hover:text-[#0A3C75]'
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-[#0A3C75] shrink-0" />
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Active Studio Section Content */}
      <div>
        {activeTab === 'basic' && (
          <BasicTab
            agent={agent}
            onUpdated={handleAgentUpdated}
            onNotify={onNotify}
            onDirtyChange={onDirtyChange}
          />
        )}
        {activeTab === 'knowledge' && (
          <KnowledgeTab
            agent={agent}
            onNotify={onNotify}
            onChanged={() => {
              loadAgent();
              onAgentMutated();
            }}
          />
        )}
        {activeTab === 'config' && (
          <ConfigTab
            agent={agent}
            isSuperAdmin={isSuperAdmin}
            onUpdated={handleAgentUpdated}
            onNotify={onNotify}
            onDirtyChange={onDirtyChange}
            onOpenAgent={onOpenAgent}
          />
        )}
        {activeTab === 'widget_embed' && (
          <WidgetEmbedTab
            agent={agent}
            onUpdated={handleAgentUpdated}
            onNotify={onNotify}
            onDirtyChange={onDirtyChange}
          />
        )}
        {activeTab === 'playground' && (
          <PlaygroundTab
            agent={agent}
            onNotify={onNotify}
            onKnowledgeAdded={() => {
              loadAgent();
              onAgentMutated();
            }}
          />
        )}
      </div>

      {/* Safe Branded Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EEF4FB] text-slate-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Hapus Chatbot Permanen?
                  </h3>
                  <p className="text-[11.5px] text-slate-600">
                    Tindakan ini tidak dapat dibatalkan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Anda akan menghapus chatbot <strong>{agent.name}</strong> (
                {agent.opd_name}). Seluruh data berikut juga akan ikut terhapus
                permanen:
              </p>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-base font-extrabold text-slate-900">
                    {agent.source_count || 0}
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    Dokumen / URL
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-base font-extrabold text-slate-900">
                    {agent.connector_count || 0}
                  </div>
                  <div className="text-[10.5px] text-slate-500">API Live</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-base font-extrabold text-slate-900">
                    {agent.conversation_count || 0}
                  </div>
                  <div className="text-[10.5px] text-slate-500">Percakapan</div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={confirmDeleteAgent}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A3C75] hover:bg-[#082F5E] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
