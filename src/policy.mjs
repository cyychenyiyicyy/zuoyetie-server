import { BUILTIN_SUBJECTS } from './homework.mjs';
import { hashClientPin, randomId } from './db.mjs';

export const DEFAULT_POLICY = Object.freeze({
  // Appearance & Display
  theme: '', // '' (do not override) | 'light' | 'dark' | 'christmas'
  lockTheme: false,
  scale: null, // null (do not override) | 0.80 .. 1.80
  lockScale: false,
  startupWindow: '', // '' | 'normal' | 'maximized' | 'fullscreen'
  lockStartupWindow: false,
  autoStart: null, // H21: foreground OS autostart (null = leave device local setting unchanged)
  autoStartWindow: 'fullscreen', // 'fullscreen' | 'maximized' | 'normal'
  customTitleBadge: '',
  allowCardStudio: true,

  // Flexible holiday/school card style preset (A2 / M13 — auto-backs up & restores classroom's own styles!)
  subjectCards: {},
  cardStylePreset: '', // '' (classroom free design) | 'holiday_christmas' | 'classic_green' | 'warm_paper' | 'ocean_blue' | 'custom'
  cardStyleCustom: null, // optional custom CardStyle map when cardStylePreset === 'custom'
  lockCardStyles: false,

  // Feature & Security Controls
  allowAiLab: true,
  allowVoiceAi: true,
  lockSubjects: false,
  allowClearDay: true,
  allowWipeData: false,
  allowMiniMode: true,
  allowLocalPlugins: true,
  allowNodePlugins: false, // Section 6: declarative-only by default
  lockSettings: false,
  settingsPinHash: '',
  lockUnenroll: false,
  localExitPinHash: '', // H24: salted scrypt hash for offline emergency unenroll when server is unreachable
  readOnlyMode: false,

  // Sync & Classroom Data Controls
  syncIntervalSec: 30,
  seatCount: null, // null | 1..200
  excludedSeats: null, // null | number[]
  managedSubjects: null, // null | SubjectProfile[]
  managedWords: null, // null | Record<string, string[]>
});

const isValidThemeId = (v) => v === '' || (/^[a-z][a-z0-9_-]{0,47}$/.test(v) && v !== 'winter');
const VALID_STARTUP = new Set(['', 'normal', 'maximized', 'fullscreen']);
const VALID_CARD_PRESETS = new Set(['', 'holiday_christmas', 'classic_green', 'warm_paper', 'ocean_blue', 'custom']);

/**
 * Validates and sanitizes a partial policy patch (null/undefined on non-global layers means "inherit from parent").
 */
