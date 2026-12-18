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

export function createAiProxyService(store, env = {}) {
  const { db, getKv } = store;

  function getEffectiveConfig() {
    const cfg = getKv('ai_config', {}) || {};
    const glmKey = cfg.glmKey || env.GLM_KEY || '';
    const useGlmFree = Boolean(cfg.useGlmFree ? glmKey : env.GLM_KEY && !cfg.llmProviders?.length);

    const llmProviders = Array.isArray(cfg.llmProviders) && cfg.llmProviders.length
      ? cfg.llmProviders.filter((p) => p && p.enabled !== false && p.baseUrl && p.apiKey && p.model)
      : env.LLM_URL && env.LLM_KEY && env.LLM_MODEL
        ? [{ id: 'env-llm', name: 'Env LLM', baseUrl: env.LLM_URL, exactUrl: true, apiKey: env.LLM_KEY, model: env.LLM_MODEL, session: env.LLM_SESSION || '' }]
        : [];

    const asrProviders = Array.isArray(cfg.asrProviders) && cfg.asrProviders.length
      ? cfg.asrProviders.filter((p) => p && p.enabled !== false && p.baseUrl && p.apiKey && p.model)
      : env.ASR_URL && env.ASR_KEY && env.ASR_MODEL
        ? [{ id: 'env-asr', name: 'Env ASR', baseUrl: env.ASR_URL, exactUrl: true, apiKey: env.ASR_KEY, model: env.ASR_MODEL, format: env.ASR_FORMAT || 'openai' }]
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
      dailyQuotaPerClass: Number(cfg.dailyQuotaPerClass || 0),
      allowAiLab: cfg.allowAiLab !== false,
      allowVoiceAi: cfg.allowVoiceAi !== false,
    };
  }

  function checkDailyQuota(classId, quota) {
    if (!quota || quota <= 0 || !classId) return;
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const row = db
      .prepare('SELECT COUNT(*) AS cnt FROM ai_usage_logs WHERE class_id = ? AND created_at >= ?')
      .get(classId, dayStart.getTime());
    if ((row?.cnt || 0) >= quota) {
      throw httpError(429, '班级今日 AI 调用额度已达上限');
    }
  }

  function recordUsage({ deviceId = '', classId = '', kind, provider = '', model = '', ok = true, latencyMs = 0 }) {
    try {
      db.prepare(
        'INSERT INTO ai_usage_logs (device_id, class_id, kind, provider, model, ok, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(deviceId, classId, kind, provider, model, ok ? 1 : 0, Math.round(latencyMs), Date.now());
    } catch {
      // Never fail user requests due to telemetry insert error
    }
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
            max_tokens: 4096,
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
    recordUsage({ ...meta, kind: 'llm', provider: 'glm-free', model: FREE_GLM_MODELS[0], ok: false, latencyMs: Date.now() - start });
    throw httpError(502, 'GLM free models unavailable');
  }

  async function proxyChat(input, meta = {}) {
    const cfg = getEffectiveConfig();
    if (!cfg.enabled || !cfg.llmReady) throw httpError(503, 'AI chat service not configured');
    checkDailyQuota(meta.classId, cfg.dailyQuotaPerClass);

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
            response_format: input.response_format,
            stream: false,
          }),
        });
        if (!res.ok) {
          await res.body?.cancel();
          continue;
        }
        const out = await res.json();
        recordUsage({ ...meta, kind: 'llm', provider: provider.name || provider.id, model: provider.model, ok: true, latencyMs: Date.now() - start });
        return out;
      } catch {
        // Try next provider in failover order
      }
    }
    recordUsage({ ...meta, kind: 'llm', provider: cfg.llmProviders[0]?.name || '', model: cfg.llmProviders[0]?.model || '', ok: false, latencyMs: Date.now() - start });
    throw httpError(502, 'All upstream LLM providers failed');
  }

  async function proxyAudio(rawBytes, contentType, meta = {}) {
    const cfg = getEffectiveConfig();
    if (!cfg.enabled || !cfg.asrReady) throw httpError(503, 'AI ASR service not configured');
    if (rawBytes.length > MAX_AUDIO_BYTES) throw httpError(413, 'Audio exceeds limit');
    checkDailyQuota(meta.classId, cfg.dailyQuotaPerClass);

    let file;
    try {
      const formData = await new Response(rawBytes, { headers: { 'content-type': contentType || '' } }).formData();
      file = formData.get('file');
    } catch {
      throw httpError(400, 'Invalid multipart audio payload');
    }
    if (!(file instanceof Blob) || file.size > 8 * 1024 * 1024) throw httpError(400, 'Invalid audio file');

    const start = Date.now();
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
        recordUsage({ ...meta, kind: 'asr', provider: provider.name || provider.id, model: provider.model, ok: true, latencyMs: Date.now() - start });
        return out;
      } catch {
        // Failover to next ASR provider
      }
    }
    recordUsage({ ...meta, kind: 'asr', provider: cfg.asrProviders[0]?.name || '', model: cfg.asrProviders[0]?.model || '', ok: false, latencyMs: Date.now() - start });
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
    proxyChat,
    proxyAudio,
    getUsageStats,
  };
}
