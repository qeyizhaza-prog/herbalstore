import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { CustomerUser } from '../types/herbal.ts';
import { getSupabase } from './supabaseClient.ts';

export const SESSION_COOKIE_NAME = 'herbalstore_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface StoredCustomer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  passwordHash: string;
  createdAt: number;
}

interface StoredSession {
  token: string;
  customerId: string;
  expiresAt: number;
}

function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

// In-memory store (fallback & cache) with a pre-seeded demo customer account
const inMemoryCustomersByEmail = new Map<string, StoredCustomer>();
const inMemoryCustomersById = new Map<string, StoredCustomer>();
const inMemorySessions = new Map<string, StoredSession>();

const DEMO_CUSTOMER: StoredCustomer = {
  id: 'cust-demo-001',
  name: 'Siti Rahma',
  email: 'siti.rahma@herbalstore.id',
  phone: '0812-3456-7890',
  passwordHash: hashPassword('herbal123', 'herbalstore_demo_salt_v1'),
  createdAt: Date.now(),
};

inMemoryCustomersByEmail.set(DEMO_CUSTOMER.email, DEMO_CUSTOMER);
inMemoryCustomersById.set(DEMO_CUSTOMER.id, DEMO_CUSTOMER);

function toPublicCustomer(record: StoredCustomer): CustomerUser {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    phone: record.phone,
    avatarUrl: record.avatarUrl,
  };
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function getSessionTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  return token && token.length >= 16 ? token : null;
}

export function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getSessionSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.GEMINI_API_KEY ||
    'herbalstore_stateless_session_key_v1'
  ).trim();
}

function signCustomerSessionToken(customer: CustomerUser, expiresAt: number): string {
  const payload = {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    avatarUrl: customer.avatarUrl,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `v1.${encoded}.${sig}`;
}

function verifyCustomerSessionToken(token: string): CustomerUser | null {
  if (!token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as CustomerUser & {
      exp?: number;
    };
    if (!parsed?.id || !parsed?.email || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      id: String(parsed.id),
      name: String(parsed.name || parsed.email.split('@')[0]),
      email: String(parsed.email),
      phone: parsed.phone ? String(parsed.phone) : undefined,
      avatarUrl: parsed.avatarUrl ? String(parsed.avatarUrl) : undefined,
    };
  } catch {
    return null;
  }
}

async function createSession(customer: CustomerUser): Promise<string> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const token = signCustomerSessionToken(customer, expiresAt);
  inMemorySessions.set(token, { token, customerId: customer.id, expiresAt });

  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.from('customer_sessions').insert({
        token,
        customer_id: customer.id,
        expires_at: new Date(expiresAt).toISOString(),
      });
    } catch (err) {
      console.warn('[Auth] Failed to persist session to Supabase:', err);
    }
  }

  return token;
}

export async function registerCustomer(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
}): Promise<{ customer: CustomerUser; sessionToken: string }> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;
  const phone = input.phone?.trim() || undefined;

  if (name.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Format alamat email tidak valid.');
  }
  if (password.length < 6) {
    throw new Error('Kata sandi minimal 6 karakter.');
  }

  // Check existing in Supabase if configured
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data: existing } = await supabase
        .from('customers')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (existing) {
        throw new Error('Email sudah terdaftar. Silakan masuk menggunakan akun Anda.');
      }
    } catch (err: any) {
      if (err?.message?.includes('Email sudah terdaftar')) throw err;
    }
  }

  if (inMemoryCustomersByEmail.has(email)) {
    throw new Error('Email sudah terdaftar. Silakan masuk menggunakan akun Anda.');
  }

  const record: StoredCustomer = {
    id: `cust-${crypto.randomUUID()}`,
    name,
    email,
    phone,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };

  inMemoryCustomersByEmail.set(email, record);
  inMemoryCustomersById.set(record.id, record);

  if (supabase) {
    try {
      await supabase.from('customers').insert({
        id: record.id,
        name: record.name,
        email: record.email,
        phone: record.phone || null,
        password_hash: record.passwordHash,
      });
    } catch (err) {
      console.warn('[Auth] Failed to persist customer to Supabase:', err);
    }
  }

  const publicCustomer = toPublicCustomer(record);
  const sessionToken = await createSession(publicCustomer);
  return { customer: publicCustomer, sessionToken };
}

