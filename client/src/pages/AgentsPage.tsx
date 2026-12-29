import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  X,
  Bot,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import {
  apiRequest,
  validateAdminEmailClient,
  validatePasswordClient,
} from '../api';
import type { AdminUserRecord, Agent, User } from '../types';

interface AgentsPageProps {
  currentUser: User;
  isSuperAdmin?: boolean;
  onOpenAgent: (agentId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onAgentsChanged?: () => void;
  onUserUpdated?: (user: User) => void;
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  currentUser,
  isSuperAdmin = true,
  onOpenAgent,
  onNotify,
  onAgentsChanged,
  onUserUpdated,
}) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'super' | 'specialized'>('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 8;
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Unified Onboarding Modal: Langkah 1 Akun Admin Baru -> Langkah 2 Chatbot OPD Baru
  const [showCreate, setShowCreate] = useState(false);
  const [showCreatePw, setShowCreatePw] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});
  const [createForm, setCreateForm] = useState({
    admin_name: '',
    admin_email: '',
    admin_password: '',
    opd_name: '',
    name: '',
    description: '',
    routing_keywords: '',
  });

  // Edit Existing Admin Modal
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [showAdminPw, setShowAdminPw] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminFormError, setAdminFormError] = useState('');
  const [adminFieldErrors, setAdminFieldErrors] = useState<Record<string, string>>({});
  const [adminForm, setAdminForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'dinas_admin' as 'super_admin' | 'dinas_admin',
    assigned_agent_id: '',
    unit: '',
    is_active: true,
  });
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);
  const [deletingService, setDeletingService] = useState(false);

  // Unified Edit Row Modal (Chatbot + its Pengelola)
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [showCurrentPw, setShowCurrentPw] = useState(true);
  const [showAgentPw, setShowAgentPw] = useState(false);
  const [savingAgent, setSavingAgent] = useState(false);
  const [agentFormError, setAgentFormError] = useState('');
  const [agentFieldErrors, setAgentFieldErrors] = useState<Record<string, string>>({});
  const [agentForm, setAgentForm] = useState({
    name: '',
    opd_name: '',
    description: '',
    routing_keywords: '',
    admin_id: '',
    admin_name: '',
    admin_email: '',
    current_admin_password: '',
    admin_password: '',
    admin_is_active: true,
  });

  async function loadAll() {
    setLoading(true);
    try {
      if (isSuperAdmin) {
        const [aRes, uRes] = await Promise.all([
          apiRequest<{ agents: Agent[] }>('/api/agents'),
          apiRequest<{ users: AdminUserRecord[] }>('/api/users'),
        ]);
        setAgents(aRes.agents);
        setUsers(uRes.users);
      } else {
        const aRes = await apiRequest<{ agents: Agent[] }>('/api/agents');
        setAgents(aRes.agents);
        setUsers([]);
      }
    } catch (err: any) {
      onNotify(err.message || 'Gagal memuat data chatbot & admin.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [isSuperAdmin]);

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
          ? `Chatbot "${agent.name}" aktif dan tampil kembali pada website embed.`
          : `Chatbot "${agent.name}" dinonaktifkan (disembunyikan dari website embed).`
      );
      onAgentsChanged?.();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  function openCreateModal() {
    setCreateError('');
    setCreateFieldErrors({});
    setShowCreatePw(false);
    setCreateForm({
      admin_name: '',
      admin_email: '',
      admin_password: '',
      opd_name: '',
      name: '',
      description: '',
      routing_keywords: '',
    });
    setShowCreate(true);
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    const errs: Record<string, string> = {};

    if (createForm.admin_name.trim().length < 3) {
      errs.admin_name = 'Nama lengkap minimal 3 karakter.';
    }
    const cleanEmail = createForm.admin_email.trim().toLowerCase().replace(/^@+/, '');
    const emailErr = validateAdminEmailClient(createForm.admin_email);
    if (emailErr) {
      errs.admin_email = emailErr;
    } else {
      const dup = users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (dup) {
        errs.admin_email = `Username "${cleanEmail}" sudah dipakai oleh "${dup.name}".`;
      }
    }
    if (!createForm.admin_password) {
      errs.admin_password = 'Kata sandi wajib diisi.';
    } else {
      const pwErr = validatePasswordClient(createForm.admin_password, cleanEmail);
      if (pwErr) errs.admin_password = pwErr;
    }
    if (createForm.opd_name.trim().length < 3) {
      errs.opd_name = 'Nama instansi minimal 3 karakter.';
    }
    if (createForm.name.trim().length < 3) {
      errs.name = 'Nama chatbot minimal 3 karakter.';
    }

    if (Object.keys(errs).length > 0) {
      setCreateFieldErrors(errs);
      return;
    }
    setCreateFieldErrors({});

    setCreating(true);
    try {
      const res = await apiRequest<{
        agent: Agent;
        created_admin?: AdminUserRecord | null;
      }>('/api/agents', {
        method: 'POST',
        body: JSON.stringify({
          name: createForm.name.trim(),
          opd_name: createForm.opd_name.trim(),
          description: createForm.description.trim(),
          agent_role: 'specialized',
          enable_router: false,
          routing_keywords: createForm.routing_keywords.trim(),
          create_admin: true,
          admin_name: createForm.admin_name.trim(),
          admin_email: cleanEmail,
          admin_password: createForm.admin_password,
          tone: 'ramah',
          primaryColor: '#0A3C75',
        }),
      });
      setShowCreate(false);
      onNotify(
        `Akun admin "${res.created_admin?.email || cleanEmail}" dan Chatbot OPD "${res.agent.name}" berhasil dibuat!`
      );
      await loadAll();
      onAgentsChanged?.();
      onOpenAgent(res.agent.id);
    } catch (err: any) {
      setCreateError(err.message || 'Gagal membuat akun admin dan chatbot OPD.');
    } finally {
      setCreating(false);
    }
  }

  function openEditAdminModal(u: AdminUserRecord) {
    setEditingUser(u);
    setAdminFormError('');
    setAdminFieldErrors({});
    setShowAdminPw(false);
    const opdAgents = agents.filter((a) => a.agent_role !== 'super');
    setAdminForm({
      name: u.name,
      email: u.email,
      password: u.current_password || '',
      role: u.role === 'super_admin' ? 'super_admin' : 'dinas_admin',
      assigned_agent_id: u.assigned_agent_id || opdAgents[0]?.id || '',
      unit: u.unit || '',
      is_active: u.is_active,
    });
  }

  async function handleSaveEditedAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setAdminFormError('');
    const errs: Record<string, string> = {};

    if (adminForm.name.trim().length < 3) {
      errs.name = 'Nama lengkap minimal 3 karakter.';
    }
    const cleanEmail = adminForm.email.trim().toLowerCase().replace(/^@+/, '');
    const emailErr = validateAdminEmailClient(adminForm.email);
    if (emailErr) {
      errs.email = emailErr;
    } else {
      const dup = users.find(
        (u) => u.email.toLowerCase() === cleanEmail && u.id !== editingUser.id
      );
      if (dup) {
        errs.email = `Username "${cleanEmail}" sudah dipakai oleh "${dup.name}".`;
      }
    }
    if (adminForm.password.length > 0) {
      const pwErr = validatePasswordClient(adminForm.password, cleanEmail);
      if (pwErr) errs.password = pwErr;
    }

    if (Object.keys(errs).length > 0) {
      setAdminFieldErrors(errs);
      return;
    }
    setAdminFieldErrors({});

    setSavingAdmin(true);
    try {
      const payload: Record<string, any> = {
        name: adminForm.name.trim(),
        email: cleanEmail,
        unit: adminForm.unit.trim(),
        assigned_agent_id:
          adminForm.role === 'dinas_admin' ? adminForm.assigned_agent_id : null,
        is_active: adminForm.is_active,
      };
      if (adminForm.password.length > 0) {
        payload.password = adminForm.password;
      }
      await apiRequest(`/api/users/${editingUser.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onNotify(`Akun admin "${payload.name}" berhasil diperbarui.`);
      setEditingUser(null);
      await loadAll();
    } catch (err: any) {
      setAdminFormError(err.message || 'Gagal memperbarui akun admin.');
    } finally {
      setSavingAdmin(false);
    }
  }

  function getAdminsForAgent(a: Agent): AdminUserRecord[] {
    if (!isSuperAdmin) return [];
    if (a.agent_role === 'super') {
      return superAdmins.length > 0
        ? superAdmins
        : [
            {
              ...currentUser,
              is_active: currentUser.is_active ?? true,
              created_at: '',
            },
          ];
    }
    return dinasAdminsByAgent.get(a.id) || [];
  }

  function selectAdminForAgentModal(u: AdminUserRecord) {
    setAgentForm((prev) => ({
      ...prev,
      admin_id: u.id,
      admin_name: u.name,
      admin_email: u.email,
      current_admin_password: u.current_password || '',
      admin_password: '',
      admin_is_active: u.is_active,
    }));
  }

  function openEditAgentModal(a: Agent) {
    const primaryAdmin = getAdminsForAgent(a)[0] || null;
    setEditingAgent(a);
    setAgentFormError('');
    setAgentFieldErrors({});
    setShowCurrentPw(true);
    setShowAgentPw(false);
    setAgentForm({
      name: a.name || '',
      opd_name: a.opd_name || '',
      description: a.description || '',
      routing_keywords: a.routing_keywords || '',
      admin_id: primaryAdmin?.id || '',
      admin_name: primaryAdmin?.name || '',
      admin_email: primaryAdmin?.email || '',
      current_admin_password: primaryAdmin?.current_password || '',
      admin_password: '',
      admin_is_active: primaryAdmin?.is_active ?? true,
    });
  }

  async function handleSaveEditedAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAgent) return;
    setAgentFormError('');
    const errs: Record<string, string> = {};

    if (agentForm.opd_name.trim().length < 3) {
      errs.opd_name = 'Nama instansi minimal 3 karakter.';
    }
    if (agentForm.name.trim().length < 3) {
      errs.name = 'Nama chatbot minimal 3 karakter.';
    }

    const hasAdminToUpdate = Boolean(isSuperAdmin && agentForm.admin_id);
    const cleanAdminEmail = agentForm.admin_email.trim().toLowerCase().replace(/^@+/, '');
    if (hasAdminToUpdate) {
      if (agentForm.admin_name.trim().length < 3) {
        errs.admin_name = 'Nama pengelola minimal 3 karakter.';
      }
      const emailErr = validateAdminEmailClient(agentForm.admin_email);
      if (emailErr) {
        errs.admin_email = emailErr;
      } else {
        const dup = users.find(
          (u) => u.email.toLowerCase() === cleanAdminEmail && u.id !== agentForm.admin_id
        );
        if (dup) {
          errs.admin_email = `Username "${cleanAdminEmail}" sudah dipakai oleh "${dup.name}".`;
        }
      }
      if (agentForm.admin_password.length > 0) {
        const pwErr = validatePasswordClient(agentForm.admin_password, cleanAdminEmail);
        if (pwErr) errs.admin_password = pwErr;
      }
    }

    if (Object.keys(errs).length > 0) {
      setAgentFieldErrors(errs);
      return;
    }
    setAgentFieldErrors({});

    setSavingAgent(true);
    try {
      const payload: Record<string, any> = {
        name: agentForm.name.trim(),
        opd_name: agentForm.opd_name.trim(),
        description: agentForm.description.trim(),
      };
      if (isSuperAdmin && editingAgent.agent_role !== 'super') {
        payload.routing_keywords = agentForm.routing_keywords.trim();
      }
      await apiRequest(`/api/agents/${editingAgent.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      if (hasAdminToUpdate) {
        const userPayload: Record<string, any> = {
          name: agentForm.admin_name.trim(),
          email: cleanAdminEmail,
          unit: agentForm.opd_name.trim(),
          assigned_agent_id:
            editingAgent.agent_role === 'super' ? null : editingAgent.id,
          is_active: agentForm.admin_is_active,
        };
        if (agentForm.admin_password.length > 0) {
          userPayload.password = agentForm.admin_password;
        }
        const userRes = await apiRequest<{ user: User }>(
          `/api/users/${agentForm.admin_id}`,
          {
            method: 'PUT',
            body: JSON.stringify(userPayload),
          }
        );
        if (userRes.user && userRes.user.id === currentUser.id) {
          onUserUpdated?.(userRes.user);
        }
      }

      onNotify(`Perubahan layanan "${payload.name}" berhasil disimpan.`);
      setEditingAgent(null);
      await loadAll();
      onAgentsChanged?.();
    } catch (err: any) {
      setAgentFormError(err.message || 'Gagal menyimpan perubahan.');
    } finally {
      setSavingAgent(false);
    }
  }

  async function handleDeleteService() {
    if (!deleteTarget) return;
    setDeletingService(true);
    try {
      await apiRequest(`/api/agents/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify(`Layanan "${deleteTarget.name}" dan akun pengelolanya telah dihapus.`);
      setDeleteTarget(null);
      await loadAll();
      onAgentsChanged?.();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeletingService(false);
    }
  }

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter]);

  const opdOnlyAgents = agents.filter((a) => a.agent_role !== 'super');
  const superAdmins: AdminUserRecord[] = [];
  const dinasAdminsByAgent = new Map<string, AdminUserRecord[]>();
  const orphanedAdmins: AdminUserRecord[] = [];
  const agentIdSet = new Set(agents.map((a) => a.id));

  for (const u of users) {
    if (u.role === 'super_admin') {
      superAdmins.push(u);
      continue;
    }
    if (u.assigned_agent_id && agentIdSet.has(u.assigned_agent_id)) {
      const list = dinasAdminsByAgent.get(u.assigned_agent_id) || [];
      list.push(u);
      dinasAdminsByAgent.set(u.assigned_agent_id, list);
    } else {
      orphanedAdmins.push(u);
    }
  }

  const hasFilter = search.trim() !== '' || roleFilter !== 'all';
  const filtered = agents.filter((a) => {
    const q = search.toLowerCase().trim();
    const assignedAdmins =
      a.agent_role === 'super'
        ? superAdmins
        : dinasAdminsByAgent.get(a.id) || [];
    const matchAdmin = assignedAdmins.some(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
    const matchText =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.opd_name.toLowerCase().includes(q) ||
      a.slug.toLowerCase().includes(q) ||
      matchAdmin;
    const matchRole = roleFilter === 'all' || a.agent_role === roleFilter;
    return matchText && matchRole;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const isEditingSelf = editingUser?.id === currentUser.id;

  return (
    <div className="space-y-5">
      {/* Formal Government / Diskominfo Masthead (Unified with Beranda) */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white shadow-[0_4px_18px_rgba(10,60,117,0.16)] border border-[#0A3C75]">
        <div className="h-[3px] w-full bg-gradient-to-r from-[#D4A64A] via-[#E6C574] to-[#D4A64A]/60" />
        <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/20 text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/90">
                {isSuperAdmin
                  ? 'Dinas Komunikasi dan Informatika Kabupaten Sleman'
                  : 'Pengelolaan Layanan Perangkat Daerah'}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                {isSuperAdmin ? 'Chatbot & Pengelola' : 'Chatbot Instansi'}
              </h1>
              <p className="text-xs sm:text-[13px] text-sky-100/85 mt-0.5">
                {isSuperAdmin
                  ? 'Kelola layanan asisten virtual, basis materi, status tayang, dan akun pengelola tiap perangkat daerah.'
                  : 'Kelola profil, basis pengetahuan, integrasi API, dan kode pasang web untuk chatbot instansi Anda.'}
              </p>
            </div>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-extrabold shadow-sm transition-colors self-start md:self-auto shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Layanan
            </button>
          )}
        </div>
      </div>

      {/* Unified Service & Admin Management Card */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
        {/* Card Header + Integrated Search & Filter */}
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {isSuperAdmin
                    ? 'Daftar Layanan Chatbot & Pengelola OPD'
                    : 'Layanan Chatbot Instansi Anda'}
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[#0A3C75] shrink-0 tabular-nums">
                  {filtered.length} / {agents.length}
                </span>
              </div>
              <p className="text-[11.5px] text-slate-500 truncate">
                {isSuperAdmin
                  ? 'Klik nama layanan untuk membuka pengaturan chatbot, atau gunakan tombol Ubah dan Hapus'
                  : 'Klik nama layanan untuk membuka pengaturan chatbot instansi Anda'}
              </p>
            </div>
          </div>

          {(isSuperAdmin || agents.length > 1) && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isSuperAdmin
                      ? 'Cari layanan atau pengelola...'
                      : 'Cari nama chatbot atau instansi...'
                  }
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>

              {isSuperAdmin && (
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as any)}
                  className="px-3 py-2 text-xs bg-white rounded-lg border border-[#CBD8EA] text-slate-700 font-semibold focus:border-[#0A3C75] outline-none"
                >
                  <option value="all">Semua Layanan</option>
                  <option value="super">Portal Utama</option>
                  <option value="specialized">Khusus OPD</option>
                </select>
              )}

              <button
                type="button"
                disabled={!hasFilter}
                onClick={() => {
                  setSearch('');
                  setRoleFilter('all');
                }}
                title={
                  hasFilter
                    ? 'Atur ulang pencarian dan filter'
                    : 'Aktif otomatis saat pencarian atau filter digunakan'
                }
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold shrink-0 transition-colors ${
                  hasFilter
                    ? 'bg-white border-[#0A3C75] text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer'
                    : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Atur Ulang
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Memuat data layanan...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#EEF4FB] border border-[#D4E1F0] text-[#0A3C75] flex items-center justify-center mx-auto mb-3">
              <Bot className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-800">
              {agents.length === 0
                ? 'Belum Ada Layanan Chatbot Terdaftar'
                : 'Tidak Ada Layanan yang Cocok'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {agents.length === 0
                ? 'Klik tombol "Tambah Layanan" di kanan atas untuk membuat akun pengelola OPD dan layanan chatbot pertamanya.'
                : 'Coba ubah kata kunci pencarian atau klik Atur Ulang.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-[#F8FAFD]">
                    <th className="py-3 pl-5 pr-3">Layanan &amp; Instansi</th>
                    {isSuperAdmin && <th className="py-3 px-3">Pengelola</th>}
                    <th className="py-3 px-3">Status Tayang</th>
                    <th className="py-3 pl-3 pr-5 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((agent) => {
                    const assignedAdmins = getAdminsForAgent(agent);
                    return (
                      <tr
                        key={agent.id}
                        className="hover:bg-[#F8FBFF] transition-colors"
                      >
                        {/* Col 1: Layanan & Instansi */}
                        <td className="py-3.5 pl-5 pr-3 min-w-[230px]">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white font-bold text-xs flex items-center justify-center shrink-0">
                              {agent.widget_config?.avatarText || 'SD'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => onOpenAgent(agent.id)}
                                  className="font-bold text-slate-900 hover:text-[#0A3C75] text-[13.5px] text-left cursor-pointer transition-colors"
                                >
                                  {agent.name}
                                </button>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {agent.opd_name}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Col 2: Pengelola (Super Admin only) */}
                        {isSuperAdmin && (
                          <td className="py-3.5 px-3 min-w-[215px]">
                            {assignedAdmins.length === 0 ? (
                              <span className="text-xs font-medium text-slate-500">
                                {agent.agent_role === 'super'
                                  ? 'Super Admin'
                                  : 'Belum ada pengelola'}
                              </span>
                            ) : (
                              <div className="space-y-1.5">
                                {assignedAdmins.map((u) => (
                                  <div key={u.id} className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-slate-800">
                                        {u.name}
                                      </span>
                                      {!u.is_active && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                                          Nonaktif
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 font-mono">
                                      @{u.email}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        )}

                        {/* Col 3: Status Toggle */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={agent.status === 'active'}
                              disabled={!isSuperAdmin || togglingId === agent.id}
                              title={
                                isSuperAdmin
                                  ? 'Aktif = tampil di website embed · Nonaktif = widget chatbot disembunyikan dari website'
                                  : 'Status tayang embed dikelola oleh Super Admin Diskominfo'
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
                              className={`text-xs font-bold ${
                                agent.status === 'active'
                                  ? 'text-[#0A3C75]'
                                  : 'text-slate-500'
                              }`}
                            >
                              {agent.status === 'active' ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                        </td>

                        {/* Col 4: Tindakan (Ikon Ubah & Hapus tegas) */}
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditAgentModal(agent)}
                              title="Ubah identitas layanan & pengelola"
                              aria-label="Ubah identitas layanan & pengelola"
                              className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-[#0A3C75] hover:bg-[#082F5E] text-white shadow-xs transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" strokeWidth={2.2} />
                            </button>
                            {isSuperAdmin && agent.agent_role !== 'super' && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(agent)}
                                title="Hapus chatbot dan akun pengelola"
                                aria-label="Hapus chatbot dan akun pengelola"
                                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-red-600 hover:bg-red-700 text-white shadow-xs transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={2.2} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-slate-100 bg-[#F8FAFD] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Halaman <strong className="text-slate-800">{safePage}</strong> dari{' '}
                  <strong className="text-slate-800">{totalPages}</strong> ({filtered.length} layanan)
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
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

      {/* Orphaned DinAdmin fallback if any */}
      {isSuperAdmin && orphanedAdmins.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-extrabold text-amber-900">
            Akun Admin Dinas yang Belum Tertaut ke Chatbot
          </div>
          <div className="flex flex-wrap gap-2">
            {orphanedAdmins.map((u) => (
              <div
                key={u.id}
                className="inline-flex items-center gap-2 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs"
              >
                <span className="font-bold text-slate-800">{u.name}</span>
                <span className="text-slate-500">({u.email})</span>
                <button
                  type="button"
                  onClick={() => openEditAdminModal(u)}
                  className="text-[#0A3C75] font-bold hover:underline cursor-pointer"
                >
                  Tautkan / Edit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unified Onboarding Modal: Langkah 1 Akun Pengelola -> Langkah 2 Chatbot Instansi */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateSubmit}
            noValidate
            autoComplete="off"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200/90 flex items-center justify-between shrink-0">
              <h3 className="text-base font-extrabold text-slate-900">
                Tambah <span className="text-[#0A3C75]">Layanan Baru</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
              {createError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </div>
              )}

              {/* LANGKAH 1: AKUN PENGELOLA */}
              <div className="rounded-xl border border-[#CBD8EA] bg-[#F6F9FC] p-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="text-xs font-extrabold text-[#0A3C75]">
                    Akun Pengelola
                  </div>
                </div>

                <div>
                  <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    value={createForm.admin_name}
                    onChange={(e) => {
                      setCreateForm({ ...createForm, admin_name: e.target.value });
                      if (createFieldErrors.admin_name) {
                        setCreateFieldErrors((p) => ({ ...p, admin_name: '' }));
                      }
                    }}
                    placeholder="Admin Dukcapil Sleman"
                    className={`w-full px-3 py-2 text-sm bg-white rounded-xl border outline-none ${
                      createFieldErrors.admin_name
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                        : 'border-slate-300 focus:border-[#0A3C75]'
                    }`}
                  />
                  {createFieldErrors.admin_name && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {createFieldErrors.admin_name}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Username *
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={createForm.admin_email}
                      onChange={(e) => {
                        setCreateForm({ ...createForm, admin_email: e.target.value });
                        if (createFieldErrors.admin_email) {
                          setCreateFieldErrors((p) => ({ ...p, admin_email: '' }));
                        }
                      }}
                      placeholder="admin_dukcapil"
                      className={`w-full px-3 py-2 text-sm bg-white rounded-xl border outline-none ${
                        createFieldErrors.admin_email
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                    {createFieldErrors.admin_email && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {createFieldErrors.admin_email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Kata Sandi *
                    </label>
                    <div className="relative">
                      <input
                        type={showCreatePw ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={createForm.admin_password}
                        onChange={(e) => {
                          setCreateForm({
                            ...createForm,
                            admin_password: e.target.value,
                          });
                          if (createFieldErrors.admin_password) {
                            setCreateFieldErrors((p) => ({ ...p, admin_password: '' }));
                          }
                        }}
                        placeholder="Dukcapil@2026"
                        className={`w-full pl-3 pr-9 py-2 text-sm bg-white rounded-xl border outline-none ${
                          createFieldErrors.admin_password
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePw((v) => !v)}
                        aria-label={
                          showCreatePw
                            ? 'Sembunyikan kata sandi'
                            : 'Lihat kata sandi'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                      >
                        {showCreatePw ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {createFieldErrors.admin_password && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {createFieldErrors.admin_password}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Username 4–30 karakter (huruf kecil, angka, titik, atau <code>_</code>). Kata sandi min. 8 karakter dengan huruf besar, kecil, angka, dan simbol.
                </p>
              </div>

              {/* LANGKAH 2: CHATBOT INSTANSI */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="text-xs font-extrabold text-slate-900">
                    Chatbot Khusus OPD
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Nama Instansi *
                    </label>
                    <input
                      type="text"
                      value={createForm.opd_name}
                      onChange={(e) => {
                        setCreateForm({ ...createForm, opd_name: e.target.value });
                        if (createFieldErrors.opd_name) {
                          setCreateFieldErrors((p) => ({ ...p, opd_name: '' }));
                        }
                      }}
                      placeholder="Dinas Dukcapil Sleman"
                      className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                        createFieldErrors.opd_name
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                    {createFieldErrors.opd_name && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {createFieldErrors.opd_name}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Nama Chatbot *
                    </label>
                    <input
                      type="text"
                      value={createForm.name}
                      onChange={(e) => {
                        setCreateForm({ ...createForm, name: e.target.value });
                        if (createFieldErrors.name) {
                          setCreateFieldErrors((p) => ({ ...p, name: '' }));
                        }
                      }}
                      placeholder="SIDA Dukcapil Sleman"
                      className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                        createFieldErrors.name
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                    {createFieldErrors.name && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {createFieldErrors.name}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                    Deskripsi Layanan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={createForm.description}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, description: e.target.value })
                    }
                    placeholder="Layanan informasi KTP-el, Kartu Keluarga, dan Akta Catatan Sipil"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Layanan baru otomatis berjenis <strong>Khusus OPD</strong>. Materinya tetap terisolasi di instansi ini, namun dapat diakses otomatis oleh <strong>Portal Utama (Super Agent)</strong>.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {creating ? 'Menyimpan...' : 'Simpan Layanan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Existing Admin Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Ubah Akun Pengelola</h3>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  Perbarui data akun, kata sandi, dan penugasan Chatbot OPD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEditedAdmin}
              noValidate
              autoComplete="off"
              className="p-5 space-y-3.5"
            >
              {adminFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{adminFormError}</span>
                </div>
              )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    value={adminForm.name}
                    onChange={(e) => {
                      setAdminForm({ ...adminForm, name: e.target.value });
                      if (adminFieldErrors.name) setAdminFieldErrors((p) => ({ ...p, name: '' }));
                    }}
                    className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                      adminFieldErrors.name
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                        : 'border-slate-300 focus:border-[#0A3C75]'
                    }`}
                  />
                  {adminFieldErrors.name && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">{adminFieldErrors.name}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Username Login *
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={adminForm.email}
                    onChange={(e) => {
                      setAdminForm({ ...adminForm, email: e.target.value });
                      if (adminFieldErrors.email) setAdminFieldErrors((p) => ({ ...p, email: '' }));
                    }}
                    placeholder="Contoh: admin_diskominfo"
                    className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                      adminFieldErrors.email
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                        : 'border-slate-300 focus:border-[#0A3C75]'
                    }`}
                  />
                  {adminFieldErrors.email && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">{adminFieldErrors.email}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Peran (Role)
                  </label>
                  <div className="px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-semibold">
                    {adminForm.role === 'super_admin'
                      ? 'Super Admin Diskominfo'
                      : 'Admin Dinas / OPD (Bawahan)'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ubah Kata Sandi (Opsional)
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPw ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={adminForm.password}
                      onChange={(e) => {
                        setAdminForm({ ...adminForm, password: e.target.value });
                        if (adminFieldErrors.password) setAdminFieldErrors((p) => ({ ...p, password: '' }));
                      }}
                      placeholder="Kosongkan jika tidak diubah"
                      className={`w-full pl-3 pr-9 py-2 text-sm rounded-xl border outline-none ${
                        adminFieldErrors.password
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPw((v) => !v)}
                      aria-label={
                        showAdminPw
                          ? 'Sembunyikan kata sandi'
                          : 'Lihat kata sandi'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                    >
                      {showAdminPw ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {adminFieldErrors.password && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">{adminFieldErrors.password}</p>
                  )}
                </div>
              </div>

              {adminForm.role === 'dinas_admin' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Chatbot OPD yang Dikelola *
                  </label>
                  <select
                    required
                    value={adminForm.assigned_agent_id}
                    onChange={(e) => {
                      const chosen = opdOnlyAgents.find((a) => a.id === e.target.value);
                      setAdminForm({
                        ...adminForm,
                        assigned_agent_id: e.target.value,
                        unit: chosen?.opd_name || adminForm.unit,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:border-[#0A3C75] outline-none"
                  >
                    {opdOnlyAgents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.opd_name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Unit / Dinas
                </label>
                <input
                  type="text"
                  value={adminForm.unit}
                  onChange={(e) =>
                    setAdminForm({ ...adminForm, unit: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                />
              </div>

              <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] cursor-pointer">
                <span className="text-xs font-bold text-slate-800">
                  Aktifkan akun ini agar dapat login
                </span>
                <input
                  type="checkbox"
                  disabled={isEditingSelf}
                  checked={adminForm.is_active}
                  onChange={(e) =>
                    setAdminForm({ ...adminForm, is_active: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0A3C75] cursor-pointer disabled:opacity-50"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAdmin}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingAdmin ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Edit Layanan Modal (Chatbot + Pengelola, no extra link) */}
      {editingAgent && (() => {
        const agentAdmins = getAdminsForAgent(editingAgent);
        const editingOwnAccount = agentForm.admin_id === currentUser.id;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEditedAgent}
              noValidate
              autoComplete="off"
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Ubah Layanan
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingAgent(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
                {agentFormError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{agentFormError}</span>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold text-slate-900">
                    Chatbot
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                        Nama Instansi *
                      </label>
                      <input
                        type="text"
                        value={agentForm.opd_name}
                        onChange={(e) => {
                          setAgentForm({ ...agentForm, opd_name: e.target.value });
                          if (agentFieldErrors.opd_name) setAgentFieldErrors((p) => ({ ...p, opd_name: '' }));
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                          agentFieldErrors.opd_name
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      {agentFieldErrors.opd_name && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">{agentFieldErrors.opd_name}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                        Nama Chatbot *
                      </label>
                      <input
                        type="text"
                        value={agentForm.name}
                        onChange={(e) => {
                          setAgentForm({ ...agentForm, name: e.target.value });
                          if (agentFieldErrors.name) setAgentFieldErrors((p) => ({ ...p, name: '' }));
                        }}
                        className={`w-full px-3 py-2 text-sm rounded-xl border outline-none ${
                          agentFieldErrors.name
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      {agentFieldErrors.name && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">{agentFieldErrors.name}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Deskripsi Layanan
                    </label>
                    <input
                      type="text"
                      value={agentForm.description}
                      onChange={(e) =>
                        setAgentForm({ ...agentForm, description: e.target.value })
                      }
                      placeholder="Ringkasan tugas pokok atau cakupan layanan chatbot ini"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                </div>

                {isSuperAdmin && agentAdmins.length > 0 && (
                  <div className="rounded-xl border border-[#CBD8EA] bg-[#F6F9FC] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-[#0A3C75]">
                        {editingAgent.agent_role === 'super'
                          ? 'Akun Super Admin (Melekat pada Portal Utama)'
                          : 'Akun Pengelola'}
                      </div>
                      {agentAdmins.length > 1 && (
                        <select
                          value={agentForm.admin_id}
                          onChange={(e) => {
                            const picked = agentAdmins.find((u) => u.id === e.target.value);
                            if (picked) selectAdminForAgentModal(picked);
                          }}
                          className="px-2 py-1 text-xs rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold outline-none"
                        >
                          {agentAdmins.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Nama Pengelola *
                        </label>
                        <input
                          type="text"
                          value={agentForm.admin_name}
                          onChange={(e) => {
                            setAgentForm({ ...agentForm, admin_name: e.target.value });
                            if (agentFieldErrors.admin_name) setAgentFieldErrors((p) => ({ ...p, admin_name: '' }));
                          }}
                          className={`w-full px-3 py-2 text-sm bg-white rounded-xl border outline-none ${
                            agentFieldErrors.admin_name
                              ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                              : 'border-slate-300 focus:border-[#0A3C75]'
                          }`}
                        />
                        {agentFieldErrors.admin_name && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">{agentFieldErrors.admin_name}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Username *
                        </label>
                        <input
                          type="text"
                          autoComplete="off"
                          value={agentForm.admin_email}
                          onChange={(e) => {
                            setAgentForm({ ...agentForm, admin_email: e.target.value });
                            if (agentFieldErrors.admin_email) setAgentFieldErrors((p) => ({ ...p, admin_email: '' }));
                          }}
                          placeholder="Contoh: admin_diskominfo"
                          className={`w-full px-3 py-2 text-sm bg-white rounded-xl border outline-none ${
                            agentFieldErrors.admin_email
                              ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                              : 'border-slate-300 focus:border-[#0A3C75]'
                          }`}
                        />
                        {agentFieldErrors.admin_email && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">{agentFieldErrors.admin_email}</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-start">
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Kata Sandi Saat Ini
                        </label>
                        <div className="relative">
                          <input
                            type={showCurrentPw ? 'text' : 'password'}
                            readOnly
                            value={agentForm.current_admin_password}
                            placeholder="Belum terbaca — restart server"
                            className="w-full pl-3 pr-9 py-2 text-sm font-mono bg-slate-100/90 text-slate-800 rounded-xl border border-slate-200 outline-none select-all"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPw((v) => !v)}
                            aria-label={
                              showCurrentPw
                                ? 'Sembunyikan kata sandi saat ini'
                                : 'Lihat kata sandi saat ini'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                          >
                            {showCurrentPw ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Ubah Kata Sandi (Opsional)
                        </label>
                        <div className="relative">
                          <input
                            type={showAgentPw ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={agentForm.admin_password}
                            onChange={(e) => {
                              setAgentForm({
                                ...agentForm,
                                admin_password: e.target.value,
                              });
                              if (agentFieldErrors.admin_password) setAgentFieldErrors((p) => ({ ...p, admin_password: '' }));
                            }}
                            placeholder="Kosongkan jika tetap"
                            className={`w-full pl-3 pr-9 py-2 text-sm bg-white rounded-xl border outline-none ${
                              agentFieldErrors.admin_password
                                ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                                : 'border-slate-300 focus:border-[#0A3C75]'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowAgentPw((v) => !v)}
                            aria-label={
                              showAgentPw
                                ? 'Sembunyikan kata sandi baru'
                                : 'Lihat kata sandi baru'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                          >
                            {showAgentPw ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {agentFieldErrors.admin_password && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">{agentFieldErrors.admin_password}</p>
                        )}
                      </div>
                    </div>

                    {isSuperAdmin && !editingOwnAccount && editingAgent.agent_role !== 'super' && (
                      <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-700 leading-tight">
                            Akun Pengelola Aktif
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                            Nonaktifkan untuk blokir login akun ini
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={agentForm.admin_is_active}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              admin_is_active: e.target.checked,
                            })
                          }
                          className="w-4 h-4 accent-[#0A3C75] cursor-pointer shrink-0"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingAgent(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAgent}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingAgent ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Hapus Layanan</h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 leading-relaxed">
                Anda akan menghapus layanan <strong>{deleteTarget.name}</strong> secara <strong>permanen</strong>. Tindakan ini ikut menghapus seluruh <strong>dokumen &amp; URL basis pengetahuan, riwayat percakapan, konektor API, serta akun pengelola OPD</strong> yang terhubung dan tidak dapat dibatalkan.
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingService}
                  onClick={handleDeleteService}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {deletingService ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
