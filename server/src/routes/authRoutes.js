const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { encryptPassword } = require('../passwordVault');
const {
  signToken,
  requireAuth,
  requireSuperAdmin,
  normalizeRole,
  getUserWithAgent,
  validatePasswordComplexity,
} = require('../auth');
const userRoutes = require('./userRoutes');

const router = express.Router();

// Brute-force login protection: max 5 failed attempts per 10 minutes per IP
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILS = Math.max(3, Number(process.env.SIDA_LOGIN_MAX_FAILS || 5));
const loginFails = new Map();

function getClientIp(req) {
  return (
    String(req.headers['x-forwarded-for'] || '')
      .split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function getLoginLockState(ip) {
  const now = Date.now();
  const recent = (loginFails.get(ip) || []).filter((ts) => ts > now - LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_MAX_FAILS) {
    const retrySec = Math.max(1, Math.ceil((recent[0] + LOGIN_WINDOW_MS - now) / 1000));
    return { locked: true, retrySec };
  }
  return { locked: false, retrySec: 0 };
}

function recordLoginFailure(ip) {
  const now = Date.now();
  const recent = (loginFails.get(ip) || []).filter((ts) => ts > now - LOGIN_WINDOW_MS);
  recent.push(now);
  loginFails.set(ip, recent);
}

router.post('/login', (req, res) => {
  const ip = getClientIp(req);
  const lock = getLoginLockState(ip);
  if (lock.locked) {
    const mins = Math.ceil(lock.retrySec / 60);
    res.setHeader('Retry-After', String(lock.retrySec));
    return res.status(429).json({
      error: `Terlalu banyak percobaan login gagal. Silakan coba lagi dalam ${mins} menit.`,
    });
  }

  const rawIdentifier = req.body?.username ?? req.body?.email;
  const { password } = req.body || {};
  if (!rawIdentifier || !password) {
    return res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
  }

  const cleanIdentifier = String(rawIdentifier).trim().toLowerCase().replace(/^@+/, '');
  const user = db
    .prepare(
      'SELECT id, name, email, password_hash, password_enc, role, unit, assigned_agent_id, is_active FROM users WHERE lower(email) = ?'
    )
    .get(cleanIdentifier);

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    recordLoginFailure(ip);
    return res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
  }

  if (!user.is_active) {
    return res.status(403).json({
      error: 'Akun admin Anda sedang dinonaktifkan oleh Super Admin Diskominfo.',
    });
  }

  // Ensure encrypted copy exists so user can view their own password in account settings
  if (!user.password_enc) {
    db.prepare('UPDATE users SET password_enc = ? WHERE id = ?').run(
      encryptPassword(String(password)),
      user.id
    );
  }

  loginFails.delete(ip);
  const fullUser = getUserWithAgent(user.id) || {
    id: user.id,
    name: user.name,
    email: user.email,
    role: normalizeRole(user.role),
    unit: user.unit,
    assigned_agent_id: user.assigned_agent_id || null,
    assigned_agent_name: null,
    assigned_agent_opd: null,
    assigned_agent_slug: null,
    is_active: true,
  };
  const token = signToken(fullUser);
  return res.json({
    token,
    user: fullUser,
  });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.put('/me', requireAuth, requireSuperAdmin, async (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
  }

  const body = req.body || {};
  const nextName = body.name !== undefined ? String(body.name).trim() : existing.name;
  if (nextName.length < 3) {
    return res.status(400).json({ error: 'Nama pengelola minimal 3 karakter.' });
  }

  let nextEmail = existing.email.toLowerCase();
  const incomingIdent = body.username !== undefined ? body.username : body.email;
  if (incomingIdent !== undefined) {
    const emailCheck = await userRoutes.validateAdminEmail(incomingIdent);
    if (!emailCheck.ok) {
      return res.status(400).json({ error: emailCheck.error });
    }
    nextEmail = emailCheck.email;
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

  const nextUnit =
    body.unit !== undefined ? String(body.unit).trim() || existing.unit : existing.unit;

  db.prepare(
    `UPDATE users SET name = ?, email = ?, password_hash = ?, password_enc = ?, unit = ? WHERE id = ?`
  ).run(nextName, nextEmail, nextHash, nextEnc, nextUnit, existing.id);

  const updated = getUserWithAgent(existing.id);
  return res.json({ user: updated });
});

router.post('/change-password', requireAuth, requireSuperAdmin, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res
      .status(400)
      .json({ error: 'Kata sandi saat ini dan kata sandi baru wajib diisi.' });
  }
  const cleanNew = String(newPassword);
  const pwCheck = validatePasswordComplexity(cleanNew, req.user?.email);
  if (!pwCheck.ok) {
    return res.status(400).json({ error: pwCheck.error });
  }
  if (cleanNew === String(currentPassword)) {
    return res
      .status(400)
      .json({ error: 'Kata sandi baru tidak boleh sama dengan kata sandi lama.' });
  }

  const user = db
    .prepare('SELECT id, password_hash FROM users WHERE id = ?')
    .get(req.user.id);

  if (!user || !bcrypt.compareSync(String(currentPassword), user.password_hash)) {
    return res.status(401).json({ error: 'Kata sandi saat ini tidak sesuai.' });
  }

  const nextHash = bcrypt.hashSync(cleanNew, 10);
  const nextEnc = encryptPassword(cleanNew);
  db.prepare('UPDATE users SET password_hash = ?, password_enc = ? WHERE id = ?').run(
    nextHash,
    nextEnc,
    user.id
  );

  return res.json({ ok: true, message: 'Kata sandi admin berhasil diperbarui.' });
});

module.exports = router;
