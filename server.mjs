import { isDeepStrictEqual } from 'node:util';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  SERVER_VERSION,
  generateJoinCode,
  hashClientPin,
  hashPassword,
  openDatabase,
  randomId,
  sha256Hex,
  shanghaiTodayKey,
  slugifyClass,
} from './src/db.mjs';
import {
  WEB_SESSION_TTL_SEC,
  adminCookieHeader,
  clientIp,
  createAuthHelpers,
  createRateLimiter,
  encodeJoinBundle,
  extractBearer,
  formatPairingCode,
  generateDeviceToken,
  generateInviteCode,
  generatePairingCode,
  generateQrTicket,
  isHttpsRequest,
  legacyAiToken,
  parseCookies,
  safeEqualStr,
  verifyPassword,
  webCookieHeader,
} from './src/auth.mjs';
import {
  DEFAULT_POLICY,
  listPolicyHistory,
  recordPolicyHistory,
  resolveEffectivePolicy,
  sanitizePolicyPatch,
} from './src/policy.mjs';
import {
  createHomeworkService,
  isValidDayKey,
  projectPublicBoard,
  sanitizeBoardForImport,
} from './src/homework.mjs';
import { createEventHub } from './src/sse.mjs';
import { createAiProxyService } from './src/ai_proxy.mjs';
import { createUpdateService } from './src/updates.mjs';
import { createPluginService } from './src/plugins.mjs';
import { createThemeService } from './src/themes.mjs';
import { FLUTTER_WEB_CSP, createStaticHandler } from './src/static.mjs';
import { buildLinuxInstallScript, buildWindowsInstallScript } from './src/installers.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
import { MAX_BOARD_BYTES as MAX_JSON_BYTES } from './src/homework.mjs';
const MAX_UPLOAD_BYTES = 260 * 1024 * 1024;
const MAX_BACKUP_BYTES = 256 * 1024 * 1024;
const DEVICE_ONLINE_WINDOW_MS = 90 * 1000;

function fail(status, message = 'Request failed') {
  throw Object.assign(new Error(message), { status });
}

async function readBody(req, max = MAX_JSON_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) fail(413, 'Payload too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, max = MAX_JSON_BYTES) {
  const bytes = await readBody(req, max);
  if (bytes.length === 0) return {};
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    fail(400, 'Invalid JSON body');
  }
}

function mergePolicyPatch(beforePatch, cleanPatch) {
  const next = {...beforePatch, ...cleanPatch};
  if (cleanPatch.subjectCards) {
    next.subjectCards = {...beforePatch.subjectCards};
    for (const [id,style] of Object.entries(cleanPatch.subjectCards)) {
      if (style === null) delete next.subjectCards[id];
      else next.subjectCards[id] = style;
    }
  }
  return next;
}

function splashKey(url) {
  const orientation = url.searchParams.get('orientation') || 'landscape';
  if (!['landscape','portrait'].includes(orientation)) fail(400, '无效的开屏方向');
  return orientation === 'portrait' ? 'launch_image_portrait' : 'launch_image';
}

function sendJson(res, status, data, extraHeaders = {}) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function normalizeMac(raw) {
  const hex = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-F]/g, '');
  if (hex.length !== 12) return '';
  return hex.match(/.{2}/g).join(':');
}

function normalizeIpForMatch(raw) {
  return String(raw || '').trim().replace(/^::ffff:/i, '');
}

function ipv4ToInt(ip) {
  const parts = normalizeIpForMatch(ip).split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    out = (out << 8) | n;
  }
  return out >>> 0;
}

