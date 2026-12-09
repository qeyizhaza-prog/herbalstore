import { createClient } from '@supabase/supabase-js';
import { ArrowLeft, CheckCircle2, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomerUser } from '../types/herbal.ts';

interface CustomerAuthPageProps {
  redirectReason?: string | null;
  openChatAfterLogin?: boolean;
  onAuthSuccess: (customer: CustomerUser) => void;
  onBackHome: () => void;
}

interface AuthConfig {
  googleClientId: string | null;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              width?: number;
              locale?: string;
            }
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

export const OPEN_CHAT_AFTER_OAUTH_KEY = 'herbalstore_open_chat_after_oauth';

function GoogleLogoSvg({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function CustomerAuthPage({
  redirectReason,
  openChatAfterLogin = false,
  onAuthSuccess,
  onBackHome,
}: CustomerAuthPageProps) {
  const [config, setConfig] = useState<AuthConfig>({
    googleClientId: null,
    supabaseUrl: null,
    supabaseAnonKey: null,
  });
  const [configLoaded, setConfigLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      setError(null);
      setLoading(true);
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ credential }),
        });
        const data = (await res.json()) as { customer?: CustomerUser; error?: string };
        if (!res.ok || !data.customer) {
          setError(data.error || 'Gagal masuk dengan akun Google.');
          return;
        }
        onAuthSuccess(data.customer);
      } catch {
        setError('Tidak dapat terhubung ke server. Pastikan server aplikasi sedang berjalan.');
      } finally {
        setLoading(false);
      }
    },
    [onAuthSuccess]
  );

  // Fetch public auth configuration from backend
  useEffect(() => {
    let active = true;
    fetch('/api/auth/config')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP_${res.status}`);
        }
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          throw new Error('NON_JSON');
        }
        return (await res.json()) as Partial<AuthConfig>;
      })
      .then((data) => {
        if (!active) return;
        setConfig({
          googleClientId: data?.googleClientId || null,
          supabaseUrl: data?.supabaseUrl || null,
          supabaseAnonKey: data?.supabaseAnonKey || null,
        });
        setConfigLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setConfigLoaded(true);
        setError(
          'Server API belum merespons. Pastikan deployment backend aktif lalu muat ulang halaman.'
        );
      });
    return () => {
      active = false;
    };
  }, []);

  // Load Google Identity Services (One-Tap + Official Google Account Chooser) when GOOGLE_CLIENT_ID is set
  useEffect(() => {
    if (!configLoaded || !config.googleClientId) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id || !config.googleClientId) return;
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        callback: (response) => {
          if (response.credential) {
            handleGoogleCredential(response.credential);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true,
      });

      if (googleBtnRef.current) {
        googleBtnRef.current.innerHTML = '';
        const btnWidth = Math.min(320, Math.max(240, window.innerWidth - 96));
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: btnWidth,
          locale: 'id',
        });
      }

      // Trigger Google One-Tap to display Gmail accounts signed in on the device
      window.google.accounts.id.prompt();
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return;
    }

    const existingScript = document.getElementById('google-gsi-client');
    if (existingScript) {
      existingScript.addEventListener('load', initGoogle);
      return () => existingScript.removeEventListener('load', initGoogle);
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
  }, [configLoaded, config.googleClientId, handleGoogleCredential]);

  const handleSupabaseGoogleSignIn = async () => {
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      setError(
        'Login Google belum dikonfigurasi. Isi GOOGLE_CLIENT_ID di file .env atau aktifkan Google Provider di Supabase.'
      );
      return;
    }

    setError(null);
    setLoading(true);
    try {
      if (openChatAfterLogin) {
        sessionStorage.setItem(OPEN_CHAT_AFTER_OAUTH_KEY, '1');
      }
      const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (oauthError) {
        const msg = oauthError.message || '';
        if (msg.toLowerCase().includes('provider is not enabled')) {
          setError(
            'Provider Google belum diaktifkan di Supabase Dashboard (Authentication > Providers > Google). Aktifkan terlebih dahulu atau tambahkan GOOGLE_CLIENT_ID di file .env.'
          );
        } else {
          setError(msg || 'Gagal membuka pemilih akun Google.');
        }
        setLoading(false);
      }
    } catch {
      setError('Gagal menghubungkan ke layanan login Google. Periksa koneksi internet Anda.');
      setLoading(false);
    }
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
          <div className="px-6 pt-7 pb-5 border-b border-slate-100 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto mb-3.5 shadow-2xs">
              <GoogleLogoSvg className="w-6 h-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-herbal-dark tracking-tight">
              Masuk dengan Google
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Pilih akun Gmail yang tersedia di perangkat Anda untuk melanjutkan.
            </p>
          </div>

          <div className="p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 font-medium leading-relaxed"
              >
                {error}
              </div>
            )}

            {!configLoaded ? (
              <div className="py-6 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
                <Loader2 className="w-5 h-5 animate-spin text-herbal-600" />
                <span>Menyiapkan akses akun Google...</span>
              </div>
            ) : config.googleClientId ? (
              <div className="flex flex-col items-center justify-center py-2">
                {loading ? (
                  <div className="flex items-center gap-2 text-sm text-herbal-700 font-medium py-3">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memverifikasi akun Google Anda...</span>
                  </div>
                ) : (
                  <div
                    ref={googleBtnRef}
                    className="min-h-[44px] flex items-center justify-center"
                  />
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleSupabaseGoogleSignIn}
                className="w-full py-3.5 px-4 rounded-full bg-white hover:bg-slate-50 active:scale-[0.99] border border-slate-300 shadow-xs transition-all flex items-center justify-center gap-3 text-sm font-semibold text-slate-800 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-herbal-600" />
                    <span>Membuka daftar akun Google...</span>
                  </>
                ) : (
                  <>
                    <GoogleLogoSvg className="w-5 h-5" />
                    <span>Lanjutkan dengan Google</span>
                  </>
                )}
              </button>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-herbal-600 shrink-0" />
                <span>Otomatis masuk ke konsultasi AI Thabib Assistant (5 pesan / 12 jam).</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <ShieldCheck className="w-4 h-4 text-herbal-600 shrink-0" />
                <span>Sesi dilindungi cookie HttpOnly &amp; kuota diverifikasi di server.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
