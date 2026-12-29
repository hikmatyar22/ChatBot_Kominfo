const TOKEN_KEY = 'sida_auth_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 401) {
      setToken(null);
    }
    throw new Error(data.error || `Permintaan gagal (HTTP ${res.status})`);
  }

  return data as T;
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

export function validatePasswordClient(rawPassword: string, email = ''): string | null {
  if (rawPassword.length < 8) {
    return 'Kata sandi minimal 8 karakter.';
  }
  if (rawPassword.length > 72) {
    return 'Kata sandi maksimal 72 karakter.';
  }
  if (/\s/.test(rawPassword)) {
    return 'Kata sandi tidak boleh mengandung spasi.';
  }
  if (
    !/[a-z]/.test(rawPassword) ||
    !/[A-Z]/.test(rawPassword) ||
    !/[0-9]/.test(rawPassword) ||
    !/[^A-Za-z0-9\s]/.test(rawPassword)
  ) {
    return 'Kata sandi wajib mengandung huruf besar, huruf kecil, angka, dan simbol (contoh: Kominfo@2026).';
  }
  const lowerPw = rawPassword.toLowerCase();
  if (WEAK_PASSWORDS.has(lowerPw)) {
    return 'Kata sandi terlalu mudah ditebak. Gunakan kombinasi yang lebih kuat.';
  }
  const local = email.split('@')[0]?.trim().toLowerCase() || '';
  const localParts = local.split(/[._-]+/).filter((p) => p.length >= 4);
  if ((local.length >= 4 && lowerPw.includes(local)) || localParts.some((p) => lowerPw.includes(p))) {
    return 'Kata sandi tidak boleh mengandung bagian dari email pengguna.';
  }
  return null;
}

const JUNK_EMAIL_LOCALS = new Set([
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

const BLOCKED_EMAIL_DOMAINS = new Set([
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

export function validateAdminEmailClient(rawEmail: string): string | null {
  const email = rawEmail.trim().toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return 'Format email admin tidak valid.';
  }
  const [local, domain] = parts;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || domain.includes('..') || domain.startsWith('-')) {
    return `Format domain email "@${domain}" tidak valid.`;
  }
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return `Domain "@${domain}" tidak valid atau tidak diizinkan (gunakan penyedia email aktif seperti @gmail.com).`;
  }
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (local.length < 6 || local.length > 30) {
      return 'Username @gmail.com harus 6 sampai 30 karakter.';
    }
    if (!/^[a-z0-9.]+$/.test(local)) {
      return 'Username @gmail.com hanya boleh huruf kecil, angka, dan titik (.).';
    }
    if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return 'Username @gmail.com tidak boleh diawali/diakhiri titik atau memiliki titik ganda.';
    }
    const norm = local.replace(/\./g, '');
    if (!/[a-z]/.test(norm) || /^([a-z0-9])\1+$/.test(norm) || JUNK_EMAIL_LOCALS.has(norm)) {
      return 'Gunakan alamat Gmail yang asli dan valid, bukan email asal-asalan.';
    }
  } else {
    if (local.length < 3 || local.length > 64) {
      return 'Username email minimal 3 karakter sebelum tanda @.';
    }
    if (!/^[a-z0-9._-]+$/.test(local) || /^[._-]|[._-]$/.test(local) || /[._-]{2,}/.test(local)) {
      return 'Format username email tidak valid.';
    }
    const norm = local.replace(/[._-]/g, '');
    if (!/[a-z]/.test(norm) || /^([a-z0-9])\1+$/.test(norm) || JUNK_EMAIL_LOCALS.has(norm)) {
      return 'Gunakan alamat email yang valid dan asli, bukan email dummy/asal-asalan.';
    }
  }
  return null;
}
