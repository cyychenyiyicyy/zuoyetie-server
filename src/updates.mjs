import { createHash } from 'node:crypto';
import { SERVER_VERSION } from './db.mjs';
import {
  closeSync,
  openSync,
  readSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function normalizeMirrorPrefix(raw) {
  const s = String(raw || '').trim();
  if (!s || !(s.startsWith('http://') || s.startsWith('https://'))) return '';
  return s.endsWith('/') ? s : `${s}/`;
}

export function compareVersions(a, b) {
  const split = (raw) => {
    let s = String(raw || '').trim().replace(/^[vV]/, '');
    const plus = s.indexOf('+');
    if (plus >= 0) s = s.slice(0, plus);
    const dash = s.indexOf('-');
    const core = (dash >= 0 ? s.slice(0, dash) : s)
      .split('.')
      .map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
    const pre = dash >= 0 ? s.slice(dash + 1).split('.') : [];
    return [core, pre];
  };
  const [ca, pa] = split(a);
  const [cb, pb] = split(b);
  const len = Math.max(ca.length, cb.length);
  for (let i = 0; i < len; i++) {
    const va = ca[i] ?? 0;
    const vb = cb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  if (!pa.length && !pb.length) return 0;
  if (!pa.length) return 1;
  if (!pb.length) return -1;
  const plen = Math.max(pa.length, pb.length);
  for (let i = 0; i < plen; i++) {
    if (i >= pa.length) return -1;
    if (i >= pb.length) return 1;
    const na = Number(pa[i]);
    const nb = Number(pb[i]);
    if (Number.isInteger(na) && Number.isInteger(nb)) {
      if (na !== nb) return na - nb;
    } else if (pa[i] !== pb[i]) {
      return pa[i] < pb[i] ? -1 : 1;
    }
  }
  return 0;
}

function detectPlatform(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.includes('screenshot') || lower.includes('-ui-') || lower.endsWith('.sha256') || lower.endsWith('.sig')) {
    return '';
  }
  if (lower.endsWith('.exe') || (lower.includes('windows') && lower.endsWith('.zip'))) return 'windows';
  if (lower.endsWith('.deb') || lower.endsWith('.tar.gz') || lower.endsWith('.appimage')) return 'linux';
  if (lower.endsWith('.apk')) return 'android';
  return '';
}

function safeSegment(name) {
  const clean = basename(String(name || ''))
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^[._]+/, '');
  if (!clean || clean === '.' || clean === '..' || clean.includes('..')) return '';
  return clean;
}