function matchCidr(ip, cidr) {
  const [net, bitsStr] = String(cidr || '').split('/');
  const bits = Number(bitsStr);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(net);
  if (ipInt === null || netInt === null) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

function isMobileUserAgent(ua) {
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(String(ua || ''));
}

function requestOrigin(req) {
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const host = req.headers.host || '127.0.0.1:8080';
  return `${proto}://${host}`;
}

export function createApp(env = {}) {
  if (env.AUTH_CODE !== undefined && env.AUTH_CODE !== '') {
    if (!/^(?:\d{6}|[!-~]{16,256})$/.test(env.AUTH_CODE)) {
      throw new Error('AUTH_CODE must be six digits or 16-256 printable ASCII characters');
    }
  }

  const publicUrl = env.PUBLIC_BASE_URL ? new URL(env.PUBLIC_BASE_URL) : null;
  if (publicUrl && (!/^https?:$/.test(publicUrl.protocol) || publicUrl.username || publicUrl.password ||
      publicUrl.search || publicUrl.hash || !/^\/[A-Za-z0-9_./~-]*$/.test(publicUrl.pathname))) {
    throw new Error('Invalid PUBLIC_BASE_URL');
  }
  const publicPath = publicUrl?.pathname.replace(/\/+$/, '') || '';
  const externalOrigin = req => publicUrl ? publicUrl.origin + publicPath : requestOrigin(req);
  const sessionCookie = (token, req, age) => adminCookieHeader(token, req, age, publicPath + '/', publicUrl?.protocol === 'https:');
  const webSessionCookie = (token, req, age = WEB_SESSION_TTL_SEC) =>
    webCookieHeader(token, req, age, publicPath + '/', publicUrl?.protocol === 'https:');
  const dataDir = env.DATA_DIR || './data';
  const store = openDatabase(dataDir, env);
  const { db, legacyAiSecretKey, signing, logger, getKv, setKv, nextPolicySeq, addAudit } = store;

  const events = createEventHub();
  const auth = createAuthHelpers(store, env);
  const homework = createHomeworkService(store, events);
  const aiProxy = createAiProxyService(store);
  // Optional cutover barrier. Preserve history; only subsequent explicit
  // admin actions can start a classroom update after a server-only release.
  const updateCutoff = Number(env.DEVICE_UPDATE_CUTOFF_MS || 0);
  if (!Number.isSafeInteger(updateCutoff) || updateCutoff < 0) throw new Error('Invalid DEVICE_UPDATE_CUTOFF_MS');
  const updates = createUpdateService(store, events, { updateCutoff });
  const plugins = createPluginService(store, events);
  const themes = createThemeService(store, events);

  const legacyLimiter = createRateLimiter({ windowMs: 600000, maxPerIp: 8, maxTotal: 80 });
  const adminLoginLimiter = createRateLimiter({ windowMs: 600000, maxPerIp: 12, maxTotal: 120 });
  const enrollLimiter = createRateLimiter({ windowMs: 600000, maxPerIp: 30, maxTotal: 300 });
  const mobileQrCreateLimiter = createRateLimiter({ windowMs: 600000, maxPerIp: 60, maxTotal: 600 });
  const mobileQrRedeemLimiter = createRateLimiter({ windowMs: 600000, maxPerIp: 25, maxTotal: 250 });

  const adminStatic = createStaticHandler(join(__dirname, 'public', 'admin'), { spaFallback: 'index.html', publicPath });
  const boardRoot = join(__dirname, 'public', 'board');
  const boardStatic = createStaticHandler(boardRoot, { spaFallback: 'index.html', publicPath, allowSameOriginFrame: true });
  const appCandidate =
    env.WEB_ROOT && existsSync(join(env.WEB_ROOT, 'flutter_bootstrap.js'))
      ? env.WEB_ROOT
      : existsSync(join(__dirname, 'public', 'app', 'flutter_bootstrap.js'))
        ? join(__dirname, 'public', 'app')
        : null;
  const flutterAppStatic = appCandidate
    ? createStaticHandler(appCandidate, {
        spaFallback: 'index.html',
        publicPath,
        csp: FLUTTER_WEB_CSP,
        allowSameOriginFrame: true,
      })
    : null;
  const unifiedWebStatic = flutterAppStatic || boardStatic;

  // M22: Periodic retention cleanup every 6 hours
  const cleanupTimer = setInterval(() => store.runRetentionCleanup(), 6 * 3600 * 1000);
  cleanupTimer.unref?.();

  function getOrg() {
    return getKv('org', {
      initialized: false,
      name: '',
      subtitle: '智慧教室每日作业集控平台',
      allowPairingCode: true,
      allowClassJoinCode: true,
      allowOpenRequest: true,
      allowAutoProvision: true,
      autoApprove: false,
      unenrollCodeHash: '',
      publicWebBoard: true,
      publicWindowDays: 7,
      defaultTheme: 'light',
    });
  }

  function signCommandObject(cmd) {
    const canonical = JSON.stringify({
      id: cmd.id,
      scope: cmd.scope,
      targetId: cmd.targetId || '',
      type: cmd.type,
      payload: cmd.payload || {},
      createdAt: cmd.createdAt,
      expiresAt: cmd.expiresAt || 0,
    });
    return {
      ...cmd,
      signature: signing ? signing.sign(canonical) : '',
    };
  }

  function getActiveAnnouncements(classId = '', deviceId = '') {
    const now = Date.now();
    const rows = db
      .prepare('SELECT * FROM announcements WHERE enabled = 1 ORDER BY pinned DESC, updated_at DESC')
      .all();
    return rows
      .filter((r) => {
        if (r.starts_at > 0 && now < r.starts_at) return false;
        if (r.ends_at > 0 && now > r.ends_at) return false;
        if (r.scope === 'global') return true;
        if (r.scope === 'class' && classId && r.target_id === classId) return true;
        if (r.scope === 'device' && deviceId && r.target_id === deviceId) return true;
        return false;
      })
      .map((r) => ({
        id: r.id,
        scope: r.scope,
        targetId: r.target_id,
        text: r.text,
        detail: r.detail,
        tone: r.tone,
        speed: r.speed,
        closable: Boolean(r.closable),
        pinned: Boolean(r.pinned),
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        updatedAt: r.updated_at,
      }));
  }

  /**
   * H3: Only return commands created AFTER device enrollment (`c.created_at >= device.enrolled_at`)
   * so newly joined classrooms never execute stale historical commands!
   */
  function getPendingCommandsForDevice(device) {
    const now = Date.now();
    const enrolledAt = Number(device.enrolled_at || 0);
    const legacyCutoff = now - 7 * 24 * 3600 * 1000;
    const rows = db
      .prepare(
        `SELECT c.* FROM commands c
         LEFT JOIN command_acks a ON a.command_id = c.id AND a.device_id = ?
         WHERE a.command_id IS NULL
           AND c.created_at >= ?
           AND (c.type NOT IN ('check_update', 'restart_update') OR c.created_at > ?)
           AND ((c.expires_at > ?) OR (c.expires_at = 0 AND c.created_at > ?))
           AND (c.scope = 'global'
                OR (c.scope = 'class' AND c.target_id = ?)
                OR (c.scope = 'device' AND c.target_id = ?))
         ORDER BY c.created_at ASC
         LIMIT 30`
      )
      .all(device.id, enrolledAt, updateCutoff, now, legacyCutoff, device.class_id || '', device.id);
    return rows.map((r) =>
      signCommandObject({
        id: r.id,
        scope: r.scope,
        targetId: r.target_id,
        type: r.type,
        payload: JSON.parse(r.payload_json || '{}'),
        createdAt: r.created_at,
        expiresAt: r.expires_at,
      })
    );
  }

  let lastSignedTime = 0;
  function ensureWritable(classId, deviceId = '') {
    if (resolveEffectivePolicy(db, {classId, deviceId}).policy.readOnlyMode) fail(403, '管理员已开启只读模式');
  }
  function checkBoardPolicy(classId, next, deviceId = '') {
    const { policy } = resolveEffectivePolicy(db, { classId, deviceId });
    if (policy.readOnlyMode) fail(403, '管理员已开启只读模式');
    if (!policy.lockSubjects) return;
    const { board } = homework.getBoard(classId);
    if (next?.revision !== board.revision) fail(409, '请先刷新看板');
    if (!Array.isArray(next.subjects) || !Array.isArray(next.archivedSubjects)) fail(400, '科目格式无效');
    // Managed overrides can be materialized by clients. Compare the remaining subjects by ID.
    const managed = new Map((policy.managedSubjects || []).map(x => [x.id, x]));
    const other = list => list.filter(x => !managed.has(x?.id)).sort((a,b) => String(a?.id).localeCompare(String(b?.id)));
    const archived = list => list.filter(id => !managed.has(id)).sort();
    if (!isDeepStrictEqual(other(next.subjects), other(board.subjects)) ||
        !isDeepStrictEqual(archived(next.archivedSubjects), archived(board.archivedSubjects))) fail(403, '科目由学校管理');
    // Materialize only the administrator-defined overrides for managed IDs.
    next.subjects = [...other(board.subjects), ...[...managed.values()].map(x => ({
      id: x.id, name: x.name.trim(), short: [...(x.short?.trim() || [...x.name.trim()][0])].slice(0,2).join(''),
      icon: x.icon ?? 0, color: x.color ?? 0,
    }))];
    next.archivedSubjects = archived(board.archivedSubjects);
  }

  function recheckDevice(req, classId) {
    const device = requireDevice(req);
    if (device.class_id !== classId || device.class_archived) fail(409, '设备所属班级已更改');
    ensureWritable(classId, device.id);
  }

  function checkCodes(codes, except = '') {
    const used = new Set(db.prepare('SELECT enroll_code, join_code, read_code, edit_code FROM classes WHERE id <> ?').all(except).flatMap(Object.values).filter(Boolean));
    for (const code of codes) {
      if (used.has(code)) fail(409, '各班的绑定码、只读码和编辑码不能重复');
      used.add(code);
    }
  }
  const pairLimiter = createRateLimiter({windowMs: 600000, maxPerIp: 60, maxTotal: 500});
  function guardPair(body, ip) {
    if (!pairLimiter.check(ip)) fail(429, '配对请求过于频繁');
    pairLimiter.recordFailure(ip);
    if (!String(body.machineId || '').trim() && !normalizeMac(body.macAddress)) fail(400, '缺少机器编号或 MAC');
  }
  function buildDeviceState(device, req) {
    const org = getOrg();
    const { policy, policyVersion } = resolveEffectivePolicy(db, {
      classId: device.class_id || '',
      deviceId: device.id,
    });
    // H24: Provide effective local offline emergency exit PIN hash (layer override or org unenroll code)
    const effectiveExitPinHash = policy.localExitPinHash || org.unenrollCodeHash || '';
    const enrichedPolicy = {
      ...policy,
      localExitPinHash: effectiveExitPinHash,
      hasLocalExitPin: Boolean(effectiveExitPinHash),
    };

    const announcements = getActiveAnnouncements(device.class_id || '', device.id);
    const managedPlugins = plugins.resolveForDevice({
      scenes: req.headers['x-zyt-scene'] === '1',
      mortise: req.headers['x-zyt-mortise'] === '1',
      classId: device.class_id || '',
      deviceId: device.id,
    });
    const managedThemes = themes.resolveForDevice({ classId: device.class_id || '', deviceId: device.id });
    const updateDirective = updates.resolveForDevice({
      deviceId: device.id,
      classId: device.class_id || '',
      platform: device.platform || '',
    });
    const aiCfg = aiProxy.getEffectiveConfig();
    const pendingCommands = getPendingCommandsForDevice(device);

    const state = {
      tokenHash: device.token_hash,
      serverVersion: SERVER_VERSION,
      serverTime: (lastSignedTime = Math.max(Date.now(), lastSignedTime + 1)),
      signingPublicKey: signing.publicKeyBase64,
      org: {
        name: org.name || '作业帖集控中心',
        subtitle: org.subtitle || '',
      },
      class: device.class_id
        ? {
            id: device.class_id,
            name: device.class_name || device.class_id,
            slug: device.class_slug || device.class_id,
            grade: device.class_grade || '',
            publicRead: Boolean(device.class_public_read),
            revision: device.class_revision || 0,
            archived: Boolean(device.class_archived),
          }
        : null,
      device: {
        id: device.id,
        name: device.name,
        status: device.status,
        machineId: device.machine_id || '',
        macAddress: device.mac_address || '',
        enrolledAt: device.enrolled_at,
      },
      policyVersion,
      policy: enrichedPolicy,
      announcements,
      plugins: managedPlugins,
      themes: managedThemes,
      update: updateDirective,
      ai: {
        enabled: aiCfg.enabled,
        llmReady: aiCfg.llmReady,
        asrReady: aiCfg.asrReady,
        llmModel: aiCfg.llmModel,
        asrModel: aiCfg.asrModel,
        allowAiLab: aiCfg.allowAiLab && enrichedPolicy.allowAiLab !== false,
        allowVoiceAi: aiCfg.allowVoiceAi && enrichedPolicy.allowVoiceAi !== false,
      },
      pendingCommands,
    };
    // Only the bytes covered by this signature are authoritative on clients.
    const signedState = JSON.stringify(state);
    return { ...state, signedState, stateSignature: signing.sign('state:v2:' + signedState) };
  }

  function formatDeviceRow(d) {
    const now = Date.now();
    const online = events.isDeviceConnected(d.id) || now - (d.last_seen_at || 0) <= DEVICE_ONLINE_WINDOW_MS;
    let meta = {};
    let cloneAlert = null;
    try { meta = JSON.parse(d.meta_json || '{}'); } catch {}
    try { cloneAlert = d.clone_alert ? JSON.parse(d.clone_alert) : null; } catch {}
    return {
      id: d.id,
      name: d.name,
      classId: d.class_id || '',
      className: d.class_name || '',
      platform: d.platform,
      osVersion: d.os_version,
      appVersion: d.app_version,
      hostname: d.hostname,
      machineId: d.machine_id || '',
      macAddress: d.mac_address || '',
      cloneAlert,
      ip: d.ip,
      status: d.status === 'revoked' ? 'revoked' : online ? 'online' : 'offline',
      online,
      meta,
      rejections: Array.isArray(meta.rejections) ? meta.rejections : [],
      enrolledAt: d.enrolled_at,
      lastSeenAt: d.last_seen_at,
    };
  }

  /**
   * H2: Hardware-anchored device creation / deduplication.
   * Re-enrolling the same physical classroom machine (matching machineId or macAddress)
   * reuses its existing device ID instead of creating ghost duplicates!
   */
  function createOrReuseDeviceRecord({
    name,
    classId,
    adminApproved = false,
    platform = '',
    osVersion = '',
    appVersion = '',
    machineId = '',
    macAddress = '',
    hostname = '',
    ip = '',
  }) {
    const now = Date.now();
    const cleanMachine = String(machineId || '').trim().slice(0, 128);
    const cleanMac = normalizeMac(macAddress);
    if (!cleanMachine && !cleanMac) fail(400, '缺少机器编号或 MAC');
    const cleanName = String(name || '教室一体机').trim().slice(0, 64) || '教室一体机';
    const token = generateDeviceToken();
    const tokenHash = sha256Hex(token);

    let existing = null;
    if (cleanMachine) {
      existing = db.prepare('SELECT * FROM devices WHERE machine_id = ? ORDER BY last_seen_at DESC LIMIT 1').get(cleanMachine);
    }
    if (!existing && cleanMac) {
      existing = db.prepare('SELECT * FROM devices WHERE mac_address = ? ORDER BY last_seen_at DESC LIMIT 1').get(cleanMac);
    }

    let id;
    if (existing) {
      if (!adminApproved) fail(409, '设备已注册或已吊销，请由管理员通过配对码重新批准');
      if (cleanMac && db.prepare('SELECT 1 FROM devices WHERE mac_address = ? AND id != ?').get(cleanMac, existing.id)) {
        fail(409, '设备标识冲突，请核对 MAC 和机器编号');
      }
      id = existing.id;
      events.disconnectDevice(id);
      db.prepare(
        `UPDATE devices SET
           name = ?, class_id = ?, token_hash = ?,
           platform = COALESCE(NULLIF(?, ''), platform),
           os_version = COALESCE(NULLIF(?, ''), os_version),
           app_version = COALESCE(NULLIF(?, ''), app_version),
           hostname = COALESCE(NULLIF(?, ''), hostname),
           machine_id = COALESCE(NULLIF(?, ''), machine_id),
           mac_address = COALESCE(NULLIF(?, ''), mac_address),
           clone_alert = '',
           ip = ?, status = 'active', enrolled_at = ?, last_seen_at = ?
         WHERE id = ?`
      ).run(
        cleanName,
        classId || existing.class_id || null,
        tokenHash,
        String(platform).slice(0, 32),
        String(osVersion).slice(0, 64),
        String(appVersion).slice(0, 32),
        String(hostname).slice(0, 64),
        cleanMachine,
        cleanMac,
        ip,
        now,
        now,
        id
      );
    } else {
      id = randomId('dev');
      db.prepare(
        `INSERT INTO devices (id, name, class_id, token_hash, platform, os_version, app_version, hostname, machine_id, mac_address, clone_alert, ip, status, meta_json, enrolled_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 'active', '{}', ?, ?)`
      ).run(
        id,
        cleanName,
        classId || null,
        tokenHash,
        String(platform).slice(0, 32),
        String(osVersion).slice(0, 64),
        String(appVersion).slice(0, 32),
        String(hostname).slice(0, 64),
        cleanMachine,
        cleanMac,
        ip,
        now,
        now
      );
    }

    const fullRow = db
      .prepare(
        `SELECT d.*, c.name AS class_name, c.slug AS class_slug, c.grade AS class_grade,
                c.public_read AS class_public_read, c.revision AS class_revision, c.archived AS class_archived
         FROM devices d LEFT JOIN classes c ON c.id = d.class_id WHERE d.id = ?`
      )
      .get(id);
    return { device: fullRow, token, reused: Boolean(existing) };
  }

  function detectDeviceClone(device, { machineId = '', macAddress = '', ip = '' }) {
    const repMachine = String(machineId || '').trim().slice(0, 128);
    const repMac = normalizeMac(macAddress);
    const anchoredMachine = device.machine_id || '';
    const anchoredMac = device.mac_address || '';

    // Backfill hardware anchor if device enrolled before v2.0
    if ((!anchoredMachine && repMachine) || (!anchoredMac && repMac)) {
      db.prepare(
        `UPDATE devices SET
           machine_id = COALESCE(NULLIF(machine_id, ''), ?),
           mac_address = COALESCE(NULLIF(mac_address, ''), ?)
         WHERE id = ?`
      ).run(repMachine, repMac, device.id);
      return;
    }

    const machineMismatch = anchoredMachine && repMachine && anchoredMachine !== repMachine;
    const macMismatch = anchoredMac && repMac && anchoredMac !== repMac;
    if (machineMismatch || macMismatch) {
      const alertObj = {
        detectedAt: Date.now(),
        anchoredMachineId: anchoredMachine,
        reportedMachineId: repMachine,
        anchoredMac,
        reportedMac: repMac,
        ip,
      };
      db.prepare('UPDATE devices SET clone_alert = ? WHERE id = ?').run(JSON.stringify(alertObj), device.id);
      addAudit('security', 'device.clone_detected', device.id, alertObj, ip);
      logger.warn('Cloned device token detected', { deviceId: device.id, ...alertObj });
    }
  }

  function matchProvisioningRule({ macAddress = '', ip = '', hostname = '' }) {
    const cleanMac = normalizeMac(macAddress);
    const cleanIp = normalizeIpForMatch(ip);
    const cleanHost = String(hostname || '').trim().toLowerCase();
    const rules = db
      .prepare(
        `SELECT r.*, c.archived AS class_archived
         FROM provisioning_rules r
         JOIN classes c ON c.id = r.class_id
         WHERE r.enabled = 1 AND c.archived = 0
         ORDER BY CASE r.match_type WHEN 'mac' THEN 1 WHEN 'ip' THEN 2 WHEN 'hostname' THEN 3 ELSE 4 END, r.created_at ASC`
      )
      .all();

    for (const r of rules) {
      if (r.match_type === 'mac' && cleanMac && normalizeMac(r.pattern) === cleanMac) return r;
      if (r.match_type === 'ip' && cleanIp && normalizeIpForMatch(r.pattern) === cleanIp) return r;
      if (r.match_type === 'cidr' && cleanIp && matchCidr(cleanIp, r.pattern)) return r;
      if (r.match_type === 'hostname' && cleanHost) {
        const pat = String(r.pattern || '').trim().toLowerCase();
        if (pat && (cleanHost === pat || (pat.endsWith('*') && cleanHost.startsWith(pat.slice(0, -1))))) return r;
      }
    }
    return null;
  }

  function ensureClassExists(classIdOrSlug) {
    const row = homework.loadClassRow(classIdOrSlug);
    if (!row) fail(404, '班级不存在或已归档');
    return row;
  }

  /**
   * H10 & H17: Legacy `AUTH_CODE` ONLY maps to explicit `id = 'default'` class!
   * Never silently falls back to another class!
   */
  function getLegacyDefaultClass() {
    return db.prepare("SELECT * FROM classes WHERE id = 'default' AND archived = 0").get() || null;
  }

  function legacyAuthorize(req, valid) {
    const ip = clientIp(req, env);
    // M6: Valid credentials pass even if another IP caused global flood; only THIS IP's brute-force blocks it
    if (!legacyLimiter.check(ip, { isValidCredential: valid })) {
      fail(429, 'Too many authentication attempts');
    }
    if (!valid) {
      legacyLimiter.recordFailure(ip);
      fail(401, 'Unauthorized');
    }
  }

  function requireAdmin(req) {
    const session = auth.authenticateAdmin(req);
    if (!session) fail(401, '需要管理员登录');
    return session;
  }

  function requireDevice(req) {
    const device = auth.authenticateDevice(req);
    if (!device) fail(401, '设备凭证无效或已吊销');
    return device;
  }

  function resolveWebClassRole(req, urlObj, cls) {
    if (auth.authenticateAdmin(req)) return 'edit';
    const bearer = extractBearer(req);
    const cookieToken = parseCookies(req).zyt_web || '';
    const session =
      (bearer && auth.verifyWebSession(bearer, cls.id)) ||
      (cookieToken && auth.verifyWebSession(cookieToken, cls.id)) ||
      null;
    if (session) return session.role; // 'read' | 'edit'
    // H10: Legacy AUTH_CODE ONLY controls `default` class
    const rawToken = bearer || cookieToken;
    if (cls.id === 'default' && env.AUTH_CODE && rawToken && safeEqualStr(rawToken, env.AUTH_CODE)) {
      return 'edit';
    }
    return null;
  }

  function resolveClassCodesForAdmin(r) {
    return {
      readCode: r.read_code || '',
      editCode: r.edit_code || '',
      enrollCode: r.enroll_code || r.join_code || '',
      joinCode: r.enroll_code || r.join_code || '',
    };
  }

  const server = createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      // Accept both reverse proxies that strip the mount path and direct requests.
      const pathname = publicPath && (urlObj.pathname === publicPath || urlObj.pathname.startsWith(publicPath + '/'))
        ? urlObj.pathname.slice(publicPath.length) || '/' : urlObj.pathname;
      const method = req.method || 'GET';
      const ip = clientIp(req, env);

      // ============================================================
      // 0. One-Line Classroom Installers (/install.sh & /install.ps1)
      // ============================================================
      if (method === 'GET' && (pathname === '/install.sh' || pathname === '/install.ps1')) {
        const org = getOrg();
        const origin = externalOrigin(req);
        if (urlObj.searchParams.has('invite')) fail(400, '请通过 ZYT_INVITE 设置邀请码');
        const inviteCode = '';
        const classId = String(urlObj.searchParams.get('class') || '').trim();
        const autoProvision = urlObj.searchParams.get('auto') !== '0';
        const plat = pathname === '/install.sh' ? 'linux' : 'windows';
        const directive = updates.resolveForDevice({ platform: plat, forInstaller: true });
        const cachedAsset = directive.release?.assets?.[0] || null;
        const assetUrl = cachedAsset ? `${origin}/api/v1/public/installer/${encodeURIComponent(cachedAsset.id)}` : '';
        const script =
          pathname === '/install.sh'
            ? buildLinuxInstallScript({
                origin,
                orgName: org.name || '作业帖集控中心',
                publicKey: signing.publicKeyBase64,
                inviteCode,
                classId,
                autoProvision,
                assetUrl,
                assetSha256: cachedAsset?.sha256 || '',
                version: directive.targetVersion || SERVER_VERSION,
              })
            : buildWindowsInstallScript({
                origin,
                orgName: org.name || '作业帖集控中心',
                publicKey: signing.publicKeyBase64,
                inviteCode,
                classId,
                autoProvision,
                assetUrl,
                assetSha256: cachedAsset?.sha256 || '',
                version: directive.targetVersion || SERVER_VERSION,
              });
        res.writeHead(200, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-length': Buffer.byteLength(script),
        });
        return res.end(script);
      }

      // Public cached installer download for one-line classroom bootstrap
      if ((method === 'GET' || method === 'HEAD') && pathname.startsWith('/api/v1/public/installer/')) {
        const assetId = decodeURIComponent(pathname.slice('/api/v1/public/installer/'.length));
        const code = String(req.headers['x-zuoyetie-invite'] || '').trim().toUpperCase();
        const invite = code && db.prepare('SELECT * FROM invites WHERE UPPER(code)=? AND revoked=0').get(code);
        if (!invite || (invite.expires_at && invite.expires_at <= Date.now()) ||
            (invite.max_uses && invite.used_count >= invite.max_uses)) fail(403, '需要有效的部署邀请码');
        if (!['linux','windows'].some(platform => updates.resolveForDevice({platform, forInstaller:true}).release?.assets?.[0]?.id === assetId)) fail(404);
        return await updates.streamAssetDownload(req, res, assetId);
      }

      // ============================================================
      // 1. Health & Privacy-Respecting Bootstrap (M7 & H7)
      // ============================================================
      if (method === 'GET' && pathname === '/health') {
        const org = getOrg();
        const legacyDefault = getLegacyDefaultClass();
        return sendJson(res, 200, {
          ok: true,
          version: SERVER_VERSION,
          mode: 'central-control',
          initialized: Boolean(org.initialized),
          publicRead: Boolean(legacyDefault?.public_read) && getOrg().publicWebBoard !== false,
          serverTime: Date.now(),
        });
      }

      if (method === 'GET' && pathname === '/api/v1/bootstrap') {
        const org = getOrg();
        // H7: Never expose deviceCount or private classes on unauthenticated bootstrap!
        const rows =
          org.publicWebBoard !== false
            ? db
                .prepare(
                  `SELECT id, slug, name, grade, public_read
                   FROM classes WHERE archived = 0 AND public_read = 1
                   ORDER BY sort_order ASC, grade ASC, name ASC`
                )
                .all()
            : [];
        return sendJson(res, 200, {
          initialized: Boolean(org.initialized),
          serverVersion: SERVER_VERSION,
          serverTime: Date.now(),
          signingPublicKey: signing.publicKeyBase64,
          orgName: org.name || '作业帖集控中心',
          orgSubtitle: org.subtitle || '',
          enrollment: {
            allowPairingCode: org.allowPairingCode !== false,
            allowClassJoinCode: org.allowClassJoinCode !== false,
            allowOpenRequest: org.allowOpenRequest !== false,
            allowAutoProvision: org.allowAutoProvision !== false,
            autoApprove: Boolean(org.autoApprove),
          },
          classes: rows.map((r) => ({
            id: r.id,
            slug: r.slug,
            name: r.name,
            grade: r.grade,
            publicRead: Boolean(r.public_read),
          })),
        });
      }

      // ============================================================
      // 2. Enrollment APIs (/api/v1/enroll/*) — 5-Way incl. Zero-Touch MAC/IP
      // ============================================================
      if (method === 'POST' && pathname === '/api/v1/enroll/auto') {
        const org = getOrg();
        if (org.allowAutoProvision === false) return sendJson(res, 200, { status: 'disabled' });
        if (!enrollLimiter.checkIp(ip)) fail(429, '请求过于频繁，请稍后再试');
        const body = await readJson(req, 16384);
        const code = String(body.inviteCode || '').trim().toUpperCase();
        const invite = code && db.prepare('SELECT * FROM invites WHERE UPPER(code) = ? AND revoked = 0').get(code);
        if (!invite || (invite.expires_at && invite.expires_at <= Date.now()) ||
            (invite.max_uses && invite.used_count >= invite.max_uses)) {
          enrollLimiter.recordFailure(ip);
          fail(401, '缺少有效的部署邀请码');
        }
        if (!String(body.machineId || '').trim() && !normalizeMac(body.macAddress)) fail(400, '缺少设备标识');
        const rule = matchProvisioningRule({
          macAddress: body.macAddress || '',
          ip,
          hostname: body.hostname || '',
        });
        if (!rule) {
          return sendJson(res, 200, { status: 'unmatched' });
        }
        if (invite.class_id && invite.class_id !== rule.class_id) fail(403, '邀请码不适用于该班级');
        const cls = ensureClassExists(rule.class_id);
        const { device, token, reused } = createOrReuseDeviceRecord({
          name: rule.device_name_template || body.deviceName || `${cls.name} 教室一体机`,
          classId: cls.id,
          platform: body.platform,
          osVersion: body.osVersion,
          appVersion: body.appVersion,
          machineId: body.machineId,
          macAddress: body.macAddress,
          hostname: body.hostname,
          ip,
        });
        db.prepare('UPDATE invites SET used_count = used_count + 1 WHERE id = ?').run(invite.id);
        addAudit('device', 'enroll.auto', device.id, { classId: cls.id, ruleId: rule.id, reused }, ip);
        return sendJson(res, 200, {
          status: 'approved',
          deviceId: device.id,
          deviceToken: token,
          reused,
          ...buildDeviceState(device, req),
        });
      }

      if (method === 'POST' && pathname === '/api/v1/enroll/pair/request') {
        const org = getOrg();
        if (org.allowPairingCode === false) fail(403, '服务器未启用配对码接入');
        if (!enrollLimiter.checkIp(ip)) fail(429, '请求过于频繁，请稍后再试');
        const body = await readJson(req, 16384);
        guardPair(body, ip);
        const now = Date.now();
        const pairingId = randomId('pair');
        const code = generatePairingCode();
        const expiresAt = now + 10 * 60 * 1000;
        const preferredClassId = body.preferredClassId ? String(body.preferredClassId).trim() : null;
        if (preferredClassId && !homework.loadClassRow(preferredClassId)) {
          fail(400, '指定的班级不存在');
        }
        db.prepare(
          `INSERT INTO pairings (id, code, status, device_name, platform, os_version, app_version, machine_id, mac_address, ip, preferred_class_id, created_at, expires_at, claimed_at)
           VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        ).run(
          pairingId,
          code,
          String(body.deviceName || '教室电脑').trim().slice(0, 64) || '教室电脑',
          String(body.platform || '').trim().slice(0, 32),
          String(body.osVersion || '').trim().slice(0, 64),
          String(body.appVersion || '').trim().slice(0, 32),
          String(body.machineId || '').trim().slice(0, 128),
          normalizeMac(body.macAddress),
          ip,
          preferredClassId,
          now,
          expiresAt
        );
        events.notifyPairingsChanged();
        return sendJson(res, 200, {
          pairingId,
          code,
          displayCode: formatPairingCode(code),
          expiresAt,
          pollIntervalMs: 2500,
          orgName: org.name || '作业帖集控中心',
          signingPublicKey: signing.publicKeyBase64,
        });
      }

      // H25: Atomic one-time pairing credential claim (never leaks empty token on race!)
      if (method === 'GET' && pathname.startsWith('/api/v1/enroll/pair/poll/')) {
        const pairingId = decodeURIComponent(pathname.slice('/api/v1/enroll/pair/poll/'.length));
        const row = db.prepare('SELECT * FROM pairings WHERE id = ?').get(pairingId);
        if (!row) fail(404, '配对请求不存在');
        if (row.status === 'pending' && Date.now() > row.expires_at) {
          db.prepare("UPDATE pairings SET status = 'expired' WHERE id = ?").run(pairingId);
          return sendJson(res, 200, { status: 'expired' });
        }
        if (row.status === 'approved') {
          let claimedToken = '';
          let deviceId = '';
          db.exec('BEGIN IMMEDIATE');
          try {
            const fresh = db.prepare('SELECT issued_device_id, issued_token, claimed_at FROM pairings WHERE id = ?').get(pairingId);
            if (fresh && fresh.claimed_at === 0 && fresh.issued_token) {
              const info = db
                .prepare("UPDATE pairings SET claimed_at = ?, issued_token = '' WHERE id = ? AND claimed_at = 0")
                .run(Date.now(), pairingId);
              if (info.changes === 1) {
                claimedToken = fresh.issued_token;
                deviceId = fresh.issued_device_id;
              }
            }
            db.exec('COMMIT');
          } catch (err) {
            try { db.exec('ROLLBACK'); } catch {}
            throw err;
          }

          if (!claimedToken) {
            return sendJson(res, 200, { status: 'claimed' });
          }

          const device = db
            .prepare(
              `SELECT d.*, c.name AS class_name, c.slug AS class_slug, c.grade AS class_grade,
                      c.public_read AS class_public_read, c.revision AS class_revision, c.archived AS class_archived
               FROM devices d LEFT JOIN classes c ON c.id = d.class_id WHERE d.id = ?`
            )
            .get(deviceId);
          if (!device) return sendJson(res, 200, { status: 'rejected' });
          return sendJson(res, 200, {
            status: 'approved',
            deviceId: device.id,
            deviceToken: claimedToken,
            ...buildDeviceState(device, req),
          });
        }
        return sendJson(res, 200, { status: row.status, expiresAt: row.expires_at });
      }

      // Discover available classes using a valid Invite Code (when classes are private by default)
      if (method === 'POST' && pathname === '/api/v1/enroll/discover') {
        if (!enrollLimiter.checkIp(ip)) fail(429, '请求过于频繁，请稍后再试');
        const body = await readJson(req, 8192);
        const inviteCode = String(body.inviteCode || '').trim().toUpperCase();
        if (!inviteCode) fail(400, '请提供邀请码');
        const inv = db.prepare('SELECT * FROM invites WHERE UPPER(code) = ? AND revoked = 0').get(inviteCode);
        if (!inv || (inv.expires_at > 0 && Date.now() > inv.expires_at) || (inv.max_uses > 0 && inv.used_count >= inv.max_uses)) {
          enrollLimiter.recordFailure(ip);
          fail(401, '邀请码无效或已过期');
        }
        const rows = inv.class_id
          ? db.prepare('SELECT id, slug, name, grade FROM classes WHERE id = ? AND archived = 0').all(inv.class_id)
          : db.prepare('SELECT id, slug, name, grade FROM classes WHERE archived = 0 ORDER BY sort_order ASC, grade ASC, name ASC').all();
        return sendJson(res, 200, { ok: true, lockedClassId: inv.class_id || '', classes: rows });
      }

      if (method === 'POST' && pathname === '/api/v1/enroll/invite') {
        const body = await readJson(req, 16384);
        const inviteCode = String(body.inviteCode || '').trim().toUpperCase();
        if (!inviteCode) fail(400, '请提供接入邀请码');
        const inv = db.prepare('SELECT * FROM invites WHERE UPPER(code) = ? AND revoked = 0').get(inviteCode);
        const isValid = Boolean(
          inv &&
            !(inv.expires_at > 0 && Date.now() > inv.expires_at) &&
            !(inv.max_uses > 0 && inv.used_count >= inv.max_uses)
        );
        if (!enrollLimiter.check(ip, { isValidCredential: isValid })) fail(429, '请求过于频繁，请稍后再试');
        if (!inv) {
          enrollLimiter.recordFailure(ip);
          fail(401, '邀请码无效或已吊销');
        }
        if (inv.expires_at > 0 && Date.now() > inv.expires_at) fail(401, '邀请码已过期');
        if (inv.max_uses > 0 && inv.used_count >= inv.max_uses) fail(401, '邀请码已达到使用次数上限');

        const targetClassId = inv.class_id || String(body.classId || '').trim();
        if (!targetClassId) fail(400, '请选择要绑定的班级');
        const cls = ensureClassExists(targetClassId);

        const { device, token, reused } = createOrReuseDeviceRecord({
          name: body.deviceName || `${cls.name} 教室一体机`,
          classId: cls.id,
          platform: body.platform,
          osVersion: body.osVersion,
          appVersion: body.appVersion,
          machineId: body.machineId,
          macAddress: body.macAddress,
          hostname: body.hostname,
          ip,
        });
        db.prepare('UPDATE invites SET used_count = used_count + 1 WHERE id = ?').run(inv.id);
        addAudit('device', 'enroll.invite', device.id, { classId: cls.id, inviteId: inv.id, reused }, ip);

        return sendJson(res, 200, {
          status: 'approved',
          deviceId: device.id,
          deviceToken: token,
          reused,
          ...buildDeviceState(device, req),
        });
      }

      if (method === 'POST' && pathname === '/api/v1/enroll/class') {
        const org = getOrg();
        const body = await readJson(req, 16384);
        const rawCode = String(body.enrollCode || body.joinCode || '').trim();
        const rawClassId = String(body.classId || '').trim();

        // Allow finding a private class directly by its unique enrollCode without enumerating classes (H7/H8!)
        let cls = null;
        if (rawClassId) {
          cls = ensureClassExists(rawClassId);
        } else if (rawCode) {
          const allActive = db.prepare('SELECT * FROM classes WHERE archived = 0').all();
          cls = allActive.find(
            (c) =>
              (c.enroll_code && safeEqualStr(rawCode, c.enroll_code)) ||
              (c.join_code && safeEqualStr(rawCode, c.join_code))
          );
          if (!cls) {
            enrollLimiter.recordFailure(ip);
            fail(401, '班级绑定码不正确');
          }
        } else {
          fail(400, '请指定班级或输入班级绑定码');
        }

        const codeMatched =
          rawCode.length > 0 &&
          org.allowClassJoinCode !== false &&
          ((cls.enroll_code && safeEqualStr(rawCode, cls.enroll_code)) ||
            (cls.join_code && safeEqualStr(rawCode, cls.join_code)) ||
            (cls.id === 'default' && env.AUTH_CODE && safeEqualStr(rawCode, env.AUTH_CODE)));

        if (!enrollLimiter.check(ip, { isValidCredential: codeMatched })) {
          fail(429, '请求过于频繁，请稍后再试');
        }

        if (codeMatched) {
          const { device, token, reused } = createOrReuseDeviceRecord({
            name: body.deviceName || `${cls.name} 教室一体机`,
            classId: cls.id,
            platform: body.platform,
            osVersion: body.osVersion,
            appVersion: body.appVersion,
            machineId: body.machineId,
            macAddress: body.macAddress,
            hostname: body.hostname,
            ip,
          });
          addAudit('device', 'enroll.class', device.id, { classId: cls.id, via: codeMatched ? 'enrollCode' : 'autoApprove', reused }, ip);
          return sendJson(res, 200, {
            status: 'approved',
            deviceId: device.id,
            deviceToken: token,
            reused,
            ...buildDeviceState(device, req),
          });
        }

        if (rawCode.length > 0) {
          enrollLimiter.recordFailure(ip);
          fail(401, '班级绑定码不正确');
        }

        if (org.allowOpenRequest === false) {
          fail(403, '需要输入班级绑定码或使用邀请码加入');
        }

        guardPair(body, ip);
        const now = Date.now();
        const pairingId = randomId('pair');
        const code = generatePairingCode();
        const expiresAt = now + 10 * 60 * 1000;
        db.prepare(
          `INSERT INTO pairings (id, code, status, device_name, platform, os_version, app_version, machine_id, mac_address, ip, preferred_class_id, created_at, expires_at, claimed_at)
           VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        ).run(
          pairingId,
          code,
          String(body.deviceName || `${cls.name} 教室电脑`).trim().slice(0, 64),
          String(body.platform || '').trim().slice(0, 32),
          String(body.osVersion || '').trim().slice(0, 64),
          String(body.appVersion || '').trim().slice(0, 32),
          String(body.machineId || '').trim().slice(0, 128),
          normalizeMac(body.macAddress),
          ip,
          cls.id,
          now,
          expiresAt
        );
        events.notifyPairingsChanged();
        return sendJson(res, 200, {
          status: 'pending',
          pairingId,
          code,
          displayCode: formatPairingCode(code),
          expiresAt,
          pollIntervalMs: 2500,
          orgName: org.name || '作业帖集控中心',
          className: cls.name,
          signingPublicKey: signing.publicKeyBase64,
        });
      }

      // ============================================================
      // 3. Device Authenticated Central Control APIs (/api/v1/device/*)
      // ============================================================
      if (pathname.startsWith('/api/v1/device/')) {
        const device = requireDevice(req);

        if (method === 'GET' && pathname === '/api/v1/device/state') {
          detectDeviceClone(device, {
            machineId: req.headers['x-machine-id'] || '',
            macAddress: req.headers['x-mac-address'] || '',
            ip,
          });
          db.prepare('UPDATE devices SET last_seen_at = ?, ip = ? WHERE id = ?').run(Date.now(), ip, device.id);
          return sendJson(res, 200, buildDeviceState(device, req));
        }

        // Only device-authenticated writes and admin previews may access local designs.
        // Keep them separate from public board data, SSE broadcasts and device list responses.
        if (method === 'PUT' && pathname === '/api/v1/device/appearance') {
          const input = await readJson(req, 32 * 1024 * 1024);
          const cards = input?.cardStyles;
          if (!cards || typeof cards !== 'object' || Array.isArray(cards)) fail(400,'无效的设备外观');
          const entries = Object.entries(cards).map(([id, style]) => [id, {style}]);
          const checked = sanitizePolicyPatch({subjectCards:Object.fromEntries(entries)}).subjectCards;
          const cardStyles = Object.fromEntries(Object.entries(checked).map(([id, v]) => [id,v.style]));
          const cardBg = Object.fromEntries(Object.entries(input.cardBg || {}).filter(([id, v]) =>
            /^[a-zA-Z0-9_-]{1,64}$/.test(id) && v?.on === 1 && typeof v.theme === 'string' && v.theme.length <= 64));
          const prefs = {};
          for (const k of ['showCardStickers','stickerSmartAvoidance','highlightUrgentDue','showAnnouncementBar','reduceMotion']) {
            if (typeof input.prefs?.[k] === 'boolean') prefs[k] = input.prefs[k];
          }
          const themePack = input.themePack || null;
          if (themePack && (typeof themePack.id !== 'string' || JSON.stringify(themePack).length > 2097152)) fail(400,'主题包无效');
          const snapshot = {cardStyles,cardBg,prefs,themePack};
          const digest = sha256Hex(JSON.stringify(snapshot));
          const current = db.prepare("SELECT class_id,token_hash,status FROM devices WHERE id=?").get(device.id);
          if (!current || current.status === 'revoked' || current.class_id !== device.class_id || current.token_hash !== device.token_hash) fail(403);
          const key = 'appearance:' + device.id;
          if (getKv(key + ':digest') !== digest) {
            setKv(key, snapshot);
            setKv(key + ':digest', digest);
            events.broadcastAdmin('appearance', {deviceId:device.id});
          }
          return sendJson(res,200,{ok:true,digest});
        }

        if (method === 'POST' && pathname === '/api/v1/device/heartbeat') {
          const body = await readJson(req, 65536);
          detectDeviceClone(device, {
            machineId: body.machineId || req.headers['x-machine-id'] || '',
            macAddress: body.macAddress || req.headers['x-mac-address'] || '',
            ip,
          });
          const now = Date.now();
          let meta = {};
          try { meta = JSON.parse(device.meta_json || '{}'); } catch {}
          if (typeof body.updateStatus === 'string') {
            meta.updateStatus = body.updateStatus.slice(0, 400);
            meta.updateAt = now;
            meta.updateVersion = String(body.updateVersion || '').slice(0, 80);
            meta.updateProgress = Number.isFinite(body.updateProgress) && body.updateProgress >= 0
              ? Math.min(body.updateProgress, 1) : null;
          }
          if (Array.isArray(body.rejections)) {
            meta.rejections = body.rejections
              .map((r) => String(r || '').trim().slice(0, 200))
              .filter(Boolean)
              .slice(0, 20);
          }
          if (typeof body.installType === 'string') meta.installType = body.installType.slice(0, 32);
          if (body.activeDate) meta.activeDate = String(body.activeDate).slice(0, 16);
          if (body.theme) meta.theme = String(body.theme).slice(0, 48);
          if (typeof body.themeName === 'string') meta.themeName = body.themeName.slice(0, 48);
          if (typeof body.mode === 'string') meta.mode = body.mode.slice(0, 24);
          if (typeof body.scale === 'number') meta.scale = body.scale;
          if (typeof body.homeworkCount === 'number') meta.homeworkCount = body.homeworkCount;
          if (body.viewport && typeof body.viewport === 'object') {
            meta.viewport = {
              w: Math.max(0, Math.min(8192, Math.round(Number(body.viewport.w) || 0))),
              h: Math.max(0, Math.min(8192, Math.round(Number(body.viewport.h) || 0))),
            };
          }
          if (Array.isArray(body.installedPlugins)) meta.installedPlugins = body.installedPlugins.slice(0, 50);
          if (Array.isArray(body.installedThemes)) meta.installedThemes = body.installedThemes.slice(0, 32);

          db.prepare(
            `UPDATE devices SET
               app_version = COALESCE(NULLIF(?, ''), app_version),
               platform = COALESCE(NULLIF(?, ''), platform),
               os_version = COALESCE(NULLIF(?, ''), os_version),
               hostname = COALESCE(NULLIF(?, ''), hostname),
               ip = ?, meta_json = ?, last_seen_at = ?
             WHERE id = ?`
          ).run(
            String(body.appVersion || '').slice(0, 32),
            String(body.platform || '').slice(0, 32),
            String(body.osVersion || '').slice(0, 64),
            String(body.hostname || '').slice(0, 64),
            ip,
            JSON.stringify(meta),
            now,
            device.id
          );

          const updatedDevRow = db
            .prepare(
              `SELECT d.*, c.name AS class_name FROM devices d LEFT JOIN classes c ON c.id = d.class_id WHERE d.id = ?`
            )
            .get(device.id);
          if (updatedDevRow) events.notifyDeviceTelemetry(formatDeviceRow(updatedDevRow));

          const { policyVersion } = resolveEffectivePolicy(db, { classId: device.class_id || '', deviceId: device.id });
          const pending = getPendingCommandsForDevice(device);
          const boardRev = device.class_id && !device.class_archived ? homework.getBoard(device.class_id).revision : 0;
          return sendJson(res, 200, {
            ok: true,
            serverTime: now,
            policyVersion,
            boardRevision: boardRev,
            pendingCommandIds: pending.map((c) => c.id),
          });
        }

        if (method === 'GET' && pathname === '/api/v1/device/events') {
          db.prepare('UPDATE devices SET last_seen_at = ?, ip = ? WHERE id = ?').run(Date.now(), ip, device.id);
          return events.attachDeviceStream(req, res, { deviceId: device.id, classId: device.class_id || '' });
        }

        if (method === 'POST' && /^\/api\/v1\/device\/commands\/[^/]+\/ack$/.test(pathname)) {
          const cmdId = decodeURIComponent(pathname.split('/')[5]);
          const body = await readJson(req, 8192);
          const cmd = db.prepare('SELECT * FROM commands WHERE id = ?').get(cmdId);
          if (!cmd) fail(404, 'Command not found');
          if ((cmd.scope === 'device' && cmd.target_id !== device.id) || (cmd.scope === 'class' && cmd.target_id !== device.class_id)) fail(403);
          db.prepare(
            `INSERT INTO command_acks (command_id, device_id, ok, message, acknowledged_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(command_id, device_id) DO UPDATE SET ok = excluded.ok, message = excluded.message, acknowledged_at = excluded.acknowledged_at`
          ).run(cmdId, device.id, body.ok === false ? 0 : 1, String(body.message || '').slice(0, 500), Date.now());
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'POST' && pathname === '/api/v1/device/unenroll') {
          const body = await readJson(req, 8192);
          const { policy } = resolveEffectivePolicy(db, { classId: device.class_id || '', deviceId: device.id });
          const org = getOrg();
          if (policy.lockUnenroll) {
            const code = String(body.unlockCode || '').trim();
            const matchedPolicyPin = policy.localExitPinHash && verifyPassword(code, policy.localExitPinHash);
            const matchedOrg = org.unenrollCodeHash && verifyPassword(code, org.unenrollCodeHash);
            const matchedAdmin = db
              .prepare('SELECT password_hash FROM admins')
              .all()
              .some((a) => verifyPassword(code, a.password_hash));
            if (!code || (!matchedPolicyPin && !matchedOrg && !matchedAdmin)) {
              fail(403, '集控已锁定退出权限，请输入正确的管理员解除口令或应急退出 PIN');
            }
          }
          db.prepare("UPDATE devices SET status = 'revoked' WHERE id = ?").run(device.id);
          db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE device_id = ? AND claimed_at = 0').run(device.id);
          events.disconnectDevice(device.id);
          addAudit('device', 'device.unenroll', device.id, { classId: device.class_id }, ip);
          return sendJson(res, 200, { ok: true });
        }

        // Short-lived, single-use mobile QR handoff ticket issued by an authenticated classroom device
        if (method === 'POST' && pathname === '/api/v1/device/mobile-access') {
          if (!device.class_id || device.class_archived) fail(409, '设备尚未分配有效班级或班级已归档');
          if (!mobileQrCreateLimiter.checkIp(device.id)) fail(429, '生成二维码过于频繁，请稍后再试');
          mobileQrCreateLimiter.recordFailure(device.id);

          const body = await readJson(req, 4096);
          const cls = ensureClassExists(device.class_id);
          const { policy } = resolveEffectivePolicy(db, { classId: cls.id, deviceId: device.id });
          const requestedRole = body.role === 'read' ? 'read' : 'edit';
          const readOnlyForced = Boolean(policy.readOnlyMode);
          const role = readOnlyForced ? 'read' : requestedRole;
          const ttlSec = Math.max(30, Math.min(300, Math.round(Number(body.ttlSec || 120) || 120)));

          const now = Date.now();
          const expiresAt = now + ttlSec * 1000;
          const ticketId = randomId('qr');
          const rawTicket = generateQrTicket();
          const ticketHash = sha256Hex(rawTicket);

          // Only the newest pending QR on this classroom display stays claimable
          db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE device_id = ? AND claimed_at = 0 AND revoked = 0').run(device.id);
          db.prepare(
            `INSERT INTO mobile_qr_tickets
              (ticket_hash, ticket_id, device_id, class_id, role, class_token_version, created_at, expires_at, claimed_at, claimed_ip, session_token_hash, revoked)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '', '', 0)`
          ).run(ticketHash, ticketId, device.id, cls.id, role, cls.token_version || 1, now, expiresAt);

          const origin = externalOrigin(req);
          const qrUrl = `${origin}/m/?class=${encodeURIComponent(cls.slug)}#qr=${rawTicket}`;
          addAudit('device', 'mobile_qr.create', device.id, { ticketId, classId: cls.id, role, ttlSec }, ip);
          return sendJson(res, 200, {
            ok: true,
            ticketId,
            qrUrl,
            role,
            readOnlyForced,
            classId: cls.id,
            classSlug: cls.slug,
            className: cls.name,
            expiresAt,
            ttlSec,
            serverTime: now,
          });
        }

        const mobileQrMatch = pathname.match(/^\/api\/v1\/device\/mobile-access\/([^/]+)$/);
        if (mobileQrMatch) {
          const ticketId = decodeURIComponent(mobileQrMatch[1]);
          const row = db
            .prepare('SELECT * FROM mobile_qr_tickets WHERE ticket_id = ? AND device_id = ?')
            .get(ticketId, device.id);
          if (!row) fail(404, '二维码凭证不存在');

          if (method === 'GET') {
            const now = Date.now();
            const status = row.revoked
              ? 'revoked'
              : row.claimed_at > 0
                ? 'claimed'
                : now > row.expires_at
                  ? 'expired'
                  : 'pending';
            let canRevokeSession = false;
            if (row.session_token_hash) {
              const ws = db
                .prepare('SELECT revoked, expires_at FROM web_sessions WHERE token_hash = ?')
                .get(row.session_token_hash);
              canRevokeSession = Boolean(ws && !ws.revoked && ws.expires_at > now);
            }
            return sendJson(res, 200, {
              ok: true,
              ticketId: row.ticket_id,
              status,
              role: row.role,
              expiresAt: row.expires_at,
              claimedAt: row.claimed_at,
              canRevokeSession,
            });
          }

          if (method === 'DELETE') {
            const body = await readJson(req, 2048).catch(() => ({}));
            const revokeSession = urlObj.searchParams.get('revokeSession') === '1' || body.revokeSession === true;
            db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE ticket_id = ? AND device_id = ?').run(ticketId, device.id);
            let revokedSession = false;
            if (revokeSession && row.session_token_hash) {
              auth.revokeWebSessionByHash(row.session_token_hash);
              events.disconnectPublic(row.class_id);
              revokedSession = true;
              addAudit('device', 'mobile_qr.revoke_session', device.id, { ticketId: row.ticket_id, classId: row.class_id }, ip);
            }
            return sendJson(res, 200, { ok: true, revokedSession });
          }
        }

        if (pathname === '/api/v1/device/homework') {
          if (!device.class_id || device.class_archived) fail(409, '设备尚未分配有效班级或班级已归档');
          if (method === 'GET') {
            const { serialized, revision } = homework.getBoard(device.class_id);
            const etag = `"dev-${device.class_id}-${revision}"`;
            if (req.headers['if-none-match'] === etag) {
              res.writeHead(304, { etag, 'cache-control': 'no-cache' });
              return res.end();
            }
            res.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
              etag,
            });
            return res.end(serialized);
          }
          if (method === 'PUT') {
            const { policy } = resolveEffectivePolicy(db, { classId: device.class_id, deviceId: device.id });
            if (policy.readOnlyMode) fail(403, '当前设备处于集控只读模式');
            const next = await readJson(req, MAX_JSON_BYTES);
            recheckDevice(req, device.class_id);
            checkBoardPolicy(device.class_id, next, device.id);
            const { serialized } = homework.commitBoard(device.class_id, next, { expectRevision: next?.revision });
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            return res.end(serialized);
          }
        }

        if (method === 'POST' && pathname === '/api/v1/device/items') {
          if (!device.class_id || device.class_archived) fail(409, '设备尚未分配有效班级或班级已归档');
          const { policy } = resolveEffectivePolicy(db, { classId: device.class_id, deviceId: device.id });
          if (policy.readOnlyMode) fail(403, '当前设备处于集控只读模式');
          const payload = await readJson(req, 65536);
          recheckDevice(req, device.class_id);
          const { serialized } = homework.appendItem(device.class_id, payload);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(serialized);
        }

        if (method === 'POST' && pathname === '/api/v1/device/ai/chat/completions') {
          const input = await readJson(req, 512 * 1024);
          const out = await aiProxy.proxyChat(input, { deviceId: device.id, classId: device.class_id || '' });
          return sendJson(res, 200, out);
        }

        if (
          method === 'POST' &&
          (pathname === '/api/v1/device/ai/audio/transcriptions' || pathname === '/api/v1/device/ai/speech_to_text')
        ) {
          const { policy } = resolveEffectivePolicy(db, { classId: device.class_id || '', deviceId: device.id });
          if (policy.allowVoiceAi === false) fail(403, '集控已禁用语音 AI 识别');
          const bytes = await readBody(req, 8 * 1024 * 1024 + 65536);
          const out = await aiProxy.proxyAudio(bytes, req.headers['content-type'], {
            deviceId: device.id,
            classId: device.class_id || '',
          });
          return sendJson(res, 200, out);
        }

        if (method === 'GET' && /^\/api\/v1\/device\/plugins\/[^/]+\/bundle$/.test(pathname)) {
          const pluginId = decodeURIComponent(pathname.split('/')[5]);
          const allowed = plugins.resolveForDevice({
            scenes: req.headers['x-zyt-scene'] === '1',
            mortise: req.headers['x-zyt-mortise'] === '1',
            classId: device.class_id || '',
            deviceId: device.id,
          });
          if (!allowed.some(p => p.id === pluginId && ['required','optional'].includes(p.mode))) fail(403, '插件未授权');
          const bundleJson = plugins.getBundleJson(pluginId);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' });
          return res.end(bundleJson);
        }

        if (method === 'GET' && /^\/api\/v1\/device\/themes\/[^/]+\/pack$/.test(pathname)) {
          const themeId = decodeURIComponent(pathname.split('/')[5]);
          const allowed = themes.resolveForDevice({ classId: device.class_id || '', deviceId: device.id });
          const { policy } = resolveEffectivePolicy(db, { classId: device.class_id || '', deviceId: device.id });
          if (!allowed.some((t) => t.id === themeId) && policy.theme !== themeId) fail(403, '主题包未授权');
          const packJson = themes.getPackJson(themeId);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' });
          return res.end(packJson);
        }

        if (method === 'GET' && pathname === '/api/v1/device/updates/manifest') {
          const os = urlObj.searchParams.get('os') || device.platform || '';
          return sendJson(res, 200, updates.resolveForDevice({ deviceId: device.id, classId: device.class_id || '', platform: os }));
        }

        if ((method === 'GET' || method === 'HEAD') && pathname.startsWith('/api/v1/device/updates/download/')) {
          const assetId = decodeURIComponent(pathname.slice('/api/v1/device/updates/download/'.length));
          if (!updates.canDownload(assetId,{deviceId:device.id, classId:device.class_id, platform:device.platform})) fail(403);
          return await updates.streamAssetDownload(req, res, assetId);
        }

        fail(404, 'Unknown device endpoint');
      }

      // ============================================================
      // 4. Multi-Class Public & Web Board APIs (/api/v1/public/*)
      // ============================================================
      if (pathname === '/api/v1/public/splash' && method === 'GET') {
        const image = getKv(splashKey(urlObj), null) || getKv('launch_image', null) || getKv('launch_image_portrait', null);
        if (!image?.data) { res.writeHead(204, { 'cache-control':'no-store' }); return res.end(); }
        const headers = { 'content-type': image.type, 'cache-control': 'no-cache',
          'x-content-type-options': 'nosniff', etag: image.etag };
        if (req.headers['if-none-match'] === image.etag) { res.writeHead(304, headers); return res.end(); }
        res.writeHead(200, headers);
        return res.end(Buffer.from(image.data, 'base64'));
      }

      if (method === 'GET' && /^\/api\/v1\/public\/themes\/[^/]+\/pack$/.test(pathname)) {
        const themeId = decodeURIComponent(pathname.split('/')[5]);
        const packJson = themes.getPackJson(themeId);
        const etag = `"thm-${sha256Hex(packJson).slice(0, 16)}"`;
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { etag, 'cache-control': 'public, max-age=300' });
          return res.end();
        }
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=300',
          etag,
        });
        return res.end(packJson);
      }

      if (pathname === '/api/v1/public/classes' && method === 'GET') {
        const org = getOrg();
        const isAdmin = Boolean(auth.authenticateAdmin(req));
        const token = extractBearer(req) || parseCookies(req).zyt_web || '';
        const session = auth.verifyWebSession(token);

        // H7 & H8: Only return public_read=1 classes (plus the user's own unlocked class, or all for admin)
        const rows = isAdmin
          ? db.prepare('SELECT id, slug, name, grade, public_read, revision, updated_at FROM classes WHERE archived = 0 ORDER BY sort_order ASC, grade ASC, name ASC').all()
          : org.publicWebBoard !== false
            ? db
                .prepare(
                  `SELECT id, slug, name, grade, public_read, revision, updated_at
                   FROM classes WHERE archived = 0 AND (public_read = 1 OR id = ?)
                   ORDER BY sort_order ASC, grade ASC, name ASC`
                )
                .all(session?.classId || '')
            : session?.classId
              ? db.prepare('SELECT id, slug, name, grade, public_read, revision, updated_at FROM classes WHERE archived = 0 AND id = ?').all(session.classId)
              : [];

        const today = shanghaiTodayKey();
        return sendJson(res, 200, {
          serverTime: Date.now(),
          org: {
            name: org.name || '作业帖集控中心',
            subtitle: org.subtitle || '',
            defaultTheme: org.defaultTheme || 'light',
          },
          session: session ? { classId: session.classId, role: session.role } : null,
          classes: rows.map((r) => ({
            id: r.id,
            slug: r.slug,
            name: r.name,
            grade: r.grade,
            publicRead: Boolean(r.public_read),
            revision: r.revision,
            todayCount: r.public_read || isAdmin || session?.classId === r.id ? homework.countTodayHomework(r.id, today) : null,
            updatedAt: r.updated_at,
          })),
        });
      }

      // Single-use mobile QR handoff redemption (exchanges short-lived ticket for revocable 30-day web session + HttpOnly cookie)
      if (pathname === '/api/v1/public/mobile-qr/redeem' && method === 'POST') {
        const body = await readJson(req, 4096);
        const rawTicket = String(body.ticket || '').trim();
        const formatOk = rawTicket.startsWith('zt_qr_') && rawTicket.length >= 20 && rawTicket.length <= 128;
        const ticketHash = formatOk ? sha256Hex(rawTicket) : '';
        const peek = formatOk ? db.prepare('SELECT revoked, claimed_at, expires_at FROM mobile_qr_tickets WHERE ticket_hash = ?').get(ticketHash) : null;
        const looksValid = Boolean(peek && !peek.revoked && peek.claimed_at === 0 && peek.expires_at > Date.now());
        if (!mobileQrRedeemLimiter.check(ip, { isValidCredential: looksValid })) {
          fail(429, '扫码验证次数过多，请稍后再试');
        }
        if (!formatOk || !peek) {
          mobileQrRedeemLimiter.recordFailure(ip);
          fail(401, '二维码无效或已失效，请在教室端重新生成');
        }

        const now = Date.now();
        let redeemed = null;
        let failureMessage = '二维码已失效或已被使用，请在教室端刷新后重试';
        db.exec('BEGIN IMMEDIATE');
        try {
          const row = db.prepare('SELECT * FROM mobile_qr_tickets WHERE ticket_hash = ?').get(ticketHash);
          if (row && !row.revoked && row.claimed_at === 0 && row.expires_at > now) {
            const devRow = db.prepare('SELECT id, status, class_id FROM devices WHERE id = ?').get(row.device_id);
            const clsRow = db.prepare('SELECT * FROM classes WHERE id = ? AND archived = 0').get(row.class_id);
            if (!devRow || devRow.status === 'revoked' || devRow.class_id !== row.class_id) {
              failureMessage = '教室设备已解绑或班级已变更，请重新生成二维码';
            } else if (!clsRow || (clsRow.token_version || 1) !== row.class_token_version) {
              failureMessage = '班级授权已重置，请在教室端重新生成二维码';
            } else {
              const { policy } = resolveEffectivePolicy(db, { classId: clsRow.id, deviceId: devRow.id });
              const effectiveRole = policy.readOnlyMode ? 'read' : row.role === 'read' ? 'read' : 'edit';
              const sess = auth.createWebSession(clsRow.id, effectiveRole, clsRow.token_version || 1);
              const info = db
                .prepare(
                  'UPDATE mobile_qr_tickets SET claimed_at = ?, claimed_ip = ?, session_token_hash = ? WHERE ticket_hash = ? AND claimed_at = 0 AND revoked = 0'
                )
                .run(now, ip, sess.tokenHash, ticketHash);
              if (info.changes === 1) {
                redeemed = {
                  ticketId: row.ticket_id,
                  deviceId: row.device_id,
                  cls: clsRow,
                  role: effectiveRole,
                  editable: effectiveRole === 'edit' && !policy.readOnlyMode,
                  sess,
                };
              } else {
                auth.revokeWebSessionByHash(sess.tokenHash);
              }
            }
          } else if (row && row.expires_at <= now) {
            failureMessage = '二维码已过期，请在教室端刷新后重新扫码';
          } else if (row && row.claimed_at > 0) {
            failureMessage = '该二维码已被使用，请在教室端刷新后重新扫码';
          }
          db.exec('COMMIT');
        } catch (err) {
          try { db.exec('ROLLBACK'); } catch {}
          throw err;
        }

        if (!redeemed) {
          mobileQrRedeemLimiter.recordFailure(ip);
          fail(401, failureMessage);
        }

        mobileQrRedeemLimiter.recordSuccess(ip);
        addAudit(
          'mobile_qr',
          'mobile_qr.redeem',
          redeemed.cls.id,
          { ticketId: redeemed.ticketId, deviceId: redeemed.deviceId, role: redeemed.role },
          ip
        );
        return sendJson(
          res,
          200,
          {
            ok: true,
            token: redeemed.sess.token,
            role: redeemed.role,
            editable: redeemed.editable,
            classId: redeemed.cls.id,
            classSlug: redeemed.cls.slug,
            className: redeemed.cls.name,
            expiresAt: redeemed.sess.expiresAt,
          },
          { 'set-cookie': webSessionCookie(redeemed.sess.token, req) }
        );
      }

      // Explicit web session logout: revokes server-side session token & clears HttpOnly cookie
      if (pathname === '/api/v1/public/logout' && method === 'POST') {
        const bearerTok = extractBearer(req);
        const cookieTok = parseCookies(req).zyt_web || '';
        if (bearerTok) auth.revokeWebSession(bearerTok);
        if (cookieTok && cookieTok !== bearerTok) auth.revokeWebSession(cookieTok);
        return sendJson(res, 200, { ok: true }, { 'set-cookie': webSessionCookie('', req, 0) });
      }

      // Direct class lookup & unlock by code (for private classes when class list is hidden)
      if (pathname === '/api/v1/public/unlock-by-code' && method === 'POST') {
        const body = await readJson(req, 4096);
        const code = String(body.code || '').trim();
        if (!code) fail(400, '请输入班级只读码或编辑码');
        const all = db.prepare('SELECT * FROM classes WHERE archived = 0').all();
        let matched = null;
        let role = null;
        for (const c of all) {
          if (c.edit_code && safeEqualStr(code, c.edit_code)) {
            matched = c;
            role = 'edit';
            break;
          }
          if (c.read_code && safeEqualStr(code, c.read_code)) {
            matched = c;
            role = 'read';
            break;
          }
          if (c.id === 'default' && env.AUTH_CODE && safeEqualStr(code, env.AUTH_CODE)) {
            matched = c;
            role = 'edit';
            break;
          }
        }
        if (!enrollLimiter.check(ip, { isValidCredential: Boolean(matched) })) {
          fail(429, '尝试次数过多，请稍后再试');
        }
        if (!matched || !role) {
          enrollLimiter.recordFailure(ip);
          fail(401, '班级码无效，请核对只读码或编辑码');
        }
        const sess = auth.createWebSession(matched.id, role, matched.token_version || 1);
        return sendJson(
          res,
          200,
          {
            ok: true,
            token: sess.token,
            role,
            editable: role === 'edit',
            classId: matched.id,
            classSlug: matched.slug,
            className: matched.name,
            expiresAt: sess.expiresAt,
          },
          { 'set-cookie': webSessionCookie(sess.token, req) }
        );
      }

      const pubClassMatch = pathname.match(/^\/api\/v1\/public\/classes\/([^/]+)\/(board|events|unlock|items)$/);
      if (pubClassMatch) {
        const cls = ensureClassExists(decodeURIComponent(pubClassMatch[1]));
        const action = pubClassMatch[2];
        const role = resolveWebClassRole(req, urlObj, cls);
        const isEditor = role === 'edit';
        const isAuthorizedReader = role === 'read' || role === 'edit';

        if (action === 'unlock' && method === 'POST') {
          const body = await readJson(req, 4096);
          const code = String(body.code || '').trim();
          let grantedRole = null;
          if (auth.authenticateAdmin(req)) {
            grantedRole = 'edit';
          } else if (code && cls.edit_code && safeEqualStr(code, cls.edit_code)) {
            grantedRole = 'edit';
          } else if (code && cls.id === 'default' && env.AUTH_CODE && safeEqualStr(code, env.AUTH_CODE)) {
            grantedRole = 'edit';
          } else if (code && cls.read_code && safeEqualStr(code, cls.read_code)) {
            grantedRole = 'read';
          }

          if (!enrollLimiter.check(ip, { isValidCredential: Boolean(grantedRole) })) {
            fail(429, '尝试次数过多，请稍后再试');
          }
          if (!grantedRole) {
            enrollLimiter.recordFailure(ip);
            fail(401, '班级授权码无效（请输入本班只读码或编辑码）');
          }
          const sess = auth.createWebSession(cls.id, grantedRole, cls.token_version || 1);
          return sendJson(
            res,
            200,
            {
              ok: true,
              token: sess.token,
              role: grantedRole,
              editable: grantedRole === 'edit',
              classId: cls.id,
              classSlug: cls.slug,
              className: cls.name,
              expiresAt: sess.expiresAt,
            },
            { 'set-cookie': webSessionCookie(sess.token, req) }
          );
        }

        if (action === 'board' && method === 'GET') {
          const org = getOrg();
          const allowPublic = Boolean(cls.public_read) && org.publicWebBoard !== false;
          if (!allowPublic && !isAuthorizedReader) {
            fail(403, '该班级未开启公开只读，请先输入只读码或编辑码');
          }
          const { board } = homework.getBoard(cls.id);
          const { policy } = resolveEffectivePolicy(db, { classId: cls.id });
          const announcements = getActiveAnnouncements(cls.id).map(a => isAuthorizedReader || isEditor ? a :
              ({id:a.id, text:a.text, tone:a.tone, title:a.title, speed:a.speed || 'normal'}));
          const effectiveRole = isEditor ? 'edit' : isAuthorizedReader ? 'read' : 'public';

          // H8: Public unauthenticated links only get recent N days, NO checkin seats, NO private notes!
          const visibleBoard =
            effectiveRole === 'public'
              ? projectPublicBoard(board, { recentDays: org.publicWindowDays || 7 })
              : board;

          const managedThemes = themes.resolveForClass(cls.id);
          const appliedThemeDir = managedThemes.find((t) => t.mode === 'lock' || t.mode === 'apply');
          const effectiveThemeId = policy.theme || appliedThemeDir?.id || org.defaultTheme || 'light';
          const activeThemePack = !['light', 'dark', 'christmas'].includes(effectiveThemeId)
            ? themes.getPackObject(effectiveThemeId)
            : null;

          const activeThemePackHash = activeThemePack ? sha256Hex(JSON.stringify(activeThemePack)) : '';
          const etag = `"pub-${cls.id}-${board.revision}-${effectiveRole}-${sha256Hex(JSON.stringify([
            announcements, policy, managedThemes, activeThemePackHash, org.publicWindowDays, org.defaultTheme, org.name, org.subtitle,
            cls.name, cls.grade, cls.slug, cls.public_read,
            effectiveRole === 'public' ? Object.keys(visibleBoard.days) : null,
          ]))}"`;
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { etag, 'cache-control': 'no-cache' });
            return res.end();
          }

          return sendJson(
            res,
            200,
            {
              serverTime: Date.now(),
              org: { name: org.name || '作业帖集控中心', subtitle: org.subtitle || '' },
              class: {
                id: cls.id,
                slug: cls.slug,
                name: cls.name,
                grade: cls.grade,
                publicRead: Boolean(cls.public_read),
              },
              board: visibleBoard,
              announcements,
              managedThemes,
              themePack: activeThemePack,
              policy: {
                theme: effectiveThemeId,
                scale: policy.scale,
                customTitleBadge: policy.customTitleBadge || '',
                cardStylePreset: policy.cardStylePreset || '',
                cardStyleCustom: policy.cardStyleCustom || null,
                subjectCards: policy.subjectCards || {},
                lockTheme: Boolean(policy.lockTheme || appliedThemeDir?.mode === 'lock'),
                lockScale: Boolean(policy.lockScale),
                lockCardStyles: Boolean(policy.lockCardStyles),
                lockSubjects: Boolean(policy.lockSubjects),
                lockSettings: Boolean(policy.lockSettings),
                allowClearDay: policy.allowClearDay !== false,
                allowCardStudio: policy.allowCardStudio !== false,
                allowAiLab: policy.allowAiLab !== false,
                allowVoiceAi: policy.allowVoiceAi !== false,
                readOnlyMode: Boolean(policy.readOnlyMode),
                ...(effectiveRole !== 'public'
                  ? {
                      seatCount: policy.seatCount ?? null,
                      excludedSeats: policy.excludedSeats ?? null,
                      managedSubjects: policy.managedSubjects ?? null,
                      managedWords: policy.managedWords ?? null,
                    }
                  : {}),
              },
              role: effectiveRole,
              editable: isEditor && !policy.readOnlyMode,
            },
            { etag }
          );
        }

        if (action === 'board' && method === 'PUT') {
          if (!isEditor) fail(401, '请先使用班级编辑码解锁编辑权限');
          const next = await readJson(req, MAX_JSON_BYTES);
          ensureWritable(cls.id);
          // A slow upload may span an archive, session revocation or policy change.
          const currentClass = ensureClassExists(cls.id);
          if (resolveWebClassRole(req, urlObj, currentClass) !== 'edit') fail(401, '班级编辑权限已失效');
          checkBoardPolicy(cls.id, next);
          const { board } = homework.commitBoard(cls.id, next, { expectRevision: next?.revision });
          return sendJson(res, 200, board);
        }

        if (action === 'items' && method === 'POST') {
          if (!isEditor) fail(401, '请先使用班级编辑码解锁编辑权限');
          const payload = await readJson(req, 65536);
          ensureWritable(cls.id);
          if (resolveWebClassRole(req, urlObj, ensureClassExists(cls.id)) !== 'edit') fail(401, '班级编辑权限已失效');
          const { board } = homework.appendItem(cls.id, payload);
          return sendJson(res, 200, board);
        }

        if (action === 'events' && method === 'GET') {
          const org = getOrg();
          const allowPublic = Boolean(cls.public_read) && org.publicWebBoard !== false;
          if (!allowPublic && !isAuthorizedReader) fail(403, '需要班级授权码');
          return events.attachPublicClassStream(req, res, cls.id, ip);
        }
      }

      // ============================================================
      // 5. Admin Console APIs (/api/v1/admin/*)
      // ============================================================
      if (pathname.startsWith('/api/v1/admin/')) {
        if (method === 'GET' && pathname === '/api/v1/admin/status') {
          const org = getOrg();
          const adminCount = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c;
          const session = auth.authenticateAdmin(req);
          return sendJson(res, 200, {
            initialized: Boolean(org.initialized || adminCount > 0),
            authenticated: Boolean(session),
            username: session?.username || '',
            orgName: session ? org.name || '' : '',
            orgSubtitle: session ? org.subtitle || '' : '',
            serverVersion: SERVER_VERSION,
          });
        }

        // F2: Setup wizard permanently locked once ANY admin exists OR org.initialized is true!
        if (method === 'POST' && pathname === '/api/v1/admin/setup') {
          const org = getOrg();
          const adminCount = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c;
          if (adminCount > 0 || org.initialized) {
            fail(409, '集控服务器已完成初始化，向导已永久关闭');
          }

          const body = await readJson(req, 32768);
          const orgName = String(body.orgName || '').trim().slice(0, 60);
          const orgSubtitle = String(body.orgSubtitle || '智慧教室每日作业集控平台').trim().slice(0, 100);
          const username = String(body.username || 'admin').trim().slice(0, 32);
          const password = String(body.password || '');
          if (!orgName) fail(400, '请填写学校名称或服务名称');
          if (!username || password.length < 8) fail(400, '管理员密码至少需要 8 位');

          const now = Date.now();
          db.exec('BEGIN IMMEDIATE');
          try {
          if (db.prepare('SELECT 1 FROM admins LIMIT 1').get() || getOrg().initialized) fail(409, '初始化已经完成');
          const adminId = randomId('adm');
          db.prepare('INSERT INTO admins (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
            adminId,
            username,
            hashPassword(password),
            'owner',
            now
          );

          setKv('org', {
            ...org,
            initialized: true,
            name: orgName,
            subtitle: orgSubtitle,
            allowPairingCode: body.allowPairingCode !== false,
            allowClassJoinCode: body.allowClassJoinCode !== false,
            allowOpenRequest: body.allowOpenRequest !== false,
            allowAutoProvision: body.allowAutoProvision !== false,
            autoApprove: Boolean(body.autoApprove),
            unenrollCodeHash:
              typeof body.unenrollCode === 'string' && body.unenrollCode.trim()
                ? hashClientPin(body.unenrollCode.trim())
                : org.unenrollCodeHash || '',
            publicWebBoard: body.publicWebBoard !== false,
            publicWindowDays: Math.max(
              1,
              Math.min(30, parseInt(body.publicWindowDays ?? org.publicWindowDays ?? 7, 10) || 7)
            ),
            defaultTheme: ['light', 'dark', 'christmas'].includes(body.defaultTheme) ? body.defaultTheme : 'light',
          });

          const rawClasses = Array.isArray(body.initialClasses) ? body.initialClasses : [];
          const emptyBoard = JSON.stringify({ revision: 0, subjects: [], archivedSubjects: [], days: {} });
          let idx = 0;
          for (const rawCls of rawClasses) {
            const name = typeof rawCls === 'string' ? rawCls.trim() : String(rawCls?.name || '').trim();
            const grade = typeof rawCls === 'object' ? String(rawCls?.grade || '').trim() : '';
            if (!name) continue;
            const enrollCode =
              typeof rawCls === 'object' && typeof rawCls?.enrollCode === 'string' && rawCls.enrollCode.trim().length >= 6
                ? rawCls.enrollCode.trim().slice(0, 32)
                : generateJoinCode(8);
            const readCode = generateJoinCode(8);
            const editCode = generateJoinCode(8);
            // H8: Classes are PRIVATE by default (`public_read = 0`) unless explicitly opted in!
            const pubRead = typeof rawCls === 'object' && rawCls?.publicRead === true ? 1 : 0;
            const cid = randomId('cls');
            const slug = slugifyClass(name, `class-${idx + 1}-${cid.slice(-4)}`);
            db.prepare(
              `INSERT INTO classes (id, slug, name, grade, join_code, read_code, edit_code, enroll_code, token_version, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, 0, ?, ?, ?)`
            ).run(cid, slug, name.slice(0, 40), grade.slice(0, 24), enrollCode, readCode, editCode, enrollCode, pubRead, idx++, emptyBoard, now, now);
          }

          const session = auth.createAdminSession(adminId, ip);
          addAudit(username, 'server.setup', orgName, { initialClassCount: idx }, ip);
          db.exec('COMMIT');
          return sendJson(
            res,
            200,
            { ok: true, token: session.token, username, orgName, orgSubtitle },
            { 'set-cookie': sessionCookie(session.token, req) }
          );
          } catch (err) {
            if (db.isTransaction) db.exec('ROLLBACK');
            throw err;
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/login') {
          const body = await readJson(req, 8192);
          const username = String(body.username || '').trim();
          const password = String(body.password || '');
          const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
          const valid = Boolean(admin && verifyPassword(password, admin.password_hash));
          if (!adminLoginLimiter.check(ip, { isValidCredential: valid })) {
            fail(429, '登录尝试过多，请稍后再试');
          }
          if (!valid) {
            adminLoginLimiter.recordFailure(ip);
            fail(401, '用户名或密码错误');
          }
          adminLoginLimiter.recordSuccess(ip);
          const session = auth.createAdminSession(admin.id, ip);
          addAudit(admin.username, 'admin.login', admin.id, {}, ip);
          return sendJson(
            res,
            200,
            { ok: true, token: session.token, username: admin.username, orgName: getOrg().name },
            { 'set-cookie': sessionCookie(session.token, req) }
          );
        }

        if (method === 'POST' && pathname === '/api/v1/admin/logout') {
          const session = auth.authenticateAdmin(req);
          if (session) {
            db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(session.tokenHash);
          }
          return sendJson(res, 200, { ok: true }, { 'set-cookie': sessionCookie('', req, 0) });
        }

        const admin = requireAdmin(req);

        // Real-time Admin SSE Stream (live telemetry, homework, policy, themes, plugins, pairings)
        if (method === 'GET' && pathname === '/api/v1/admin/events') {
          return events.attachAdminStream(req, res);
        }

        // Live Classroom Simulator Snapshot for selected target (global / class / device)
        if (method === 'GET' && pathname === '/api/v1/admin/preview') {
          const scope = urlObj.searchParams.get('scope') || 'global';
          if (!['global', 'class', 'device'].includes(scope)) fail(400, '无效预览范围');
          const targetId = scope === 'global' ? '' : String(urlObj.searchParams.get('targetId') || '').trim();
          const org = getOrg();
          let deviceRow = null;
          let clsRow = null;
          if (scope === 'device') {
            deviceRow = db
              .prepare(
                `SELECT d.*, c.name AS class_name, c.slug AS class_slug, c.grade AS class_grade
                 FROM devices d LEFT JOIN classes c ON c.id = d.class_id
                 WHERE d.id = ? AND d.status != 'revoked'`
              )
              .get(targetId);
            if (!deviceRow) fail(404, '目标设备不存在或已解绑');
            if (deviceRow.class_id) clsRow = homework.loadClassRow(deviceRow.class_id);
          } else if (scope === 'class') {
            clsRow = ensureClassExists(targetId);
            deviceRow = db
              .prepare(
                `SELECT d.*, c.name AS class_name FROM devices d LEFT JOIN classes c ON c.id = d.class_id
                 WHERE d.class_id = ? AND d.status != 'revoked' ORDER BY d.last_seen_at DESC LIMIT 1`
              )
              .get(clsRow.id);
          } else {
            clsRow = db.prepare('SELECT * FROM classes WHERE archived = 0 ORDER BY sort_order ASC, created_at ASC LIMIT 1').get() || null;
            deviceRow = db
              .prepare(
                `SELECT d.*, c.name AS class_name FROM devices d LEFT JOIN classes c ON c.id = d.class_id
                 WHERE d.status != 'revoked' AND d.class_id = ? ORDER BY d.last_seen_at DESC LIMIT 1`
              )
              .get(clsRow?.id || '') || null;
          }

          const classId = clsRow?.id || '';
          const deviceId = scope === 'device' ? deviceRow.id : '';
          const effective = resolveEffectivePolicy(db, { classId, deviceId });
          const board = classId ? homework.getBoard(classId).board : { revision: 0, subjects: [], archivedSubjects: [], days: {} };
          const announcements = getActiveAnnouncements(classId, deviceId);
          const managedPlugins = plugins.resolveForDevice({ classId, deviceId, mortise: true });
          const managedThemes = themes.resolveForDevice({ classId, deviceId });
          const devFormatted = deviceRow ? formatDeviceRow(deviceRow) : null;
          const appearanceKey = deviceRow && 'appearance:' + deviceRow.id;
          const appearanceDigest = appearanceKey && getKv(appearanceKey + ':digest');
          const appearance = appearanceDigest && urlObj.searchParams.get('appearance') !== appearanceDigest
            ? getKv(appearanceKey) : null;
          const appliedThemeDir = managedThemes.find((t) => t.mode === 'lock' || t.mode === 'apply');
          const effectiveThemeId = effective.policy.theme || appliedThemeDir?.id || devFormatted?.meta?.theme || org.defaultTheme || 'light';
          const activeThemePack = !['light', 'dark', 'christmas'].includes(effectiveThemeId)
            ? themes.getPackObject(effectiveThemeId)
            : null;
          const polRow = db.prepare('SELECT policy_json, version, updated_at FROM policies WHERE scope = ? AND target_id = ?').get(scope, targetId);

          return sendJson(res, 200, {
            scope,
            targetId,
            serverTime: Date.now(),
            today: shanghaiTodayKey(),
            org: { name: org.name || '作业帖集控中心', subtitle: org.subtitle || '', defaultTheme: org.defaultTheme || 'light' },
            class: clsRow ? { id: clsRow.id, slug: clsRow.slug, name: clsRow.name, grade: clsRow.grade, publicRead: Boolean(clsRow.public_read) } : null,
            device: devFormatted,
            appearanceDigest,
            appearance,
            board,
            policy: effective.policy,
            patch: polRow ? JSON.parse(polRow.policy_json || '{}') : {},
            policyVersion: polRow?.version || 0,
            layerSources: effective.layerSources,
            effectiveThemeId,
            themePack: activeThemePack,
            announcements,
            plugins: managedPlugins,
            themes: managedThemes,
          });
        }

        // L5: Dedicated password change endpoint revoking ALL old admin sessions immediately
        if (method === 'POST' && pathname === '/api/v1/admin/password') {
          const body = await readJson(req, 8192);
          const currentPassword = String(body.currentPassword || '');
          const newPassword = String(body.newPassword || '');
          if (newPassword.length < 8) fail(400, '新密码至少需要 8 位');
          const row = db.prepare('SELECT * FROM admins WHERE id = ?').get(admin.adminId);
          if (!row || !verifyPassword(currentPassword, row.password_hash)) {
            fail(401, '当前密码不正确');
          }
          db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), admin.adminId);
          auth.revokeAllAdminSessions(admin.adminId);
          const fresh = auth.createAdminSession(admin.adminId, ip);
          addAudit(admin.username, 'admin.password_change', admin.username, { revokedOldSessions: true }, ip);
          return sendJson(
            res,
            200,
            { ok: true, token: fresh.token },
            { 'set-cookie': sessionCookie(fresh.token, req) }
          );
        }

        if (method === 'GET' && pathname === '/api/v1/admin/dashboard') {
          const org = getOrg();
          const classes = db.prepare('SELECT * FROM classes WHERE archived = 0 ORDER BY sort_order ASC, created_at ASC').all();
          const devices = db
            .prepare(
              `SELECT d.*, c.name AS class_name FROM devices d
               LEFT JOIN classes c ON c.id = d.class_id
               WHERE d.status != 'revoked' ORDER BY d.last_seen_at DESC`
            )
            .all()
            .map(formatDeviceRow);

          const pendingPairings = db
            .prepare("SELECT COUNT(*) AS c FROM pairings WHERE status = 'pending' AND expires_at > ?")
            .get(Date.now()).c;
          const activeAnnouncements = getActiveAnnouncements().length;
          const today = shanghaiTodayKey();
          let todayHomeworkTotal = 0;
          const classSummaries = classes.map((c) => {
            const cnt = homework.countTodayHomework(c.id, today);
            todayHomeworkTotal += cnt;
            const cDevs = devices.filter((d) => d.classId === c.id);
            return {
              id: c.id,
              slug: c.slug,
              name: c.name,
              grade: c.grade,
              publicRead: Boolean(c.public_read),
              todayCount: cnt,
              revision: c.revision,
              totalDevices: cDevs.length,
              onlineDevices: cDevs.filter((d) => d.online).length,
            };
          });

          const versionDist = {};
          let cloneAlertCount = 0;
          for (const d of devices) {
            const v = d.appVersion || '未知';
            versionDist[v] = (versionDist[v] || 0) + 1;
            if (d.cloneAlert) cloneAlertCount++;
          }

          const recentAudits = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12').all();
          const cachedAssets = db.prepare('SELECT COUNT(*) AS c, COALESCE(SUM(size),0) AS bytes FROM update_assets WHERE cached = 1').get();

          return sendJson(res, 200, {
            serverVersion: SERVER_VERSION,
            serverTime: Date.now(),
            signingPublicKey: signing.publicKeyBase64,
            org: { name: org.name, subtitle: org.subtitle, defaultTheme: org.defaultTheme },
            metrics: {
              totalClasses: classes.length,
              totalDevices: devices.length,
              onlineDevices: devices.filter((d) => d.online).length,
              cloneAlertCount,
              pendingPairings,
              todayHomeworkTotal,
              activeAnnouncements,
              hostedPlugins: db.prepare('SELECT COUNT(*) AS c FROM plugins').get().c,
              hostedThemes: db.prepare('SELECT COUNT(*) AS c FROM theme_packs').get().c,
              cachedPackages: cachedAssets.c,
              cachedPackageBytes: cachedAssets.bytes,
            },
            disk: store.getDiskStats(),
            updatePolicy: updates.getPolicy(),
            aiStats: aiProxy.getUsageStats(7),
            versionDistribution: versionDist,
            classSummaries,
            recentAudits: recentAudits.map((a) => ({
              id: a.id,
              actor: a.actor,
              action: a.action,
              target: a.target,
              detail: JSON.parse(a.detail_json || '{}'),
              createdAt: a.created_at,
            })),
          });
        }

        // Organization settings
        if (pathname === '/api/v1/admin/splash') {
          const key = splashKey(urlObj);
          const status = () => {
            const landscape = Boolean(getKv('launch_image', null)?.data);
            const portrait = Boolean(getKv('launch_image_portrait', null)?.data);
            return {enabled:landscape || portrait, landscape, portrait};
          };
          if (method === 'GET') return sendJson(res, 200, status());
          if (method === 'PUT' || method === 'DELETE') {
            let image = null;
            if (method === 'PUT') {
              const bytes = await readBody(req, 4 * 1024 * 1024);
              const type = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
                : bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
                : bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' ? 'image/webp' : '';
              if (!type || bytes.length < 32) fail(400, '请选择 PNG、JPEG 或 WebP 图片');
              image = { type, etag: '"' + sha256Hex(bytes) + '"', data: bytes.toString('base64') };
            }
            setKv(key, image);
            addAudit(admin.username, 'splash.update', key, { enabled: !!image }, ip);
            return sendJson(res, 200, status());
          }
        }

        if (pathname === '/api/v1/admin/org') {
          if (method === 'GET') {
            const org = getOrg();
            return sendJson(res, 200, {
              name: org.name,
              subtitle: org.subtitle,
              allowPairingCode: org.allowPairingCode !== false,
              allowClassJoinCode: org.allowClassJoinCode !== false,
              allowOpenRequest: org.allowOpenRequest !== false,
              allowAutoProvision: org.allowAutoProvision !== false,
              autoApprove: Boolean(org.autoApprove),
              publicWebBoard: org.publicWebBoard !== false,
              publicWindowDays: org.publicWindowDays || 7,
              defaultTheme: org.defaultTheme || 'light',
              hasUnenrollCode: Boolean(org.unenrollCodeHash),
              signingPublicKey: signing.publicKeyBase64,
            });
          }
          if (method === 'PUT') {
            const body = await readJson(req, 16384);
            const cur = getOrg();
            const next = {
              ...cur,
              name: body.name !== undefined ? String(body.name).trim().slice(0, 60) || cur.name : cur.name,
              subtitle: body.subtitle !== undefined ? String(body.subtitle).trim().slice(0, 100) : cur.subtitle,
              allowPairingCode: body.allowPairingCode !== undefined ? Boolean(body.allowPairingCode) : cur.allowPairingCode,
              allowClassJoinCode: body.allowClassJoinCode !== undefined ? Boolean(body.allowClassJoinCode) : cur.allowClassJoinCode,
              allowOpenRequest: body.allowOpenRequest !== undefined ? Boolean(body.allowOpenRequest) : cur.allowOpenRequest,
              allowAutoProvision: body.allowAutoProvision !== undefined ? Boolean(body.allowAutoProvision) : cur.allowAutoProvision,
              autoApprove: body.autoApprove !== undefined ? Boolean(body.autoApprove) : cur.autoApprove,
              publicWebBoard: body.publicWebBoard !== undefined ? Boolean(body.publicWebBoard) : cur.publicWebBoard,
              publicWindowDays:
                body.publicWindowDays !== undefined
                  ? Math.max(1, Math.min(30, parseInt(body.publicWindowDays, 10) || 7))
                  : cur.publicWindowDays || 7,
              defaultTheme: ['light', 'dark', 'christmas'].includes(body.defaultTheme) ? body.defaultTheme : cur.defaultTheme,
            };
            if (typeof body.unenrollCode === 'string') {
              next.unenrollCodeHash = body.unenrollCode.trim() ? hashClientPin(body.unenrollCode.trim()) : '';
            }
            let extraHeaders = {};
            if (typeof body.newPassword === 'string' && body.newPassword.length >= 8) {
              db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(body.newPassword), admin.adminId);
              auth.revokeAllAdminSessions(admin.adminId);
              const fresh = auth.createAdminSession(admin.adminId, ip);
              extraHeaders = { 'set-cookie': sessionCookie(fresh.token, req) };
            }
            setKv('org', next);
            const seq = nextPolicySeq();
            events.disconnectPublic();
            events.notifyPolicyChanged('global', '', seq);
            addAudit(admin.username, 'org.update', next.name, { beforeName: cur.name, afterName: next.name }, ip);
            return sendJson(res, 200, { ok: true, org: next }, extraHeaders);
          }
        }

        // Classes CRUD + Split Credentials + Legacy Import + Semester Archive
        if (pathname === '/api/v1/admin/classes') {
          if (method === 'GET') {
            const today = shanghaiTodayKey();
            const rows = db
              .prepare(
                `SELECT c.*,
                        (SELECT COUNT(*) FROM devices d WHERE d.class_id = c.id AND d.status != 'revoked') AS device_count
                 FROM classes c WHERE c.archived = 0 ORDER BY c.sort_order ASC, c.grade ASC, c.name ASC`
              )
              .all();
            return sendJson(
              res,
              200,
              rows.map((r) => ({
                id: r.id,
                slug: r.slug,
                name: r.name,
                grade: r.grade,
                ...resolveClassCodesForAdmin(r),
                publicRead: Boolean(r.public_read),
                sortOrder: r.sort_order,
                revision: r.revision,
                deviceCount: r.device_count,
                todayCount: homework.countTodayHomework(r.id, today),
                boardBytes: Buffer.byteLength(r.board_json || '{}'),
                createdAt: r.created_at,
                updatedAt: r.updated_at,
              }))
            );
          }
          if (method === 'POST') {
            const body = await readJson(req, 16384);
            const name = String(body.name || '').trim().slice(0, 40);
            if (!name) fail(400, '请填写班级名称');
            const grade = String(body.grade || '').trim().slice(0, 24);
            const id = randomId('cls');
            const baseSlug = slugifyClass(body.slug || name, `c-${id.slice(-5)}`);
            const existsSlug = db.prepare('SELECT 1 FROM classes WHERE slug = ?').get(baseSlug);
            const slug = existsSlug ? `${baseSlug}-${id.slice(-4)}` : baseSlug;

            const validateCode = (val, label) => {
              if (val === undefined || val === '') return generateJoinCode(8);
              const s = String(val).trim();
              if (s.length < 6 || s.length > 32) fail(400, `${label}长度需为 6-32 位`);
              return s;
            };
            const enrollCode = validateCode(body.enrollCode ?? body.joinCode, '教室绑定码');
            const readCode = validateCode(body.readCode, '家长/只读码');
            const editCode = validateCode(body.editCode, '教师编辑码');
            checkCodes([readCode,editCode,enrollCode]);
            // H8: Private by default unless admin explicitly enables publicRead: true
            const publicRead = body.publicRead === true ? 1 : 0;
            const now = Date.now();
            const emptyBoard = JSON.stringify({ revision: 0, subjects: [], archivedSubjects: [], days: {} });
            db.prepare(
              `INSERT INTO classes (id, slug, name, grade, join_code, read_code, edit_code, enroll_code, token_version, public_read, sort_order, archived, revision, board_json, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, 0, ?, ?, ?)`
            ).run(
              id,
              slug,
              name,
              grade,
              enrollCode,
              readCode,
              editCode,
              enrollCode,
              publicRead,
              Number(body.sortOrder || 0),
              emptyBoard,
              now,
              now
            );
            addAudit(admin.username, 'class.create', id, { name, grade, publicRead: Boolean(publicRead) }, ip);
            return sendJson(res, 201, {
              id,
              slug,
              name,
              grade,
              readCode,
              editCode,
              enrollCode,
              joinCode: enrollCode,
              publicRead: Boolean(publicRead),
              revision: 0,
            });
          }
        }

        const clsSubMatch = pathname.match(
          /^\/api\/v1\/admin\/classes\/([^/]+)(\/homework|\/import-legacy|\/archive-old|\/archives)?$/
        );
        if (clsSubMatch) {
          const cid = decodeURIComponent(clsSubMatch[1]);
          const sub = clsSubMatch[2] || '';
          const cls = ensureClassExists(cid);

          if (sub === '/homework') {
            if (method === 'GET') return sendJson(res, 200, homework.getBoard(cls.id).board);
            if (method === 'PUT') {
              const next = await readJson(req, MAX_JSON_BYTES);
              const { board } = homework.commitBoard(cls.id, next);
              addAudit(admin.username, 'class.homework.update', cls.id, { revision: board.revision }, ip);
              return sendJson(res, 200, board);
            }
          } else if (sub === '/import-legacy' && method === 'POST') {
            // H19 & M25: Explicit homework.json import with dirty-data sanitizer & report
            const raw = await readJson(req, MAX_JSON_BYTES);
            const { board: sanitized, warnings } = sanitizeBoardForImport(raw);
            const { board } = homework.commitBoard(cls.id, sanitized);
            addAudit(admin.username, 'class.import_legacy', cls.id, { className: cls.name, warnings: warnings.length }, ip);
            return sendJson(res, 200, { ok: true, revision: board.revision, daysCount: Object.keys(board.days).length, warnings });
          } else if (sub === '/archive-old' && method === 'POST') {
            const body = await readJson(req, 4096);
            const result = homework.archiveOldDays(cls.id, {
              beforeDate: String(body.beforeDate || '').trim(),
              label: String(body.label || '').trim(),
            });
            addAudit(admin.username, 'class.archive_old', cls.id, result, ip);
            return sendJson(res, 200, result);
          } else if (sub === '/archives' && method === 'GET') {
            const id = urlObj.searchParams.get('id');
            return sendJson(res, 200, id ? homework.readArchive(cls.id, id) : homework.listArchives(cls.id));
          } else if (sub === '/archives' && method === 'POST') {
            const { id } = await readJson(req, 4096);
            const result = homework.restoreArchive(cls.id, String(id || ''));
            addAudit(admin.username, 'class.restore_archive', cls.id, {id}, ip);
            return sendJson(res, 200, result);
          } else if (!sub) {
            if (method === 'PATCH') {
              const body = await readJson(req, 16384);
              const name = body.name !== undefined ? String(body.name).trim().slice(0, 40) : cls.name;
              const grade = body.grade !== undefined ? String(body.grade).trim().slice(0, 24) : cls.grade;
              const publicRead = body.publicRead !== undefined ? (body.publicRead ? 1 : 0) : cls.public_read;

              const nextCode = (rotateFlag, incoming, current, label) => {
                if (rotateFlag) return generateJoinCode(8);
                if (typeof incoming === 'string' && incoming.trim()) {
                  const s = incoming.trim();
                  if (s.length < 6 || s.length > 32) fail(400, `${label}长度需为 6-32 位`);
                  return s;
                }
                return current;
              };

              const readCode = nextCode(body.rotateReadCode || body.rotateCodes, body.readCode, cls.read_code, '只读码');
              const editCode = nextCode(body.rotateEditCode || body.rotateCodes, body.editCode, cls.edit_code, '编辑码');
              const enrollCode = nextCode(
                body.rotateEnrollCode || body.rotateJoinCode || body.rotateCodes,
                body.enrollCode ?? body.joinCode,
                cls.enroll_code || cls.join_code,
                '教室绑定码'
              );
              checkCodes([readCode,editCode,enrollCode], cls.id);
              const rotated =
                readCode !== cls.read_code || editCode !== cls.edit_code || enrollCode !== (cls.enroll_code || cls.join_code);
              const nextTokenVer = (cls.token_version || 1) + (rotated ? 1 : 0);

              db.prepare(
                `UPDATE classes SET
                   name = ?, grade = ?, public_read = ?,
                   join_code = ?, enroll_code = ?, read_code = ?, edit_code = ?,
                   token_version = ?, updated_at = ?
                 WHERE id = ?`
              ).run(name || cls.name, grade, publicRead, enrollCode, enrollCode, readCode, editCode, nextTokenVer, Date.now(), cls.id);

              if (rotated) {
                db.prepare('UPDATE web_sessions SET revoked = 1 WHERE class_id = ?').run(cls.id);
                db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE class_id = ? AND claimed_at = 0').run(cls.id);
              }
              if (rotated || publicRead !== cls.public_read) events.disconnectPublic(cls.id);
              events.notifyPolicyChanged('class', cls.id, nextPolicySeq());
              addAudit(
                admin.username,
                'class.update',
                cls.id,
                {
                  before: { name: cls.name, grade: cls.grade, publicRead: Boolean(cls.public_read) },
                  after: { name: name || cls.name, grade, publicRead: Boolean(publicRead), rotated },
                },
                ip
              );
              return sendJson(res, 200, {
                id: cls.id,
                slug: cls.slug,
                name: name || cls.name,
                grade,
                readCode,
                editCode,
                enrollCode,
                joinCode: enrollCode,
                publicRead: Boolean(publicRead),
              });
            }
            if (method === 'DELETE') {
              db.prepare('UPDATE classes SET archived = 1, updated_at = ? WHERE id = ?').run(Date.now(), cls.id);
              events.disconnectPublic(cls.id);
              db.prepare('UPDATE web_sessions SET revoked = 1 WHERE class_id = ?').run(cls.id);
              db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE class_id = ? AND claimed_at = 0').run(cls.id);
              homework.invalidate(cls.id);
              addAudit(admin.username, 'class.archive', cls.id, { name: cls.name }, ip);
              return sendJson(res, 200, { ok: true });
            }
          }
        }

        // Zero-Touch MAC/IP Provisioning Rules
        if (pathname === '/api/v1/admin/provisioning-rules') {
          if (method === 'GET') {
            const rows = db
              .prepare(
                `SELECT r.*, c.name AS class_name FROM provisioning_rules r
                 LEFT JOIN classes c ON c.id = r.class_id
                 ORDER BY r.created_at DESC`
              )
              .all();
            return sendJson(
              res,
              200,
              rows.map((r) => ({
                id: r.id,
                classId: r.class_id,
                className: r.class_name || '',
                matchType: r.match_type,
                pattern: r.pattern,
                deviceNameTemplate: r.device_name_template,
                enabled: Boolean(r.enabled),
                createdAt: r.created_at,
              }))
            );
          }
          if (method === 'POST') {
            const body = await readJson(req, 8192);
            const cls = ensureClassExists(String(body.classId || '').trim());
            const matchType = ['mac', 'ip', 'cidr', 'hostname'].includes(body.matchType) ? body.matchType : 'mac';
            let pattern = String(body.pattern || '').trim();
            if (matchType === 'mac') {
              pattern = normalizeMac(pattern);
              if (!pattern) fail(400, '请填写合法的 MAC 地址（如 AA:BB:CC:DD:EE:FF）');
            } else if (!pattern) {
              fail(400, '请填写匹配规则值');
            }
            const id = randomId('rule');
            const template = String(body.deviceNameTemplate || '').trim().slice(0, 64);
            db.prepare(
              'INSERT INTO provisioning_rules (id, class_id, match_type, pattern, device_name_template, enabled, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
            ).run(id, cls.id, matchType, pattern, template, Date.now());
            addAudit(admin.username, 'provisioning.create', id, { classId: cls.id, matchType, pattern }, ip);
            return sendJson(res, 201, { id, classId: cls.id, className: cls.name, matchType, pattern, deviceNameTemplate: template, enabled: true });
          }
        }

        if (method === 'DELETE' && pathname.startsWith('/api/v1/admin/provisioning-rules/')) {
          const id = decodeURIComponent(pathname.slice('/api/v1/admin/provisioning-rules/'.length));
          db.prepare('DELETE FROM provisioning_rules WHERE id = ?').run(id);
          addAudit(admin.username, 'provisioning.delete', id, {}, ip);
          return sendJson(res, 200, { ok: true });
        }

        // Pairings approval queue
        if (method === 'GET' && pathname === '/api/v1/admin/pairings') {
          const now = Date.now();
          db.prepare("UPDATE pairings SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?").run(now);
          const rows = db
            .prepare(
              `SELECT p.*, c.name AS preferred_class_name
               FROM pairings p LEFT JOIN classes c ON c.id = p.preferred_class_id
               ORDER BY p.created_at DESC LIMIT 50`
            )
            .all();
          return sendJson(
            res,
            200,
            rows.map((r) => ({
              id: r.id,
              code: r.code,
              displayCode: formatPairingCode(r.code),
              status: r.status,
              deviceName: r.device_name,
              platform: r.platform,
              osVersion: r.os_version,
              appVersion: r.app_version,
              machineId: r.machine_id || '',
              macAddress: r.mac_address || '',
              ip: r.ip,
              preferredClassId: r.preferred_class_id || '',
              preferredClassName: r.preferred_class_name || '',
              createdAt: r.created_at,
              expiresAt: r.expires_at,
            }))
          );
        }

        const pairActionMatch = pathname.match(/^\/api\/v1\/admin\/pairings\/([^/]+)\/(approve|reject)$/);
        if (pairActionMatch && method === 'POST') {
          const pairId = decodeURIComponent(pairActionMatch[1]);
          const action = pairActionMatch[2];
          const pair = db.prepare('SELECT * FROM pairings WHERE id = ?').get(pairId);
          if (!pair) fail(404, '配对请求不存在');
          if (pair.status !== 'pending') fail(409, '该配对请求已处理');
          if (action === 'reject') {
            db.prepare("UPDATE pairings SET status = 'rejected' WHERE id = ?").run(pairId);
            events.notifyPairingsChanged();
            addAudit(admin.username, 'pairing.reject', pairId, { code: pair.code }, ip);
            return sendJson(res, 200, { ok: true });
          }
          const body = await readJson(req, 8192);
          if (pair.expires_at <= Date.now() || db.prepare('SELECT status FROM pairings WHERE id=?').get(pairId)?.status !== 'pending') fail(409, '配对请求已过期或已处理');
          const classId = String(body.classId || pair.preferred_class_id || '').trim();
          const cls = ensureClassExists(classId);
          const deviceName = String(body.deviceName || pair.device_name || `${cls.name} 教室电脑`).trim();
          const { device, token } = createOrReuseDeviceRecord({
            name: deviceName,
            classId: cls.id,
            adminApproved: true,
            platform: pair.platform,
            osVersion: pair.os_version,
            appVersion: pair.app_version,
            machineId: pair.machine_id,
            macAddress: pair.mac_address,
            ip: pair.ip,
          });
          db.prepare(
            "UPDATE pairings SET status = 'approved', assigned_class_id = ?, issued_device_id = ?, issued_token = ?, claimed_at = 0 WHERE id = ?"
          ).run(cls.id, device.id, token, pairId);
          events.notifyPairingsChanged();
          addAudit(admin.username, 'pairing.approve', device.id, { classId: cls.id, className: cls.name, code: pair.code }, ip);
          return sendJson(res, 200, { ok: true, device: formatDeviceRow(device) });
        }

        // Invites & Zero-Touch Provisioning
        if (pathname === '/api/v1/admin/invites') {
          if (method === 'GET') {
            const org = getOrg();
            const origin = externalOrigin(req);
            const rows = db
              .prepare(
                `SELECT i.*, c.name AS class_name FROM invites i
                 LEFT JOIN classes c ON c.id = i.class_id
                 WHERE i.revoked = 0 ORDER BY i.created_at DESC`
              )
              .all();
            return sendJson(
              res,
              200,
              rows.map((r) => ({
                id: r.id,
                code: r.code,
                label: r.label,
                classId: r.class_id || '',
                className: r.class_name || '全校自选班级',
                maxUses: r.max_uses,
                usedCount: r.used_count,
                expiresAt: r.expires_at,
                createdAt: r.created_at,
                joinBundle: encodeJoinBundle({
                  serverUrl: origin,
                  inviteCode: r.code,
                  classId: r.class_id || '',
                  orgName: org.name,
                  publicKey: signing.publicKeyBase64,
                }),
              }))
            );
          }
          if (method === 'POST') {
            const body = await readJson(req, 8192);
            const org = getOrg();
            const classId = body.classId ? ensureClassExists(String(body.classId)).id : null;
            const id = randomId('inv');
            const code = generateInviteCode();
            const maxUses = Math.max(0, parseInt(body.maxUses ?? 5, 10));
            const expiresHours = Math.max(0, parseFloat(body.expiresHours ?? 24));
            if (!Number.isFinite(maxUses) || !Number.isFinite(expiresHours)) fail(400, '无效邀请限制');
            const expiresAt = expiresHours > 0 ? Date.now() + Math.round(expiresHours * 3600 * 1000) : 0;
            const label = String(body.label || '').trim().slice(0, 60);
            db.prepare(
              'INSERT INTO invites (id, code, label, class_id, max_uses, used_count, expires_at, created_at, revoked) VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0)'
            ).run(id, code, label, classId, maxUses, expiresAt, Date.now());
            const origin = String(body.serverUrl || externalOrigin(req)).replace(/\/+$/, '');
            addAudit(admin.username, 'invite.create', id, { classId, maxUses }, ip);
            return sendJson(res, 201, {
              id,
              code,
              label,
              classId: classId || '',
              maxUses,
              expiresAt,
              joinBundle: encodeJoinBundle({
                serverUrl: origin,
                inviteCode: code,
                classId: classId || '',
                orgName: org.name,
                publicKey: signing.publicKeyBase64,
              }),
              provisioning: {
                version: 2,
                serverUrl: origin,
                inviteCode: code,
                signingPublicKey: signing.publicKeyBase64,
                ...(classId ? { classId } : {}),
                orgName: org.name,
              },
            });
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/invites/revoke-all') {
          const info = db.prepare('UPDATE invites SET revoked = 1 WHERE revoked = 0').run();
          addAudit(admin.username, 'invite.revoke_all', 'all', { count: info.changes }, ip);
          return sendJson(res, 200, { ok: true, revokedCount: info.changes });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/v1/admin/invites/')) {
          const id = decodeURIComponent(pathname.slice('/api/v1/admin/invites/'.length));
          db.prepare('UPDATE invites SET revoked = 1 WHERE id = ?').run(id);
          addAudit(admin.username, 'invite.revoke', id, {}, ip);
          return sendJson(res, 200, { ok: true });
        }

        // Devices management
        if (method === 'GET' && pathname === '/api/v1/admin/devices') {
          const rows = db
            .prepare(
              `SELECT d.*, c.name AS class_name FROM devices d
               LEFT JOIN classes c ON c.id = d.class_id
               WHERE d.status != 'revoked'
               ORDER BY d.last_seen_at DESC`
            )
            .all();
          return sendJson(res, 200, rows.map(formatDeviceRow));
        }

        const devMatch = pathname.match(/^\/api\/v1\/admin\/devices\/([^/]+)$/);
        if (devMatch) {
          const devId = decodeURIComponent(devMatch[1]);
          const existing = db.prepare('SELECT * FROM devices WHERE id = ?').get(devId);
          if (!existing) fail(404, '设备不存在');
          if (method === 'PATCH') {
            const body = await readJson(req, 8192);
            const name = body.name !== undefined ? String(body.name).trim().slice(0, 64) : existing.name;
            const classId =
              body.classId !== undefined ? (body.classId ? ensureClassExists(String(body.classId)).id : null) : existing.class_id;
            const clearAlert = body.clearCloneAlert === true;
            db.prepare("UPDATE devices SET name = ?, class_id = ?, clone_alert = CASE WHEN ? THEN '' ELSE clone_alert END WHERE id = ?").run(
              name || existing.name,
              classId,
              clearAlert ? 1 : 0,
              devId
            );
            if (classId !== existing.class_id) {
              db.prepare('DELETE FROM kv_settings WHERE key IN (?,?)').run('appearance:'+devId,'appearance:'+devId+':digest');
              db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE device_id = ? AND claimed_at = 0').run(devId);
              events.disconnectDevice(devId);
            }
            events.notifyPolicyChanged('device', devId, nextPolicySeq());
            addAudit(
              admin.username,
              'device.update',
              devId,
              { before: { name: existing.name, classId: existing.class_id }, after: { name: name || existing.name, classId } },
              ip
            );
            return sendJson(res, 200, { ok: true });
          }
          if (method === 'DELETE') {
            db.prepare("UPDATE devices SET status = 'revoked' WHERE id = ?").run(devId);
            db.prepare('UPDATE mobile_qr_tickets SET revoked = 1 WHERE device_id = ? AND claimed_at = 0').run(devId);
            const cmdObj = signCommandObject({
              id: randomId('cmd'),
              scope: 'device',
              targetId: devId,
              type: 'unenroll',
              payload: { reason: '管理员已从集控中心解绑该设备' },
              createdAt: Date.now(),
            });
            events.pushCommand(cmdObj);
            events.disconnectDevice(devId);
            db.prepare('DELETE FROM kv_settings WHERE key IN (?,?)').run('appearance:'+devId,'appearance:'+devId+':digest');
            addAudit(admin.username, 'device.revoke', devId, { name: existing.name }, ip);
            return sendJson(res, 200, { ok: true });
          }
        }

        // Batch Multi-Target Policy Update (apply same changes to selected classes / devices / global in 1 click)
        if (pathname === '/api/v1/admin/policies/batch' && method === 'PUT') {
          const body = await readJson(req, 16 * 1024 * 1024);
          const targets = Array.isArray(body.targets) ? body.targets : [];
          if (targets.length === 0) fail(400, '请至少选择一个目标（全校、班级或设备）');
          if (targets.length > 200) fail(400, '单次最多同时配置 200 个目标');
          const rawPatch = body.patch && typeof body.patch === 'object' ? body.patch : {};
          const note = String(body.note || '').trim().slice(0, 120);
          const now = Date.now();
          const applied = [];

          for (const t of targets) {
            const scope = ['global', 'class', 'device'].includes(t?.scope) ? t.scope : '';
            const targetId = scope === 'global' ? '' : String(t?.targetId || '').trim();
            if (!scope || (scope !== 'global' && !targetId)) fail(400, '目标范围无效');
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) {
              fail(404, `目标设备 ${targetId} 不存在或已解绑`);
            }
          }

          let lastVer = 0;
          for (const t of targets) {
            const scope = t.scope;
            const targetId = scope === 'global' ? '' : String(t.targetId).trim();
            const cleanPatch = sanitizePolicyPatch(rawPatch, { isGlobal: scope === 'global' });
            const cur = db.prepare('SELECT policy_json, version FROM policies WHERE scope = ? AND target_id = ?').get(scope, targetId);
            const beforePatch = cur ? JSON.parse(cur.policy_json || '{}') : {};
            const mergedPatch = mergePolicyPatch(beforePatch, cleanPatch);
            if (scope !== 'global') {
              for (const [k, v] of Object.entries(mergedPatch)) {
                if (v === null) delete mergedPatch[k];
              }
            }
            const nextVer = nextPolicySeq();
            lastVer = nextVer;
            db.prepare(
              `INSERT INTO policies (scope, target_id, policy_json, version, updated_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(scope, target_id) DO UPDATE SET policy_json = excluded.policy_json, version = excluded.version, updated_at = excluded.updated_at`
            ).run(scope, targetId, JSON.stringify(mergedPatch), nextVer, now);
            recordPolicyHistory(db, { scope, targetId, policyObj: mergedPatch, version: nextVer, actor: admin.username, note: note || '批量下发策略' });
            events.notifyPolicyChanged(scope, targetId, nextVer);
            applied.push({ scope, targetId, version: nextVer });
          }
          addAudit(admin.username, 'policy.update', `batch:${applied.length}`, { count: applied.length, keys: Object.keys(rawPatch), version: lastVer }, ip);
          return sendJson(res, 200, { ok: true, count: applied.length, version: lastVer, applied });
        }

        // Batch Commands & Announcements for multi-selected targets
        if (pathname === '/api/v1/admin/commands/batch' && method === 'POST') {
          const body = await readJson(req, 65536);
          const targets = Array.isArray(body.targets) ? body.targets : [];
          if (targets.length === 0) fail(400, '请至少选择一个目标');
          const type = String(body.type || 'popup').trim();
          const validTypes = ['popup', 'sync_now', 'set_theme', 'clear_day', 'reload_plugins', 'check_update', 'restart_update', 'unenroll'];
          if (!validTypes.includes(type)) fail(400, '不支持的远程指令类型');
          const payload = body.payload && typeof body.payload === 'object' ? { ...body.payload } : {};
          if (type === 'popup' && !String(payload.title || payload.message || '').trim()) fail(400, '弹窗通知需填写标题或正文内容');
          if (type === 'clear_day' && !isValidDayKey(String(payload.date || '').trim())) fail(400, '清空作业指令必须明确指定日期');
          const ttlSec = Number(body.ttlSec ?? (type === 'clear_day' ? 14400 : 86400));
          if (!Number.isInteger(ttlSec) || ttlSec < 1 || ttlSec > 604800) fail(400, '指令有效期为 1 秒至 7 天');
          const now = Date.now();
          const expiresAt = now + ttlSec * 1000;
          const normalizedTargets = [];
          for (const t of targets) {
            const scope = ['global', 'class', 'device'].includes(t?.scope) ? t.scope : '';
            const targetId = scope === 'global' ? '' : String(t?.targetId || '').trim();
            if (!scope || (scope !== 'global' && !targetId)) fail(400, '目标范围无效');
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status = 'active'").get(targetId)) fail(404, '目标设备不存在');
            normalizedTargets.push({ scope, targetId });
          }
          const sent = [];
          db.exec('BEGIN IMMEDIATE');
          try {
            for (const { scope, targetId } of normalizedTargets) {
              const id = randomId('cmd');
              db.prepare('INSERT INTO commands (id, scope, target_id, type, payload_json, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
                id, scope, targetId, type, JSON.stringify(payload), admin.username, now, expiresAt
              );
              const cmdObj = signCommandObject({ id, scope, targetId, type, payload, createdAt: now, expiresAt });
              sent.push(cmdObj);
            }
            db.exec('COMMIT');
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }
          for (const cmdObj of sent) {
            events.pushCommand(cmdObj);
          }
          addAudit(admin.username, `command.${type}`, `batch:${sent.length}`, { count: sent.length, payload }, ip);
          return sendJson(res, 201, { ok: true, count: sent.length, commands: sent });
        }

        if (pathname === '/api/v1/admin/announcements/batch' && method === 'POST') {
          const body = await readJson(req, 32768);
          const targets = Array.isArray(body.targets) ? body.targets : [];
          if (targets.length === 0) fail(400, '请至少选择一个投放目标');
          const text = String(body.text || '').trim().slice(0, 500);
          if (!text) fail(400, '公告内容不能为空');
          const now = Date.now();
          const normalizedTargets = [];
          for (const t of targets) {
            const scope = ['global', 'class', 'device'].includes(t?.scope) ? t.scope : '';
            const targetId = scope === 'global' ? '' : String(t?.targetId || '').trim();
            if (!scope || (scope !== 'global' && !targetId)) fail(400, '目标范围无效');
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) fail(404, '目标设备不存在');
            normalizedTargets.push({ scope, targetId });
          }
          const created = [];
          db.exec('BEGIN IMMEDIATE');
          try {
            for (const { scope, targetId } of normalizedTargets) {
              const id = randomId('ann');
              db.prepare(
                `INSERT INTO announcements (id, scope, target_id, text, detail, tone, speed, closable, pinned, enabled, starts_at, ends_at, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              ).run(
                id, scope, targetId, text, String(body.detail || '').trim().slice(0, 4000),
                ['info', 'success', 'warning', 'urgent'].includes(body.tone) ? body.tone : 'info',
                ['slow', 'normal', 'fast'].includes(body.speed) ? body.speed : 'normal',
                body.closable ? 1 : 0, body.pinned ? 1 : 0, body.enabled === false ? 0 : 1,
                Number(body.startsAt || 0) || 0, Number(body.endsAt || 0) || 0, now, now
              );
              created.push(id);
            }
            db.exec('COMMIT');
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }
          for (const { scope, targetId } of normalizedTargets) {
            events.notifyAnnouncementsChanged(scope, targetId);
          }
          addAudit(admin.username, 'announcement.create', `batch:${created.length}`, { count: created.length, text: text.slice(0, 50) }, ip);
          return sendJson(res, 201, { ok: true, count: created.length, ids: created });
        }

        // Theme Pack Repository & Distribution (.zytheme)
        if (pathname === '/api/v1/admin/themes') {
          if (method === 'GET') return sendJson(res, 200, themes.listThemes());
          if (method === 'POST') {
            const body = await readJson(req, 3 * 1024 * 1024);
            const rawPack = body.pack && typeof body.pack === 'object' ? body.pack : body;
            const saved = themes.saveThemePack(rawPack);
            if (Array.isArray(body.assignments)) {
              themes.setAssignments(saved.id, body.assignments);
            }
            addAudit(admin.username, 'theme.upload', saved.id, { name: saved.name, version: saved.version }, ip);
            return sendJson(res, 201, themes.getThemeById(saved.id));
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/themes/install-starters') {
          const installed = themes.installOfficialStarters();
          addAudit(admin.username, 'theme.install_starters', 'official', { count: installed.length }, ip);
          return sendJson(res, 200, { ok: true, themes: installed });
        }

        const thmPackMatch = pathname.match(/^\/api\/v1\/admin\/themes\/([^/]+)\/pack$/);
        if (thmPackMatch && method === 'GET') {
          const themeId = decodeURIComponent(thmPackMatch[1]);
          const packJson = themes.getPackJson(themeId);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(packJson);
        }

        const thmAssignMatch = pathname.match(/^\/api\/v1\/admin\/themes\/([^/]+)\/assignments$/);
        if (thmAssignMatch && method === 'PUT') {
          const themeId = decodeURIComponent(thmAssignMatch[1]);
          const body = await readJson(req, 65536);
          const updated = themes.setAssignments(themeId, body.assignments || []);
          addAudit(admin.username, 'theme.assign', themeId, { count: updated.assignments.length }, ip);
          return sendJson(res, 200, updated);
        }

        const thmTargetMatch = pathname.match(/^\/api\/v1\/admin\/themes\/([^/]+)\/assign-targets$/);
        if (thmTargetMatch && method === 'POST') {
          const themeId = decodeURIComponent(thmTargetMatch[1]);
          const body = await readJson(req, 65536);
          const updated = themes.assignTargets(themeId, body.targets || [], body.mode || 'install');
          addAudit(admin.username, 'theme.assign', themeId, { mode: body.mode || 'install', count: (body.targets || []).length }, ip);
          return sendJson(res, 200, updated);
        }

        const thmDelMatch = pathname.match(/^\/api\/v1\/admin\/themes\/([^/]+)$/);
        if (thmDelMatch && method === 'DELETE') {
          const themeId = decodeURIComponent(thmDelMatch[1]);
          themes.deleteTheme(themeId);
          addAudit(admin.username, 'theme.delete', themeId, {}, ip);
          return sendJson(res, 200, { ok: true });
        }

        // 3-Layer Policy Management + History + 1-Click Rollback (M1 & U3)
        if (pathname === '/api/v1/admin/policies/history' && method === 'GET') {
          const scope = urlObj.searchParams.get('scope') ?? (method === 'GET' ? 'global' : '');
          if (!['global','class','device'].includes(scope) || (scope !== 'global' && !urlObj.searchParams.get('targetId')?.trim())) fail(400, '无效策略范围');
          const targetId = scope === 'global' ? '' : urlObj.searchParams.get('targetId') || '';
          return sendJson(res, 200, listPolicyHistory(db, scope, targetId));
        }

        if (pathname === '/api/v1/admin/policies/rollback' && method === 'POST') {
          const body = await readJson(req, 8192);
          const historyId = String(body.historyId || '').trim();
          const snap = db.prepare('SELECT * FROM policy_history WHERE id = ?').get(historyId);
          if (!snap) fail(404, '未找到该历史策略版本');
          if (snap.scope === 'class') ensureClassExists(snap.target_id);
          if (snap.scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(snap.target_id)) {
            fail(404, '目标设备不存在或已解绑');
          }
          const nextVer = nextPolicySeq();
          const now = Date.now();
          const restoredPatch = sanitizePolicyPatch(JSON.parse(snap.policy_json || '{}'), {
            isGlobal: snap.scope === 'global',
          });
          db.prepare(
            `INSERT INTO policies (scope, target_id, policy_json, version, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(scope, target_id) DO UPDATE SET policy_json = excluded.policy_json, version = excluded.version, updated_at = excluded.updated_at`
          ).run(snap.scope, snap.target_id, JSON.stringify(restoredPatch), nextVer, now);
          recordPolicyHistory(db, {
            scope: snap.scope,
            targetId: snap.target_id,
            policyObj: restoredPatch,
            version: nextVer,
            actor: admin.username,
            note: `回滚至版本 v${snap.version}`,
          });
          events.notifyPolicyChanged(snap.scope, snap.target_id, nextVer);
          addAudit(admin.username, 'policy.rollback', `${snap.scope}:${snap.target_id || 'all'}`, { toVersion: snap.version, newVersion: nextVer }, ip);
          return sendJson(res, 200, { ok: true, version: nextVer, patch: restoredPatch });
        }

        if (pathname === '/api/v1/admin/policies') {
          const scope = urlObj.searchParams.get('scope') ?? (method === 'GET' ? 'global' : '');
          if (!['global','class','device'].includes(scope) || (scope !== 'global' && !urlObj.searchParams.get('targetId')?.trim())) fail(400, '无效策略范围');
          const targetId = scope === 'global' ? '' : urlObj.searchParams.get('targetId') || '';
          if (!['global', 'class', 'device'].includes(scope)) fail(400, 'Invalid scope');
          if (method === 'GET') {
            const row = db
              .prepare('SELECT policy_json, version, updated_at FROM policies WHERE scope = ? AND target_id = ?')
              .get(scope, targetId);
            const devClassId =
              scope === 'device'
                ? db.prepare('SELECT class_id FROM devices WHERE id = ?').get(targetId)?.class_id || ''
                : scope === 'class'
                  ? targetId
                  : '';
            const effective = resolveEffectivePolicy(db, {
              classId: devClassId,
              deviceId: scope === 'device' ? targetId : '',
            });
            return sendJson(res, 200, {
              scope,
              targetId,
              defaults: DEFAULT_POLICY,
              patch: row ? JSON.parse(row.policy_json || '{}') : {},
              version: row?.version || 0,
              updatedAt: row?.updated_at || 0,
              effective: effective.policy,
              layerSources: effective.layerSources,
            });
          }
          if (method === 'PUT') {
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) {
              fail(404, '目标设备不存在或已解绑');
            }
            const body = await readJson(req, 16 * 1024 * 1024);
            const cleanPatch = sanitizePolicyPatch(body, { isGlobal: scope === 'global' });
            const cur = db.prepare('SELECT policy_json, version FROM policies WHERE scope = ? AND target_id = ?').get(scope, targetId);
            const beforePatch = cur ? JSON.parse(cur.policy_json || '{}') : {};
            const mergedPatch = mergePolicyPatch(beforePatch, cleanPatch);
            if (scope !== 'global') {
              for (const [k, v] of Object.entries(mergedPatch)) {
                if (v === null) delete mergedPatch[k];
              }
            }
            const nextVer = nextPolicySeq();
            const now = Date.now();
            db.prepare(
              `INSERT INTO policies (scope, target_id, policy_json, version, updated_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(scope, target_id) DO UPDATE SET policy_json = excluded.policy_json, version = excluded.version, updated_at = excluded.updated_at`
            ).run(scope, targetId, JSON.stringify(mergedPatch), nextVer, now);
            recordPolicyHistory(db, {
              scope,
              targetId,
              policyObj: mergedPatch,
              version: nextVer,
              actor: admin.username,
              note: String(body._note || '').trim().slice(0, 120),
            });
            events.notifyPolicyChanged(scope, targetId, nextVer);
            const changedDiff = {};
            for (const k of Object.keys(cleanPatch)) {
              if (k === 'subjectCards') {
                changedDiff[k] = Object.keys(cleanPatch.subjectCards);
              } else if (k === 'settingsPinHash' || k === 'localExitPinHash') {
                changedDiff[k] = { before: beforePatch[k] ? '已设置' : '未设置', after: mergedPatch[k] ? '已更新' : '已清除' };
              } else if (JSON.stringify(beforePatch[k]) !== JSON.stringify(mergedPatch[k])) {
                changedDiff[k] = { before: beforePatch[k] ?? '(继承)', after: mergedPatch[k] ?? '(继承)' };
              }
            }
            addAudit(admin.username, 'policy.update', `${scope}:${targetId || 'all'}`, { diff: changedDiff, version: nextVer }, ip);
            return sendJson(res, 200, { ok: true, version: nextVer, patch: mergedPatch });
          }
        }

        // Announcements (Top Marquee Bar)
        if (pathname === '/api/v1/admin/announcements') {
          if (method === 'GET') {
            const rows = db.prepare('SELECT * FROM announcements ORDER BY pinned DESC, updated_at DESC').all();
            return sendJson(
              res,
              200,
              rows.map((r) => ({
                id: r.id,
                scope: r.scope,
                targetId: r.target_id,
                text: r.text,
                detail: r.detail,
                tone: r.tone,
                speed: r.speed,
                closable: Boolean(r.closable),
                pinned: Boolean(r.pinned),
                enabled: Boolean(r.enabled),
                startsAt: r.starts_at,
                endsAt: r.ends_at,
                createdAt: r.created_at,
                updatedAt: r.updated_at,
              }))
            );
          }
          if (method === 'POST') {
            const body = await readJson(req, 16384);
            const text = String(body.text || '').trim().slice(0, 500);
            if (!text) fail(400, '公告内容不能为空');
            const scope = body.scope;
            if (!['global', 'class', 'device'].includes(scope) || (scope !== 'global' && !String(body.targetId || '').trim())) fail(400, '请选择有效的发布范围和目标');
            const targetId = scope === 'global' ? '' : String(body.targetId || '').trim();
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) {
              fail(404, '目标设备不存在或已解绑');
            }
            const id = randomId('ann');
            const now = Date.now();
            db.prepare(
              `INSERT INTO announcements (id, scope, target_id, text, detail, tone, speed, closable, pinned, enabled, starts_at, ends_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              id,
              scope,
              targetId,
              text,
              String(body.detail || '').trim().slice(0, 4000),
              ['info', 'success', 'warning', 'urgent'].includes(body.tone) ? body.tone : 'info',
              ['slow', 'normal', 'fast'].includes(body.speed) ? body.speed : 'normal',
              body.closable ? 1 : 0,
              body.pinned ? 1 : 0,
              body.enabled === false ? 0 : 1,
              Number(body.startsAt || 0) || 0,
              Number(body.endsAt || 0) || 0,
              now,
              now
            );
            events.notifyAnnouncementsChanged(scope, targetId);
            addAudit(admin.username, 'announcement.create', id, { scope, targetId, text: text.slice(0, 50) }, ip);
            return sendJson(res, 201, { id, ok: true });
          }
        }

        const annMatch = pathname.match(/^\/api\/v1\/admin\/announcements\/([^/]+)$/);
        if (annMatch) {
          const id = decodeURIComponent(annMatch[1]);
          const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id);
          if (!row) fail(404, '公告不存在');
          if (method === 'PATCH') {
            const body = await readJson(req, 16384);
            db.prepare(
              `UPDATE announcements SET
                 text = ?, detail = ?, tone = ?, speed = ?, closable = ?, pinned = ?, enabled = ?,
                 starts_at = ?, ends_at = ?, updated_at = ?
               WHERE id = ?`
            ).run(
              body.text !== undefined ? String(body.text).trim().slice(0, 500) : row.text,
              body.detail !== undefined ? String(body.detail).trim().slice(0, 4000) : row.detail,
              ['info', 'success', 'warning', 'urgent'].includes(body.tone) ? body.tone : row.tone,
              ['slow', 'normal', 'fast'].includes(body.speed) ? body.speed : row.speed,
              body.closable !== undefined ? (body.closable ? 1 : 0) : row.closable,
              body.pinned !== undefined ? (body.pinned ? 1 : 0) : row.pinned,
              body.enabled !== undefined ? (body.enabled ? 1 : 0) : row.enabled,
              body.startsAt !== undefined ? Number(body.startsAt) || 0 : row.starts_at,
              body.endsAt !== undefined ? Number(body.endsAt) || 0 : row.ends_at,
              Date.now(),
              id
            );
            events.notifyAnnouncementsChanged(row.scope, row.target_id);
            addAudit(admin.username, 'announcement.update', id, { text: body.text || row.text }, ip);
            return sendJson(res, 200, { ok: true });
          }
          if (method === 'DELETE') {
            db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
            events.notifyAnnouncementsChanged(row.scope, row.target_id);
            addAudit(admin.username, 'announcement.delete', id, { text: row.text }, ip);
            return sendJson(res, 200, { ok: true });
          }
        }

        // Instant Remote Commands & Popup Broadcasts (H3 + F3 Signed)
        if (pathname === '/api/v1/admin/commands') {
          if (method === 'GET') {
            const cmds = db.prepare('SELECT * FROM commands ORDER BY created_at DESC LIMIT 50').all();
            const ackStmt = db.prepare(
              `SELECT a.device_id, a.ok, a.message, a.acknowledged_at, d.name AS device_name
               FROM command_acks a LEFT JOIN devices d ON d.id = a.device_id
               WHERE a.command_id = ?`
            );
            const totalActive = db.prepare("SELECT COUNT(*) AS c FROM devices WHERE status != 'revoked'").get().c;
            return sendJson(
              res,
              200,
              cmds.map((c) => {
                const acks = ackStmt.all(c.id);
                let targetTotal = totalActive;
                if (c.scope === 'class') {
                  targetTotal = db
                    .prepare("SELECT COUNT(*) AS c FROM devices WHERE status != 'revoked' AND class_id = ?")
                    .get(c.target_id).c;
                } else if (c.scope === 'device') {
                  targetTotal = 1;
                }
                return {
                  id: c.id,
                  scope: c.scope,
                  targetId: c.target_id,
                  type: c.type,
                  payload: JSON.parse(c.payload_json || '{}'),
                  createdBy: c.created_by,
                  createdAt: c.created_at,
                  expiresAt: c.expires_at,
                  ackCount: acks.length,
                  targetTotal,
                  acks,
                };
              })
            );
          }
          if (method === 'POST') {
            const body = await readJson(req, 32768);
            const type = String(body.type || 'popup').trim();
            const validTypes = ['popup', 'sync_now', 'set_theme', 'clear_day', 'reload_plugins', 'check_update', 'restart_update', 'unenroll'];
            if (!validTypes.includes(type)) fail(400, '不支持的远程指令类型');
            const scope = body.scope;
            if (!['global', 'class', 'device'].includes(scope) || (scope !== 'global' && !String(body.targetId || '').trim())) fail(400, '请选择有效的发布范围和目标');
            const targetId = scope === 'global' ? '' : String(body.targetId || '').trim();
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) {
              fail(404, '目标设备不存在或已解绑');
            }
            if (scope !== 'global' && !targetId) fail(400, '请指定目标班级或设备');
            const payload = body.payload && typeof body.payload === 'object' ? { ...body.payload } : {};
            if (type === 'popup' && !String(payload.title || payload.message || '').trim()) {
              fail(400, '弹窗通知需填写标题或正文内容');
            }
            // H3: clear_day MUST carry explicit YYYY-MM-DD date so offline devices never wipe next day's homework!
            if (type === 'clear_day') {
              const date = String(payload.date || '').trim();
              if (!isValidDayKey(date)) {
                fail(400, '清空作业指令必须明确指定日期（YYYY-MM-DD）');
              }
              payload.date = date;
            }
            const id = randomId('cmd');
            const now = Date.now();
            const ttlSec = Number(body.ttlSec ?? (type === 'clear_day' ? 14400 : 86400));
            if (!Number.isInteger(ttlSec) || ttlSec < 1 || ttlSec > 604800) fail(400, '指令有效期为 1 秒至 7 天');
            if (scope === 'class') ensureClassExists(targetId);
            if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id=? AND status='active'").get(targetId)) fail(404, '设备不存在');
            const expiresAt = now + ttlSec * 1000;
            db.prepare(
              'INSERT INTO commands (id, scope, target_id, type, payload_json, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            ).run(id, scope, targetId, type, JSON.stringify(payload), admin.username, now, expiresAt);

            const cmdObj = signCommandObject({ id, scope, targetId, type, payload, createdAt: now, expiresAt });
            events.pushCommand(cmdObj);
            addAudit(admin.username, `command.${type}`, `${scope}:${targetId || 'all'}`, { id, payload }, ip);
            return sendJson(res, 201, cmdObj);
          }
        }

        // Remote Plugin Repository & Distribution (Section 6 + H6 + F3)
        if (pathname === '/api/v1/admin/plugins') {
          if (method === 'GET') return sendJson(res, 200, plugins.listPlugins());
          if (method === 'POST') {
            const body = await readJson(req, MAX_JSON_BYTES);
            const manifest = body.manifest || (body.id && body.name ? body : null);
            const files = { ...(body.files && typeof body.files === 'object' ? body.files : {}) };
            if (typeof body.runtimeSource === 'string' && body.runtimeSource && manifest?.runtimeScript) {
              files[manifest.runtimeScript] = body.runtimeSource;
            }
            if (body.assignments !== undefined) plugins.validateAssignments(body.assignments);
            const saved = plugins.savePlugin({ manifest, files, allowNode: body.allowNode === true });
            if (Array.isArray(body.assignments)) {
              plugins.setAssignments(saved.id, body.assignments);
            }
            addAudit(admin.username, 'plugin.upload', saved.id, { version: saved.version, hasNodeRuntime: saved.hasNodeRuntime }, ip);
            return sendJson(res, 201, plugins.getPluginById(saved.id));
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/plugins/upload-ztp') {
          const zipBytes = await readBody(req, 32 * 1024 * 1024);
          const allowNode = urlObj.searchParams.get('allowNode') === '1';
          const saved = plugins.savePluginFromZtp(zipBytes, { allowNode });
          addAudit(admin.username, 'plugin.upload', saved.id, { version: saved.version, format: saved.manifest?.mortise ? 'mortise' : 'ztp', hasNodeRuntime: saved.hasNodeRuntime }, ip);
          return sendJson(res, 201, saved);
        }

        if (method === 'POST' && pathname === '/api/v1/admin/plugins/upload-mortise') {
          const archiveBytes = await readBody(req, 4200000);
          const saved = plugins.saveMortisePackage(archiveBytes);
          addAudit(admin.username, 'plugin.upload', saved.id, { version: saved.version, format: 'mortise', hasNodeRuntime: false }, ip);
          return sendJson(res, 201, saved);
        }

        if (method === 'POST' && pathname === '/api/v1/admin/plugins/install-official') {
          const installed = plugins.installOfficialStarters();
          addAudit(admin.username, 'plugin.install_official', 'starters', { count: installed.length }, ip);
          return sendJson(res, 200, { ok: true, plugins: installed });
        }

        const plugTargetMatch = pathname.match(/^\/api\/v1\/admin\/plugins\/([^/]+)\/assign-targets$/);
        if (plugTargetMatch && method === 'POST') {
          const pluginId = decodeURIComponent(plugTargetMatch[1]);
          const body = await readJson(req, 65536);
          const updated = plugins.assignTargets(pluginId, body.targets || [], {
            mode: body.mode || 'required',
            presetSettings: body.presetSettings,
            lockSettings: body.lockSettings === true,
          });
          addAudit(admin.username, 'plugin.assign', pluginId, { mode: body.mode || 'required', count: (body.targets || []).length }, ip);
          return sendJson(res, 200, updated);
        }

        const plugNodeMatch = pathname.match(/^\/api\/v1\/admin\/plugins\/([^/]+)\/node-policy$/);
        if (plugNodeMatch && method === 'PUT') {
          const pluginId = decodeURIComponent(plugNodeMatch[1]);
          const body = await readJson(req, 4096);
          if (typeof body.allowNode !== 'boolean') fail(400, '请明确选择是否允许 Node');
          const updated = plugins.setAllowNode(pluginId, body.allowNode);
          addAudit(admin.username, 'plugin.node_policy', pluginId, { allowNode: updated.allowNode }, ip);
          return sendJson(res, 200, updated);
        }

        const plugAssignMatch = pathname.match(/^\/api\/v1\/admin\/plugins\/([^/]+)\/assignments$/);
        if (plugAssignMatch && method === 'PUT') {
          const pluginId = decodeURIComponent(plugAssignMatch[1]);
          const body = await readJson(req, 65536);
          const updated = plugins.setAssignments(pluginId, body.assignments || []);
          addAudit(admin.username, 'plugin.assign', pluginId, { count: updated.assignments.length }, ip);
          return sendJson(res, 200, updated);
        }

        const plugDelMatch = pathname.match(/^\/api\/v1\/admin\/plugins\/([^/]+)$/);
        if (plugDelMatch && method === 'DELETE') {
          const pluginId = decodeURIComponent(plugDelMatch[1]);
          plugins.deletePlugin(pluginId);
          addAudit(admin.username, 'plugin.delete', pluginId, {}, ip);
          return sendJson(res, 200, { ok: true });
        }

        // Updates, Forced/Pinned/Rollback Policy & Streaming Upload (F1, F3, L6, M22)
        if (pathname === '/api/v1/admin/updates/policy') {
          if (method === 'GET') {
            return sendJson(res, 200, { policy: updates.getPolicy(), releases: updates.listReleases() });
          }
          if (method === 'PUT') {
            const body = await readJson(req, 16384);
            const before = updates.getPolicy();
            const next = updates.updatePolicy(body);
            addAudit(
              admin.username,
              'updates.policy',
              next.mode,
              { beforeMode: before.mode, afterMode: next.mode, targetVersion: next.targetVersion, scope: next.scope, targetClassIds: next.targetClassIds, targetDeviceIds: next.targetDeviceIds },
              ip
            );
            return sendJson(res, 200, { ok: true, policy: next });
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/updates/sync-github') {
          const result = await updates.syncFromGithub();
          addAudit(admin.username, 'updates.sync_github', `${result.syncedCount} releases`, {}, ip);
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (method === 'POST' && pathname === '/api/v1/admin/updates/prepare') {
          const { tagName } = await readJson(req, 4096);
          const release = updates.listReleases().find(r => r.tagName === tagName);
          if (!release) fail(404, '该版本不存在，请刷新版本列表');
          updates.warmRelease(release);
          return sendJson(res, 202, { releases: updates.listReleases() });
        }

        if (method === 'POST' && pathname === '/api/v1/admin/updates/cache-asset') {
          const body = await readJson(req, 4096);
          const assetId = String(body.assetId || '').trim();
          if (!assetId) fail(400, '缺少 assetId');
          const task = await updates.cacheAssetToServer(assetId);
          if (body.wait === true && task.done) await task.done;
          addAudit(admin.username, 'updates.cache', assetId, {}, ip);
          return sendJson(res, 200, { ok: true, status: task.progress?.status || task.status, progress: task.progress });
        }

        // L6: Streaming upload directly to disk without RAM spike!
        if (method === 'POST' && pathname === '/api/v1/admin/updates/upload') {
          const version = urlObj.searchParams.get('version') || req.headers['x-package-version'] || '';
          const tagName = urlObj.searchParams.get('tagName') || '';
          const platform = urlObj.searchParams.get('platform') || '';
          const fileName = urlObj.searchParams.get('fileName') || req.headers['x-package-filename'] || '';
          const notes = urlObj.searchParams.get('notes') || '';
          const created = await updates.registerUploadedStream(req, {
            version,
            tagName,
            platform,
            fileName,
            notes,
            maxBytes: MAX_UPLOAD_BYTES,
          });
          addAudit(admin.username, 'updates.upload', created.id, { size: created.size, version: created.version }, ip);
          return sendJson(res, 201, created);
        }

        if (method === 'DELETE' && pathname.startsWith('/api/v1/admin/updates/assets/')) {
          const assetId = decodeURIComponent(pathname.slice('/api/v1/admin/updates/assets/'.length));
          updates.removeCachedAsset(assetId);
          addAudit(admin.username, 'updates.delete_cache', assetId, {}, ip);
          return sendJson(res, 200, { ok: true });
        }

        // Centralized AI Config & Stats (H4: NEVER returns plaintext API keys!)
        if (pathname === '/api/v1/admin/ai/config') {
          if (method === 'GET') {
            return sendJson(res, 200, aiProxy.getAdminSafeConfig());
          }
          if (method === 'PUT') {
            const body = await readJson(req, 65536);
            const cur = getKv('ai_config', {});
            const mergeProviders = (incoming, existing) => {
              if (!Array.isArray(incoming)) return existing || [];
              return incoming.map((p, idx) => {
                const prev = (existing || []).find((e) => e.id === p.id);
                const rawKey = String(p.apiKey || '').trim();
                const keepPrevKey = (!rawKey || rawKey.startsWith('••••')) && prev?.apiKey;
                const baseUrl = String(p.baseUrl || '').trim().replace(/\/+$/, '');
                let url;
                try { url = new URL(baseUrl); } catch { fail(400, '接口地址无效'); }
                if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.hash || url.search) fail(400, '接口地址无效');
                if (!String(p.model || '').trim()) fail(400, '请填写模型名称');
                if (keepPrevKey && new URL(prev.baseUrl).origin !== url.origin) fail(400, '更换服务地址后请重新填写密钥');
                if (!keepPrevKey && !rawKey) fail(400, '请填写 API 密钥');
                return {
                  id: String(p.id || randomId('prov')),
                  name: String(p.name || `线路 ${idx + 1}`).trim(),
                  baseUrl,
                  exactUrl: p.exactUrl === true,
                  apiKey: keepPrevKey ? prev.apiKey : rawKey,
                  model: String(p.model || '').trim(),
                  enabled: p.enabled !== false,
                };
              });
            };

            const next = {
              enabled: body.enabled !== undefined ? Boolean(body.enabled) : cur.enabled !== false,
              llmProviders: mergeProviders(body.llmProviders, cur.llmProviders),
              asrProviders: mergeProviders(body.asrProviders, cur.asrProviders),
              dailyQuotaPerClass: body.dailyQuotaPerClass === undefined ? cur.dailyQuotaPerClass ?? null
                : body.dailyQuotaPerClass === null || body.dailyQuotaPerClass === '' ? null
                : Math.max(0, parseInt(body.dailyQuotaPerClass, 10) || 0),
              maxPerDevicePerMin:
                body.maxPerDevicePerMin !== undefined
                  ? Math.max(1, parseInt(body.maxPerDevicePerMin, 10) || 20)
                  : cur.maxPerDevicePerMin || 20,
              maxPerClassPerMin:
                body.maxPerClassPerMin !== undefined
                  ? Math.max(1, parseInt(body.maxPerClassPerMin, 10) || 45)
                  : cur.maxPerClassPerMin || 45,
              allowAiLab: body.allowAiLab !== undefined ? Boolean(body.allowAiLab) : cur.allowAiLab !== false,
              allowVoiceAi: body.allowVoiceAi !== undefined ? Boolean(body.allowVoiceAi) : cur.allowVoiceAi !== false,
            };
            setKv('ai_config', next);
            events.notifyPolicyChanged('global', '', nextPolicySeq());
            addAudit(
              admin.username,
              'ai.config.update',
              'global',
              { llmCount: next.llmProviders.length, asrCount: next.asrProviders.length, dailyQuota: next.dailyQuotaPerClass },
              ip
            );
            return sendJson(res, 200, { ok: true });
          }
        }

        if (method === 'POST' && pathname === '/api/v1/admin/ai/test') {
          const out = await aiProxy.proxyChat(
            {
              messages: [
                { role: 'system', content: '你是测试助手，仅回复 OK。' },
                { role: 'user', content: 'ping' },
              ],
            },
            { deviceId: 'admin-test', classId: '' }
          );
          const reply = out?.choices?.[0]?.message?.content || 'OK';
          return sendJson(res, 200, { ok: true, reply });
        }

        if (method === 'GET' && pathname === '/api/v1/admin/ai/stats') {
          const days = Math.max(1, Math.min(90, parseInt(urlObj.searchParams.get('days') || '7', 10) || 7));
          return sendJson(res, 200, aiProxy.getUsageStats(days));
        }

        // Audit Logs, Structured Server Logs & Maintenance (H22, M22)
        if (method === 'GET' && pathname === '/api/v1/admin/audit') {
          const limit = Math.max(1, Math.min(200, parseInt(urlObj.searchParams.get('limit') || '50', 10) || 50));
          const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit);
          return sendJson(
            res,
            200,
            rows.map((r) => ({
              id: r.id,
              actor: r.actor,
              action: r.action,
              target: r.target,
              detail: JSON.parse(r.detail_json || '{}'),
              ip: r.ip,
              createdAt: r.created_at,
            }))
          );
        }

        if (method === 'GET' && pathname === '/api/v1/admin/logs') {
          const limit = Math.max(1, Math.min(200, parseInt(urlObj.searchParams.get('limit') || '100', 10) || 100));
          return sendJson(res, 200, {
            logs: logger.recent(limit),
            disk: store.getDiskStats(),
          });
        }

        if (method === 'POST' && pathname === '/api/v1/admin/maintenance/cleanup') {
          const body = await readJson(req, 4096);
          store.runRetentionCleanup();
          const pruned = body.pruneUpdates ? updates.pruneCachedPackages(Math.max(1, parseInt(body.keepVersions || 3, 10) || 3)) : null;
          addAudit(admin.username, 'system.cleanup', 'maintenance', { pruned }, ip);
          return sendJson(res, 200, { ok: true, pruned, disk: store.getDiskStats() });
        }

        // H20: Full Consistent WAL-Safe Backup & Online Atomic Restore
        if (method === 'GET' && pathname === '/api/v1/admin/backup') {
          if (urlObj.searchParams.get('format') === 'json') {
            // Optional lightweight human-readable JSON export
            const classes = db.prepare('SELECT id, slug, name, grade, public_read, revision, board_json FROM classes WHERE archived = 0').all();
            const policies = db.prepare('SELECT * FROM policies').all();
            const announcements = db.prepare('SELECT * FROM announcements').all();
            return sendJson(res, 200, {
              exportedAt: new Date().toISOString(),
              serverVersion: SERVER_VERSION,
              org: { name: getOrg().name, subtitle: getOrg().subtitle },
              classes: classes.map((c) => ({ ...c, board: JSON.parse(c.board_json) })),
              policies: policies.map((p) => ({ ...p, policy: JSON.parse(p.policy_json) })),
              announcements,
              updatePolicy: updates.getPolicy(),
            });
          }
          const gz = store.createFullBackupBuffer();
          const fname = `zuoyetie-central-backup-${shanghaiTodayKey()}.zytbak.gz`;
          addAudit(admin.username, 'system.backup', fname, { bytes: gz.length }, ip);
          res.writeHead(200, {
            'content-type': 'application/gzip',
            'content-disposition': `attachment; filename="${fname}"`,
            'content-length': gz.length,
            'cache-control': 'no-store',
          });
          return res.end(gz);
        }

        if (method === 'POST' && pathname === '/api/v1/admin/restore') {
          const raw = await readBody(req, MAX_BACKUP_BYTES);
          const result = store.restoreFullBackupBuffer(raw);
          events.closeAll();
          homework.invalidate();
          events.notifyPolicyChanged('global', '', nextPolicySeq());
          events.notifyAnnouncementsChanged('global', '');
          events.notifyPluginsChanged('global', '');
          events.notifyThemesChanged('global', '');
          addAudit(admin.username, 'system.restore', 'full-backup', result, ip);
          return sendJson(res, 200, result);
        }

        fail(404, 'Unknown admin endpoint');
      }

      // ============================================================
      // 6. Legacy v1 Compatibility Endpoints (/v1/* — strictly scoped to `default` class!)
      // ============================================================
      if (pathname.startsWith('/v1/')) {
        const defaultCls = getLegacyDefaultClass();

        if (method === 'GET' && pathname === '/v1/public') {
          if (!defaultCls) fail(404, '默认班级不存在或已归档');
          if (!defaultCls.public_read || getOrg().publicWebBoard === false) fail(403, '默认班级未开启公开只读');
          const { board } = homework.getBoard(defaultCls.id);
          const org = getOrg();
          const safeBoard = projectPublicBoard(board, { recentDays: org.publicWindowDays || 7 });
          return sendJson(res, 200, safeBoard);
        }

        if (method === 'GET' && pathname === '/v1/changes') {
          if (!defaultCls) fail(404, '默认班级不存在或已归档');
          if (!defaultCls.public_read || getOrg().publicWebBoard === false) fail(404);
          const currentRev = homework.getBoard(defaultCls.id).revision;
          const after = urlObj.searchParams.get('after');
          if (after !== String(currentRev)) return sendJson(res, 200, { revision: currentRev });
          let released = false;
          let removeWaiter = null;
          let timer = null;
          const release = () => {
            if (released) return;
            released = true;
            clearTimeout(timer);
            removeWaiter?.();
          };
          const wake = () => {
            release();
            if (res.destroyed) return;
            const current = getLegacyDefaultClass();
            if (!current?.public_read || current.id !== defaultCls.id || getOrg().publicWebBoard === false) return sendJson(res, 403, {error:'公开访问已关闭'});
            sendJson(res, 200, { revision: homework.getBoard(defaultCls.id).revision });
          };
          removeWaiter = events.addLegacyWaiter(defaultCls.id, wake);
          if (!removeWaiter) fail(503);
          timer = setTimeout(wake, 22000);
          res.once('close', release);
          return;
        }

        if (method === 'POST' && pathname === '/v1/activate') {
          const data = await readJson(req, 4096);
          const valid = typeof data?.code === 'string' && auth.checkLegacyCode(data.code);
          legacyAuthorize(req, valid);
          return sendJson(res, 200, { token: legacyAiToken(legacyAiSecretKey, env.AUTH_CODE) });
        }

        const bearer = extractBearer(req);
        if (!bearer) fail(401);

        const dev = auth.authenticateDevice(req);
        const isLegacyFull = auth.checkLegacyCode(bearer);
        const isLegacyAi = auth.checkLegacyAiToken(bearer);
        const matchedClassByEditCode =
          !isLegacyFull && !isLegacyAi && !dev
            ? db.prepare('SELECT * FROM classes WHERE edit_code = ? AND archived = 0').get(bearer)
            : null;

        legacyAuthorize(req, Boolean(isLegacyFull || isLegacyAi || dev || matchedClassByEditCode));

        if (method === 'GET' && pathname === '/v1/activation') {
          return sendJson(res, 200, { ok: true });
        }

        if (matchedClassByEditCode && ['/v1/chat/completions','/v1/audio/transcriptions','/v1/speech_to_text'].includes(pathname)) fail(403, '编辑码不包含 AI 权限');
        if (method === 'POST' && pathname === '/v1/chat/completions') {
          const input = await readJson(req, 256 * 1024);
          const out = await aiProxy.proxyChat(input, {
            deviceId: dev?.id || 'legacy',
            classId: dev ? dev.class_id : defaultCls?.id || '',
          });
          return sendJson(res, 200, out);
        }

        if (method === 'POST' && (pathname === '/v1/audio/transcriptions' || pathname === '/v1/speech_to_text')) {
          const bytes = await readBody(req, 8 * 1024 * 1024 + 65536);
          const out = await aiProxy.proxyAudio(bytes, req.headers['content-type'], {
            deviceId: dev?.id || 'legacy',
            classId: dev ? dev.class_id : defaultCls?.id || '',
          });
          return sendJson(res, 200, out);
        }

        if (isLegacyAi && !isLegacyFull && !dev && !matchedClassByEditCode) fail(403);

        // H10 & H17: AUTH_CODE maps STRICTLY to `default` class; explicit 404 if missing/archived!
        const targetClassId = dev?.class_id || matchedClassByEditCode?.id || (isLegacyFull ? defaultCls?.id : null);
        if (!targetClassId) fail(404, '默认班级不存在或已归档，请升级客户端或联系管理员');

        if (method === 'GET' && pathname === '/v1/homework') {
          const { serialized } = homework.getBoard(targetClassId);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(serialized);
        }

        function recheckLegacyWriter() {
          const current = ensureClassExists(targetClassId);
          if (dev) recheckDevice(req, targetClassId);
          if (matchedClassByEditCode && !safeEqualStr(current.edit_code || '', bearer)) fail(401);
          if (isLegacyFull && !auth.checkLegacyCode(bearer)) fail(401);
          ensureWritable(targetClassId, dev?.id);
        }
        if (method === 'PUT' && pathname === '/v1/homework') {
          const next = await readJson(req, MAX_JSON_BYTES);
          recheckLegacyWriter();
          checkBoardPolicy(targetClassId, next, dev?.id);
          const { serialized } = homework.commitBoard(targetClassId, next, { expectRevision: next?.revision });
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(serialized);
        }

        if (method === 'POST' && pathname === '/v1/items') {
          const payload = await readJson(req, 65536);
          recheckLegacyWriter();
          const { serialized } = homework.appendItem(targetClassId, payload);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return res.end(serialized);
        }

        fail(404);
      }

      // ============================================================
      // 7. Static Frontends: /admin (Console) + Unified Flutter Board (/, /c/:slug, /m/)
      // ============================================================
      if (method === 'GET' || method === 'HEAD') {
        if (pathname === '/admin') {
          res.writeHead(302, { location: publicPath + '/admin/' });
          return res.end();
        }
        if (pathname.startsWith('/admin/') && adminStatic) {
          const sub = pathname.slice('/admin'.length) || '/';
          if (adminStatic(req, res, sub)) return;
        }
        if (pathname === '/m') {
          res.writeHead(302, { location: publicPath + '/m/' });
          return res.end();
        }
        // Unified interface across desktop browser & mobile browser (/, /c/:slug, /m/)
        if (pathname.startsWith('/m/') && unifiedWebStatic) {
          const sub = pathname.slice('/m'.length) || '/';
          if (unifiedWebStatic(req, res, sub)) return;
          if (boardStatic && boardStatic(req, res, sub)) return;
        }
        if (unifiedWebStatic) {
          const target = pathname.startsWith('/c/') ? '/' : pathname;
          if (unifiedWebStatic(req, res, target)) return;
          if (flutterAppStatic && boardStatic && boardStatic(req, res, target)) return;
        }
      }

      fail(404, 'Not found');
    } catch (e) {
      if ((e.status || 500) >= 500) {
        logger.error('HTTP 500 error', { url: req.url, method: req.method, error: e.message });
      }
      sendJson(res, e.status || 500, {
        error: (e.status || 500) === 500 ? '服务暂时不可用，请联系管理员查看日志' : e.message || 'Request failed',
      });
    }
  });

  server.on('close', () => {
    clearInterval(cleanupTimer);
    events.closeAll();
    store.close();
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || '127.0.0.1';
  const app = createApp(process.env);
  app.listen(port, host, () => {
    console.log(`Zuoyetie Central Control Server v${SERVER_VERSION} listening on http://${host}:${port}`);
    console.log(`  Desktop Board:  http://${host}:${port}/`);
    console.log(`  Mobile Web Board:   http://${host}:${port}/m/`);
    console.log(`  Admin Console:  http://${host}:${port}/admin/`);
  });

  // L6: Graceful shutdown flushing SQLite WAL & closing SSE streams cleanly
  const shutdown = (sig) => {
    console.log(`Received ${sig}, shutting down cleanly...`);
    app.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref?.();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}
