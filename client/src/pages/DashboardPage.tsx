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
      icon: <Globe className="w-4 h-4 text-[#0A3C75] shrink-0" />,
    },
    {
      key: 'file',
      label: 'Dokumen Resmi',
      hint: 'PDF, DOCX & TXT',
      count: sb.file,
      icon: <FileText className="w-4 h-4 text-[#0A3C75] shrink-0" />,
    },
    {
      key: 'faq',
      label: 'Tanya Jawab',
      hint: 'Pasangan tanya-jawab',
      count: sb.faq,
      icon: <HelpCircle className="w-4 h-4 text-[#0A3C75] shrink-0" />,
    },
    {
      key: 'text',
      label: 'Teks & SOP',
      hint: 'Panduan & regulasi',
      count: sb.text,
      icon: <ScrollText className="w-4 h-4 text-[#0A3C75] shrink-0" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Formal Government / Diskominfo Executive Masthead */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/logo-sleman.jpg"
              alt="Lambang Kabupaten Sleman"
              className="w-10 h-10 rounded-lg object-contain shrink-0"
            />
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

          <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-100 self-start md:self-auto shrink-0">
            <Calendar className="w-4 h-4 text-sky-200" />
            <span>{formatTodayIndo()}</span>
          </div>
        </div>
      </div>

      {/* Row 1: 2 Clean Executive KPI Cards (Icons Directly, No Box Frames) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* KPI 1: Layanan Chatbot OPD */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Bot className="w-6 h-6 text-[#0A3C75] shrink-0" />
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
          <span className="text-[11px] font-bold text-[#0A3C75] shrink-0 tabular-nums">
            {isSuperAdmin
              ? `${totalAgents} Terdaftar`
              : ownAgent?.name || 'Khusus OPD'}
          </span>
        </div>

        {/* KPI 2: Tingkat Terjawab */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <ShieldCheck className="w-6 h-6 text-[#0A3C75] shrink-0" />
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
          <span className="text-[11px] font-bold text-[#0A3C75] shrink-0 tabular-nums">
            {totalAssistantMsgs} Respons
          </span>
        </div>
      </div>

      {/* Row 2: Clean Monitoring & Data Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left (7 cols): Rekapitulasi Layanan Chatbot OPD (Super Admin only) */}
        {isSuperAdmin && (
          <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden flex flex-col">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bot className="w-5 h-5 text-[#0A3C75] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Rekapitulasi Layanan Chatbot OPD
                </h2>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Ringkasan status layanan, jenis kecerdasan AI, kelengkapan materi, dan respons tiap instansi
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0 tabular-nums">
              {activeAgents} / {totalAgents} Aktif
            </span>
          </div>

          {agents.length === 0 ? (
            <div className="flex-1 px-6 py-14 flex flex-col items-center justify-center text-center">
              <Bot className="w-8 h-8 text-[#0A3C75]/50 mb-3" />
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
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-[13px] truncate">
                            {agent.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                            {agent.opd_name}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {agent.agent_role === 'super' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0A3C75]">
                            <GitBranch className="w-3 h-3" />
                            Portal Utama
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[11px] font-semibold text-slate-600">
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
                          <Plug className="w-3 h-3" />
                          {agent.connector_count || 0} API Aktif
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                            agent.status === 'active'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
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
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#0A3C75] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Sebaran Basis Pengetahuan
                </h2>
                <p className="text-[11.5px] text-slate-500 truncate">
                  Klasifikasi materi resmi &amp; kesiapan tayang layanan
                </p>
              </div>
            </div>

            {/* Clean 2x2 Grid With Bare Icons (No Nested Sub-Cards or Icon Boxes) */}
            <div
              className={`grid gap-px bg-slate-100 ${
                isSuperAdmin ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {sourceTiles.map((tile) => (
                <div
                  key={tile.key}
                  className="bg-white p-4 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    {tile.icon}
                    <span className="text-xl font-extrabold text-[#0A3C75] tabular-nums">
                      {tile.count}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800 truncate">
                      {tile.label}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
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
