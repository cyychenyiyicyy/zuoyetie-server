import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, createHash, scryptSync } from 'node:crypto';
import { join } from 'node:path';

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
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

export function generateJoinCode() {
  const num = randomBytes(4).readUInt32BE(0) % 900000 + 100000;
  return String(num);
}

export function openDatabase(dataDir, env = {}) {
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(join(dataDir, 'updates-cache'), { recursive: true });
  mkdirSync(join(dataDir, 'plugins-store'), { recursive: true });

  const keyFile = join(dataDir, 'server-secret.key');
  if (!existsSync(keyFile)) {
    writeFileSync(keyFile, randomBytes(32), { mode: 0o600, flag: 'wx' });
  }
  const secretKey = readFileSync(keyFile);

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
      public_read INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL DEFAULT 0,
      board_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_classes_slug ON classes(slug);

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
      ip TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      meta_json TEXT NOT NULL DEFAULT '{}',
      enrolled_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_devices_class ON devices(class_id);
    CREATE INDEX IF NOT EXISTS idx_devices_token ON devices(token_hash);

    CREATE TABLE IF NOT EXISTS pairings (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT '',
      os_version TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '',
      machine_id TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      preferred_class_id TEXT,
      assigned_class_id TEXT,
      issued_device_id TEXT,
      issued_token TEXT,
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

  function addAudit(actor, action, target = '', detail = {}, ip = '') {
    db.prepare(
      'INSERT INTO audit_logs (actor, action, target, detail_json, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(String(actor || 'system'), String(action), String(target || ''), JSON.stringify(detail || {}), String(ip || ''), Date.now());
  }

  // Bootstrap defaults or env-driven auto-initialization & legacy homework.json migration
  const existingOrg = getKv('org');
  if (!existingOrg) {
    const now = Date.now();
    const envOrgName = (env.ORG_NAME || env.SCHOOL_NAME || env.SERVICE_NAME || '').trim();
    const envAdminUser = (env.ADMIN_USERNAME || 'admin').trim();
    const envAdminPass = (env.ADMIN_PASSWORD || '').trim();
    const legacyCode = (env.AUTH_CODE || '').trim();
    const hasAutoSetup = Boolean(envOrgName && envAdminPass);

    setKv('org', {
      initialized: hasAutoSetup || Boolean(legacyCode && !envAdminPass && envOrgName),
      name: envOrgName || (legacyCode ? '作业帖集控中心' : ''),
      subtitle: (env.ORG_SUBTITLE || '智慧教室每日作业集控平台').trim(),
      allowPairingCode: true,
      allowClassJoinCode: true,
      allowOpenRequest: true,
      autoApprove: env.AUTO_APPROVE === '1',
      unenrollCodeHash: env.UNENROLL_CODE ? hashPassword(env.UNENROLL_CODE) : '',
      publicWebBoard: true,
      defaultTheme: 'light',
      createdAt: now,
    });

    if (envAdminPass) {
      db.prepare(
        'INSERT OR IGNORE INTO admins (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(randomId('adm'), envAdminUser, hashPassword(envAdminPass), 'owner', now);
    }

    // Legacy single-class migration (compat with v1.x homework.json & AUTH_CODE)
    const legacyFile = join(dataDir, 'homework.json');
    let legacyBoard = { revision: 0, subjects: [], archivedSubjects: [], days: {} };
    let hasLegacyFile = false;
    if (existsSync(legacyFile)) {
      try {
        legacyBoard = JSON.parse(readFileSync(legacyFile, 'utf8'));
        hasLegacyFile = true;
      } catch {
        // Ignore corrupted legacy file if unreadable
      }
    }

    if (legacyCode || hasLegacyFile) {
      const defaultClassName = (env.DEFAULT_CLASS_NAME || '默认班级').trim();
      const defaultJoinCode = /^\d{6}$/.test(legacyCode) ? legacyCode : generateJoinCode();
      db.prepare(
        `INSERT OR IGNORE INTO classes
          (id, slug, name, grade, join_code, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`
      ).run(
        'default',
        'default',
        defaultClassName,
        (env.DEFAULT_CLASS_GRADE || '').trim(),
        defaultJoinCode,
        env.PUBLIC_READ === '1' ? 1 : 0,
        Number.isSafeInteger(legacyBoard.revision) ? legacyBoard.revision : 0,
        JSON.stringify(legacyBoard),
        now,
        now
      );
    }
  } else if (env.AUTH_CODE) {
    // Ensure 'default' class exists when booting with AUTH_CODE against an existing data dir
    const hasDefault = db.prepare('SELECT id FROM classes WHERE id = ?').get('default');
    if (!hasDefault) {
      const now = Date.now();
      const emptyBoard = { revision: 0, subjects: [], archivedSubjects: [], days: {} };
      db.prepare(
        `INSERT INTO classes (id, slug, name, grade, join_code, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
         VALUES ('default', 'default', '默认班级', '', ?, ?, 0, 0, 0, ?, ?, ?)`
      ).run(
        /^\d{6}$/.test(env.AUTH_CODE) ? env.AUTH_CODE : generateJoinCode(),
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

  if (!getKv('update_policy')) {
    setKv('update_policy', {
      mode: 'off', // 'off' | 'latest' | 'pinned'
      targetVersion: '',
      targetTag: '',
      preferServerDownload: true,
      allowSkip: false,
      includePreRelease: false,
      scope: 'global',
      targetClassIds: [],
      message: '学校集控管理员已推送新版本，请立即更新以继续使用。',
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
        exactUrl: true,
        apiKey: env.LLM_KEY,
        model: env.LLM_MODEL,
        session: env.LLM_SESSION || '',
        enabled: true,
      });
    }
    const asrProviders = [];
    if (env.ASR_URL && env.ASR_KEY && env.ASR_MODEL) {
      asrProviders.push({
        id: 'env-asr',
        name: '环境变量 ASR',
        baseUrl: env.ASR_URL,
        exactUrl: true,
        apiKey: env.ASR_KEY,
        model: env.ASR_MODEL,
        format: env.ASR_FORMAT || 'openai',
        enabled: true,
      });
    }
    setKv('ai_config', {
      enabled: Boolean(env.GLM_KEY || llmProviders.length || asrProviders.length),
      glmKey: env.GLM_KEY || '',
      useGlmFree: Boolean(env.GLM_KEY),
      llmProviders,
      asrProviders,
      dailyQuotaPerClass: 0, // 0 = unlimited
      allowAiLab: true,
      allowVoiceAi: true,
    });
  }

  return {
    db,
    secretKey,
    dataDir,
    getKv,
    setKv,
    addAudit,
    close: () => db.close(),
  };
}
