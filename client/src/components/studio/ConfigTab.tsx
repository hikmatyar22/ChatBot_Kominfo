import React, { useEffect, useState } from 'react';
import {
  Save,
  Cpu,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  ArrowUpRight,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiRequest } from '../../api';
import type { Agent } from '../../types';

interface ConfigTabProps {
  agent: Agent;
  isSuperAdmin?: boolean;
  onUpdated: (agent: Agent) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onDirtyChange?: (dirty: boolean) => void;
  onOpenAgent?: (agentId: string) => void;
}

interface LiveModelOption {
  id: string;
  label: string;
}

const LLM_OPTIONS = [
  {
    id: 'gemini' as const,
    title: 'Google Gemini',
    desc: 'Jawaban luwes, akurat, dan optimal untuk bahasa Indonesia.',
  },
  {
    id: 'groq' as const,
    title: 'Groq AI',
    desc: 'Respon sangat cepat (< 1 detik) dengan kuota API gratis.',
  },
  {
    id: 'ollama' as const,
    title: 'Ollama Lokal',
    desc: 'Berjalan mandiri di server instansi tanpa bergantung cloud.',
  },
];

export const ConfigTab: React.FC<ConfigTabProps> = ({
  agent,
  isSuperAdmin = true,
  onUpdated,
  onNotify,
  onDirtyChange,
  onOpenAgent,
}) => {
  const savedProvider: 'ollama' | 'gemini' | 'groq' =
    agent.llm_provider === 'groq' || agent.llm_provider === 'ollama'
      ? agent.llm_provider
      : 'gemini';

  const [form, setForm] = useState({
    agent_role: agent.agent_role || 'specialized',
    enable_router: Boolean(agent.enable_router),
    llm_provider: savedProvider,
    llm_model: agent.llm_model || '',
    llm_api_key: agent.llm_api_key || '',
    llm_base_url: agent.llm_base_url || '',
    allow_general_ai: Boolean(agent.allow_general_ai),
  });

  const [showApiKey, setShowApiKey] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Dynamic live models per provider (fetched straight from Gemini / Groq / Ollama API)
  const [liveModels, setLiveModels] = useState<LiveModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [apiTestResult, setApiTestResult] = useState<{
    connected: boolean;
    message?: string;
    error?: string;
  } | null>(null);

  const [testingOllama, setTestingOllama] = useState(false);
  const [ollamaResult, setOllamaResult] = useState<{
    connected: boolean;
    models?: string[];
    message?: string;
    error?: string;
  } | null>(null);

  async function loadLiveModels(
    provider: 'gemini' | 'groq' | 'ollama',
    apiKeyOverride?: string,
    ollamaUrlOverride?: string
  ) {
    setLoadingModels(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        models: LiveModelOption[];
        error?: string;
      }>(`/api/agents/${agent.id}/fetch-models`, {
        method: 'POST',
        body: JSON.stringify({
          provider,
          apiKey: apiKeyOverride ?? form.llm_api_key,
          ollamaUrl: ollamaUrlOverride ?? (form.llm_base_url || 'http://localhost:11434'),
        }),
      });
      if (res.ok && res.models.length > 0) {
        setLiveModels(res.models);
        setForm((prev) => {
          const exists = res.models.some((m) => m.id === prev.llm_model);
          return exists ? prev : { ...prev, llm_model: res.models[0].id };
        });
      }
    } catch {
      // silent fallback
    } finally {
      setLoadingModels(false);
    }
  }

  // Re-sync form whenever agent changes or is saved (fixes stale isDirty after saving API key)
  useEffect(() => {
    setFormError('');
    setFieldErrors({});
    setForm({
      agent_role: agent.agent_role || 'specialized',
      enable_router: Boolean(agent.enable_router),
      llm_provider: savedProvider,
      llm_model: agent.llm_model || '',
      llm_api_key: agent.llm_api_key || '',
      llm_base_url: agent.llm_base_url || '',
      allow_general_ai: Boolean(agent.allow_general_ai),
    });
  }, [agent.id, agent.updated_at]);

  // Auto-load real live models on mount if agent already has a saved Gemini/Groq key
  useEffect(() => {
    if ((savedProvider === 'gemini' || savedProvider === 'groq') && agent.llm_api_key_set) {
      loadLiveModels(savedProvider, agent.llm_api_key || '');
    }
  }, [agent.id]);

  function selectProvider(provider: 'ollama' | 'gemini' | 'groq') {
    setFormError('');
    setFieldErrors({});
    setOllamaResult(null);
    setApiTestResult(null);
    setLiveModels([]);

    let nextApiKey = form.llm_api_key;
    if (provider !== savedProvider && nextApiKey.startsWith('••••')) {
      nextApiKey = '';
    } else if (provider === savedProvider && agent.llm_api_key) {
      nextApiKey = agent.llm_api_key;
    } else if (provider !== form.llm_provider && (provider === 'gemini' || provider === 'groq')) {
      nextApiKey = '';
    }

    let nextModel = provider === savedProvider ? agent.llm_model || '' : '';
    let nextBaseUrl = form.llm_base_url;

    if (provider === 'groq') {
      nextBaseUrl = 'https://api.groq.com/openai/v1';
    } else if (provider === 'ollama') {
      if (!nextBaseUrl || !nextBaseUrl.includes('11434')) {
        nextBaseUrl = 'http://localhost:11434';
      }
    }

    setForm({
      ...form,
      llm_provider: provider,
      llm_model: nextModel,
      llm_base_url: nextBaseUrl,
      llm_api_key: nextApiKey,
      allow_general_ai: form.allow_general_ai || true,
    });

    if ((provider === 'gemini' || provider === 'groq') && nextApiKey) {
      loadLiveModels(provider, nextApiKey);
    }
  }

  async function testAndLoadCloudApi(provider: 'gemini' | 'groq') {
    setTestingApi(true);
    setApiTestResult(null);
    try {
      const res = await apiRequest<{
        connected: boolean;
        message?: string;
        error?: string;
        availableModels?: LiveModelOption[];
        selectedModel?: string;
      }>(`/api/agents/${agent.id}/test-llm`, {
        method: 'POST',
        body: JSON.stringify({
          provider,
          model: form.llm_model,
          apiKey: form.llm_api_key,
        }),
      });

      if (res.availableModels && res.availableModels.length > 0) {
        setLiveModels(res.availableModels);
        // If current model failed or empty, auto-switch dropdown to first working live model
        if (!res.connected || !form.llm_model) {
          const validExists = res.availableModels.some((m) => m.id === form.llm_model);
          if (!validExists) {
            setForm((prev) => ({ ...prev, llm_model: res.availableModels![0].id }));
          }
        } else if (res.selectedModel) {
          setForm((prev) => ({ ...prev, llm_model: res.selectedModel! }));
        }
      }

      setApiTestResult({
        connected: res.connected,
        message: res.message,
        error: res.error,
      });
    } catch (err: any) {
      setApiTestResult({ connected: false, error: err.message });
    } finally {
      setTestingApi(false);
    }
  }

  async function testOllama() {
    setTestingOllama(true);
    setOllamaResult(null);
    try {
      const res = await apiRequest<any>(`/api/agents/${agent.id}/test-ollama`, {
        method: 'POST',
        body: JSON.stringify({
          ollama_url: form.llm_base_url || 'http://localhost:11434',
        }),
      });
      setOllamaResult(res);
      if (res.connected && Array.isArray(res.models) && res.models.length > 0) {
        setLiveModels(res.models.map((m: string) => ({ id: m, label: m })));
        if (!form.llm_model) {
          setForm((prev) => ({ ...prev, llm_model: res.models[0] }));
        }
      }
    } catch (err: any) {
      setOllamaResult({ connected: false, error: err.message });
    } finally {
      setTestingOllama(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (form.llm_provider === 'gemini' || form.llm_provider === 'groq') {
      const key = form.llm_api_key.trim();
      if (!key) {
        errs.llm_api_key = `Kunci API ${
          form.llm_provider === 'gemini' ? 'Google Gemini' : 'Groq AI'
        } wajib diisi sebelum menyimpan.`;
      } else if (!key.startsWith('••••')) {
        if (form.llm_provider === 'gemini' && !key.startsWith('AIza')) {
          errs.llm_api_key = 'Format Kunci API Gemini tidak sesuai (harus diawali "AIza...").';
        } else if (form.llm_provider === 'groq' && !key.startsWith('gsk_')) {
          errs.llm_api_key = 'Format Kunci API Groq tidak sesuai (harus diawali "gsk_...").';
        }
      }
    } else if (form.llm_provider === 'ollama') {
      const base = (form.llm_base_url || '').trim();
      if (!/^https?:\/\/.+/i.test(base)) {
        errs.llm_base_url = 'Alamat server Ollama wajib diawali http:// atau https:// (contoh: http://localhost:11434).';
      }
      if (!form.llm_model.trim()) {
        errs.llm_model = 'Nama model Ollama wajib diisi atau pilih setelah klik Tes & Muat Model.';
      }
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.agent);
      onNotify('Pengaturan AI berhasil disimpan.');
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan pengaturan AI.');
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const isDirty =
    form.enable_router !== Boolean(agent.enable_router) ||
    form.llm_provider !== savedProvider ||
    form.llm_model !== (agent.llm_model || '') ||
    form.llm_api_key !== (agent.llm_api_key || '') ||
    form.allow_general_ai !== Boolean(agent.allow_general_ai);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  // Ensure currently saved model is always selectable even before live list is fetched
  const dropdownModels: LiveModelOption[] = [...liveModels];
  if (form.llm_model && !dropdownModels.some((m) => m.id === form.llm_model)) {
    dropdownModels.unshift({ id: form.llm_model, label: form.llm_model });
  }

  return (
    <form onSubmit={handleSave} noValidate className="space-y-5">
      {formError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}
      {/* Card 1: Cara Chatbot Menyusun Jawaban */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Penyedia Layanan AI
            </h3>
            <p className="text-xs text-slate-500">
              Pilih mesin AI untuk merangkai jawaban dari basis pengetahuan resmi instansi Anda.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LLM_OPTIONS.map((opt) => {
              const active = form.llm_provider === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectProvider(opt.id)}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                    active
                      ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                      : 'border-slate-200 hover:border-[#CBD8EA] bg-white'
                  }`}
                >
                  <div className="text-[13px] font-extrabold text-slate-900">
                    {opt.title}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Cloud Provider Panel (Gemini / Groq) with Live Dynamic Model Dropdown */}
          {(form.llm_provider === 'gemini' || form.llm_provider === 'groq') && (
            <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-5">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      {form.llm_provider === 'gemini'
                        ? 'Kunci API Google Gemini (Gratis) *'
                        : 'Kunci API Groq (Gratis) *'}
                    </label>
                    {savedProvider === form.llm_provider && agent.llm_api_key_set && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                        ✓ Tersimpan
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={form.llm_api_key}
                      onChange={(e) => {
                        setForm({ ...form, llm_api_key: e.target.value });
                        if (fieldErrors.llm_api_key) {
                          setFieldErrors((prev) => ({ ...prev, llm_api_key: '' }));
                        }
                      }}
                      onBlur={() => {
                        if (form.llm_api_key.trim() && !form.llm_api_key.startsWith('••••')) {
                          loadLiveModels(form.llm_provider as 'gemini' | 'groq', form.llm_api_key);
                        }
                      }}
                      placeholder={
                        form.llm_provider === 'gemini'
                          ? 'Tempel Kunci API Gemini (AIza...)'
                          : 'Tempel Kunci API Groq (gsk_...)'
                      }
                      className={`w-full pl-3.5 pr-9 py-2 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.llm_api_key
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={showApiKey ? 'Sembunyikan kunci API' : 'Lihat kunci API'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                    >
                      {showApiKey ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.llm_api_key && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.llm_api_key}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Model Tersedia (Otomatis)
                    </label>
                    {liveModels.length > 0 && (
                      <span className="text-[10px] font-bold text-[#0A3C75]">
                        {liveModels.length} model aktif
                      </span>
                    )}
                  </div>
                  <select
                    value={form.llm_model}
                    disabled={loadingModels || dropdownModels.length === 0}
                    onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {loadingModels ? (
                      <option value="">Memuat daftar model aktif...</option>
                    ) : dropdownModels.length === 0 ? (
                      <option value="">
                        Tempel API Key lalu klik Tes &amp; Muat Model
                      </option>
                    ) : (
                      dropdownModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-3 sm:pt-[22px]">
                  <button
                    type="button"
                    onClick={() =>
                      testAndLoadCloudApi(form.llm_provider as 'gemini' | 'groq')
                    }
                    disabled={testingApi || loadingModels}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold cursor-pointer h-[38px] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        testingApi || loadingModels ? 'animate-spin' : ''
                      }`}
                    />
                    {testingApi ? 'Menguji...' : 'Tes & Muat Model'}
                  </button>
                </div>
              </div>

              {apiTestResult && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                    apiTestResult.connected
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {apiTestResult.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div>{apiTestResult.message || apiTestResult.error}</div>
                    {!apiTestResult.connected && liveModels.length > 0 && (
                      <div className="mt-1 text-[11px] font-semibold text-slate-700">
                        Dropdown model di atas sudah otomatis diisi dengan{' '}
                        <strong>{liveModels.length} model aktif</strong> untuk Kunci API Anda — pilih salah satu lalu klik <strong>Tes &amp; Muat Model</strong> lagi.
                      </div>
                    )}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                {form.llm_provider === 'gemini' ? (
                  <>
                    Belum punya API Key? Ambil gratis di{' '}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#0A3C75] font-bold hover:underline"
                    >
                      aistudio.google.com/apikey
                    </a>
                    . Daftar model menyesuaikan otomatis dengan yang aktif di akun Anda.
                  </>
                ) : (
                  <>
                    Belum punya API Key Groq? Buat gratis tanpa kartu kredit di{' '}
                    <a
                      href="https://console.groq.com/keys"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#0A3C75] font-bold hover:underline"
                    >
                      console.groq.com/keys
                    </a>
                    . Daftar model menyesuaikan otomatis dengan yang aktif di Groq.
                  </>
                )}
              </p>

              <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-[#CBD8EA] cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Mode Fleksibel: Boleh dibantu pengetahuan umum AI jika tidak ada di dokumen
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Dokumen &amp; URL OPD tetap diprioritaskan. Jika dimatikan (Mode Ketat), chatbot tidak akan menjawab di luar dokumen.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.allow_general_ai}
                  onChange={(e) =>
                    setForm({ ...form, allow_general_ai: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0A3C75] mt-0.5 shrink-0 cursor-pointer"
                />
              </label>
            </div>
          )}

          {/* Ollama Local Panel */}
          {form.llm_provider === 'ollama' && (
            <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    URL Server Ollama Lokal *
                  </label>
                  <input
                    type="text"
                    value={form.llm_base_url || 'http://localhost:11434'}
                    onChange={(e) => {
                      setForm({ ...form, llm_base_url: e.target.value });
                      if (fieldErrors.llm_base_url) {
                        setFieldErrors((prev) => ({ ...prev, llm_base_url: '' }));
                      }
                    }}
                    placeholder="http://localhost:11434"
                    className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                      fieldErrors.llm_base_url
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                        : 'border-slate-300 focus:border-[#0A3C75]'
                    }`}
                  />
                  {fieldErrors.llm_base_url && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.llm_base_url}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Model Terpasang di Ollama *
                  </label>
                  {dropdownModels.length > 0 ? (
                    <select
                      value={form.llm_model}
                      onChange={(e) => {
                        setForm({ ...form, llm_model: e.target.value });
                        if (fieldErrors.llm_model) {
                          setFieldErrors((prev) => ({ ...prev, llm_model: '' }));
                        }
                      }}
                      className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.llm_model
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    >
                      {dropdownModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={form.llm_model}
                      onChange={(e) => {
                        setForm({ ...form, llm_model: e.target.value });
                        if (fieldErrors.llm_model) {
                          setFieldErrors((prev) => ({ ...prev, llm_model: '' }));
                        }
                      }}
                      placeholder="Klik Muat Model atau ketik nama"
                      className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.llm_model
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#0A3C75]'
                      }`}
                    />
                  )}
                  {fieldErrors.llm_model && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.llm_model}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-3 sm:pt-[22px]">
                  <button
                    type="button"
                    onClick={testOllama}
                    disabled={testingOllama}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold cursor-pointer h-[38px]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingOllama ? 'animate-spin' : ''}`}
                    />
                    Tes &amp; Muat Model
                  </button>
                </div>
              </div>

              {ollamaResult && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                    ollamaResult.connected
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {ollamaResult.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>{ollamaResult.message || ollamaResult.error}</div>
                </div>
              )}

              <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-[#CBD8EA] cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Mode Fleksibel: Boleh dibantu pengetahuan umum Ollama jika tidak ada di dokumen
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Dokumen &amp; URL OPD tetap diprioritaskan. Jika dimatikan (Mode Ketat), chatbot hanya menjawab dari dokumen.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.allow_general_ai}
                  onChange={(e) =>
                    setForm({ ...form, allow_general_ai: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0A3C75] mt-0.5 shrink-0 cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Card 2: Cakupan Pengetahuan & Pengalihan Lintas OPD */}
      {form.agent_role === 'super' ? (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
          <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0">
                <GitBranch className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Cakupan Pengetahuan Lintas OPD (Portal Utama)
                </h3>
                <p className="text-xs text-slate-500">
                  Portal Utama secara otomatis dapat mengambil jawaban dari seluruh basis pengetahuan chatbot OPD aktif.
                </p>
              </div>
            </div>
            {isSuperAdmin && (
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#CBD8EA] text-xs font-bold text-[#0A3C75] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={form.enable_router}
                  onChange={(e) =>
                    setForm({ ...form, enable_router: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0A3C75] cursor-pointer"
                />
                <span>Lintas OPD Aktif</span>
              </label>
            )}
          </div>

          <div className="p-5">
            {form.enable_router &&
            agent.connected_specialized_agents &&
            agent.connected_specialized_agents.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-700">
                    Chatbot OPD Terhubung Otomatis ({agent.connected_specialized_agents.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Klik untuk membuka pengaturan OPD
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {agent.connected_specialized_agents.map((opd) => (
                    <button
                      key={opd.id}
                      type="button"
                      onClick={() => onOpenAgent?.(opd.id)}
                      className="p-3 rounded-xl bg-[#F8FAFD] border border-[#CBD8EA] hover:border-[#0A3C75] hover:bg-[#EEF4FB] text-left transition-all cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A3C75] truncate">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75] shrink-0" />
                          <span className="truncate">{opd.name}</span>
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0A3C75] shrink-0" />
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 truncate">
                        {opd.opd_name} • {opd.source_count || 0} materi resmi
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {form.enable_router
                  ? 'Belum ada chatbot Khusus OPD aktif yang terhubung. Setelah chatbot OPD ditambahkan, materinya akan otomatis tercakup di sini.'
                  : 'Pencarian lintas OPD sedang dinonaktifkan. Portal Utama hanya membaca dokumen miliknya sendiri.'}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#CBD8EA] bg-[#F6F9FC] px-5 py-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0A3C75] text-white flex items-center justify-center shrink-0 mt-0.5">
            <GitBranch className="w-4 h-4" />
          </div>
          <div className="text-xs text-slate-600 leading-relaxed">
            <div className="font-bold text-slate-900">
              Cakupan Layanan:{' '}
              <span className="text-[#0A3C75]">
                Chatbot Khusus OPD (Basis Pengetahuan Terisolasi)
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Chatbot ini hanya menjawab berdasarkan materi milik {agent.opd_name}. Seluruh materinya otomatis dapat dirujuk oleh Portal Utama Pemkab Sleman.
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        {isDirty && (
          <span className="text-xs font-semibold text-[#0A3C75] bg-[#F6F9FC] border border-[#CBD8EA] px-3 py-1.5 rounded-lg">
            Ada perubahan belum disimpan
          </span>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg sleman-btn-primary text-sm font-bold disabled:opacity-60 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan AI'}</span>
        </button>
      </div>
    </form>
  );
};
