const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const { chunkText, tokenize } = require('./rag/chunker');
const { encryptPassword } = require('./passwordVault');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = process.env.SIDA_DB_PATH || path.join(DATA_DIR, 'sida.db');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'dinas_admin',
      unit TEXT NOT NULL DEFAULT 'Diskominfo Kabupaten Sleman',
      assigned_agent_id TEXT DEFAULT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      opd_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      agent_role TEXT NOT NULL DEFAULT 'specialized',
      enable_router INTEGER NOT NULL DEFAULT 0,
      routing_keywords TEXT NOT NULL DEFAULT '',
      system_prompt TEXT NOT NULL,
      tone TEXT NOT NULL DEFAULT 'ramah',
      llm_provider TEXT NOT NULL DEFAULT 'global',
      llm_model TEXT NOT NULL DEFAULT '',
      allow_general_ai INTEGER NOT NULL DEFAULT 0,
      temperature REAL NOT NULL DEFAULT 0.3,
      welcome_message TEXT NOT NULL,
      fallback_message TEXT NOT NULL,
      escalation_info TEXT NOT NULL DEFAULT '',
      allowed_domains TEXT NOT NULL DEFAULT '*',
      widget_config_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS knowledge_sources (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      source_url TEXT,
      file_name TEXT,
      raw_content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'indexed',
      chunk_count INTEGER NOT NULL DEFAULT 0,
      char_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS knowledge_chunks (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      tokens_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (source_id) REFERENCES knowledge_sources(id) ON DELETE CASCADE,
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_connectors (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT 'GET',
      url TEXT NOT NULL,
      auth_type TEXT NOT NULL DEFAULT 'none',
      auth_value TEXT NOT NULL DEFAULT '',
      headers_json TEXT NOT NULL DEFAULT '{}',
      trigger_keywords TEXT NOT NULL DEFAULT '',
      param_name TEXT NOT NULL DEFAULT '',
      response_template TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_agent ON knowledge_chunks(agent_id);
    CREATE INDEX IF NOT EXISTS idx_sources_agent ON knowledge_sources(agent_id);
    CREATE INDEX IF NOT EXISTS idx_connectors_agent ON api_connectors(agent_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      visitor_origin TEXT NOT NULL DEFAULT 'Playground',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      confidence REAL NOT NULL DEFAULT 0,
      answered INTEGER NOT NULL DEFAULT 1,
      provider_used TEXT NOT NULL DEFAULT '',
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS missing_questions (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      question TEXT NOT NULL,
      visitor_origin TEXT NOT NULL DEFAULT 'Widget Embed',
      status TEXT NOT NULL DEFAULT 'open',
      resolved_source_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_agent_updated ON conversations(agent_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_missing_questions_agent_status ON missing_questions(agent_id, status, created_at DESC);
  `);

  // Safe migrations for existing databases
  ensureColumn('users', 'assigned_agent_id', 'TEXT DEFAULT NULL');
  ensureColumn('users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('users', 'password_enc', "TEXT NOT NULL DEFAULT ''");
  db.exec("UPDATE users SET role = 'super_admin' WHERE role = 'admin'");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email))');
  ensureColumn('agents', 'agent_role', "TEXT NOT NULL DEFAULT 'specialized'");
  ensureColumn('agents', 'enable_router', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('agents', 'routing_keywords', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'llm_api_key', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'llm_base_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'allow_general_ai', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('knowledge_sources', 'links_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('missing_questions', 'ask_count', 'INTEGER NOT NULL DEFAULT 1');
  db.exec("UPDATE agents SET llm_provider = 'local_rag' WHERE llm_provider = 'global' OR llm_provider = ''");
}

function indexKnowledgeSource({
  agentId,
  type,
  title,
  sourceUrl = null,
  fileName = null,
  rawContent,
  links = [],
}) {
  const sourceId = crypto.randomUUID();
  const chunks = chunkText(rawContent);
  const charCount = rawContent.length;
  const linksJson = JSON.stringify(Array.isArray(links) ? links.slice(0, 80) : []);

  db.prepare(
    `INSERT INTO knowledge_sources (id, agent_id, type, title, source_url, file_name, raw_content, links_json, status, chunk_count, char_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?, ?)`
  ).run(
    sourceId,
    agentId,
    type,
    title,
    sourceUrl,
    fileName,
    rawContent,
    linksJson,
    chunks.length,
    charCount
  );

  const insertChunk = db.prepare(
    `INSERT INTO knowledge_chunks (id, source_id, agent_id, chunk_index, content, tokens_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  chunks.forEach((chunkContent, index) => {
    const tokens = tokenize(chunkContent);
    insertChunk.run(
      crypto.randomUUID(),
      sourceId,
      agentId,
      index,
      chunkContent,
      JSON.stringify(tokens)
    );
  });

  return { id: sourceId, chunkCount: chunks.length, charCount };
}

function getGlobalSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = {
    llm_provider: 'local_rag',
    ollama_url: 'http://localhost:11434',
    ollama_model: 'llama3.2',
    gemini_api_key: '',
    gemini_model: 'gemini-3.5-flash-lite',
    openai_base_url: 'https://api.openai.com/v1',
    openai_api_key: '',
    openai_model: 'gpt-4o-mini',
    organization_name: 'Dinas Komunikasi dan Informatika Kabupaten Sleman',
    public_base_url: `http://localhost:${Number(process.env.PORT || 3001)}`,
  };
  for (const r of rows) {
    out[r.key] = r.value;
  }
  return out;
}

function setGlobalSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, String(value ?? ''));
}

const DEFAULT_DEMO_PASSWORD =
  process.env.SIDA_DEFAULT_ADMIN_PASSWORD || 'Kominfo@2026';

function seedInitialData() {
  // Default Super Admin account (berbasis username resmi Diskominfo)
  const existingAdmin = db
    .prepare(
      "SELECT id FROM users WHERE role IN ('super_admin', 'admin') LIMIT 1"
    )
    .get();

  if (!existingAdmin) {
    const hash = bcrypt.hashSync(DEFAULT_DEMO_PASSWORD, 10);
    const enc = encryptPassword(DEFAULT_DEMO_PASSWORD);
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1)`
    ).run(
      crypto.randomUUID(),
      'Super Admin Diskominfo',
      'superadmin_sleman',
      hash,
      enc,
      'super_admin',
      'Dinas Komunikasi dan Informatika Kab. Sleman'
    );
  }

  // Backfill encrypted password for existing accounts that still use the default password
  const usersWithoutEnc = db
    .prepare("SELECT id, password_hash FROM users WHERE password_enc IS NULL OR password_enc = ''")
    .all();
  for (const row of usersWithoutEnc) {
    if (bcrypt.compareSync(DEFAULT_DEMO_PASSWORD, row.password_hash)) {
      db.prepare('UPDATE users SET password_enc = ? WHERE id = ?').run(
        encryptPassword(DEFAULT_DEMO_PASSWORD),
        row.id
      );
    }
  }

  // Default global settings
  const defaults = getGlobalSettings();
  for (const [k, v] of Object.entries(defaults)) {
    const row = db.prepare('SELECT key FROM settings WHERE key = ?').get(k);
    if (!row) {
      setGlobalSetting(k, v);
    }
  }

  // Ensure 1 permanent Portal Utama (Super Agent) exists in backend for slemankab.go.id
  const existingSuperAgent = db
    .prepare("SELECT id FROM agents WHERE agent_role = 'super' LIMIT 1")
    .get();
  if (!existingSuperAgent) {
    const superWidget = JSON.stringify({
      primaryColor: '#0A3C75',
      headerTitle: 'SIDA Portal Pemkab Sleman',
      headerSubtitle: 'Asisten Virtual Terpadu Pemerintah Kab. Sleman',
      avatarText: 'PS',
      position: 'bottom-right',
      launcherLabel: 'Tanya SIDA Sleman',
      quickPrompts: [
        'Bagaimana jam operasional pelayanan Pemkab Sleman?',
        'Bagaimana cara mengajukan permohonan informasi PPID?',
        'Apa saja nomor telepon penting di Kabupaten Sleman?',
      ],
    });
    db.prepare(
      `INSERT INTO agents (
        id, slug, name, opd_name, description, status, agent_role, enable_router, routing_keywords,
        system_prompt, tone, llm_provider, llm_model, temperature, welcome_message, fallback_message,
        escalation_info, allowed_domains, widget_config_json
      ) VALUES (
        'agent-portal-sleman', 'portal-sleman', 'SIDA Portal Pemkab Sleman',
        'Pemerintah Kabupaten Sleman',
        'Super Agent utama untuk portal resmi Pemkab Sleman. Mencakup seluruh basis pengetahuan dan otomatis mengambil informasi dari chatbot OPD aktif.',
        'active', 'super', 1, '',
        'Anda adalah SIDA, Asisten Virtual Terpadu Pemerintah Kabupaten Sleman. Jawab pertanyaan warga secara akurat, jelas, dan sopan berdasarkan seluruh basis pengetahuan resmi Pemkab dan OPD Kabupaten Sleman.',
        'ramah', 'local_rag', '', 0.3,
        'Halo! Saya SIDA, Asisten Virtual Terpadu Pemerintah Kabupaten Sleman. Silakan tanyakan informasi layanan publik dari seluruh perangkat daerah Kabupaten Sleman.',
        'Mohon maaf, informasi mengenai pertanyaan tersebut belum tersedia di basis pengetahuan Pemerintah Kabupaten Sleman saat ini.',
        'Diskominfo Kabupaten Sleman: Jl. Parasamya, Beran, Tridadi, Sleman | Telp (0274) 868405 | Email: kominfo@slemankab.go.id',
        '*', ?
      )`
    ).run(superWidget);
  }

  // Permanently attach Super Admin account(s) to Portal Utama (Super Agent)
  const portalSuperAgent = db
    .prepare("SELECT id FROM agents WHERE agent_role = 'super' LIMIT 1")
    .get();
  if (portalSuperAgent) {
    db.prepare(
      "UPDATE users SET assigned_agent_id = ? WHERE role IN ('super_admin', 'admin') AND (assigned_agent_id IS NULL OR assigned_agent_id != ?)"
    ).run(portalSuperAgent.id, portalSuperAgent.id);
  }

  // Skip demo agents/conversations seeding when workspace is intentionally started clean
  const skipDemoSeed = db
    .prepare("SELECT value FROM settings WHERE key = 'skip_demo_seed'")
    .get()?.value;
  if (skipDemoSeed === '1') {
    return;
  }

  // Seed 3 agents (1 Super Agent + 2 Specialized Agents) if none exist
  const agentCount = db.prepare('SELECT COUNT(*) AS cnt FROM agents').get().cnt;
  if (agentCount > 0) {
    ensureDefaultAgenticUpgrades();
    return;
  }

const port = Number(process.env.PORT || 3001);
  const localBase = `http://localhost:${port}`;
  const agentsData = [
    {
      id: 'agent-portal-sleman',
      slug: 'portal-sleman',
      name: 'SIDA Web Dinas Kab. Sleman',
      opd_name: 'Portal Web Resmi Pemerintah Kabupaten Sleman',
      agent_role: 'super',
      enable_router: 1,
      routing_keywords: 'sleman, pemkab, portal sleman, kantor bupati, jam layanan, kalurahan, kapanewon, pengumuman',
      description:
        'Super Agent utama khusus Website Dinas & Portal Pemerintah Kabupaten Sleman. Menjawab informasi umum Pemkab Sleman, jam layanan, cek status Lapor Sleman (API), dan meneruskan pertanyaan teknis layanan Diskominfo lewat AI Router.',
      system_prompt:
        'Anda adalah SIDA, Asisten Virtual utama Website Dinas Pemerintah Kabupaten Sleman yang dikelola oleh Diskominfo Sleman. Bantu warga mendapatkan informasi resmi Pemkab secara akurat, sopan, dan mudah dipahami.',
      tone: 'ramah',
      welcome_message:
        'Halo, ada yang bisa saya bantu? Saya SIDA, asisten virtual Web Dinas Pemkab Sleman. Silakan tanyakan info layanan, jam kerja, atau cek status aduan Lapor Sleman di sini.',
      fallback_message:
        'Mohon maaf, informasi mengenai pertanyaan tersebut belum tersedia di basis pengetahuan Web Dinas Pemkab Sleman saat ini.',
      escalation_info:
        'Call Center Pemkab Sleman: (0274) 868405 | Portal Pengaduan: lapor.slemankab.go.id',
      widget_config: {
        primaryColor: '#0A3C75',
        headerTitle: 'SIDA — Web Dinas Sleman',
        headerSubtitle: 'Portal Resmi Pemkab & AI Router',
        avatarText: 'WS',
        position: 'bottom-right',
        launcherLabel: 'Tanya Web Sleman',
        quickPrompts: [
          'Jam operasional pelayanan Pemkab Sleman?',
          'Cek status laporan LP-2026-001',
          'Cara mengajukan informasi PPID Diskominfo?',
        ],
      },
      sources: [
        {
          type: 'text',
          title: 'Profil & Jam Layanan Pemerintah Kabupaten Sleman',
          sourceUrl: 'https://slemankab.go.id/profil',
          content:
            'Kabupaten Sleman merupakan salah satu kabupaten di Daerah Istimewa Yogyakarta yang terdiri dari 17 kapanewon (kecamatan) dan 86 kalurahan. Semboyan Kabupaten Sleman adalah "Sleman Sembada".\n\nAlamat Kompleks Kantor Pemerintah Kabupaten Sleman berada di Jl. Parasamya, Beran, Tridadi, Kapanewon Sleman, Kabupaten Sleman, Daerah Istimewa Yogyakarta 55511.\n\nJam operasional pelayanan tatap muka instansi Pemerintah Kabupaten Sleman berlangsung pada hari Senin hingga Kamis pukul 07.30–15.30 WIB, dan hari Jumat pukul 07.30–14.30 WIB. Hari Sabtu, Minggu, dan hari libur nasional pelayanan kantor tutup, namun layanan informasi digital SIDA aktif 24 jam.',
        },
        {
          type: 'faq',
          title: 'FAQ: Cara Mengajukan Pengaduan Lewat Lapor Sleman',
          content:
            'Pertanyaan: Bagaimana cara mengajukan pengaduan masyarakat atau keluhan layanan di Kabupaten Sleman?\nJawaban: Warga dapat menyampaikan laporan, aspirasi, maupun keluhan layanan publik melalui kanal resmi Lapor Sleman di website lapor.slemankab.go.id, aplikasi Sleman Smart Regency, atau melalui WhatsApp Center Pemkab Sleman. Sertakan uraian singkat kejadian, lokasi kapanewon/kalurahan, dan foto pendukung agar segera diteruskan ke OPD terkait untuk ditindaklanjuti maksimal 3 hari kerja.',
        },
      ],
      connectors: [
        {
          name: 'Cek Status Tiket Lapor Sleman',
          description:
            'Memeriksa status tindak lanjut laporan pengaduan warga secara langsung melalui API Lapor Sleman berdasarkan nomor tiket (contoh: LP-2026-001).',
          method: 'GET',
          url: `${localBase}/api/mock-opd/lapor-status`,
          auth_type: 'none',
          trigger_keywords: 'cek status laporan, status tiket, lacak laporan, nomor tiket, lp-2026',
          param_name: 'kode',
          response_template:
            '**Status Tiket ({{kode}})**\n- Judul: {{judul}}\n- Status: **{{status}}**\n- Instansi: {{instansi}}',
        },
      ],
    },
    {
      id: 'agent-diskominfo-sleman',
      slug: 'diskominfo-sleman',
      name: 'SIDA Layanan Diskominfo Sleman',
      opd_name: 'Dinas Komunikasi dan Informatika Kab. Sleman',
      agent_role: 'specialized',
      enable_router: 0,
      routing_keywords:
        'kominfo, diskominfo, ppid, informasi publik, wifi, wifi padukuhan, internet desa, spbe, statistik, siber, sandi, gangguan wifi',
      description:
        'Specialized Agent layanan khusus di bawah Dinas Komunikasi dan Informatika (Diskominfo) Kab. Sleman: PPID, WiFi Padukuhan, SPBE, pengelolaan portal/aplikasi OPD, dan pelaporan gangguan jaringan.',
      system_prompt:
        'Anda adalah SIDA Diskominfo Sleman, asisten layanan resmi Dinas Komunikasi dan Informatika Kabupaten Sleman. Berikan jawaban akurat seputar layanan PPID, pengajuan & gangguan WiFi Padukuhan, SPBE, dan layanan digital Kominfo hanya berdasarkan basis pengetahuan resmi.',
      tone: 'resmi',
      welcome_message:
        'Selamat datang di Layanan Informasi Diskominfo Kabupaten Sleman. Silakan tanyakan prosedur permohonan informasi publik (PPID), pengajuan/gangguan WiFi Padukuhan, atau layanan SPBE Diskominfo.',
      fallback_message:
        'Mohon maaf, informasi layanan Diskominfo tersebut belum tersedia di basis pengetahuan saat ini.',
      escalation_info:
        'Diskominfo Sleman: Jl. Parasamya Beran Tridadi Sleman | Telp: (0274) 868405 | Portal: kominfo.slemankab.go.id',
      widget_config: {
        primaryColor: '#0F766E',
        headerTitle: 'SIDA — Diskominfo Sleman',
        headerSubtitle: 'Layanan PPID, WiFi Padukuhan & SPBE',
        avatarText: 'KM',
        position: 'bottom-right',
        launcherLabel: 'Tanya Kominfo',
        quickPrompts: [
          'Cara mengajukan permohonan informasi PPID?',
          'Syarat pengajuan titik baru WiFi Padukuhan?',
          'Cek status laporan LP-2026-003',
        ],
      },
      sources: [
        {
          type: 'faq',
          title: 'FAQ: Permohonan Informasi Publik & Layanan PPID Diskominfo Sleman',
          content:
            'Pertanyaan: Bagaimana prosedur mengajukan permohonan informasi publik melalui PPID Diskominfo Sleman?\nJawaban: Pemohon informasi dapat mengajukan permohonan secara daring melalui portal e-PPID Sleman atau datang ke meja layanan PPID Diskominfo Sleman dengan melampirkan identitas diri (KTP) serta rincian informasi yang dibutuhkan. Tanggapan awal diberikan paling lambat 10 hari kerja dan dapat diperpanjang maksimal 7 hari kerja sesuai UU KIP.',
        },
        {
          type: 'text',
          title: 'Pedoman Layanan WiFi Padukuhan & SPBE Diskominfo Sleman',
          sourceUrl: 'https://kominfo.slemankab.go.id/',
          content:
            'Dinas Komunikasi dan Informatika (Diskominfo) Kabupaten Sleman menyelenggarakan program WiFi Padukuhan gratis di titik publik strategis kalurahan guna mendukung literasi digital dan pembelajaran warga.\n\nPengajuan titik baru WiFi Padukuhan diusulkan oleh Pemerintah Kalurahan/Kapanewon melalui surat resmi kepada Kepala Diskominfo Sleman disertai titik koordinat dan penanggung jawab lokasi. Untuk laporan gangguan koneksi (seperti perangkat mati atau akses putus), warga atau pamong dapat melaporkan melalui Lapor Sleman maupun helpdesk Diskominfo agar segera ditangani teknisi.',
        },
      ],
      connectors: [
        {
          name: 'Cek Status Gangguan Jaringan & Tiket Kominfo',
          description:
            'Mengecek status penanganan laporan gangguan WiFi publik dan layanan Diskominfo berdasarkan kode tiket (contoh: LP-2026-003).',
          method: 'GET',
          url: `${localBase}/api/mock-opd/lapor-status`,
          auth_type: 'none',
          trigger_keywords: 'cek gangguan wifi, tiket kominfo, lp-2026-003, status jaringan, gangguan wifi',
          param_name: 'kode',
          response_template:
            '**Status Laporan Layanan Diskominfo ({{kode}})**\n- Perihal: {{judul}}\n- Unit Penangan: {{opd}}\n- Status Terkini: **{{status}}**\n- Pembaruan Terakhir: {{updated_at}}\n- Catatan Teknis: {{catatan}}',
        },
      ],
    },
  ];

  const insertAgent = db.prepare(`
    INSERT INTO agents (
      id, slug, name, opd_name, description, status, agent_role, enable_router, routing_keywords,
      system_prompt, tone, llm_provider, llm_model, temperature, welcome_message, fallback_message,
      escalation_info, allowed_domains, widget_config_json
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 'local_rag', '', 0.3, ?, ?, ?, '*', ?)
  `);

  const insertConnector = db.prepare(`
    INSERT INTO api_connectors (
      id, agent_id, name, description, method, url, auth_type, auth_value,
      headers_json, trigger_keywords, param_name, response_template, enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '{}', ?, ?, ?, 1)
  `);

  for (const a of agentsData) {
    insertAgent.run(
      a.id,
      a.slug,
      a.name,
      a.opd_name,
      a.description,
      a.agent_role,
      a.enable_router,
      a.routing_keywords,
      a.system_prompt,
      a.tone,
      a.welcome_message,
      a.fallback_message,
      a.escalation_info,
      JSON.stringify(a.widget_config)
    );

    for (const s of a.sources) {
      indexKnowledgeSource({
        agentId: a.id,
        type: s.type,
        title: s.title,
        sourceUrl: s.sourceUrl || null,
        rawContent: s.content,
      });
    }

    for (const c of a.connectors || []) {
      insertConnector.run(
        crypto.randomUUID(),
        a.id,
        c.name,
        c.description,
        c.method,
        c.url,
        c.auth_type || 'none',
        c.trigger_keywords,
        c.param_name || '',
        c.response_template
      );
    }
  }

  // Seed 2 sample conversations & 2 missing questions
  const conv1 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO conversations (id, agent_id, session_id, visitor_origin, status)
     VALUES (?, 'agent-portal-sleman', 'demo-session-01', 'https://slemankab.go.id', 'active')`
  ).run(conv1);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-portal-sleman', 'user', 'Jam operasional pelayanan kantor Pemkab Sleman hari Jumat sampai jam berapa?', '[]', 0, 1, '', 0)`
  ).run(crypto.randomUUID(), conv1);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-portal-sleman', 'assistant', 'Berdasarkan informasi Profil & Jam Layanan Pemerintah Kabupaten Sleman, pelayanan tatap muka pada hari Jumat berlangsung pukul 07.30–14.30 WIB (Senin–Kamis pukul 07.30–15.30 WIB).', ?, 0.91, 1, 'local_rag', 24)`
  ).run(
    crypto.randomUUID(),
    conv1,
    JSON.stringify([{ title: 'Profil & Jam Layanan Pemerintah Kabupaten Sleman', type: 'text' }])
  );

  const conv2 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO conversations (id, agent_id, session_id, visitor_origin, status)
     VALUES (?, 'agent-diskominfo-sleman', 'demo-session-02', 'https://kominfo.slemankab.go.id', 'active')`
  ).run(conv2);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-diskominfo-sleman', 'user', 'Bagaimana cara mengajukan permohonan informasi PPID Sleman?', '[]', 0, 1, '', 0)`
  ).run(crypto.randomUUID(), conv2);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-diskominfo-sleman', 'assistant', 'Pemohon dapat mengajukan permohonan secara daring melalui portal e-PPID Sleman atau datang ke meja layanan PPID Diskominfo Sleman dengan melampirkan KTP dan rincian informasi yang dibutuhkan.', ?, 0.94, 1, 'local_rag', 18)`
  ).run(
    crypto.randomUUID(),
    conv2,
    JSON.stringify([{ title: 'FAQ: Permohonan Informasi Publik & Layanan PPID Diskominfo Sleman', type: 'faq' }])
  );

  db.prepare(
    `INSERT INTO missing_questions (id, agent_id, question, visitor_origin, status)
     VALUES (?, 'agent-portal-sleman', 'Bagaimana syarat pengajuan beasiswa mahasiswa Sleman tahun ini?', 'https://slemankab.go.id', 'open')`
  ).run(crypto.randomUUID());

  db.prepare(
    `INSERT INTO missing_questions (id, agent_id, question, visitor_origin, status)
     VALUES (?, 'agent-diskominfo-sleman', 'Bagaimana alur pengajuan subdomain baru untuk website kalurahan?', 'https://kominfo.slemankab.go.id', 'open')`
  ).run(crypto.randomUUID());
}

