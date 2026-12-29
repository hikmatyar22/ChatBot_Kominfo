const express = require('express');
const crypto = require('crypto');
const dns = require('node:dns').promises;
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const {
  requireAuth,
  requireSuperAdmin,
  normalizeRole,
  validatePasswordComplexity,
} = require('../auth');

const router = express.Router();

router.use(requireAuth, requireSuperAdmin);

const JUNK_LOCAL_PARTS = new Set([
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

const BLOCKED_DOMAINS = new Set([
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

const TRUSTED_FALLBACK_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'slemankab.go.id',
  'kominfo.go.id',
  'yahoo.com',
  'yahoo.co.id',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
]);

async function hasActiveMailServer(domain) {
  if (BLOCKED_DOMAINS.has(domain)) return { ok: false, reason: 'blocked' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => {
        ctrl.signal.addEventListener('abort', () => reject(new Error('DNS_TIMEOUT')));
      }),
    ]);
    return Array.isArray(records) && records.length > 0
      ? { ok: true }
      : { ok: false, reason: 'no_mx' };
  } catch (err) {
    if (err?.code === 'ENOTFOUND' || err?.code === 'ENODATA' || err?.code === 'NXDOMAIN') {
      return { ok: false, reason: 'no_mx' };
    }
    return TRUSTED_FALLBACK_DOMAINS.has(domain) || domain.endsWith('.slemankab.go.id')
      ? { ok: true }
      : { ok: false, reason: 'dns_unverified' };
  } finally {
    clearTimeout(timer);
  }
}

async function validateAdminEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) {
    return { ok: false, error: 'Email admin wajib diisi.' };
  }
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, error: 'Format email admin tidak valid.' };
  }
  const [local, domain] = parts;

  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || domain.includes('..') || domain.startsWith('-')) {
    return { ok: false, error: `Format domain email "@${domain}" tidak valid.` };
  }

  if (BLOCKED_DOMAINS.has(domain)) {
    return {
      ok: false,
      error: `Domain "@${domain}" tidak valid atau tidak diizinkan (gunakan penyedia email aktif seperti @gmail.com).`,
    };
  }

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (local.length < 6 || local.length > 30) {
      return {
        ok: false,
        error: 'Username @gmail.com harus terdiri dari 6 sampai 30 karakter.',
      };
    }
    if (!/^[a-z0-9.]+$/.test(local)) {
      return {
        ok: false,
        error: 'Username @gmail.com hanya boleh berisi huruf kecil, angka, dan titik (.).',
      };
    }
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return {
        ok: false,
        error: 'Username @gmail.com tidak boleh diawali/diakhiri titik atau memiliki titik ganda (..).',
      };
    }
    const normalizedGmailLocal = local.replace(/\./g, '');
    if (
      !/[a-z]/.test(normalizedGmailLocal) ||
      /^([a-z0-9])\1+$/.test(normalizedGmailLocal) ||
      JUNK_LOCAL_PARTS.has(normalizedGmailLocal)
    ) {
      return {
        ok: false,
        error: 'Gunakan alamat Gmail yang valid dan asli, bukan email dummy/asal-asalan.',
      };
    }
  } else {
    if (local.length < 3 || local.length > 64) {
      return {
        ok: false,
        error: 'Username email minimal 3 karakter sebelum tanda @.',
      };
    }
    if (!/^[a-z0-9._-]+$/.test(local) || /^[._-]|[._-]$/.test(local) || /[._-]{2,}/.test(local)) {
      return {
        ok: false,
        error: 'Format username email tidak valid.',
      };
    }
    const normalizedLocal = local.replace(/[._-]/g, '');
    if (
      !/[a-z]/.test(normalizedLocal) ||
      /^([a-z0-9])\1+$/.test(normalizedLocal) ||
      JUNK_LOCAL_PARTS.has(normalizedLocal)
    ) {
      return {
        ok: false,
        error: 'Gunakan alamat email yang valid dan asli, bukan email dummy/asal-asalan.',
      };
    }
  }

  const mxCheck = await hasActiveMailServer(domain);
  if (!mxCheck.ok) {
    return {
      ok: false,
      error: `Domain "@${domain}" tidak ditemukan atau tidak memiliki server email aktif (MX record).`,
    };
  }

  return { ok: true, email };
}

function serializeUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: normalizeRole(row.role),
    unit: row.unit,
    assigned_agent_id: row.assigned_agent_id || null,
    assigned_agent_name: row.assigned_agent_name || null,
    assigned_agent_opd: row.assigned_agent_opd || null,
    assigned_agent_slug: row.assigned_agent_slug || null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

function getUserRowById(id) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.unit, u.assigned_agent_id, u.is_active, u.created_at,
              a.name AS assigned_agent_name, a.opd_name AS assigned_agent_opd, a.slug AS assigned_agent_slug
       FROM users u
       LEFT JOIN agents a ON a.id = u.assigned_agent_id
       WHERE u.id = ?`
    )
    .get(id);
}

router.get('/', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.unit, u.assigned_agent_id, u.is_active, u.created_at,
              a.name AS assigned_agent_name, a.opd_name AS assigned_agent_opd, a.slug AS assigned_agent_slug
       FROM users u
       LEFT JOIN agents a ON a.id = u.assigned_agent_id
       ORDER BY CASE WHEN u.role IN ('super_admin', 'admin') THEN 0 ELSE 1 END, u.created_at ASC`
    )
    .all();
  return res.json({ users: rows.map(serializeUserRow) });
});

router.post('/', async (req, res) => {
  const {
    name,
    email,
    password,
    role = 'dinas_admin',
    unit = '',
    assigned_agent_id = null,
    is_active = true,
  } = req.body || {};

  const cleanName = String(name || '').trim();
  const emailCheck = await validateAdminEmail(email);
  const cleanPass = String(password || '');

  if (role && role !== 'dinas_admin') {
    return res.status(403).json({
      error:
        'Super Admin tidak dapat membuat akun Super Admin baru. Anda hanya dapat membuat akun Admin Dinas (bawahan).',
    });
  }

  if (!cleanName) {
    return res.status(400).json({ error: 'Nama lengkap admin wajib diisi.' });
  }
  if (!emailCheck.ok) {
    return res.status(400).json({ error: emailCheck.error });
  }
  const cleanEmail = emailCheck.email;
  const pwCheck = validatePasswordComplexity(cleanPass, cleanEmail);
  if (!pwCheck.ok) {
    return res.status(400).json({ error: pwCheck.error });
  }

  const existingEmail = db
    .prepare('SELECT id, name FROM users WHERE lower(email) = ?')
    .get(cleanEmail);
  if (existingEmail) {
    return res.status(409).json({
      error: `Email "${cleanEmail}" sudah terdaftar pada akun "${existingEmail.name}". Gunakan email lain.`,
    });
  }

  if (!assigned_agent_id) {
    return res.status(400).json({
      error: 'Admin Dinas wajib ditugaskan ke salah satu Chatbot OPD.',
    });
  }
  const agent = db
    .prepare('SELECT id, opd_name, agent_role FROM agents WHERE id = ?')
    .get(String(assigned_agent_id));
  if (!agent) {
    return res.status(400).json({ error: 'Chatbot OPD yang dipilih tidak ditemukan.' });
  }
  if (agent.agent_role === 'super') {
    return res.status(400).json({
      error: 'Admin Dinas hanya dapat ditugaskan ke Chatbot OPD, bukan Super Agent Portal Utama.',
    });
  }
  const finalAgentId = agent.id;
  const defaultUnit = agent.opd_name || 'Diskominfo Kabupaten Sleman';

  const id = crypto.randomUUID();
  const hash = bcrypt.hashSync(cleanPass, 10);
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, unit, assigned_agent_id, is_active)
     VALUES (?, ?, ?, ?, 'dinas_admin', ?, ?, ?)`
  ).run(
    id,
    cleanName,
    cleanEmail,
    hash,
    String(unit || '').trim() || defaultUnit,
    finalAgentId,
    is_active ? 1 : 0
  );

  return res.status(201).json({ user: serializeUserRow(getUserRowById(id)) });
});

router.put('/:id', async (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
  }

  const body = req.body || {};
  const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
  let nextEmail = existing.email.toLowerCase();
  if (body.email !== undefined) {
    const emailCheck = await validateAdminEmail(body.email);
    if (!emailCheck.ok) {
      return res.status(400).json({ error: emailCheck.error });
    }
    nextEmail = emailCheck.email;
  }
  const existingRole = normalizeRole(existing.role);
  if (body.role !== undefined && body.role !== existingRole) {
    if (body.role === 'super_admin') {
      return res.status(403).json({
        error: 'Tidak diizinkan menaikkan atau mengubah peran akun menjadi Super Admin.',
      });
    }
    if (existing.id === req.user.id) {
      return res.status(400).json({ error: 'Anda tidak dapat menurunkan role akun Anda sendiri.' });
    }
  }
  const nextRole = existingRole;

  if (!nextName) {
    return res.status(400).json({ error: 'Nama lengkap admin tidak boleh kosong.' });
  }

  const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : Boolean(existing.is_active);
  if (existing.id === req.user.id && !nextActive) {
    return res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
  }

  if (nextEmail !== existing.email.toLowerCase()) {
    const dup = db
      .prepare('SELECT id, name FROM users WHERE lower(email) = ? AND id != ?')
      .get(nextEmail, existing.id);
    if (dup) {
      return res.status(409).json({
        error: `Email "${nextEmail}" sudah digunakan oleh akun "${dup.name}".`,
      });
    }
  }

  let nextHash = existing.password_hash;
  if (body.password !== undefined && String(body.password).length > 0) {
    const pwCheck = validatePasswordComplexity(String(body.password), nextEmail);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.error });
    }
    nextHash = bcrypt.hashSync(String(body.password), 10);
  }

  let finalAgentId = null;
  let fallbackUnit = existing.unit;
  if (nextRole === 'dinas_admin') {
    const requestedAgentId =
      body.assigned_agent_id !== undefined ? body.assigned_agent_id : existing.assigned_agent_id;
    if (!requestedAgentId) {
      return res.status(400).json({
        error: 'Admin Dinas wajib ditugaskan ke salah satu Chatbot OPD.',
      });
    }
    const agent = db
      .prepare('SELECT id, opd_name, agent_role FROM agents WHERE id = ?')
      .get(String(requestedAgentId));
    if (!agent) {
      return res.status(400).json({ error: 'Chatbot OPD yang dipilih tidak ditemukan.' });
    }
    if (agent.agent_role === 'super') {
      return res.status(400).json({
        error: 'Admin Dinas hanya dapat ditugaskan ke Chatbot OPD, bukan Super Agent Portal Utama.',
      });
    }
    finalAgentId = agent.id;
    if (!fallbackUnit) fallbackUnit = agent.opd_name;
  }

  const nextUnit =
    body.unit !== undefined ? String(body.unit).trim() || fallbackUnit : fallbackUnit;

  db.prepare(
    `UPDATE users
     SET name = ?, email = ?, password_hash = ?, role = ?, unit = ?, assigned_agent_id = ?, is_active = ?
     WHERE id = ?`
  ).run(
    nextName,
    nextEmail,
    nextHash,
    nextRole,
    nextUnit,
    finalAgentId,
    nextActive ? 1 : 0,
    existing.id
  );

  return res.json({ user: serializeUserRow(getUserRowById(existing.id)) });
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
  }
  if (existing.id === req.user.id) {
    return res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang login.' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
  return res.json({ deleted: true });
});

router.validateAdminEmail = validateAdminEmail;
module.exports = router;
