const jwt = require('jsonwebtoken');
const { db } = require('./db');
const { decryptPassword } = require('./passwordVault');

const JWT_SECRET =
  process.env.SIDA_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'sida-diskominfo-sleman-local-secret-2026';

function normalizeRole(role) {
  return role === 'super_admin' || role === 'admin' ? 'super_admin' : 'dinas_admin';
}

function getUserWithAgent(userId) {
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.password_enc, u.role, u.unit, u.assigned_agent_id, u.is_active,
              a.name AS assigned_agent_name, a.opd_name AS assigned_agent_opd, a.slug AS assigned_agent_slug
       FROM users u
       LEFT JOIN agents a ON a.id = u.assigned_agent_id
       WHERE u.id = ?`
    )
    .get(userId);
  if (!row) return null;
  const normalizedRole = normalizeRole(row.role);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    ...(normalizedRole === 'super_admin'
      ? { current_password: decryptPassword(row.password_enc) }
      : {}),
    role: normalizedRole,
    unit: row.unit,
    assigned_agent_id: row.assigned_agent_id || null,
    assigned_agent_name: row.assigned_agent_name || null,
    assigned_agent_opd: row.assigned_agent_opd || null,
    assigned_agent_slug: row.assigned_agent_slug || null,
    is_active: Boolean(row.is_active),
  };
}

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: normalizeRole(user.role),
      unit: user.unit,
      assigned_agent_id: user.assigned_agent_id || null,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Sesi login tidak ditemukan. Silakan masuk kembali.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Token tidak valid atau sudah kedaluwarsa.' });
  }

  const freshUser = getUserWithAgent(payload.id);
  if (!freshUser) {
    return res.status(401).json({ error: 'Akun admin tidak ditemukan. Silakan masuk kembali.' });
  }
  if (!freshUser.is_active) {
    return res.status(403).json({
      error: 'Akun admin Anda sedang dinonaktifkan oleh Super Admin Diskominfo.',
    });
  }

  req.user = freshUser;
  return next();
}

function requireSuperAdmin(req, res, next) {
  if (normalizeRole(req.user?.role) !== 'super_admin') {
    return res.status(403).json({
      error: 'Akses ditolak. Hanya Super Admin Diskominfo yang dapat melakukan tindakan ini.',
    });
  }
  return next();
}

function canAccessAgent(user, agentId) {
  if (!user) return false;
  if (normalizeRole(user.role) === 'super_admin') return true;
  return Boolean(user.assigned_agent_id && agentId && user.assigned_agent_id === agentId);
}

function requireAgentAccess(paramName = 'agentId') {
  return (req, res, next) => {
    const key = req.params[paramName];
    if (!key) {
      return res.status(400).json({ error: 'Parameter agent tidak valid.' });
    }
    const agent = db.prepare('SELECT * FROM agents WHERE id = ? OR slug = ?').get(key, key);
    if (!agent) {
      return res.status(404).json({ error: 'Chatbot OPD tidak ditemukan.' });
    }
    if (!canAccessAgent(req.user, agent.id)) {
      return res.status(403).json({
        error: 'Akses ditolak. Anda hanya dapat mengelola chatbot OPD yang ditugaskan ke akun Anda.',
      });
    }
    req.targetAgent = agent;
    return next();
  };
}

const WEAK_PASSWORDS = new Set([
  'admin123',
  'admin1234',
  'password',
  'password123',
  'qwerty123',
  '12345678',
  'slemankab',
  'diskominfo',
]);

function validatePasswordComplexity(rawPassword, email = '') {
  const pw = String(rawPassword ?? '');
  if (pw.length < 8) {
    return { ok: false, error: 'Kata sandi minimal 8 karakter.' };
  }
  if (pw.length > 72) {
    return { ok: false, error: 'Kata sandi maksimal 72 karakter.' };
  }
  if (/\s/.test(pw)) {
    return { ok: false, error: 'Kata sandi tidak boleh mengandung spasi.' };
  }
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9\s]/.test(pw)) {
    return {
      ok: false,
      error:
        'Kata sandi wajib mengandung kombinasi huruf besar, huruf kecil, angka, dan simbol (contoh: Kominfo@2026).',
    };
  }
  const lowerPw = pw.toLowerCase();
  if (WEAK_PASSWORDS.has(lowerPw)) {
    return { ok: false, error: 'Kata sandi terlalu mudah ditebak. Gunakan kombinasi yang lebih kuat.' };
  }
  const identLocal = String(email || '').split('@')[0].trim().toLowerCase();
  const identParts = identLocal.split(/[._-]+/).filter((p) => p.length >= 4);
  if ((identLocal.length >= 4 && lowerPw.includes(identLocal)) || identParts.some((p) => lowerPw.includes(p))) {
    return { ok: false, error: 'Kata sandi tidak boleh mengandung bagian dari username.' };
  }
  return { ok: true };
}

module.exports = {
  normalizeRole,
  getUserWithAgent,
  signToken,
  requireAuth,
  requireSuperAdmin,
  canAccessAgent,
  requireAgentAccess,
  validatePasswordComplexity,
};
