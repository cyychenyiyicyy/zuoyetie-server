import { checkExtension } from './extension.mjs';
import { isMortiseManifest, validateMortiseArchive } from './mortise.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function sanitizeArchivePath(rawPath) {
  let s = String(rawPath || '').replace(/\\/g, '/');
  while (s.startsWith('./')) s = s.slice(2);
  if (!s || s.endsWith('/') || s.startsWith('/') || /^[a-zA-Z]:/.test(s)) return null;
  const parts = s.split('/');
  for (const seg of parts) {
    if (!seg || seg === '.' || seg === '..' || seg.trim() !== seg || seg.endsWith('.')) return null;
    if (/[\x00-\x1f:<>"|?*]/.test(seg)) return null;
  }
  return parts.join('/');
}

/**
 * Zero-dependency ZIP / `.ztp` single-file plugin archive extractor
 * compatible with Zuoyetie PluginArchive (Stored & Deflate, CRC-32 verified).
 */
export function extractZtpArchive(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > 32 * 1024 * 1024) {
    throw httpError(400, '无效的 .ztp 插件包文件');
  }
  const minOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let off = buf.length - 22; off >= minOffset; off--) {
    if (buf.readUInt32LE(off) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(off + 20);
      if (off + 22 + commentLen === buf.length) {
        eocdOffset = off;
        break;
      }
    }
  }
  if (eocdOffset < 0) throw httpError(400, '.ztp 压缩包结构损坏（缺少中央目录尾）');
  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (entryCount > 200 || cdOffset + cdSize !== eocdOffset) {
    throw httpError(400, '.ztp 压缩包目录条目超限或越界');
  }
  const files = {};
  const seen = new Set();
  let totalUncomp = 0;
  let cursor = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > cdOffset + cdSize || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw httpError(400, '.ztp 中央目录头损坏');
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;
    if (rawName.endsWith('/')) continue;
    if ((flags & 1) !== 0) throw httpError(400, '暂不支持加密的 .ztp 插件包');
    const clean = sanitizeArchivePath(rawName);
    if (!clean || seen.has(clean.toLowerCase())) throw httpError(400, `插件包内存在非法或重复路径：${rawName}`);
    seen.add(clean.toLowerCase());
    if (uncompSize > 10 * 1024 * 1024) throw httpError(413, `插件文件 ${clean} 超过 10 MiB 限制`);
    totalUncomp += uncompSize;
    if (totalUncomp > 30 * 1024 * 1024) throw httpError(413, '插件包解压总大小超过 30 MiB 限制');
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw httpError(400, `插件包本地头损坏：${clean}`);
    }
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > cdOffset) throw httpError(400, `插件包数据截断：${clean}`);
    const comp = buf.subarray(dataStart, dataStart + compSize);
    let rawData;
    if (method === 0) rawData = comp;
    else if (method === 8) rawData = inflateRawSync(comp, { maxOutputLength: uncompSize });
    else throw httpError(400, `不支持的压缩方式 (${method})：${clean}`);
    if (rawData.length !== uncompSize || crc32(rawData) !== expectedCrc) {
      throw httpError(400, `插件包 CRC32 校验失败：${clean}`);
    }
    files[clean] = rawData;
  }
  if (!files['manifest.json']) {
    const firstSegs = new Set(Object.keys(files).map((k) => k.split('/')[0]));
    if (firstSegs.size === 1) {
      const prefix = `${[...firstSegs][0]}/`;
      if (files[`${prefix}manifest.json`]) {
        const unwrapped = {};
        for (const [k, v] of Object.entries(files)) {
          if (k.startsWith(prefix) && k.length > prefix.length) unwrapped[k.slice(prefix.length)] = v;
        }
        return unwrapped;
      }
    }
  }
  return files;
}

// H6: Strict plugin ID — lowercase/alphanumeric, no path traversal or '..'
const VALID_PLUGIN_ID = /^[a-z0-9][a-z0-9._-]{2,64}$/i;

