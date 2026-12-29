import React, { useEffect, useState } from 'react';
import {
  Bot,
  BookOpen,
  Calendar,
  Layers,
  ArrowRight,
  GitBranch,
  Copy,
  Check,
  Sparkles,
  Plug,
  Globe,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { DashboardOverview } from '../types';
import type { NavRoute } from '../components/Sidebar';

interface DashboardPageProps {
  isSuperAdmin?: boolean;
  onNavigate: (route: NavRoute) => void;
  onOpenAgent: (agentId: string) => void;
}

function formatTodayIndo(): string {
  return new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function providerShortLabel(provider?: string): string {
  if (provider === 'gemini') return 'Gemini Free';
  if (provider === 'groq') return 'Groq Free';
  if (provider === 'ollama') return 'Ollama Lokal';
  return 'AI Belum Diatur';
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  isSuperAdmin = true,
  onNavigate,
  onOpenAgent,
}) => {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DashboardOverview>('/api/dashboard/overview')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const apiBase = window.location.origin.includes('5173')
    ? 'http://localhost:3001'
    : window.location.origin;

  function copyEmbed(slug: string) {
    const snippet = `<script src="${apiBase}/widget.js" data-agent="${slug}"></script>`;
    navigator.clipboard.writeText(snippet);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 1800);
  }

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-500">Memuat Dashboard SIDA...</div>
    );
  }

  const m = data?.metrics;
  const agents = data?.agents || [];

  const maxAgentScore = Math.max(
    1,
    ...agents.map((a) => (a.source_count || 0) + (a.connector_count || 0) + (a.response_count || 0))
  );

  return (
    <div className="space-y-5">
      {/* Clean Formal Institutional Dashboard Header */}
      <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4.5px] border-l-[#0A3C75] px-5 py-4 shadow-[0_1px_8px_rgba(10,60,117,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0A3C75] mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75]" />
            Portal Kendali Layanan Informasi Publik
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Dashboard <span className="text-[#0A3C75]">SIDA Sleman</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Ringkasan operasional chatbot OPD, basis pengetahuan terisolasi, dan kesiapan embed website Kabupaten Sleman.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F5F8FC] border border-slate-200 text-xs font-bold text-[#0A3C75] self-start sm:self-auto shrink-0">
          <Calendar className="w-3.5 h-3.5 text-[#0A3C75]" />
          <span>{formatTodayIndo()}</span>
        </div>
      </div>

      {/* Row 1: 4 Unified Single-Color KPI Cards (100% Pemkab Sleman Navy) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_1px_6px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col justify-between">
          <div className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                Chatbot OPD
              </span>
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mt-2">
                Agent Aktif
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-0.5 tracking-tight">
                {m?.activeAgents ?? 0} Agent
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 font-medium truncate">
            {m?.superAgents ?? 1} Super Agent •{' '}
            {Math.max(0, (m?.totalAgents ?? 0) - (m?.superAgents ?? 1))} Specialized OPD
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_1px_6px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col justify-between">
          <div className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                Basis Pengetahuan
              </span>
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mt-2">
                Sumber Terindeks
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-0.5 tracking-tight">
                {m?.totalSources ?? 0} Sumber
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 font-medium truncate">
            URL Website, PDF, DOCX, FAQ &amp; SOP OPD
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_1px_6px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col justify-between">
          <div className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                API &amp; Tools
              </span>
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mt-2">
                Koneksi Data Live
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-0.5 tracking-tight">
                {m?.totalConnectors ?? 0} API Aktif
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] flex items-center justify-center shrink-0">
              <Plug className="w-5 h-5" />
            </div>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 font-medium truncate">
            Terhubung ke layanan live OPD Sleman
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_1px_6px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col justify-between">
          <div className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                Kinerja Layanan
              </span>
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mt-2">
                Tingkat Terjawab AI
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-0.5 tracking-tight">
                {m?.answerRate ?? 100}%
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 font-medium truncate">
            {m?.totalConversations ?? 0} sesi • {m?.totalUserMsgs ?? 0} pertanyaan warga
          </div>
        </div>
      </div>

      {/* Row 2: Balanced 2-Column Workspace (equal visual weight, responsive across all scales) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left (8 cols): Status Embed & Chatbot OPD */}
        <div className="xl:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-[0_1px_8px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    Status Embed &amp; Chatbot OPD
                  </h2>
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0">
                    {agents.length} Aktif
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Salin script embed 1-klik, uji di portal demo, atau buka Studio pengaturan
                </p>
              </div>
            </div>

            <button
              onClick={() =>
                isSuperAdmin || !agents[0]
                  ? onNavigate('agents')
                  : onOpenAgent(agents[0].id)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl sleman-btn-primary text-xs font-bold shrink-0 cursor-pointer"
            >
              {isSuperAdmin ? <Plus className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              {isSuperAdmin ? 'Kelola Semua' : 'Atur Chatbot OPD'}
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 bg-slate-50/70">
                  <th className="py-3 px-5">Chatbot &amp; Instansi</th>
                  <th className="py-3 px-3">Peran &amp; Mesin AI</th>
                  <th className="py-3 px-3">Basis Data</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {agents.map((agent) => (
                  <tr
                    key={agent.id}
                    className="hover:bg-[#F8FBFF] transition-colors"
                  >
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#0A3C75] text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {agent.widget_config?.avatarText || 'SD'}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-[13px] truncate">
                            {agent.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[240px]">
                            {agent.opd_name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap">
                      {agent.agent_role === 'super' ? (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                          <GitBranch className="w-2.5 h-2.5" />
                          Super Agent
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Specialized
                        </span>
                      )}
                      <div className="text-[10.5px] text-slate-500 mt-1">
                        AI:{' '}
                        <strong className="text-slate-700">
                          {providerShortLabel(agent.llm_provider)}
                        </strong>
                      </div>
                    </td>
                    <td className="py-4 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-700">
                        {agent.source_count || 0} Dokumen / URL
                      </div>
                      <div className="text-[10.5px] text-[#0A3C75] inline-flex items-center gap-1 mt-0.5 font-medium">
                        <Plug className="w-2.5 h-2.5" />
                        {agent.connector_count || 0} API Live
                      </div>
                    </td>
                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={`${apiBase}/demo-portal/${agent.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Buka Simulasi Website OPD"
                          className="p-2 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-500 hover:text-[#0A3C75] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyEmbed(agent.slug)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-700 hover:text-[#0A3C75] text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          {copiedSlug === agent.slug ? (
                            <>
                              <Check className="w-3 h-3 text-[#0A3C75]" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Embed
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => onOpenAgent(agent.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl sleman-btn-primary text-[11px] font-bold cursor-pointer"
                        >
                          Kelola
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right (4 cols): Sebaran Layanan per OPD + Quick Demo Action */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200/90 shadow-[0_1px_8px_rgba(10,60,117,0.04)] overflow-hidden flex flex-col justify-between">
          <div>
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    Sebaran Layanan per OPD
                  </h2>
                  <p className="text-[11.5px] text-slate-500 truncate">
                    Kelengkapan dokumen &amp; respons tiap unit
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-[#0A3C75] shrink-0">
                {agents.length} OPD
              </span>
            </div>

            <div className="p-4 space-y-3">
              {agents.map((ag) => {
                const score =
                  (ag.source_count || 0) +
                  (ag.connector_count || 0) +
                  (ag.response_count || 0);
                const pct = Math.max(16, Math.round((score / maxAgentScore) * 100));
                const color = ag.widget_config?.primaryColor || '#0D62BA';

                return (
                  <div
                    key={ag.id}
                    onClick={() => onOpenAgent(ag.id)}
                    className="p-3.5 rounded-xl bg-[#F6F9FC] hover:bg-[#EEF4FB] border border-slate-200/80 transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-[#0A3C75] shrink-0" />
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {ag.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-[#0A3C75] shrink-0">
                        {ag.response_count || 0} respons
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0A3C75] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>{ag.source_count || 0} Dokumen / URL</span>
                      <span className="font-semibold text-[#0A3C75]">
                        {ag.connector_count || 0} API Live
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="px-4 py-3.5 border-t border-slate-100 bg-slate-50/60">
            <a
              href={`${apiBase}/demo-portal/${agents[0]?.slug || 'portal-sleman'}`}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-[#EEF4FB] hover:border-[#0A3C75] text-[#0A3C75] text-xs font-bold transition-colors"
            >
              <Globe className="w-4 h-4" />
              <span>Buka Simulasi Website OPD</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
