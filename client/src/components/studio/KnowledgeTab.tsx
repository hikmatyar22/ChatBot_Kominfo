import React, { useEffect, useState } from 'react';
import {
  Globe,
  FileUp,
  HelpCircle,
  FileText,
  Plug,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Plus,
  Play,
  Power,
  Terminal,
  X,
  Pencil,
  Search,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiRequest } from '../../api';
import type {
  Agent,
  KnowledgeSource,
  ApiConnector,
  ToolExecutionInfo,
} from '../../types';

interface KnowledgeTabProps {
  agent: Agent;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onChanged: () => void;
}

type SourceMode = 'url' | 'file' | 'faq' | 'text' | 'api';
type FilterMode = 'all' | SourceMode;

const SOURCE_MODES: Array<{
  id: SourceMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'url',
    label: 'Link Website',
    hint: 'Baca isi halaman web',
    icon: <Globe className="w-4 h-4" />,
  },
  {
    id: 'file',
    label: 'Dokumen',
    hint: 'PDF, DOCX, TXT, CSV',
    icon: <FileUp className="w-4 h-4" />,
  },
  {
    id: 'faq',
    label: 'Tanya Jawab',
    hint: 'Pasangan tanya-jawab',
    icon: <HelpCircle className="w-4 h-4" />,
  },
  {
    id: 'text',
    label: 'Catatan & Panduan',
    hint: 'Ketik informasi manual',
    icon: <FileText className="w-4 h-4" />,
  },
  {
    id: 'api',
    label: 'Integrasi API',
    hint: 'Data langsung layanan',
    icon: <Plug className="w-4 h-4" />,
  },
];