// Section 6: Permitted permissions (homework:write & checkin:write are strictly disallowed in v2.0!)
export const ALLOWED_PLUGIN_PERMISSIONS = new Set([
  'homework:read',
  'subjects:read',
  'subjects:write',
  'checkin:read',
  'dock:page',
  'dock:button',
  'dock:capsule',
  'banner:top',
  'board:widget',
  'settings:register',
  'settings:read',
  'ui:notify',
  'ui:modal',
  'ui:slots',
  'ui:override',
  'hooks:listen',
  'sync:provider',
  'clipboard:write',
  'storage:kv',
  'network:fetch',
  'timer:schedule',
  'theme:read',
  'theme:write',
  'runtime:node',
]);

export const OFFICIAL_STARTER_PLUGINS = [
  {
    manifest: {
      schemaVersion: 2,
      id: 'managed.exam-countdown',
      name: '全校中高考/期末倒计时',
      version: '2.0.0',
      author: 'Zuoyetie Central Official',
      description: '由集控中心统一下发目标考试日期与寄语，全校教室大屏同步展示倒计时胶囊与冲刺页面。',
      icon: 'flag',
      permissions: ['homework:read', 'dock:page', 'dock:capsule', 'settings:register', 'ui:notify'],
      dockCapsules: [
        {
          id: 'countdown-pill',
          icon: 'flag',
          title: '{{settings.examTitle}} {{settings.daysLeft}}天',
          subtitle: '{{control.orgName}}',
          tone: 'primary',
          actionId: 'openPage',
          actionParams: { pageKey: 'managed.exam-countdown::overview' },
        },
      ],
      dockPages: [
        {
          id: 'overview',
          label: '考试倒计时',
          icon: 'flag',
          title: '{{settings.examTitle}} · 备考倒计时',
          subtitle: '{{control.orgName}} · {{control.className}}',
          body: {
            type: 'column',
            props: { gap: 16 },
            children: [
              {
                type: 'countdown',
                props: {
                  title: '距离 {{settings.examTitle}}',
                  targetDate: '{{settings.targetDate}}',
                  fallbackDays: '{{settings.daysLeft}}',
                  subtitle: '{{settings.motto}}',
                },
              },
              {
                type: 'section',
                props: { title: '当日作业与复习概览', icon: 'book', badge: '{{homework.totalCount}} 项' },
                children: [{ type: 'homeworkSummary' }],
              },
            ],
          },
        },
      ],
      settings: [
        { key: 'examTitle', type: 'text', label: '考试名称', defaultValue: '期末学业质量检测' },
        { key: 'targetDate', type: 'text', label: '目标日期 (YYYY-MM-DD)', defaultValue: '2027-01-18' },
        { key: 'daysLeft', type: 'slider', label: '备用倒计时天数', defaultValue: 30, min: 1, max: 365, step: 1 },
        { key: 'motto', type: 'text', label: '全校备考寄语', defaultValue: '脚踏实地，日积月累，静待花开。' },
      ],
      defaultEnabled: true,
    },
    files: {},
  },
  {
    manifest: {
      schemaVersion: 2,
      id: 'managed.campus-schedule',
      name: '校园作息与班务时间轴',
      version: '2.0.0',
      author: 'Zuoyetie Central Official',
      description: '展示上课、课间和晚自习时间。',
      icon: 'clock',
      permissions: ['dock:page', 'dock:capsule', 'settings:register'],
      dockCapsules: [
        {
          id: 'schedule-pill',
          icon: 'clock',
          title: '{{settings.seasonLabel}}作息',
          subtitle: '晚自习 {{settings.eveningTime}}',
          tone: 'secondary',
          actionId: 'openPage',
          actionParams: { pageKey: 'managed.campus-schedule::timeline' },
        },
      ],
      dockPages: [
        {
          id: 'timeline',
          label: '校园作息',
          icon: 'clock',
          title: '{{control.orgName}} · {{settings.seasonLabel}}作息时间表',
          subtitle: '统一校历与课间安排',
          body: {
            type: 'column',
            props: { gap: 14 },
            children: [
              {
                type: 'timeline',
                props: {
                  items: [
                    { time: '07:30', title: '早读课', subtitle: '语文/英语朗读与默写检查', status: 'done' },
                    { time: '08:00', title: '上午 1-4 节', subtitle: '每节 45 分钟，大课间阳光体育 30 分钟', status: 'active' },
                    { time: '14:00', title: '下午 5-8 节', subtitle: '理科实验与学科拓展', status: 'upcoming' },
                    { time: '{{settings.eveningTime}}', title: '晚自习与作业清零', subtitle: '按作业帖顺序高效完成当日作业', status: 'upcoming' },
                  ],
                },
              },
            ],
          },
        },
      ],
      settings: [
        {
          key: 'seasonLabel',
          type: 'select',
          label: '季节作息',
          defaultValue: '冬季',
          options: [
            { value: '冬季', label: '冬季作息' },
            { value: '夏季', label: '夏季作息' },
          ],
        },
        { key: 'eveningTime', type: 'text', label: '晚自习开始时间', defaultValue: '18:30' },
      ],
      defaultEnabled: true,
    },
    files: {},
  },
];

