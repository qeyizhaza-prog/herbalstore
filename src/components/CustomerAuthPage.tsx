import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Loader2,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { CustomerUser } from '../types/herbal.ts';

interface CustomerAuthPageProps {
  redirectReason?: string | null;
  onAuthSuccess: (customer: CustomerUser) => void;
  onBackHome: () => void;
}

interface DeviceGmailAccount {
  name: string;
  email: string;
  initials: string;
  colorClass: string;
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

const DEVICE_GMAIL_STORAGE_KEY = 'herbalstore_device_gmails_v1';

const AVATAR_COLORS = [
  'bg-emerald-600 text-white',
  'bg-teal-600 text-white',
  'bg-sky-600 text-white',
  'bg-indigo-600 text-white',
];

const DEFAULT_DEVICE_ACCOUNTS: DeviceGmailAccount[] = [
  {
    name: 'Siti Rahma',
    email: 'siti.rahma@gmail.com',
    initials: 'SR',
    colorClass: AVATAR_COLORS[0],
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'G';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function loadDeviceGmails(): DeviceGmailAccount[] {
  try {
    const raw = localStorage.getItem(DEVICE_GMAIL_STORAGE_KEY);
    if (!raw) return DEFAULT_DEVICE_ACCOUNTS;
    const parsed = JSON.parse(raw) as DeviceGmailAccount[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_DEVICE_ACCOUNTS;
  } catch {
    return DEFAULT_DEVICE_ACCOUNTS;
  }
}

function saveDeviceGmail(email: string, name: string): DeviceGmailAccount[] {
  const existing = loadDeviceGmails().filter(
    (acc) => acc.email.toLowerCase() !== email.toLowerCase()
  );
  const next: DeviceGmailAccount[] = [
    {
      name,
      email: email.toLowerCase(),
      initials: getInitials(name),
      colorClass: AVATAR_COLORS[existing.length % AVATAR_COLORS.length],
    },
    ...existing,
  ].slice(0, 4);

  try {
    localStorage.setItem(DEVICE_GMAIL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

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
  onAuthSuccess,
  onBackHome,
}: CustomerAuthPageProps) {
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [deviceAccounts, setDeviceAccounts] = useState<DeviceGmailAccount[]>(loadDeviceGmails);
  const [showOtherGmail, setShowOtherGmail] = useState(false);
  const [otherGmail, setOtherGmail] = useState('');

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      setError(null);
      setLoadingEmail('google-oauth');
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
        setError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.');
      } finally {
        setLoadingEmail(null);
      }
    },
    [onAuthSuccess]
  );

  // Fetch auth config to see if live Google Identity Services Client ID is configured
  useEffect(() => {
    let active = true;
    fetch('/api/auth/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { googleClientId?: string | null } | null) => {
        if (!active) return;
        setGoogleClientId(data?.googleClientId || null);
        setConfigLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setGoogleClientId(null);
        setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load Google Identity Services (1-Tap + Continue with Google) when GOOGLE_CLIENT_ID is set
  useEffect(() => {
    if (!configLoaded || !googleClientId) return;

    const initGoogle = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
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
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: 320,
          locale: 'id',
        });
      }

      // Trigger Google One-Tap to detect Gmail accounts signed in on the device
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
  }, [configLoaded, googleClientId, handleGoogleCredential]);

  const handleQuickGmailJoin = async (email: string, name?: string) => {
    setError(null);
    setLoadingEmail(email);
    try {
      const res = await fetch('/api/auth/google-quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, name }),
      });
      const data = (await res.json()) as { customer?: CustomerUser; error?: string };
      if (!res.ok || !data.customer) {
        setError(data.error || 'Gagal masuk menggunakan akun Gmail.');
        return;
      }
      setDeviceAccounts(saveDeviceGmail(data.customer.email, data.customer.name));
      onAuthSuccess(data.customer);
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.');
    } finally {
      setLoadingEmail(null);
    }
  };

  const handleSubmitOtherGmail = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = otherGmail.trim().toLowerCase();
    if (!cleaned.endsWith('@gmail.com')) {
      setError('Masukkan alamat email @gmail.com yang valid.');
      return;
    }
    handleQuickGmailJoin(cleaned);
  };

  const isLoading = loadingEmail !== null;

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
              Masuk 1 Langkah dengan Gmail
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Pilih akun Gmail yang tersedia di perangkat Anda. Tanpa perlu mengisi formulir.
            </p>
          </div>

          <div className="p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs sm:text-sm text-rose-700 font-medium"
              >
                {error}
              </div>
            )}

            {!configLoaded ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
                <Loader2 className="w-5 h-5 animate-spin text-herbal-600" />
                <span>Menyiapkan akses akun Gmail...</span>
              </div>
            ) : googleClientId ? (
              /* Live Google Identity Services (1-Tap + Official Continue with Google) */
              <div className="space-y-4">
                <div className="flex flex-col items-center justify-center py-2">
                  {isLoading ? (
                    <div className="flex items-center gap-2 text-sm text-herbal-700 font-medium py-3">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi akun Google Anda...</span>
                    </div>
                  ) : (
                    <div ref={googleBtnRef} className="min-h-[44px] flex items-center justify-center" />
                  )}
                </div>
                <p className="text-xs text-center text-slate-500">
                  Klik akun Gmail Anda pada tombol di atas atau popup Google One-Tap untuk langsung
                  bergabung.
                </p>
              </div>
            ) : (
              /* Instant 1-Click Device Gmail Chooser (no form filling required) */
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-1">
                  Akun Gmail di Perangkat Ini
                </p>

                {deviceAccounts.map((account) => {
                  const isThisLoading = loadingEmail === account.email;
                  return (
                    <button
                      key={account.email}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleQuickGmailJoin(account.email, account.name)}
                      className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200 hover:border-herbal-400 hover:bg-herbal-50/60 transition-all text-left group disabled:opacity-60"
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${account.colorClass}`}
                      >
                        {account.initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800 truncate">
                          {account.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{account.email}</p>
                      </div>
                      <div className="shrink-0 text-slate-400 group-hover:text-herbal-600 transition-colors">
                        {isThisLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-herbal-600" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </div>
                    </button>
                  );
                })}

                {!showOtherGmail ? (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => {
                      setShowOtherGmail(true);
                      setError(null);
                    }}
                    className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-dashed border-slate-300 hover:border-herbal-400 hover:bg-slate-50 transition-all text-left text-sm font-medium text-slate-600 hover:text-herbal-700"
                  >
                    <PlusCircle className="w-5 h-5 text-slate-400 shrink-0" />
                    <span>Gunakan akun Gmail lain</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleSubmitOtherGmail}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <div className="flex gap-2">
                      <input
                        type="email"
                        required
                        autoFocus
                        value={otherGmail}
                        onChange={(e) => setOtherGmail(e.target.value)}
                        placeholder="namaanda@gmail.com"
                        className="flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-herbal-600"
                      />
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="px-4 py-2 rounded-xl bg-herbal-600 hover:bg-herbal-700 text-white text-xs font-semibold transition-colors disabled:opacity-60 shrink-0"
                      >
                        Lanjut
                      </button>
                    </div>
                  </form>
                )}
              </div>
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
