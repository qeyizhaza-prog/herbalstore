import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { CustomerUser } from '../types/herbal.ts';

interface CustomerAuthPageProps {
  redirectReason?: string | null;
  onAuthSuccess: (customer: CustomerUser) => void;
  onBackHome: () => void;
}

export function CustomerAuthPage({
  redirectReason,
  onAuthSuccess,
  onBackHome,
}: CustomerAuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, phone: phone.trim() || undefined };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { customer?: CustomerUser; error?: string };
      if (!res.ok || !data.customer) {
        setError(data.error || 'Gagal memproses autentikasi. Silakan coba lagi.');
        return;
      }

      onAuthSuccess(data.customer);
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemoAccount = () => {
    setMode('login');
    setEmail('siti.rahma@herbalstore.id');
    setPassword('herbal123');
    setError(null);
  };

  return (
    <main className="flex-1 py-10 sm:py-16 px-4 sm:px-6 bg-gradient-to-b from-herbal-50/60 via-surface-base to-surface-base">
      <div className="max-w-md mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-herbal-700 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Katalog HerbalStore
        </button>

        {redirectReason && (
          <div className="mb-5 rounded-2xl bg-herbal-50 border border-herbal-200 px-4 py-3.5 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-herbal-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="text-xs sm:text-sm text-herbal-900 leading-relaxed">
              <p className="font-semibold text-herbal-800">Akses AI Thabib Assistant</p>
              <p className="text-herbal-700 mt-0.5">{redirectReason}</p>
            </div>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-surface-border shadow-xl shadow-herbal-900/5 overflow-hidden">
          <div className="px-6 pt-7 pb-5 border-b border-slate-100">
            <h1 className="text-xl sm:text-2xl font-bold text-herbal-dark tracking-tight">
              {mode === 'login' ? 'Masuk ke HerbalStore' : 'Daftar Akun Customer'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login'
                ? 'Masuk untuk mengakses konsultasi AI Thabib Assistant dan pengalaman belanja personal.'
                : 'Buat akun gratis untuk berkonsultasi keluhan dengan AI Thabib Assistant.'}
            </p>

            <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-sm font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'login'
                    ? 'bg-white text-herbal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'register'
                    ? 'bg-white text-herbal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Daftar Baru
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 font-medium"
              >
                {error}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nama Lengkap
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Ahmad Fauzi"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-phone"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nomor WhatsApp <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-herbal-600"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-herbal-600 hover:bg-herbal-700 disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-herbal-600/20 transition-all flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'login' ? 'Masuk Sekarang' : 'Daftar & Mulai Konsultasi'}
            </button>

            {mode === 'login' && (
              <div className="pt-3 border-t border-slate-100">
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    <p className="font-semibold text-slate-800">Ingin mencoba cepat?</p>
                    <p className="text-slate-500 mt-0.5">
                      Akun demo: <span className="font-mono">siti.rahma@herbalstore.id</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleFillDemoAccount}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-herbal-200 text-herbal-700 hover:bg-herbal-50 text-xs font-semibold transition-colors"
                  >
                    Isi Demo
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
              <ShieldCheck className="w-4 h-4 text-herbal-600 shrink-0" />
              <span>
                Sesi akun dilindungi cookie HttpOnly & kuota konsultasi 5 pesan/12 jam diverifikasi
                di server.
              </span>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
