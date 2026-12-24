import { createHash, createHmac, pbkdf2Sync, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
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
  try {
    if (parts.length === 3 && parts[0] === 'scrypt') {
      const [, salt, hex] = parts;
      const derived = scryptSync(String(password), salt, 32);
      const target = Buffer.from(hex, 'hex');
      if (derived.length !== target.length) return false;
      return timingSafeEqual(derived, target);
    }
    if (parts.length === 4 && parts[0] === 'pbkdf2') {
      const iterations = Number(parts[1]);
      const salt = parts[2];
      const hex = parts[3];
      if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 600000) return false;
      const derived = pbkdf2Sync(String(password), salt, iterations, 32, 'sha256');
      const target = Buffer.from(hex, 'hex');
      if (derived.length !== target.length) return false;
      return timingSafeEqual(derived, target);
    }
    return false;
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

export function isHttpsRequest(req) {
  return Boolean(
    req.socket?.encrypted ||
      String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https'
  );
}

/**
 * M6: Non-DoS sliding-window rate limiter.
 * - Per-IP failure cap blocks brute-force from that specific IP.
 * - Optional global cap ONLY blocks INVALID requests when `allowValidThrough` is used,
 *   so an attacker flooding wrong passwords from another IP NEVER locks out legitimate users!
 */
export function createRateLimiter({ windowMs = 600000, maxPerIp = 10, maxTotal = 200 } = {}) {
  const perIp = new Map(); // ip -> { count, resetAt }
  let globalWindowStart = Date.now();
  let globalFails = 0;

  function cleanIp(ip, now) {
    const rec = perIp.get(ip);
    if (!rec || now >= rec.resetAt) {
      perIp.delete(ip);
      return null;
    }
    return rec;
  }

  function sweepGlobal(now) {
    if (now - globalWindowStart >= windowMs) {
      globalWindowStart = now;
      globalFails = 0;
    }
  }

  return {
    checkIp(ip) {
      const now = Date.now();
      const rec = cleanIp(ip, now);
      return !rec || rec.count < maxPerIp;
    },
    check(ip, { isValidCredential = false } = {}) {
      const now = Date.now();
      sweepGlobal(now);
      const rec = cleanIp(ip, now);
      // Even a valid credential is rejected if THIS exact IP already tripped brute-force lockout,
      // unless global flood came from OTHER IPs (in which case valid credentials ALWAYS pass!).
      if (rec && rec.count >= maxPerIp) return false;
      if (!isValidCredential && globalFails >= maxTotal) return false;
      return true;
    },
    recordFailure(ip) {
      const now = Date.now();
      sweepGlobal(now);
      globalFails++;
      const rec = cleanIp(ip, now);
      if (rec) rec.count++;
      else perIp.set(ip, { count: 1, resetAt: now + windowMs });
      if (perIp.size > 4096) {
        for (const [k, v] of perIp.entries()) {
          if (now >= v.resetAt) perIp.delete(k);
        }
      }
    },
    recordSuccess(ip) {
      perIp.delete(ip);
    },
    reset() {
      globalWindowStart = Date.now();
      globalFails = 0;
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

export function generateWebToken() {
  return 'zt_web_' + randomBytes(24).toString('base64url');
}

export function generateQrTicket() {
  return 'zt_qr_' + randomBytes(24).toString('base64url');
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
 * Includes server Ed25519 public key (`pk`) so clients pin signing trust on enrollment (F3).
 */
export function encodeJoinBundle({ serverUrl, inviteCode, classId = '', orgName = '', publicKey = '' }) {
  const payload = {
    v: 2,
    s: String(serverUrl || '').replace(/\/+$/, ''),
    i: String(inviteCode || ''),
    ...(classId ? { c: classId } : {}),
    ...(orgName ? { o: orgName } : {}),
    ...(publicKey ? { pk: publicKey } : {}),
  };
  return 'ZYT1:' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function legacyAiToken(secretKey, authCode) {
  return createHmac('sha256', secretKey).update('ai:' + authCode).digest('hex');
}

export function adminCookieHeader(token, req, maxAgeSec = 604800, path = '/', https = false) {
  const secure = https || isHttpsRequest(req) ? '; Secure' : '';
  return `zyt_admin=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${maxAgeSec}${secure}`;
}

export const WEB_SESSION_TTL_SEC = 30 * 24 * 3600;
export const WEB_SESSION_TTL_MS = WEB_SESSION_TTL_SEC * 1000;

export function webCookieHeader(token, req, maxAgeSec = WEB_SESSION_TTL_SEC, path = '/', https = false) {
  const secure = https || isHttpsRequest(req) ? '; Secure' : '';
  return `zyt_web=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${maxAgeSec}${secure}`;
}

export function createAuthHelpers(store, env = {}) {
  const { db, legacyAiSecretKey } = store;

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
    db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(now);
    return { token, expiresAt };
  }

  function revokeAllAdminSessions(adminId) {
    db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').run(adminId);
  }

  // L5 / H5: Revocable class-scoped web sessions ('read' | 'edit') tied to class.token_version
  function createWebSession(classId, role = 'read', classTokenVersion = 1, ttlMs = WEB_SESSION_TTL_MS) {
    const token = generateWebToken();
    const tokenHash = sha256Hex(token);
    const now = Date.now();
    const expiresAt = now + ttlMs;
    db.prepare(
      'INSERT INTO web_sessions (token_hash, class_id, role, class_token_version, created_at, expires_at, revoked) VALUES (?, ?, ?, ?, ?, ?, 0)'
    ).run(tokenHash, classId, role, classTokenVersion, now, expiresAt);
    return { token, tokenHash, role, expiresAt };
  }

  function verifyWebSession(rawToken, expectedClassId = '') {
    if (!rawToken || typeof rawToken !== 'string' || !rawToken.startsWith('zt_web_')) return null;
    const hash = sha256Hex(rawToken);
    const now = Date.now();
    const row = db
      .prepare(
        `SELECT ws.class_id, ws.role, ws.class_token_version, ws.expires_at, ws.revoked, c.token_version, c.archived
         FROM web_sessions ws
         JOIN classes c ON c.id = ws.class_id
         WHERE ws.token_hash = ?`
      )
      .get(hash);
    if (!row || row.revoked || row.archived || row.expires_at < now) return null;
    if (row.class_token_version !== row.token_version) return null;
    if (expectedClassId && row.class_id !== expectedClassId) return null;
    // Sliding expiration: refresh active web sessions when less than half TTL remains
    if (row.expires_at - now < WEB_SESSION_TTL_MS / 2) {
      try {
        db.prepare('UPDATE web_sessions SET expires_at = ? WHERE token_hash = ?').run(now + WEB_SESSION_TTL_MS, hash);
      } catch {}
    }
    return { classId: row.class_id, role: row.role, tokenHash: hash };
  }

  function revokeWebSession(rawToken) {
    if (!rawToken) return;
    db.prepare('UPDATE web_sessions SET revoked = 1 WHERE token_hash = ?').run(sha256Hex(rawToken));
  }

  function revokeWebSessionByHash(tokenHash) {
    if (!tokenHash) return;
    db.prepare('UPDATE web_sessions SET revoked = 1 WHERE token_hash = ?').run(String(tokenHash));
  }

  function authenticateDevice(req) {
    const token = extractBearer(req);
    if (!token || !token.startsWith('zt_dev_')) return null;
    const hash = sha256Hex(token);
    const device = db
      .prepare(
        `SELECT d.*, c.name AS class_name, c.slug AS class_slug, c.grade AS class_grade,
                c.public_read AS class_public_read, c.revision AS class_revision, c.archived AS class_archived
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
    revokeAllAdminSessions,
    createWebSession,
    verifyWebSession,
    revokeWebSession,
    revokeWebSessionByHash,
    authenticateDevice,
    checkLegacyCode(candidate) {
      const code = env.AUTH_CODE || '';
      if (!code || typeof candidate !== 'string') return false;
      return safeEqualStr(candidate, code);
    },
    checkLegacyAiToken(candidate) {
      const code = env.AUTH_CODE || '';
      if (!code || typeof candidate !== 'string') return false;
      return safeEqualStr(candidate, legacyAiToken(legacyAiSecretKey, code));
    },
  };
}
