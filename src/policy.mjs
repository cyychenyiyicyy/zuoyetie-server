import { hashPassword } from './db.mjs';

export const DEFAULT_POLICY = Object.freeze({
  // Appearance & Display
  theme: '', // '' (do not override) | 'light' | 'dark' | 'christmas'
  lockTheme: false,
  scale: null, // null (do not override) | 0.80 .. 1.80
  lockScale: false,
  startupWindow: '', // '' | 'normal' | 'maximized' | 'fullscreen'
  lockStartupWindow: false,
  customTitleBadge: '',
  allowCardStudio: true,

  // Feature & Security Controls
  allowAiLab: true,
  allowVoiceAi: true,
  lockSubjects: false,
  allowClearDay: true,
  allowWipeData: false,
  allowMiniMode: true,
  allowLocalPlugins: true,
  lockSettings: false,
  settingsPinHash: '',
  lockUnenroll: false,
  readOnlyMode: false,

  // Sync & Classroom Data Controls
  syncIntervalSec: 30,
  seatCount: null, // null | 1..120
  excludedSeats: null, // null | number[]
  managedSubjects: null, // null | SubjectProfile[]
  managedWords: null, // null | Record<string, string[]>
});

const VALID_THEMES = new Set(['', 'light', 'dark', 'christmas']);
const VALID_STARTUP = new Set(['', 'normal', 'maximized', 'fullscreen']);

/**
 * Validates and sanitizes a partial policy patch (undefined keys mean "inherit from parent layer").
 */
export function sanitizePolicyPatch(raw, { isGlobal = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);

  if (has('theme')) {
    const v = String(raw.theme ?? '').trim();
    if (VALID_THEMES.has(v)) out.theme = v;
  }
  if (has('startupWindow')) {
    const v = String(raw.startupWindow ?? '').trim();
    if (VALID_STARTUP.has(v)) out.startupWindow = v;
  }
  if (has('scale')) {
    if (raw.scale === null || raw.scale === '') {
      out.scale = null;
    } else if (typeof raw.scale === 'number' && Number.isFinite(raw.scale)) {
      out.scale = Math.round(Math.min(1.8, Math.max(0.8, raw.scale)) * 100) / 100;
    }
  }
  if (has('customTitleBadge')) {
    out.customTitleBadge = String(raw.customTitleBadge ?? '').trim().slice(0, 60);
  }

  const boolFields = [
    'lockTheme',
    'lockScale',
    'lockStartupWindow',
    'allowCardStudio',
    'allowAiLab',
    'allowVoiceAi',
    'lockSubjects',
    'allowClearDay',
    'allowWipeData',
    'allowMiniMode',
    'allowLocalPlugins',
    'lockSettings',
    'lockUnenroll',
    'readOnlyMode',
  ];
  for (const k of boolFields) {
    if (has(k)) {
      if (raw[k] === null && !isGlobal) {
        out[k] = null; // explicitly inherit from parent layer
      } else if (typeof raw[k] === 'boolean') {
        out[k] = raw[k];
      }
    }
  }

  if (has('settingsPin') && typeof raw.settingsPin === 'string') {
    const pin = raw.settingsPin.trim();
    out.settingsPinHash = pin ? hashPassword(pin) : '';
  } else if (has('settingsPinHash') && typeof raw.settingsPinHash === 'string') {
    out.settingsPinHash = raw.settingsPinHash;
  }

  if (has('syncIntervalSec')) {
    const n = Number(raw.syncIntervalSec);
    if (Number.isFinite(n)) {
      out.syncIntervalSec = Math.max(5, Math.min(300, Math.round(n)));
    }
  }

  if (has('seatCount')) {
    if (raw.seatCount === null || raw.seatCount === '') {
      out.seatCount = null;
    } else {
      const n = Number(raw.seatCount);
      if (Number.isInteger(n) && n >= 1 && n <= 120) out.seatCount = n;
    }
  }

  if (has('excludedSeats')) {
    if (raw.excludedSeats === null) {
      out.excludedSeats = null;
    } else if (Array.isArray(raw.excludedSeats)) {
      const clean = [...new Set(raw.excludedSeats.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 120))]
        .sort((a, b) => a - b);
      out.excludedSeats = clean;
    }
  }

  if (has('managedSubjects')) {
    if (raw.managedSubjects === null) {
      out.managedSubjects = null;
    } else if (Array.isArray(raw.managedSubjects)) {
      out.managedSubjects = raw.managedSubjects.slice(0, 30);
    }
  }

  if (has('managedWords')) {
    if (raw.managedWords === null) {
      out.managedWords = null;
    } else if (raw.managedWords && typeof raw.managedWords === 'object' && !Array.isArray(raw.managedWords)) {
      out.managedWords = raw.managedWords;
    }
  }

  return out;
}

function mergeLayer(base, override) {
  if (!override || typeof override !== 'object') return base;
  const next = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined || v === null) continue;
    if ((k === 'theme' || k === 'startupWindow') && v === '') continue;
    next[k] = v;
  }
  return next;
}

/**
 * Resolves the 3-layer effective policy for a device (Global -> Class -> Device)
 * plus a monotonic combined policyVersion for fast change detection.
 */
export function resolveEffectivePolicy(db, { classId = '', deviceId = '' } = {}) {
  const getLayer = (scope, targetId) => {
    const row = db
      .prepare('SELECT policy_json, version, updated_at FROM policies WHERE scope = ? AND target_id = ?')
      .get(scope, targetId);
    if (!row) return { patch: {}, version: 0, updatedAt: 0 };
    try {
      return { patch: JSON.parse(row.policy_json || '{}'), version: row.version || 0, updatedAt: row.updated_at || 0 };
    } catch {
      return { patch: {}, version: row.version || 0, updatedAt: row.updated_at || 0 };
    }
  };

  const g = getLayer('global', '');
  const c = classId ? getLayer('class', classId) : { patch: {}, version: 0, updatedAt: 0 };
  const d = deviceId ? getLayer('device', deviceId) : { patch: {}, version: 0, updatedAt: 0 };

  let merged = { ...DEFAULT_POLICY };
  merged = mergeLayer(merged, g.patch);
  merged = mergeLayer(merged, c.patch);
  merged = mergeLayer(merged, d.patch);

  // Never expose raw password hashes to clients unnecessarily; expose boolean flag + keep hash verification server-side or hashed check
  const clientSafe = { ...merged, hasSettingsPin: Boolean(merged.settingsPinHash) };
  delete clientSafe.settingsPinHash;

  return {
    policy: clientSafe,
    rawPolicy: merged,
    policyVersion: g.version + c.version + d.version,
    updatedAt: Math.max(g.updatedAt, c.updatedAt, d.updatedAt),
  };
}
