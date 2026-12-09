import crypto from 'crypto';
import type { Request, Response } from 'express';
import { parseCookies } from './authService.ts';

const ADMIN_COOKIE_NAME = 'herbalstore_admin_session';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const adminSessions = new Map<string, number>();

function getExpectedAdminPassword(): string {
  const configured = (process.env.ADMIN_PASSWORD || '').trim();
  return configured || 'admin123';
}

export function verifyAdminPassword(inputPassword: string): boolean {
  const expected = getExpectedAdminPassword();
  const a = Buffer.from(inputPassword.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminSession(res: Response): void {
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);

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

export function isAdminAuthenticated(req: Request): boolean {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ADMIN_COOKIE_NAME];
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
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
