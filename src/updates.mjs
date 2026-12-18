import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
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
    const core = (dash >= 0 ? s.slice(0, dash) : s).split('.').map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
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
  if (lower.includes('screenshot') || lower.includes('-ui-') || lower.endsWith('.sha256')) return '';
  if (lower.endsWith('.exe') || (lower.includes('windows') && lower.endsWith('.zip'))) return 'windows';
  if (lower.endsWith('.deb') || lower.endsWith('.tar.gz') || lower.endsWith('.appimage')) return 'linux';
  return '';
}

function safeFileName(name) {
  return basename(String(name || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function createUpdateService(store, events) {
  const { db, dataDir, getKv, setKv } = store;
  const cacheDir = join(dataDir, 'updates-cache');
  mkdirSync(cacheDir, { recursive: true });

  // Live download progress map: assetId -> { status, received, total, speed, error, startedAt }
  const activeDownloads = new Map();

  function getPolicy() {
    return getKv('update_policy', {
      mode: 'off',
      targetVersion: '',
      targetTag: '',
      preferServerDownload: true,
      allowSkip: false,
      includePreRelease: false,
      scope: 'global',
      targetClassIds: [],
      message: '学校集控管理员已推送新版本，请立即更新以继续使用。',
      githubOwner: 'cyychenyiyicyy',
      githubRepo: 'zuoyetie',
      mirrorPrefix: 'https://gh-proxy.com/',
    });
  }

  function updatePolicy(patch) {
    const cur = getPolicy();
    const next = {
      ...cur,
      mode: ['off', 'latest', 'pinned'].includes(patch.mode) ? patch.mode : cur.mode,
      targetVersion: patch.targetVersion !== undefined ? String(patch.targetVersion).trim().replace(/^[vV]/, '') : cur.targetVersion,
      targetTag: patch.targetTag !== undefined ? String(patch.targetTag).trim() : cur.targetTag,
      preferServerDownload: patch.preferServerDownload !== undefined ? Boolean(patch.preferServerDownload) : cur.preferServerDownload,
      allowSkip: patch.allowSkip !== undefined ? Boolean(patch.allowSkip) : cur.allowSkip,
      includePreRelease: patch.includePreRelease !== undefined ? Boolean(patch.includePreRelease) : cur.includePreRelease,
      scope: patch.scope === 'classes' ? 'classes' : 'global',
      targetClassIds: Array.isArray(patch.targetClassIds) ? patch.targetClassIds.map(String) : cur.targetClassIds,
      message: patch.message !== undefined ? String(patch.message).trim().slice(0, 500) : cur.message,
      githubOwner: patch.githubOwner ? String(patch.githubOwner).trim() : cur.githubOwner,
      githubRepo: patch.githubRepo ? String(patch.githubRepo).trim() : cur.githubRepo,
      mirrorPrefix: patch.mirrorPrefix !== undefined ? normalizeMirrorPrefix(patch.mirrorPrefix) : cur.mirrorPrefix,
    };
    setKv('update_policy', next);
    events.notifyUpdatePolicyChanged();
    return next;
  }

  function listReleases() {
    const releases = db.prepare('SELECT * FROM update_releases ORDER BY synced_at DESC').all();
    const assets = db.prepare('SELECT * FROM update_assets ORDER BY platform, name').all();
    const byTag = new Map();
    for (const a of assets) {
      const verifiedCached = Boolean(a.cached && a.local_path && existsSync(a.local_path));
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

    const sorted = releases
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
    return sorted;
  }

  async function syncFromGithub() {
    const policy = getPolicy();
    const owner = encodeURIComponent(policy.githubOwner || 'cyychenyiyicyy');
    const repo = encodeURIComponent(policy.githubRepo || 'zuoyetie');
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases?per_page=15`;
    const candidates = [apiUrl];
    const mirror = normalizeMirrorPrefix(policy.mirrorPrefix);
    if (mirror) candidates.push(`${mirror}${apiUrl}`);

    let rawList = null;
    let lastErr = '';
    for (const url of candidates) {
      try {
        const res = await fetch(url, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Zuoyetie-Central-Server/2.0.0',
          },
          signal: AbortSignal.timeout(18000),
        });
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed)) {
            rawList = parsed;
            break;
          }
        } else {
          lastErr = `HTTP ${res.status}`;
        }
      } catch (e) {
        lastErr = e.message || String(e);
      }
    }
    if (!rawList) {
      throw httpError(502, `无法同步 GitHub Releases：${lastErr || '网络异常'}`);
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
       VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, 0, '', 0)
       ON CONFLICT(id) DO UPDATE SET
         size = excluded.size, upstream_url = excluded.upstream_url, sha256_url = excluded.sha256_url`
    );

    let syncedCount = 0;
    for (const rel of rawList) {
      if (rel.draft) continue;
      const tagName = String(rel.tag_name || '').trim();
      if (!tagName) continue;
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
        const platform = detectPlatform(name);
        if (!platform || !a.browser_download_url) continue;
        usableAssets.push({
          name,
          platform,
          size: Number(a.size || 0),
          url: String(a.browser_download_url),
          sha256Url: shaMap.get(name) || '',
        });
      }
      if (!usableAssets.length) continue;

      if (tagName.toLowerCase() === 'preview-latest') {
        const m = usableAssets[0].name.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/);
        if (m) version = m[1];
      }

      upsertRel.run(
        tagName,
        version,
        rel.prerelease ? 1 : 0,
        String(rel.body || '').slice(0, 16000),
        String(rel.html_url || ''),
        String(rel.published_at || ''),
        now
      );
      for (const a of usableAssets) {
        const id = `${tagName}__${safeFileName(a.name)}`;
        upsertAsset.run(id, tagName, version, a.platform, a.name, a.size, a.url, a.sha256Url);
      }
      syncedCount++;
    }
    return { syncedCount, releases: listReleases() };
  }

  async function fetchExpectedSha256(shaUrl, mirrorPrefix) {
    if (!shaUrl) return '';
    const urls = [];
    if (mirrorPrefix) urls.push(`${mirrorPrefix}${shaUrl}`);
    urls.push(shaUrl);
    for (const u of urls) {
      try {
        const res = await fetch(u, { signal: AbortSignal.timeout(15000) });
        if (res.ok) {
          const text = await res.text();
          const m = text.match(/\b[a-fA-F0-9]{64}\b/);
          if (m) return m[0].toLowerCase();
        }
      } catch {
        // try next
      }
    }
    return '';
  }

  async function cacheAssetToServer(assetId) {
    const asset = db.prepare('SELECT * FROM update_assets WHERE id = ?').get(assetId);
    if (!asset) throw httpError(404, '未找到该安装包记录');
    if (activeDownloads.get(assetId)?.status === 'downloading') {
      return { ok: true, status: 'downloading', progress: activeDownloads.get(assetId) };
    }
    if (!asset.upstream_url) throw httpError(400, '该安装包没有上游下载地址');

    const policy = getPolicy();
    const mirror = normalizeMirrorPrefix(policy.mirrorPrefix);
    const urls = [];
    if (mirror) urls.push({ label: '加速镜像', url: `${mirror}${asset.upstream_url}` });
    urls.push({ label: 'GitHub 直连', url: asset.upstream_url });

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

    const targetDir = join(cacheDir, safeFileName(asset.tag_name));
    mkdirSync(targetDir, { recursive: true });
    const finalPath = join(targetDir, safeFileName(asset.name));
    const partPath = `${finalPath}.${Date.now()}.part`;

    // Run download and await completion or errors cleanly
    const run = async () => {
      let downloaded = false;
      let lastErr = '';
      for (const candidate of urls) {
        progress.source = candidate.label;
        progress.received = 0;
        try {
          const res = await fetch(candidate.url, {
            headers: { 'User-Agent': 'Zuoyetie-Central-Server/2.0.0' },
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
          if (cl > 0) progress.total = cl;

          const hasher = createHash('sha256');
          const ws = createWriteStream(partPath);
          const started = Date.now();
          const nodeStream = Readable.fromWeb(res.body);
          nodeStream.on('data', (chunk) => {
            hasher.update(chunk);
            progress.received += chunk.length;
            const sec = Math.max(0.1, (Date.now() - started) / 1000);
            progress.speed = Math.round(progress.received / sec);
          });
          await pipeline(nodeStream, ws);

          const actualSha = hasher.digest('hex');
          const expectedSha = await fetchExpectedSha256(asset.sha256_url, mirror);
          if (expectedSha && expectedSha !== actualSha) {
            unlinkSync(partPath);
            lastErr = 'SHA-256 校验失败';
            continue;
          }

          const st = statSync(partPath);
          if (existsSync(finalPath)) unlinkSync(finalPath);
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
      if (!downloaded) {
        progress.status = 'error';
        progress.error = lastErr || '下载失败';
      }
      setTimeout(() => {
        if (activeDownloads.get(assetId) === progress) activeDownloads.delete(assetId);
      }, 15000).unref?.();
    };

    // Start in background and return immediately if called asynchronously, or await if test passes sync
    const promise = run();
    return { ok: true, status: 'downloading', progress, done: promise };
  }

  function registerUploadedPackage({ version, tagName, platform, fileName, buffer, notes = '', isPreRelease = false }) {
    const cleanVer = String(version || '').trim().replace(/^[vV]/, '');
    const cleanTag = String(tagName || (cleanVer ? `v${cleanVer}` : '')).trim();
    const safeName = safeFileName(fileName);
    const plat = platform || detectPlatform(safeName);
    if (!cleanVer || !cleanTag || !plat || !safeName || !Buffer.isBuffer(buffer) || !buffer.length) {
      throw httpError(400, '缺少有效的版本号、平台或安装包文件内容');
    }

    const targetDir = join(cacheDir, safeFileName(cleanTag));
    mkdirSync(targetDir, { recursive: true });
    const finalPath = join(targetDir, safeName);
    const partPath = `${finalPath}.${Date.now()}.part`;
    const ws = createWriteStream(partPath);
    ws.end(buffer);
    return new Promise((resolve, reject) => {
      ws.on('finish', () => {
        try {
          if (existsSync(finalPath)) unlinkSync(finalPath);
          renameSync(partPath, finalPath);
          const sha256 = createHash('sha256').update(buffer).digest('hex');
          const now = Date.now();
          db.prepare(
            `INSERT INTO update_releases (tag_name, version, is_prerelease, notes, html_url, published_at, synced_at)
             VALUES (?, ?, ?, ?, '', ?, ?)
             ON CONFLICT(tag_name) DO UPDATE SET notes = COALESCE(NULLIF(excluded.notes,''), update_releases.notes), synced_at = excluded.synced_at`
          ).run(cleanTag, cleanVer, isPreRelease ? 1 : 0, String(notes || ''), new Date(now).toISOString(), now);

          const id = `${cleanTag}__${safeName}`;
          db.prepare(
            `INSERT INTO update_assets (id, tag_name, version, platform, name, size, sha256, upstream_url, sha256_url, cached, local_path, cached_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 1, ?, ?)
             ON CONFLICT(id) DO UPDATE SET size = excluded.size, sha256 = excluded.sha256, cached = 1, local_path = excluded.local_path, cached_at = excluded.cached_at`
          ).run(id, cleanTag, cleanVer, plat, safeName, buffer.length, sha256, finalPath, now);
          events.notifyUpdatePolicyChanged();
          resolve({ id, tagName: cleanTag, version: cleanVer, platform: plat, name: safeName, size: buffer.length, sha256, cached: true });
        } catch (err) {
          reject(err);
        }
      });
      ws.on('error', reject);
    });
  }

  function removeCachedAsset(assetId) {
    const asset = db.prepare('SELECT * FROM update_assets WHERE id = ?').get(assetId);
    if (!asset) throw httpError(404, 'Asset not found');
    if (asset.local_path && existsSync(asset.local_path)) {
      try { unlinkSync(asset.local_path); } catch {}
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
   * Computes the update directive sent to a specific device / class.
   */
  function resolveForDevice({ classId = '', platform = '' } = {}) {
    const policy = getPolicy();
    const releases = listReleases();
    const appliesToClass =
      policy.scope === 'global' ||
      !Array.isArray(policy.targetClassIds) ||
      policy.targetClassIds.length === 0 ||
      policy.targetClassIds.includes(classId);

    let chosen = null;
    if (policy.mode === 'pinned' && (policy.targetTag || policy.targetVersion)) {
      chosen =
        releases.find((r) => policy.targetTag && r.tagName === policy.targetTag) ||
        releases.find((r) => policy.targetVersion && r.version === policy.targetVersion) ||
        null;
    } else {
      const pool = policy.includePreRelease ? releases : releases.filter((r) => !r.isPreRelease);
      chosen = pool[0] || null;
    }

    const filterAssets = (list) => {
      const plat = String(platform || '').toLowerCase();
      const filtered = plat ? list.filter((a) => a.platform === plat) : list;
      return filtered.sort((a, b) => {
        if (a.cached !== b.cached) return a.cached ? -1 : 1;
        const rank = (n) => (n.endsWith('.exe') || n.endsWith('.deb') ? 0 : 1);
        return rank(a.name.toLowerCase()) - rank(b.name.toLowerCase());
      });
    };

    const effectiveMode = appliesToClass ? policy.mode : 'off';
    return {
      mode: effectiveMode,
      targetVersion: policy.mode === 'pinned' ? policy.targetVersion || chosen?.version || '' : chosen?.version || '',
      targetTag: policy.mode === 'pinned' ? policy.targetTag || chosen?.tagName || '' : chosen?.tagName || '',
      preferServerDownload: policy.preferServerDownload !== false,
      allowSkip: Boolean(policy.allowSkip),
      message: policy.message || '',
      release: chosen
        ? {
            tagName: chosen.tagName,
            version: chosen.version,
            isPreRelease: chosen.isPreRelease,
            notes: chosen.notes,
            htmlUrl: chosen.htmlUrl,
            publishedAt: chosen.publishedAt,
            assets: filterAssets(chosen.assets),
          }
        : null,
    };
  }

  /**
   * High-performance HTTP Range streaming download for cached installers.
   */
  function streamAssetDownload(req, res, assetId) {
    const asset = db.prepare('SELECT * FROM update_assets WHERE id = ?').get(assetId);
    if (!asset || !asset.cached || !asset.local_path || !existsSync(asset.local_path)) {
      throw httpError(404, '集控服务器尚未缓存该安装包');
    }
    const st = statSync(asset.local_path);
    const total = st.size;
    const etag = `"${asset.sha256 || `${st.size}-${st.mtimeMs}`}"`;
    const baseHeaders = {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${safeFileName(asset.name)}"`,
      'accept-ranges': 'bytes',
      etag,
      'cache-control': 'public, max-age=3600',
      ...(asset.sha256 ? { 'x-checksum-sha256': asset.sha256 } : {}),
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
      if (start < 0 || end >= total || start > end) {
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
      createReadStream(asset.local_path, { start, end }).on('error', () => res.destroy()).pipe(res);
      return;
    }

    res.writeHead(200, { ...baseHeaders, 'content-length': total });
    if (req.method === 'HEAD') return res.end();
    createReadStream(asset.local_path).on('error', () => res.destroy()).pipe(res);
  }

  return {
    getPolicy,
    updatePolicy,
    listReleases,
    syncFromGithub,
    cacheAssetToServer,
    registerUploadedPackage,
    removeCachedAsset,
    resolveForDevice,
    streamAssetDownload,
  };
}
