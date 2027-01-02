import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

const MORTISE_PERMISSIONS = new Set([
  'script',
  'theme:write',
  'storage:kv',
  'net:fetch',
  'ui:slots',
  'ui:overlay',
  'ui:route',
  'ui:modal',
  'ui:layout',
  'ui:motion',
  'host:read',
  'host:command',
]);

const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

const ZUOYETIE_ALLOWED_PERMISSIONS = new Set([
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
  'settings:write',
  'ui:notify',
  'ui:modal',
  'ui:slots',
  'ui:override',
  'hooks:listen',
  'hooks:intercept',
  'sync:provider',
  'clipboard:write',
  'storage:kv',
  'network:fetch',
  'timer:schedule',
  'theme:read',
  'theme:write',
]);

const ZUOYETIE_FORBIDDEN_PERMISSIONS = new Set([
  'homework:write',
  'checkin:write',
  'runtime:node',
]);

function fail(message) {
  return Object.assign(new Error(`Invalid Mortise package: ${message}`), { status: 400 });
}

function isSafePath(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 160) return false;
  const parts = name.split('/');
  return parts.length <= 8 && parts.every((seg) => /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(seg));
}

export function isMortiseManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return false;
  if ('schemaVersion' in manifest || 'extension' in manifest) return false;
  if (typeof manifest.id !== 'string' || typeof manifest.version !== 'string') return false;
  if (!Array.isArray(manifest.permissions)) return false;
  return 'main' in manifest || 'theme' in manifest;
}

/**
 * Validates a `.mortise` archive strictly according to Mortise 0.1.1 rules:
 * stored ZIP (method 0), CRC32 verified, safe ASCII paths, manifest schema & size budgets.
 */
