import React, { useEffect, useState } from 'react';
import {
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
    subtitle: 'Atur identitas, instruksi AI, pesan sambutan, dan kontak resmi chatbot.',
    icon: <FileCog className="w-5 h-5" />,
  },
  knowledge: {
    title: 'Basis Pengetahuan',
    subtitle: 'Kelola sumber pengetahuan dan integrasi API untuk jawaban chatbot.',
    icon: <BookOpen className="w-5 h-5" />,
  },
  config: {
    title: 'Pengaturan AI',
    subtitle: 'Pilih penyedia layanan AI, model aktif, dan mode jawaban untuk chatbot ini.',
    icon: <Cpu className="w-5 h-5" />,
  },
  widget_embed: {
    title: 'Tampilan & Pasang Web',
    subtitle: 'Pasang widget chatbot di website dan atur tampilannya.',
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

  return (
    <div className="space-y-5">
      {/* Formal Diskominfo Navy Masthead (Unified with Beranda & Chatbot/Pengelola) */}
      <div className="relative rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="px-5 py-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left: Section Icon + Eyebrow + Title */}
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="text-sky-200 shrink-0">
                {currentSection.icon}
              </span>
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/90 truncate">
                  {agent.opd_name}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-0.5">
                  {currentSection.title}
                </h1>
                <p className="text-xs text-sky-100/85 mt-0.5 truncate">
                  {currentSection.subtitle}
                </p>
              </div>
            </div>

            {/* Right: Compact Chatbot Switcher */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {agents.length > 0 && isSuperAdmin ? (
                <select
                  value={agent.id}
                  onChange={(e) => onSelectAgent(e.target.value)}
                  aria-label="Pilih chatbot yang dikelola"
                  className="px-3.5 py-2 text-xs font-bold bg-white rounded-lg border border-white/20 text-[#0A3C75] outline-none shadow-2xs cursor-pointer max-w-[270px]"
                >
                  {agents.map((opd) => (
                    <option key={opd.id} value={opd.id}>
                      {opd.name}
                      {opd.status === 'inactive' ? ' (Nonaktif)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="inline-flex items-center px-3.5 py-2 rounded-lg border border-white/25 bg-white/12 text-xs font-bold text-white truncate max-w-[270px]">
                  {agent.name}
                </span>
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
