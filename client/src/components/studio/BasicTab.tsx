import React, { useEffect, useState } from 'react';
import { Save, Bot, PhoneCall } from 'lucide-react';
import { apiRequest } from '../../api';
import type { Agent } from '../../types';

interface BasicTabProps {
  agent: Agent;
  onUpdated: (agent: Agent) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const BasicTab: React.FC<BasicTabProps> = ({
  agent,
  onUpdated,
  onNotify,
  onDirtyChange,
}) => {
  const [form, setForm] = useState({
    name: agent.name,
    opd_name: agent.opd_name,
    description: agent.description,
    welcome_message: agent.welcome_message,
    escalation_info: agent.escalation_info,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      name: agent.name,
      opd_name: agent.opd_name,
      description: agent.description,
      welcome_message: agent.welcome_message,
      escalation_info: agent.escalation_info,
    });
  }, [agent.id, agent.updated_at]);

  const isDirty =
    form.name !== agent.name ||
    form.opd_name !== agent.opd_name ||
    form.description !== agent.description ||
    form.welcome_message !== agent.welcome_message ||
    form.escalation_info !== agent.escalation_info;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.agent);
      onNotify('Pengaturan dasar chatbot berhasil disimpan.');
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Card 1: Identitas & Status */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Identitas Chatbot &amp; Unit OPD
            </h3>
            <p className="text-xs text-slate-500">
              Atur nama asisten virtual, instansi/OPD pengelola, dan deskripsi tugas chatbot.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Chatbot *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Instansi / OPD *
              </label>
              <input
                type="text"
                required
                value={form.opd_name}
                onChange={(e) => setForm({ ...form, opd_name: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Deskripsi Tugas Chatbot
            </label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Jelaskan singkat layanan apa yang dibantu oleh chatbot ini..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Card 2: Pesan Sambutan & Kontak Petugas */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
            <PhoneCall className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Pesan Sambutan &amp; Kontak Petugas Resmi
            </h3>
            <p className="text-xs text-slate-500">
              Sapaan pertama saat warga membuka chat serta kontak resmi OPD untuk bantuan lanjutan.
            </p>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Pesan Pembuka Widget
            </label>
            <textarea
              rows={3}
              value={form.welcome_message}
              onChange={(e) =>
                setForm({ ...form, welcome_message: e.target.value })
              }
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Kontak Resmi Petugas OPD (Eskalasi)
            </label>
            <textarea
              rows={3}
              value={form.escalation_info}
              onChange={(e) =>
                setForm({ ...form, escalation_info: e.target.value })
              }
              placeholder="Telp, Email, WhatsApp Center, atau portal Lapor Sleman..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {isDirty && (
          <span className="text-xs font-semibold text-[#0A3C75] bg-[#F6F9FC] border border-[#CBD8EA] px-3 py-1.5 rounded-xl">
            Ada perubahan belum disimpan
          </span>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl sleman-btn-primary text-sm font-bold disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Dasar'}</span>
        </button>
      </div>
    </form>
  );
};
