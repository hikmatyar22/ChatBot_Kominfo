const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const { chunkText, tokenize } = require('./rag/chunker');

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
      role TEXT NOT NULL DEFAULT 'admin',
      unit TEXT NOT NULL DEFAULT 'Diskominfo Kabupaten Sleman',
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
  `);

  // Safe migrations for existing databases
  ensureColumn('agents', 'agent_role', "TEXT NOT NULL DEFAULT 'specialized'");
  ensureColumn('agents', 'enable_router', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('agents', 'routing_keywords', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'llm_api_key', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'llm_base_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('agents', 'allow_general_ai', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('knowledge_sources', 'links_json', "TEXT NOT NULL DEFAULT '[]'");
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
    public_base_url: 'http://localhost:3001',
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

function seedInitialData() {
  // Default admin account
  const existingAdmin = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('admin@slemankab.go.id');

  if (!existingAdmin) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, unit)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      'Admin Diskominfo Sleman',
      'admin@slemankab.go.id',
      hash,
      'admin',
      'Bidang Layanan E-Government — Diskominfo Sleman'
    );
  }

  // Default global settings
  const defaults = getGlobalSettings();
  for (const [k, v] of Object.entries(defaults)) {
    const row = db.prepare('SELECT key FROM settings WHERE key = ?').get(k);
    if (!row) {
      setGlobalSetting(k, v);
    }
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
      name: 'SIDA Portal Pemkab Sleman',
      opd_name: 'Dinas Komunikasi dan Informatika Kab. Sleman',
      agent_role: 'super',
      enable_router: 1,
      routing_keywords: 'sleman, pemkab, kominfo, lapor sleman, ppid, kantor bupati, jam layanan',
      description:
        'Super Agent utama website Pemerintah Kabupaten Sleman. Menjawab info umum Pemkab, mengecek status tiket Lapor Sleman (API), dan otomatis meneruskan pertanyaan spesialis ke Agent OPD terkait lewat AI Router.',
      system_prompt:
        'Anda adalah SIDA, Super Agent resmi Portal Pemerintah Kabupaten Sleman yang dikelola oleh Diskominfo Kabupaten Sleman. Bantu warga mendapatkan informasi resmi secara akurat, sopan, dan mudah dipahami.',
      tone: 'ramah',
      welcome_message:
        'Halo! Saya SIDA, Super Agent Resmi Pemerintah Kabupaten Sleman. Tanyakan info Pemkab, cek status tiket Lapor Sleman (misal LP-2026-001), atau layanan OPD seperti Dukcapil & Pariwisata — AI Router kami siap mengarahkan otomatis!',
      fallback_message:
        'Mohon maaf, informasi mengenai pertanyaan tersebut belum tersedia di basis pengetahuan Portal Pemkab Sleman saat ini.',
      escalation_info:
        'Call Center Pemkab Sleman: (0274) 868405 | Email: kominfo@slemankab.go.id | Portal Pengaduan: lapor.slemankab.go.id',
      widget_config: {
        primaryColor: '#1D4ED8',
        headerTitle: 'SIDA — Pemkab Sleman',
        headerSubtitle: 'Super Agent & AI Router 24 Jam',
        avatarText: 'SD',
        position: 'bottom-right',
        launcherLabel: 'Tanya SIDA',
        quickPrompts: [
          'Jam operasional pelayanan Pemkab Sleman?',
          'Cek status laporan LP-2026-001',
          'Syarat pembuatan KTP-el baru?',
        ],
      },
      sources: [
        {
          type: 'text',
          title: 'Profil & Jam Layanan Pemerintah Kabupaten Sleman',
          sourceUrl: 'https://slemankab.go.id/profil',
          content:
            'Kabupaten Sleman merupakan salah satu kabupaten di Daerah Istimewa Yogyakarta yang terdiri dari 17 kapanewon (kecamatan) dan 86 kalurahan. Semboyan Kabupaten Sleman adalah "Sleman Sembada".\n\nAlamat Kompleks Kantor Pemerintah Kabupaten Sleman dan Dinas Komunikasi dan Informatika (Diskominfo) Kabupaten Sleman berada di Jl. Parasamya, Beran, Tridadi, Kapanewon Sleman, Kabupaten Sleman, Daerah Istimewa Yogyakarta 55511.\n\nJam operasional pelayanan tatap muka instansi Pemerintah Kabupaten Sleman berlangsung pada hari Senin hingga Kamis pukul 07.30–15.30 WIB, dan hari Jumat pukul 07.30–14.30 WIB. Hari Sabtu, Minggu, dan hari libur nasional pelayanan kantor tutup, namun layanan informasi digital SIDA aktif 24 jam.',
        },
        {
          type: 'faq',
          title: 'FAQ: Cara Mengajukan Pengaduan Lewat Lapor Sleman',
          content:
            'Pertanyaan: Bagaimana cara mengajukan pengaduan masyarakat atau keluhan layanan di Kabupaten Sleman?\nJawaban: Warga dapat menyampaikan laporan, aspirasi, maupun keluhan layanan publik melalui kanal resmi Lapor Sleman di website lapor.slemankab.go.id, aplikasi Sleman Smart Regency, atau melalui WhatsApp Center Pemkab Sleman. Sertakan uraian singkat kejadian, lokasi kapanewon/kalurahan, dan foto pendukung agar segera diteruskan ke OPD terkait untuk ditindaklanjuti maksimal 3 hari kerja.',
        },
        {
          type: 'faq',
          title: 'FAQ: Layanan Digital Diskominfo Kabupaten Sleman',
          content:
            'Pertanyaan: Apa saja layanan digital yang dikelola oleh Diskominfo Kabupaten Sleman?\nJawaban: Diskominfo Kabupaten Sleman mengelola Portal Resmi slemankab.go.id, layanan PPID (Pejabat Pengelola Informasi dan Dokumentasi) untuk permohonan informasi publik, layanan pengaduan Lapor Sleman, WiFi publik gratis di titik strategis kalurahan, pengelolaan subdomain *.slemankab.go.id bagi OPD, serta platform chatbot AI SIDA untuk membantu masyarakat mengakses informasi secara interaktif.',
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
            '**Status Tiket Lapor Sleman ({{kode}})**\n- Perihal: {{judul}}\n- OPD Tujuan: {{opd}}\n- Status Terkini: **{{status}}**\n- Pembaruan Terakhir: {{updated_at}}\n- Catatan Petugas: {{catatan}}',
        },
      ],
    },
    {
      id: 'agent-dukcapil-sleman',
      slug: 'dukcapil-sleman',
      name: 'SIDA Layanan Dukcapil Sleman',
      opd_name: 'Dinas Kependudukan dan Pencatatan Sipil Kab. Sleman',
      agent_role: 'specialized',
      enable_router: 0,
      routing_keywords:
        'ktp, ktp-el, e-ktp, kartu keluarga, kk, akta, kelahiran, kematian, pindah datang, skpwni, ikd, dukcapil, kependudukan, antrean dukcapil',
      description:
        'Specialized Agent administrasi kependudukan: syarat KTP-el, Kartu Keluarga (KK), Akta Kelahiran, IKD, dan informasi antrean layanan Dukcapil Sleman.',
      system_prompt:
        'Anda adalah SIDA Dukcapil Sleman, asisten layanan administrasi kependudukan Kabupaten Sleman. Berikan informasi persyaratan berkas, prosedur, dan biaya (GRATIS) secara jelas dan akurat hanya dari dokumen Dukcapil.',
      tone: 'resmi',
      welcome_message:
        'Selamat datang di Layanan Informasi Dukcapil Kabupaten Sleman. Silakan tanyakan syarat KTP-el, Kartu Keluarga, Akta Kelahiran, atau cek antrean loket hari ini. Seluruh layanan Dukcapil GRATIS.',
      fallback_message:
        'Mohon maaf, informasi layanan kependudukan tersebut belum ditemukan di basis pengetahuan Dukcapil Sleman.',
      escalation_info:
        'Kantor Dukcapil Sleman: Jl. KRT Pringgodiningrat No. 3 Beran Tridadi | WhatsApp Pelayanan: 0811-2658-000 | Website: dukcapil.slemankab.go.id',
      widget_config: {
        primaryColor: '#0F766E',
        headerTitle: 'SIDA — Dukcapil Sleman',
        headerSubtitle: 'Info KTP-el, KK & Akta (Gratis)',
        avatarText: 'DC',
        position: 'bottom-right',
        launcherLabel: 'Info Dukcapil',
        quickPrompts: [
          'Syarat pembuatan KTP-el baru?',
          'Cek antrean loket Dukcapil hari ini',
          'Syarat pembuatan Akta Kelahiran?',
        ],
      },
      sources: [
        {
          type: 'faq',
          title: 'FAQ: Persyaratan Pembuatan KTP-el Baru & Penggantian',
          content:
            'Pertanyaan: Apa saja syarat membuat KTP-el baru atau mengganti KTP-el rusak/hilang di Kabupaten Sleman?\nJawaban: Syarat pembuatan KTP-el baru bagi penduduk usia 17 tahun: membawa fotokopi Kartu Keluarga (KK) terbaru dan melakukan perekaman biometrik di kantor Kapanewon atau Dinas Dukcapil Sleman. Untuk KTP-el rusak, cukup membawa KTP fisik yang rusak dan fotokopi KK. Untuk KTP-el hilang, wajib melampirkan Surat Keterangan Kehilangan dari Kepolisian dan fotokopi KK. Seluruh proses pengurusan KTP-el di Kabupaten Sleman tidak dipungut biaya (GRATIS).',
        },
        {
          type: 'text',
          title: 'Prosedur Pengurusan Kartu Keluarga (KK) & Akta Kelahiran Online',
          sourceUrl: 'https://dukcapil.slemankab.go.id/layanan-online',
          content:
            'Pengurusan Kartu Keluarga (KK) baru karena menikah atau pindah datang memerlukan: fotokopi Buku Nikah/Akta Perkawinan, KK asli dari masing-masing orang tua atau Surat Keterangan Pindah (SKPWNI), serta mengisi formulir F-1.02.\n\nPersyaratan Akta Kelahiran bayi baru lahir meliputi: Surat Keterangan Kelahiran dari Rumah Sakit/Bidan/Puskesmas, fotokopi Buku Nikah/Akta Perkawinan orang tua, fotokopi KK dan KTP-el kedua orang tua, serta formulir F-2.01. Dokumen KK dan Akta Kelahiran kini diterbitkan secara elektronik dengan Tanda Tangan Elektronik (TTE) yang dapat dicetak mandiri menggunakan kertas HVS A4 80 gram melalui layanan online Dukcapil Sleman.',
        },
      ],
      connectors: [
        {
          name: 'Cek Antrean Loket Dukcapil Sleman',
          description:
            'Mengambil data live estimasi antrean loket pelayanan Dukcapil Sleman (KTP-el, Kartu Keluarga, Akta Kelahiran, dan IKD).',
          method: 'GET',
          url: `${localBase}/api/mock-opd/antrean-dukcapil`,
          auth_type: 'none',
          trigger_keywords: 'antrean, antrian, loket dukcapil, nomor antrean, ramai tidak',
          param_name: '',
          response_template:
            '**Pantauan Antrean Live Dukcapil Sleman ({{tanggal}})**\n- Loket KTP-el: Nomor **{{loket_ktp}}** (Estimasi tunggu {{estimasi_ktp}})\n- Loket Kartu Keluarga: Nomor **{{loket_kk}}** (Estimasi tunggu {{estimasi_kk}})\n- Loket Akta & IKD: Nomor **{{loket_akta}}**\n- Status Pelayanan: {{status_layanan}}',
        },
      ],
    },
    {
      id: 'agent-pariwisata-sleman',
      slug: 'pariwisata-sleman',
      name: 'SIDA Pariwisata Sleman',
      opd_name: 'Dinas Pariwisata Kabupaten Sleman',
      agent_role: 'specialized',
      enable_router: 0,
      routing_keywords:
        'wisata, pariwisata, liburan, candi, prambanan, ratu boko, kaliurang, merapi, lava tour, jeep, tebing breksi, kuliner, jadah tempe, salak pondoh, oleh-oleh, desa wisata',
      description:
        'Specialized Agent informasi destinasi wisata, rute, jam buka, kuliner khas, dan kondisi kunjungan wisata di Kabupaten Sleman.',
      system_prompt:
        'Anda adalah SIDA Pariwisata Sleman, pemandu informasi wisata resmi Dinas Pariwisata Kabupaten Sleman. Jawab pertanyaan wisatawan mengenai destinasi, kuliner khas, dan agenda budaya Sleman secara ramah dan informatif.',
      tone: 'ramah',
      welcome_message:
        'Sugeng rawuh di Sleman! Saya SIDA Pariwisata Sleman. Mau cari rekomendasi wisata alam Merapi, candi bersejarah, kuliner khas, atau cek kondisi wisata hari ini?',
      fallback_message:
        'Mohon maaf, informasi wisata tersebut belum tersedia di basis pengetahuan Dinas Pariwisata Sleman.',
      escalation_info:
        'Dinas Pariwisata Sleman: Jl. KRT Pringgodiningrat No. 13 Tridadi Sleman | Telp: (0274) 869613 | Website: pariwisata.slemankab.go.id',
      widget_config: {
        primaryColor: '#047857',
        headerTitle: 'SIDA — Wisata Sleman',
        headerSubtitle: 'Panduan Wisata & Kuliner Sleman',
        avatarText: 'WS',
        position: 'bottom-right',
        launcherLabel: 'Info Wisata',
        quickPrompts: [
          'Rekomendasi wisata populer di Sleman?',
          'Kuliner khas Kabupaten Sleman apa saja?',
          'Cek kondisi & cuaca wisata Kaliurang hari ini',
        ],
      },
      sources: [
        {
          type: 'text',
          title: 'Destinasi Wisata Unggulan Kabupaten Sleman',
          sourceUrl: 'https://pariwisata.slemankab.go.id/destinasi',
          content:
            'Kabupaten Sleman memiliki beragam destinasi wisata unggulan, antara lain:\n1. Kawasan Candi Prambanan & Candi Ratu Boko di Kapanewon Prambanan — wisata warisan budaya dunia yang buka setiap hari pukul 06.30–17.00 WIB.\n2. Kawasan Wisata Kaliurang & Lava Tour Merapi di Kapanewon Pakem dan Cangkringan — menawarkan udara sejuk lereng Gunung Merapi, Museum Ullen Sentalu, dan petualangan Jeep Merapi.\n3. Taman Tebing Breksi di Sambirejo, Prambanan — wisata geowisata pahatan tebing kapur yang populer untuk menikmati matahari terbenam, buka pukul 06.00–21.00 WIB.\n4. Desa Wisata Pentingsari & Brayut — destinasi wisata edukasi, budaya Jawa, dan pertanian.',
        },
        {
          type: 'faq',
          title: 'FAQ: Kuliner & Oleh-Oleh Khas Kabupaten Sleman',
          content:
            'Pertanyaan: Apa saja kuliner dan oleh-oleh khas Kabupaten Sleman?\nJawaban: Kuliner khas Kabupaten Sleman yang wajib dicoba antara lain Jadah Tempe Mbah Carik di Kaliurang, Sate Klathak dan Entok Slenget Kang Tanir di Turi, Ayam Goreng Kalasan, serta oleh-oleh buah Salak Pondoh Sleman yang terkenal manis dan renyah dari kawasan Turi dan Tempel.',
        },
      ],
      connectors: [
        {
          name: 'Info Kondisi & Cuaca Wisata Sleman',
          description:
            'Mengambil informasi live kondisi cuaca, status kunjungan Kaliurang/Merapi, dan tingkat keramaian destinasi utama Kabupaten Sleman.',
          method: 'GET',
          url: `${localBase}/api/mock-opd/cuaca-wisata`,
          auth_type: 'none',
          trigger_keywords: 'cuaca wisata, kondisi kaliurang, kondisi merapi, keramaian wisata, buka tidak hari ini',
          param_name: '',
          response_template:
            '**Info Kondisi Wisata Sleman Hari Ini ({{updated_at}})**\n- Kawasan Kaliurang & Merapi: {{kaliurang}}\n- Candi Prambanan: {{prambanan}}\n- Taman Tebing Breksi: {{breksi}}\n- Rekomendasi Dinas Pariwisata: {{rekomendasi}}',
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
     VALUES (?, 'agent-dukcapil-sleman', 'demo-session-02', 'https://dukcapil.slemankab.go.id', 'active')`
  ).run(conv2);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-dukcapil-sleman', 'user', 'Apakah bikin KTP hilang di Sleman bayar?', '[]', 0, 1, '', 0)`
  ).run(crypto.randomUUID(), conv2);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, agent_id, role, content, citations_json, confidence, answered, provider_used, latency_ms)
     VALUES (?, ?, 'agent-dukcapil-sleman', 'assistant', 'Untuk KTP-el hilang, warga wajib melampirkan Surat Keterangan Kehilangan dari Kepolisian dan fotokopi KK. Seluruh proses pengurusan KTP-el di Kabupaten Sleman tidak dipungut biaya (GRATIS).', ?, 0.94, 1, 'local_rag', 18)`
  ).run(
    crypto.randomUUID(),
    conv2,
    JSON.stringify([{ title: 'FAQ: Persyaratan Pembuatan KTP-el Baru & Penggantian', type: 'faq' }])
  );

  db.prepare(
    `INSERT INTO missing_questions (id, agent_id, question, visitor_origin, status)
     VALUES (?, 'agent-portal-sleman', 'Bagaimana syarat pengajuan beasiswa mahasiswa Sleman tahun ini?', 'https://slemankab.go.id', 'open')`
  ).run(crypto.randomUUID());

  db.prepare(
    `INSERT INTO missing_questions (id, agent_id, question, visitor_origin, status)
     VALUES (?, 'agent-pariwisata-sleman', 'Berapa harga tiket masuk Museum Gunungapi Merapi terbaru?', 'https://pariwisata.slemankab.go.id', 'open')`
  ).run(crypto.randomUUID());
}

/**
 * Idempotently upgrades existing default Sleman agents with Super Agent / AI Router
 * settings and demo API Connectors if the database was created prior to this update.
 */
function ensureDefaultAgenticUpgrades() {
  const port = Number(process.env.PORT || 3001);
  const baseUrl = `http://localhost:${port}`;

  const portal = db.prepare("SELECT id, routing_keywords FROM agents WHERE id = 'agent-portal-sleman'").get();
  if (portal && !portal.routing_keywords) {
    db.prepare(
      `UPDATE agents
       SET agent_role = 'super',
           enable_router = 1,
           routing_keywords = 'sleman, pemkab, kominfo, lapor sleman, ppid, kantor bupati, jam layanan'
       WHERE id = 'agent-portal-sleman'`
    ).run();
  }

  const dukcapil = db.prepare("SELECT id, routing_keywords FROM agents WHERE id = 'agent-dukcapil-sleman'").get();
  if (dukcapil && !dukcapil.routing_keywords) {
    db.prepare(
      `UPDATE agents
       SET agent_role = 'specialized',
           routing_keywords = 'ktp, ktp-el, e-ktp, kartu keluarga, kk, akta, kelahiran, kematian, pindah datang, skpwni, ikd, dukcapil, kependudukan, antrean dukcapil'
       WHERE id = 'agent-dukcapil-sleman'`
    ).run();
  }

  const wisata = db.prepare("SELECT id, routing_keywords FROM agents WHERE id = 'agent-pariwisata-sleman'").get();
  if (wisata && !wisata.routing_keywords) {
    db.prepare(
      `UPDATE agents
       SET agent_role = 'specialized',
           routing_keywords = 'wisata, pariwisata, liburan, candi, prambanan, ratu boko, kaliurang, merapi, lava tour, jeep, tebing breksi, kuliner, jadah tempe, salak pondoh, oleh-oleh, desa wisata'
       WHERE id = 'agent-pariwisata-sleman'`
    ).run();
  }

  const connCount = db.prepare('SELECT COUNT(*) AS cnt FROM api_connectors').get().cnt;
  if (connCount === 0) {
    const insertConnector = db.prepare(`
      INSERT INTO api_connectors (
        id, agent_id, name, description, method, url, auth_type, auth_value,
        headers_json, trigger_keywords, param_name, response_template, enabled
      ) VALUES (?, ?, ?, ?, 'GET', ?, 'none', '', '{}', ?, ?, ?, 1)
    `);

    if (portal) {
      insertConnector.run(
        crypto.randomUUID(),
        'agent-portal-sleman',
        'Cek Status Tiket Lapor Sleman',
        'Memeriksa status tindak lanjut laporan pengaduan warga secara langsung melalui API Lapor Sleman berdasarkan nomor tiket (contoh: LP-2026-001).',
        `${baseUrl}/api/mock-opd/lapor-status`,
        'cek status laporan, status tiket, lacak laporan, nomor tiket, lp-2026',
        'kode',
        '**Status Tiket Lapor Sleman ({{kode}})**\n- Perihal: {{judul}}\n- OPD Tujuan: {{opd}}\n- Status Terkini: **{{status}}**\n- Pembaruan Terakhir: {{updated_at}}\n- Catatan Petugas: {{catatan}}'
      );
    }
    if (dukcapil) {
      insertConnector.run(
        crypto.randomUUID(),
        'agent-dukcapil-sleman',
        'Cek Antrean Loket Dukcapil Sleman',
        'Mengambil data live estimasi antrean loket pelayanan Dukcapil Sleman (KTP-el, Kartu Keluarga, Akta Kelahiran, dan IKD).',
        `${baseUrl}/api/mock-opd/antrean-dukcapil`,
        'antrean, antrian, loket dukcapil, nomor antrean, ramai tidak',
        '',
        '**Pantauan Antrean Live Dukcapil Sleman ({{tanggal}})**\n- Loket KTP-el: Nomor **{{loket_ktp}}** (Estimasi tunggu {{estimasi_ktp}})\n- Loket Kartu Keluarga: Nomor **{{loket_kk}}** (Estimasi tunggu {{estimasi_kk}})\n- Loket Akta & IKD: Nomor **{{loket_akta}}**\n- Status Pelayanan: {{status_layanan}}'
      );
    }
    if (wisata) {
      insertConnector.run(
        crypto.randomUUID(),
        'agent-pariwisata-sleman',
        'Info Kondisi & Cuaca Wisata Sleman',
        'Mengambil informasi live kondisi cuaca, status kunjungan Kaliurang/Merapi, dan tingkat keramaian destinasi utama Kabupaten Sleman.',
        `${baseUrl}/api/mock-opd/cuaca-wisata`,
        'cuaca wisata, kondisi kaliurang, kondisi merapi, keramaian wisata, buka tidak hari ini',
        '',
        '**Info Kondisi Wisata Sleman Hari Ini ({{updated_at}})**\n- Kawasan Kaliurang & Merapi: {{kaliurang}}\n- Candi Prambanan: {{prambanan}}\n- Taman Tebing Breksi: {{breksi}}\n- Rekomendasi Dinas Pariwisata: {{rekomendasi}}'
      );
    }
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
