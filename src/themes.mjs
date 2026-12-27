import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export const MAX_THEME_BYTES = 2 * 1024 * 1024;
export const BUILTIN_THEME_IDS = new Set(['light', 'dark', 'christmas']);
const VALID_THEME_ID = /^[a-z][a-z0-9_-]{0,47}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;

const ALLOWED_COLOR_KEYS = new Set([
  'surface', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'onSurface', 'onSurfaceVariant', 'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondaryContainer', 'onSecondaryContainer', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'errorContainer', 'onErrorContainer', 'outline', 'outlineVariant',
  'inverseSurface', 'inverseOnSurface', 'scrim', 'stateLayer', 'stateLayerStrong',
  'dueToday', 'dueNight', 'dueTomorrow', 'dueLater', 'dueCustom',
]);
const ALLOWED_PARTS = new Set([
  'sticker', 'icon', 'title', 'count', 'caption', 'number', 'book', 'detail', 'lesson', 'due', 'source', 'note',
]);
const CARD_COLOR_KEYS = new Set(['accent', 'fill', 'ink']);

export const OFFICIAL_STARTER_THEMES = [
  {
    schema: 1,
    id: 'campus-emerald',
    name: '青青校园',
    author: '作业帖官方',
    version: '1.0.0',
    description: '清朗通透的校园青绿日间看板，柔和层次与高对比阅读体验。',
    base: 'light',
    colors: {
      surface: '#EEF7F2',
      surfaceContainerLow: '#FFFFFF',
      surfaceContainer: '#E4F2EA',
      surfaceContainerHigh: '#D8ECE1',
      surfaceContainerHighest: '#CBE5D7',
      primary: '#006D40',
      primaryContainer: '#A6F4CB',
      onPrimaryContainer: '#002110',
      outlineVariant: '#B7CFC0',
    },
    chrome: { dock: '#F8FCF9', dockRadius: 28, buttonRadius: 16 },
    board: { layout: 'columns', top: '#E9F6EE', bottom: '#F7FBF8', gutter: 14 },
    card: { fill: '#FFFFFF', accent: '#006D40', radius: 22, shadow: 12, border: 1, padding: 1.05, gap: 1.1, stripe: true, divider: true },
  },
  {
    schema: 1,
    id: 'midnight-chalk',
    name: '深蓝夜自习',
    author: '作业帖官方',
    version: '1.0.0',
    description: '晚自习低眩光深海蓝黑板，柔和暖白字色，保护教室视力。',
    base: 'dark',
    colors: {
      surface: '#0F1722',
      surfaceContainerLow: '#162130',
      surfaceContainer: '#1B283A',
      surfaceContainerHigh: '#233349',
      surfaceContainerHighest: '#2C3F59',
      onSurface: '#E7EEF7',
      onSurfaceVariant: '#B5C5DA',
      primary: '#66D9B8',
      onPrimary: '#00382A',
      primaryContainer: '#0B5140',
      onPrimaryContainer: '#B7F7E1',
      outlineVariant: '#324762',
    },
    chrome: { dock: '#182435', dockRadius: 26, buttonRadius: 14 },
    board: { layout: 'columns', top: '#0B1320', bottom: '#152236', gutter: 14 },
    card: { fill: '#192536', ink: '#EAF1FA', accent: '#66D9B8', radius: 20, shadow: 14, border: 1, padding: 1.04, gap: 1.15, stripe: true, divider: true },
  },
  {
    schema: 1,
    id: 'warm-notebook',
    name: '护眼暖纸手账',
    author: '作业帖官方',
    version: '1.0.0',
    description: '仿教辅护眼米黄纸张质感，温暖舒适，久看不累眼。',
    base: 'light',
    colors: {
      surface: '#F7F1E3',
      surfaceContainerLow: '#FFFDF7',
      surfaceContainer: '#F2E9D6',
      surfaceContainerHigh: '#EADFCA',
      surfaceContainerHighest: '#E0D2B8',
      onSurface: '#2C2318',
      onSurfaceVariant: '#685946',
      primary: '#9A5B13',
      onPrimary: '#FFFFFF',
      primaryContainer: '#FFDFB8',
      onPrimaryContainer: '#321B00',
      outlineVariant: '#D8C9AF',
    },
    chrome: { dock: '#FFFBF1', dockRadius: 22, buttonRadius: 14 },
    board: { layout: 'columns', top: '#F9F3E6', bottom: '#EFE4CE', gutter: 14 },
    card: { fill: '#FFFDF8', ink: '#2B2216', accent: '#A66316', radius: 18, shadow: 10, border: 1, padding: 1.04, gap: 1.15, stripe: false, divider: true },
  },
  {
    schema: 1,
    id: 'spring-sky',
    name: '晴空微风',
    author: '作业帖官方',
    version: '1.0.0',
    description: '明净晴空蓝调与轻盈云影画布，适合春夏季教室大屏。',
    base: 'light',
    colors: {
      surface: '#EEF5FC',
      surfaceContainerLow: '#FFFFFF',
      surfaceContainer: '#E3EEF9',
      surfaceContainerHigh: '#D6E6F6',
      surfaceContainerHighest: '#C8DDF2',
      onSurface: '#14202E',
      onSurfaceVariant: '#44586E',
      primary: '#1660A5',
      onPrimary: '#FFFFFF',
      primaryContainer: '#CBE5FF',
      onPrimaryContainer: '#001D38',
      outlineVariant: '#B7CCE2',
    },
    chrome: { dock: '#F7FBFF', dockRadius: 48, buttonRadius: 16 },
    board: { layout: 'columns', top: '#DCEEFF', bottom: '#F4F9FE', gutter: 14 },
    card: { fill: '#FFFFFF', ink: '#142230', accent: '#1660A5', radius: 22, shadow: 14, border: 0.8, padding: 1.05, gap: 1.15, stripe: true, divider: true },
    canvas: {
      width: 1600,
      height: 900,
      back: [
        { type: 'rect', x: 0, y: 0, width: 1600, height: 900, fill: ['#DCEEFF', '#EFF6FE', '#F8FBFF'] },
        { type: 'ellipse', x: -120, y: -140, width: 520, height: 340, fill: '#99FFFFFF' },
        { type: 'ellipse', x: 1180, y: -90, width: 520, height: 320, fill: '#88FFFFFF' },
        { type: 'ellipse', x: 960, y: 660, width: 740, height: 380, fill: '#55C2E2FF' },
      ],
    },
  },
];

function isPlainObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function checkFields(path, obj, rules) {
  for (const [key, value] of Object.entries(obj)) {
    const rule = rules[key];
    let ok = false;
    if (Array.isArray(rule) && rule.length === 2 && typeof rule[0] === 'number') {
      ok = typeof value === 'number' && Number.isFinite(value) && value >= rule[0] && value <= rule[1];
    } else if (Array.isArray(rule)) {
      ok = rule.includes(value);
    } else if (typeof rule === 'number') {
      ok = typeof value === 'string' && value.trim().length > 0 && value.length <= rule && !/[\x00-\x1f]/.test(value);
    } else if (rule === 'color') {
      ok = typeof value === 'string' && HEX_COLOR.test(value);
    } else if (rule === 'bool') {
      ok = typeof value === 'boolean';
    } else if (rule === 'map') {
      ok = isPlainObj(value);
    } else if (rule === 'png') {
      ok = typeof value === 'string';
    }
    if (!ok) {
      throw httpError(400, `主题包字段 ${path}${key} ${rule === undefined ? '不受支持' : '格式或取值无效'}`);
    }
  }
}

export function validateThemePack(raw) {
  if (!isPlainObj(raw)) throw httpError(400, '主题包必须为 JSON 对象');
  const rawBytes = Buffer.byteLength(JSON.stringify(raw), 'utf8');
  if (rawBytes > MAX_THEME_BYTES) throw httpError(413, '主题包不能超过 2 MiB');
  if (raw.schema !== 1) throw httpError(400, '仅支持 schema 1 的作业帖主题包 (.zytheme)');
  const id = String(raw.id || '').trim();
  if (!VALID_THEME_ID.test(id) || id === 'winter' || BUILTIN_THEME_IDS.has(id)) {
    throw httpError(400, '主题 ID 需为小写字母开头的 1-48 位标识，且不能覆盖内置主题 (light/dark/christmas)');
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw httpError(400, '主题包缺少名称 name');
  }

  checkFields('', raw, {
    schema: [1, 1],
    id: 48,
    name: 40,
    author: 50,
    version: 24,
    description: 160,
    base: ['light', 'dark'],
    colors: 'map',
    board: 'map',
    chrome: 'map',
    card: 'map',
    parts: 'map',
    subjects: 'map',
    canvas: 'map',
  });

  if (raw.colors) {
    const colorRules = {};
    for (const k of ALLOWED_COLOR_KEYS) colorRules[k] = 'color';
    checkFields('colors.', raw.colors, colorRules);
  }
  if (raw.chrome) {
    checkFields('chrome.', raw.chrome, {
      font: 64,
      dock: 'color',
      dockRadius: [0, 100],
      buttonRadius: [0, 40],
      dialogRadius: [0, 48],
      chipRadius: [0, 40],
      inputRadius: [0, 40],
    });
  }
  if (raw.board) {
    checkFields('board.', raw.board, {
      layout: ['columns'],
      top: 'color',
      bottom: 'color',
      png: 'png',
      opacity: [0, 1],
      gutter: [4, 32],
    });
    if (typeof raw.board.png === 'string') {
      const png = Buffer.from(raw.board.png, 'base64');
      if (
        png.length < 33 ||
        png.readUInt32BE(0) !== 0x89504e47 ||
        png.readUInt32BE(4) !== 0x0d0a1a0a ||
        png.readUInt32BE(8) !== 13 ||
        png.readUInt32BE(12) !== 0x49484452
      ) {
        throw httpError(400, '主题包背景图片必须为有效的静态 PNG');
      }
      const w = png.readUInt32BE(16);
      const h = png.readUInt32BE(20);
      if (w < 1 || h < 1 || w > 4096 || h > 4096 || w * h > 8388608) {
        throw httpError(400, '主题包背景 PNG 尺寸超出限制');
      }
    }
  }

  const cardRules = {
    accent: 'color',
    fill: 'color',
    ink: 'color',
    radius: [0, 48],
    shadow: [0, 30],
    border: [0, 6],
    padding: [0.2, 2],
    gap: [0, 3],
    heading: [0, 18],
    texture: [0, 1],
    stripe: 'bool',
    divider: 'bool',
  };
  if (raw.card) checkFields('card.', raw.card, cardRules);
  if (raw.subjects) {
    const entries = Object.entries(raw.subjects);
    if (entries.length > 64) throw httpError(400, '主题包最多支持 64 个科目样式');
    for (const [sid, val] of entries) {
      if (!sid || sid.length > 64 || !isPlainObj(val)) throw httpError(400, `科目 ${sid} 样式格式无效`);
      checkFields(`subjects.${sid}.`, val, cardRules);
    }
  }
  if (raw.parts) {
    for (const [partName, val] of Object.entries(raw.parts)) {
      if (!ALLOWED_PARTS.has(partName) || !isPlainObj(val)) throw httpError(400, `未知卡片元素 ${partName}`);
      checkFields(`parts.${partName}.`, val, {
        color: 'color',
        size: [0.5, 3],
        bold: 'bool',
        align: [0, 2],
      });
      if (val.align !== undefined && !Number.isInteger(val.align)) {
        throw httpError(400, `parts.${partName}.align 必须为整数`);
      }
    }
  }
  return {
    id,
    name: raw.name.trim(),
    version: String(raw.version || '1.0.0').trim(),
    author: String(raw.author || '集控管理员').trim(),
    description: String(raw.description || '').trim(),
    base: raw.base === 'dark' ? 'dark' : 'light',
    pack: raw,
  };
}

