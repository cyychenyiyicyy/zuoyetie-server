import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { sha256Hex } from './db.mjs';

export function digestBytes(value) {
  return createHash('sha256').update(String(value)).digest();
}

export function safeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqual(digestBytes(a), digestBytes(b));
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  try {
    const derived = scryptSync(String(password), salt, 32);
    const target = Buffer.from(hex, 'hex');
    if (derived.length !== target.length) return false;
    return timingSafeEqual(derived, target);
  } catch {
    return false;
  }
}

export function clientIp(req, env = {}) {
  const remote = req.socket?.remoteAddress || 'unknown';
  if (
    env.TRUST_LOCAL_PROXY === '1' &&
    ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(remote)
  ) {
    const realIp = req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
    if (realIp) return String(realIp);
  }
  return remote;
}

export function createRateLimiter({ windowMs = 600000, maxPerIp = 6, maxTotal = 80 } = {}) {
  let windowStart = Date.now();
  let total = 0;
  const perIp = new Map();

  function sweep(now) {
    if (now - windowStart >= windowMs) {
      windowStart = now;
      total = 0;
      perIp.clear();
    }
  }

  return {
    check(ip) {
      const now = Date.now();
      sweep(now);
      return total < maxTotal && (perIp.get(ip) || 0) < maxPerIp;
    },
    recordFailure(ip) {
      const now = Date.now();
      sweep(now);
      total++;
      perIp.set(ip, (perIp.get(ip) || 0) + 1);
    },
    reset() {
      windowStart = Date.now();
      total = 0;
      perIp.clear();
    },
  };
}

export function extractBearer(req) {
  const h = req.headers.authorization || '';
  if (typeof h === 'string' && h.startsWith('Bearer ')) {
    return h.slice(7).trim();
  }
  return '';
}

export function parseCookies(req) {
  const header = req.headers.cookie;
  const out = Object.create(null);
  if (!header || typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function generateDeviceToken() {
  return 'zt_dev_' + randomBytes(24).toString('base64url');
}

export function generateAdminToken() {
  return 'zt_adm_' + randomBytes(24).toString('base64url');
}

export function generateInviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 4) out += '-';
  }
  return out;
}

export function generatePairingCode() {
  const n = (randomBytes(4).readUInt32BE(0) % 900000) + 100000;
  return String(n);
}

export function formatPairingCode(code) {
  const s = String(code || '').replace(/\D/g, '');
  return s.length === 6 ? `${s.slice(0, 3)}-${s.slice(3)}` : s;
}

/**
 * Compact one-paste enrollment payload string: `ZYT1:<base64url(json)>`
 */
export function encodeJoinBundle({ serverUrl, inviteCode, classId = '', orgName = '' }) {
  const payload = {
    v: 1,
    s: String(serverUrl || '').replace(/\/+$/, ''),
    i: String(inviteCode || ''),
    ...(classId ? { c: classId } : {}),
    ...(orgName ? { o: orgName } : {}),
  };
  return 'ZYT1:' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

/**
 * Signs a short-lived web editor token scoped to a single classId (valid 12 hours).
 */
export function signWebEditToken(secretKey, classId, ttlMs = 12 * 3600 * 1000) {
  const exp = Date.now() + ttlMs;
  const payload = `${classId}.${exp}.${randomBytes(8).toString('hex')}`;
  const sig = createHmac('sha256', secretKey).update('web:' + payload).digest('base64url');
  return `zt_web_${Buffer.from(payload, 'utf8').toString('base64url')}.${sig}`;
}

export function verifyWebEditToken(secretKey, token, expectedClassId) {
  if (!token || typeof token !== 'string' || !token.startsWith('zt_web_')) return false;
  const rest = token.slice(7);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0) return false;
  const b64 = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  let payload;
  try {
    payload = Buffer.from(b64, 'base64url').toString('utf8');
  } catch {
    return false;
  }
  const expectedSig = createHmac('sha256', secretKey).update('web:' + payload).digest('base64url');
  if (!safeEqualStr(sig, expectedSig)) return false;
  const [classId, expStr] = payload.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  if (expectedClassId && classId !== expectedClassId) return false;
  return true;
}

export function legacyAiToken(secretKey, authCode) {
  return createHmac('sha256', secretKey).update('ai:' + authCode).digest('hex');
}

export function createAuthHelpers(store, env = {}) {
  const { db, secretKey } = store;

  function authenticateAdmin(req) {
    const rawToken = extractBearer(req) || parseCookies(req).zyt_admin || '';
    if (!rawToken) return null;
    const hash = sha256Hex(rawToken);
    const now = Date.now();
    const row = db
      .prepare(
        `SELECT s.admin_id, s.expires_at, a.username, a.role
         FROM admin_sessions s
         JOIN admins a ON a.id = s.admin_id
         WHERE s.token_hash = ?`
      )
      .get(hash);
    if (!row) return null;
    if (row.expires_at < now) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hash);
      return null;
    }
    return { adminId: row.admin_id, username: row.username, role: row.role, tokenHash: hash };
  }

  function createAdminSession(adminId, ip = '') {
    const token = generateAdminToken();
    const now = Date.now();
    const expiresAt = now + 7 * 24 * 3600 * 1000;
    db.prepare(
      'INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at, ip) VALUES (?, ?, ?, ?, ?)'
    ).run(sha256Hex(token), adminId, now, expiresAt, ip);
    db.prepare('UPDATE admins SET last_login_at = ? WHERE id = ?').run(now, adminId);
    // Clean expired sessions lazily
    db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(now);
    return { token, expiresAt };
  }

  function authenticateDevice(req) {
    const token = extractBearer(req);
    if (!token || !token.startsWith('zt_dev_')) return null;
    const hash = sha256Hex(token);
    const device = db
      .prepare(
        `SELECT d.*, c.name AS class_name, c.slug AS class_slug, c.grade AS class_grade,
                c.public_read AS class_public_read, c.revision AS class_revision
         FROM devices d
         LEFT JOIN classes c ON c.id = d.class_id
         WHERE d.token_hash = ?`
      )
      .get(hash);
    if (!device || device.status === 'revoked') return null;
    return device;
  }

  return {
    authenticateAdmin,
    createAdminSession,
    authenticateDevice,
    checkLegacyCode(candidate) {
      const code = env.AUTH_CODE || '';
      if (!code || typeof candidate !== 'string') return false;
      return safeEqualStr(candidate, code);
    },
    checkLegacyAiToken(candidate) {
      const code = env.AUTH_CODE || '';
      if (!code || typeof candidate !== 'string') return false;
      return safeEqualStr(candidate, legacyAiToken(secretKey, code));
    },
  };
}
