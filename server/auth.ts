import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

export interface SafeUser {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  city: string | null;
  pin_code: string | null;
  role: 'customer' | 'pharmacy_owner' | 'admin';
  is_active: boolean;
  is_suspended: boolean;
  is_demo: boolean;
  share_location_default: boolean;
  save_search_history: boolean;
  created_at: string;
}

export interface AuthedRequest extends Request {
  currentUser?: SafeUser;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signJwt(user: { id: number; role: string; email: string }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: String(user.id),
      role: user.role,
      email: user.email,
      iat: now,
      exp: now + 86400,
    }),
  );
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifyJwt(token: string): { sub: string; role: string; email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      role: string;
      email: string;
      exp: number;
    };
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function mapSafeUser(row: Record<string, unknown>): SafeUser {
  return {
    id: Number(row.id),
    full_name: String(row.full_name),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    city: row.city ? String(row.city) : null,
    pin_code: row.pin_code ? String(row.pin_code) : null,
    role: row.role as SafeUser['role'],
    is_active: Boolean(row.is_active),
    is_suspended: Boolean(row.is_suspended),
    is_demo: Boolean(row.is_demo),
    share_location_default: Boolean(row.share_location_default),
    save_search_history: Boolean(row.save_search_history),
    created_at: String(row.created_at),
  };
}

export function decodeOptionalUser(req: Request): SafeUser | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload) return null;
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub)) as Record<string, unknown> | undefined;
  if (!row || Boolean(row.is_suspended) || !Boolean(row.is_active)) return null;
  return mapSafeUser(row);
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = decodeOptionalUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required or session expired.' });
    return;
  }
  req.currentUser = user;
  next();
}

export function requireRole(...roles: Array<SafeUser['role']>) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = decodeOptionalUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required or session expired.' });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    req.currentUser = user;
    next();
  };
}