export function sanitizePolicyPatch(raw, { isGlobal = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);

  const invalid = field => { throw Object.assign(new Error(field + ' 格式无效，请检查 JSON 结构及字段范围'),{status:400}); };
  const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const validId = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
  const index = (v,limit) => v === undefined || (Number.isInteger(v) && v >= 0 && v < limit);
  if (raw.managedSubjects != null) {
    const list = raw.managedSubjects;
    if (!Array.isArray(list) || list.length > 30 || list.some(x => !object(x) || !validId(x.id) || (!BUILTIN_SUBJECTS.includes(x.id) && !/^custom-[a-z0-9-]{1,60}$/.test(x.id)) ||
        typeof x.name !== 'string' || !x.name.trim() || [...x.name.trim()].length > 12 ||
        (x.short !== undefined && (typeof x.short !== 'string' || x.short.length > 8)) ||
        !index(x.icon,19) || !index(x.color,10)) || new Set(list.map(x=>x.id)).size !== list.length) invalid('统一科目');
  }
  if (raw.managedWords != null) {
    if (!object(raw.managedWords) || Object.keys(raw.managedWords).length > 64 ||
        Object.entries(raw.managedWords).some(([id,list]) => !validId(id) || !Array.isArray(list) || list.length > 200 ||
          list.some(word=>typeof word !== 'string' || !word.trim() || word.length > 80))) invalid('常用词库');
  }
  const parseArgb = (v) => {
    if (index(v, 4294967296)) return v;
    if (typeof v === 'string' && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v.trim())) {
      const hex = v.trim().slice(1);
      return hex.length === 6 ? (0xff000000 | parseInt(hex, 16)) >>> 0 : parseInt(hex, 16) >>> 0;
    }
    return null;
  };
  let normalizedCardStyle = null;
  if (raw.cardStyleCustom != null) {
    const style = raw.cardStyleCustom;
    const numProps = new Set(['radius', 'border', 'shadow', 'padding', 'gap', 'texture', 'heading']);
    const boolProps = new Set(['divider', 'stripe', 'reserveSpace']);
    if (!object(style) || Object.keys(style).length === 0 ||
        Object.entries(style).some(([k, v]) => {
          if (k === 'parts') return !object(v) || Object.values(v).some(part => !object(part) || Object.values(part).some(x => x != null && !['number', 'boolean', 'string'].includes(typeof x)));
          if (k === 'stickers') return !Array.isArray(v) || v.length > 16 || v.some(layer => !object(layer) || !['png', 'asset'].some(field => typeof layer[field] === 'string'));
          if (k === 'caption') return v != null && (typeof v !== 'string' || v.length > 40);
          if (k === 'imageFile') return v != null && (typeof v !== 'string' || v.length > 160);
          if (k === 'image') return v != null && (typeof v !== 'string' || v.length > 2400000);
          if (k === 'fill' || k === 'accent') return v != null && parseArgb(v) === null;
          if (numProps.has(k)) return v != null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 256);
          if (boolProps.has(k)) return typeof v !== 'boolean';
          return true;
        })) invalid('自定义卡片');
    normalizedCardStyle = { ...style };
    if (normalizedCardStyle.fill != null) normalizedCardStyle.fill = parseArgb(normalizedCardStyle.fill);
    if (normalizedCardStyle.accent != null) normalizedCardStyle.accent = parseArgb(normalizedCardStyle.accent);
  }

  if (has('subjectCards')) {
    const cards = raw.subjectCards;
    if (!object(cards) || Object.keys(cards).length > 64) invalid('分科目卡片');
    out.subjectCards = {};
    for (const [id, design] of Object.entries(cards)) {
      if (!validId(id)) invalid('卡片科目');
      if (design === null) { out.subjectCards[id] = null; continue; }
      if (!object(design) || !object(design.style) || design.style.imageFile ||
          (design.theme != null && !validId(design.theme))) invalid('科目设计');
      const style = sanitizePolicyPatch({cardStyleCustom:design.style}).cardStyleCustom;
      out.subjectCards[id] = {style, theme:design.theme || null};
    }
  }
  if (has('theme')) {
    if (raw.theme === null && !isGlobal) out.theme = null;
    else {
      const v = String(raw.theme ?? '').trim();
      if (isValidThemeId(v)) out.theme = v;
    }
  }
  if (has('startupWindow')) {
    if (raw.startupWindow === null && !isGlobal) out.startupWindow = null;
    else {
      const v = String(raw.startupWindow ?? '').trim();
      if (VALID_STARTUP.has(v)) out.startupWindow = v;
    }
  }
  if (has('autoStartWindow')) {
    if (raw.autoStartWindow === null && !isGlobal) out.autoStartWindow = null;
    else {
      const v = String(raw.autoStartWindow ?? '').trim();
      if (VALID_STARTUP.has(v) && v !== '') out.autoStartWindow = v;
    }
  }
  if (has('scale')) {
    if (raw.scale === null || raw.scale === '') {
      out.scale = null;
    } else if (typeof raw.scale === 'number' && Number.isFinite(raw.scale)) {
      out.scale = Math.round(Math.min(1.8, Math.max(0.8, raw.scale)) * 100) / 100;
    }
  }
  if (has('customTitleBadge')) {
    if (raw.customTitleBadge === null && !isGlobal) out.customTitleBadge = null;
    else out.customTitleBadge = String(raw.customTitleBadge ?? '').trim().slice(0, 60);
  }
  if (has('cardStylePreset')) {
    if (raw.cardStylePreset === null && !isGlobal) out.cardStylePreset = null;
    else {
      const v = String(raw.cardStylePreset ?? '').trim();
      if (VALID_CARD_PRESETS.has(v)) out.cardStylePreset = v;
    }
  }
  if (has('cardStyleCustom')) {
    if (raw.cardStyleCustom === null) out.cardStyleCustom = null;
    else if (normalizedCardStyle) {
      out.cardStyleCustom = normalizedCardStyle;
    }
  }

  if (has('autoStart')) {
    if (raw.autoStart === null || raw.autoStart === '') out.autoStart = null;
    else if (typeof raw.autoStart === 'boolean') out.autoStart = raw.autoStart;
  }

  const boolFields = [
    'lockTheme',
    'lockScale',
    'lockStartupWindow',
    'allowCardStudio',
    'lockCardStyles',
    'allowAiLab',
    'allowVoiceAi',
    'lockSubjects',
    'allowClearDay',
    'allowWipeData',
    'allowMiniMode',
    'allowLocalPlugins',
    'allowNodePlugins',
    'lockSettings',
    'lockUnenroll',
    'readOnlyMode',
  ];
  for (const k of boolFields) {
    if (has(k)) {
      if (raw[k] === null && !isGlobal) {
        out[k] = null; // explicitly remove override so this key inherits from parent
      } else if (typeof raw[k] === 'boolean') {
        out[k] = raw[k];
      }
    }
  }

  if (has('settingsPin')) {
    if (raw.settingsPin === null && !isGlobal) {
      out.settingsPinHash = null;
    } else if (typeof raw.settingsPin === 'string') {
      const pin = raw.settingsPin.trim();
      out.settingsPinHash = pin ? hashClientPin(pin) : '';
    }
  } else if (has('settingsPinHash') && typeof raw.settingsPinHash === 'string') {
    out.settingsPinHash = raw.settingsPinHash;
  }

  if (has('localExitPin')) {
    if (raw.localExitPin === null && !isGlobal) {
      out.localExitPinHash = null;
    } else if (typeof raw.localExitPin === 'string') {
      const pin = raw.localExitPin.trim();
      out.localExitPinHash = pin ? hashClientPin(pin) : '';
    }
  } else if (has('localExitPinHash') && typeof raw.localExitPinHash === 'string') {
    out.localExitPinHash = raw.localExitPinHash;
  }

  if (has('syncIntervalSec')) {
    if (raw.syncIntervalSec === null && !isGlobal) {
      out.syncIntervalSec = null;
    } else {
      const n = Number(raw.syncIntervalSec);
      if (Number.isFinite(n)) {
        out.syncIntervalSec = Math.max(5, Math.min(300, Math.round(n)));
      }
    }
  }

  if (has('seatCount')) {
    if (raw.seatCount === null || raw.seatCount === '') {
      out.seatCount = null;
    } else {
      const n = Number(raw.seatCount);
      if (Number.isInteger(n) && n >= 1 && n <= 200) out.seatCount = n;
    }
  }

  if (has('excludedSeats')) {
    if (raw.excludedSeats === null) {
      out.excludedSeats = null;
    } else if (Array.isArray(raw.excludedSeats)) {
      const clean = [...new Set(raw.excludedSeats.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 200))]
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

function mergeLayer(base, override, sourceMap, layerName) {
  if (!override || typeof override !== 'object') return base;
  const next = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined || v === null) continue;
    if ((k === 'theme' || k === 'startupWindow') && v === '' && layerName !== 'global') continue;
    next[k] = k === 'subjectCards' ? {...base.subjectCards, ...v} : v;
    if (sourceMap) sourceMap[k] = layerName;
  }
  return next;
}

