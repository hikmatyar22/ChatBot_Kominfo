import React from 'react';
import {
  LayoutGrid,
  Bot,
  MessageSquareText,
  AlertCircle,
  FileCog,
  BookOpen,
  Cpu,
  Palette,
  FlaskConical,
  LogOut,
  ShieldCheck,
  KeyRound,
  Users,
  X,
} from 'lucide-react';
import type { User } from '../types';
import type { StudioTab } from '../pages/AgentStudioPage';

export type NavRoute =
  | 'dashboard'
  | 'agents'
  | 'studio'
  | 'conversations'
  | 'evaluation'
  | 'users';

interface SidebarProps {
  currentRoute: NavRoute;
  activeStudioTab: StudioTab;
  hasAgents: boolean;
  onNavigate: (route: NavRoute) => void;
  onNavigateStudioTab: (tab: StudioTab) => void;
  user: User;
  onLogout: () => void;
  onChangePassword: () => void;
  openMissingCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRoute,
  activeStudioTab,
  hasAgents,
  onNavigate,
  onNavigateStudioTab,
  user,
  onLogout,
  onChangePassword,
  openMissingCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const isSuperAdmin = user.role === 'super_admin' || user.role === 'admin';
  const studioItems: Array<{
    tab: StudioTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      tab: 'basic',
      label: 'Profil & Sambutan',
      icon: <FileCog className="w-[17px] h-[17px]" />,
    },
    {
      tab: 'knowledge',
      label: 'Basis Pengetahuan',
      icon: <BookOpen className="w-[17px] h-[17px]" />,
    },
    {
      tab: 'config',
      label: 'Pengaturan AI',
      icon: <Cpu className="w-[17px] h-[17px]" />,
    },
    {
      tab: 'widget_embed',
      label: 'Tampilan & Embed',
      icon: <Palette className="w-[17px] h-[17px]" />,
    },
    {
      tab: 'playground',
      label: 'Uji Coba Chat',
      icon: <FlaskConical className="w-[17px] h-[17px]" />,
    },
  ];

  const monitoringItems: Array<{
    id: NavRoute;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'conversations',
      label: 'Riwayat Percakapan',
      icon: <MessageSquareText className="w-[17px] h-[17px]" />,
    },
    {
      id: 'evaluation',
      label: 'Evaluasi & FAQ',
      icon: <AlertCircle className="w-[17px] h-[17px]" />,
      badge: openMissingCount > 0 ? openMissingCount : undefined,
    },
  ];

  const initials = (user.name || 'AD')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleSelectRoute = (id: NavRoute) => {
    onNavigate(id);
    onCloseMobile();
  };

  const handleSelectStudio = (tab: StudioTab) => {
    onNavigateStudioTab(tab);
    onCloseMobile();
  };

  const renderNavPill = ({
    key,
    active,
    disabled,
    icon,
    label,
    badge,
    onClick,
  }: {
    key: string;
    active: boolean;
    disabled?: boolean;
    icon: React.ReactNode;
    label: string;
    badge?: number;
    onClick: () => void;
  }) => (
    <button
      key={key}
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer disabled:opacity-45 ${
        active
          ? 'bg-white text-[#0A3C75] font-bold shadow-[0_6px_18px_rgba(4,24,54,0.24)]'
          : 'text-slate-100/90 hover:bg-white/10 hover:text-white font-medium'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            active ? 'bg-[#EEF4FB] text-[#0A3C75]' : 'bg-white/10 text-white/90'
          }`}
        >
          {icon}
        </span>
        <span className="text-[12.5px] truncate">{label}</span>
      </div>
      {badge !== undefined && (
        <span
          className={`ml-2 px-2 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${
            active
              ? 'bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]'
              : 'bg-white/20 text-white'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );

  const sidebarContent = (
    <div className="w-[264px] sleman-sidebar-bg text-white flex flex-col h-full shadow-[4px_0_20px_rgba(12,86,172,0.14)]">
      {/* Official Pemkab Sleman Brand Header */}
      <div className="px-4 pt-4 pb-4 border-b border-white/12 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-11 rounded-xl bg-white p-1 shadow-md flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/logo-sleman.jpg"
              alt="Lambang Kabupaten Sleman"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-[17px] tracking-tight leading-none text-white">
                SIDA
              </span>
              <span className="text-[9px] font-extrabold tracking-wider px-1.5 py-0.5 rounded bg-white/15 text-white border border-white/25">
                PEMKAB SLEMAN
              </span>
            </div>
            <p className="text-[10.5px] text-slate-200/85 mt-1 truncate">
              Diskominfo • Sleman Sembada
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/15 cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Uniform 1-Row Menu Groups */}
      <div className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-3 space-y-4">
        {/* Group 1: Ringkasan */}
        <div>
          <div className="px-1.5 mb-1.5 flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-100/75 shrink-0">
              Ringkasan
            </span>
            <div className="h-px bg-white/15 flex-1" />
          </div>
          <nav className="space-y-1">
            {renderNavPill({
              key: 'dashboard',
              active: currentRoute === 'dashboard',
              icon: <LayoutGrid className="w-[17px] h-[17px]" />,
              label: 'Beranda',
              onClick: () => handleSelectRoute('dashboard'),
            })}
          </nav>
        </div>

        {/* Group 2: Kelola Chatbot */}
        <div>
          <div className="px-1.5 mb-1.5 flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-100/75 shrink-0">
              Kelola Chatbot
            </span>
            <div className="h-px bg-white/15 flex-1" />
          </div>
          <nav className="space-y-1">
            {renderNavPill({
              key: 'agents',
              active: currentRoute === 'agents',
              icon: <Bot className="w-[17px] h-[17px]" />,
              label: isSuperAdmin ? 'Daftar Chatbot OPD' : 'Chatbot OPD Saya',
              onClick: () => handleSelectRoute('agents'),
            })}
            {studioItems.map((item) =>
              renderNavPill({
                key: `studio-${item.tab}`,
                active:
                  currentRoute === 'studio' && activeStudioTab === item.tab,
                disabled: !hasAgents,
                icon: item.icon,
                label: item.label,
                onClick: () => handleSelectStudio(item.tab),
              })
            )}
          </nav>
        </div>

        {/* Group 3: Monitoring */}
        <div>
          <div className="px-1.5 mb-1.5 flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-100/75 shrink-0">
              Monitoring
            </span>
            <div className="h-px bg-white/15 flex-1" />
          </div>
          <nav className="space-y-1">
            {monitoringItems.map((item) =>
              renderNavPill({
                key: item.id,
                active: currentRoute === item.id,
                icon: item.icon,
                label: item.label,
                badge: item.badge,
                onClick: () => handleSelectRoute(item.id),
              })
            )}
          </nav>
        </div>

        {/* Group 4: Administrasi (Super Admin only) */}
        {isSuperAdmin && (
          <div>
            <div className="px-1.5 mb-1.5 flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-100/75 shrink-0">
                Administrasi
              </span>
              <div className="h-px bg-white/15 flex-1" />
            </div>
            <nav className="space-y-1">
              {renderNavPill({
                key: 'users',
                active: currentRoute === 'users',
                icon: <Users className="w-[17px] h-[17px]" />,
                label: 'Kelola Admin Dinas',
                onClick: () => handleSelectRoute('users'),
              })}
            </nav>
          </div>
        )}
      </div>

      {/* Bottom Status & Admin Profile Bar */}
      <div className="p-3.5 pt-2.5 space-y-2.5 shrink-0 border-t border-white/12">
        <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-white shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-white leading-tight">
              {isSuperAdmin ? 'Super Admin Diskominfo' : 'Admin Khusus Dinas'}
            </div>
            <div className="text-[10px] text-white/75 truncate">
              {isSuperAdmin
                ? 'Akses penuh seluruh OPD'
                : user.assigned_agent_name || user.unit || 'Terisolasi 1 OPD'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => {
              onChangePassword();
              onCloseMobile();
            }}
            title="Klik untuk ganti kata sandi admin"
            className="flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 -m-1 hover:bg-white/10 transition-colors cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-lg bg-white/20 border border-white/25 text-white font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                <span>{user.name.split(' ')[0]}</span>
                <KeyRound className="w-3 h-3 text-white/80 group-hover:text-white shrink-0" />
              </div>
              <div className="text-[10px] text-white/75 truncate">
                Ganti sandi admin
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile / Compact Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
