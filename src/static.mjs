import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';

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
  '.zytheme': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.wasm', '.otf', '.ttf', '.txt', '.zytheme']);
const MAX_CACHE_FILE_BYTES = 24 * 1024 * 1024;

// H9: Strict CSP for Admin Console, plus WASM-ready CSP for Flutter Web unified app
const HTML_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export const FLUTTER_WEB_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'";

export function createStaticHandler(rootDir, { spaFallback = null, publicPath = '', csp = HTML_CSP, allowSameOriginFrame = false } = {}) {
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
      const shouldCompress = COMPRESSIBLE.has(ext) && raw.length > 512;
      const gz = shouldCompress ? gzipSync(raw, { level: 6 }) : null;
      const br = shouldCompress && raw.length <= 16 * 1024 * 1024
        ? brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
        : null;
      const entry = { mtimeMs: st.mtimeMs, size: st.size, etag, contentType, raw, gz, br };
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
      br: null,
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
    const normSub = decoded.replace(/\\/g, '/');
    const isImmutable = /\.(?:wasm|otf|ttf|woff2|png|webp|ico)$/.test(filePath) ||
      normSub.startsWith('/canvaskit/') || normSub.startsWith('/fonts/');
    const headers = {
      'content-type': entry.contentType,
      etag: entry.etag,
      'cache-control': isHtml || /flutter_bootstrap\.js$|main\.dart\.js$|\.(?:js|css)$/.test(filePath)
        ? 'no-cache'
        : isImmutable
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
      'x-frame-options': allowSameOriginFrame ? 'SAMEORIGIN' : 'DENY',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(self), geolocation=()',
      ...(isHtml ? { 'content-security-policy': csp } : {}),
    };

    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const acceptEnc = String(req.headers['accept-encoding'] || '');
    const acceptsBr = acceptEnc.includes('br');
    const acceptsGzip = acceptEnc.includes('gzip');
    if (entry.raw) {
      let payload = entry.raw;
      if (acceptsBr && entry.br && entry.br.length < entry.raw.length) {
        payload = entry.br;
        headers['content-encoding'] = 'br';
        headers.vary = 'Accept-Encoding';
      } else if (acceptsGzip && entry.gz && entry.gz.length < entry.raw.length) {
        payload = entry.gz;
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