export function createThemeService(store, events) {
  const { db, dataDir, signing } = store;
  const storeDir = resolve(dataDir, 'themes-store');
  mkdirSync(storeDir, { recursive: true });
  const realStoreDir = realpathSync(storeDir);

  function assertSafeThemeFile(id) {
    const clean = String(id || '').trim();
    if (!VALID_THEME_ID.test(clean) || clean.includes('..') || clean.includes('/') || clean.includes('\\')) {
      throw httpError(400, '主题包 ID 格式非法');
    }
    const filePath = resolve(realStoreDir, `${clean}.zytheme`);
    if (!filePath.startsWith(realStoreDir + sep)) {
      throw httpError(400, '主题包路径越界');
    }
    return { clean, filePath };
  }

  function saveThemePack(rawPack, { isOfficial = false } = {}) {
    const validated = validateThemePack(rawPack);
    const { clean: id, filePath } = assertSafeThemeFile(validated.id);
    const packJson = JSON.stringify(validated.pack);
    const sha256 = createHash('sha256').update(packJson, 'utf8').digest('hex');
    writeFileSync(filePath, packJson, 'utf8');

    const now = Date.now();
    db.prepare(
      `INSERT INTO theme_packs (id, name, version, author, description, base, pack_sha256, pack_size, is_official, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, version = excluded.version, author = excluded.author,
         description = excluded.description, base = excluded.base,
         pack_sha256 = excluded.pack_sha256, pack_size = excluded.pack_size,
         updated_at = excluded.updated_at`
    ).run(
      id,
      validated.name,
      validated.version,
      validated.author,
      validated.description,
      validated.base,
      sha256,
      Buffer.byteLength(packJson, 'utf8'),
      isOfficial ? 1 : 0,
      now,
      now
    );

    events.notifyThemesChanged('global', '');
    return getThemeById(id);
  }

  function getPackJson(id) {
    const { filePath } = assertSafeThemeFile(id);
    if (!existsSync(filePath)) throw httpError(404, '主题包文件不存在');
    return readFileSync(filePath, 'utf8');
  }

  function getPackObject(id) {
    try {
      return JSON.parse(getPackJson(id));
    } catch {
      return null;
    }
  }

  function getThemeById(id) {
    const row = db.prepare('SELECT * FROM theme_packs WHERE id = ?').get(id);
    if (!row) return null;
    const assignments = db.prepare('SELECT * FROM theme_assignments WHERE theme_id = ?').all(id);
    let preview = {};
    const packObj = getPackObject(id);
    if (packObj) {
      preview = {
        base: packObj.base || 'light',
        surface: packObj.colors?.surface || (packObj.base === 'dark' ? '#101410' : '#f4f8f6'),
        primary: packObj.colors?.primary || (packObj.base === 'dark' ? '#7edbae' : '#006d40'),
        cardFill: packObj.card?.fill || (packObj.base === 'dark' ? '#1d2927' : '#ffffff'),
        cardAccent: packObj.card?.accent || packObj.colors?.primary || '#006d40',
        hasCanvas: Boolean(packObj.canvas),
      };
    }
    return {
      id: row.id,
      name: row.name,
      version: row.version,
      author: row.author,
      description: row.description,
      base: row.base,
      sha256: row.pack_sha256,
      size: row.pack_size,
      isOfficial: Boolean(row.is_official),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      preview,
      assignments: assignments.map((a) => ({
        scope: a.scope,
        targetId: a.target_id,
        mode: a.mode,
      })),
    };
  }

  function listThemes() {
    const rows = db.prepare('SELECT id FROM theme_packs ORDER BY updated_at DESC').all();
    return rows.map((r) => getThemeById(r.id)).filter(Boolean);
  }

  function deleteTheme(id) {
    const { clean, filePath } = assertSafeThemeFile(id);
    const row = db.prepare('SELECT id FROM theme_packs WHERE id = ?').get(clean);
    if (!row) throw httpError(404, '主题包不存在');
    db.prepare('DELETE FROM theme_packs WHERE id = ?').run(clean);
    if (existsSync(filePath)) rmSync(filePath, { force: true });
    events.notifyThemesChanged('global', '');
    return { ok: true };
  }

  function validateAssignments(assignments) {
    if (
      !Array.isArray(assignments) ||
      assignments.some(
        (a) => !['global', 'class', 'device'].includes(a?.scope) || (a.scope !== 'global' && !String(a.targetId || '').trim())
      )
    ) {
      throw httpError(400, '请选择有效的主题分发范围和目标');
    }
    const seen = new Set();
    for (const a of assignments) {
      const key = JSON.stringify([a.scope, a.scope === 'global' ? '' : String(a.targetId).trim()]);
      if (seen.has(key)) throw httpError(400, '主题分发目标重复');
      seen.add(key);
    }
  }

  function setAssignments(themeId, assignments) {
    const row = db.prepare('SELECT id FROM theme_packs WHERE id = ?').get(themeId);
    if (!row) throw httpError(404, '主题包不存在');
    validateAssignments(assignments);
    const now = Date.now();
    db.prepare('DELETE FROM theme_assignments WHERE theme_id = ?').run(themeId);
    const ins = db.prepare(
      'INSERT INTO theme_assignments (theme_id, scope, target_id, mode, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const a of assignments) {
      const scope = a.scope;
      const targetId = scope === 'global' ? '' : String(a.targetId || '').trim();
      const mode = ['install', 'apply', 'lock'].includes(a.mode) ? a.mode : 'install';
      ins.run(themeId, scope, targetId, mode, now);
    }
    events.notifyThemesChanged('global', '');
    return getThemeById(themeId);
  }

  function assignTargets(themeId, targets, mode = 'install') {
    const row = db.prepare('SELECT id FROM theme_packs WHERE id = ?').get(themeId);
    if (!row) throw httpError(404, '主题包不存在');
    if (!Array.isArray(targets) || targets.length === 0) throw httpError(400, '请至少选择一个分发目标');
    const now = Date.now();
    const cleanMode = ['install', 'apply', 'lock', 'remove'].includes(mode) ? mode : 'install';
    const normalizedTargets = [];
    for (const t of targets) {
      const scope = ['global', 'class', 'device'].includes(t?.scope) ? t.scope : '';
      const targetId = scope === 'global' ? '' : String(t?.targetId || '').trim();
      if (!scope || (scope !== 'global' && !targetId)) throw httpError(400, '目标范围无效');
      if (scope === 'class' && !db.prepare('SELECT 1 FROM classes WHERE id = ? AND archived = 0').get(targetId)) {
        throw httpError(404, '目标班级不存在');
      }
      if (scope === 'device' && !db.prepare("SELECT 1 FROM devices WHERE id = ? AND status != 'revoked'").get(targetId)) {
        throw httpError(404, '目标设备不存在');
      }
      normalizedTargets.push({ scope, targetId });
    }
    const delStmt = db.prepare('DELETE FROM theme_assignments WHERE theme_id = ? AND scope = ? AND target_id = ?');
    const upsStmt = db.prepare(
      `INSERT INTO theme_assignments (theme_id, scope, target_id, mode, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(theme_id, scope, target_id) DO UPDATE SET mode = excluded.mode, updated_at = excluded.updated_at`
    );
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const { scope, targetId } of normalizedTargets) {
        if (cleanMode === 'remove') {
          delStmt.run(themeId, scope, targetId);
        } else {
          upsStmt.run(themeId, scope, targetId, cleanMode, now);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    for (const { scope, targetId } of normalizedTargets) {
      events.notifyThemesChanged(scope, targetId);
    }
    return getThemeById(themeId);
  }

  function installOfficialStarters() {
    return OFFICIAL_STARTER_THEMES.map((pack) => saveThemePack(pack, { isOfficial: true }));
  }

  const SCOPE_RANK = { device: 3, class: 2, global: 1 };
  const MODE_RANK = { lock: 3, apply: 2, install: 1 };

  function resolveForDevice({ classId = '', deviceId = '' } = {}) {
    const all = listThemes();
    const ranked = [];
    for (const t of all) {
      const globalA = t.assignments.find((a) => a.scope === 'global');
      const classA = classId ? t.assignments.find((a) => a.scope === 'class' && a.targetId === classId) : null;
      const deviceA = deviceId ? t.assignments.find((a) => a.scope === 'device' && a.targetId === deviceId) : null;
      const effective = deviceA || classA || globalA;
      if (!effective) continue;
      if (!/^[a-f0-9]{64}$/.test(t.sha256)) continue;
      const directive = {
        id: t.id,
        name: t.name,
        version: t.version,
        base: t.base,
        sha256: t.sha256,
        mode: effective.mode,
        downloadUrl: `/api/v1/device/themes/${encodeURIComponent(t.id)}/pack`,
      };
      ranked.push({
        scopeRank: SCOPE_RANK[effective.scope] || 0,
        modeRank: MODE_RANK[effective.mode] || 0,
        updatedAt: t.updatedAt || 0,
        item: { ...directive, signature: signing.sign('theme:v2:' + JSON.stringify(directive)) },
      });
    }
    ranked.sort(
      (a, b) =>
        b.scopeRank - a.scopeRank ||
        b.modeRank - a.modeRank ||
        b.updatedAt - a.updatedAt
    );
    return ranked.map((r) => r.item);
  }

  function resolveForClass(classId = '') {
    const all = listThemes();
    const ranked = [];
    for (const t of all) {
      const globalA = t.assignments.find((a) => a.scope === 'global');
      const classA = classId ? t.assignments.find((a) => a.scope === 'class' && a.targetId === classId) : null;
      const effective = classA || globalA;
      if (!effective) continue;
      ranked.push({
        scopeRank: SCOPE_RANK[effective.scope] || 0,
        modeRank: MODE_RANK[effective.mode] || 0,
        updatedAt: t.updatedAt || 0,
        item: {
          id: t.id,
          name: t.name,
          version: t.version,
          base: t.base,
          sha256: t.sha256,
          mode: effective.mode,
          downloadUrl: `/api/v1/public/themes/${encodeURIComponent(t.id)}/pack`,
        },
      });
    }
    ranked.sort(
      (a, b) =>
        b.scopeRank - a.scopeRank ||
        b.modeRank - a.modeRank ||
        b.updatedAt - a.updatedAt
    );
    return ranked.map((r) => r.item);
  }

  return {
    saveThemePack,
    getPackJson,
    getPackObject,
    getThemeById,
    listThemes,
    deleteTheme,
    validateAssignments,
    setAssignments,
    assignTargets,
    installOfficialStarters,
    resolveForDevice,
    resolveForClass,
  };
}