export function validateMortiseArchive(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > 4200000) {
    throw fail('archive missing or exceeds 4.2 MB limit');
  }
  const end = buf.length - 22;
  if (
    buf.readUInt32LE(end) !== 0x06054b50 ||
    buf.readUInt32LE(end + 4) !== 0 ||
    buf.readUInt16LE(end + 20) !== 0
  ) {
    throw fail('invalid ZIP end-of-central-directory record');
  }
  const count = buf.readUInt16LE(end + 10);
  const cdSize = buf.readUInt32LE(end + 12);
  const offset = buf.readUInt32LE(end + 16);
  if (count <= 0 || count > 64 || buf.readUInt16LE(end + 8) !== count || offset + cdSize !== end) {
    throw fail('invalid ZIP entry count or central directory offset');
  }

  const files = new Map();
  let dir = offset;
  let pos = 0;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (
      dir + 46 > end ||
      pos + 30 > offset ||
      buf.readUInt32LE(dir) !== 0x02014b50 ||
      buf.readUInt32LE(pos) !== 0x04034b50 ||
      buf.readUInt32LE(dir + 42) !== pos
    ) {
      throw fail('corrupt ZIP local or central directory header');
    }
    const size = buf.readUInt32LE(pos + 18);
    const nameLen = buf.readUInt16LE(pos + 26);
    const localExtra = buf.readUInt16LE(pos + 28);
    const cdExtra = buf.readUInt16LE(dir + 30);
    const cdComment = buf.readUInt16LE(dir + 32);
    const diskStart = buf.readUInt16LE(dir + 34);
    total += size;
    if (
      nameLen <= 0 ||
      nameLen > 160 ||
      size > 1048576 ||
      total > 4000000 ||
      size !== buf.readUInt32LE(pos + 22) ||
      (buf.readUInt32LE(pos + 6) & ~2048) !== 0 ||
      localExtra > 512 ||
      cdExtra > 512 ||
      cdComment !== 0 ||
      diskStart !== 0
    ) {
      throw fail('unsupported ZIP compression, flags, comments, or size limit exceeded');
    }
    for (let j = 4; j < 28; j++) {
      if (buf[pos + j] !== buf[dir + 2 + j]) {
        throw fail('mismatched ZIP local and central directory header');
      }
    }
    const start = pos + 30 + nameLen + localExtra;
    if (start + size > offset || dir + 46 + nameLen > end) {
      throw fail('ZIP entry bounds out of range');
    }
    const localNameBytes = buf.subarray(pos + 30, pos + 30 + nameLen);
    const cdNameBytes = buf.subarray(dir + 46, dir + 46 + nameLen);
    if (!localNameBytes.equals(cdNameBytes) || localNameBytes.some((b) => b >= 0x80)) {
      throw fail('non-ASCII or mismatched entry name');
    }
    const name = localNameBytes.toString('ascii');
    if (!isSafePath(name) || files.has(name)) {
      throw fail(`unsafe or duplicate entry "${name}"`);
    }
    const data = buf.subarray(start, start + size);
    if (crc32(data) !== buf.readUInt32LE(pos + 14)) {
      throw fail(`CRC32 mismatch for "${name}"`);
    }
    files.set(name, data);
    pos = start + size;
    dir += 46 + nameLen + cdExtra;
  }
  if (pos !== offset || dir !== end) {
    throw fail('trailing or unaligned ZIP bytes');
  }

  const manifestBytes = files.get('manifest.json');
  if (!manifestBytes) throw fail('missing manifest.json');
  files.delete('manifest.json');

  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(manifestBytes));
  } catch {
    throw fail('manifest.json is not valid UTF-8 JSON');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw fail('manifest.json must be a JSON object');
  }
  const { id, version, permissions } = manifest;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9.-]{1,63}$/.test(id)) {
    throw fail('invalid manifest id');
  }
  if (typeof version !== 'string' || !/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(version)) {
    throw fail('invalid manifest version');
  }
  if (!Array.isArray(permissions) || !permissions.every((p) => typeof p === 'string' && MORTISE_PERMISSIONS.has(p))) {
    throw fail('invalid manifest permissions');
  }
  const grants = [...new Set(permissions)];

  let domains = null;
  if ('domains' in manifest) {
    if (!Array.isArray(manifest.domains) || !manifest.domains.every((d) => typeof d === 'string' && HOST_PATTERN.test(d))) {
      throw fail('invalid manifest domains');
    }
    domains = [...new Set(manifest.domains)];
  }
  if (grants.includes('net:fetch') && (!domains || domains.length === 0)) {
    throw fail('net:fetch requires a non-empty domains allowlist');
  }

  let theme = {};
  if ('theme' in manifest) {
    if (
      !manifest.theme ||
      typeof manifest.theme !== 'object' ||
      Array.isArray(manifest.theme) ||
      !grants.includes('theme:write') ||
      !Object.values(manifest.theme).every((v) => ['string', 'number', 'boolean'].includes(typeof v))
    ) {
      throw fail('invalid manifest theme');
    }
    theme = { ...manifest.theme };
  }

  let hasScript = false;
  if ('main' in manifest) {
    if (typeof manifest.main !== 'string' || !manifest.main.endsWith('.js') || !grants.includes('script') || !files.has(manifest.main)) {
      throw fail('invalid or missing script main entry');
    }
    try {
      new TextDecoder('utf8', { fatal: true }).decode(files.get(manifest.main));
    } catch {
      throw fail('main entry must be valid UTF-8');
    }
    files.delete(manifest.main);
    hasScript = true;
  } else {
    if (!('theme' in manifest) || !grants.every((g) => g === 'theme:write')) {
      throw fail('theme-only package must declare theme and only theme:write');
    }
  }

  const assetFiles = new Map();
  if ('assets' in manifest) {
    if (!Array.isArray(manifest.assets)) throw fail('invalid manifest assets');
    for (const asset of manifest.assets) {
      if (typeof asset !== 'string' || !/^assets\/.+\.(png|jpg|jpeg|webp|json)$/i.test(asset) || !files.has(asset)) {
        throw fail(`invalid or missing asset "${asset}"`);
      }
      assetFiles.set(asset, files.get(asset));
      files.delete(asset);
    }
  }

  if (files.size > 0) {
    throw fail(`undeclared files: ${[...files.keys()].join(', ')}`);
  }

  // Validate optional Zuoyetie extended descriptor (`assets/zuoyetie.json`).
  let zuoyetie = null;
  const effectivePerms = [...grants];
  if (assetFiles.has('assets/zuoyetie.json')) {
    let desc;
    try {
      desc = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(assetFiles.get('assets/zuoyetie.json')));
    } catch {
      throw fail('assets/zuoyetie.json is not valid UTF-8 JSON');
    }
    if (!desc || typeof desc !== 'object' || Array.isArray(desc)) {
      throw fail('assets/zuoyetie.json must be a JSON object');
    }
    if ('runtimeScript' in desc || 'backgroundServices' in desc) {
      throw fail('Mortise extensions cannot declare runtimeScript or backgroundServices');
    }
    if ('permissions' in desc) {
      if (!Array.isArray(desc.permissions)) {
        throw fail('assets/zuoyetie.json permissions must be an array');
      }
      for (const rawPerm of desc.permissions) {
        const perm = String(rawPerm || '').trim();
        if (ZUOYETIE_FORBIDDEN_PERMISSIONS.has(perm)) {
          throw fail(`forbidden permission in assets/zuoyetie.json: ${perm}`);
        }
        if (!MORTISE_PERMISSIONS.has(perm) && !ZUOYETIE_ALLOWED_PERMISSIONS.has(perm)) {
          throw fail(`unsupported permission in assets/zuoyetie.json: ${perm}`);
        }
        if (!effectivePerms.includes(perm)) effectivePerms.push(perm);
      }
    }
    zuoyetie = {
      name: typeof desc.name === 'string' ? desc.name.trim() : '',
      author: typeof desc.author === 'string' ? desc.author.trim() : '',
      description: typeof desc.description === 'string' ? desc.description.trim() : '',
      icon: typeof desc.icon === 'string' ? desc.icon.trim() : '',
    };
  }

  // Validate optional full schema-1 ThemePack (`assets/theme.json`).
  let themePackName = '';
  if (assetFiles.has('assets/theme.json')) {
    if (!grants.includes('theme:write')) {
      throw fail('assets/theme.json requires theme:write permission');
    }
    let tp;
    try {
      tp = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(assetFiles.get('assets/theme.json')));
    } catch {
      throw fail('assets/theme.json is not valid UTF-8 JSON');
    }
    if (!tp || typeof tp !== 'object' || Array.isArray(tp) || tp.schema !== 1 || typeof tp.id !== 'string') {
      throw fail('assets/theme.json must be a schema 1 ThemePack object');
    }
    if (typeof tp.name === 'string') themePackName = tp.name.trim();
  }

  const digest = createHash('sha256').update(buf).digest('hex');
  return {
    id,
    version,
    digest,
    permissions: effectivePerms,
    mortisePermissions: grants,
    domains,
    theme,
    hasScript,
    hasThemePack: assetFiles.has('assets/theme.json'),
    themePackName,
    zuoyetie,
    manifest,
  };
}
