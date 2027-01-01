import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Menu,
  X,
} from 'lucide-react';
import { apiRequest, getToken, setToken } from './api';
import type { User, Agent, DashboardOverview } from './types';
import { Sidebar, type NavRoute } from './components/Sidebar';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { AgentsPage } from './pages/AgentsPage';
import { AgentStudioPage, type StudioTab } from './pages/AgentStudioPage';
import { ConversationsPage } from './pages/ConversationsPage';

const VALID_ROUTES: NavRoute[] = [
  'dashboard',
  'agents',
  'studio',
  'conversations',
  'evaluation',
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
  if (parts[0] === 'users') {
    return { route: 'agents', agentId: null, studioTab: 'basic' };
  }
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

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  function notify(message: string, type: 'success' | 'error' = 'success') {
    setToast({ id: Date.now(), message, type });
  }

  useEffect(() => {
    if (!toast) return;
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setToast(null);
    }
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [toast]);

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
          if (res.user.assigned_agent_id) {
            setActiveAgentId(res.user.assigned_agent_id);
          }
          setRoute((prev) => (prev === 'agents' ? 'dashboard' : prev));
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
    const superAdmin = user?.role === 'super_admin' || user?.role === 'admin';
    setIsStudioDirty(false);
    if (nav.type === 'route') {
      const nextRoute = !superAdmin && nav.route === 'agents' ? 'dashboard' : nav.route;
      setRoute(nextRoute);
      refreshMissingBadge();
    } else if (nav.type === 'studioTab') {
      const targetId = activeAgentId || agents[0]?.id || null;
      if (!targetId) {
        setRoute(superAdmin ? 'agents' : 'dashboard');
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
    setRoute(!superAdmin && current.route === 'agents' ? 'dashboard' : current.route);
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

  // Guard: Admin OPD cannot access #/agents directly via URL hash
  useEffect(() => {
    if (!user) return;
    const superAdmin = user.role === 'super_admin' || user.role === 'admin';
    if (!superAdmin && route === 'agents') {
      setRoute('dashboard');
    }
  }, [user, route]);

  // Auto-logout cleanly when API returns 401 (expired token or deactivated account)
  useEffect(() => {
    function handleUnauthorized() {
      setUser(null);
      setAgents([]);
      setActiveAgentId(null);
      setIsStudioDirty(false);
      setRoute('dashboard');
      notify('Sesi Anda telah berakhir. Silakan masuk kembali.', 'error');
    }
    window.addEventListener('sida:unauthorized', handleUnauthorized);
    return () =>
      window.removeEventListener('sida:unauthorized', handleUnauthorized);
  }, []);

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
      <Sidebar
        currentRoute={route}
        activeStudioTab={studioTab}
        hasAgents={agents.length > 0}
        user={user}
        isSuperAdmin={isSuperAdmin}
        onNavigate={(nextRoute) =>
          requestNavigation({ type: 'route', route: nextRoute })
        }
        onNavigateStudioTab={(tab) =>
          requestNavigation({ type: 'studioTab', tab })
        }
        onLogout={handleLogout}
        openMissingCount={openMissingCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Accent Stripe (Desktop) + Compact Drawer Trigger (Mobile/Narrow) */}
        <header className="sticky top-0 z-30">
          <div className="h-[3px] w-full sleman-gold-stripe" />
          <div className="lg:hidden bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-4 py-2.5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#EEF4FB] text-[#0A3C75] cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-xs font-extrabold text-[#0A3C75] tracking-tight">
              SIDA Sleman — Diskominfo Kab. Sleman
            </span>
          </div>
        </header>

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

            {route === 'agents' && isSuperAdmin && (
              <AgentsPage
                currentUser={user}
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
                onUserUpdated={(updated) => setUser(updated)}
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
                  requestNavigation({
                    type: 'route',
                    route: isSuperAdmin ? 'agents' : 'dashboard',
                  })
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
          </div>
        </main>
      </div>

      {/* Unsaved Changes Guard Modal */}
      {pendingNav && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#0A3C75] shrink-0" />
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

      {/* Centered SweetAlert-style Notification Modal */}
      {toast && (
        <div
          key={toast.id}
          role="dialog"
          aria-modal="true"
          onClick={() => setToast(null)}
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-sm p-6 text-center sida-toast-in"
          >
            {toast.type === 'error' ? (
              <AlertCircle
                className="w-12 h-12 text-red-600 mx-auto"
                strokeWidth={1.75}
              />
            ) : (
              <CheckCircle2
                className="w-12 h-12 text-emerald-600 mx-auto"
                strokeWidth={1.75}
              />
            )}

            <h3 className="text-lg font-extrabold text-slate-900 mt-3.5">
              {toast.type === 'error' ? 'Gagal' : 'Berhasil'}
            </h3>
            <p className="text-xs sm:text-[13px] text-slate-600 mt-1.5 leading-relaxed">
              {toast.message}
            </p>

            <button
              type="button"
              autoFocus
              onClick={() => setToast(null)}
              className={`mt-5 w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                toast.type === 'error'
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'sleman-btn-primary'
              }`}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
