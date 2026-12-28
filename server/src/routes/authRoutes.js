const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { signToken, requireAuth } = require('../auth');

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

  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
  }

  const user = db
    .prepare('SELECT id, name, email, password_hash, role, unit FROM users WHERE email = ?')
    .get(String(email).trim().toLowerCase());

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    recordLoginFailure(ip);
    return res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
  }

  loginFails.delete(ip);
  const token = signToken(user);
  return res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      unit: user.unit,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res
      .status(400)
      .json({ error: 'Kata sandi saat ini dan kata sandi baru wajib diisi.' });
  }
  const cleanNew = String(newPassword);
  if (cleanNew.length < 6) {
    return res
      .status(400)
      .json({ error: 'Kata sandi baru minimal 6 karakter.' });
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
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    nextHash,
    user.id
  );

  return res.json({ ok: true, message: 'Kata sandi admin berhasil diperbarui.' });
});

module.exports = router;
