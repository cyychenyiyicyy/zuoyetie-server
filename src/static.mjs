import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const MEDIA_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);
const MAX_CACHE_FILE_BYTES = 1024 * 1024;

// H9: Content Security Policy restricting inline event vectors & framing while supporting local SPA assets
const HTML_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function createStaticHandler(rootDir, { spaFallback = null, publicPath = '' } = {}) {
  if (!rootDir || !existsSync(rootDir)) return null;
  const realRoot = realpathSync(rootDir);
  const memCache = new Map();

  function loadCached(filePath, st) {
    const cached = memCache.get(filePath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached;
    }
    const ext = extname(filePath).toLowerCase();
    const contentType = MEDIA_TYPES[ext] || 'application/octet-stream';
    if (st.size <= MAX_CACHE_FILE_BYTES) {
      let raw = readFileSync(filePath);
      if (ext === '.html' && publicPath) {
        raw = Buffer.from(raw.toString('utf8').replace(/(href|src)="\//g, (_, attr) => attr + '="' + publicPath + '/'));
      }
      const etag = '"' + createHash('sha1').update(raw).digest('base64url') + '"';
      const gz = COMPRESSIBLE.has(ext) && raw.length > 512 ? gzipSync(raw, { level: 6 }) : null;
      const entry = { mtimeMs: st.mtimeMs, size: st.size, etag, contentType, raw, gz };
      memCache.set(filePath, entry);
      return entry;
    }
    return {
      mtimeMs: st.mtimeMs,
      size: st.size,
      etag: `"${st.size}-${Math.trunc(st.mtimeMs)}"`,
      contentType,
      raw: null,
      gz: null,
    };
  }

  return function serveStatic(req, res, subPath) {
    let decoded;
    try {
      decoded = decodeURIComponent(subPath);
    } catch {
      return false;
    }
    if (!decoded.startsWith('/') || decoded.includes('\\') || decoded.includes('\0')) return false;
    const parts = decoded.split('/');
    if (parts.some((p) => p.startsWith('.'))) return false;

    const candidate = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    let filePath = null;
    let st = null;
    try {
      const resolved = realpathSync(join(realRoot, candidate));
      if (resolved.startsWith(realRoot + sep) || resolved === realRoot) {
        const s = statSync(resolved);
        if (s.isFile()) {
          filePath = resolved;
          st = s;
        }
      }
    } catch {
      // Fallback for SPA routes
    }

    if (!filePath && spaFallback && !extname(decoded)) {
      try {
        const fallback = realpathSync(join(realRoot, spaFallback));
        if (fallback.startsWith(realRoot + sep)) {
          filePath = fallback;
          st = statSync(fallback);
        }
      } catch {
        return false;
      }
    }

    if (!filePath || !st) return false;

    const entry = loadCached(filePath, st);
    const isHtml = filePath.endsWith('.html');
    const headers = {
      'content-type': entry.contentType,
      etag: entry.etag,
      'cache-control': isHtml || /\.(?:js|css)$/.test(filePath) ? 'no-cache' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(self), geolocation=()',
      ...(isHtml ? { 'content-security-policy': HTML_CSP } : {}),
    };

    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const acceptsGzip = String(req.headers['accept-encoding'] || '').includes('gzip');
    if (entry.raw) {
      const payload = acceptsGzip && entry.gz ? entry.gz : entry.raw;
      if (acceptsGzip && entry.gz) {
        headers['content-encoding'] = 'gzip';
        headers.vary = 'Accept-Encoding';
      }
      headers['content-length'] = payload.length;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') res.end();
      else res.end(payload);
      return true;
    }

    headers['content-length'] = st.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
    return true;
  };
}
