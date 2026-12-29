import React, { useEffect, useState } from 'react';
import { Save, Bot, Sparkles, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../api';
import type { Agent } from '../../types';

interface BasicTabProps {
  agent: Agent;
  onUpdated: (agent: Agent) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const PERSONA_TEMPLATES = [
  {
    label: 'Resmi Instansi',
    tone: 'resmi' as const,
    prompt:
      'Anda adalah asisten virtual resmi Pemerintah Kabupaten Sleman. Sampaikan informasi layanan publik secara formal, sopan, jelas, dan hanya berdasarkan dokumen resmi pada basis pengetahuan.',
  },
  {
    label: 'Ramah & Santai',
    tone: 'ramah' as const,
    prompt:
      'Anda adalah SIDA, asisten virtual ramah yang membantu warga Kabupaten Sleman dengan bahasa sehari-hari yang hangat, mudah dipahami, dan terstruktur tanpa mengarang fakta di luar dokumen.',
  },
  {
    label: 'Ringkas & Poin',
    tone: 'ringkas' as const,
    prompt:
      'Anda adalah asisten informasi cepat Diskominfo Sleman. Jawab pertanyaan warga secara singkat, langsung pada inti, dan gunakan poin-poin langkah jika menjelaskan prosedur.',
  },
];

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
    system_prompt: agent.system_prompt,
    tone: agent.tone,
    welcome_message: agent.welcome_message,
    fallback_message: agent.fallback_message,
    escalation_info: agent.escalation_info,
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setFormError('');
    setFieldErrors({});
    setForm({
      name: agent.name,
      opd_name: agent.opd_name,
      description: agent.description,
      system_prompt: agent.system_prompt,
      tone: agent.tone,
      welcome_message: agent.welcome_message,
      fallback_message: agent.fallback_message,
      escalation_info: agent.escalation_info,
    });
  }, [agent.id, agent.updated_at]);

  const isDirty =
    form.name !== agent.name ||
    form.opd_name !== agent.opd_name ||
    form.description !== agent.description ||
    form.system_prompt !== agent.system_prompt ||
    form.tone !== agent.tone ||
    form.welcome_message !== agent.welcome_message ||
    form.fallback_message !== agent.fallback_message ||
    form.escalation_info !== agent.escalation_info;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 3) {
      errs.name = 'Nama chatbot wajib diisi (minimal 3 karakter).';
    }
    if (form.opd_name.trim().length < 3) {
      errs.opd_name = 'Nama instansi / OPD wajib diisi (minimal 3 karakter).';
    }
    if (form.system_prompt.trim().length < 15) {
      errs.system_prompt = 'Instruksi peran AI wajib diisi (minimal 15 karakter).';
    }
    if (form.welcome_message.trim().length < 5) {
      errs.welcome_message = 'Pesan sambutan awal wajib diisi (minimal 5 karakter).';
    }
    if (form.fallback_message.trim().length < 5) {
      errs.fallback_message = 'Pesan jika jawaban belum tersedia wajib diisi (minimal 5 karakter).';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          opd_name: form.opd_name.trim(),
          description: form.description.trim(),
          system_prompt: form.system_prompt.trim(),
          welcome_message: form.welcome_message.trim(),
          fallback_message: form.fallback_message.trim(),
          escalation_info: form.escalation_info.trim(),
        }),
      });
      onUpdated(res.agent);
      onNotify('Profil dan sambutan chatbot berhasil disimpan.');
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan profil dan sambutan.');
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      noValidate
      className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden"
    >
      {/* Unified Card Header */}
      <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
          <Bot className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Profil &amp; Sambutan Chatbot
          </h3>
          <p className="text-xs text-slate-500">
            Atur identitas layanan, cara AI menjawab, serta pesan sambutan dan kontak resmi instansi dalam satu formulir.
          </p>
        </div>
      </div>

      {/* Unified Form Body */}
      <div className="p-5 sm:p-6 space-y-6">
        {formError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {/* Bagian 1: Identitas Layanan */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
              1
            </span>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A3C75]">
              Identitas Layanan
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Chatbot *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
                }}
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                  fieldErrors.name
                    ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                }`}
              />
              {fieldErrors.name && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.name}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Instansi / OPD *
              </label>
              <input
                type="text"
                required
                value={form.opd_name}
                onChange={(e) => {
                  setForm({ ...form, opd_name: e.target.value });
                  if (fieldErrors.opd_name) setFieldErrors((prev) => ({ ...prev, opd_name: '' }));
                }}
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                  fieldErrors.opd_name
                    ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                }`}
              />
              {fieldErrors.opd_name && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{fieldErrors.opd_name}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Deskripsi Singkat (Opsional)
            </label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Jelaskan singkat layanan apa yang dibantu oleh chatbot ini..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
            />
          </div>
        </section>

        {/* Bagian 2: Cara Chatbot Menjawab */}
        <section className="pt-5 border-t border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
                2
              </span>
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A3C75]">
                Cara Chatbot Menjawab
              </h4>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PERSONA_TEMPLATES.map((tpl) => {
                const active = form.tone === tpl.tone;
                return (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setForm({ ...form, tone: tpl.tone, system_prompt: tpl.prompt });
                      if (fieldErrors.system_prompt) {
                        setFieldErrors((prev) => ({ ...prev, system_prompt: '' }));
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0A3C75] text-white border-[#0A3C75]'
                        : 'bg-white border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Instruksi Peran AI *
            </label>
            <textarea
              rows={3}
              value={form.system_prompt}
              onChange={(e) => {
                setForm({ ...form, system_prompt: e.target.value });
                if (fieldErrors.system_prompt) {
                  setFieldErrors((prev) => ({ ...prev, system_prompt: '' }));
                }
              }}
              placeholder="Pilih template di kanan atas atau tulis arahan cara chatbot melayani pertanyaan warga..."
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                fieldErrors.system_prompt
                  ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                  : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
              }`}
            />
            {fieldErrors.system_prompt && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {fieldErrors.system_prompt}
              </p>
            )}
          </div>
        </section>

        {/* Bagian 3: Pesan & Kontak Resmi */}
        <section className="pt-5 border-t border-slate-100 space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-[#0A3C75] text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
              3
            </span>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A3C75]">
              Pesan &amp; Kontak Resmi
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Pesan Sambutan Awal *
              </label>
              <textarea
                rows={3}
                value={form.welcome_message}
                onChange={(e) => {
                  setForm({ ...form, welcome_message: e.target.value });
                  if (fieldErrors.welcome_message) {
                    setFieldErrors((prev) => ({ ...prev, welcome_message: '' }));
                  }
                }}
                placeholder="Halo! Ada yang bisa saya bantu terkait layanan instansi ini?"
                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                  fieldErrors.welcome_message
                    ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                    : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                }`}
              />
              {fieldErrors.welcome_message && (
                <p className="mt-1 text-[11px] font-medium text-red-600">
                  {fieldErrors.welcome_message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Kontak Resmi Petugas (Opsional)
              </label>
              <textarea
                rows={3}
                value={form.escalation_info}
                onChange={(e) =>
                  setForm({ ...form, escalation_info: e.target.value })
                }
                placeholder="Telepon, email resmi, alamat kantor, atau portal Lapor Sleman..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Pesan Jika Jawaban Belum Tersedia *
            </label>
            <input
              type="text"
              value={form.fallback_message}
              onChange={(e) => {
                setForm({ ...form, fallback_message: e.target.value });
                if (fieldErrors.fallback_message) {
                  setFieldErrors((prev) => ({ ...prev, fallback_message: '' }));
                }
              }}
              placeholder="Mohon maaf, informasi mengenai pertanyaan tersebut belum tersedia di basis pengetahuan saat ini."
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                fieldErrors.fallback_message
                  ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                  : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
              }`}
            />
            {fieldErrors.fallback_message && (
              <p className="mt-1 text-[11px] font-medium text-red-600">
                {fieldErrors.fallback_message}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Unified Card Footer */}
      <div className="px-5 sm:px-6 py-4 bg-[#F8FAFD] border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {isDirty ? (
            <span className="inline-flex text-xs font-semibold text-[#0A3C75] bg-white border border-[#CBD8EA] px-3 py-1.5 rounded-lg">
              Ada perubahan belum disimpan
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              Kolom bertanda <span className="font-bold text-slate-700">*</span> wajib diisi.
            </span>
          )}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg sleman-btn-primary text-sm font-bold disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Profil & Sambutan'}</span>
        </button>
      </div>
    </form>
  );
};
