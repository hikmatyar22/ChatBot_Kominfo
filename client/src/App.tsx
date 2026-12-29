import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Menu,
  KeyRound,
  X,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiRequest, getToken, setToken, validatePasswordClient } from './api';
import type { User, Agent, DashboardOverview } from './types';
import { Sidebar, type NavRoute } from './components/Sidebar';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { AgentsPage } from './pages/AgentsPage';
import { AgentStudioPage, type StudioTab } from './pages/AgentStudioPage';
import { ConversationsPage } from './pages/ConversationsPage';
import { UsersPage } from './pages/UsersPage';

const VALID_ROUTES: NavRoute[] = [
  'dashboard',
  'agents',
  'studio',
  'conversations',
  'evaluation',
  'users',
];

const VALID_STUDIO_TABS: StudioTab[] = [
  'basic',
  'knowledge',
  'config',
  'widget_embed',
  'playground',
];

function parseHashLocation(): {
  route: NavRoute;
  agentId: string | null;
  studioTab: StudioTab;
} {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) {
    return { route: 'dashboard', agentId: null, studioTab: 'basic' };
  }
  const parts = raw.split('/').filter(Boolean);
  const first = parts[0] as NavRoute;

  if (!VALID_ROUTES.includes(first)) {
    return { route: 'dashboard', agentId: null, studioTab: 'basic' };
  }

  if (first === 'studio') {
    const agentId = parts[1] ? decodeURIComponent(parts[1]) : null;
    if (!agentId) {
      return { route: 'agents', agentId: null, studioTab: 'basic' };
    }
    const maybeTab = parts[2] as StudioTab;
    const studioTab = VALID_STUDIO_TABS.includes(maybeTab) ? maybeTab : 'basic';
    return { route: 'studio', agentId, studioTab };
  }

  return { route: first, agentId: null, studioTab: 'basic' };
}

function buildHash(
  route: NavRoute,
  agentId: string | null,
  studioTab: StudioTab
): string {
  if (route === 'studio' && agentId) {
    return `#/studio/${encodeURIComponent(agentId)}/${studioTab}`;
  }
  return `#/${route === 'studio' ? 'agents' : route}`;
}

type PendingNavigation =
  | { type: 'route'; route: NavRoute }
  | { type: 'studioTab'; tab: StudioTab }
  | { type: 'selectAgent'; agentId: string }
  | { type: 'openAgent'; agentId: string; tab: StudioTab };

