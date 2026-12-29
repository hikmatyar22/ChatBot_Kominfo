const express = require('express');
const crypto = require('crypto');
const dns = require('node:dns').promises;
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { encryptPassword, decryptPassword } = require('../passwordVault');
const {
  requireAuth,
  requireSuperAdmin,
  normalizeRole,
  validatePasswordComplexity,
} = require('../auth');

const router = express.Router();

router.use(requireAuth, requireSuperAdmin);

const JUNK_USERNAMES = new Set([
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

async function validateAdminEmail(rawUsername) {
  const username = String(rawUsername || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '');
  if (!username) {
    return { ok: false, error: 'Username pengelola wajib diisi.' };
  }
  if (username.includes('@')) {
    return {
      ok: false,
      error: 'Cukup gunakan username tanpa alamat email (contoh: admin_dukcapil).',
    };
  }
  if (username.length < 4 || username.length > 30) {
    return {
      ok: false,
      error: 'Username harus terdiri dari 4 sampai 30 karakter.',
    };
  }
  if (!/^[a-z0-9._-]+$/.test(username)) {
    return {
      ok: false,
      error: 'Username hanya boleh berisi huruf kecil, angka, titik (.), garis bawah (_), atau tanda hubung (-).',
    };
  }
  if (/^[._-]|[._-]$/.test(username) || /[._-]{2,}/.test(username)) {
    return {
      ok: false,
      error: 'Username tidak boleh diawali/diakhiri simbol atau memiliki simbol beruntun.',
    };
  }
  const normalized = username.replace(/[._-]/g, '');
  if (!/[a-z]/.test(normalized) || /^([a-z0-9])\1+$/.test(normalized) || JUNK_USERNAMES.has(normalized)) {
    return {
      ok: false,
      error: 'Gunakan username resmi yang jelas (contoh: admin_dukcapil), bukan teks asal.',
    };
  }

  return { ok: true, email: username, username };
}

function serializeUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    current_password: decryptPassword(row.password_enc),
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
      `SELECT u.id, u.name, u.email, u.password_enc, u.role, u.unit, u.assigned_agent_id, u.is_active, u.created_at,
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
      `SELECT u.id, u.name, u.email, u.password_enc, u.role, u.unit, u.assigned_agent_id, u.is_active, u.created_at,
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
    username,
    password,
    role = 'dinas_admin',
    unit = '',
    assigned_agent_id = null,
    is_active = true,
  } = req.body || {};

  const cleanName = String(name || '').trim();
  const emailCheck = await validateAdminEmail(username ?? email);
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
      error: `Username "${cleanEmail}" sudah terdaftar pada akun "${existingEmail.name}". Gunakan username lain.`,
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
  const enc = encryptPassword(cleanPass);
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active)
     VALUES (?, ?, ?, ?, ?, 'dinas_admin', ?, ?, ?)`
  ).run(
    id,
    cleanName,
    cleanEmail,
    hash,
    enc,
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
  const incomingIdent = body.username !== undefined ? body.username : body.email;
  if (incomingIdent !== undefined) {
    const emailCheck = await validateAdminEmail(incomingIdent);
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
        error: `Username "${nextEmail}" sudah digunakan oleh akun "${dup.name}".`,
      });
    }
  }

  let nextHash = existing.password_hash;
  let nextEnc = existing.password_enc || '';
  if (body.password !== undefined && String(body.password).length > 0) {
    const incomingPass = String(body.password);
    const sameAsExisting = bcrypt.compareSync(incomingPass, existing.password_hash);
    if (!sameAsExisting) {
      const pwCheck = validatePasswordComplexity(incomingPass, nextEmail);
      if (!pwCheck.ok) {
        return res.status(400).json({ error: pwCheck.error });
      }
      nextHash = bcrypt.hashSync(incomingPass, 10);
    }
    nextEnc = encryptPassword(incomingPass);
  }

  let finalAgentId = null;
  let fallbackUnit = existing.unit;
  if (nextRole === 'super_admin') {
    const portalSuper = db
      .prepare("SELECT id FROM agents WHERE agent_role = 'super' LIMIT 1")
      .get();
    finalAgentId = portalSuper?.id || existing.assigned_agent_id || null;
  } else if (nextRole === 'dinas_admin') {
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
     SET name = ?, email = ?, password_hash = ?, password_enc = ?, role = ?, unit = ?, assigned_agent_id = ?, is_active = ?
     WHERE id = ?`
  ).run(
    nextName,
    nextEmail,
    nextHash,
    nextEnc,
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