/**
 * Resolves 3-layer effective policy (Global -> Class -> Device) with:
 * - Global monotonic policyVersion (`policy_seq` — fixes M1 so switching classes NEVER drops version!)
 * - `layerSources` showing which layer controls each key (fixes U3!)
 * - `settingsPinHash` included ONLY as a salted scrypt hash when device needs offline PIN verification,
 *   plus `hasSettingsPin` boolean.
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

  const layerSources = {};
  for (const k of Object.keys(DEFAULT_POLICY)) layerSources[k] = 'default';

  let merged = { ...DEFAULT_POLICY };
  merged = mergeLayer(merged, g.patch, layerSources, 'global');
  merged = mergeLayer(merged, c.patch, layerSources, 'class');
  merged = mergeLayer(merged, d.patch, layerSources, 'device');

  const seqRow = db.prepare("SELECT value_json FROM kv_settings WHERE key = 'policy_seq'").get();
  const globalSeq = seqRow ? Number(JSON.parse(seqRow.value_json)) || 1 : 1;

  // Send scrypt hashes to managed device ONLY for local PIN checks when offline (scrypt is non-reversible)
  const clientSafe = {
    ...merged,
    hasSettingsPin: Boolean(merged.settingsPinHash),
    hasLocalExitPin: Boolean(merged.localExitPinHash),
  };

  return {
    policy: clientSafe,
    rawPolicy: merged,
    layerSources,
    policyVersion: Math.max(globalSeq, g.version, c.version, d.version),
    updatedAt: Math.max(g.updatedAt, c.updatedAt, d.updatedAt),
  };
}

export function recordPolicyHistory(db, { scope, targetId = '', policyObj, version, actor = 'admin', note = '' }) {
  db.prepare(
    `INSERT INTO policy_history (id, scope, target_id, policy_json, version, actor, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(randomId('ph'), scope, targetId, JSON.stringify(policyObj || {}), version, actor, note, Date.now());
  // Keep latest 30 snapshots per (scope, targetId)
  db.prepare(
    `DELETE FROM policy_history WHERE scope = ? AND target_id = ?
     AND id NOT IN (SELECT id FROM policy_history WHERE scope = ? AND target_id = ? ORDER BY created_at DESC LIMIT 30)`
  ).run(scope, targetId, scope, targetId);
}

export function listPolicyHistory(db, scope, targetId = '') {
  return db
    .prepare(
      'SELECT id, scope, target_id, policy_json, version, actor, note, created_at FROM policy_history WHERE scope = ? AND target_id = ? ORDER BY created_at DESC LIMIT 20'
    )
    .all(scope, targetId)
    .map((r) => ({
      id: r.id,
      scope: r.scope,
      targetId: r.target_id,
      patch: JSON.parse(r.policy_json || '{}'),
      version: r.version,
      actor: r.actor,
      note: r.note,
      createdAt: r.created_at,
    }));
}