export function App() {
  const initialLoc = parseHashLocation();
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [route, setRoute] = useState<NavRoute>(initialLoc.route);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(
    initialLoc.agentId
  );
  const [studioTab, setStudioTab] = useState<StudioTab>(initialLoc.studioTab);
  const [openMissingCount, setOpenMissingCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Unsaved-changes guard shared across sidebar + Studio
  const [isStudioDirty, setIsStudioDirty] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);

  // Change password modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPw, setSavingPw] = useState(false);
  const [showPwFields, setShowPwFields] = useState(false);
  const [pwError, setPwError] = useState('');

  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  function notify(message: string, type: 'success' | 'error' = 'success') {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }

  function refreshMissingBadge() {
    apiRequest<DashboardOverview>('/api/dashboard/overview')
      .then((d) => setOpenMissingCount(d.metrics.openMissingQuestions || 0))
      .catch(() => {});
  }

  function refreshAgents() {
    apiRequest<{ agents: Agent[] }>('/api/agents')
      .then((res) => {
        setAgents(res.agents);
        setActiveAgentId((prev) => {
          if (prev && res.agents.some((a) => a.id === prev)) return prev;
          return res.agents[0]?.id || null;
        });
      })
      .catch(() => {});
  }

  // Warn browser tab close/reload if unsaved changes exist in Studio
  useEffect(() => {
    if (!isStudioDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isStudioDirty]);

  // Sync browser Back / Forward button changes
  useEffect(() => {
    function handleHashChange() {
      const next = parseHashLocation();
      setRoute(next.route);
      if (next.agentId) setActiveAgentId(next.agentId);
      setStudioTab(next.studioTab);
      setIsStudioDirty(false);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Keep URL hash synchronized with current view & studio tab
  useEffect(() => {
    if (!user) return;
    const targetHash = buildHash(route, activeAgentId, studioTab);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, [user, route, activeAgentId, studioTab]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    apiRequest<{ user: User }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        const superAdmin = res.user.role === 'super_admin' || res.user.role === 'admin';
        if (!superAdmin) {
          setRoute((prev) => (prev === 'users' ? 'dashboard' : prev));
          if (res.user.assigned_agent_id) {
            setActiveAgentId(res.user.assigned_agent_id);
          }
        }
        refreshMissingBadge();
        refreshAgents();
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  function applyNavigation(nav: PendingNavigation) {
    setIsStudioDirty(false);
    const superAdmin = user?.role === 'super_admin' || user?.role === 'admin';
    if (nav.type === 'route') {
      setRoute(nav.route === 'users' && !superAdmin ? 'dashboard' : nav.route);
      refreshMissingBadge();
    } else if (nav.type === 'studioTab') {
      const targetId = activeAgentId || agents[0]?.id || null;
      if (!targetId) {
        setRoute('agents');
        return;
      }
      setActiveAgentId(targetId);
      setStudioTab(nav.tab);
      setRoute('studio');
    } else if (nav.type === 'selectAgent') {
      setActiveAgentId(nav.agentId);
      if (route !== 'studio') {
        setRoute('studio');
      }
    } else if (nav.type === 'openAgent') {
      setActiveAgentId(nav.agentId);
      setStudioTab(nav.tab);
      setRoute('studio');
    }
  }

  function requestNavigation(nav: PendingNavigation) {
    if (
      nav.type === 'route' &&
      nav.route === route
    ) {
      return;
    }
    if (
      nav.type === 'studioTab' &&
      route === 'studio' &&
      nav.tab === studioTab
    ) {
      return;
    }
    if (
      nav.type === 'selectAgent' &&
      nav.agentId === activeAgentId &&
      route === 'studio'
    ) {
      return;
    }

    if (route === 'studio' && isStudioDirty) {
      setPendingNav(nav);
      return;
    }
    applyNavigation(nav);
  }

  function handleLoginSuccess(loggedInUser: User) {
    setUser(loggedInUser);
    const superAdmin = loggedInUser.role === 'super_admin' || loggedInUser.role === 'admin';
    const current = parseHashLocation();
    setRoute(current.route === 'users' && !superAdmin ? 'dashboard' : current.route);
    if (!superAdmin) {
      setActiveAgentId(loggedInUser.assigned_agent_id || null);
    } else if (current.agentId) {
      setActiveAgentId(current.agentId);
    }
    setStudioTab(current.studioTab);
    refreshMissingBadge();
    refreshAgents();
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setAgents([]);
    setActiveAgentId(null);
    setIsStudioDirty(false);
    setRoute('dashboard');
    setStudioTab('basic');
    setMobileMenuOpen(false);
    window.location.hash = '#/dashboard';
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwError('');
    const pwErr = validatePasswordClient(pwForm.newPassword, user?.email || '');
    if (pwErr) {
      setPwError(pwErr);
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSavingPw(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      setShowPasswordModal(false);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      notify('Kata sandi admin berhasil diperbarui!');
    } catch (err: any) {
      setPwError(err.message || 'Gagal mengganti kata sandi.');
    } finally {
      setSavingPw(false);
    }
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#E7EEF6] text-sm text-slate-500">
        Memuat SIDA — Diskominfo Kabupaten Sleman...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onSuccess={handleLoginSuccess} />;
  }

  const isSuperAdmin = user.role === 'super_admin' || user.role === 'admin';
  const effectiveAgentId = isSuperAdmin
    ? activeAgentId || agents[0]?.id || null
    : user.assigned_agent_id || agents[0]?.id || null;

  return (
    <div className="min-h-screen bg-[#E7EEF6] flex flex-col lg:flex-row">
      {/* Compact Top Bar for Tablet / Narrow / High-Zoom Viewports */}
      <header className="lg:hidden sticky top-0 z-40 sleman-sidebar-bg text-white px-4 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="Buka menu navigasi"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-7 h-8 rounded-lg bg-white p-0.5 flex items-center justify-center shrink-0">
            <img
              src="/logo-sleman.jpg"
              alt="Lambang Sleman"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="font-extrabold text-sm leading-none tracking-tight">
              SIDA{' '}
              <span className="text-white/80 text-[10px] ml-1">SLEMAN</span>
            </div>
            <div className="text-[10.5px] text-white/80 mt-0.5">
              Diskominfo Kabupaten Sleman
            </div>
          </div>
        </div>
      </header>

      <Sidebar
        currentRoute={route}
        activeStudioTab={studioTab}
        hasAgents={agents.length > 0}
        onNavigate={(nextRoute) =>
          requestNavigation({ type: 'route', route: nextRoute })
        }
        onNavigateStudioTab={(tab) =>
          requestNavigation({ type: 'studioTab', tab })
        }
        user={user}
        onLogout={handleLogout}
        onChangePassword={() => {
          setPwError('');
          setPwForm({
            currentPassword: '',
            newPassword: '',
            confirmPassword: '',
          });
          setShowPasswordModal(true);
        }}
        openMissingCount={openMissingCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Official Pemkab Sleman Institutional Top Ribbon (BUMN / Government Style) */}
        <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200/90">
          <div className="h-[3px] w-full sleman-gold-stripe" />
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3 text-[11px]">
            <div className="flex items-center gap-2 min-w-0 text-slate-700 font-semibold">
              <img
                src="/logo-sleman.jpg"
                alt="Lambang Pemkab Sleman"
                className="w-4 h-5 object-contain shrink-0"
              />
              <span className="truncate uppercase tracking-wide text-[10.5px] font-bold text-[#0A3C75]">
                Pemerintah Kabupaten Sleman
              </span>
              <span className="hidden md:inline text-slate-300">•</span>
              <span className="hidden md:inline text-slate-500 truncate">
                Dinas Komunikasi dan Informatika (SPBE)
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-[#0A3C75] bg-[#EEF4FB] border border-[#CBD8EA] px-2.5 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75]" />
                Sistem Aktif
              </span>
              <a
                href="https://slemankab.go.id/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0A3C75] hover:underline transition-colors"
              >
                <span>slemankab.go.id</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        <main className="sida-workspace flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-6 overflow-x-hidden">
          <div className="max-w-[1360px] mx-auto w-full">
            {route === 'dashboard' && (
              <DashboardPage
                isSuperAdmin={isSuperAdmin}
                onNavigate={(nextRoute) =>
                  requestNavigation({ type: 'route', route: nextRoute })
                }
                onOpenAgent={(agentId) =>
                  requestNavigation({
                    type: 'openAgent',
                    agentId,
                    tab: 'basic',
                  })
                }
              />
            )}

            {route === 'agents' && (
              <AgentsPage
                isSuperAdmin={isSuperAdmin}
                onOpenAgent={(agentId) =>
                  requestNavigation({
                    type: 'openAgent',
                    agentId,
                    tab: 'basic',
                  })
                }
                onNotify={notify}
                onAgentsChanged={refreshAgents}
              />
            )}

            {route === 'studio' && effectiveAgentId && (
              <AgentStudioPage
                agentId={effectiveAgentId}
                agents={agents}
                isSuperAdmin={isSuperAdmin}
                activeTab={studioTab}
                onSelectAgent={(agentId) =>
                  requestNavigation({ type: 'selectAgent', agentId })
                }
                onTabChange={(tab) =>
                  requestNavigation({ type: 'studioTab', tab })
                }
                onOpenAgent={(agentId) =>
                  requestNavigation({
                    type: 'openAgent',
                    agentId,
                    tab: 'basic',
                  })
                }
                onBack={() =>
                  requestNavigation({ type: 'route', route: 'agents' })
                }
                onNotify={notify}
                onDirtyChange={setIsStudioDirty}
                onAgentMutated={refreshAgents}
              />
            )}

            {(route === 'conversations' || route === 'evaluation') && (
              <ConversationsPage
                mode={route === 'evaluation' ? 'missing' : 'logs'}
                onNotify={notify}
                onRefreshBadge={refreshMissingBadge}
              />
            )}

            {route === 'users' && isSuperAdmin && (
              <UsersPage currentUser={user} onNotify={notify} />
            )}
          </div>
        </main>

        {/* Official Institutional Footer */}
        <footer className="border-t border-slate-200/80 bg-white/70 px-4 sm:px-6 lg:px-8 py-3">
          <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-500">
            <span>
              &copy; {new Date().getFullYear()}{' '}
              <strong className="text-slate-700">
                Dinas Komunikasi dan Informatika Kabupaten Sleman
              </strong>
            </span>
            <span className="text-slate-400">
              SIDA — Sleman Intelligent Digital Assistant • Layanan Informasi Publik SPBE
            </span>
          </div>
        </footer>
      </div>

      {/* Unsaved Changes Guard Modal */}
      {pendingNav && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#EEF4FB] text-[#0A3C75] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Perubahan Belum Disimpan
                  </h3>
                  <p className="text-[11.5px] text-slate-600">
                    Anda memiliki perubahan yang belum disimpan pada halaman ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingNav(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Jika Anda berpindah sekarang, perubahan yang baru diketik tidak akan tersimpan. Tetap di halaman ini untuk menekan tombol <strong>Simpan</strong> terlebih dahulu, atau abaikan perubahan?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingNav(null)}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer"
                >
                  Tetap di Sini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = pendingNav;
                    setPendingNav(null);
                    applyNavigation(target);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Abaikan &amp; Pindah
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Change Admin Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Ganti Kata Sandi Admin
                  </h3>
                  <p className="text-[11.5px] text-slate-500">
                    Akun: {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-5 space-y-3.5">
              {pwError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {pwError}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    Kata Sandi Saat Ini *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPwFields((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0A3C75] hover:underline cursor-pointer"
                  >
                    {showPwFields ? (
                      <>
                        <EyeOff className="w-3 h-3" /> Sembunyikan
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" /> Tampilkan sandi
                      </>
                    )}
                  </button>
                </div>
                <input
                  type={showPwFields ? 'text' : 'password'}
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, currentPassword: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kata Sandi Baru (min. 8 karakter) *
                </label>
                <input
                  type={showPwFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, newPassword: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
                <p className="text-[10.5px] text-slate-500 mt-1">
                  Wajib huruf besar, huruf kecil, angka, dan simbol (contoh: Kominfo@2026).
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ulangi Kata Sandi Baru *
                </label>
                <input
                  type={showPwFields ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, confirmPassword: e.target.value })
                  }
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPw}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingPw ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Toast Notification: Distinct Green (Success) vs Red (Error) */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${
              toast.type === 'error'
                ? 'bg-red-600 border-red-700 text-white'
                : 'bg-emerald-700 border-emerald-800 text-white'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-white shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
