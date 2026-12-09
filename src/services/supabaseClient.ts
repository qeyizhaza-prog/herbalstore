import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function isValidSupabaseUrl(url: string): boolean {
  const trimmed = cleanEnv(url);
  return Boolean(
    trimmed &&
      trimmed.startsWith('https://') &&
      !trimmed.includes('your-project-id')
  );
}

function isValidSupabaseApiKey(key: string): boolean {
  const trimmed = cleanEnv(key);
  if (!trimmed) return false;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return false;
  if (
    trimmed.includes('your-anon-public-key') ||
    trimmed.includes('your-service-role-secret-key')
  ) {
    return false;
  }
  return (
    trimmed.startsWith('eyJ') ||
    trimmed.startsWith('sb_publishable_') ||
    trimmed.startsWith('sb_secret_')
  );
}

let warnedInvalidServiceKey = false;
let forceAnonKey = false;
let activeKeyType: 'service' | 'anon' | null = null;

function resolveSupabaseCredentials(): { url: string; key: string; type: 'service' | 'anon' } | null {
  const url = cleanEnv(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL
  );
  if (!isValidSupabaseUrl(url)) {
    return null;
  }

  const serviceKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonKey = cleanEnv(
    process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (!forceAnonKey && isValidSupabaseApiKey(serviceKey)) {
    return { url, key: serviceKey, type: 'service' };
  }

  if (
    !forceAnonKey &&
    serviceKey &&
    !serviceKey.includes('your-service-role-secret-key') &&
    !warnedInvalidServiceKey
  ) {
    warnedInvalidServiceKey = true;
    console.warn(
      '[Supabase] SUPABASE_SERVICE_ROLE_KEY di .env bukan format API key yang valid. Menggunakan SUPABASE_ANON_KEY sebagai gantinya.'
    );
  }

  if (isValidSupabaseApiKey(anonKey)) {
    return { url, key: anonKey, type: 'anon' };
  }

  return null;
}

export function fallbackToAnonKey(): SupabaseClient | null {
  if (forceAnonKey || activeKeyType !== 'service') {
    return null;
  }
  const anonKey = cleanEnv(
    process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  if (!isValidSupabaseApiKey(anonKey)) {
    return null;
  }
  forceAnonKey = true;
  clientInstance = null;
  cachedKeySignature = '';
  console.warn(
    '[Supabase] SUPABASE_SERVICE_ROLE_KEY ditolak Supabase (Invalid API key). Otomatis beralih menggunakan SUPABASE_ANON_KEY.'
  );
  return getSupabase();
}

export const isSupabaseConfigured = (): boolean => {
  return resolveSupabaseCredentials() !== null;
};

let clientInstance: SupabaseClient | null = null;
let cachedKeySignature = '';

export const getSupabase = (): SupabaseClient | null => {
  const creds = resolveSupabaseCredentials();
  if (!creds) {
    return null;
  }

  const signature = `${creds.url}::${creds.type}::${creds.key.slice(0, 16)}`;
  if (!clientInstance || cachedKeySignature !== signature) {
    clientInstance = createClient(creds.url, creds.key, {
      auth: { persistSession: false },
    });
    cachedKeySignature = signature;
    activeKeyType = creds.type;
  }
  return clientInstance;
};
