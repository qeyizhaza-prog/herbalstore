import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function isValidSupabaseUrl(url: string): boolean {
  const trimmed = url.trim();
  return Boolean(
    trimmed &&
      trimmed.startsWith('https://') &&
      !trimmed.includes('your-project-id')
  );
}

function isValidSupabaseApiKey(key: string): boolean {
  const trimmed = key.trim();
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

function resolveSupabaseCredentials(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || '').trim();
  if (!isValidSupabaseUrl(url)) {
    return null;
  }

  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

  if (isValidSupabaseApiKey(serviceKey)) {
    return { url, key: serviceKey };
  }

  if (serviceKey && !serviceKey.includes('your-service-role-secret-key') && !warnedInvalidServiceKey) {
    warnedInvalidServiceKey = true;
    console.warn(
      '[Supabase] SUPABASE_SERVICE_ROLE_KEY di .env bukan format API key yang valid (terdeteksi URL/format salah). Menggunakan SUPABASE_ANON_KEY sebagai gantinya.'
    );
  }

  if (isValidSupabaseApiKey(anonKey)) {
    return { url, key: anonKey };
  }

  return null;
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

  const signature = `${creds.url}::${creds.key.slice(0, 16)}`;
  if (!clientInstance || cachedKeySignature !== signature) {
    clientInstance = createClient(creds.url, creds.key, {
      auth: { persistSession: false },
    });
    cachedKeySignature = signature;
  }
  return clientInstance;
};
