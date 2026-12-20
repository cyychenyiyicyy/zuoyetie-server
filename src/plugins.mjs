import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// H6: Strict plugin ID — lowercase/alphanumeric, no path traversal or '..'
const VALID_PLUGIN_ID = /^[a-z0-9][a-z0-9._-]{2,64}$/i;

// Section 6: Permitted permissions (homework:write & checkin:write are strictly disallowed in v2.0!)
export const ALLOWED_PLUGIN_PERMISSIONS = new Set([
  'homework:read',
  'subjects:read',
  'checkin:read',
  'dock:page',
  'dock:button',
  'dock:capsule',
  'banner:top',
  'board:widget',
  'settings:register',
  'ui:notify',
  'ui:modal',
  'clipboard:write',
  'storage:kv',
  'network:fetch',
  'timer:schedule',
  'theme:read',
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
      description: '标准 MD3 时间轴与作息表插件，展示全校统一上下课铃声时间、大课间与晚自习安排。',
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

  function resolveForDevice({ classId = '', deviceId = '' } = {}) {
    const all = listPlugins();
    const out = [];
    for (const p of all) {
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

  return {
    savePlugin,
    setAllowNode,
    getPluginById,
    listPlugins,
    deletePlugin,
    validateAssignments,
    setAssignments,
    installOfficialStarters,
    getBundleJson,
    resolveForDevice,
  };
}