/**
 * Idempotently upgrades existing Sleman database to the 2-dinas layout
 * (Web Dinas Pemkab Sleman + Layanan Diskominfo Sleman) and Gmail admin accounts.
 */
function ensureDefaultAgenticUpgrades() {
  const port = Number(process.env.PORT || 3001);
  const baseUrl = `http://localhost:${port}`;

  // Sinkronkan URL demo internal (/api/mock-opd/*), response_template tiket, & public_base_url
  db.prepare(
    `UPDATE api_connectors
     SET url = replace(url, substr(url, 1, instr(url, '/api/mock-opd/') - 1), ?)
     WHERE url LIKE 'http://localhost:%/api/mock-opd/%'`
  ).run(baseUrl);

  db.prepare(
    `UPDATE api_connectors
     SET response_template = '**Status Tiket ({{kode}})**\n- Judul: {{judul}}\n- Status: **{{status}}**\n- Instansi: {{instansi}}'
     WHERE url LIKE '%/api/mock-opd/lapor-status'`
  ).run();

  const curBase = db.prepare("SELECT value FROM settings WHERE key = 'public_base_url'").get();
  if (curBase && /^http:\/\/localhost:\d+\/?$/i.test(curBase.value) && curBase.value !== baseUrl) {
    setGlobalSetting('public_base_url', baseUrl);
  }

  // Hapus 2 dinas lama (Dukcapil & Pariwisata) agar sistem bersih tersisa 2 dinas saja
  db.prepare("DELETE FROM agents WHERE id IN ('agent-dukcapil-sleman', 'agent-pariwisata-sleman')").run();

  const portal = db
    .prepare('SELECT id, name, welcome_message, widget_config_json FROM agents WHERE id = ?')
    .get('agent-portal-sleman');
  if (
    portal &&
    (portal.name === 'SIDA Portal Pemkab Sleman' ||
      String(portal.welcome_message || '').includes('Dukcapil') ||
      String(portal.welcome_message || '').includes('Asisten Virtual Resmi Web Dinas Pemerintah Kabupaten Sleman') ||
      String(portal.widget_config_json || '').includes('KTP-el'))
  ) {
    const portalWidget = JSON.stringify({
      primaryColor: '#0A3C75',
      headerTitle: 'SIDA — Web Dinas Sleman',
      headerSubtitle: 'Portal Resmi Pemkab & AI Router',
      avatarText: 'WS',
      position: 'bottom-right',
      launcherLabel: 'Tanya Web Sleman',
      quickPrompts: [
        'Jam operasional pelayanan Pemkab Sleman?',
        'Cek status laporan LP-2026-001',
        'Cara mengajukan informasi PPID Diskominfo?',
      ],
    });
    db.prepare(
      `UPDATE agents
       SET name = 'SIDA Web Dinas Kab. Sleman',
           opd_name = 'Portal Web Resmi Pemerintah Kabupaten Sleman',
           agent_role = 'super',
           enable_router = 1,
           routing_keywords = 'sleman, pemkab, portal sleman, kantor bupati, jam layanan, kalurahan, kapanewon, pengumuman',
           description = 'Super Agent utama khusus Website Dinas & Portal Pemerintah Kabupaten Sleman. Menjawab informasi umum Pemkab Sleman, jam layanan, cek status Lapor Sleman (API), dan meneruskan pertanyaan teknis layanan Diskominfo lewat AI Router.',
           welcome_message = 'Halo, ada yang bisa saya bantu? Saya SIDA, asisten virtual Web Dinas Pemkab Sleman. Silakan tanyakan info layanan, jam kerja, atau cek status aduan Lapor Sleman di sini.',
           escalation_info = 'Call Center Pemkab Sleman: (0274) 868405 | Portal Pengaduan: lapor.slemankab.go.id',
           widget_config_json = ?
       WHERE id = 'agent-portal-sleman'`
    ).run(portalWidget);
  }

  let diskominfo = db.prepare('SELECT id FROM agents WHERE id = ?').get('agent-diskominfo-sleman');
  if (!diskominfo) {
    const widget = JSON.stringify({
      primaryColor: '#0F766E',
      headerTitle: 'SIDA — Diskominfo Sleman',
      headerSubtitle: 'Layanan PPID, WiFi Padukuhan & SPBE',
      avatarText: 'KM',
      position: 'bottom-right',
      launcherLabel: 'Tanya Kominfo',
      quickPrompts: [
        'Cara mengajukan permohonan informasi PPID?',
        'Syarat pengajuan titik baru WiFi Padukuhan?',
        'Cek status laporan LP-2026-003',
      ],
    });
    db.prepare(
      `INSERT INTO agents (
        id, slug, name, opd_name, description, status, agent_role, enable_router, routing_keywords,
        system_prompt, tone, llm_provider, llm_model, temperature, welcome_message, fallback_message,
        escalation_info, allowed_domains, widget_config_json
      ) VALUES (?, 'diskominfo-sleman', ?, ?, ?, 'active', 'specialized', 0, ?, ?, 'resmi', 'local_rag', '', 0.3, ?, ?, ?, '*', ?)`
    ).run(
      'agent-diskominfo-sleman',
      'SIDA Layanan Diskominfo Sleman',
      'Dinas Komunikasi dan Informatika Kab. Sleman',
      'Specialized Agent layanan khusus di bawah Dinas Komunikasi dan Informatika (Diskominfo) Kab. Sleman: PPID, WiFi Padukuhan, SPBE, pengelolaan portal/aplikasi OPD, dan pelaporan gangguan jaringan.',
      'kominfo, diskominfo, ppid, informasi publik, wifi, wifi padukuhan, internet desa, spbe, statistik, siber, sandi, gangguan wifi',
      'Anda adalah SIDA Diskominfo Sleman, asisten layanan resmi Dinas Komunikasi dan Informatika Kabupaten Sleman. Berikan jawaban akurat seputar layanan PPID, pengajuan & gangguan WiFi Padukuhan, SPBE, dan layanan digital Kominfo hanya berdasarkan basis pengetahuan resmi.',
      'Selamat datang di Layanan Informasi Diskominfo Kabupaten Sleman. Silakan tanyakan prosedur permohonan informasi publik (PPID), pengajuan/gangguan WiFi Padukuhan, atau layanan SPBE Diskominfo.',
      'Mohon maaf, informasi layanan Diskominfo tersebut belum tersedia di basis pengetahuan saat ini.',
      'Diskominfo Sleman: Jl. Parasamya Beran Tridadi Sleman | Telp: (0274) 868405 | Portal: kominfo.slemankab.go.id',
      widget
    );

    indexKnowledgeSource({
      agentId: 'agent-diskominfo-sleman',
      type: 'faq',
      title: 'FAQ: Permohonan Informasi Publik & Layanan PPID Diskominfo Sleman',
      rawContent:
        'Pertanyaan: Bagaimana prosedur mengajukan permohonan informasi publik melalui PPID Diskominfo Sleman?\nJawaban: Pemohon informasi dapat mengajukan permohonan secara daring melalui portal e-PPID Sleman atau datang ke meja layanan PPID Diskominfo Sleman dengan melampirkan identitas diri (KTP) serta rincian informasi yang dibutuhkan. Tanggapan awal diberikan paling lambat 10 hari kerja dan dapat diperpanjang maksimal 7 hari kerja sesuai UU KIP.',
    });

    indexKnowledgeSource({
      agentId: 'agent-diskominfo-sleman',
      type: 'text',
      title: 'Pedoman Layanan WiFi Padukuhan & SPBE Diskominfo Sleman',
      sourceUrl: 'https://kominfo.slemankab.go.id/',
      rawContent:
        'Dinas Komunikasi dan Informatika (Diskominfo) Kabupaten Sleman menyelenggarakan program WiFi Padukuhan gratis di titik publik strategis kalurahan guna mendukung literasi digital dan pembelajaran warga.\n\nPengajuan titik baru WiFi Padukuhan diusulkan oleh Pemerintah Kalurahan/Kapanewon melalui surat resmi kepada Kepala Diskominfo Sleman disertai titik koordinat dan penanggung jawab lokasi. Untuk laporan gangguan koneksi (seperti perangkat mati atau akses putus), warga atau pamong dapat melaporkan melalui Lapor Sleman maupun helpdesk Diskominfo agar segera ditangani teknisi.',
    });

    db.prepare(
      `INSERT INTO api_connectors (
        id, agent_id, name, description, method, url, auth_type, auth_value,
        headers_json, trigger_keywords, param_name, response_template, enabled
      ) VALUES (?, 'agent-diskominfo-sleman', ?, ?, 'GET', ?, 'none', '', '{}', ?, 'kode', ?, 1)`
    ).run(
      crypto.randomUUID(),
      'Cek Status Gangguan Jaringan & Tiket Kominfo',
      'Mengecek status penanganan laporan gangguan WiFi publik dan layanan Diskominfo berdasarkan kode tiket (contoh: LP-2026-003).',
      `${baseUrl}/api/mock-opd/lapor-status`,
      'cek gangguan wifi, tiket kominfo, lp-2026-003, status jaringan, gangguan wifi',
      '**Status Tiket ({{kode}})**\n- Judul: {{judul}}\n- Status: **{{status}}**\n- Instansi: {{instansi}}'
    );

    const convKominfo = crypto.randomUUID();
    db.prepare(
      `INSERT INTO conversations (id, agent_id, session_id, visitor_origin, status)
       VALUES (?, 'agent-diskominfo-sleman', 'demo-session-kominfo', 'https://kominfo.slemankab.go.id', 'active')`
    ).run(convKominfo);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
       VALUES (?, ?, 'agent-diskominfo-sleman', 'user', 'Bagaimana cara mengajukan permohonan informasi PPID Sleman?', '[]', 0, 1, '', 0)`
    ).run(crypto.randomUUID(), convKominfo);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
       VALUES (?, ?, 'agent-diskominfo-sleman', 'assistant', 'Pemohon dapat mengajukan permohonan secara daring melalui portal e-PPID Sleman atau datang ke meja layanan PPID Diskominfo Sleman dengan melampirkan KTP dan rincian informasi yang dibutuhkan.', ?, 0.94, 1, 'local_rag', 18)`
    ).run(
      crypto.randomUUID(),
      convKominfo,
      JSON.stringify([{ title: 'FAQ: Permohonan Informasi Publik & Layanan PPID Diskominfo Sleman', type: 'faq' }])
    );

    diskominfo = { id: 'agent-diskominfo-sleman' };
  }

  // Hapus akun lama @slemankab.go.id
  db.prepare(
    "DELETE FROM users WHERE lower(email) IN ('admin@slemankab.go.id', 'admin.dukcapil@slemankab.go.id', 'admin.pariwisata@slemankab.go.id')"
  ).run();

  const demoHash = bcrypt.hashSync(DEFAULT_DEMO_PASSWORD, 10);
  const demoEnc = encryptPassword(DEFAULT_DEMO_PASSWORD);

  const superRow = db
    .prepare("SELECT id, password_hash FROM users WHERE role IN ('super_admin', 'admin') LIMIT 1")
    .get();
  if (!superRow) {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active)
       VALUES (?, 'Super Admin Diskominfo', 'superadmin_sleman', ?, ?, 'super_admin', 'Dinas Komunikasi dan Informatika Kab. Sleman', ?, 1)`
    ).run(crypto.randomUUID(), demoHash, demoEnc, portalSuperAgent?.id || null);
  } else if (bcrypt.compareSync('admin123', superRow.password_hash)) {
    db.prepare('UPDATE users SET password_hash = ?, password_enc = ? WHERE id = ?').run(demoHash, demoEnc, superRow.id);
  }

  const kominfoAdminCount = db
    .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'dinas_admin'")
    .get().cnt;
  if (kominfoAdminCount === 0 && diskominfo) {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active)
       VALUES (?, 'Admin Layanan Diskominfo', 'admin_diskominfo', ?, ?, 'dinas_admin', 'Dinas Komunikasi dan Informatika Kab. Sleman', 'agent-diskominfo-sleman', 1)`
    ).run(crypto.randomUUID(), demoHash, demoEnc);
  }
}

initSchema();
seedInitialData();

module.exports = {
  db,
  DATA_DIR,
  UPLOAD_DIR,
  DB_PATH,
  indexKnowledgeSource,
  getGlobalSettings,
  setGlobalSetting,
};