export function createPluginService(store, events) {
  const { db, dataDir, signing } = store;
  const storeDir = resolve(dataDir, 'plugins-store');
  mkdirSync(storeDir, { recursive: true });
  const realStoreDir = realpathSync(storeDir);

  function assertSafePluginDir(id) {
    const clean = String(id || '').trim();
    if (!VALID_PLUGIN_ID.test(clean) || clean.includes('..') || clean.includes('/') || clean.includes('\\')) {
      throw httpError(400, '插件 ID 格式非法（需为 3-65 位字母/数字/点/下划线/短横线，禁止包含 ..）');
    }
    const dir = resolve(realStoreDir, clean);
    if (!dir.startsWith(realStoreDir + sep)) {
      throw httpError(400, '插件目录路径越界');
    }
    return { clean, dir };
  }

  function savePlugin({ manifest, files = {}, isOfficial = false, allowNode = false }) {
    if (!manifest || typeof manifest !== 'object') throw httpError(400, 'Invalid plugin manifest');
    checkExtension(manifest);
    if (!manifest.extension && typeof manifest.id==='string' && getPluginById(manifest.id.trim())?.manifest.extension) {
      throw httpError(409,'统一包 ID 不得切换为传统可执行插件');
    }
    if (!manifest.mortise && typeof manifest.id==='string' && getPluginById(manifest.id.trim())?.manifest.mortise) {
      throw httpError(409,'Mortise 扩展 ID 不得切换为其他格式插件');
    }
    if (manifest.extension) {
      if (allowNode || !files || Object.keys(files).some(k=>!['manifest.json','package-meta.json'].includes(k))) {
        throw httpError(400, '统一包只接收内联资源，禁止脚本与附加文件');
      }
      const previous = getPluginById(manifest.id);
      if (previous && !previous.manifest.extension) throw httpError(409, '请为统一包选择独立 ID');
      if (previous) {
        const compare = String(manifest.version).split('.').map((n,i)=>Number(n)-Number(previous.version.split('.')[i])).find(Boolean);
        if (compare<0 || (!compare && JSON.stringify(previous.manifest)!==JSON.stringify(manifest))) {
          throw httpError(409,'修改后须提升版本号');
        }
      }
    }
    const name = String(manifest.name || '').trim();
    const version = String(manifest.version || '1.0.0').trim();
    if (!name) throw httpError(400, '插件缺少名称');
    const { clean: id, dir: pluginDir } = assertSafePluginDir(manifest.id);

    // Section 6: Validate & filter permissions — disallow homework:write / checkin:write
    const rawPerms = Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [];
    const forbidden = rawPerms.filter((p) => p === 'homework:write' || p === 'checkin:write');
    if (forbidden.length > 0) {
      throw httpError(400, `出于安全限制，插件不允许申请写作业/写登记权限：${forbidden.join(', ')}`);
    }
    const aliases = new Map([['ui:dialog','ui:modal'],['scheduler:timer','timer:schedule']]);
    const cleanPerms = [...new Set(rawPerms.map(p=>aliases.get(p) || p).filter(p=>ALLOWED_PLUGIN_PERMISSIONS.has(p)))];
    const sanitizedManifest = { ...manifest, id, name, version, permissions: cleanPerms };

    mkdirSync(pluginDir, { recursive: true });

    const cleanFiles = { 'manifest.json': JSON.stringify(sanitizedManifest, null, 2) };
    let hasNodeRuntime = Boolean(
      typeof sanitizedManifest.runtimeScript === 'string' && sanitizedManifest.runtimeScript.trim()
    );
    if (files && typeof files === 'object') {
      for (const [relPath, content] of Object.entries(files)) {
        const cleanRel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanRel || cleanRel.includes('..') || cleanRel.startsWith('.')) continue;
        if (typeof content !== 'string' || cleanRel.toLowerCase() === 'manifest.json') continue;
        if (Buffer.byteLength(content) > 2 * 1024 * 1024) {
          throw httpError(413, `插件文件 ${cleanRel} 超过 2 MiB 限制`);
        }
        if (/\.(?:m?js|cjs)$/i.test(cleanRel)) hasNodeRuntime = true;
        cleanFiles[cleanRel] = content;
      }
    }

    const bundleObj = { id, version, hasNodeRuntime, manifest: sanitizedManifest, files: cleanFiles };
    const bundleJson = JSON.stringify(bundleObj);
    const bundleSha = createHash('sha256').update(bundleJson).digest('hex');
    const bundleSig = signing ? signing.sign(`plugin:${id}:${version}:${bundleSha}`) : '';
    const signedBundleJson = JSON.stringify({
      ...bundleObj,
      sha256: bundleSha,
      signature: bundleSig,
      signingPublicKey: signing ? signing.publicKeyBase64 : '',
    });
    writeFileSync(resolve(pluginDir, 'bundle.json'), signedBundleJson, 'utf8');

    const now = Date.now();
    // An approval belongs to one reviewed bundle, even when version strings are reused.
    const existing = db.prepare('SELECT allow_node, bundle_sha256 FROM plugins WHERE id = ?').get(id);
    const finalAllowNode = allowNode === true ||
      (existing?.bundle_sha256 === bundleSha && existing.allow_node === 1) ? 1 : 0;

    db.prepare(
      `INSERT INTO plugins (id, name, version, author, description, icon, permissions_json, manifest_json, bundle_sha256, bundle_size, has_node_runtime, allow_node, is_official, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, version = excluded.version, author = excluded.author,
         description = excluded.description, icon = excluded.icon,
         permissions_json = excluded.permissions_json, manifest_json = excluded.manifest_json,
         bundle_sha256 = excluded.bundle_sha256, bundle_size = excluded.bundle_size,
         has_node_runtime = excluded.has_node_runtime, allow_node = excluded.allow_node,
         updated_at = excluded.updated_at`
    ).run(
      id,
      name,
      version,
      String(sanitizedManifest.author || '社区开发者'),
      String(sanitizedManifest.description || ''),
      String(sanitizedManifest.icon || 'extension'),
      JSON.stringify(cleanPerms),
      JSON.stringify(sanitizedManifest),
      bundleSha,
      Buffer.byteLength(signedBundleJson),
      hasNodeRuntime ? 1 : 0,
      finalAllowNode,
      isOfficial ? 1 : 0,
      now,
      now
    );

    events.notifyPluginsChanged('global', '');
    return getPluginById(id);
  }

  function setAllowNode(pluginId, allowNode) {
    const current = getPluginById(pluginId);
    if (allowNode && (current?.manifest.extension || current?.manifest.mortise)) {
      throw httpError(400, '统一包与 Mortise 扩展禁止 Node');
    }
    const row = db.prepare('SELECT id FROM plugins WHERE id = ?').get(pluginId);
    if (!row) throw httpError(404, 'Plugin not found');
    db.prepare('UPDATE plugins SET allow_node = ?, updated_at = ? WHERE id = ?').run(allowNode ? 1 : 0, Date.now(), pluginId);
    events.notifyPluginsChanged('global', '');
    return getPluginById(pluginId);
  }

  function getPluginById(id) {
    const row = db.prepare('SELECT * FROM plugins WHERE id = ?').get(id);
    if (!row) return null;
    const assignments = db.prepare('SELECT * FROM plugin_assignments WHERE plugin_id = ?').all(id);
    return {
      id: row.id,
      name: row.name,
      version: row.version,
      author: row.author,
      description: row.description,
      icon: row.icon,
      permissions: JSON.parse(row.permissions_json || '[]'),
      manifest: JSON.parse(row.manifest_json || '{}'),
      sha256: row.bundle_sha256,
      bundleSize: row.bundle_size,
      hasNodeRuntime: Boolean(row.has_node_runtime),
      allowNode: Boolean(row.allow_node),
      isOfficial: Boolean(row.is_official),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      assignments: assignments.map((a) => ({
        scope: a.scope,
        targetId: a.target_id,
        mode: a.mode,
        presetSettings: JSON.parse(a.preset_settings_json || '{}'),
        lockSettings: Boolean(a.lock_settings),
      })),
    };
  }

  function listPlugins() {
    const rows = db.prepare('SELECT id FROM plugins ORDER BY updated_at DESC').all();
    return rows.map((r) => getPluginById(r.id)).filter(Boolean);
  }

  function deletePlugin(id) {
    const { clean, dir } = assertSafePluginDir(id);
    const row = db.prepare('SELECT id FROM plugins WHERE id = ?').get(clean);
    if (!row) throw httpError(404, 'Plugin not found');
    db.prepare('DELETE FROM plugins WHERE id = ?').run(clean);
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    events.notifyPluginsChanged('global', '');
    return { ok: true };
  }

  function validateAssignments(assignments) {
    if (!Array.isArray(assignments) || assignments.some(a => !['global','class','device'].includes(a?.scope) ||
        (a.scope !== 'global' && !String(a.targetId || '').trim()))) throw Object.assign(new Error('请选择插件发布范围和目标'), {status:400});
    const seen = new Set();
    for (const a of assignments) {
      const key = JSON.stringify([a.scope,a.scope==='global' ? '' : String(a.targetId).trim()]);
      if (seen.has(key)) throw httpError(400,'插件目标重复');
      seen.add(key);
    }
  }

  function setAssignments(pluginId, assignments) {
    const row = db.prepare('SELECT id FROM plugins WHERE id = ?').get(pluginId);
    if (!row) throw httpError(404, 'Plugin not found');
    const now = Date.now();
    validateAssignments(assignments);
    db.prepare('DELETE FROM plugin_assignments WHERE plugin_id = ?').run(pluginId);
    const ins = db.prepare(
      `INSERT INTO plugin_assignments (plugin_id, scope, target_id, mode, preset_settings_json, lock_settings, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const a of Array.isArray(assignments) ? assignments : []) {
      const scope = a.scope;
      const targetId = scope === 'global' ? '' : String(a.targetId || '').trim();
      if (scope !== 'global' && !targetId) continue;
      const mode = ['required', 'optional', 'blocked'].includes(a.mode) ? a.mode : 'required';
      const preset = a.presetSettings && typeof a.presetSettings === 'object' ? a.presetSettings : {};
      ins.run(pluginId, scope, targetId, mode, JSON.stringify(preset), a.lockSettings ? 1 : 0, now);
    }
    events.notifyPluginsChanged('global', '');
    return getPluginById(pluginId);
  }

  function installOfficialStarters() {
    const installed = [];
    for (const starter of OFFICIAL_STARTER_PLUGINS) {
      const saved = savePlugin({ manifest: starter.manifest, files: starter.files, isOfficial: true });
      installed.push(saved);
    }
    return installed;
  }

  function getBundleJson(pluginId) {
    const { dir } = assertSafePluginDir(pluginId);
    const bundlePath = resolve(dir, 'bundle.json');
    if (!bundlePath.startsWith(realStoreDir + sep) || !existsSync(bundlePath)) {
      throw httpError(404, 'Plugin bundle not found');
    }
    return readFileSync(bundlePath, 'utf8');
  }

  function resolveForDevice({ classId = '', deviceId = '', scenes = true, mortise = false } = {}) {
    const all = listPlugins();
    const out = [];
    for (const p of all) {
      if (p.manifest.extension && !scenes) continue;
      if (p.manifest.mortise && !mortise) continue;
      const globalA = p.assignments.find((a) => a.scope === 'global');
      const classA = classId ? p.assignments.find((a) => a.scope === 'class' && a.targetId === classId) : null;
      const deviceA = deviceId ? p.assignments.find((a) => a.scope === 'device' && a.targetId === deviceId) : null;
      const effective = deviceA || classA || globalA;
      if (!effective) continue;
      if (!/^[a-f0-9]{64}$/.test(p.sha256)) continue;
      const directive = {
        id: p.id,
        name: p.name,
        version: p.version,
        sha256: p.sha256,
        permissions: p.permissions,
        hasNodeRuntime: p.hasNodeRuntime,
        allowNode: p.allowNode,
        mode: effective.mode,
        presetSettings: {
          ...(globalA?.presetSettings || {}),
          ...(classA?.presetSettings || {}),
          ...(deviceA?.presetSettings || {}),
        },
        lockSettings: Boolean(effective.lockSettings),
        downloadUrl: `/api/v1/device/plugins/${encodeURIComponent(p.id)}/bundle`,
      };
      out.push({ ...directive, signature: signing.sign('plugin:v2:' + JSON.stringify(directive)) });
    }
    return out;
  }

  function saveMortisePackage(archiveBytes, { assignments } = {}) {
    const parsed = validateMortiseArchive(archiveBytes);
    const { clean: id, dir: pluginDir } = assertSafePluginDir(parsed.id);
    const previous = getPluginById(id);
    if (previous && !previous.manifest.mortise) {
      throw httpError(409, '请为 Mortise 扩展选择独立 ID');
    }
    if (previous) {
      const compare = String(parsed.version)
        .split('.')
        .map((n, i) => Number(n) - Number(previous.version.split('.')[i]))
        .find(Boolean);
      if (compare < 0 || (!compare && previous.manifest.mortise.digest !== parsed.digest)) {
        throw httpError(409, '修改后须提升版本号');
      }
    }
    if (assignments !== undefined) validateAssignments(assignments);

    const displayName = String(
      parsed.zuoyetie?.name ||
        parsed.themePackName ||
        parsed.theme.title ||
        parsed.manifest.name ||
        parsed.id
    ).trim();
    const description = String(
      parsed.zuoyetie?.description ||
        parsed.manifest.description ||
        (parsed.hasScript ? 'Mortise 跨平台脚本与界面扩展包' : 'Mortise 纯主题扩展包')
    ).trim();
    const author = String(
      parsed.zuoyetie?.author || parsed.manifest.author || 'Mortise'
    ).trim();
    const icon = String(
      parsed.zuoyetie?.icon || (parsed.hasScript ? 'extension' : 'palette')
    ).trim();
    const sanitizedManifest = {
      id,
      name: displayName,
      version: parsed.version,
      author,
      description,
      icon,
      permissions: parsed.permissions,
      mortise: {
        api: 1,
        digest: parsed.digest,
        hasScript: parsed.hasScript,
        hasThemePack: parsed.hasThemePack,
        theme: parsed.theme,
        ...(parsed.domains ? { domains: parsed.domains } : {}),
      },
    };

    mkdirSync(pluginDir, { recursive: true });
    const cleanFiles = {
      'package.mortise.b64': archiveBytes.toString('base64'),
    };
    const bundleObj = {
      id,
      version: parsed.version,
      hasNodeRuntime: false,
      manifest: sanitizedManifest,
      files: cleanFiles,
    };
    const bundleJson = JSON.stringify(bundleObj);
    const bundleSha = createHash('sha256').update(bundleJson).digest('hex');
    const bundleSig = signing ? signing.sign(`plugin:${id}:${parsed.version}:${bundleSha}`) : '';
    const signedBundleJson = JSON.stringify({
      ...bundleObj,
      sha256: bundleSha,
      signature: bundleSig,
      signingPublicKey: signing ? signing.publicKeyBase64 : '',
    });
    writeFileSync(resolve(pluginDir, 'bundle.json'), signedBundleJson, 'utf8');

    const now = Date.now();
    db.prepare(
      `INSERT INTO plugins (id, name, version, author, description, icon, permissions_json, manifest_json, bundle_sha256, bundle_size, has_node_runtime, allow_node, is_official, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, version = excluded.version, author = excluded.author,
         description = excluded.description, icon = excluded.icon,
         permissions_json = excluded.permissions_json, manifest_json = excluded.manifest_json,
         bundle_sha256 = excluded.bundle_sha256, bundle_size = excluded.bundle_size,
         has_node_runtime = excluded.has_node_runtime, allow_node = excluded.allow_node,
         updated_at = excluded.updated_at`
    ).run(
      id,
      displayName,
      parsed.version,
      sanitizedManifest.author,
      description,
      sanitizedManifest.icon,
      JSON.stringify(parsed.permissions),
      JSON.stringify(sanitizedManifest),
      bundleSha,
      Buffer.byteLength(signedBundleJson),
      0,
      0,
      0,
      now,
      now
    );

    if (Array.isArray(assignments)) setAssignments(id, assignments);
    events.notifyPluginsChanged('global', '');
    return getPluginById(id);
  }

  function savePluginFromZtp(zipBytes, { allowNode = false, assignments } = {}) {
    const extracted = extractZtpArchive(zipBytes);
    const manifestBuf = extracted['manifest.json'];
    if (!manifestBuf) throw httpError(400, '.ztp 插件包缺少根目录 manifest.json');
    let manifest;
    try {
      manifest = JSON.parse(manifestBuf.toString('utf8'));
    } catch {
      throw httpError(400, '.ztp 内的 manifest.json 不是合法 JSON');
    }
    if (isMortiseManifest(manifest)) {
      if (allowNode) throw httpError(400, 'Mortise 扩展禁止 Node');
      return saveMortisePackage(zipBytes, { assignments });
    }
    if (manifest.extension && extracted['package-meta.json']) {
      let hashes;
      try { hashes = JSON.parse(extracted['package-meta.json']).filesSha256; } catch {}
      if (hashes?.['manifest.json'] !== createHash('sha256').update(manifestBuf).digest('hex')) throw httpError(400, '扩展清单摘要错误');
    }
    const files = {};
    for (const [rel, bytes] of Object.entries(extracted)) {
      if (rel === 'manifest.json') continue;
      // Preserve UTF-8 source/JSON/text files cleanly
      files[rel] = bytes.toString('utf8');
    }
    if (assignments !== undefined) validateAssignments(assignments);
    const saved = savePlugin({ manifest, files, allowNode });
    if (Array.isArray(assignments)) setAssignments(saved.id, assignments);
    return getPluginById(saved.id);
  }

  function assignTargets(pluginId, targets, { mode = 'required', presetSettings = null, lockSettings = false } = {}) {
    const row = db.prepare('SELECT id FROM plugins WHERE id = ?').get(pluginId);
    if (!row) throw httpError(404, 'Plugin not found');
    if (!Array.isArray(targets) || targets.length === 0) throw httpError(400, '请至少选择一个目标');
    const now = Date.now();
    const cleanMode = ['required', 'optional', 'blocked', 'remove'].includes(mode) ? mode : 'required';
    const delStmt = db.prepare('DELETE FROM plugin_assignments WHERE plugin_id = ? AND scope = ? AND target_id = ?');
    const selStmt = db.prepare('SELECT preset_settings_json FROM plugin_assignments WHERE plugin_id = ? AND scope = ? AND target_id = ?');
    const upsStmt = db.prepare(
      `INSERT INTO plugin_assignments (plugin_id, scope, target_id, mode, preset_settings_json, lock_settings, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(plugin_id, scope, target_id) DO UPDATE SET
         mode = excluded.mode, preset_settings_json = excluded.preset_settings_json,
         lock_settings = excluded.lock_settings, updated_at = excluded.updated_at`
    );
    for (const t of targets) {
      const scope = ['global', 'class', 'device'].includes(t?.scope) ? t.scope : '';
      const targetId = scope === 'global' ? '' : String(t?.targetId || '').trim();
      if (!scope || (scope !== 'global' && !targetId)) throw httpError(400, '目标范围无效');
      if (cleanMode === 'remove') {
        delStmt.run(pluginId, scope, targetId);
      } else {
        const existing = selStmt.get(pluginId, scope, targetId);
        const presetJson = presetSettings && typeof presetSettings === 'object'
          ? JSON.stringify(presetSettings)
          : (existing?.preset_settings_json || '{}');
        upsStmt.run(pluginId, scope, targetId, cleanMode, presetJson, lockSettings ? 1 : 0, now);
      }
      events.notifyPluginsChanged(scope, targetId);
    }
    return getPluginById(pluginId);
  }

  return {
    savePlugin,
    savePluginFromZtp,
    saveMortisePackage,
    setAllowNode,
    getPluginById,
    listPlugins,
    deletePlugin,
    validateAssignments,
    setAssignments,
    assignTargets,
    installOfficialStarters,
    getBundleJson,
    resolveForDevice,
  };
}
