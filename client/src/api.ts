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
