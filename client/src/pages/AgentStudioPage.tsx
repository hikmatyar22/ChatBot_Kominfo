import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Search,
  Check,
  X,
  FileCog,
  BookOpen,
  Cpu,
  Palette,
  FlaskConical,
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
  { title: string; subtitle: string; icon: React.ReactNode }
> = {
  basic: {
    title: 'Profil & Sambutan',
    subtitle: 'Atur identitas chatbot, instansi OPD, sapaan awal, dan kontak resmi petugas.',
    icon: <FileCog className="w-5 h-5" />,
  },
  knowledge: {
    title: 'Basis Pengetahuan',
    subtitle: 'Kelola tautan website OPD, dokumen resmi, tanya jawab, teks SOP, dan integrasi API.',
    icon: <BookOpen className="w-5 h-5" />,
  },
  config: {
    title: 'Pengaturan AI',
    subtitle: 'Pilih penyedia layanan AI, model aktif, dan mode jawaban untuk chatbot ini.',
    icon: <Cpu className="w-5 h-5" />,
  },
  widget_embed: {
    title: 'Tampilan & Pasang Web',
    subtitle: 'Salin 1 baris kode pasang untuk website OPD dan sesuaikan tampilan widget.',
    icon: <Palette className="w-5 h-5" />,
  },
  playground: {
    title: 'Uji Coba Percakapan',
    subtitle: 'Simulasikan pertanyaan warga dan periksa sumber dokumen atau integrasi API.',
    icon: <FlaskConical className="w-5 h-5" />,
  },
};

export const AgentStudioPage: React.FC<AgentStudioPageProps> = ({
  agentId,
  agents,
  isSuperAdmin = true,
  activeTab,
  onSelectAgent,
  onOpenAgent,
  onBack,
  onNotify,
  onDirtyChange,
  onAgentMutated,
}) => {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);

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

  if (loading || !agent) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Memuat pengaturan chatbot...
      </div>
    );
  }

  const currentSection = SECTION_LABELS[activeTab];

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
      {/* Formal Diskominfo Navy Masthead (Unified with Beranda & Chatbot/Pengelola) */}
      <div className="relative rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="h-[3px] w-full rounded-t-xl bg-gradient-to-r from-[#D4A64A] via-[#E6C574] to-[#D4A64A]/60" />
        <div className="px-5 py-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left: Section Icon + OPD Eyebrow + Title */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/20 text-white flex items-center justify-center shrink-0">
                {currentSection.icon}
              </div>
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/90 truncate">
                  {agent.opd_name}
                </div>
                <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-0.5">
                  {currentSection.title}
                </h1>
                <p className="text-xs text-sky-100/85 mt-0.5 truncate">
                  {currentSection.subtitle}
                </p>
              </div>
            </div>

            {/* Right: Compact Searchable Chatbot Switcher */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {agents.length > 0 && isSuperAdmin ? (
                <div ref={switcherRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen((v) => !v);
                      setSwitcherQuery('');
                    }}
                    className={`inline-flex items-center gap-2.5 pl-2.5 pr-3 py-1.5 rounded-lg border text-left transition-all cursor-pointer max-w-[270px] ${
                      switcherOpen
                        ? 'border-white bg-white text-[#0A3C75]'
                        : 'border-white/25 bg-white/12 hover:bg-white/20 text-white'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md font-bold text-[10px] flex items-center justify-center shrink-0 ${
                        switcherOpen
                          ? 'bg-[#0A3C75] text-white'
                          : 'bg-white text-[#0A3C75]'
                      }`}
                    >
                      {agent.widget_config?.avatarText || 'SD'}
                    </span>
                    <span className="text-xs font-bold truncate">
                      {agent.name}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                        switcherOpen ? 'rotate-180 text-[#0A3C75]' : 'text-sky-200'
                      }`}
                    />
                  </button>

                  {switcherOpen && (
                    <div className="absolute right-0 mt-2 w-72 sm:w-80 z-40 bg-white rounded-xl border border-[#CBD8EA] shadow-[0_14px_36px_rgba(10,60,117,0.18)] overflow-hidden text-slate-800">
                      {agents.length > 4 && (
                        <div className="p-2.5 border-b border-slate-200/90 bg-[#F6F9FC]">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              autoFocus
                              value={switcherQuery}
                              onChange={(e) => setSwitcherQuery(e.target.value)}
                              placeholder={`Cari dari ${agents.length} layanan OPD...`}
                              className="w-full pl-8 pr-8 py-1.5 text-xs bg-white rounded-lg border border-[#CBD8EA] focus:border-[#0A3C75] outline-none"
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
                            Layanan tidak ditemukan.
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
                                        <span className="text-[9.5px] font-bold px-1.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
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
                <div className="inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-lg border border-white/25 bg-white/12 max-w-[270px]">
                  <span className="w-6 h-6 rounded-md bg-white text-[#0A3C75] font-bold text-[10px] flex items-center justify-center shrink-0">
                    {agent.widget_config?.avatarText || 'SD'}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {agent.name}
                  </span>
                </div>
              )}
            </div>
          </div>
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
    </div>
  );
};
