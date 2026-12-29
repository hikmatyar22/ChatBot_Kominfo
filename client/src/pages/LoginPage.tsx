import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { apiRequest, setToken } from '../api';
import type { User } from '../types';

interface LoginPageProps {
  onSuccess: (user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const isLocalHost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  const [email, setEmail] = useState(
    isLocalHost ? 'superadmin.kominfo.sleman@gmail.com' : ''
  );
  const [password, setPassword] = useState(isLocalHost ? 'Kominfo@2026' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      setToken(res.token);
      onSuccess(res.user);
    } catch (err: any) {
      setError(err.message || 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#E7EEF6] flex flex-col">
      {/* Crisp Single-Color Institutional Top Stripe */}
      <div className="h-[4px] w-full sleman-gold-stripe shrink-0" />

      <div className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-[400px] space-y-5">
          {/* Clean Centered Single Card */}
          <div className="bg-white rounded-xl border border-[#CBD7E6] border-t-4 border-t-[#0A3C75] shadow-[0_12px_32px_rgba(10,60,117,0.12)] px-7 py-8">
            {/* Official Logo & Title */}
            <div className="text-center mb-6">
              <div className="w-16 h-[72px] mx-auto mb-3.5 flex items-center justify-center">
                <img
                  src="/logo-sleman.jpg"
                  alt="Lambang Pemerintah Kabupaten Sleman"
                  className="w-full h-full object-contain"
                />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                SIDA <span className="text-[#0A3C75]">Sleman</span>
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Portal Administrasi Chatbot • Diskominfo Kab. Sleman
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Administrator
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                  placeholder="nama.admin@gmail.com"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15 outline-none"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0A3C75] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl sleman-btn-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-2"
              >
                <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {isLocalHost && (
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-center text-[11px] text-slate-500">
                <div>Akun demo lokal (kata sandi: <code className="font-semibold text-[#0A3C75]">Kominfo@2026</code>):</div>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('superadmin.kominfo.sleman@gmail.com');
                      setPassword('Kominfo@2026');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#EEF4FB] hover:bg-[#DDE9F7] text-[#0A3C75] font-semibold cursor-pointer"
                  >
                    Super Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('admin.diskominfo.sleman@gmail.com');
                      setPassword('Kominfo@2026');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Admin Kominfo
                  </button>
                </div>
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-400">
            &copy; {new Date().getFullYear()} Pemerintah Kabupaten Sleman •{' '}
            <a
              href="https://slemankab.go.id/"
              target="_blank"
              rel="noreferrer"
              className="text-[#0A3C75] font-semibold hover:underline"
            >
              slemankab.go.id
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};
