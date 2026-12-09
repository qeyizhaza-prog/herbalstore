import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { StaffRole, StaffUser } from '../types/herbal.ts';
import { parseCookies } from './authService.ts';

const ADMIN_COOKIE_NAME = 'herbalstore_admin_session';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface StoredStaffUser extends StaffUser {
  passwordHash: string;
}

interface AdminSession {
  token: string;
  staffId: string;
  expiresAt: number;
}

function hashStaffPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyStaffPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const staffById = new Map<string, StoredStaffUser>();
const staffByEmail = new Map<string, StoredStaffUser>();
const adminSessions = new Map<string, AdminSession>();

function seedStaff(input: {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  password: string;
  salt: string;
}) {
  const record: StoredStaffUser = {
    id: input.id,
    name: input.name,
    email: input.email.toLowerCase(),
    role: input.role,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashStaffPassword(input.password, input.salt),
  };
  staffById.set(record.id, record);
  staffByEmail.set(record.email, record);
}

// Seed default multi-role staff accounts
seedStaff({
  id: 'staff-super-01',
  name: 'Super Admin HerbalStore',
  email: 'superadmin@herbalstore.id',
  role: 'super_admin',
  password: (process.env.SUPER_ADMIN_PASSWORD || '').trim() || 'super123',
  salt: 'hbs_salt_super_v1',
});

seedStaff({
  id: 'staff-admin-01',
  name: 'Admin Etalase',
  email: 'admin@herbalstore.id',
  role: 'admin',
  password: (process.env.ADMIN_PASSWORD || '').trim() || 'admin123',
  salt: 'hbs_salt_admin_v1',
});

seedStaff({
  id: 'staff-kasir-01',
  name: 'Kasir Operasional',
  email: 'kasir@herbalstore.id',
  role: 'kasir',
  password: (process.env.KASIR_PASSWORD || '').trim() || 'kasir123',
  salt: 'hbs_salt_kasir_v1',
});

seedStaff({
  id: 'staff-pimpinan-01',
  name: 'Pimpinan HerbalStore',
  email: 'pimpinan@herbalstore.id',
  role: 'pimpinan',
  password: (process.env.PIMPINAN_PASSWORD || '').trim() || 'pimpinan123',
  salt: 'hbs_salt_pimpinan_v1',
});

function toPublicStaff(record: StoredStaffUser): StaffUser {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    role: record.role,
    active: record.active,
    createdAt: record.createdAt,
  };
}

function setAdminCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const maxAgeSec = Math.floor(ADMIN_SESSION_TTL_MS / 1000);
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAdminSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    process.env.GEMINI_API_KEY ||
    'herbalstore_admin_stateless_key_v1'
  ).trim();
}

function signAdminSessionToken(staff: StaffUser, expiresAt: number): string {
  const payload = {
    id: staff.id,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    active: staff.active,
    createdAt: staff.createdAt,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAdminSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `adm1.${encoded}.${sig}`;
}

function verifyAdminSessionToken(token: string): StaffUser | null {
  if (!token.startsWith('adm1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAdminSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StaffUser & {
      exp?: number;
    };
    if (!parsed?.id || !parsed?.role || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    return {
      id: parsed.id,
      name: parsed.name,
      email: parsed.email,
      role: parsed.role,
      active: parsed.active !== false,
      createdAt: parsed.createdAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function loginStaff(
  emailOrUsername: string,
  password: string,
  res: Response
): StaffUser {
  const normalized = emailOrUsername.trim().toLowerCase();
  const pwd = password.trim();

  // Backwards compatibility: allow passcode-only login as admin if email is omitted
  let staff: StoredStaffUser | undefined;
  if (!normalized && pwd) {
    staff = staffByEmail.get('admin@herbalstore.id');
  } else {
    staff = staffByEmail.get(normalized);
  }

  if (!staff || !verifyStaffPassword(pwd, staff.passwordHash)) {
    throw new Error('Email atau kata sandi staff salah. Silakan periksa kembali.');
  }
  if (!staff.active) {
    throw new Error('Akun staff ini sedang dinonaktifkan oleh Super Admin.');
  }

  const publicStaff = toPublicStaff(staff);
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
  const token = signAdminSessionToken(publicStaff, expiresAt);
  adminSessions.set(token, {
    token,
    staffId: staff.id,
    expiresAt,
  });
  setAdminCookie(res, token);
  return publicStaff;
}

export function getAuthenticatedStaff(req: Request): StaffUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ADMIN_COOKIE_NAME];
  if (!token) return null;

  const statelessStaff = verifyAdminSessionToken(token);
  if (statelessStaff) {
    // If staff exists in memory, respect any active/role updates made in this instance
    const liveRecord = staffById.get(statelessStaff.id);
    if (liveRecord) {
      return liveRecord.active ? toPublicStaff(liveRecord) : null;
    }
    return statelessStaff;
  }

  const session = adminSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }

  const staff = staffById.get(session.staffId);
  if (!staff || !staff.active) {
    adminSessions.delete(token);
    return null;
  }
  return toPublicStaff(staff);
}

export function hasStaffRole(req: Request, allowedRoles: StaffRole[]): StaffUser | null {
  const staff = getAuthenticatedStaff(req);
  if (!staff) return null;
  return allowedRoles.includes(staff.role) ? staff : null;
}

export function clearAdminSession(req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ADMIN_COOKIE_NAME];
  if (token) {
    adminSessions.delete(token);
  }
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function listStaffUsers(): StaffUser[] {
  return Array.from(staffById.values()).map(toPublicStaff);
}

export function createStaffUser(input: {
  name: string;
  email: string;
  role: StaffRole;
  password: string;
}): StaffUser {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password.trim();

  if (name.length < 2) throw new Error('Nama staff minimal 2 karakter.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Format email staff tidak valid.');
  }
  if (password.length < 6) throw new Error('Kata sandi minimal 6 karakter.');
  if (staffByEmail.has(email)) {
    throw new Error('Email staff sudah terdaftar.');
  }

  const record: StoredStaffUser = {
    id: `staff-${crypto.randomUUID().slice(0, 8)}`,
    name,
    email,
    role: input.role,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashStaffPassword(password),
  };
  staffById.set(record.id, record);
  staffByEmail.set(record.email, record);
  return toPublicStaff(record);
}

export function updateStaffUser(
  id: string,
  patch: { name?: string; role?: StaffRole; active?: boolean; password?: string }
): StaffUser | null {
  const existing = staffById.get(id);
  if (!existing) return null;

  if (patch.name && patch.name.trim().length >= 2) {
    existing.name = patch.name.trim();
  }
  if (patch.role) {
    existing.role = patch.role;
  }
  if (typeof patch.active === 'boolean') {
    existing.active = patch.active;
  }
  if (patch.password && patch.password.trim().length >= 6) {
    existing.passwordHash = hashStaffPassword(patch.password.trim());
  }

  staffById.set(id, existing);
  staffByEmail.set(existing.email, existing);
  return toPublicStaff(existing);
}

export function deleteStaffUser(id: string, actorId: string): boolean {
  if (id === actorId) {
    throw new Error('Anda tidak dapat menghapus akun Anda sendiri.');
  }
  const existing = staffById.get(id);
  if (!existing) return false;
  staffById.delete(id);
  staffByEmail.delete(existing.email);
  return true;
}