export function createUpdateService(store, events, { updateCutoff = 0 } = {}) {
  const { db, dataDir, getKv, setKv, signing } = store;
  const cacheDir = join(dataDir, 'updates-cache');
  mkdirSync(cacheDir, { recursive: true });
  const realCacheDir = realpathSync(cacheDir);

  function assertContainedPath(...segments) {
    const cleanSegs = segments.map(safeSegment);
    if (cleanSegs.some((s) => !s)) throw httpError(400, '非法的安装包路径名');
    const target = resolve(realCacheDir, ...cleanSegs);
    if (!target.startsWith(realCacheDir + sep)) {
      throw httpError(400, '安装包路径越界');
    }
    return target;
  }

  // Live download progress map: assetId -> { status, received, total, speed, error, startedAt }
  const activeDownloads = new Map();
  const tasks = new Map();
  const getAsset = id => db.prepare('SELECT * FROM update_assets WHERE id = ?').get(id);

  // Recheck disk contents on first use and whenever the file or its manifest
  // changes. Share the verdict across list, heartbeat, Range and HEAD requests.
  const verified = new Map();
  function cachedPath(asset) {
    if (!asset?.cached || !asset.local_path || !/^[a-f0-9]{64}$/i.test(asset.sha256)) return '';
    try {
      const file = realpathSync(asset.local_path);
      if (!file.startsWith(realCacheDir + sep)) return '';
      const stat = statSync(file, { bigint: true });
      if (!stat.isFile() || !asset.size || stat.size !== BigInt(asset.size)) return '';
      const key = [file,stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs,asset.sha256].join(':');
      const prev = verified.get(asset.id);
      if (prev?.key === key) return prev.valid ? file : '';
      const hash = createHash('sha256');
      const buf = Buffer.allocUnsafe(256 * 1024);
      const fd = openSync(file, 'r');
      try {
        let count;
        while ((count = readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0,count));
      } finally {
        closeSync(fd);
      }
      const valid = hash.digest('hex') === asset.sha256.toLowerCase();
      verified.set(asset.id,{key,valid});
      if (valid) return file;
    } catch { /* A removed file is a cache miss. */ }
    return '';
  }

  function isInstaller(a) {
    if (a.platform === 'windows') return /\.zip$/i.test(a.name);
    if (a.platform === 'linux') return /\.tar\.gz$/i.test(a.name);
    return true;
  }

  function getPolicy() {
    const saved = getKv('update_policy', null) || {};
    // Expose the effective mode to administrators as well as to devices.
    // No write here: a later deliberate policy save supersedes the cutoff.
    if (updateCutoff && (db.prepare("SELECT updated_at FROM kv_settings WHERE key='update_policy'").get()?.updated_at ?? 0) <= updateCutoff) {
      saved.mode = 'off';
      saved.targetTag = '';
      saved.targetVersion = '';
    }
    return {
      mode: 'off',
      timing: 'startup', windowStart: '18:00', windowEnd: '07:00',
      targetVersion: '',
      targetTag: '',
      preferServerDownload: true,
      allowSkip: false,
      allowRollback: true,
      includePreRelease: false,
      scope: 'global',
      targetClassIds: [],
      targetDeviceIds: [],
      message: '学校集控管理员已推送新版本，请立即更新以继续使用。',
      updateSource: 'auto',
      giteeOwner: 'x3678',
      giteeRepo: 'zuoyetie-flutter',
      githubOwner: 'cyychenyiyicyy',
      githubRepo: 'zuoyetie',
      mirrorPrefix: 'https://gh-proxy.com/',
      ...saved,
    };
  }

  function updatePolicy(patch) {
    const cur = getPolicy();
    const timing = patch.timing ?? cur.timing ?? 'startup';
    const windowStart = patch.windowStart ?? cur.windowStart ?? '18:00';
    const windowEnd = patch.windowEnd ?? cur.windowEnd ?? '07:00';
    if (!['startup','idle','immediate','window','confirm'].includes(timing) ||
        ![windowStart,windowEnd].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
        windowStart === windowEnd) throw httpError(400, '请选择有效安装时机和时间段');
    if (!['classes','devices','global'].includes(patch.scope)) throw httpError(400,'请选择更新范围');
    if (patch.scope === 'classes' && (!Array.isArray(patch.targetClassIds) || !patch.targetClassIds.length || patch.targetClassIds.some(id => typeof id !== 'string' || !id.trim()))) throw httpError(400,'请选择目标班级');
    if (patch.scope === 'devices' && (!Array.isArray(patch.targetDeviceIds) ||
        !patch.targetDeviceIds.length || patch.targetDeviceIds.some(id => typeof id !== 'string' || !id.trim()))) {
      throw httpError(400, '请选择目标设备');
    }
    const next = {
      ...cur, timing, windowStart, windowEnd,
      mode: ['off', 'latest', 'pinned', 'rollback'].includes(patch.mode) ? patch.mode : cur.mode,
      targetVersion:
        patch.targetVersion !== undefined ? String(patch.targetVersion).trim().replace(/^[vV]/, '') : cur.targetVersion,
      targetTag: patch.targetTag !== undefined ? String(patch.targetTag).trim() :
        (patch.targetVersion !== undefined ? '' : cur.targetTag),
      preferServerDownload:
        patch.preferServerDownload !== undefined ? Boolean(patch.preferServerDownload) : cur.preferServerDownload,
      allowSkip: patch.allowSkip !== undefined ? Boolean(patch.allowSkip) : cur.allowSkip,
      allowRollback: patch.allowRollback !== undefined ? Boolean(patch.allowRollback) : cur.allowRollback !== false,
      includePreRelease:
        patch.includePreRelease !== undefined ? Boolean(patch.includePreRelease) : cur.includePreRelease,
      scope: patch.scope,
      targetClassIds: patch.scope === 'classes' ? [...new Set(patch.targetClassIds.map(String).filter(Boolean))] : [],
      targetDeviceIds: patch.scope === 'devices' ? [...new Set(patch.targetDeviceIds)] : [],
      pushedAt: Date.now(),
      message: patch.message !== undefined ? String(patch.message).trim().slice(0, 500) : cur.message,
      updateSource: ['auto', 'gitee', 'github'].includes(patch.updateSource)
        ? patch.updateSource
        : (cur.updateSource || 'auto'),
      giteeOwner: patch.giteeOwner ? String(patch.giteeOwner).trim() : (cur.giteeOwner || 'x3678'),
      giteeRepo: patch.giteeRepo ? String(patch.giteeRepo).trim() : (cur.giteeRepo || 'zuoyetie-flutter'),
      githubOwner: patch.githubOwner ? String(patch.githubOwner).trim() : cur.githubOwner,
      githubRepo: patch.githubRepo ? String(patch.githubRepo).trim() : cur.githubRepo,
      mirrorPrefix: patch.mirrorPrefix !== undefined ? normalizeMirrorPrefix(patch.mirrorPrefix) : cur.mirrorPrefix,
    };
    if (['pinned','rollback'].includes(next.mode) && !next.targetVersion && !next.targetTag) {
      throw httpError(400,'请指定目标版本');
    }
    setKv('update_policy', next);
    warmPolicy(next);
    events.notifyUpdatePolicyChanged();
    return next;
  }

  function listReleases() {
    const releases = db.prepare('SELECT * FROM update_releases ORDER BY synced_at DESC').all();
    const assets = db.prepare('SELECT * FROM update_assets ORDER BY platform, name').all();
    const byTag = new Map();
    for (const a of assets) {
      const verifiedCached = Boolean(cachedPath(a));
      const dl = activeDownloads.get(a.id) || null;
      const item = {
        id: a.id,
        tagName: a.tag_name,
        version: a.version,
        platform: a.platform,
        name: a.name,
        size: a.size,
        sha256: a.sha256,
        upstreamUrl: a.upstream_url,
        sha256Url: a.sha256_url,
        cached: verifiedCached,
        cachedAt: a.cached_at,
        downloadProgress: dl,
        serverDownloadUrl: `/api/v1/device/updates/download/${encodeURIComponent(a.id)}`,
      };
      let arr = byTag.get(a.tag_name);
      if (!arr) {
        arr = [];
        byTag.set(a.tag_name, arr);
      }
      arr.push(item);
    }

    return releases
      .map((r) => ({
        tagName: r.tag_name,
        version: r.version,
        isPreRelease: Boolean(r.is_prerelease),
        notes: r.notes,
        htmlUrl: r.html_url,
        publishedAt: r.published_at,
        syncedAt: r.synced_at,
        assets: byTag.get(r.tag_name) || [],
      }))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  async function syncFromGithub() {
    const policy = getPolicy();
    const sourceMode = ['auto', 'gitee', 'github'].includes(policy.updateSource) ? policy.updateSource : 'auto';
    const giteeOwner = encodeURIComponent(policy.giteeOwner || 'x3678');
    const giteeRepo = encodeURIComponent(policy.giteeRepo || 'zuoyetie-flutter');
    const ghOwner = encodeURIComponent(policy.githubOwner || 'cyychenyiyicyy');
    const ghRepo = encodeURIComponent(policy.githubRepo || 'zuoyetie');

    const candidates = [];
    if (sourceMode === 'gitee' || sourceMode === 'auto') {
      candidates.push({
        source: 'Gitee',
        url: `https://gitee.com/api/v5/repos/${giteeOwner}/${giteeRepo}/releases?page=1&per_page=15&direction=desc`,
        accept: 'application/json',
        htmlBase: `https://gitee.com/${giteeOwner}/${giteeRepo}/releases/tag/`,
      });
    }
    if (sourceMode === 'github' || sourceMode === 'auto') {
      candidates.push({
        source: 'GitHub',
        url: `https://api.github.com/repos/${ghOwner}/${ghRepo}/releases?per_page=15`,
        accept: 'application/vnd.github+json',
        htmlBase: '',
      });
    }

    let rawList = null;
    let syncedSource = '';
    let htmlBase = '';
    let lastErr = '';
    for (const c of candidates) {
      try {
        const res = await fetch(c.url, {
          headers: {
            Accept: c.accept,
            'User-Agent': `Zuoyetie-Central-Server/${SERVER_VERSION}`,
          },
          signal: AbortSignal.timeout(18000),
        });
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed) && parsed.length > 0) {
            rawList = parsed;
            syncedSource = c.source;
            htmlBase = c.htmlBase;
            break;
          }
          if (Array.isArray(parsed) && !rawList) {
            rawList = parsed;
            syncedSource = c.source;
            htmlBase = c.htmlBase;
          }
        } else {
          lastErr = `${c.source} HTTP ${res.status}`;
        }
      } catch (e) {
        lastErr = `${c.source}: ${e.message || String(e)}`;
      }
    }
    if (!rawList) {
      throw httpError(502, `无法同步 Releases：${lastErr || '网络异常'}`);
    }

    const now = Date.now();
    const upsertRel = db.prepare(
      `INSERT INTO update_releases (tag_name, version, is_prerelease, notes, html_url, published_at, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tag_name) DO UPDATE SET
         version = excluded.version, is_prerelease = excluded.is_prerelease,
         notes = excluded.notes, html_url = excluded.html_url,
         published_at = excluded.published_at, synced_at = excluded.synced_at`
    );
    const upsertAsset = db.prepare(
      `INSERT INTO update_assets (id, tag_name, version, platform, name, size, sha256, upstream_url, sha256_url, cached, local_path, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', 0)
       ON CONFLICT(id) DO UPDATE SET
         cached = CASE WHEN (excluded.sha256 = sha256 OR excluded.sha256 = '') AND (excluded.size = size OR excluded.size = 0) AND upstream_url = excluded.upstream_url THEN cached ELSE 0 END,
         sha256 = CASE WHEN excluded.sha256 = '' AND (excluded.size = size OR excluded.size = 0) AND upstream_url = excluded.upstream_url THEN sha256 ELSE excluded.sha256 END,
         size = CASE WHEN excluded.size > 0 THEN excluded.size ELSE size END,
         upstream_url = excluded.upstream_url, sha256_url = excluded.sha256_url`
    );

    let syncedCount = 0;
    for (const rel of rawList) {
      if (rel.draft) continue;
      const tagName = String(rel.tag_name || '').trim();
      if (!tagName || !safeSegment(tagName)) continue;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const shaMap = new Map();
      for (const a of assets) {
        const name = String(a.name || '').trim();
        if (name.endsWith('.sha256') && a.browser_download_url) {
          shaMap.set(name.slice(0, -7), String(a.browser_download_url));
        }
      }

      let version = tagName.replace(/^[vV]/, '');
      const usableAssets = [];
      for (const a of assets) {
        const name = String(a.name || '').trim();
        const url = String(a.browser_download_url || '').trim();
        if (!url || url.includes('/archive/refs/tags/') || url.includes('/repository/archive/')) continue;
        const platform = detectPlatform(name);
        if (!platform || !safeSegment(name)) continue;
        usableAssets.push({
          name,
          platform,
          size: Number(a.size || 0),
          url,
          digest: /^sha256:[a-f0-9]{64}$/i.test(a.digest || '') ? a.digest.slice(7).toLowerCase() : '',
          sha256Url: shaMap.get(name) || '',
        });
      }
      if (!usableAssets.length) continue;

      if (tagName.toLowerCase() === 'preview-latest') {
        const m = usableAssets[0].name.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/);
        if (m) version = m[1];
      }

      const relUrl = String(rel.html_url || '') || (htmlBase ? `${htmlBase}${encodeURIComponent(tagName)}` : '');
      upsertRel.run(
        tagName,
        version,
        rel.prerelease ? 1 : 0,
        String(rel.body || '').slice(0, 16000),
        relUrl,
        String(rel.published_at || rel.created_at || ''),
        now
      );
      for (const a of usableAssets) {
        const id = `${safeSegment(tagName)}__${safeSegment(a.name)}`;
        upsertAsset.run(id, tagName, version, a.platform, a.name, a.size, a.digest, a.url, a.sha256Url);
      }
      syncedCount++;
    }
    if (syncedCount > 0) {
      warmPolicy(getPolicy());
      events.notifyUpdatePolicyChanged();
    }
    return { syncedCount, source: syncedSource, releases: listReleases() };
  }

  /**
   * F3: Always fetch official SHA-256 directly from GitHub or Gitee (never third-party mirror).
   */
  async function fetchExpectedSha256(shaUrl) {
    if (!shaUrl) return '';
    if (!shaUrl.startsWith('https://github.com/') && !shaUrl.startsWith('https://gitee.com/')) return '';
    try {
      const res = await fetch(shaUrl, {
        headers: { 'User-Agent': `Zuoyetie-Central-Server/${SERVER_VERSION}` },
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const text = await res.text();
        const m = text.match(/\b[a-fA-F0-9]{64}\b/);
        if (m) return m[0].toLowerCase();
      }
    } catch {
      // ignore
    }
    return '';
  }

  function chooseRelease(policy, releases) {
    if (['pinned', 'rollback'].includes(policy.mode)) {
      return releases.find(r => policy.targetTag ? r.tagName === policy.targetTag : r.version === policy.targetVersion);
    }
    return releases.find(r => policy.includePreRelease || !r.isPreRelease);
  }

  function inScope(policy, {classId, deviceId}) {
    return policy.scope === 'global' ||
      (policy.scope === 'classes' && !!classId && policy.targetClassIds.includes(classId)) ||
      (policy.scope === 'devices' && !!deviceId && policy.targetDeviceIds.includes(deviceId));
  }

  // A legitimate device can still hold a URL while sync is fetching the new digest.
  // Keep unsigned records out of the signed manifest, then verify before serving any bytes.
  function canDownload(assetId, device) {
    const policy = getPolicy();
    if (policy.mode === 'off' || !inScope(policy, device)) return false;
    const release = chooseRelease(policy, listReleases());
    return release?.assets.some(a => a.id === assetId && isInstaller(a) &&
      (!device.platform || a.platform === device.platform.toLowerCase()));
  }

  function warmPolicy(policy) {
    if (policy.mode === 'off') return;
    const release = chooseRelease(policy, listReleases());
    if (release) warmRelease(release);
  }

  function warmRelease(release) {
    for (const asset of release.assets.filter(isInstaller)) {
      if (!asset.cached && asset.upstreamUrl) cacheAssetToServer(asset.id);
    }
  }

  function cacheAssetToServer(assetId) {
    const asset = db.prepare('SELECT * FROM update_assets WHERE id = ?').get(assetId);
    if (!asset) throw httpError(404, '未找到该安装包记录');
    if (tasks.has(assetId)) return tasks.get(assetId);
    if (cachedPath(asset)) {
      return { ok: true, status: 'done', progress: { status: 'done', received: asset.size, total: asset.size } };
    }
    if (!asset.upstream_url) throw httpError(503, '离线包缺失或校验失败，请重新上传');

    const policy = getPolicy();
    const mirror = normalizeMirrorPrefix(policy.mirrorPrefix);
    const isGitee = asset.upstream_url.startsWith('https://gitee.com/');
    const urls = [];
    if (isGitee) {
      urls.push({ label: 'Gitee 国内源', url: asset.upstream_url });
      // A Gitee release may have been mirrored from GitHub. Only accept the same verified bytes.
      if (policy.updateSource === 'auto') {
        const segments = [policy.githubOwner, policy.githubRepo, 'releases', 'download', asset.tag_name, asset.name];
        urls.push({label:'GitHub 直连', url:'https://github.com/' + segments.map(encodeURIComponent).join('/')});
      }
    } else {
      if (mirror) urls.push({ label: '加速镜像', url: `${mirror}${asset.upstream_url}` });
      urls.push({ label: 'GitHub 直连', url: asset.upstream_url });
    }

    const progress = {
      status: 'downloading',
      received: 0,
      total: asset.size || 0,
      speed: 0,
      source: urls[0].label,
      error: '',
      startedAt: Date.now(),
    };
    activeDownloads.set(assetId, progress);

    let lastSent = 0;
    function publish(force = false) {
      if (!force && Date.now() - lastSent < 350) return;
      lastSent = Date.now();
      events.broadcastAdmin?.('update_cache', { assetId, progress: { ...progress } });
    }

    const run = async () => {
      publish(true);
      const targetDir = assertContainedPath(asset.tag_name);
      mkdirSync(targetDir, { recursive: true });
      if (!realpathSync(targetDir).startsWith(realCacheDir + sep)) throw Error('安装包路径校验失败');
      const finalPath = assertContainedPath(asset.tag_name, asset.name);
      const partPath = finalPath + '.' + progress.startedAt + '.part';
      let downloaded = false;
      let lastErr = '';
      // Fetch authoritative SHA-256 before/alongside download
      let expectedSha = asset.sha256 || await fetchExpectedSha256(asset.sha256_url);
      if (!expectedSha && isGitee && urls.length > 1) {
        expectedSha = await fetchExpectedSha256(urls[1].url + '.sha256');
      }
      if (!/^[a-f0-9]{64}$/i.test(expectedSha)) throw Error('无法取得官方 SHA-256，已拒绝缓存');

      for (const candidate of urls) {
        progress.source = candidate.label;
        progress.received = 0;
        progress.speed = 0;
        progress.total = asset.size;
        publish(true);
        try {
          const res = await fetch(candidate.url, {
            headers: { 'User-Agent': `Zuoyetie-Central-Server/${SERVER_VERSION}` },
            signal: AbortSignal.timeout(10 * 60 * 1000),
          });
          if (!res.ok || !res.body) {
            lastErr = `${candidate.label}: HTTP ${res.status}`;
            await res.body?.cancel();
            continue;
          }
          const ctype = (res.headers.get('content-type') || '').toLowerCase();
          if (ctype.includes('text/html')) {
            lastErr = `${candidate.label}: 返回了 HTML 页面`;
            await res.body.cancel();
            continue;
          }
          const cl = Number(res.headers.get('content-length') || 0);
          const cap = Math.min(asset.size || Infinity, 1024 * 1024 * 1024);
          if (cl > cap) { await res.body.cancel(); throw Error('更新包超出大小上限'); }
          if (cl > 0) progress.total = cl;

          const hasher = createHash('sha256');
          const ws = createWriteStream(partPath);
          const started = Date.now();
          const nodeStream = Readable.fromWeb(res.body);
          const limit = new Transform({transform(chunk, encoding, done) {
            if (progress.received + chunk.length > cap) return done(Error('更新包超出大小上限'));
            hasher.update(chunk);
            progress.received += chunk.length;
            const sec = Math.max(0.1, (Date.now() - started) / 1000);
            progress.speed = Math.round(progress.received / sec);
            publish();
            done(null, chunk);
          }});
          await pipeline(nodeStream, limit, ws);
          if (!progress.received || (asset.size && progress.received !== asset.size)) throw Error('更新包大小与清单不符');

          const actualSha = hasher.digest('hex');
          if (expectedSha && expectedSha !== actualSha) {
            unlinkSync(partPath);
            lastErr = 'SHA-256 校验不匹配（可能被篡改或下载损坏）';
            continue;
          }

          const st = statSync(partPath);
          const current = getAsset(assetId);
          if (!current || current.upstream_url !== asset.upstream_url ||
              current.sha256 !== asset.sha256 || current.size !== asset.size) {
            throw Error('安装包清单已变更，请重试');
          }
          renameSync(partPath, finalPath);

          db.prepare(
            'UPDATE update_assets SET cached = 1, local_path = ?, size = ?, sha256 = ?, cached_at = ? WHERE id = ?'
          ).run(finalPath, st.size, actualSha, Date.now(), assetId);

          progress.status = 'done';
          progress.total = st.size;
          progress.received = st.size;
          downloaded = true;
          events.notifyUpdatePolicyChanged();
          break;
        } catch (e) {
          try { if (existsSync(partPath)) unlinkSync(partPath); } catch {}
          lastErr = `${candidate.label}: ${e.message || e}`;
        }
      }
      if (!downloaded) throw Error(lastErr || '下载失败');
    };

    // Start in a microtask so all callers (including re-entrant listeners) share the same completion.
    const done = Promise.resolve().then(run).catch(error => {
      progress.status = 'error';
      progress.error = error.message || '缓存失败';
    }).finally(() => {
      tasks.delete(assetId);
      publish(true);
      if (progress.status === 'done') activeDownloads.delete(assetId);
    });
    const task = { ok: true, status: 'downloading', progress, done };
    tasks.set(assetId, task);
    return task;
  }

  /**
   * L6: Streaming upload directly to disk + SHA-256 calculation (never buffers 260MiB in RAM).
   */
  async function registerUploadedStream(req, { version, tagName, platform, fileName, notes = '', isPreRelease = false, maxBytes = 260 * 1024 * 1024 }) {
    const cleanVer = String(version || '').trim().replace(/^[vV]/, '');
    const cleanTag = String(tagName || (cleanVer ? `v${cleanVer}` : '')).trim();
    const safeName = safeSegment(fileName);
    const id = safeSegment(cleanTag) + '__' + safeName;
    if (tasks.has(id)) throw httpError(409, '该安装包正在缓存');
    const plat = platform || detectPlatform(safeName);
    if (!cleanVer || !cleanTag || !plat || !safeName) {
      throw httpError(400, '缺少有效的版本号、平台或安装包文件名');
    }

    const targetDir = assertContainedPath(cleanTag);
    mkdirSync(targetDir, { recursive: true });
    const finalPath = assertContainedPath(cleanTag, safeName);
    const partPath = `${finalPath}.${Date.now()}.part`;

    const hasher = createHash('sha256');
    let totalBytes = 0;
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          return cb(httpError(413, '安装包超过大小限制'));
        }
        hasher.update(chunk);
        cb(null, chunk);
      },
    });

    try {
      await pipeline(req, limiter, createWriteStream(partPath));
      if (totalBytes === 0) {
        try { unlinkSync(partPath); } catch {}
        throw httpError(400, '安装包文件内容为空');
      }
      if (tasks.has(id)) throw httpError(409, '该安装包正在缓存');
      activeDownloads.delete(id);
      renameSync(partPath, finalPath);
    } catch (err) {
      try { if (existsSync(partPath)) unlinkSync(partPath); } catch {}
      throw err;
    }

    const sha256 = hasher.digest('hex');
    const now = Date.now();
    db.prepare(
      `INSERT INTO update_releases (tag_name, version, is_prerelease, notes, html_url, published_at, synced_at)
       VALUES (?, ?, ?, ?, '', ?, ?)
       ON CONFLICT(tag_name) DO UPDATE SET notes = COALESCE(NULLIF(excluded.notes,''), update_releases.notes), synced_at = excluded.synced_at`
    ).run(cleanTag, cleanVer, isPreRelease ? 1 : 0, String(notes || ''), new Date(now).toISOString(), now);

    db.prepare(
      `INSERT INTO update_assets (id, tag_name, version, platform, name, size, sha256, upstream_url, sha256_url, cached, local_path, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET upstream_url = '', sha256_url = '', size = excluded.size, sha256 = excluded.sha256, cached = 1, local_path = excluded.local_path, cached_at = excluded.cached_at`
    ).run(id, cleanTag, cleanVer, plat, safeName, totalBytes, sha256, finalPath, now);
    events.notifyUpdatePolicyChanged();
    return {
      id,
      tagName: cleanTag,
      version: cleanVer,
      platform: plat,
      name: safeName,
      size: totalBytes,
      sha256,
      cached: true,
    };
  }

  function registerUploadedPackage({ version, tagName, platform, fileName, buffer, notes = '', isPreRelease = false }) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) {
      throw httpError(400, '安装包文件内容为空');
    }
    return registerUploadedStream(Readable.from([buffer]), {
      version,
      tagName,
      platform,
      fileName,
      notes,
      isPreRelease,
    });
  }

  function removeCachedAsset(assetId) {
    if (tasks.has(assetId)) throw httpError(409, '该安装包正在缓存');
    activeDownloads.delete(assetId);
    verified.delete(assetId);
    const asset = db.prepare('SELECT * FROM update_assets WHERE id = ?').get(assetId);
    if (!asset) throw httpError(404, 'Asset not found');
    if (asset.local_path && existsSync(asset.local_path)) {
      const resolved = resolve(asset.local_path);
      if (resolved.startsWith(realCacheDir + sep)) {
        try { unlinkSync(resolved); } catch {}
      }
    }
    if (!asset.upstream_url) {
      db.prepare('DELETE FROM update_assets WHERE id = ?').run(assetId);
    } else {
      db.prepare("UPDATE update_assets SET cached = 0, local_path = '', cached_at = 0 WHERE id = ?").run(assetId);
    }
    events.notifyUpdatePolicyChanged();
    return { ok: true };
  }

  /**
   * M22: Prune older cached installer packages while preserving active target version + latest `keepCount`.
   */
  function pruneCachedPackages(keepCount = 3) {
    const policy = getPolicy();
    const releases = listReleases();
    const keepTags = new Set();
    if (policy.targetTag) keepTags.add(policy.targetTag);
    for (const r of releases) {
      if (policy.targetVersion && r.version === policy.targetVersion) keepTags.add(r.tagName);
    }
    let kept = 0;
    for (const r of releases) {
      if (r.assets.some((a) => a.cached)) {
        if (kept < keepCount) {
          keepTags.add(r.tagName);
          kept++;
        }
      }
    }
    let removed = 0;
    let freedBytes = 0;
    for (const r of releases) {
      if (keepTags.has(r.tagName)) continue;
      for (const a of r.assets) {
        if (a.cached) {
          freedBytes += a.size || 0;
          removeCachedAsset(a.id);
          removed++;
        }
      }
    }
    return { ok: true, removed, freedBytes };
  }

  /**
   * F1 + F3: Computes the signed update directive sent to a specific device / class.
   * - When `scope === 'classes'`, `targetClassIds` MUST be non-empty and contain `classId`
   *   (empty `targetClassIds` = 0 classes, NEVER silently全校!).
   * - Includes server Ed25519 signature over canonical update payload so clients on LAN HTTP
   *   verify both directive integrity and installer SHA-256.
   */
  function resolveForDevice({ classId = '', deviceId = '', platform = '', forInstaller = false } = {}) {
    const policy = getPolicy();
    const releases = listReleases();
    const appliesToClass = inScope(policy, { classId, deviceId });
    let chosen = chooseRelease(policy, releases);

    const filterAssets = (list) => {
      list = list.filter(a => /^[a-f0-9]{64}$/i.test(a.sha256) && a.size > 0 && (a.cached || a.upstreamUrl) &&
        isInstaller(a));
      const plat = String(platform || '').toLowerCase();
      const filtered = plat ? list.filter((a) => a.platform === plat) : list;
      return filtered.sort((a, b) => {
        if (a.cached !== b.cached) return a.cached ? -1 : 1;
        const rank = (n) => (n.endsWith('.exe') || n.endsWith('.deb') || n.endsWith('.apk') ? 0 : 1);
        return rank(a.name.toLowerCase()) - rank(b.name.toLowerCase());
      });
    };

    if (!forInstaller && (!appliesToClass || policy.mode === 'off')) chosen = null;
    if (chosen && !forInstaller) {
      for (const a of chosen.assets) {
        if (!isInstaller(a) || a.cached || !a.upstreamUrl || (platform && platform.toLowerCase() !== a.platform)) continue;
        const previous = activeDownloads.get(a.id);
        if (!previous || (previous.status === 'error' && Date.now() - previous.startedAt > 60000)) {
          cacheAssetToServer(a.id);
        }
      }
    }
    const effectiveMode = appliesToClass ? policy.mode : 'off';
    const filteredAssets = chosen ? filterAssets(chosen.assets) : [];
    const targetVersion = !chosen ? '' :
      policy.mode === 'pinned' || policy.mode === 'rollback'
        ? policy.targetVersion || chosen?.version || ''
        : chosen?.version || '';
    const targetTag = !chosen ? '' :
      policy.mode === 'pinned' || policy.mode === 'rollback'
        ? policy.targetTag || chosen?.tagName || ''
        : chosen?.tagName || '';

    const coreDirective = {
      mode: effectiveMode,
      timing: policy.timing || 'startup',
      windowStart: policy.windowStart || '18:00',
      windowEnd: policy.windowEnd || '07:00',
      targetVersion,
      targetTag,
      preferServerDownload: policy.preferServerDownload !== false,
      allowSkip: Boolean(policy.allowSkip),
      allowRollback: policy.allowRollback !== false,
      message: effectiveMode === 'off' ? '' : policy.message || '',
      release: chosen
        ? {
            tagName: chosen.tagName,
            version: chosen.version,
            isPreRelease: chosen.isPreRelease,
            notes: chosen.notes,
            htmlUrl: chosen.htmlUrl,
            publishedAt: chosen.publishedAt,
            assets: filteredAssets.map(({id,platform,name,size,sha256,cached,serverDownloadUrl,upstreamUrl,sha256Url}) =>
              ({id,platform,name,size,sha256,cached,serverDownloadUrl,upstreamUrl,sha256Url})),
          }
        : null,
    };

    const canonical = 'update:v2:' + JSON.stringify(coreDirective);

    return {
      ...coreDirective,
      signature: signing ? signing.sign(canonical) : '',
      signingPublicKey: signing ? signing.publicKeyBase64 : '',
    };
  }

  async function streamAssetDownload(req, res, assetId) {
    let asset = getAsset(assetId);
    if (!asset) throw httpError(404, '未找到该安装包记录');
    let resolved = cachedPath(asset);
    if (!resolved) {
      const task = cacheAssetToServer(assetId);
      await task.done;
      if (res.destroyed) return;
      asset = getAsset(assetId);
      resolved = cachedPath(asset);
      // The signed client can fall back to its upstream without forwarding the device token.
      if (!resolved) throw httpError(502, task.progress.error || '缓存未成功，请重试或使用上游下载');
    }
    const st = statSync(resolved);
    const total = st.size;
    const etag = `"${asset.sha256 || `${st.size}-${st.mtimeMs}`}"`;
    const baseHeaders = {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${safeSegment(asset.name) || 'installer.bin'}"`,
      'accept-ranges': 'bytes',
      etag,
      'cache-control': 'private, no-store',
      ...(asset.sha256 ? { 'x-checksum-sha256': asset.sha256 } : {}),
      ...(asset.sha256 && signing ? { 'x-signature-ed25519': signing.sign(`asset:${asset.id}:${asset.sha256}`) } : {}),
    };

    if (req.headers['if-none-match'] === etag && !req.headers.range) {
      res.writeHead(304, baseHeaders);
      res.end();
      return;
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
      let start = startStr ? parseInt(startStr, 10) : 0;
      let end = endStr ? parseInt(endStr, 10) : total - 1;
      if (!startStr && endStr) {
        const suffix = parseInt(endStr, 10);
        start = Math.max(0, total - suffix);
        end = total - 1;
      }
      if (startStr && endStr) end = Math.min(end, total - 1);
      if ((!startStr && !endStr) || start < 0 || end >= total || start > end) {
        res.writeHead(416, { 'content-range': `bytes */${total}` });
        res.end();
        return;
      }
      const chunkLength = end - start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        'content-range': `bytes ${start}-${end}/${total}`,
        'content-length': chunkLength,
      });
      if (req.method === 'HEAD') return res.end();
      createReadStream(resolved, { start, end }).on('error', () => res.destroy()).pipe(res);
      return;
    }

    res.writeHead(200, { ...baseHeaders, 'content-length': total });
    if (req.method === 'HEAD') return res.end();
    createReadStream(resolved).on('error', () => res.destroy()).pipe(res);
  }

  return {
    getPolicy,
    updatePolicy,
    listReleases,
    syncFromGithub,
    warmRelease,
    cacheAssetToServer,
    registerUploadedPackage,
    registerUploadedStream,
    removeCachedAsset,
    pruneCachedPackages,
    resolveForDevice,
    canDownload,
    streamAssetDownload,
  };
}
