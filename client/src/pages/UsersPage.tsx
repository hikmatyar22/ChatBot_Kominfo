import React, { useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Shield,
  Bot,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, validatePasswordClient } from '../api';
import type { AdminUserRecord, Agent, User } from '../types';
import { PageBanner } from '../components/PageBanner';

interface UsersPageProps {
  currentUser: User;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const JUNK_EMAIL_LOCALS = new Set([
  'test',
  'testing',
  'dummy',
  'asdf',
  'asdfgh',
  'qwerty',
  'abcdef',
  'contoh',
  'coba',
  'cobacoba',
  'asal',
  'asalasalan',
  'admin123',
  'user123',
]);

const BLOCKED_EMAIL_DOMAINS = new Set([
  'sleman.go.id',
  'gmal.com',
  'gamil.com',
  'gmial.com',
  'gnail.com',
  'gmail.co',
  'yahooo.com',
  'yaho.com',
  'outlok.com',
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'example.com',
  'example.org',
  'test.com',
  'localhost',
]);

function validateAdminEmailClient(rawEmail: string): string | null {
  const email = rawEmail.trim().toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return 'Format email admin tidak valid.';
  }
  const [local, domain] = parts;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || domain.includes('..') || domain.startsWith('-')) {
    return `Format domain email "@${domain}" tidak valid.`;
  }
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return `Domain "@${domain}" tidak valid atau tidak diizinkan (gunakan penyedia email aktif seperti @gmail.com).`;
  }
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (local.length < 6 || local.length > 30) {
      return 'Username @gmail.com harus 6 sampai 30 karakter.';
    }
    if (!/^[a-z0-9.]+$/.test(local)) {
      return 'Username @gmail.com hanya boleh huruf kecil, angka, dan titik (.).';
    }
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return 'Username @gmail.com tidak boleh diawali/diakhiri titik atau memiliki titik ganda.';
    }
    const norm = local.replace(/\./g, '');
    if (!/[a-z]/.test(norm) || /^([a-z0-9])\1+$/.test(norm) || JUNK_EMAIL_LOCALS.has(norm)) {
      return 'Gunakan alamat Gmail yang asli dan valid, bukan email asal-asalan.';
    }
  } else {
    if (local.length < 3 || local.length > 64) {
      return 'Username email minimal 3 karakter sebelum tanda @.';
    }
    if (!/^[a-z0-9._-]+$/.test(local) || /^[._-]|[._-]$/.test(local) || /[._-]{2,}/.test(local)) {
      return 'Format username email tidak valid.';
    }
    const norm = local.replace(/[._-]/g, '');
    if (!/[a-z]/.test(norm) || /^([a-z0-9])\1+$/.test(norm) || JUNK_EMAIL_LOCALS.has(norm)) {
      return 'Gunakan alamat email yang valid dan asli, bukan email dummy/asal-asalan.';
    }
  }
  return null;
}

