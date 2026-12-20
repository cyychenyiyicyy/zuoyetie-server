import { resolveEffectivePolicy } from './policy.mjs';
import { shanghaiDayStartMs } from './db.mjs';

const FREE_GLM_MODELS = ['glm-4.7-flash', 'glm-4.5-flash'];
const MAX_AUDIO_BYTES = 8 * 1024 * 1024 + 65536;

function httpError(status, message = 'AI request failed') {
  return Object.assign(new Error(message), { status });
}

function resolveChatUrl(rawBase, exactUrl = false) {
  const clean = String(rawBase || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (exactUrl) return clean;
  if (clean.endsWith('/chat/completions')) return clean;
  if (/\/v\d+(?:beta)?$/.test(clean)) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function resolveAsrUrl(rawBase, endpointPath = '', exactUrl = false) {
  const clean = String(rawBase || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (exactUrl) return clean;
  const ep = String(endpointPath || '').trim();
  if (ep) {
    if (ep.startsWith('http://') || ep.startsWith('https://')) return ep;
    const norm = ep.startsWith('/') ? ep : `/${ep}`;
    return `${clean}${norm}`;
  }
  if (clean.endsWith('/audio/transcriptions') || clean.endsWith('/speech_to_text') || clean.endsWith('/asr')) {
    return clean;
  }
  if (/\/v\d+(?:beta)?$/.test(clean)) return `${clean}/audio/transcriptions`;
  return `${clean}/v1/audio/transcriptions`;
}

function maskKeyTail(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.length > 4 ? `••••${s.slice(-4)}` : '••••';
}

export function createAiProxyService(store, env = {}) {
  const { db, getKv } = store;

  // H4: Per-device and per-class sliding-window rate limits to prevent one classroom burning the school quota
  const minuteBuckets = new Map(); // key -> timestamps[]

  function checkRateLimit(meta = {}, cfg) {
    const maxPerDevice = Number(cfg.maxPerDevicePerMin || 20);
    const maxPerClass = Number(cfg.maxPerClassPerMin || 45);
    const now = Date.now();
    const cutoff = now - 60 * 1000;

    const hit = (bucketKey, limit, label) => {
      if (!bucketKey || limit <= 0) return;
      const arr = (minuteBuckets.get(bucketKey) || []).filter((t) => t > cutoff);
      if (arr.length >= limit) {
        throw httpError(429, `${label}调用过于频繁，请 1 分钟后再试`);
      }
      arr.push(now);
      minuteBuckets.set(bucketKey, arr);
    };

    if (meta.deviceId && meta.deviceId !== 'admin-test') {
      hit(`dev:${meta.deviceId}`, maxPerDevice, '当前设备 AI ');
    }
    if (meta.classId) {
      hit(`cls:${meta.classId}`, maxPerClass, '当前班级 AI ');
    }

    if (minuteBuckets.size > 2048) {
      for (const [k, arr] of minuteBuckets.entries()) {
        const kept = arr.filter((t) => t > cutoff);
        if (kept.length === 0) minuteBuckets.delete(k);
        else minuteBuckets.set(k, kept);
      }
    }
  }

  function getEffectiveConfig() {
    const cfg = getKv('ai_config', {}) || {};
    const glmKey = cfg.glmKey || env.GLM_KEY || '';
    const useGlmFree = Boolean(cfg.useGlmFree ? glmKey : env.GLM_KEY && !cfg.llmProviders?.length);

    const llmProviders =
      Array.isArray(cfg.llmProviders) && cfg.llmProviders.length
        ? cfg.llmProviders.filter((p) => p && p.enabled !== false && p.baseUrl && p.apiKey && p.model)
        : env.LLM_URL && env.LLM_KEY && env.LLM_MODEL
          ? [
              {
                id: 'env-llm',
                name: 'Env LLM',
                baseUrl: env.LLM_URL,
                exactUrl: true,
                apiKey: env.LLM_KEY,
                model: env.LLM_MODEL,
                session: env.LLM_SESSION || '',
              },
            ]
          : [];

    const asrProviders =
      Array.isArray(cfg.asrProviders) && cfg.asrProviders.length
        ? cfg.asrProviders.filter((p) => p && p.enabled !== false && p.baseUrl && p.apiKey && p.model)
        : env.ASR_URL && env.ASR_KEY && env.ASR_MODEL
          ? [
              {
                id: 'env-asr',
                name: 'Env ASR',
                baseUrl: env.ASR_URL,
                exactUrl: true,
                apiKey: env.ASR_KEY,
                model: env.ASR_MODEL,
                format: env.ASR_FORMAT || 'openai',
              },
            ]
          : [];

    const llmReady = Boolean((useGlmFree && glmKey) || llmProviders.length);
    const asrReady = Boolean(asrProviders.length);
    const enabled = cfg.enabled === undefined ? llmReady || asrReady : Boolean(cfg.enabled);

    return {
      enabled,
      glmKey,
      useGlmFree: Boolean(useGlmFree && glmKey),
      llmProviders,
      asrProviders,
      llmReady: enabled && llmReady,
      asrReady: enabled && asrReady,
      llmModel: useGlmFree && glmKey ? FREE_GLM_MODELS[0] : llmProviders[0]?.model || env.LLM_MODEL || '',
      asrModel: asrProviders[0]?.model || env.ASR_MODEL || '',
      dailyQuotaPerClass:
        cfg.dailyQuotaPerClass === undefined || cfg.dailyQuotaPerClass === null || cfg.dailyQuotaPerClass === ''
          ? null
          : Math.max(0, Number(cfg.dailyQuotaPerClass)),
      maxPerDevicePerMin: Number(cfg.maxPerDevicePerMin || 20),
      maxPerClassPerMin: Number(cfg.maxPerClassPerMin || 45),
      allowAiLab: cfg.allowAiLab !== false,
      allowVoiceAi: cfg.allowVoiceAi !== false,
    };
  }

  /**
   * H4: Strict key redaction — NEVER returns plaintext `glmKey`, `apiKey`, or `session` to Admin UI!
   */
  function getAdminSafeConfig() {
    const cfg = getKv('ai_config', {}) || {};
    const eff = getEffectiveConfig();
    const stripProvider = (p) => ({
      id: p.id,
      name: p.name || '',
      baseUrl: p.baseUrl || '',
      model: p.model || '',
      endpointPath: p.endpointPath || '',
      format: p.format || 'openai',
      enabled: p.enabled !== false,
      hasApiKey: Boolean(p.apiKey),
      apiKeyMasked: maskKeyTail(p.apiKey),
      hasSession: Boolean(p.session),
    });

    return {
      enabled: cfg.enabled !== false,
      useGlmFree: Boolean(cfg.useGlmFree),
      hasGlmKey: Boolean(cfg.glmKey),
      glmKeyMasked: maskKeyTail(cfg.glmKey),
      dailyQuotaPerClass: eff.dailyQuotaPerClass,
      maxPerDevicePerMin: Number(cfg.maxPerDevicePerMin || 20),
      maxPerClassPerMin: Number(cfg.maxPerClassPerMin || 45),
      allowAiLab: cfg.allowAiLab !== false,
      allowVoiceAi: cfg.allowVoiceAi !== false,
      llmProviders: (Array.isArray(cfg.llmProviders) ? cfg.llmProviders : []).map(stripProvider),
      asrProviders: (Array.isArray(cfg.asrProviders) ? cfg.asrProviders : []).map(stripProvider),
      effective: {
        enabled: eff.enabled,
        llmReady: eff.llmReady,
        asrReady: eff.asrReady,
        llmModel: eff.llmModel,
        asrModel: eff.asrModel,
      },
    };
  }

  function authorize(meta, cfg, voice = false) {
    if (meta.deviceId === 'admin-test') return;
    if (!meta.classId || !db.prepare('SELECT 1 FROM classes WHERE id=? AND archived=0').get(meta.classId)) {
      throw httpError(403, 'AI 服务需要已分班设备');
    }
    const {policy} = resolveEffectivePolicy(db, meta);
    if (!cfg.enabled || !cfg.allowAiLab || policy.allowAiLab === false ||
        (voice && (!cfg.allowVoiceAi || policy.allowVoiceAi === false))) throw httpError(403, '管理员已关闭此 AI 服务');
  }

  function reserve(meta, cfg, kind) {
    checkRateLimit(meta, cfg);
    checkDailyQuota(meta.classId, cfg.dailyQuotaPerClass);
    // Reserve synchronously before any upstream await, including provider fallback.
    const row = db.prepare("INSERT INTO ai_usage_logs (device_id,class_id,kind,provider,model,ok,latency_ms,created_at) VALUES (?,?,?,'','',0,0,?)")
      .run(meta.deviceId || '', meta.classId || '', kind, Date.now());
    return {...meta, usageId: row.lastInsertRowid};
  }

  function checkDailyQuota(classId, quota) {
    if (quota === null || quota === undefined || !classId) return;
    if (quota === 0) {
      throw httpError(429, '管理员已将本班每日 AI 调用配额设为 0');
    }
    if (quota < 0) return;
    // M21: Use Asia/Shanghai midnight instead of container UTC midnight
    const dayStart = shanghaiDayStartMs();
    const row = db
      .prepare('SELECT COUNT(*) AS cnt FROM ai_usage_logs WHERE class_id = ? AND created_at >= ?')
      .get(classId, dayStart);
    if ((row?.cnt || 0) >= quota) {
      throw httpError(429, '班级今日 AI 调用额度已达上限（北京时间次日 00:00 重置）');
    }
  }

  function recordUsage({ usageId, provider = '', model = '', ok = true, latencyMs = 0 }) {
    db.prepare('UPDATE ai_usage_logs SET provider=?, model=?, ok=?, latency_ms=? WHERE id=?')
      .run(provider, model, ok ? 1 : 0, Math.round(latencyMs), usageId);
  }

  async function callGlmFree(input, glmKey, meta) {
    const { messages, response_format } = input;
    if (
      !Array.isArray(messages) ||
      messages.length > 120 ||
      messages.some((m) => !['user', 'assistant', 'system'].includes(m?.role) || typeof m.content !== 'string')
    ) {
      throw httpError(400, 'Invalid chat messages');
    }
    const start = Date.now();
    for (const model of FREE_GLM_MODELS) {
      try {
        const res = await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(38000),
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + glmKey },
          body: JSON.stringify({
            model,
            messages: messages.map(({ role, content }) => ({ role, content })),
            thinking: { type: 'disabled' },
            stream: false,
            max_tokens: input.max_tokens,
            response_format: response_format?.type === 'json_object' ? { type: 'json_object' } : undefined,
          }),
        });
        if (!res.ok) {
          await res.body?.cancel();
          continue;
        }
        const out = await res.json();
        if (typeof out?.choices?.[0]?.message?.content === 'string' && out.choices[0].message.content.trim()) {
          recordUsage({ ...meta, kind: 'llm', provider: 'glm-free', model, ok: true, latencyMs: Date.now() - start });
          return out;
        }
      } catch {
        // Fallback to next free GLM model
      }
    }
    recordUsage({
      ...meta,
      kind: 'llm',
      provider: 'glm-free',
      model: FREE_GLM_MODELS[0],
      ok: false,
      latencyMs: Date.now() - start,
    });
    throw httpError(502, 'GLM free models unavailable');
  }

  async function proxyChat(input, meta = {}) {
    const cfg = getEffectiveConfig();
    authorize(meta, cfg);
    if (!cfg.enabled || !cfg.llmReady) throw httpError(503, 'AI chat service not configured');
    if (!Array.isArray(input?.messages) || !input.messages.length || input.messages.length > 120 ||
        input.messages.some(m => !['user','assistant','system'].includes(m?.role) || typeof m.content !== 'string') ||
        input.messages.reduce((n,m)=>n+m.content.length,0) > 64000) throw httpError(400, 'Invalid messages');
    input = {
      messages: input.messages.map(({role,content}) => ({role,content})),
      max_tokens: Number.isInteger(input.max_tokens) ? Math.min(4096, Math.max(1,input.max_tokens)) : 4096,
      temperature: Number.isFinite(input.temperature) ? Math.min(2, Math.max(0,input.temperature)) : undefined,
      response_format: input.response_format?.type === 'json_object' ? {type:'json_object'} : undefined,
    };
    meta = reserve(meta, cfg, 'llm');
    if (cfg.useGlmFree) {
      return callGlmFree(input, cfg.glmKey, meta);
    }

    if (!Array.isArray(input?.messages)) throw httpError(400, 'Invalid messages');
    const start = Date.now();
    for (const provider of cfg.llmProviders) {
      const endpoint = resolveChatUrl(provider.baseUrl, Boolean(provider.exactUrl));
      if (!endpoint) continue;
      const headers = {
        Authorization: 'Bearer ' + provider.apiKey,
        'Content-Type': 'application/json',
      };
      try {
        if (provider.session && new URL(endpoint).hostname === 'opencode.ai') {
          headers['x-opencode-session'] = provider.session;
        }
      } catch {
        // ignore URL parse error
      }
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            messages: input.messages,
            model: provider.model,
            temperature: input.temperature,
            max_tokens: input.max_tokens,
            response_format: input.response_format,
            stream: false,
          }),
        });
        if (!res.ok) {
          await res.body?.cancel();
          continue;
        }
        const out = await res.json();
        recordUsage({
          ...meta,
          kind: 'llm',
          provider: provider.name || provider.id,
          model: provider.model,
          ok: true,
          latencyMs: Date.now() - start,
        });
        return out;
      } catch {
        // Try next provider in failover order
      }
    }
    recordUsage({
      ...meta,
      kind: 'llm',
      provider: cfg.llmProviders[0]?.name || '',
      model: cfg.llmProviders[0]?.model || '',
      ok: false,
      latencyMs: Date.now() - start,
    });
    throw httpError(502, 'All upstream LLM providers failed');
  }

  async function proxyAudio(rawBytes, contentType, meta = {}) {
    const cfg = getEffectiveConfig();
    authorize(meta, cfg, true);
    if (!cfg.enabled || !cfg.asrReady) throw httpError(503, 'AI ASR service not configured');
    if (rawBytes.length > MAX_AUDIO_BYTES) throw httpError(413, 'Audio exceeds limit');
    let file;
    try {
      const formData = await new Response(rawBytes, { headers: { 'content-type': contentType || '' } }).formData();
      file = formData.get('file');
    } catch {
      throw httpError(400, 'Invalid multipart audio payload');
    }
    if (!(file instanceof Blob) || file.size > 8 * 1024 * 1024) throw httpError(400, 'Invalid audio file');

    const start = Date.now();
    meta = reserve(meta, cfg, 'asr');
    for (const provider of cfg.asrProviders) {
      const endpoint = resolveAsrUrl(provider.baseUrl, provider.endpointPath, Boolean(provider.exactUrl));
      if (!endpoint) continue;
      const body = new FormData();
      body.set('file', file, 'voice.wav');
      if (provider.format !== 'deepseek') {
        body.set('model', provider.model);
      }
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + provider.apiKey },
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(90000),
        });
        if (!res.ok) {
          await res.body?.cancel();
          continue;
        }
        const out = await res.json();
        recordUsage({
          ...meta,
          kind: 'asr',
          provider: provider.name || provider.id,
          model: provider.model,
          ok: true,
          latencyMs: Date.now() - start,
        });
        return out;
      } catch {
        // Failover to next ASR provider
      }
    }
    recordUsage({
      ...meta,
      kind: 'asr',
      provider: cfg.asrProviders[0]?.name || '',
      model: cfg.asrProviders[0]?.model || '',
      ok: false,
      latencyMs: Date.now() - start,
    });
    throw httpError(502, 'All upstream ASR providers failed');
  }

  function getUsageStats(days = 7) {
    const since = Date.now() - days * 24 * 3600 * 1000;
    const summary = db
      .prepare(
        `SELECT kind, COUNT(*) AS total, SUM(ok) AS succeeded, ROUND(AVG(latency_ms)) AS avg_ms
         FROM ai_usage_logs WHERE created_at >= ? GROUP BY kind`
      )
      .all(since);
    const byClass = db
      .prepare(
        `SELECT l.class_id, COALESCE(c.name, l.class_id, '未分班') AS class_name,
                COUNT(*) AS total, SUM(l.ok) AS succeeded
         FROM ai_usage_logs l
         LEFT JOIN classes c ON c.id = l.class_id
         WHERE l.created_at >= ?
         GROUP BY l.class_id
         ORDER BY total DESC LIMIT 20`
      )
      .all(since);
    return { days, summary, byClass };
  }

  return {
    getEffectiveConfig,
    getAdminSafeConfig,
    proxyChat,
    proxyAudio,
    getUsageStats,
  };
}
