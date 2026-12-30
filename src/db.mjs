import { DatabaseSync } from 'node:sqlite';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync, rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  pbkdf2Sync,
  randomBytes,
  scryptSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

export const SERVER_VERSION = '2.0.11';
const SCHEMA_VERSION = 5;
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const SHANGHAI_OFFSET_MS = 8 * 3600 * 1000;

export function shanghaiTodayKey(nowMs = Date.now()) {
  const shifted = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shanghaiDayStartMs(nowMs = Date.now()) {
  const shifted = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const utcMidnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
  return utcMidnight - SHANGHAI_OFFSET_MS;
}

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Cross-platform PBKDF2-HMAC-SHA256 hash for offline-verifiable device PINs
 * (Settings Lock PIN & Offline Emergency Unenroll PIN — verifiable in Dart `cryptography`).
 */
export function hashClientPin(pin, salt = randomBytes(16).toString('hex'), iterations = 100000) {
  const derived = pbkdf2Sync(String(pin), salt, iterations, 32, 'sha256').toString('hex');
  return `pbkdf2$${iterations}$${salt}$${derived}`;
}

export function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex');
}

export function randomId(prefix = '') {
  const raw = randomBytes(9).toString('base64url');
  return prefix ? `${prefix}_${raw}` : raw;
}

export function slugifyClass(name, fallback) {
  const ascii = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return ascii || fallback;
}

export function generateJoinCode(len = 8) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function generateNumericCode(digits = 6) {
  const min = Math.pow(10, digits - 1);
  const span = Math.pow(10, digits) - min;
  return String((randomBytes(4).readUInt32BE(0) % span) + min);
}

function createLogger(logsDir) {
  mkdirSync(logsDir, { recursive: true });
  const logFile = join(logsDir, 'server.log');
  const ring = [];
  const MAX_RING = 200;

  function rotateIfNeeded() {
    try {
      if (existsSync(logFile) && statSync(logFile).size >= MAX_LOG_BYTES) {
        const old2 = join(logsDir, 'server.2.log');
        const old1 = join(logsDir, 'server.1.log');
        if (existsSync(old2)) unlinkSync(old2);
        if (existsSync(old1)) renameSync(old1, old2);
        renameSync(logFile, old1);
      }
    } catch {
      // Never crash on log rotation failure
    }
  }

  function write(level, message, meta = null) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      message: String(message || ''),
      ...(meta && typeof meta === 'object' ? { meta } : {}),
    };
    ring.push(entry);
    if (ring.length > MAX_RING) ring.shift();
    try {
      rotateIfNeeded();
      appendFileSync(logFile, JSON.stringify(entry) + '\n', 'utf8');
    } catch {
      // Fallback to stderr only if disk is full
    }
    if (level === 'error') {
      console.error(`[${entry.ts}] [ERROR] ${entry.message}`, meta || '');
    }
  }

  return {
    info: (msg, meta) => write('info', msg, meta),
    warn: (msg, meta) => write('warn', msg, meta),
    error: (msg, meta) => write('error', msg, meta),
    recent: (limit = 100) => ring.slice(-Math.max(1, Math.min(200, limit))).reverse(),
    logFile,
  };
}

function loadOrCreateEd25519(dataDir) {
  const privFile = join(dataDir, 'central-signing.pem');
  let privateKeyObj;
  if (existsSync(privFile)) {
    const pem = readFileSync(privFile, 'utf8');
    privateKeyObj = createPrivateKey(pem);
  } else {
    const pair = generateKeyPairSync('ed25519');
    privateKeyObj = pair.privateKey;
    writeFileSync(privFile, privateKeyObj.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  }
  let publicKeyObj = createPublicKey(privateKeyObj);
  // Extract raw 32-byte Ed25519 public key (last 32 bytes of SPKI DER) for Flutter cryptography package
  return {
    get publicKeyBase64() {
      return publicKeyObj.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
    },
    activate(key) {
      privateKeyObj = key;
      publicKeyObj = createPublicKey(key);
    },
    sign(payloadStr) {
      const sig = cryptoSign(null, Buffer.from(String(payloadStr), 'utf8'), privateKeyObj);
      return sig.toString('base64');
    },
    verify(payloadStr, sigBase64) {
      try {
        return cryptoVerify(null, Buffer.from(String(payloadStr), 'utf8'), publicKeyObj, Buffer.from(sigBase64, 'base64'));
      } catch {
        return false;
      }
    },
  };
}

function hasColumn(db, table, col) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === col);
}

