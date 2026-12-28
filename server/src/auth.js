const jwt = require('jsonwebtoken');

const JWT_SECRET =
  process.env.SIDA_JWT_SECRET ||
  process.env.JWT_SECRET ||
  'sida-diskominfo-sleman-local-secret-2026';

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      unit: user.unit,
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

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Token tidak valid atau sudah kedaluwarsa.' });
  }
}

module.exports = {
  signToken,
  requireAuth,
};