export const UsersPage: React.FC<UsersPageProps> = ({ currentUser, onNotify }) => {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'super_admin' | 'dinas_admin'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'dinas_admin' as 'super_admin' | 'dinas_admin',
    assigned_agent_id: '',
    unit: '',
    is_active: true,
  });

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [uRes, aRes] = await Promise.all([
        apiRequest<{ users: AdminUserRecord[] }>('/api/users'),
        apiRequest<{ agents: Agent[] }>('/api/agents'),
      ]);
      setUsers(uRes.users);
      setAgents(aRes.agents);
    } catch (err: any) {
      onNotify(err.message || 'Gagal memuat daftar admin.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function openCreateModal() {
    const defaultAgent = agents.find((a) => a.agent_role === 'specialized') || agents[0];
    setEditingUser(null);
    setFormError('');
    setForm({
      name: '',
      email: '',
      password: '',
      role: 'dinas_admin',
      assigned_agent_id: defaultAgent?.id || '',
      unit: defaultAgent?.opd_name || '',
      is_active: true,
    });
    setModalOpen(true);
  }

  function openEditModal(u: AdminUserRecord) {
    setEditingUser(u);
    setFormError('');
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role === 'super_admin' ? 'super_admin' : 'dinas_admin',
      assigned_agent_id: u.assigned_agent_id || agents[0]?.id || '',
      unit: u.unit || '',
      is_active: u.is_active,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const emailValidationError = validateAdminEmailClient(form.email);
    if (emailValidationError) {
      setFormError(emailValidationError);
      return;
    }
    const cleanEmail = form.email.trim().toLowerCase();
    const duplicateUser = users.find(
      (u) => u.email.toLowerCase() === cleanEmail && u.id !== editingUser?.id
    );
    if (duplicateUser) {
      setFormError(
        `Email "${cleanEmail}" sudah terdaftar pada akun "${duplicateUser.name}". Gunakan email lain atau edit akun tersebut.`
      );
      return;
    }
    if (!editingUser || form.password.length > 0) {
      const pwErr = validatePasswordClient(form.password, cleanEmail);
      if (pwErr) {
        setFormError(pwErr);
        return;
      }
    }
    setSaving(true);
    try {
      const effectiveRole = editingUser ? form.role : 'dinas_admin';
      const payload: Record<string, any> = {
        name: form.name.trim(),
        email: cleanEmail,
        unit: form.unit.trim(),
        assigned_agent_id: effectiveRole === 'dinas_admin' ? form.assigned_agent_id : null,
        is_active: form.is_active,
      };
      if (form.password.length > 0) {
        payload.password = form.password;
      }

      if (editingUser) {
        await apiRequest(`/api/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify(`Akun admin "${payload.name}" berhasil diperbarui.`);
      } else {
        payload.password = form.password;
        await apiRequest('/api/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify(`Akun admin "${payload.name}" berhasil dibuat.`);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan akun admin.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(u: AdminUserRecord) {
    if (u.id === currentUser.id) return;
    setTogglingId(u.id);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, is_active: !u.is_active } : item))
      );
      onNotify(
        !u.is_active
          ? `Akun ${u.name} diaktifkan kembali.`
          : `Akun ${u.name} dinonaktifkan.`
      );
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify(`Akun admin "${deleteTarget.name}" telah dihapus.`);
      setDeleteTarget(null);
      await loadAll();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  }

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.unit || '').toLowerCase().includes(q) ||
      (u.assigned_agent_name || '').toLowerCase().includes(q);
    const matchRole = roleFilter === 'all' || u.role === roleFilter;
    return matchText && matchRole;
  });

  const isEditingSelf = editingUser?.id === currentUser.id;

  return (
    <div className="space-y-5">
      <PageBanner
        titlePrefix="Kelola"
        titleHighlight="Admin Dinas"
        subtitle="Atur akun Super Admin Diskominfo dan Admin khusus masing-masing dinas/OPD beserta penugasan chatbot yang dikelola."
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Tambah Admin Dinas
          </button>
        }
      />

      {/* Search & Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-[0_2px_10px_rgba(10,60,117,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, email, dinas/OPD, atau chatbot..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50/70 rounded-xl border border-slate-200 focus:bg-white focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as any)}
            className="px-3.5 py-2 text-xs sm:text-sm bg-white rounded-xl border border-slate-200 text-slate-700 font-medium focus:border-[#0A3C75] outline-none"
          >
            <option value="all">Semua Peran ({users.length})</option>
            <option value="super_admin">Super Admin Diskominfo</option>
            <option value="dinas_admin">Admin Dinas / OPD</option>
          </select>
        </div>
        <div className="text-xs text-slate-500">
          Menampilkan <strong className="text-slate-800">{filtered.length}</strong> akun
        </div>
      </div>

      {/* Accounts Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Memuat daftar akun admin...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">Tidak ada akun ditemukan</div>
            <p className="text-xs text-slate-500">
              Ubah kata kunci pencarian atau tambahkan akun Admin Dinas baru.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[740px]">
              <thead>
                <tr className="border-b border-slate-200/80 text-[11px] font-bold text-slate-500 bg-[#F6F9FC]">
                  <th className="py-3 pl-5 pr-3">Nama &amp; Email</th>
                  <th className="py-3 px-3">Peran</th>
                  <th className="py-3 px-3">Hak Akses Chatbot / Instansi</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const isSuper = u.role === 'super_admin';
                  const initials = u.name
                    .split(' ')
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase();

                  return (
                    <tr key={u.id} className="hover:bg-[#F6F9FC]/80 transition-colors">
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75] font-extrabold text-xs flex items-center justify-center shrink-0">
                            {initials || 'AD'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 truncate">
                                {u.name}
                              </span>
                              {isSelf && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75]">
                                  Anda
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 truncate">{u.email}</div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {isSuper ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#0A3C75] text-white">
                            <Shield className="w-3 h-3" />
                            Super Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75]">
                            <Bot className="w-3 h-3" />
                            Admin Dinas
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3">
                        {isSuper ? (
                          <div>
                            <div className="text-xs font-bold text-slate-800">
                              Seluruh Chatbot OPD &amp; AI Router
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {u.unit}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-xs font-bold text-[#0A3C75] truncate max-w-[260px]">
                              {u.assigned_agent_name || 'Chatbot tidak ditemukan'}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {u.unit || u.assigned_agent_opd || '-'}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={u.is_active}
                            disabled={isSelf || togglingId === u.id}
                            onClick={() => handleToggleActive(u)}
                            className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors ${
                              isSelf ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                            } ${u.is_active ? 'bg-[#0A3C75]' : 'bg-slate-300'}`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                                u.is_active ? 'translate-x-5' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                          <span
                            className={`text-xs font-bold ${
                              u.is_active ? 'text-[#0A3C75]' : 'text-slate-400'
                            }`}
                          >
                            {u.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Edit akun & penugasan OPD"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-slate-700 hover:text-[#0A3C75] text-xs font-bold cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              title="Hapus akun admin"
                              className="p-1.5 rounded-xl bg-white border border-slate-200 hover:border-red-300 hover:bg-red-50 text-slate-500 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {editingUser ? 'Edit Akun Admin' : 'Tambah Akun Admin Dinas Baru'}
                </h3>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  {editingUser
                    ? 'Perbarui data akun dan penugasan Chatbot OPD.'
                    : 'Akun baru otomatis berstatus Admin Dinas (bawahan) dan terisolasi ke 1 Chatbot OPD.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} autoComplete="off" className="p-5 space-y-3.5">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {formError}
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
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Contoh: Admin Layanan Diskominfo"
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
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="nama.admin@gmail.com"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                  <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">
                    Gunakan email aktif (mis. @gmail.com min. 6 karakter atau penyedia email ber-MX aktif; email palsu/dummy ditolak).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Peran (Role)
                  </label>
                  <div className="px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-semibold">
                    {form.role === 'super_admin' && editingUser
                      ? 'Super Admin Diskominfo'
                      : 'Admin Dinas / OPD (Bawahan)'}
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-1">
                    Super Admin hanya dapat menambahkan akun Admin Dinas (bawahan).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {editingUser ? 'Reset Kata Sandi (Opsional)' : 'Kata Sandi Awal *'}
                  </label>
                  <input
                    type="password"
                    required={!editingUser}
                    minLength={8}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={
                      editingUser ? 'Kosongkan jika tidak diubah' : 'Mis. Kominfo@2026'
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                  <p className="text-[10.5px] text-slate-500 mt-1 leading-snug">
                    Min. 8 karakter tanpa spasi; wajib huruf besar, huruf kecil, angka, &amp; simbol.
                  </p>
                </div>
              </div>

              {form.role === 'dinas_admin' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Chatbot OPD yang Dikelola *
                  </label>
                  <select
                    required
                    value={form.assigned_agent_id}
                    onChange={(e) => {
                      const chosen = agents.find((a) => a.id === e.target.value);
                      setForm({
                        ...form,
                        assigned_agent_id: e.target.value,
                        unit: chosen?.opd_name || form.unit,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:border-[#0A3C75] outline-none"
                  >
                    <option value="" disabled>
                      -- Pilih Chatbot OPD --
                    </option>
                    {agents.map((a) => (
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
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="Contoh: Layanan Informasi Publik Diskominfo Sleman"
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
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="w-4 h-4 accent-[#0A3C75] cursor-pointer disabled:opacity-50"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : editingUser ? 'Simpan Perubahan' : 'Buat Akun Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">Hapus Akun Admin</h3>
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
                Apakah Anda yakin ingin menghapus akun <strong>{deleteTarget.name}</strong> ({deleteTarget.email})? Chatbot OPD miliknya tetap aman dan tidak ikut terhapus.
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
                  disabled={deleting}
                  onClick={handleDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {deleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
