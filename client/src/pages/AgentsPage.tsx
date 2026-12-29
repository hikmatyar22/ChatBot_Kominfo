import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  ExternalLink,
  X,
  Bot,
  RotateCcw,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  apiRequest,
  validateAdminEmailClient,
  validatePasswordClient,
} from '../api';
import type { AdminUserRecord, Agent, User } from '../types';
import { PageBanner } from '../components/PageBanner';

interface AgentsPageProps {
  currentUser: User;
  isSuperAdmin?: boolean;
  onOpenAgent: (agentId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onAgentsChanged?: () => void;
}

function providerLabel(provider?: string): string {
  if (provider === 'gemini') return 'Gemini Free';
  if (provider === 'groq') return 'Groq Free';
  if (provider === 'ollama') return 'Ollama Lokal';
  return 'AI Belum Diatur';
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  currentUser,
  isSuperAdmin = true,
  onOpenAgent,
  onNotify,
  onAgentsChanged,
}) => {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'super' | 'specialized'>('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 8;
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Unified Onboarding Modal: Langkah 1 Akun Admin Baru -> Langkah 2 Chatbot OPD Baru
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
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
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminFormError, setAdminFormError] = useState('');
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
  const [savingAgent, setSavingAgent] = useState(false);
  const [agentFormError, setAgentFormError] = useState('');
  const [agentForm, setAgentForm] = useState({
    name: '',
    opd_name: '',
    description: '',
    routing_keywords: '',
    admin_id: '',
    admin_name: '',
    admin_email: '',
    admin_password: '',
    admin_is_active: true,
  });

  const apiBase = window.location.origin.includes('5173')
    ? 'http://localhost:3001'
    : window.location.origin;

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

  function copyEmbed(slug: string, name: string) {
    const snippet = `<script src="${apiBase}/widget.js" data-agent="${slug}"></script>`;
    navigator.clipboard.writeText(snippet);
    setCopiedSlug(slug);
    onNotify(`Kode embed untuk "${name}" berhasil disalin!`);
    setTimeout(() => setCopiedSlug(null), 1800);
  }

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
          ? `Chatbot "${agent.name}" diaktifkan kembali.`
          : `Chatbot "${agent.name}" dinonaktifkan sementara.`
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

    if (!createForm.admin_name.trim()) {
      setCreateError('Nama lengkap Admin Dinas wajib diisi terlebih dahulu.');
      return;
    }
    const emailErr = validateAdminEmailClient(createForm.admin_email);
    if (emailErr) {
      setCreateError(emailErr);
      return;
    }
    const cleanEmail = createForm.admin_email.trim().toLowerCase();
    const dup = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (dup) {
      setCreateError(
        `Email "${cleanEmail}" sudah terdaftar pada akun "${dup.name}". Gunakan email lain.`
      );
      return;
    }
    const pwErr = validatePasswordClient(createForm.admin_password, cleanEmail);
    if (pwErr) {
      setCreateError(pwErr);
      return;
    }

    if (!createForm.opd_name.trim() || !createForm.name.trim()) {
      setCreateError('Nama instansi / OPD dan nama chatbot wajib diisi.');
      return;
    }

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
    const opdAgents = agents.filter((a) => a.agent_role !== 'super');
    setAdminForm({
      name: u.name,
      email: u.email,
      password: '',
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
    const emailErr = validateAdminEmailClient(adminForm.email);
    if (emailErr) {
      setAdminFormError(emailErr);
      return;
    }
    const cleanEmail = adminForm.email.trim().toLowerCase();
    const dup = users.find(
      (u) => u.email.toLowerCase() === cleanEmail && u.id !== editingUser.id
    );
    if (dup) {
      setAdminFormError(
        `Email "${cleanEmail}" sudah terdaftar pada akun "${dup.name}". Gunakan email lain.`
      );
      return;
    }
    if (adminForm.password.length > 0) {
      const pwErr = validatePasswordClient(adminForm.password, cleanEmail);
      if (pwErr) {
        setAdminFormError(pwErr);
        return;
      }
    }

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

  function selectAdminForAgentModal(u: AdminUserRecord) {
    setAgentForm((prev) => ({
      ...prev,
      admin_id: u.id,
      admin_name: u.name,
      admin_email: u.email,
      admin_password: '',
      admin_is_active: u.is_active,
    }));
  }

  function openEditAgentModal(a: Agent) {
    const primaryAdmin = dinasAdminsByAgent.get(a.id)?.[0] || null;
    setEditingAgent(a);
    setAgentFormError('');
    setAgentForm({
      name: a.name || '',
      opd_name: a.opd_name || '',
      description: a.description || '',
      routing_keywords: a.routing_keywords || '',
      admin_id: primaryAdmin?.id || '',
      admin_name: primaryAdmin?.name || '',
      admin_email: primaryAdmin?.email || '',
      admin_password: '',
      admin_is_active: primaryAdmin?.is_active ?? true,
    });
  }

  async function handleSaveEditedAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAgent) return;
    setAgentFormError('');
    if (!agentForm.opd_name.trim() || !agentForm.name.trim()) {
      setAgentFormError('Nama instansi dan nama chatbot wajib diisi.');
      return;
    }

    const hasAdminToUpdate = Boolean(isSuperAdmin && agentForm.admin_id);
    let cleanAdminEmail = '';
    if (hasAdminToUpdate) {
      if (!agentForm.admin_name.trim()) {
        setAgentFormError('Nama pengelola tidak boleh kosong.');
        return;
      }
      const emailErr = validateAdminEmailClient(agentForm.admin_email);
      if (emailErr) {
        setAgentFormError(emailErr);
        return;
      }
      cleanAdminEmail = agentForm.admin_email.trim().toLowerCase();
      const dup = users.find(
        (u) => u.email.toLowerCase() === cleanAdminEmail && u.id !== agentForm.admin_id
      );
      if (dup) {
        setAgentFormError(
          `Email "${cleanAdminEmail}" sudah terdaftar pada akun "${dup.name}". Gunakan email lain.`
        );
        return;
      }
      if (agentForm.admin_password.length > 0) {
        const pwErr = validatePasswordClient(agentForm.admin_password, cleanAdminEmail);
        if (pwErr) {
          setAgentFormError(pwErr);
          return;
        }
      }
    }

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
          assigned_agent_id: editingAgent.id,
          is_active: agentForm.admin_is_active,
        };
        if (agentForm.admin_password.length > 0) {
          userPayload.password = agentForm.admin_password;
        }
        await apiRequest(`/api/users/${agentForm.admin_id}`, {
          method: 'PUT',
          body: JSON.stringify(userPayload),
        });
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
  const dinasAdminsByAgent = new Map<string, AdminUserRecord[]>();
  const orphanedAdmins: AdminUserRecord[] = [];
  const agentIdSet = new Set(agents.map((a) => a.id));

  for (const u of users) {
    if (u.role === 'super_admin') continue;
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
    const assignedAdmins = dinasAdminsByAgent.get(a.id) || [];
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
      {/* Page Banner — Single Primary CTA */}
      <PageBanner
        titlePrefix={isSuperAdmin ? 'Kelola' : 'Chatbot'}
        titleHighlight={isSuperAdmin ? 'Chatbot & Pengelola' : 'Instansi Saya'}
        subtitle={
          isSuperAdmin
            ? 'Atur asisten virtual, materi layanan, dan akun pengelola tiap instansi.'
            : 'Kelola profil, materi layanan, API live, dan kode embed untuk chatbot instansi Anda.'
        }
        actions={
          isSuperAdmin ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Layanan
            </button>
          ) : undefined
        }
      />

      {/* Clean Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-[0_2px_10px_rgba(10,60,117,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isSuperAdmin
                  ? 'Cari layanan atau pengelola...'
                  : 'Cari nama chatbot atau instansi...'
              }
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50/70 rounded-xl border border-slate-200 focus:bg-white focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>

          {isSuperAdmin && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="px-3.5 py-2 text-xs sm:text-sm bg-white rounded-xl border border-slate-200 text-slate-700 font-medium focus:border-[#0A3C75] outline-none"
            >
              <option value="all">Semua Layanan</option>
              <option value="super">Portal Utama</option>
              <option value="specialized">Khusus Instansi</option>
            </select>
          )}

          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('all');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border bg-[#EEF4FB] border-[#CBD8EA] text-[#0A3C75] hover:bg-[#E2ECF8] text-xs font-bold cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>

        <span className="text-xs font-semibold text-slate-500 px-1 shrink-0">
          {filtered.length} dari {agents.length} layanan
        </span>
      </div>

      {/* Unified Agent + Admin Table (5 clean, roomy columns) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Memuat data layanan...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Bot className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">
              {agents.length === 0
                ? 'Belum ada layanan chatbot terdaftar'
                : 'Tidak ada hasil yang cocok'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {agents.length === 0
                ? 'Klik "Tambah Layanan" untuk membuat akun pengelola dan chatbot pertamanya.'
                : 'Coba ubah kata kunci pencarian atau klik Reset.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/70">
                    <th className="py-3.5 pl-5 pr-3">Chatbot</th>
                    <th className="py-3.5 px-3">Basis Data</th>
                    {isSuperAdmin && <th className="py-3.5 px-3">Pengelola</th>}
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 pl-3 pr-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((agent) => {
                    const isCopied = copiedSlug === agent.slug;
                    const assignedAdmins = dinasAdminsByAgent.get(agent.id) || [];
                    return (
                      <tr
                        key={agent.id}
                        className="hover:bg-[#F6F9FC] transition-colors"
                      >
                        {/* Col 1: Chatbot Name & Instansi */}
                        <td className="py-3.5 pl-5 pr-3 min-w-[230px]">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-[#0A3C75] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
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
                                {agent.agent_role === 'super' && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                                    Portal Utama
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {agent.opd_name}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Col 2: Materi & AI */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="text-xs font-semibold text-slate-800">
                            {agent.source_count || 0} Materi · {agent.connector_count || 0} API
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {providerLabel(agent.llm_provider)}
                          </div>
                        </td>

                        {/* Col 3: Pengelola (plain, clean, no nested box or duplicate switch) */}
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
                                    <div className="text-[11px] text-slate-500">
                                      {u.email}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        )}

                        {/* Col 4: Single Chatbot Status Toggle */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={agent.status === 'active'}
                              disabled={!isSuperAdmin || togglingId === agent.id}
                              title={
                                isSuperAdmin
                                  ? 'Ubah status aktif/nonaktif chatbot'
                                  : 'Status aktif/nonaktif dikelola oleh Super Admin Diskominfo'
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

                        {/* Col 5: Copy Embed, Demo Portal, Atur */}
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyEmbed(agent.slug, agent.name)}
                              title={`Salin script embed (${agent.slug})`}
                              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-500 hover:text-[#0A3C75] transition-colors cursor-pointer"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-[#0A3C75]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={`${apiBase}/demo-portal/${agent.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Buka simulasi website dengan widget aktif"
                              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-500 hover:text-[#0A3C75] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => openEditAgentModal(agent)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            {isSuperAdmin && agent.agent_role !== 'super' && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(agent)}
                                title="Hapus chatbot dan akun pengelola"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-600 hover:border-red-600 text-red-700 hover:text-white text-xs font-bold transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Hapus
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
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">
                  Halaman <strong className="text-slate-800">{safePage}</strong> dari{' '}
                  <strong className="text-slate-800">{totalPages}</strong> ({filtered.length} chatbot)
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-[#EEF4FB] hover:text-[#0A3C75] disabled:opacity-45 cursor-pointer"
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
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {createError}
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
                    required
                    value={createForm.admin_name}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, admin_name: e.target.value })
                    }
                    placeholder="Admin Layanan Instansi"
                    className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Email Aktif *
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="off"
                      value={createForm.admin_email}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, admin_email: e.target.value })
                      }
                      placeholder="admin.dinas@gmail.com"
                      className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Kata Sandi *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={createForm.admin_password}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          admin_password: e.target.value,
                        })
                      }
                      placeholder="Min. 8 karakter + simbol"
                      className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* LANGKAH 2: CHATBOT INSTANSI */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="text-xs font-extrabold text-slate-900">
                    Chatbot Instansi
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Nama Instansi *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.opd_name}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, opd_name: e.target.value })
                      }
                      placeholder="DPMPTSP Kab. Sleman"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Nama Chatbot *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.name}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, name: e.target.value })
                      }
                      placeholder="SIDA Perizinan"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Deskripsi (Opsional)
                    </label>
                    <input
                      type="text"
                      value={createForm.description}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, description: e.target.value })
                      }
                      placeholder="Layanan izin & NIB"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                      Kata Kunci Topik (Opsional)
                    </label>
                    <input
                      type="text"
                      value={createForm.routing_keywords}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          routing_keywords: e.target.value,
                        })
                      }
                      placeholder="izin, nib, mpp"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  </div>
                </div>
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
                <h3 className="text-sm font-extrabold text-slate-900">Edit Akun Admin</h3>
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
              autoComplete="off"
              className="p-5 space-y-3.5"
            >
              {adminFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {adminFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={adminForm.name}
                    onChange={(e) =>
                      setAdminForm({ ...adminForm, name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Email Login *
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="off"
                    value={adminForm.email}
                    onChange={(e) =>
                      setAdminForm({ ...adminForm, email: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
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
                    Reset Kata Sandi (Opsional)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    value={adminForm.password}
                    onChange={(e) =>
                      setAdminForm({ ...adminForm, password: e.target.value })
                    }
                    placeholder="Kosongkan jika tidak diubah"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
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
        const agentAdmins = isSuperAdmin ? dinasAdminsByAgent.get(editingAgent.id) || [] : [];
        const editingOwnAccount = agentForm.admin_id === currentUser.id;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEditedAgent}
              autoComplete="off"
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="sleman-card-header px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Edit Layanan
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
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                    {agentFormError}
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
                        required
                        value={agentForm.opd_name}
                        onChange={(e) =>
                          setAgentForm({ ...agentForm, opd_name: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                        Nama Chatbot *
                      </label>
                      <input
                        type="text"
                        required
                        value={agentForm.name}
                        onChange={(e) =>
                          setAgentForm({ ...agentForm, name: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className={isSuperAdmin && editingAgent.agent_role !== 'super' ? '' : 'sm:col-span-2'}>
                      <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                        Deskripsi
                      </label>
                      <input
                        type="text"
                        value={agentForm.description}
                        onChange={(e) =>
                          setAgentForm({ ...agentForm, description: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                      />
                    </div>
                    {isSuperAdmin && editingAgent.agent_role !== 'super' && (
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Kata Kunci Topik
                        </label>
                        <input
                          type="text"
                          value={agentForm.routing_keywords}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              routing_keywords: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {agentAdmins.length > 0 && (
                  <div className="rounded-xl border border-[#CBD8EA] bg-[#F6F9FC] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-[#0A3C75]">
                        Akun Pengelola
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
                          required
                          value={agentForm.admin_name}
                          onChange={(e) =>
                            setAgentForm({ ...agentForm, admin_name: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Email Aktif *
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="off"
                          value={agentForm.admin_email}
                          onChange={(e) =>
                            setAgentForm({ ...agentForm, admin_email: e.target.value })
                          }
                          className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <div>
                        <label className="block text-[11.5px] font-bold text-slate-700 mb-1">
                          Reset Kata Sandi (Opsional)
                        </label>
                        <input
                          type="password"
                          minLength={8}
                          autoComplete="new-password"
                          value={agentForm.admin_password}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              admin_password: e.target.value,
                            })
                          }
                          placeholder="Kosongkan jika tetap"
                          className="w-full px-3 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                        />
                      </div>

                      <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-200 cursor-pointer">
                        <span className="text-xs font-bold text-slate-700">
                          Akun aktif
                        </span>
                        <input
                          type="checkbox"
                          disabled={editingOwnAccount}
                          checked={agentForm.admin_is_active}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              admin_is_active: e.target.checked,
                            })
                          }
                          className="w-4 h-4 accent-[#0A3C75] cursor-pointer disabled:opacity-50"
                        />
                      </label>
                    </div>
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
              <p className="text-xs text-slate-600 leading-relaxed">
                Hapus chatbot <strong>{deleteTarget.name}</strong> dan akun pengelolanya?
              </p>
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