export async function loginCustomer(input: {
  email: string;
  password: string;
}): Promise<{ customer: CustomerUser; sessionToken: string }> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new Error('Email dan kata sandi wajib diisi.');
  }

  let record: StoredCustomer | undefined = inMemoryCustomersByEmail.get(email);

  const supabase = getSupabase();
  if (!record && supabase) {
    try {
      const { data } = await supabase
        .from('customers')
        .select('*')
        .eq('email', email)
        .maybeSingle();
      if (data) {
        record = {
          id: String(data.id),
          name: String(data.name),
          email: String(data.email),
          phone: data.phone ? String(data.phone) : undefined,
          passwordHash: String(data.password_hash),
          createdAt: new Date(data.created_at).getTime() || Date.now(),
        };
        inMemoryCustomersByEmail.set(record.email, record);
        inMemoryCustomersById.set(record.id, record);
      }
    } catch (err) {
      console.warn('[Auth] Supabase login lookup failed:', err);
    }
  }

  if (!record || !verifyPassword(password, record.passwordHash)) {
    throw new Error('Email atau kata sandi salah. Silakan periksa kembali.');
  }

  const publicCustomer = toPublicCustomer(record);
  const sessionToken = await createSession(publicCustomer);
  return { customer: publicCustomer, sessionToken };
}

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

export function getGoogleClientId(): string | null {
  const id = cleanEnv(
    process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
  );
  if (!id || id.includes('your-google-client-id')) return null;
  return id;
}

export function getPublicSupabaseAuthConfig(): {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
} {
  const url = cleanEnv(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL
  );
  const anonKey = cleanEnv(
    process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const valid =
    Boolean(url && anonKey) &&
    url.startsWith('https://') &&
    !url.includes('your-project-id') &&
    !anonKey.includes('your-anon-public-key');

  return {
    supabaseUrl: valid ? url : null,
    supabaseAnonKey: valid ? anonKey : null,
  };
}

async function upsertGoogleCustomer(profile: {
  email: string;
  name: string;
  avatarUrl?: string;
  googleSub?: string;
}): Promise<{ customer: CustomerUser; sessionToken: string }> {
  const email = profile.email.trim().toLowerCase();
  const name = profile.name.trim() || email.split('@')[0];

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Alamat Gmail tidak valid.');
  }

  let record = inMemoryCustomersByEmail.get(email);
  const supabase = getSupabase();

  if (!record && supabase) {
    try {
      const { data } = await supabase
        .from('customers')
        .select('*')
        .eq('email', email)
        .maybeSingle();
      if (data) {
        record = {
          id: String(data.id),
          name: String(data.name),
          email: String(data.email),
          phone: data.phone ? String(data.phone) : undefined,
          avatarUrl: profile.avatarUrl,
          passwordHash: String(data.password_hash),
          createdAt: new Date(data.created_at).getTime() || Date.now(),
        };
      }
    } catch (err) {
      console.warn('[Auth] Supabase Google customer lookup failed:', err);
    }
  }

  if (!record) {
    const stableId = profile.googleSub
      ? `google-${profile.googleSub}`
      : `gmail-${crypto.createHash('sha256').update(email).digest('hex').slice(0, 16)}`;

    record = {
      id: stableId,
      name,
      email,
      avatarUrl: profile.avatarUrl,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      createdAt: Date.now(),
    };

    if (supabase) {
      try {
        await supabase.from('customers').upsert(
          {
            id: record.id,
            name: record.name,
            email: record.email,
            phone: null,
            password_hash: record.passwordHash,
          },
          { onConflict: 'email' }
        );
      } catch (err) {
        console.warn('[Auth] Failed to persist Google customer to Supabase:', err);
      }
    }
  } else if (profile.avatarUrl && !record.avatarUrl) {
    record.avatarUrl = profile.avatarUrl;
  }

  inMemoryCustomersByEmail.set(email, record);
  inMemoryCustomersById.set(record.id, record);

  const publicCustomer = toPublicCustomer(record);
  const sessionToken = await createSession(publicCustomer);
  return { customer: publicCustomer, sessionToken };
}

