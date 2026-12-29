import React, { useEffect, useState } from 'react';
import {
  Save,
  Sparkles,
  Cpu,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  ArrowUpRight,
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

const LLM_OPTIONS = [
  {
    id: 'gemini' as const,
    title: 'Dokumen + Google Gemini',
    desc: 'Mengambil fakta dari Dokumen & URL kamu, lalu Gemini merangkai jawaban agar luwes & natural.',
    badge: 'Gratis • Kombinasi RAG',
  },
  {
    id: 'groq' as const,
    title: 'Dokumen + Groq AI',
    desc: 'Mengambil fakta dari Dokumen & URL kamu, lalu Groq menjawab super cepat (< 1 detik).',
    badge: 'Gratis • Super Cepat',
  },
  {
    id: 'ollama' as const,
    title: 'Dokumen + Ollama Lokal',
    desc: 'Mengambil fakta dari Dokumen & URL kamu, lalu model lokal di server menjawab secara offline.',
    badge: 'Gratis • Self-Hosted',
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
    routing_keywords: agent.routing_keywords || '',
    system_prompt: agent.system_prompt,
    tone: agent.tone,
    llm_provider: savedProvider,
    llm_model: agent.llm_model || '',
    llm_api_key: agent.llm_api_key || '',
    llm_base_url: agent.llm_base_url || '',
    allow_general_ai: Boolean(agent.allow_general_ai),
    temperature: agent.temperature,
    fallback_message: agent.fallback_message,
  });

  const [showAdvanced, setShowAdvanced] = useState(false);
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
    setForm({
      agent_role: agent.agent_role || 'specialized',
      enable_router: Boolean(agent.enable_router),
      routing_keywords: agent.routing_keywords || '',
      system_prompt: agent.system_prompt,
      tone: agent.tone,
      llm_provider: savedProvider,
      llm_model: agent.llm_model || '',
      llm_api_key: agent.llm_api_key || '',
      llm_base_url: agent.llm_base_url || '',
      allow_general_ai: Boolean(agent.allow_general_ai),
      temperature: agent.temperature,
      fallback_message: agent.fallback_message,
    });
  }, [agent.id, agent.updated_at]);

  // Auto-load real live models on mount if agent already has a saved Gemini/Groq key
  useEffect(() => {
    if ((savedProvider === 'gemini' || savedProvider === 'groq') && agent.llm_api_key_set) {
      loadLiveModels(savedProvider, agent.llm_api_key || '');
    }
  }, [agent.id]);

  function selectProvider(provider: 'ollama' | 'gemini' | 'groq') {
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
      const res = await apiRequest<any>('/api/settings/test-ollama', {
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
    if (
      (form.llm_provider === 'gemini' || form.llm_provider === 'groq') &&
      !form.llm_api_key.trim()
    ) {
      onNotify(
        `Silakan isi API Key ${
          form.llm_provider === 'gemini' ? 'Google Gemini' : 'Groq AI'
        } terlebih dahulu sebelum menyimpan.`,
        'error'
      );
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ agent: Agent }>(`/api/agents/${agent.id}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.agent);
      onNotify('Pengaturan AI & routing berhasil disimpan.');
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const isDirty =
    form.agent_role !== (agent.agent_role || 'specialized') ||
    form.enable_router !== Boolean(agent.enable_router) ||
    form.routing_keywords !== (agent.routing_keywords || '') ||
    form.llm_provider !== savedProvider ||
    form.llm_model !== (agent.llm_model || '') ||
    form.llm_api_key !== (agent.llm_api_key || '') ||
    form.allow_general_ai !== Boolean(agent.allow_general_ai) ||
    form.tone !== agent.tone ||
    form.temperature !== agent.temperature ||
    form.system_prompt !== agent.system_prompt ||
    form.fallback_message !== agent.fallback_message;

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
    <form onSubmit={handleSave} className="space-y-5">
      {/* Card 1: Cara Chatbot Menyusun Jawaban */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Cara Chatbot Menyusun Jawaban (Berbasis Dokumen &amp; URL Anda)
            </h3>
            <p className="text-xs text-slate-500">
              Semua pilihan selalu mencari informasi dari Dokumen, URL, &amp; FAQ yang Anda unggah. Pilih cara merangkai jawabannya:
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
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                      : 'border-slate-200 hover:border-[#CBD8EA] bg-white'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                  <span className="inline-block mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75]">
                    {opt.badge}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Cloud Provider Panel (Gemini / Groq) with Live Dynamic Model Dropdown */}
          {(form.llm_provider === 'gemini' || form.llm_provider === 'groq') && (
            <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      {form.llm_provider === 'gemini'
                        ? 'Google Gemini API Key (Gratis)'
                        : 'Groq API Key (Gratis)'}
                    </label>
                    {savedProvider === form.llm_provider && agent.llm_api_key_set && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                        ✓ Tersimpan
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={form.llm_api_key}
                    onChange={(e) => setForm({ ...form, llm_api_key: e.target.value })}
                    onBlur={() => {
                      if (form.llm_api_key.trim() && !form.llm_api_key.startsWith('••••')) {
                        loadLiveModels(form.llm_provider as 'gemini' | 'groq', form.llm_api_key);
                      }
                    }}
                    placeholder={
                      form.llm_provider === 'gemini'
                        ? 'Tempel API Key Gemini (AIza...)'
                        : 'Tempel API Key Groq (gsk_...)'
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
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

                <div className="sm:col-span-3">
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
                        <strong>{liveModels.length} model aktif</strong> untuk API Key kamu — pilih salah satu lalu klik <strong>Tes &amp; Muat Model</strong> lagi.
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
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    URL Server Ollama Lokal
                  </label>
                  <input
                    type="text"
                    value={form.llm_base_url || 'http://localhost:11434'}
                    onChange={(e) =>
                      setForm({ ...form, llm_base_url: e.target.value })
                    }
                    placeholder="http://localhost:11434"
                    className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Model Terpasang di Ollama
                  </label>
                  {dropdownModels.length > 0 ? (
                    <select
                      value={form.llm_model}
                      onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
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
                      onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                      placeholder="Klik Muat Model atau ketik nama"
                      className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                    />
                  )}
                </div>
                <div className="sm:col-span-3">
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

      {/* Card 2: Peran Chatbot & AI Router (Super Admin Diskominfo only; Admin Dinas gets read-only summary) */}
      {isSuperAdmin ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(10,60,117,0.04)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/90 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shadow-xs shrink-0">
            <GitBranch className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Peran Chatbot &amp; AI Router Lintas OPD
            </h3>
            <p className="text-xs text-slate-500">
              Atur apakah chatbot ini menjadi Super Agent (portal utama dengan AI Router) atau Specialized khusus 1 OPD.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Peran Chatbot
              </label>
              <select
                value={form.agent_role}
                onChange={(e) =>
                  setForm({
                    ...form,
                    agent_role: e.target.value as 'super' | 'specialized',
                    enable_router: e.target.value === 'super' ? form.enable_router : false,
                  })
                }
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white outline-none"
              >
                <option value="super">Super Agent (Portal Utama + AI Router)</option>
                <option value="specialized">Specialized Agent (Fokus 1 OPD Terisolasi)</option>
              </select>
            </div>

            {form.agent_role === 'super' ? (
              <label className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Aktifkan AI Router Otomatis
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Arahkan pertanyaan spesialis warga ke chatbot OPD terkait.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.enable_router}
                  onChange={(e) =>
                    setForm({ ...form, enable_router: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0A3C75] cursor-pointer ml-3 shrink-0"
                />
              </label>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kata Kunci Topik OPD (untuk AI Router)
                </label>
                <input
                  type="text"
                  value={form.routing_keywords}
                  onChange={(e) =>
                    setForm({ ...form, routing_keywords: e.target.value })
                  }
                  placeholder="Contoh: ppid, wifi padukuhan, informasi publik, spbe"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                />
              </div>
            )}
          </div>

          {form.agent_role === 'super' &&
            form.enable_router &&
            agent.connected_specialized_agents &&
            agent.connected_specialized_agents.length > 0 && (
              <div className="p-4 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-700">
                    OPD Terhubung Otomatis ke AI Router ({agent.connected_specialized_agents.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Klik OPD untuk membuka Studionya
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {agent.connected_specialized_agents.map((opd) => {
                    const keywords = (opd.routing_keywords || '')
                      .split(',')
                      .map((k) => k.trim())
                      .filter(Boolean);
                    return (
                      <button
                        key={opd.id}
                        type="button"
                        onClick={() => onOpenAgent?.(opd.id)}
                        className="p-3 rounded-xl bg-white border border-[#CBD8EA] hover:border-[#0A3C75] hover:shadow-2xs text-left transition-all cursor-pointer group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A3C75] truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75] shrink-0" />
                            <span className="truncate">{opd.name}</span>
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0A3C75] shrink-0" />
                        </div>
                        <div className="mt-1.5 text-[11px] text-slate-500 truncate">
                          {keywords.length > 0 ? (
                            <>
                              <span className="font-semibold text-slate-600">
                                Kata kunci:
                              </span>{' '}
                              {keywords.slice(0, 5).join(', ')}
                              {keywords.length > 5 ? ` +${keywords.length - 5}` : ''}
                            </>
                          ) : (
                            <span className="text-[#0A3C75] font-semibold">
                              Belum ada kata kunci topik — klik untuk mengatur
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      </div>
      ) : (
        <div className="rounded-2xl border border-[#CBD8EA] bg-[#F6F9FC] px-5 py-4 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#0A3C75] text-white flex items-center justify-center shrink-0 mt-0.5">
            <GitBranch className="w-4 h-4" />
          </div>
          <div className="text-xs text-slate-600 leading-relaxed">
            <div className="font-bold text-slate-900">
              Peran Chatbot:{' '}
              <span className="text-[#0A3C75]">
                {form.agent_role === 'super'
                  ? 'Super Agent (Portal Utama)'
                  : 'Specialized Agent (Khusus 1 OPD)'}
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Pengaturan peran AI Router lintas OPD dan kata kunci routing dikelola terpusat oleh Super Admin Diskominfo.
            </p>
          </div>
        </div>
      )}

      {/* Collapsible Advanced AI Settings */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.03)] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#F6F9FC] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-[#0A3C75]" />
            <div>
              <div className="text-xs font-bold text-slate-800">
                Pengaturan AI Lanjutan (Opsional)
              </div>
              <div className="text-[11px] text-slate-400">
                Gaya bahasa, instruksi System Prompt, variasi jawaban (Temperature), dan teks fallback
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0A3C75]">
            {showAdvanced ? (
              <>
                Sembunyikan <ChevronUp className="w-4 h-4" />
              </>
            ) : (
              <>
                Tampilkan <ChevronDown className="w-4 h-4" />
              </>
            )}
          </span>
        </button>

        {showAdvanced && (
          <div className="p-5 border-t border-slate-200/90 space-y-4 bg-[#F6F9FC]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                Instruksi Persona (System Prompt)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PERSONA_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      setForm({ ...form, tone: tpl.tone, system_prompt: tpl.prompt })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              value={form.system_prompt}
              onChange={(e) => setForm({ ...form, system_prompt: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Gaya Bahasa
                </label>
                <select
                  value={form.tone}
                  onChange={(e) => setForm({ ...form, tone: e.target.value as any })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white outline-none"
                >
                  <option value="ramah">Ramah &amp; Komunikatif</option>
                  <option value="resmi">Resmi Pemerintahan</option>
                  <option value="ringkas">Ringkas &amp; Poin Penting</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Variasi Jawaban (Temperature): {form.temperature}
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={form.temperature}
                  onChange={(e) =>
                    setForm({ ...form, temperature: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#0A3C75] mt-2"
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>0.0 (Faktual)</span>
                  <span>1.0 (Luwes)</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Pesan Jika Jawaban Belum Tersedia (Fallback Mode Ketat)
              </label>
              <input
                type="text"
                value={form.fallback_message}
                onChange={(e) =>
                  setForm({ ...form, fallback_message: e.target.value })
                }
                className="w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
              />
            </div>
          </div>
        )}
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
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan AI'}</span>
        </button>
      </div>
    </form>
  );
};
