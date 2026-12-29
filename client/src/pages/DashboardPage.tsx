import React, { useEffect, useState } from 'react';
import {
  Bot,
  Calendar,
  GitBranch,
  Plug,
  ShieldCheck,
  Layers,
  Globe,
  FileText,
  HelpCircle,
  ScrollText,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { DashboardOverview } from '../types';
import type { NavRoute } from '../components/Sidebar';

interface DashboardPageProps {
  isSuperAdmin?: boolean;
  onNavigate?: (route: NavRoute) => void;
  onOpenAgent?: (agentId: string) => void;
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
  if (provider === 'gemini') return 'Gemini';
  if (provider === 'groq') return 'Groq';
  if (provider === 'ollama') return 'Ollama Lokal';
  return 'Belum Diatur';
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  isSuperAdmin = true,
}) => {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardOverview>('/api/dashboard/overview')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Memuat Beranda SIDA Sleman...
      </div>
    );
  }

  const m = data?.metrics;
  const agents = data?.agents || [];
  const sb = data?.sourceBreakdown || { url: 0, file: 0, faq: 0, text: 0 };
  const gov = data?.governance;

  const totalAgents = m?.totalAgents ?? 0;
  const activeAgents = m?.activeAgents ?? 0;
  const totalConnectors = m?.totalConnectors ?? 0;
  const totalAssistantMsgs = m?.totalAssistantMsgs ?? 0;
  const hasAnswerMetrics = totalAssistantMsgs > 0;

  const readyAgents =
    gov?.readyAgents ??
    agents.filter((a) => a.status === 'active' && (a.source_count || 0) > 0).length;
  const readyPercent =
    totalAgents > 0 ? Math.round((readyAgents / totalAgents) * 100) : 0;
  const ownAgent = agents[0];

  const sourceTiles = [
    {
      key: 'url',
      label: 'Tautan Website',
      hint: 'Halaman portal OPD',
      count: sb.url,
      icon: <Globe className="w-4 h-4" />,
    },
    {
      key: 'file',
      label: 'Dokumen Resmi',
      hint: 'PDF, DOCX & TXT',
      count: sb.file,
      icon: <FileText className="w-4 h-4" />,
    },
    {
      key: 'faq',
      label: 'Tanya Jawab',
      hint: 'Pasangan tanya-jawab',
      count: sb.faq,
      icon: <HelpCircle className="w-4 h-4" />,
    },
    {
      key: 'text',
      label: 'Teks & SOP',
      hint: 'Panduan & regulasi',
      count: sb.text,
      icon: <ScrollText className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Formal Government / Diskominfo Executive Masthead */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="h-[3px] w-full bg-gradient-to-r from-[#D4A64A] via-[#E6C574] to-[#D4A64A]/60" />
        <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0">
              <img
                src="/logo-sleman.jpg"
                alt="Lambang Kabupaten Sleman"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/90">
                {isSuperAdmin
                  ? 'Dinas Komunikasi dan Informatika Kabupaten Sleman'
                  : ownAgent?.opd_name || 'Pemerintah Kabupaten Sleman'}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                {isSuperAdmin ? 'Beranda SIDA Sleman' : 'Beranda Layanan OPD'}
              </h1>
              <p className="text-xs sm:text-[13px] text-sky-100/85 mt-0.5">
                {isSuperAdmin
                  ? 'Ringkasan data menyeluruh layanan asisten virtual seluruh perangkat daerah Kabupaten Sleman.'
                  : 'Ringkasan data layanan asisten virtual dan basis pengetahuan khusus instansi Anda.'}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-white/20 text-xs font-semibold text-white backdrop-blur-xs self-start md:self-auto shrink-0">
            <Calendar className="w-3.5 h-3.5 text-sky-200" />
            <span>{formatTodayIndo()}</span>
          </div>
        </div>
      </div>

      {/* Row 1: 2 Refined Executive KPI Cards (Balanced & Proportional) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* KPI 1: Layanan Chatbot OPD */}
        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_2px_10px_rgba(10,60,117,0.05)] px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#EEF4FB] border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {isSuperAdmin ? 'Layanan Chatbot OPD' : 'Status Chatbot Instansi'}
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                {isSuperAdmin ? (
                  <>
                    <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                      {activeAgents}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      Layanan Aktif
                    </span>
                  </>
                ) : (
                  <span className="text-2xl font-extrabold text-slate-900">
                    {ownAgent
                      ? ownAgent.status === 'active'
                        ? 'Aktif'
                        : 'Nonaktif'
                      : 'Belum Ada'}
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#F4F8FC] border border-[#D4E1F0] text-[#0A3C75] shrink-0 tabular-nums">
            {isSuperAdmin
              ? `${totalAgents} Terdaftar`
              : ownAgent?.name || 'Khusus OPD'}
          </span>
        </div>

        {/* KPI 2: Tingkat Terjawab */}
        <div className="bg-white rounded-xl border border-slate-200/90 border-l-[4px] border-l-[#0A3C75] shadow-[0_2px_10px_rgba(10,60,117,0.05)] px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#EEF4FB] border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tingkat Terjawab
              </div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {hasAnswerMetrics ? `${m?.answerRate ?? 0}%` : '—'}
                </span>
                <span className="text-xs font-semibold text-slate-400">
                  {hasAnswerMetrics ? 'Akurasi Respons' : 'Belum ada data'}
                </span>
              </div>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#F4F8FC] border border-[#D4E1F0] text-[#0A3C75] shrink-0 tabular-nums">
            {totalAssistantMsgs} Respons
          </span>
        </div>
      </div>

      {/* Row 2: Pure Read-Only Monitoring & Data Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left (7 cols): Rekapitulasi Layanan Chatbot OPD (Super Admin only) */}
        {isSuperAdmin && (
          <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden flex flex-col">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {isSuperAdmin
                    ? 'Rekapitulasi Layanan Chatbot OPD'
                    : 'Ringkasan Chatbot Instansi Anda'}
                </h2>
                <p className="text-[11.5px] text-slate-500 truncate">
                  {isSuperAdmin
                    ? 'Ringkasan status layanan, jenis kecerdasan AI, kelengkapan materi, dan respons tiap instansi'
                    : 'Status tayang, jenis kecerdasan AI, kelengkapan materi, dan respons chatbot instansi Anda'}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0 tabular-nums">
              {activeAgents} / {totalAgents} Aktif
            </span>
          </div>

          {agents.length === 0 ? (
            <div className="flex-1 px-6 py-14 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-xl bg-[#EEF4FB] border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center mb-3">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Belum Ada Data Layanan Chatbot
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md leading-relaxed">
                Data rekapitulasi layanan perangkat daerah akan tampil otomatis setelah layanan chatbot terdaftar pada sistem.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-[#F8FAFD]">
                    <th className="py-3 px-5">Layanan &amp; Instansi</th>
                    <th className="py-3 px-3">Jenis &amp; AI</th>
                    <th className="py-3 px-3">Materi &amp; API</th>
                    <th className="py-3 px-5 text-right">Status &amp; Respons</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {agents.map((agent) => (
                    <tr key={agent.id} className="hover:bg-[#F8FBFF]/60 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {agent.widget_config?.avatarText || 'SD'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-[13px] truncate">
                              {agent.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                              {agent.opd_name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {agent.agent_role === 'super' ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                            <GitBranch className="w-2.5 h-2.5" />
                            Portal Utama
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10.5px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80">
                            Khusus OPD
                          </span>
                        )}
                        <div className="text-[10.5px] text-slate-500 mt-1">
                          AI:{' '}
                          <strong className="text-slate-700">
                            {providerShortLabel(agent.llm_provider)}
                          </strong>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-700">
                          {agent.source_count || 0} Materi
                        </div>
                        <div className="text-[10.5px] text-[#0A3C75] inline-flex items-center gap-1 mt-0.5 font-medium">
                          <Plug className="w-2.5 h-2.5" />
                          {agent.connector_count || 0} API Aktif
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                            agent.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              agent.status === 'active'
                                ? 'bg-emerald-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          {agent.status === 'active' ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <div className="text-[10.5px] text-slate-500 mt-1 tabular-nums">
                          {agent.response_count || 0} respons tercatat
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}

        {/* Right (5 cols for Super Admin, Full 12 cols for Admin OPD): Sebaran Basis Pengetahuan */}
        <div
          className={`${
            isSuperAdmin ? 'xl:col-span-5' : 'xl:col-span-12'
          } bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden flex flex-col justify-between`}
        >
          <div>
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Sebaran Basis Pengetahuan
                </h2>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Klasifikasi materi resmi &amp; kesiapan tayang layanan
                </p>
              </div>
            </div>

            {/* Visual Tiles for Knowledge Base Sources */}
            <div
              className={`p-4 grid gap-3 ${
                isSuperAdmin ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {sourceTiles.map((tile) => (
                <div
                  key={tile.key}
                  className="rounded-xl border border-slate-200/90 bg-[#F8FAFD] p-3.5 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-white border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center shrink-0 shadow-2xs">
                      {tile.icon}
                    </div>
                    <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                      {tile.count}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800 truncate">
                      {tile.label}
                    </div>
                    <div className="text-[10.5px] text-slate-500 truncate">
                      {tile.hint}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Kesiapan Tayang & Integrasi API */}
          <div className="px-5 py-4 border-t border-slate-200/80 bg-[#F8FAFD] space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0A3C75]" />
                  Kesiapan Tayang Layanan
                </span>
                <span className="font-extrabold text-[#0A3C75] tabular-nums">
                  {readyAgents} / {totalAgents} ({readyPercent}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0A3C75] to-[#1A62B5] transition-all"
                  style={{ width: `${readyPercent}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11.5px] pt-1 border-t border-slate-200/70">
              <span className="text-slate-500 inline-flex items-center gap-1.5">
                <Plug className="w-3.5 h-3.5 text-[#0A3C75]" />
                Integrasi API OPD Aktif
              </span>
              <span className="font-bold text-slate-800 tabular-nums">
                {totalConnectors} Koneksi
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