export async function loginWithGoogleCredential(
  credential: string
): Promise<{ customer: CustomerUser; sessionToken: string }> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID belum dikonfigurasi di server.');
  }
  if (!credential || credential.length < 20) {
    throw new Error('Token Google tidak valid.');
  }

  const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
  const resp = await fetch(verifyUrl);
  if (!resp.ok) {
    throw new Error('Verifikasi token Google gagal. Silakan coba lagi.');
  }

  const payload = (await resp.json()) as {
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
    picture?: string;
  };

  if (payload.aud !== clientId) {
    throw new Error('Token Google tidak cocok dengan aplikasi ini.');
  }
  if (!payload.email || (payload.email_verified !== 'true' && payload.email_verified !== true)) {
    throw new Error('Akun Gmail belum terverifikasi oleh Google.');
  }

  return upsertGoogleCustomer({
    email: payload.email,
    name: payload.name || payload.email.split('@')[0],
    avatarUrl: payload.picture,
    googleSub: payload.sub,
  });
}

export async function loginWithSupabaseAccessToken(
  accessToken: string
): Promise<{ customer: CustomerUser; sessionToken: string }> {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase Auth belum dikonfigurasi di server.');
  }
  if (!accessToken || accessToken.length < 20) {
    throw new Error('Token sesi Google tidak valid.');
  }

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data?.user?.email) {
    throw new Error('Verifikasi akun Google gagal. Silakan coba masuk kembali.');
  }

  const user = data.user;
  const email = user.email;
  if (!email) {
    throw new Error('Akun Google tidak memiliki alamat email.');
  }
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const fullName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    email.split('@')[0];
  const avatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    undefined;

  return upsertGoogleCustomer({
    email,
    name: fullName,
    avatarUrl,
    googleSub: user.id,
  });
}

export async function loginWithQuickGmail(input: {
  email: string;
  name?: string;
}): Promise<{ customer: CustomerUser; sessionToken: string }> {
  // Only allow quick device Gmail picker when real Google OAuth is not configured
  if (getGoogleClientId()) {
    throw new Error('Silakan gunakan tombol resmi Lanjutkan dengan Google.');
  }

  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@gmail\.com$/.test(email)) {
    throw new Error('Gunakan alamat akun @gmail.com yang valid.');
  }

  const derivedName =
    input.name?.trim() ||
    email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return upsertGoogleCustomer({
    email,
    name: derivedName,
  });
}

export async function getAuthenticatedCustomer(req: Request): Promise<CustomerUser | null> {
  const token = getSessionTokenFromRequest(req);
  if (!token) return null;

  // Fast, serverless-safe stateless verification (works across all Vercel instances)
  const statelessCustomer = verifyCustomerSessionToken(token);
  if (statelessCustomer) {
    return statelessCustomer;
  }

  const now = Date.now();
  let session = inMemorySessions.get(token);

  const supabase = getSupabase();
  if (!session && supabase) {
    try {
      const { data } = await supabase
        .from('customer_sessions')
        .select('*')
        .eq('token', token)
        .maybeSingle();
      if (data) {
        const expiresAt = new Date(data.expires_at).getTime();
        if (expiresAt > now) {
          session = {
            token: String(data.token),
            customerId: String(data.customer_id),
            expiresAt,
          };
          inMemorySessions.set(token, session);
        }
      }
    } catch (err) {
      console.warn('[Auth] Supabase session lookup failed:', err);
    }
  }

  if (!session || session.expiresAt <= now) {
    inMemorySessions.delete(token);
    return null;
  }

  let customer = inMemoryCustomersById.get(session.customerId);
  if (!customer && supabase) {
    try {
      const { data } = await supabase
        .from('customers')
        .select('*')
        .eq('id', session.customerId)
        .maybeSingle();
      if (data) {
        customer = {
          id: String(data.id),
          name: String(data.name),
          email: String(data.email),
          phone: data.phone ? String(data.phone) : undefined,
          passwordHash: String(data.password_hash),
          createdAt: new Date(data.created_at).getTime() || Date.now(),
        };
        inMemoryCustomersByEmail.set(customer.email, customer);
        inMemoryCustomersById.set(customer.id, customer);
      }
    } catch (err) {
      console.warn('[Auth] Supabase customer lookup failed:', err);
    }
  }

  return customer ? toPublicCustomer(customer) : null;
}

export async function logoutSession(req: Request): Promise<void> {
  const token = getSessionTokenFromRequest(req);
  if (!token) return;

  inMemorySessions.delete(token);

  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.from('customer_sessions').delete().eq('token', token);
    } catch (err) {
      console.warn('[Auth] Failed to delete session in Supabase:', err);
    }
  }
}
