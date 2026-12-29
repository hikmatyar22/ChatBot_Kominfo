import React, { useEffect, useState } from 'react';
import {
  Save,
  Plus,
  X,
  Palette,
  Code2,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Shield,
  RotateCcw,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../../api';
import { WidgetPreview } from '../WidgetPreview';
import type { Agent, WidgetConfig } from '../../types';

interface WidgetEmbedTabProps {
  agent: Agent;
  onUpdated: (agent: Agent) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const COLOR_PRESETS = [
  { name: 'Biru Pemkab Sleman', hex: '#0A3C75' },
  { name: 'Biru Portal', hex: '#0D62BA' },
  { name: 'Hijau Sembada', hex: '#0F766E' },
  { name: 'Hijau Layanan', hex: '#059669' },
  { name: 'Emas Sleman', hex: '#B45309' },
];

export const WidgetEmbedTab: React.FC<WidgetEmbedTabProps> = ({
  agent,
  onUpdated,
  onNotify,
  onDirtyChange,
}) => {
  const getInitialWidget = (): WidgetConfig => ({
    primaryColor: agent.widget_config?.primaryColor || '#0A3C75',
    headerTitle: agent.widget_config?.headerTitle || agent.name,
    headerSubtitle: agent.widget_config?.headerSubtitle || agent.opd_name,
    avatarText: agent.widget_config?.avatarText || 'SD',
    position: agent.widget_config?.position || 'bottom-right',
    launcherLabel: agent.widget_config?.launcherLabel || 'Tanya SIDA',
    quickPrompts: agent.widget_config?.quickPrompts || [],
  });

  const [widget, setWidget] = useState<WidgetConfig>(getInitialWidget);
  const [allowedDomains, setAllowedDomains] = useState(agent.allowed_domains || '*');
  const [newPrompt, setNewPrompt] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [savingWhitelist, setSavingWhitelist] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showMoreEmbed, setShowMoreEmbed] = useState(false);

  useEffect(() => {
    setFormError('');
    setFieldErrors({});
    setWidget(getInitialWidget());
    setAllowedDomains(agent.allowed_domains || '*');
  }, [agent.id, agent.updated_at]);

  const origin = window.location.origin;
  const apiBase = origin.includes('5173') ? 'http://localhost:3001' : origin;

  const scriptSnippet = `<script src="${apiBase}/widget.js" data-agent="${agent.slug}"></script>`;
  const iframeSnippet = `<iframe
  src="${apiBase}/embed/${agent.slug}?lang=id"
  width="100%"
  height="560"
  style="border: 1px solid #E2E8F0; border-radius: 16px;"
  title="${agent.name}"
></iframe>`;
  const apiSnippet = `fetch("${apiBase}/api/public/agents/${agent.slug}/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    message: "Halo SIDA",
    sessionId: "warga-001"
  })
})
  .then(res => res.json())
  .then(data => console.log(data.answer));`;

  function copyCode(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify('Kode integrasi berhasil disalin ke clipboard!');
    setTimeout(() => setCopiedKey(null), 1800);
  }

  function addQuickPrompt() {
    const clean = newPrompt.trim();
    if (!clean) return;
    const current = widget.quickPrompts || [];
    if (current.length >= 6) {
      onNotify('Maksimal 6 pertanyaan cepat agar tampilan widget tetap rapi.', 'error');
      return;
    }
    if (current.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      onNotify('Pertanyaan cepat tersebut sudah ada dalam daftar.', 'error');
      return;
    }
    setWidget({
      ...widget,
      quickPrompts: [...current, clean],
    });
    setNewPrompt('');
  }

  function resetToSlemanDefault() {
    setFieldErrors({});
    setWidget({
      ...widget,
      primaryColor: '#0A3C75',
      headerTitle: agent.name,
      headerSubtitle: agent.opd_name,
      avatarText: 'SD',
      position: 'bottom-right',
      launcherLabel: 'Tanya SIDA',
    });
    onNotify('Tampilan dikembalikan ke standar Pemkab Sleman. Klik Simpan untuk menerapkan.');
  }

  function removeQuickPrompt(index: number) {
    setWidget({
      ...widget,
      quickPrompts: widget.quickPrompts.filter((_, i) => i !== index),
    });
  }

  async function handleSaveWhitelist() {
    setFormError('');
    if (!allowedDomains.trim()) {
      setFieldErrors((prev) => ({
        ...prev,
        allowedDomains:
          'Daftar domain wajib diisi. Gunakan "*" untuk semua website atau contoh: *.slemankab.go.id.',
      }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, allowedDomains: '' }));
    setSavingWhitelist(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify({ allowed_domains: allowedDomains.trim() }),
      });
      onUpdated(res.agent);
      onNotify('Daftar domain yang diizinkan berhasil disimpan!');
    } catch (err: any) {
      setFieldErrors((prev) => ({
        ...prev,
        allowedDomains: err.message || 'Gagal menyimpan daftar domain.',
      }));
      onNotify(err.message, 'error');
    } finally {
      setSavingWhitelist(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (!widget.headerTitle.trim()) {
      errs.headerTitle = 'Judul header widget wajib diisi.';
    }
    if (!widget.avatarText.trim() || widget.avatarText.trim().length > 3) {
      errs.avatarText = 'Inisial ikon wajib diisi (1 sampai 3 huruf/angka).';
    }
    if (!widget.launcherLabel.trim()) {
      errs.launcherLabel = 'Teks tombol percakapan wajib diisi.';
    }
    setFieldErrors((prev) => ({
      allowedDomains: prev.allowedDomains || '',
      ...errs,
    }));
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          widget_config: {
            ...widget,
            headerTitle: widget.headerTitle.trim(),
            headerSubtitle: widget.headerSubtitle.trim(),
            avatarText: widget.avatarText.trim().toUpperCase(),
            launcherLabel: widget.launcherLabel.trim(),
          },
          allowed_domains: allowedDomains.trim() || '*',
        }),
      });
      onUpdated(res.agent);
      onNotify('Tampilan widget berhasil disimpan!');
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan tampilan widget.');
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const isDirty =
    JSON.stringify(widget) !== JSON.stringify(getInitialWidget()) ||
    allowedDomains !== (agent.allowed_domains || '*');

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  return (
    <div className="space-y-4">
      {agent.status === 'inactive' && (
        <div className="px-4 py-3 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] flex items-center gap-2.5 text-xs text-[#0A3C75]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Status Tayang sedang Nonaktif:</strong> Widget disembunyikan sementara dari website OPD. Aktifkan kembali pada menu <strong>Chatbot &amp; Pengelola</strong> agar tampil ke warga.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column (7 cols): Embed Code + Widget Customization */}
        <div className="xl:col-span-7 space-y-5">
          {/* Card 1: Clean 1-Line Embed Card */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                  <Code2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Pasang di Website OPD (1 Baris Kode)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tempelkan tepat sebelum tag{' '}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200/90 text-[#0A3C75] font-semibold">
                      &lt;/body&gt;
                    </code>{' '}
                    pada halaman website OPD.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => copyCode('script', scriptSnippet)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg sleman-btn-primary text-xs font-bold shrink-0 cursor-pointer"
              >
                {copiedKey === 'script' ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Salin Kode
                  </>
                )}
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              {/* Crisp Code Container with Label Header */}
              <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                <div className="px-3.5 py-2 bg-slate-800/80 border-b border-slate-700/80 flex items-center justify-between text-[11px]">
                  <span className="font-mono font-semibold text-slate-300">
                    HTML • Widget Percakapan Melayang
                  </span>
                  <span className="text-slate-300 font-mono">
                    id: {agent.slug}
                  </span>
                </div>
                <pre className="p-3.5 text-slate-200 text-xs overflow-x-auto leading-relaxed">
                  <code>{scriptSnippet}</code>
                </pre>
              </div>

              {/* Collapsible Other Integration Methods */}
              <button
                type="button"
                onClick={() => setShowMoreEmbed(!showMoreEmbed)}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F6F9FC] hover:bg-[#EEF4FB] border border-slate-200/90 text-xs font-bold text-[#0A3C75] transition-colors cursor-pointer"
              >
                <span>Opsi Pemasangan Lain (Iframe, REST API &amp; Keamanan Domain)</span>
                {showMoreEmbed ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {showMoreEmbed && (
                <div className="space-y-3.5 pt-1">
                  <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        Kode Iframe (Halaman Penuh)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCode('iframe', iframeSnippet)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#CBD8EA] text-[11px] font-bold text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer"
                      >
                        {copiedKey === 'iframe' ? 'Tersalin ✓' : 'Salin Iframe'}
                      </button>
                    </div>
                    <pre className="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11.5px] overflow-x-auto leading-relaxed">
                      <code>{iframeSnippet}</code>
                    </pre>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        REST API Publik (Aplikasi Mobile / Portal Kustom)
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCode('api', apiSnippet)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#CBD8EA] text-[11px] font-bold text-[#0A3C75] hover:bg-[#EEF4FB] cursor-pointer"
                      >
                        {copiedKey === 'api' ? 'Tersalin ✓' : 'Salin API'}
                      </button>
                    </div>
                    <pre className="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11.5px] overflow-x-auto leading-relaxed">
                      <code>{apiSnippet}</code>
                    </pre>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Shield className="w-3.5 h-3.5 text-[#0A3C75]" />
                      Daftar Domain Website yang Diizinkan
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={allowedDomains}
                        onChange={(e) => {
                          setAllowedDomains(e.target.value);
                          if (fieldErrors.allowedDomains) {
                            setFieldErrors((prev) => ({ ...prev, allowedDomains: '' }));
                          }
                        }}
                        placeholder="*, *.slemankab.go.id"
                        className={`flex-1 px-3.5 py-2 text-xs bg-white rounded-xl border outline-none ${
                          fieldErrors.allowedDomains
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      <button
                        type="button"
                        disabled={savingWhitelist}
                        onClick={handleSaveWhitelist}
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-lg sleman-btn-primary text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingWhitelist ? 'Menyimpan...' : 'Simpan'}
                      </button>
                    </div>
                    {fieldErrors.allowedDomains ? (
                      <p className="text-[11px] font-medium text-red-600">
                        {fieldErrors.allowedDomains}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Gunakan <code>*</code> untuk semua website, atau isi{' '}
                        <code>*.slemankab.go.id</code> untuk membatasi hanya ke portal Pemkab Sleman.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Widget Appearance Form */}
          <form
            onSubmit={handleSave}
            noValidate
            className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden"
          >
            <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Penyesuaian Tampilan Widget
                  </h3>
                  <p className="text-xs text-slate-500">
                    Sesuaikan warna, judul, posisi, dan pertanyaan cepat agar selaras dengan website OPD.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetToSlemanDefault}
                title="Kembalikan warna dan posisi ke standar Pemkab Sleman"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-[11px] font-bold shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Standar Sleman
              </button>
            </div>

          <div className="p-5 space-y-5">
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Color Presets */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Warna Tema Utama
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setWidget({ ...widget, primaryColor: c.hex })}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      widget.primaryColor.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-[#0A3C75] bg-[#EEF4FB] text-[#0A3C75] ring-2 ring-[#0A3C75]/15'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full"
                      style={{ backgroundColor: c.hex }}
                    />
                    {c.name}
                  </button>
                ))}
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-600 bg-white cursor-pointer hover:border-slate-300">
                  <input
                    type="color"
                    value={widget.primaryColor}
                    onChange={(e) =>
                      setWidget({ ...widget, primaryColor: e.target.value })
                    }
                    className="w-4 h-4 border-0 bg-transparent cursor-pointer"
                  />
                  Kustom
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Judul Header Widget *
                </label>
                <input
                  type="text"
                  value={widget.headerTitle}
                  onChange={(e) => {
                    setWidget({ ...widget, headerTitle: e.target.value });
                    if (fieldErrors.headerTitle) {
                      setFieldErrors((prev) => ({ ...prev, headerTitle: '' }));
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                    fieldErrors.headerTitle
                      ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                      : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                  }`}
                />
                {fieldErrors.headerTitle && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.headerTitle}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Subjudul Header
                </label>
                <input
                  type="text"
                  value={widget.headerSubtitle}
                  onChange={(e) =>
                    setWidget({ ...widget, headerSubtitle: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Inisial Ikon *
                </label>
                <input
                  type="text"
                  maxLength={3}
                  value={widget.avatarText}
                  onChange={(e) => {
                    setWidget({ ...widget, avatarText: e.target.value.toUpperCase() });
                    if (fieldErrors.avatarText) {
                      setFieldErrors((prev) => ({ ...prev, avatarText: '' }));
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                    fieldErrors.avatarText
                      ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                      : 'border-slate-300 focus:border-[#0A3C75]'
                  }`}
                />
                {fieldErrors.avatarText && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.avatarText}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Teks Tombol Percakapan *
                </label>
                <input
                  type="text"
                  value={widget.launcherLabel}
                  onChange={(e) => {
                    setWidget({ ...widget, launcherLabel: e.target.value });
                    if (fieldErrors.launcherLabel) {
                      setFieldErrors((prev) => ({ ...prev, launcherLabel: '' }));
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-sm rounded-xl border outline-none ${
                    fieldErrors.launcherLabel
                      ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                      : 'border-slate-300 focus:border-[#0A3C75]'
                  }`}
                />
                {fieldErrors.launcherLabel && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.launcherLabel}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Posisi Widget
                </label>
                <select
                  value={widget.position}
                  onChange={(e) =>
                    setWidget({
                      ...widget,
                      position: e.target.value as 'bottom-right' | 'bottom-left',
                    })
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white outline-none"
                >
                  <option value="bottom-right">Kanan Bawah</option>
                  <option value="bottom-left">Kiri Bawah</option>
                </select>
              </div>
            </div>

            {/* Quick Prompts */}
            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Tombol Pertanyaan Cepat
              </label>
              <div className="space-y-2 mb-2.5">
                {widget.quickPrompts.map((p, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#F6F9FC] border border-slate-200/90 text-xs text-slate-700"
                  >
                    <span>{p}</span>
                    <button
                      type="button"
                      onClick={() => removeQuickPrompt(idx)}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addQuickPrompt();
                    }
                  }}
                  placeholder="Tambah contoh pertanyaan cepat..."
                  className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                />
                <button
                  type="button"
                  onClick={addQuickPrompt}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#EEF4FB] hover:bg-[#E2ECF8] text-[#0A3C75] border border-[#CBD8EA] text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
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
                <span>{saving ? 'Menyimpan...' : 'Simpan Tampilan Widget'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Right Column (5 cols): Sticky Live Widget Preview */}
      <div className="xl:col-span-5 xl:sticky xl:top-6">
        <WidgetPreview
          widget={widget}
          welcomeMessage={agent.welcome_message}
          opdName={agent.opd_name}
        />
      </div>
      </div>
    </div>
  );
};