function ensureColumn(db, table, col, defSql) {
  if (!hasColumn(db, table, col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
  }
}

function dirSizeBytes(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  try {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) total += dirSizeBytes(p);
      else if (ent.isFile()) {
        try { total += statSync(p).size; } catch {}
      }
    }
  } catch {}
  return total;
}

export function openDatabase(dataDir, env = {}) {
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(join(dataDir, 'updates-cache'), { recursive: true });
  mkdirSync(join(dataDir, 'plugins-store'), { recursive: true });
  mkdirSync(join(dataDir, 'themes-store'), { recursive: true });
  const logsDir = join(dataDir, 'logs');
  const logger = createLogger(logsDir);

  // M17: Keep legacy ai-signing.key if present so existing v1 AI tokens remain valid across upgrades
  const legacyKeyFile = join(dataDir, 'ai-signing.key');
  const keyFile = join(dataDir, 'server-secret.key');
  let secretKey;
  if (existsSync(keyFile)) {
    secretKey = readFileSync(keyFile);
  } else if (existsSync(legacyKeyFile)) {
    secretKey = readFileSync(legacyKeyFile);
    writeFileSync(keyFile, secretKey, { mode: 0o600 });
  } else {
    secretKey = randomBytes(32);
    writeFileSync(keyFile, secretKey, { mode: 0o600, flag: 'wx' });
  }
  const legacyAiSecretKey = existsSync(legacyKeyFile) ? readFileSync(legacyKeyFile) : secretKey;



  const dbPath = join(dataDir, 'control.db');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA cache_size = -16000;
    PRAGMA temp_store = MEMORY;
    PRAGMA busy_timeout = 5000;
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS kv_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at INTEGER NOT NULL,
      last_login_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      ip TEXT DEFAULT '',
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT '',
      join_code TEXT NOT NULL,
      read_code TEXT NOT NULL DEFAULT '',
      edit_code TEXT NOT NULL DEFAULT '',
      enroll_code TEXT NOT NULL DEFAULT '',
      token_version INTEGER NOT NULL DEFAULT 1,
      public_read INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0,
      board_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_classes_slug ON classes(slug);

    CREATE TABLE IF NOT EXISTS archived_boards (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      label TEXT NOT NULL,
      from_date TEXT NOT NULL,
      to_date TEXT NOT NULL,
      days_count INTEGER NOT NULL DEFAULT 0,
      board_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_archived_boards_class ON archived_boards(class_id);

    CREATE TABLE IF NOT EXISTS web_sessions (
      token_hash TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'read',
      class_token_version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_web_sessions_class ON web_sessions(class_id);

    CREATE TABLE IF NOT EXISTS mobile_qr_tickets (
      ticket_hash TEXT PRIMARY KEY,
      ticket_id TEXT UNIQUE NOT NULL,
      device_id TEXT NOT NULL,
      class_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'edit',
      class_token_version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      claimed_at INTEGER NOT NULL DEFAULT 0,
      claimed_ip TEXT NOT NULL DEFAULT '',
      session_token_hash TEXT NOT NULL DEFAULT '',
      revoked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_mobile_qr_device ON mobile_qr_tickets(device_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_mobile_qr_expires ON mobile_qr_tickets(expires_at);

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      class_id TEXT,
      token_hash TEXT UNIQUE NOT NULL,
      platform TEXT NOT NULL DEFAULT '',
      os_version TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '',
      hostname TEXT NOT NULL DEFAULT '',
      machine_id TEXT NOT NULL DEFAULT '',
      mac_address TEXT NOT NULL DEFAULT '',
      clone_alert TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      meta_json TEXT NOT NULL DEFAULT '{}',
      enrolled_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_devices_class ON devices(class_id);
    CREATE INDEX IF NOT EXISTS idx_devices_token ON devices(token_hash);



    CREATE TABLE IF NOT EXISTS provisioning_rules (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      match_type TEXT NOT NULL DEFAULT 'mac',
      pattern TEXT NOT NULL DEFAULT '',
      device_name_template TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pairings (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT '',
      os_version TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '',
      machine_id TEXT NOT NULL DEFAULT '',
      mac_address TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      preferred_class_id TEXT,
      assigned_class_id TEXT,
      issued_device_id TEXT,
      issued_token TEXT,
      claimed_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pairings_code ON pairings(code);
    CREATE INDEX IF NOT EXISTS idx_pairings_status ON pairings(status);

    CREATE TABLE IF NOT EXISTS invites (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      class_id TEXT,
      max_uses INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS policies (
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL,
      policy_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (scope, target_id)
    );

    CREATE TABLE IF NOT EXISTS policy_history (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      policy_json TEXT NOT NULL,
      version INTEGER NOT NULL,
      actor TEXT NOT NULL DEFAULT 'admin',
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_policy_history_scope ON policy_history(scope, target_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL DEFAULT 'global',
      target_id TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      tone TEXT NOT NULL DEFAULT 'info',
      speed TEXT NOT NULL DEFAULT 'normal',
      closable INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      starts_at INTEGER NOT NULL DEFAULT 0,
      ends_at INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_announcements_enabled ON announcements(enabled);

    CREATE TABLE IF NOT EXISTS commands (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL DEFAULT 'admin',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_commands_created ON commands(created_at DESC);

    CREATE TABLE IF NOT EXISTS command_acks (
      command_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      ok INTEGER NOT NULL DEFAULT 1,
      message TEXT NOT NULL DEFAULT '',
      acknowledged_at INTEGER NOT NULL,
      PRIMARY KEY (command_id, device_id),
      FOREIGN KEY (command_id) REFERENCES commands(id) ON DELETE CASCADE,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plugins (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'extension',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      manifest_json TEXT NOT NULL,
      bundle_sha256 TEXT NOT NULL,
      bundle_size INTEGER NOT NULL DEFAULT 0,
      has_node_runtime INTEGER NOT NULL DEFAULT 0,
      allow_node INTEGER NOT NULL DEFAULT 0,
      is_official INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plugin_assignments (
      plugin_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'required',
      preset_settings_json TEXT NOT NULL DEFAULT '{}',
      lock_settings INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (plugin_id, scope, target_id),
      FOREIGN KEY (plugin_id) REFERENCES plugins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS theme_packs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0.0',
      author TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      base TEXT NOT NULL DEFAULT 'light',
      pack_sha256 TEXT NOT NULL,
      pack_size INTEGER NOT NULL DEFAULT 0,
      is_official INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS theme_assignments (
      theme_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'install',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (theme_id, scope, target_id),
      FOREIGN KEY (theme_id) REFERENCES theme_packs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS update_releases (
      tag_name TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      is_prerelease INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      html_url TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL DEFAULT '',
      synced_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS update_assets (
      id TEXT PRIMARY KEY,
      tag_name TEXT NOT NULL,
      version TEXT NOT NULL,
      platform TEXT NOT NULL,
      name TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT NOT NULL DEFAULT '',
      upstream_url TEXT NOT NULL DEFAULT '',
      sha256_url TEXT NOT NULL DEFAULT '',
      cached INTEGER NOT NULL DEFAULT 0,
      local_path TEXT NOT NULL DEFAULT '',
      cached_at INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (tag_name) REFERENCES update_releases(tag_name) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_update_assets_tag ON update_assets(tag_name);

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT DEFAULT '',
      class_id TEXT DEFAULT '',
      kind TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      ok INTEGER NOT NULL DEFAULT 1,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      detail_json TEXT NOT NULL DEFAULT '{}',
      ip TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  // M16: Schema migrations for existing v2.0-alpha DBs upgrading to SCHEMA_VERSION 4
  // A crash between file replacement and SQLite COMMIT leaves the old files
  // in the journal. The committed generation decides which copy to keep.
  const journal = join(dataDir, '.restore-journal');
  const pluginPath = join(dataDir, 'plugins-store');
  const themePath = join(dataDir, 'themes-store');
  const signingPath = join(dataDir, 'central-signing.pem');
  function settleRestore() {
    if (!existsSync(journal)) return;
    const generation = join(journal, 'generation');
    const committed = db.prepare("SELECT value_json FROM kv_settings WHERE key='restore_generation'").get()?.value_json;
    if (!existsSync(generation) || committed !== readFileSync(generation, 'utf8')) {
      if (existsSync(join(journal,'previous-plugins'))) {
        if (existsSync(pluginPath)) renameSync(pluginPath, join(journal,'discarded'));
        renameSync(join(journal,'previous-plugins'), pluginPath);
      }
      if (existsSync(join(journal,'previous-themes'))) {
        if (existsSync(themePath)) renameSync(themePath, join(journal,'discarded-themes'));
        renameSync(join(journal,'previous-themes'), themePath);
      }
      if (existsSync(join(journal,'previous.pem'))) renameSync(join(journal,'previous.pem'), signingPath);
    }
    rmSync(journal, {recursive:true, force:true});
  }
  settleRestore();
  const signing = loadOrCreateEd25519(dataDir);
  const curSchema = db.prepare('PRAGMA user_version').get().user_version || 0;
  ensureColumn(db, 'devices', 'machine_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'pairings', 'machine_id', "TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE INDEX IF NOT EXISTS idx_devices_machine ON devices(machine_id)');
  ensureColumn(db, 'devices', 'mac_address', "TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE INDEX IF NOT EXISTS idx_devices_mac ON devices(mac_address)');
  if (curSchema < SCHEMA_VERSION) {
    ensureColumn(db, 'classes', 'read_code', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'classes', 'edit_code', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'classes', 'enroll_code', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'classes', 'token_version', 'INTEGER NOT NULL DEFAULT 1');
    ensureColumn(db, 'devices', 'mac_address', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'devices', 'clone_alert', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'pairings', 'mac_address', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'pairings', 'claimed_at', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn(db, 'provisioning_rules', 'match_type', "TEXT NOT NULL DEFAULT 'mac'");
    ensureColumn(db, 'provisioning_rules', 'pattern', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'provisioning_rules', 'device_name_template', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(db, 'provisioning_rules', 'enabled', 'INTEGER NOT NULL DEFAULT 1');
    ensureColumn(db, 'plugins', 'has_node_runtime', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn(db, 'plugins', 'allow_node', 'INTEGER NOT NULL DEFAULT 0');

    // Backfill separate read/edit/enroll codes for migrated classes
    const clsRows = db.prepare("SELECT id, join_code, read_code, edit_code, enroll_code FROM classes").all();
    for (const c of clsRows) {
      const readCode = c.read_code || generateJoinCode(8);
      const editCode = c.edit_code || generateJoinCode(8);
      const enrollCode = c.enroll_code || c.join_code || generateJoinCode(8);
      db.prepare('UPDATE classes SET read_code = ?, edit_code = ?, enroll_code = ? WHERE id = ?').run(
        readCode,
        editCode,
        enrollCode,
        c.id
      );
    }
    // Legacy mirror downloads could be cached without verifying an upstream digest.
    if (curSchema < 4) {
      db.exec("UPDATE update_assets SET cached=0, sha256='', local_path='', cached_at=0 WHERE upstream_url<>''");
    }
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    logger.info('SQLite schema migrated', { from: curSchema, to: SCHEMA_VERSION });
  }

  function getKv(key, fallback = null) {
    const row = db.prepare('SELECT value_json FROM kv_settings WHERE key = ?').get(key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value_json);
    } catch {
      return fallback;
    }
  }

  function setKv(key, value) {
    const now = Date.now();
    db.prepare(
      `INSERT INTO kv_settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    ).run(key, JSON.stringify(value), now);
  }

  function nextPolicySeq() {
    const cur = Number(getKv('policy_seq', 1)) || 1;
    const next = cur + 1;
    setKv('policy_seq', next);
    return next;
  }

  function addAudit(actor, action, target = '', detail = {}, ip = '') {
    db.prepare(
      'INSERT INTO audit_logs (actor, action, target, detail_json, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(String(actor || 'system'), String(action), String(target || ''), JSON.stringify(detail || {}), String(ip || ''), Date.now());
  }

  // Bootstrap defaults or env-driven auto-initialization & reliable legacy homework.json migration
  const existingOrg = getKv('org');
  const legacyFile = join(dataDir, 'homework.json');
  let migrationReport = getKv('legacy_migration_report', null);

  function parseLegacyFile(filePath) {
    if (!existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
      return { ok: true, data: parsed };
    } catch (err) {
      logger.error('Legacy homework.json parse failed', { filePath, error: err.message });
      return { ok: false, error: err.message };
    }
  }

  if (!existingOrg) {
    const now = Date.now();
    const envOrgName = (env.ORG_NAME || env.SCHOOL_NAME || env.SERVICE_NAME || '').trim();
    const envAdminUser = (env.ADMIN_USERNAME || 'admin').trim();
    const envAdminPass = (env.ADMIN_PASSWORD || '').trim();
    const legacyCode = (env.AUTH_CODE || '').trim();
    const hasAutoSetup = Boolean(envOrgName && envAdminPass);

    setKv('org', {
      initialized: hasAutoSetup,
      name: envOrgName || (legacyCode ? '作业帖集控中心' : ''),
      subtitle: (env.ORG_SUBTITLE || '智慧教室每日作业集控平台').trim(),
      allowPairingCode: true,
      allowClassJoinCode: true,
      allowOpenRequest: true,
      autoApprove: env.AUTO_APPROVE === '1',
      unenrollCodeHash: env.UNENROLL_CODE ? hashClientPin(env.UNENROLL_CODE) : '',
      localExitPinHash: env.LOCAL_EXIT_PIN ? hashClientPin(env.LOCAL_EXIT_PIN) : '',
      publicWebBoard: env.PUBLIC_READ === '1',
      publicWindowDays: Math.max(1, Math.min(30, Number(env.PUBLIC_RECENT_DAYS || 7) || 7)),
      defaultTheme: 'light',
      createdAt: now,
    });

    if (envAdminPass) {
      db.prepare(
        'INSERT OR IGNORE INTO admins (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(randomId('adm'), envAdminUser, hashPassword(envAdminPass), 'owner', now);
    }

    const legacyParsed = parseLegacyFile(legacyFile);
    if (legacyParsed && !legacyParsed.ok) {
      migrationReport = { status: 'error', error: legacyParsed.error, ts: now };
      setKv('legacy_migration_report', migrationReport);
    }
    const legacyBoard = legacyParsed?.ok
      ? legacyParsed.data
      : { revision: 0, subjects: [], archivedSubjects: [], days: {} };

    if (legacyCode || legacyParsed?.ok) {
      const defaultClassName = (env.DEFAULT_CLASS_NAME || '默认班级').trim();
      const defaultEnrollCode = /^\d{6}$/.test(legacyCode) ? legacyCode : generateJoinCode(8);
      db.prepare(
        `INSERT OR IGNORE INTO classes
          (id, slug, name, grade, join_code, read_code, edit_code, enroll_code, token_version, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, ?, ?, ?, ?)`
      ).run(
        'default',
        'default',
        defaultClassName,
        (env.DEFAULT_CLASS_GRADE || '').trim(),
        defaultEnrollCode,
        generateJoinCode(8),
        generateJoinCode(8),
        defaultEnrollCode,
        env.PUBLIC_READ === '1' ? 1 : 0,
        Number.isSafeInteger(legacyBoard.revision) ? legacyBoard.revision : 0,
        JSON.stringify(legacyBoard),
        now,
        now
      );
      // H23: Rename legacy homework.json after successful migration so downgrade/upgrade cannot fork data
      if (legacyParsed?.ok) {
        try {
          renameSync(legacyFile, `${legacyFile}.migrated.${now}`);
          migrationReport = { status: 'imported', classId: 'default', revision: legacyBoard.revision || 0, ts: now };
          setKv('legacy_migration_report', migrationReport);
          logger.info('Migrated legacy homework.json into SQLite default class', migrationReport);
        } catch (err) {
          logger.warn('Could not rename migrated homework.json', { error: err.message });
        }
      }
    }
  } else if (env.AUTH_CODE) {
    // Ensure 'default' class exists when booting with AUTH_CODE against an existing data dir
    const hasDefault = db.prepare('SELECT id FROM classes WHERE id = ?').get('default');
    if (!hasDefault) {
      const now = Date.now();
      const emptyBoard = { revision: 0, subjects: [], archivedSubjects: [], days: {} };
      const enrollCode = /^\d{6}$/.test(env.AUTH_CODE) ? env.AUTH_CODE : generateJoinCode(8);
      db.prepare(
        `INSERT INTO classes (id, slug, name, grade, join_code, read_code, edit_code, enroll_code, token_version, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
         VALUES ('default', 'default', '默认班级', '', ?, ?, ?, ?, 1, ?, 0, 0, 0, ?, ?, ?)`
      ).run(
        enrollCode,
        generateJoinCode(8),
        generateJoinCode(8),
        enrollCode,
        env.PUBLIC_READ === '1' ? 1 : 0,
        JSON.stringify(emptyBoard),
        now,
        now
      );
    }
  }

  // Ensure default global policy, update policy, and AI config exist
  if (!db.prepare("SELECT 1 FROM policies WHERE scope = 'global' AND target_id = ''").get()) {
    db.prepare(
      "INSERT INTO policies (scope, target_id, policy_json, version, updated_at) VALUES ('global', '', '{}', 1, ?)"
    ).run(Date.now());
  }
  if (!getKv('policy_seq')) setKv('policy_seq', 1);

  if (!getKv('update_policy')) {
    setKv('update_policy', {
      mode: 'off', // 'off' | 'latest' | 'pinned'
      targetVersion: '',
      targetTag: '',
      rollbackVersion: '',
      preferServerDownload: true,
      allowSkip: true, // F1: safe default so classrooms are never bricked
      includePreRelease: false,
      scope: 'global',
      targetClassIds: [],
      message: '学校集控管理员已推送新版本，建议在课间完成更新。',
      updateSource: env.UPDATE_SOURCE || 'auto', // 'auto' (Gitee first) | 'gitee' | 'github'
      giteeOwner: env.GITEE_OWNER || 'x3678',
      giteeRepo: env.GITEE_REPO || 'zuoyetie-flutter',
      githubOwner: env.GITHUB_OWNER || 'cyychenyiyicyy',
      githubRepo: env.GITHUB_REPO || 'zuoyetie',
      mirrorPrefix: env.UPDATE_MIRROR || 'https://gh-proxy.com/',
    });
  }

  if (!getKv('ai_config')) {
    const llmProviders = [];
    if (env.LLM_URL && env.LLM_KEY && env.LLM_MODEL) {
      llmProviders.push({
        id: 'env-llm',
        name: '环境变量 LLM',
        baseUrl: env.LLM_URL,
        apiKey: env.LLM_KEY,
        model: env.LLM_MODEL,
        enabled: true,
      });
    }
    const asrProviders = [];
    if (env.ASR_URL && env.ASR_KEY && env.ASR_MODEL) {
      asrProviders.push({
        id: 'env-asr',
        name: '环境变量 ASR',
        baseUrl: env.ASR_URL,
        apiKey: env.ASR_KEY,
        model: env.ASR_MODEL,
        enabled: true,
      });
    }
    setKv('ai_config', {
      enabled: Boolean(llmProviders.length || asrProviders.length),
      llmProviders,
      asrProviders,
      dailyQuotaPerClass: 300,
      maxPerDevicePerMin: 20,
      allowAiLab: true,
      allowVoiceAi: true,
    });
  }

  // H20: Consistent full backup (SQLite VACUUM INTO + plugin bundles) & restore
  function createFullBackupBuffer() {
    const snapPath = join(dataDir, `.backup-snap-${Date.now()}-${randomBytes(4).toString('hex')}.db`);
    try {
      db.exec(`VACUUM INTO '${snapPath.replace(/'/g, "''")}'`);
      const sqliteBytes = readFileSync(snapPath);
      const pluginBundles = {};
      const pluginsStore = join(dataDir, 'plugins-store');
      if (existsSync(pluginsStore)) {
        for (const ent of readdirSync(pluginsStore, { withFileTypes: true })) {
          if (!ent.isDirectory()) continue;
          const bf = join(pluginsStore, ent.name, 'bundle.json');
          if (existsSync(bf)) pluginBundles[ent.name] = readFileSync(bf, 'utf8');
        }
      }
      const themePacks = {};
      const themesStore = join(dataDir, 'themes-store');
      if (existsSync(themesStore)) {
        for (const ent of readdirSync(themesStore, { withFileTypes: true })) {
          if (!ent.isFile() || !ent.name.endsWith('.zytheme')) continue;
          const id = ent.name.slice(0, -'.zytheme'.length);
          themePacks[id] = readFileSync(join(themesStore, ent.name), 'utf8');
        }
      }
      const payload = {
        format: 'zuoyetie-central-backup/v2',
        serverVersion: SERVER_VERSION,
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        signingPem: readFileSync(join(dataDir, 'central-signing.pem'), 'utf8'),
        sqliteBase64: sqliteBytes.toString('base64'),
        pluginBundles,
        themePacks,
      };
      return gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 6 });
    } finally {
      try { if (existsSync(snapPath)) unlinkSync(snapPath); } catch {}
    }
  }

  function restoreFullBackupBuffer(rawBytes) {
    let parsed;
    try {
      const text = rawBytes[0] === 0x1f && rawBytes[1] === 0x8b
        ? gunzipSync(rawBytes, {maxOutputLength: 512 * 1024 * 1024}).toString('utf8')
        : rawBytes.toString('utf8');
      parsed = JSON.parse(text);
    } catch {
      throw Object.assign(new Error('备份文件格式无效或已损坏'), { status: 400 });
    }
    if (parsed?.format !== 'zuoyetie-central-backup/v2' || typeof parsed.sqliteBase64 !== 'string') {
      throw Object.assign(new Error('仅支持作业帖集控 v2 全量备份包'), { status: 400 });
    }
    const dbBuf = Buffer.from(parsed.sqliteBase64, 'base64');
    if (dbBuf.length < 4096 || dbBuf.subarray(0, 15).toString('ascii') !== 'SQLite format 3') {
      throw Object.assign(new Error('备份中的 SQLite 数据校验失败'), { status: 400 });
    }
    let restoredKey;
    if (typeof parsed.signingPem !== 'string' || !parsed.pluginBundles || typeof parsed.pluginBundles !== 'object' || Array.isArray(parsed.pluginBundles)) {
      throw Object.assign(new Error('备份缺少签名身份或插件清单'), {status:400});
    }
    {
      try {
        restoredKey = createPrivateKey(parsed.signingPem);
        if (restoredKey.asymmetricKeyType !== 'ed25519') throw Error();
      } catch { throw Object.assign(new Error('备份签名身份无效'), {status:400}); }
    }
    const tmpDb = join(dataDir, `.restore-${Date.now()}.db`);
    writeFileSync(tmpDb, dbBuf, {mode:0o600,flag:'wx'});
    try {
      // Verify SQLite integrity before restoring tables
      const src = new DatabaseSync(tmpDb, { readOnly: true });
      const chk = src.prepare('PRAGMA quick_check').get();
      if (chk?.quick_check !== 'ok') {
        src.close();
        throw new Error('SQLite quick_check failed');
      }
      src.close();
    } catch (err) {
      try { unlinkSync(tmpDb); } catch {}
      throw Object.assign(new Error(`备份数据库损坏：${err.message}`), { status: 400 });
    }

    // Online table-level atomic restore via ATTACH DATABASE (works without restarting HTTP server!)
    db.exec(`ATTACH DATABASE '${tmpDb.replace(/'/g, "''")}' AS restore_src`);
    try {
      db.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
      const optionalTables = new Set(['theme_packs', 'theme_assignments']);
      const tables = [
        'kv_settings', 'admins', 'classes', 'archived_boards', 'devices', 'provisioning_rules',
        'invites', 'policies', 'policy_history', 'announcements', 'commands', 'command_acks',
        'plugins', 'plugin_assignments', 'theme_packs', 'theme_assignments', 'update_releases', 'update_assets', 'audit_logs', 'ai_usage_logs',
      ];
      for (const tbl of tables) {
        const exists = db.prepare("SELECT 1 FROM restore_src.sqlite_master WHERE type='table' AND name=?").get(tbl);
        if (!exists) {
          if (optionalTables.has(tbl)) {
            db.exec(`DELETE FROM main.${tbl};`);
            continue;
          }
          throw Object.assign(new Error('备份缺少数据表 ' + tbl), {status:400});
        }
        const dstCols = db.prepare(`PRAGMA main.table_info(${tbl})`).all().map((c) => c.name);
        const srcCols = db.prepare(`PRAGMA restore_src.table_info(${tbl})`).all().map((c) => c.name);
        const common = dstCols.filter((c) => srcCols.includes(c));
        if (common.length !== dstCols.length) throw Object.assign(new Error('备份表结构不完整 ' + tbl), {status:400});
        const colList = common.join(', ');
        db.exec(`DELETE FROM main.${tbl}; INSERT INTO main.${tbl} (${colList}) SELECT ${colList} FROM restore_src.${tbl};`);
      }
      db.exec("UPDATE update_assets SET local_path='', cached=0 WHERE cached=1");
      if (db.prepare('PRAGMA restore_src.user_version').get().user_version < 4) {
        db.exec("UPDATE update_assets SET sha256='' WHERE upstream_url<>''");
      }
      db.exec('DELETE FROM admin_sessions; DELETE FROM web_sessions; DELETE FROM mobile_qr_tickets; DELETE FROM pairings;');
      const invalid = message => Object.assign(new Error(message), {status:400});
      if (db.prepare('PRAGMA main.foreign_key_check').get()) throw invalid('备份存在无效关联');
      if (!db.prepare('SELECT 1 FROM admins').get() && db.prepare('SELECT 1 FROM classes').get()) throw invalid('备份缺少管理员');
      const generation = JSON.stringify(randomBytes(16).toString('hex'));
      mkdirSync(journal, {mode:0o700});
      writeFileSync(join(journal, 'generation'), generation);
      const staged = join(journal, 'next');
      mkdirSync(staged);
      for (const row of db.prepare('SELECT id,bundle_sha256 FROM plugins').all()) {
        const json = parsed.pluginBundles[row.id];
        if (!/^[a-z0-9][a-z0-9._-]{2,64}$/i.test(row.id) || row.id.includes('..') || typeof json !== 'string') throw invalid('插件包缺失或标识无效');
        let bundle;
        try { bundle = JSON.parse(json); } catch { throw invalid('插件包格式错误'); }
        const {id, version, hasNodeRuntime, manifest, files} = bundle;
        if (id !== row.id || sha256Hex(JSON.stringify({id,version,hasNodeRuntime,manifest,files})) !== row.bundle_sha256) throw invalid('插件包与数据库不匹配');
        mkdirSync(join(staged,id));
        writeFileSync(join(staged,id,'bundle.json'), json);
      }
      const stagedThemes = join(journal, 'next-themes');
      mkdirSync(stagedThemes);
      const backupThemes = parsed.themePacks && typeof parsed.themePacks === 'object' ? parsed.themePacks : {};
      for (const row of db.prepare('SELECT id,pack_sha256 FROM theme_packs').all()) {
        const json = backupThemes[row.id];
        if (!/^[a-z][a-z0-9_-]{0,47}$/.test(row.id) || typeof json !== 'string') throw invalid('主题包缺失或标识无效');
        if (sha256Hex(json) !== row.pack_sha256) throw invalid('主题包与数据库不匹配');
        writeFileSync(join(stagedThemes, `${row.id}.zytheme`), json, 'utf8');
      }
      db.prepare("INSERT OR REPLACE INTO kv_settings (key,value_json,updated_at) VALUES ('restore_generation',?,?)").run(generation, Date.now());
      writeFileSync(join(journal,'next.pem'),restoredKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});
      mkdirSync(pluginPath, {recursive:true});
      renameSync(pluginPath,join(journal,'previous-plugins'));
      renameSync(staged,pluginPath);
      mkdirSync(themePath, {recursive:true});
      renameSync(themePath,join(journal,'previous-themes'));
      renameSync(stagedThemes,themePath);
      renameSync(signingPath,join(journal,'previous.pem'));
      renameSync(join(journal,'next.pem'),signingPath);
      db.exec('COMMIT');
      signing.activate(restoredKey);
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      settleRestore();
      if (err.status === 400) throw err;
      throw Object.assign(new Error('恢复失败：' + err.message), { status: 500 });
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
      try { db.exec('DETACH DATABASE restore_src'); } catch {}
      try { unlinkSync(tmpDb); } catch {}
    }
    settleRestore();
    logger.info('Restored full central control backup', { exportedAt: parsed.exportedAt });
    return { ok: true, exportedAt: parsed.exportedAt };
  }

  // M22: Periodic retention cleanup + disk stats
  function runRetentionCleanup() {
    const now = Date.now();
    try {
      db.prepare('DELETE FROM pairings WHERE expires_at < ?').run(now - 7 * 24 * 3600 * 1000);
      db.prepare('DELETE FROM commands WHERE created_at < ?').run(now - 30 * 24 * 3600 * 1000);
      db.prepare('DELETE FROM ai_usage_logs WHERE created_at < ?').run(now - 90 * 24 * 3600 * 1000);
      db.prepare('DELETE FROM web_sessions WHERE expires_at < ? OR revoked = 1').run(now);
      db.prepare('DELETE FROM mobile_qr_tickets WHERE expires_at < ? OR (revoked = 1 AND created_at < ?)').run(
        now - 24 * 3600 * 1000,
        now - 24 * 3600 * 1000
      );
      db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(now);
      db.prepare(
        'DELETE FROM audit_logs WHERE id NOT IN (SELECT id FROM audit_logs ORDER BY id DESC LIMIT 5000)'
      ).run();
    } catch (err) {
      logger.error('Retention cleanup failed', { error: err.message });
    }
  }

  function getDiskStats() {
    const dbBytes = existsSync(dbPath) ? statSync(dbPath).size : 0;
    const walPath = `${dbPath}-wal`;
    const walBytes = existsSync(walPath) ? statSync(walPath).size : 0;
    const updatesBytes = dirSizeBytes(join(dataDir, 'updates-cache'));
    const pluginsBytes = dirSizeBytes(join(dataDir, 'plugins-store'));
    const themesBytes = dirSizeBytes(join(dataDir, 'themes-store'));
    const logsBytes = dirSizeBytes(logsDir);
    return {
      dbBytes: dbBytes + walBytes,
      updatesBytes,
      pluginsBytes,
      themesBytes,
      logsBytes,
      totalBytes: dbBytes + walBytes + updatesBytes + pluginsBytes + themesBytes + logsBytes,
    };
  }

  return {
    db,
    dbPath,
    secretKey,
    legacyAiSecretKey,
    signing,
    dataDir,
    logger,
    getKv,
    setKv,
    nextPolicySeq,
    addAudit,
    createFullBackupBuffer,
    restoreFullBackupBuffer,
    runRetentionCleanup,
    getDiskStats,
    close: () => {
      try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
      db.close();
    },
  };
}