export const KnowledgeTab: React.FC<KnowledgeTabProps> = ({
  agent,
  onNotify,
  onChanged,
}) => {
  const [sources, setSources] = useState<KnowledgeSource[]>([]);
  const [connectors, setConnectors] = useState<ApiConnector[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<SourceMode>('url');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [resyncingAllUrls, setResyncingAllUrls] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'source' | 'api';
    id: string;
    title: string;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  // Source UI states
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [resyncingId, setResyncingId] = useState<string | null>(null);

  // Inline edit state for knowledge sources (FAQ / Text / etc.)
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editSourceForm, setEditSourceForm] = useState({
    title: '',
    content: '',
    question: '',
    answer: '',
    sourceUrl: '',
  });

  // Inline edit state for API Connectors
  const [editingApiId, setEditingApiId] = useState<string | null>(null);
  const [editApiForm, setEditApiForm] = useState({
    name: '',
    method: 'GET' as 'GET' | 'POST',
    url: '',
    trigger_keywords: '',
    param_name: '',
    auth_type: 'none' as 'none' | 'bearer' | 'api_key',
    auth_value: '',
    response_template: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Document/URL/FAQ/Text forms
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState('');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [textTitle, setTextTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [textSourceUrl, setTextSourceUrl] = useState('');

  // API Connector form & test states
  const [showCurlImport, setShowCurlImport] = useState(false);
  const [showApiToken, setShowApiToken] = useState(false);
  const [curlInput, setCurlInput] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testParamMap, setTestParamMap] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, ToolExecutionInfo>>({});
  const [apiForm, setApiForm] = useState({
    name: '',
    description: '',
    method: 'GET' as 'GET' | 'POST',
    url: '',
    auth_type: 'none' as 'none' | 'bearer' | 'api_key',
    auth_value: '',
    trigger_keywords: '',
    param_name: '',
    response_template: '',
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [srcRes, connRes] = await Promise.all([
        apiRequest<{ sources: KnowledgeSource[] }>(`/api/agents/${agent.id}/knowledge`),
        apiRequest<{ connectors: ApiConnector[] }>(`/api/agents/${agent.id}/connectors`),
      ]);
      setSources(srcRes.sources);
      setConnectors(connRes.connectors);
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [agent.id]);

  useEffect(() => {
    setPage(1);
  }, [filter, searchQuery, agent.id]);

  function ensureNewlyAddedVisible(addedType: SourceMode) {
    if (filter !== 'all' && filter !== addedType) {
      setFilter('all');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
    setPage(1);
  }

  function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function isLikelyValidUrl(raw: string, requireProtocol = false): boolean {
    const trimmed = raw.trim();
    if (!trimmed || /\s/.test(trimmed)) return false;
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : requireProtocol
      ? ''
      : `https://${trimmed}`;
    if (!candidate) return false;
    try {
      const u = new URL(candidate);
      return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
    } catch {
      return false;
    }
  }

  // --- Handlers for static knowledge sources ---
  async function handleAddUrl(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (!urlInput.trim()) {
      errs.urlInput = 'Alamat URL website layanan wajib diisi.';
    } else if (!isLikelyValidUrl(urlInput)) {
      errs.urlInput = 'Format alamat URL tidak valid (contoh: https://slemankab.go.id atau kominfo.slemankab.go.id).';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        crawledCount?: number;
        crawledDocsCount?: number;
        discoveredLinksCount?: number;
      }>(`/api/agents/${agent.id}/knowledge/url`, {
        method: 'POST',
        body: JSON.stringify({
          url: urlInput.trim(),
          title: urlTitle.trim(),
          crawlSubpages: true,
          maxPages: 25,
          includeDocs: true,
        }),
      });
      setUrlInput('');
      setUrlTitle('');
      ensureNewlyAddedVisible('url');
      const parts: string[] = [];
      if ((res.crawledCount || 0) > 0) {
        parts.push(`${res.crawledCount} halaman web`);
      }
      if ((res.crawledDocsCount || 0) > 0) {
        parts.push(`${res.crawledDocsCount} dokumen PDF/DOCX tertaut`);
      }
      const summary = parts.length > 0 ? parts.join(' + ') : 'Konten URL';
      const linksMsg =
        (res.discoveredLinksCount || 0) > 0
          ? ` (${res.discoveredLinksCount} tautan terdeteksi)`
          : '';
      onNotify(`Berhasil membaca & menyimpan ${summary}!${linksMsg}`);
      await loadAll();
      onChanged();
    } catch (err: any) {
      setFormError(err.message || 'Gagal membaca alamat website.');
      onNotify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadFile(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!selectedFile) {
      setFieldErrors({
        selectedFile: 'Silakan pilih atau tarik file dokumen (PDF, DOCX, TXT, MD, atau CSV) terlebih dahulu.',
      });
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (fileTitle.trim()) formData.append('title', fileTitle.trim());
      await apiRequest(`/api/agents/${agent.id}/knowledge/upload`, {
        method: 'POST',
        body: formData,
      });
      setSelectedFile(null);
      setFileTitle('');
      ensureNewlyAddedVisible('file');
      onNotify('Dokumen berhasil dibaca dan disimpan!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      setFormError(err.message || 'Gagal mengunggah dokumen.');
      onNotify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddFaq(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (faqQuestion.trim().length < 5) {
      errs.faqQuestion = 'Pertanyaan wajib diisi (minimal 5 karakter).';
    }
    if (faqAnswer.trim().length < 10) {
      errs.faqAnswer = 'Jawaban resmi wajib diisi (minimal 10 karakter).';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest(`/api/agents/${agent.id}/knowledge/faq`, {
        method: 'POST',
        body: JSON.stringify({
          question: faqQuestion.trim(),
          answer: faqAnswer.trim(),
        }),
      });
      setFaqQuestion('');
      setFaqAnswer('');
      ensureNewlyAddedVisible('faq');
      onNotify('Tanya jawab resmi berhasil ditambahkan!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan tanya jawab.');
      onNotify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const ALLOWED_EXTS = ['.pdf', '.docx', '.txt', '.md', '.csv', '.html', '.htm'];
  const MAX_FILE_BYTES = 15 * 1024 * 1024;

  function handleSelectFile(file: File | null) {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    const okExt = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
    if (!okExt) {
      setFieldErrors((prev) => ({
        ...prev,
        selectedFile: 'Format file tidak didukung. Gunakan PDF, DOCX, TXT, MD, atau CSV.',
      }));
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        selectedFile: 'Ukuran file melebihi batas maksimal 15 MB.',
      }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, selectedFile: '' }));
    setSelectedFile(file);
  }

  function startEditSource(src: KnowledgeSource) {
    setExpandedId(null);
    setEditingSourceId(src.id);
    if (src.type === 'faq') {
      const qMatch = src.raw_content.match(/Pertanyaan\s*:\s*([^\n]+)/i);
      const aMatch = src.raw_content.match(/Jawaban\s*:\s*([\s\S]+)/i);
      setEditSourceForm({
        title: src.title,
        content: src.raw_content,
        question: qMatch ? qMatch[1].trim() : src.title.replace(/^FAQ:\s*/i, ''),
        answer: aMatch ? aMatch[1].trim() : src.raw_content,
        sourceUrl: src.source_url || '',
      });
    } else {
      setEditSourceForm({
        title: src.title,
        content: src.raw_content,
        question: '',
        answer: '',
        sourceUrl: src.source_url || '',
      });
    }
  }

  async function handleSaveEditSource(src: KnowledgeSource) {
    setSavingEdit(true);
    try {
      const payload =
        src.type === 'faq'
          ? {
              title: editSourceForm.title.trim() || `FAQ: ${editSourceForm.question.trim().slice(0, 90)}`,
              question: editSourceForm.question.trim(),
              answer: editSourceForm.answer.trim(),
            }
          : {
              title: editSourceForm.title.trim(),
              content: editSourceForm.content.trim(),
              sourceUrl: editSourceForm.sourceUrl.trim(),
            };

      await apiRequest(`/api/agents/${agent.id}/knowledge/${src.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setEditingSourceId(null);
      onNotify('Perubahan sumber pengetahuan berhasil disimpan & diindeks ulang!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  function startEditApi(conn: ApiConnector) {
    setEditingApiId(conn.id);
    setEditApiForm({
      name: conn.name,
      method: conn.method === 'POST' ? 'POST' : 'GET',
      url: conn.url,
      trigger_keywords: conn.trigger_keywords || '',
      param_name: conn.param_name || '',
      auth_type: conn.auth_type || 'none',
      auth_value: conn.auth_value || '',
      response_template: conn.response_template || '',
    });
  }

  async function handleSaveEditApi(connId: string) {
    setSavingEdit(true);
    try {
      await apiRequest(`/api/agents/${agent.id}/connectors/${connId}`, {
        method: 'PUT',
        body: JSON.stringify(editApiForm),
      });
      setEditingApiId(null);
      onNotify('Perubahan koneksi API Live berhasil disimpan!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAddText(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (textTitle.trim().length < 3) {
      errs.textTitle = 'Judul informasi wajib diisi (minimal 3 karakter).';
    }
    if (textSourceUrl.trim() && !isLikelyValidUrl(textSourceUrl, true)) {
      errs.textSourceUrl = 'Link referensi harus diawali http:// atau https:// yang valid.';
    }
    if (textContent.trim().length < 15) {
      errs.textContent = 'Isi informasi / panduan wajib minimal 15 karakter.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest(`/api/agents/${agent.id}/knowledge/text`, {
        method: 'POST',
        body: JSON.stringify({
          title: textTitle.trim(),
          content: textContent.trim(),
          sourceUrl: textSourceUrl.trim() || undefined,
        }),
      });
      setTextTitle('');
      setTextContent('');
      setTextSourceUrl('');
      ensureNewlyAddedVisible('text');
      onNotify('Informasi teks berhasil disimpan!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan informasi teks.');
      onNotify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResync(sourceId: string) {
    setResyncingId(sourceId);
    try {
      await apiRequest(`/api/agents/${agent.id}/knowledge/${sourceId}/resync`, {
        method: 'POST',
      });
      onNotify('Konten URL berhasil diperbarui!');
      await loadAll();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setResyncingId(null);
    }
  }

  async function handleResyncAllUrls() {
    const urlSources = sources.filter((s) => s.type === 'url');
    if (urlSources.length === 0) return;
    setResyncingAllUrls(true);
    let okCount = 0;
    let failCount = 0;
    for (const src of urlSources) {
      try {
        await apiRequest(`/api/agents/${agent.id}/knowledge/${src.id}/resync`, {
          method: 'POST',
        });
        okCount += 1;
      } catch {
        failCount += 1;
      }
    }
    setResyncingAllUrls(false);
    await loadAll();
    onNotify(
      failCount === 0
        ? `Seluruh ${okCount} URL berhasil diperbarui ulang!`
        : `${okCount} URL berhasil diperbarui, ${failCount} URL gagal diakses.`,
      failCount === 0 ? 'success' : 'error'
    );
  }

  async function confirmDeleteItem() {
    if (!deleteTarget) return;
    setDeletingItem(true);
    try {
      if (deleteTarget.type === 'source') {
        await apiRequest(`/api/agents/${agent.id}/knowledge/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onNotify('Sumber pengetahuan dihapus.');
      } else {
        await apiRequest(`/api/agents/${agent.id}/connectors/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onNotify('Koneksi API Live dihapus.');
      }
      setDeleteTarget(null);
      await loadAll();
      onChanged();
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setDeletingItem(false);
    }
  }

  // --- Handlers for API Data Live ---
  async function handleParseCurl() {
    if (!curlInput.trim()) return;
    try {
      const res = await apiRequest<{ parsed: any }>(
        `/api/agents/${agent.id}/connectors/parse-curl`,
        {
          method: 'POST',
          body: JSON.stringify({ curl: curlInput }),
        }
      );
      const p = res.parsed;
      setApiForm((prev) => ({
        ...prev,
        method: p.method === 'POST' ? 'POST' : 'GET',
        url: p.url || prev.url,
        auth_type: p.auth_type || 'none',
        auth_value: p.auth_value || '',
        param_name: p.param_name || prev.param_name,
      }));
      setShowCurlImport(false);
      setCurlInput('');
      onNotify('Perintah cURL berhasil diimpor ke formulir!');
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  }

  async function handleAddApi(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const errs: Record<string, string> = {};
    if (apiForm.name.trim().length < 3) {
      errs.api_name = 'Nama layanan API wajib diisi (minimal 3 karakter).';
    }
    if (!apiForm.trigger_keywords.trim()) {
      errs.api_keywords = 'Kata kunci pemicu wajib diisi (pisahkan dengan koma).';
    }
    if (!apiForm.url.trim() || !isLikelyValidUrl(apiForm.url, true)) {
      errs.api_url = 'Alamat endpoint API wajib diawali http:// atau https:// yang valid.';
    }
    if (apiForm.auth_type !== 'none' && !apiForm.auth_value.trim()) {
      errs.api_auth_value = 'Token / Kunci API wajib diisi untuk metode autentikasi yang dipilih.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest(`/api/agents/${agent.id}/connectors`, {
        method: 'POST',
        body: JSON.stringify(apiForm),
      });
      setApiForm({
        name: '',
        description: '',
        method: 'GET',
        url: '',
        auth_type: 'none',
        auth_value: '',
        trigger_keywords: '',
        param_name: '',
        response_template: '',
      });
      ensureNewlyAddedVisible('api');
      onNotify('Integrasi API berhasil dihubungkan ke chatbot!');
      await loadAll();
      onChanged();
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan integrasi API.');
      onNotify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleApi(conn: ApiConnector) {
    try {
      await apiRequest(`/api/agents/${agent.id}/connectors/${conn.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !conn.enabled }),
      });
      await loadAll();
      onChanged();
    } catch (err: any) {
      onNotify(err.message, 'error');
    }
  }

  async function handleTestApi(conn: ApiConnector) {
    setTestingId(conn.id);
    try {
      const res = await apiRequest<{ result: ToolExecutionInfo }>(
        `/api/agents/${agent.id}/connectors/${conn.id}/test`,
        {
          method: 'POST',
          body: JSON.stringify({
            paramValue:
              testParamMap[conn.id] ??
              (conn.param_name === 'kode' ? 'LP-2026-001' : ''),
          }),
        }
      );
      setTestResults((prev) => ({ ...prev, [conn.id]: res.result }));
    } catch (err: any) {
      onNotify(err.message, 'error');
    } finally {
      setTestingId(null);
    }
  }

  // (API deletion is handled cleanly via confirmDeleteItem modal)

  // Filtering unified items (by category + search query)
  const q = searchQuery.trim().toLowerCase();
  const visibleSources = (
    filter === 'api'
      ? []
      : filter === 'all'
      ? sources
      : sources.filter((s) => s.type === filter)
  ).filter(
    (s) =>
      !q ||
      s.title.toLowerCase().includes(q) ||
      (s.raw_content || '').toLowerCase().includes(q) ||
      (s.source_url || '').toLowerCase().includes(q) ||
      (s.file_name || '').toLowerCase().includes(q)
  );

  const visibleConnectors = (
    filter === 'all' || filter === 'api' ? connectors : []
  ).filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.trigger_keywords || '').toLowerCase().includes(q) ||
      (c.url || '').toLowerCase().includes(q)
  );

  const urlSourceCount = sources.filter((s) => s.type === 'url').length;
  const visibleCount = visibleSources.length + visibleConnectors.length;
  const combinedItems = [
    ...visibleConnectors.map((conn) => ({ kind: 'api' as const, conn })),
    ...visibleSources.map((src) => ({ kind: 'source' as const, src })),
  ];
  const totalPages = Math.max(1, Math.ceil(combinedItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = combinedItems.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const pagedConnectors = pagedItems
    .filter((item): item is { kind: 'api'; conn: ApiConnector } => item.kind === 'api')
    .map((item) => item.conn);
  const pagedSources = pagedItems
    .filter((item): item is { kind: 'source'; src: KnowledgeSource } => item.kind === 'source')
    .map((item) => item.src);

  function renderRichText(text: string) {
    return String(text || '')
      .split('\n')
      .map((line, lineIdx) => {
        const parts = line.split(/(\*\*.*?\*\*)/g);
        const isBullet = line.trim().startsWith('- ');
        return (
          <div
            key={lineIdx}
            className={
              isBullet
                ? 'pl-3 relative before:content-["•"] before:absolute before:left-0 before:text-[#0A3C75] before:font-bold'
                : lineIdx > 0
                ? 'mt-1'
                : ''
            }
          >
            {parts.map((part, idx) => {
              const cleaned = isBullet && idx === 0 ? part.replace(/^\s*-\s*/, '') : part;
              if (cleaned.startsWith('**') && cleaned.endsWith('**')) {
                return (
                  <strong key={idx} className="font-bold text-slate-900">
                    {cleaned.slice(2, -2)}
                  </strong>
                );
              }
              return <React.Fragment key={idx}>{cleaned}</React.Fragment>;
            })}
          </div>
        );
      });
  }

  function getSourceVisual(type: string) {
    const map: Record<
      string,
      { label: string; pill: string; icon: React.ReactNode }
    > = {
      url: {
        label: 'Link Website',
        pill: 'bg-[#EEF4FB] text-[#0A3C75] border-[#CBD8EA]',
        icon: <Globe className="w-4 h-4" />,
      },
      file: {
        label: 'Dokumen',
        pill: 'bg-[#EEF4FB] text-[#0A3C75] border-[#CBD8EA]',
        icon: <FileUp className="w-4 h-4" />,
      },
      faq: {
        label: 'Tanya Jawab',
        pill: 'bg-[#EEF4FB] text-[#0A3C75] border-[#CBD8EA]',
        icon: <HelpCircle className="w-4 h-4" />,
      },
      text: {
        label: 'Catatan & Panduan',
        pill: 'bg-[#F6F9FC] text-[#0A3C75] border-[#CBD8EA]',
        icon: <FileText className="w-4 h-4" />,
      },
    };
    return map[type] || map.text;
  }

  function getShortExcerpt(raw: string) {
    const clean = String(raw || '')
      .replace(/^Pertanyaan:\s*/i, '')
      .replace(/Jawaban:\s*/i, '— ')
      .replace(/[=\-_]{3,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean.length > 135 ? `${clean.slice(0, 135)}...` : clean;
  }

  return (
    <div className="space-y-5">
      {/* 1. Unified Add Knowledge / API Card (Flat 1-Level — Zero Nested Sub-Tabs) */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 flex items-center gap-2.5">
          <Plus className="w-5 h-5 text-[#0A3C75] shrink-0" />
          <h3 className="text-sm font-bold text-slate-900">
            Tambah Materi
          </h3>
        </div>

        <div className="p-5 space-y-4">
          {/* 5 Equal Flat Source Selector Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {SOURCE_MODES.map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    setFormError('');
                    setFieldErrors({});
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    active
                      ? 'border-[#0A3C75] bg-[#EEF4FB] ring-2 ring-[#0A3C75]/15'
                      : 'border-slate-200 hover:border-[#CBD8EA] hover:bg-slate-50/60 bg-white'
                  }`}
                >
                  <span
                    className={`shrink-0 ${
                      active ? 'text-[#0A3C75]' : 'text-slate-500'
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold truncate ${
                        active ? 'text-[#0A3C75]' : 'text-slate-800'
                      }`}
                    >
                      {opt.label}
                    </div>
                    <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                      {opt.hint}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Input Form Panel */}
          <div className="p-4 sm:p-5 rounded-xl bg-[#F6F9FC] border border-slate-200/90 space-y-4">
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {mode === 'url' && (
              <form onSubmit={handleAddUrl} noValidate className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      URL Website *
                    </label>
                    <input
                      type="text"
                      required
                      value={urlInput}
                      onChange={(e) => {
                        setUrlInput(e.target.value);
                        if (fieldErrors.urlInput) setFieldErrors((prev) => ({ ...prev, urlInput: '' }));
                      }}
                      placeholder="https://slemankab.go.id atau kominfo.slemankab.go.id"
                      className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.urlInput
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                          : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                      }`}
                    />
                    {fieldErrors.urlInput && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {fieldErrors.urlInput}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Judul (Opsional)
                    </label>
                    <input
                      type="text"
                      value={urlTitle}
                      onChange={(e) => setUrlTitle(e.target.value)}
                      placeholder="Otomatis dari judul halaman"
                      className="w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Otomatis membaca hingga 25 halaman terkait dan file PDF/DOCX di dalamnya.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 shrink-0 cursor-pointer"
                  >
                    {submitting
                      ? 'Menyimpan Website...'
                      : 'Simpan Website'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'file' && (
              <form onSubmit={handleUploadFile} noValidate className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Pilih atau Tarik File Dokumen (PDF, DOCX, TXT, MD, CSV) *
                    </label>
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        handleSelectFile(e.dataTransfer.files?.[0] || null);
                      }}
                      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
                        fieldErrors.selectedFile
                          ? 'bg-red-50/40 border-red-400'
                          : isDraggingFile
                          ? 'bg-[#EEF4FB] border-[#0A3C75]'
                          : 'bg-white border-[#CBD8EA] hover:border-[#0A3C75]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileUp className="w-4 h-4 text-[#0A3C75] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-700 truncate">
                            {selectedFile
                              ? selectedFile.name
                              : isDraggingFile
                              ? 'Lepaskan file di sini...'
                              : 'Klik atau tarik file dokumen ke sini (maks. 15 MB)'}
                          </div>
                          {selectedFile && (
                            <div className="text-[10.5px] text-[#0A3C75] font-semibold mt-0.5">
                              Siap diunggah • {formatFileSize(selectedFile.size)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selectedFile && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setSelectedFile(null);
                            }}
                            title="Batalkan pilihan file"
                            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-[#F6F9FC] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#EEF4FB] text-[#0A3C75]">
                          {selectedFile ? 'Ganti' : 'Pilih File'}
                        </span>
                      </div>
                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.md,.csv,.html"
                        onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                    {fieldErrors.selectedFile && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {fieldErrors.selectedFile}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Judul Dokumen (Opsional)
                    </label>
                    <input
                      type="text"
                      value={fileTitle}
                      onChange={(e) => setFileTitle(e.target.value)}
                      placeholder="Contoh: SOP Layanan PPID Sleman 2026"
                      className="w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    Dokumen diekstrak secara lokal di server instansi untuk menjaga keamanan data.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 shrink-0 cursor-pointer"
                  >
                    {submitting ? 'Membaca Dokumen...' : 'Unggah & Simpan Dokumen'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'faq' && (
              <form onSubmit={handleAddFaq} noValidate className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Pertanyaan yang Sering Ditanyakan Warga *
                  </label>
                  <input
                    type="text"
                    required
                    value={faqQuestion}
                    onChange={(e) => {
                      setFaqQuestion(e.target.value);
                      if (fieldErrors.faqQuestion) setFieldErrors((prev) => ({ ...prev, faqQuestion: '' }));
                    }}
                    placeholder="Contoh: Bagaimana cara mengurus perizinan berusaha NIB di Sleman?"
                    className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                      fieldErrors.faqQuestion
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                        : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                    }`}
                  />
                  {fieldErrors.faqQuestion && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.faqQuestion}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Jawaban Resmi Instansi *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={faqAnswer}
                    onChange={(e) => {
                      setFaqAnswer(e.target.value);
                      if (fieldErrors.faqAnswer) setFieldErrors((prev) => ({ ...prev, faqAnswer: '' }));
                    }}
                    placeholder="Tuliskan jawaban resmi yang jelas dan mudah dipahami warga..."
                    className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                      fieldErrors.faqAnswer
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                        : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                    }`}
                  />
                  {fieldErrors.faqAnswer && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.faqAnswer}
                    </p>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Tanya Jawab'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'text' && (
              <form onSubmit={handleAddText} noValidate className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Judul Informasi / SOP *
                    </label>
                    <input
                      type="text"
                      required
                      value={textTitle}
                      onChange={(e) => {
                        setTextTitle(e.target.value);
                        if (fieldErrors.textTitle) setFieldErrors((prev) => ({ ...prev, textTitle: '' }));
                      }}
                      placeholder="Contoh: Jadwal Pelayanan Mobil Keliling Bulan Ini"
                      className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.textTitle
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                          : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                      }`}
                    />
                    {fieldErrors.textTitle && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {fieldErrors.textTitle}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Link Referensi (Opsional)
                    </label>
                    <input
                      type="url"
                      value={textSourceUrl}
                      onChange={(e) => {
                        setTextSourceUrl(e.target.value);
                        if (fieldErrors.textSourceUrl) setFieldErrors((prev) => ({ ...prev, textSourceUrl: '' }));
                      }}
                      placeholder="https://slemankab.go.id/..."
                      className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                        fieldErrors.textSourceUrl
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                          : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                      }`}
                    />
                    {fieldErrors.textSourceUrl && (
                      <p className="mt-1 text-[11px] font-medium text-red-600">
                        {fieldErrors.textSourceUrl}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Isi Informasi / Panduan *
                    </label>
                    <span
                      className={`text-[11px] font-semibold ${
                        fieldErrors.textContent ? 'text-red-600' : 'text-[#0A3C75]'
                      }`}
                    >
                      {textContent.trim().length} karakter (min. 15)
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={textContent}
                    onChange={(e) => {
                      setTextContent(e.target.value);
                      if (fieldErrors.textContent) setFieldErrors((prev) => ({ ...prev, textContent: '' }));
                    }}
                    placeholder="Tempelkan isi pengumuman, panduan layanan, alamat kantor, syarat berkas, atau SOP di sini..."
                    className={`w-full px-3.5 py-2.5 text-sm bg-white rounded-xl border outline-none ${
                      fieldErrors.textContent
                        ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                        : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                    }`}
                  />
                  {fieldErrors.textContent && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.textContent}
                    </p>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Informasi Teks'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'api' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600">
                    Hubungkan endpoint API milik layanan agar chatbot bisa mengambil data langsung (misal cek status tiket atau antrean).
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCurlImport(!showCurlImport)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    {showCurlImport ? 'Tutup Impor cURL' : 'Impor dari cURL'}
                  </button>
                </div>

                {showCurlImport && (
                  <div className="p-4 rounded-xl bg-slate-900 text-slate-100 space-y-2.5">
                    <label className="block text-xs font-semibold text-slate-300">
                      Tempelkan Perintah cURL:
                    </label>
                    <textarea
                      rows={2}
                      value={curlInput}
                      onChange={(e) => setCurlInput(e.target.value)}
                      placeholder={'curl -X GET "http://localhost:3001/api/mock-opd/lapor-status?kode=LP-2026-001"'}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-800 border border-slate-700 rounded-lg text-slate-100 outline-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleParseCurl}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0A3C75] hover:bg-[#082F5E] text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        Ekstrak ke Form
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleAddApi} noValidate className="space-y-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nama Layanan API *
                      </label>
                      <input
                        type="text"
                        required
                        value={apiForm.name}
                        onChange={(e) => {
                          setApiForm({ ...apiForm, name: e.target.value });
                          if (fieldErrors.api_name) setFieldErrors((prev) => ({ ...prev, api_name: '' }));
                        }}
                        placeholder="Cek Status Tiket Lapor Sleman"
                        className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                          fieldErrors.api_name
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      {fieldErrors.api_name && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {fieldErrors.api_name}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Kata Kunci Pemicu (pisahkan koma) *
                      </label>
                      <input
                        type="text"
                        required
                        value={apiForm.trigger_keywords}
                        onChange={(e) => {
                          setApiForm({ ...apiForm, trigger_keywords: e.target.value });
                          if (fieldErrors.api_keywords) setFieldErrors((prev) => ({ ...prev, api_keywords: '' }));
                        }}
                        placeholder="cek status, antrean, nomor tiket"
                        className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                          fieldErrors.api_keywords
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      {fieldErrors.api_keywords && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {fieldErrors.api_keywords}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Metode
                      </label>
                      <select
                        value={apiForm.method}
                        onChange={(e) =>
                          setApiForm({
                            ...apiForm,
                            method: e.target.value as 'GET' | 'POST',
                          })
                        }
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white font-bold outline-none"
                      >
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                      </select>
                    </div>
                    <div className="md:col-span-7">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Alamat Endpoint API *
                      </label>
                      <input
                        type="url"
                        required
                        value={apiForm.url}
                        onChange={(e) => {
                          setApiForm({ ...apiForm, url: e.target.value });
                          if (fieldErrors.api_url) setFieldErrors((prev) => ({ ...prev, api_url: '' }));
                        }}
                        placeholder="https://api.slemankab.go.id/v1/..."
                        className={`w-full px-3.5 py-2 text-sm bg-white rounded-xl border outline-none ${
                          fieldErrors.api_url
                            ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                            : 'border-slate-300 focus:border-[#0A3C75]'
                        }`}
                      />
                      {fieldErrors.api_url && (
                        <p className="mt-1 text-[11px] font-medium text-red-600">
                          {fieldErrors.api_url}
                        </p>
                      )}
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Parameter (Opsional)
                      </label>
                      <input
                        type="text"
                        value={apiForm.param_name}
                        onChange={(e) =>
                          setApiForm({ ...apiForm, param_name: e.target.value })
                        }
                        placeholder="kode"
                        className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                      />
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-1 gap-3 ${
                      apiForm.auth_type !== 'none' ? 'md:grid-cols-3' : 'md:grid-cols-2'
                    }`}
                  >
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Autentikasi API
                      </label>
                      <select
                        value={apiForm.auth_type}
                        onChange={(e) => {
                          const nextAuth = e.target.value as 'none' | 'bearer' | 'api_key';
                          setApiForm({
                            ...apiForm,
                            auth_type: nextAuth,
                            auth_value: nextAuth === 'none' ? '' : apiForm.auth_value,
                          });
                          if (nextAuth === 'none' && fieldErrors.api_auth_value) {
                            setFieldErrors((prev) => ({ ...prev, api_auth_value: '' }));
                          }
                        }}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white outline-none"
                      >
                        <option value="none">Tanpa Autentikasi (Publik)</option>
                        <option value="bearer">Bearer Token</option>
                        <option value="api_key">Header X-API-Key</option>
                      </select>
                    </div>

                    {apiForm.auth_type !== 'none' && (
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Token / Kunci API *
                        </label>
                        <div className="relative">
                          <input
                            type={showApiToken ? 'text' : 'password'}
                            required
                            value={apiForm.auth_value}
                            onChange={(e) => {
                              setApiForm({ ...apiForm, auth_value: e.target.value });
                              if (fieldErrors.api_auth_value) {
                                setFieldErrors((prev) => ({ ...prev, api_auth_value: '' }));
                              }
                            }}
                            placeholder={
                              apiForm.auth_type === 'bearer'
                                ? 'Masukkan Bearer Token...'
                                : 'Masukkan nilai X-API-Key...'
                            }
                            className={`w-full pl-3.5 pr-9 py-2 text-sm bg-white rounded-xl border outline-none ${
                              fieldErrors.api_auth_value
                                ? 'border-red-400 bg-red-50/30 focus:border-red-500'
                                : 'border-slate-300 focus:border-[#0A3C75]'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiToken((v) => !v)}
                            aria-label={
                              showApiToken
                                ? 'Sembunyikan token API'
                                : 'Lihat token API'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                          >
                            {showApiToken ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {fieldErrors.api_auth_value && (
                          <p className="mt-1 text-[11px] font-medium text-red-600">
                            {fieldErrors.api_auth_value}
                          </p>
                        )}
                      </div>
                    )}

                    {apiForm.auth_type === 'none' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Format Jawaban (Opsional — {'{{field}}'} JSON)
                        </label>
                        <input
                          type="text"
                          value={apiForm.response_template}
                          onChange={(e) =>
                            setApiForm({
                              ...apiForm,
                              response_template: e.target.value,
                            })
                          }
                          placeholder="Status {{kode}}: **{{status}}** — {{instansi}}"
                          className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                        />
                      </div>
                    )}
                  </div>

                  {apiForm.auth_type !== 'none' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Format Jawaban ke Warga (Opsional — pakai {'{{field}}'} dari JSON)
                      </label>
                      <input
                        type="text"
                        value={apiForm.response_template}
                        onChange={(e) =>
                          setApiForm({ ...apiForm, response_template: e.target.value })
                        }
                        placeholder="Status tiket {{kode}} ({{judul}}): **{{status}}** — {{instansi}}"
                        className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-slate-300 focus:border-[#0A3C75] outline-none"
                      />
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-slate-500">
                      Kosongkan Format Jawaban bila ingin sistem menampilkan seluruh data JSON secara otomatis.
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 rounded-xl sleman-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {submitting ? 'Menyimpan...' : 'Simpan Integrasi API'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Unified Saved Knowledge & API List */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(10,60,117,0.05)] overflow-hidden">
        <div className="sleman-card-header px-5 py-4 border-b border-slate-200/80 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 text-[#0A3C75] shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                Daftar Materi ({visibleCount})
              </h3>
            </div>

            {urlSourceCount > 0 && (
              <button
                type="button"
                disabled={resyncingAllUrls}
                onClick={handleResyncAllUrls}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-[#CBD8EA] hover:bg-[#EEF4FB] text-[#0A3C75] text-xs font-bold self-start sm:self-auto shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${resyncingAllUrls ? 'animate-spin' : ''}`}
                />
                {resyncingAllUrls
                  ? 'Memperbarui URL...'
                  : `Perbarui Semua URL (${urlSourceCount})`}
              </button>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul, isi, link, atau kata kunci API..."
                className="w-full pl-8 pr-8 py-1.5 text-xs bg-white rounded-xl border border-[#CBD8EA] focus:border-[#0A3C75] outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex flex-wrap bg-white p-1 rounded-xl border border-slate-200/90 gap-1 self-start md:self-auto">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'url', label: 'Link Website' },
                  { id: 'file', label: 'Dokumen' },
                  { id: 'faq', label: 'Tanya Jawab' },
                  { id: 'text', label: 'Catatan' },
                  { id: 'api', label: 'API' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    filter === f.id
                      ? 'bg-[#0A3C75] text-white'
                      : 'text-slate-600 hover:bg-[#EEF4FB]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Memuat daftar pengetahuan...
          </div>
        ) : visibleCount === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-bold text-slate-700">
              Belum ada data pada kategori ini.
            </p>
            <p className="text-xs text-slate-500">
              Pilih jenis sumber di bagian atas untuk menambahkan pengetahuan baru.
            </p>
          </div>
        ) : (
          <>
          <div className="divide-y divide-slate-100">
            {/* API Live Items */}
            {pagedConnectors.map((conn) => {
              const testRes = testResults[conn.id];
              return (
                <div
                  key={conn.id}
                  className="p-4 sm:px-5 hover:bg-[#F6F9FC] transition-colors space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <Plug className="w-5 h-5 text-[#0A3C75] shrink-0 mt-1" />
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {conn.name}
                          </span>
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-[#EEF4FB] text-[#0A3C75] border border-[#CBD8EA]">
                            API Live • {conn.method}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${
                              conn.enabled
                                ? 'bg-[#EEF4FB] text-[#0A3C75]'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                conn.enabled ? 'bg-[#0A3C75]' : 'bg-slate-400'
                              }`}
                            />
                            {conn.enabled ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-1">
                          <span className="font-semibold text-slate-600">Kata kunci:</span>{' '}
                          {conn.trigger_keywords || '-'}
                        </p>
                        <div className="mt-1 text-[11px] font-mono text-[#0A3C75]/85 truncate max-w-xl">
                          {conn.url}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {conn.param_name && (
                        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
                          <span className="px-2.5 py-1.5 text-[10.5px] font-bold text-slate-400 bg-slate-50 border-r border-slate-200">
                            {conn.param_name}
                          </span>
                          <input
                            type="text"
                            value={
                              testParamMap[conn.id] ??
                              (conn.param_name === 'kode' ? 'LP-2026-001' : '')
                            }
                            onChange={(e) =>
                              setTestParamMap((prev) => ({
                                ...prev,
                                [conn.id]: e.target.value,
                              }))
                            }
                            className="w-28 px-2.5 py-1.5 text-xs font-mono text-slate-700 outline-none"
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleTestApi(conn)}
                        disabled={testingId === conn.id}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0A3C75] hover:bg-[#082F5E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" />
                        {testingId === conn.id ? 'Menguji...' : 'Tes API'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          editingApiId === conn.id
                            ? setEditingApiId(null)
                            : startEditApi(conn)
                        }
                        title="Edit API Live"
                        aria-label="Edit API Live"
                        className="p-1.5 inline-flex items-center justify-center rounded-lg text-[#0A3C75] hover:bg-[#EEF4FB] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" strokeWidth={2.2} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleApi(conn)}
                        title={conn.enabled ? 'Nonaktifkan API' : 'Aktifkan API'}
                        aria-label={conn.enabled ? 'Nonaktifkan API' : 'Aktifkan API'}
                        className={`p-1.5 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                          conn.enabled
                            ? 'text-emerald-600 hover:bg-emerald-50'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                        }`}
                      >
                        <Power className="w-4 h-4" strokeWidth={2.2} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            type: 'api',
                            id: conn.id,
                            title: conn.name,
                          })
                        }
                        title="Hapus API"
                        aria-label="Hapus API"
                        className="p-1.5 inline-flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>

                  {editingApiId === conn.id && (
                    <div className="p-4 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] space-y-3">
                      <div className="text-xs font-bold text-[#0A3C75]">
                        Edit Koneksi API Live
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={editApiForm.name}
                          onChange={(e) =>
                            setEditApiForm({ ...editApiForm, name: e.target.value })
                          }
                          placeholder="Nama API"
                          className="px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                        />
                        <input
                          type="text"
                          value={editApiForm.trigger_keywords}
                          onChange={(e) =>
                            setEditApiForm({
                              ...editApiForm,
                              trigger_keywords: e.target.value,
                            })
                          }
                          placeholder="Kata kunci pemicu (pisahkan koma)"
                          className="px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <select
                          value={editApiForm.method}
                          onChange={(e) =>
                            setEditApiForm({
                              ...editApiForm,
                              method: e.target.value as 'GET' | 'POST',
                            })
                          }
                          className="md:col-span-2 px-2.5 py-2 text-xs bg-white rounded-lg border border-slate-300 font-bold outline-none"
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                        </select>
                        <input
                          type="url"
                          value={editApiForm.url}
                          onChange={(e) =>
                            setEditApiForm({ ...editApiForm, url: e.target.value })
                          }
                          placeholder="URL Endpoint"
                          className="md:col-span-7 px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                        />
                        <input
                          type="text"
                          value={editApiForm.param_name}
                          onChange={(e) =>
                            setEditApiForm({
                              ...editApiForm,
                              param_name: e.target.value,
                            })
                          }
                          placeholder="Parameter (opsional)"
                          className="md:col-span-3 px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={editApiForm.response_template}
                        onChange={(e) =>
                          setEditApiForm({
                            ...editApiForm,
                            response_template: e.target.value,
                          })
                        }
                        placeholder="Template jawaban ({{field}})"
                        className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingApiId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleSaveEditApi(conn.id)}
                          className="px-3.5 py-1.5 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                        </button>
                      </div>
                    </div>
                  )}

                  {testRes && (
                    <div
                      className={`rounded-xl border overflow-hidden ${
                        testRes.ok
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-red-50/70 border-red-200'
                      }`}
                    >
                      <div
                        className={`px-3.5 py-2 flex items-center justify-between gap-2 border-b text-xs ${
                          testRes.ok ? 'border-emerald-200/70' : 'border-red-200/70'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 font-bold ${
                            testRes.ok ? 'text-emerald-800' : 'text-red-800'
                          }`}
                        >
                          {testRes.ok ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-red-600" />
                          )}
                          {testRes.ok ? 'Hasil Uji API Berhasil' : 'Uji API Gagal'} • HTTP {testRes.status} ({testRes.latencyMs} ms)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTestResults((prev) => {
                              const next = { ...prev };
                              delete next[conn.id];
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-white hover:text-slate-800 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Tutup
                        </button>
                      </div>
                      <div className="p-3.5 bg-white text-xs text-slate-700 leading-relaxed">
                        {renderRichText(testRes.formattedText)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Static Document / URL / FAQ / Text Items */}
            {pagedSources.map((src) => {
              const isExpanded = expandedId === src.id;
              const vis = getSourceVisual(src.type);
              return (
                <div
                  key={src.id}
                  className="p-4 sm:px-5 hover:bg-[#F6F9FC] transition-colors"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div
                      className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer"
                      onClick={() => setExpandedId(isExpanded ? null : src.id)}
                    >
                      <span className="text-[#0A3C75] shrink-0 mt-1">
                        {vis.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {src.title}
                          </span>
                          <span
                            className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${vis.pill}`}
                          >
                            {vis.label}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-1 leading-relaxed">
                          {getShortExcerpt(src.raw_content)}
                        </p>
                        {(src.source_url || src.file_name) && (
                          <div className="mt-1 flex items-center flex-wrap gap-2 text-[11px]">
                            {src.source_url ? (
                              <a
                                href={src.source_url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-[#0A3C75] font-medium hover:underline truncate max-w-md"
                              >
                                {src.source_url}
                              </a>
                            ) : (
                              <span className="text-[#0A3C75] font-medium truncate max-w-md">
                                File: {src.file_name}
                              </span>
                            )}
                            {src.type === 'url' && (src.link_count || 0) > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF4FB] border border-[#CBD8EA] text-[#0A3C75]">
                                {src.link_count} tautan siap dicari live
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : src.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#0A3C75] hover:text-[#0A3C75] text-xs font-semibold cursor-pointer"
                      >
                        {isExpanded ? (
                          <>
                            Tutup <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            Lihat Isi <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          editingSourceId === src.id
                            ? setEditingSourceId(null)
                            : startEditSource(src)
                        }
                        title="Edit judul atau isi sumber"
                        aria-label="Edit judul atau isi sumber"
                        className="p-1.5 inline-flex items-center justify-center rounded-lg text-[#0A3C75] hover:bg-[#EEF4FB] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" strokeWidth={2.2} />
                      </button>
                      {src.type === 'url' && (
                        <button
                          type="button"
                          onClick={() => handleResync(src.id)}
                          disabled={resyncingId === src.id}
                          className="p-1.5 inline-flex items-center justify-center rounded-lg text-[#0A3C75] hover:bg-[#EEF4FB] transition-colors cursor-pointer disabled:opacity-50"
                          title="Perbarui ulang konten dari URL"
                          aria-label="Perbarui ulang konten dari URL"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${
                              resyncingId === src.id ? 'animate-spin' : ''
                            }`}
                            strokeWidth={2.2}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            type: 'source',
                            id: src.id,
                            title: src.title,
                          })
                        }
                        className="p-1.5 inline-flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Hapus sumber"
                        aria-label="Hapus sumber"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>

                  {editingSourceId === src.id && (
                    <div className="mt-3 p-4 rounded-xl bg-[#F6F9FC] border border-[#CBD8EA] space-y-3">
                      <div className="text-xs font-bold text-[#0A3C75]">
                        Edit {src.type === 'faq' ? 'FAQ Tanya-Jawab' : 'Sumber Pengetahuan'}
                      </div>

                      {src.type === 'faq' ? (
                        <>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Pertanyaan
                            </label>
                            <input
                              type="text"
                              value={editSourceForm.question}
                              onChange={(e) =>
                                setEditSourceForm({
                                  ...editSourceForm,
                                  question: e.target.value,
                                  title: `FAQ: ${e.target.value.slice(0, 90)}`,
                                })
                              }
                              className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Jawaban Resmi
                            </label>
                            <textarea
                              rows={3}
                              value={editSourceForm.answer}
                              onChange={(e) =>
                                setEditSourceForm({
                                  ...editSourceForm,
                                  answer: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Judul Sumber
                            </label>
                            <input
                              type="text"
                              value={editSourceForm.title}
                              onChange={(e) =>
                                setEditSourceForm({
                                  ...editSourceForm,
                                  title: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Isi Konten (min. 15 karakter)
                            </label>
                            <textarea
                              rows={4}
                              value={editSourceForm.content}
                              onChange={(e) =>
                                setEditSourceForm({
                                  ...editSourceForm,
                                  content: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-300 outline-none focus:border-[#0A3C75]"
                            />
                          </div>
                        </>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSourceId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleSaveEditSource(src)}
                          className="px-3.5 py-1.5 rounded-xl sleman-btn-primary text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingEdit ? 'Menyimpan...' : 'Simpan & Indeks Ulang'}
                        </button>
                      </div>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                      {src.raw_content}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-100 bg-[#F8FAFD] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">
                Halaman <strong className="text-slate-800">{safePage}</strong> dari{' '}
                <strong className="text-slate-800">{totalPages}</strong> ({combinedItems.length} materi)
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

      {/* Branded Delete Confirmation Modal for Knowledge / API */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-300 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#F6F9FC] border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trash2 className="w-5 h-5 text-red-600 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {deleteTarget.type === 'api'
                      ? 'Hapus Koneksi API Live?'
                      : 'Hapus Sumber Pengetahuan?'}
                  </h3>
                  <p className="text-[11.5px] text-slate-600">
                    Chatbot tidak akan lagi menggunakan sumber ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Anda yakin ingin menghapus <strong>{deleteTarget.title}</strong> dari basis pengetahuan <strong>{agent.name}</strong>?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingItem}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingItem}
                  onClick={confirmDeleteItem}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingItem ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
