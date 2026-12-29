import React, { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  User as UserIcon,
  Lock,
} from 'lucide-react';
import { apiRequest, setToken } from '../api';
import type { User } from '../types';

interface LoginPageProps {
  onSuccess: (user: User) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    password?: string;
  }>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const nextErrors: { username?: string; password?: string } = {};

    const cleanUser = username.trim().replace(/^@+/, '');
    if (!cleanUser) {
      nextErrors.username = 'Username wajib diisi.';
    } else if (cleanUser.length < 4) {
      nextErrors.username = 'Username minimal 4 karakter.';
    }
    if (!password) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username: cleanUser, password }),
        }
      );
      setToken(res.token);
      onSuccess(res.user);
    } catch (err: any) {
      setError(err.message || 'Username atau kata sandi tidak sesuai.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#E7EEF6] flex flex-col">
      {/* Official Pemkab Sleman Top Gold Stripe */}
      <div className="h-[4px] w-full sleman-gold-stripe shrink-0" />

      <div className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-[420px] space-y-5">
          {/* Official Production Login Card */}
          <div className="bg-white rounded-2xl border border-[#CBD7E6] shadow-[0_14px_36px_rgba(10,60,117,0.14)] overflow-hidden">
            {/* Institutional Navy Masthead (Centered & Symmetrical) */}
            <div className="bg-gradient-to-r from-[#072B56] via-[#0A3C75] to-[#124C8E] text-white">
              <div className="px-6 py-6 flex items-center justify-center gap-4">
                <div className="w-[54px] h-[54px] rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src="/logo-sleman.jpg"
                    alt="Lambang Pemerintah Kabupaten Sleman"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="h-11 w-px bg-white/20 shrink-0" />
                <div className="font-extrabold text-[13px] uppercase tracking-[0.05em] leading-[1.32] text-white text-left">
                  <div>DINAS KOMUNIKASI</div>
                  <div>DAN INFORMATIKA</div>
                  <div>KABUPATEN SLEMAN</div>
                </div>
              </div>
              <div className="h-[3px] w-full bg-gradient-to-r from-[#D4A64A] via-[#E6C574] to-[#D4A64A]/60" />
            </div>

            {/* Form Body */}
            <div className="px-6 py-7 sm:px-7">
              <div className="mb-6 text-center">
                <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
                  Masuk ke Panel Pengelola
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Gunakan akun resmi pengelola layanan chatbot Pemerintah Kabupaten Sleman.
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Username
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (error) setError('');
                        if (fieldErrors.username) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            username: undefined,
                          }));
                        }
                      }}
                      autoComplete="username"
                      autoFocus
                      className={`w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border outline-none transition-colors ${
                        fieldErrors.username
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                          : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                      }`}
                      placeholder="Masukkan username"
                    />
                  </div>
                  {fieldErrors.username && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.username}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError('');
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            password: undefined,
                          }));
                        }
                      }}
                      autoComplete="current-password"
                      className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border outline-none transition-colors ${
                        fieldErrors.password
                          ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/15'
                          : 'border-slate-300 focus:border-[#0A3C75] focus:ring-2 focus:ring-[#0A3C75]/15'
                      }`}
                      placeholder="Masukkan kata sandi"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword
                          ? 'Sembunyikan kata sandi'
                          : 'Lihat kata sandi'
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
                  {fieldErrors.password && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {fieldErrors.password}
                    </p>
                  )}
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

              <p className="mt-5 pt-4 border-t border-slate-100 text-[11px] text-slate-500 text-center leading-relaxed">
                Lupa kata sandi atau memerlukan akses akun OPD? Hubungi{' '}
                <span className="font-semibold text-slate-700">
                  Super Admin Diskominfo Kab. Sleman
                </span>
                .
              </p>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-500">
            &copy; {new Date().getFullYear()} Dinas Komunikasi dan Informatika Kabupaten Sleman •{' '}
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
