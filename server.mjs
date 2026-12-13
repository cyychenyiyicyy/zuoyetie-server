import {createServer} from 'node:http';
import {createHash, timingSafeEqual} from 'node:crypto';
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const limit = 8 * 1024 * 1024;
const digest = value => createHash('sha256').update(value).digest();
const fail = status => { throw Object.assign(new Error(), {status}); };
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const fields = (obj, allowed) => object(obj) &&
  Object.keys(obj).every(k => allowed.includes(k));
const dayKey = s => /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const builtins = 'chinese math english physics chemistry biology politics history geography other'.split(' ');

function check(board) {
  if (!fields(board, ['revision','subjects','archivedSubjects','days']) ||
      !Array.isArray(board.subjects) || !Array.isArray(board.archivedSubjects) ||
      !object(board.days) || !Number.isSafeInteger(board.revision)) fail(400);
  const ids = new Set(builtins);
  for (const p of board.subjects) {
    if (!fields(p,['id','name','short','icon','color']) || typeof p.id !== 'string' ||
        (!ids.has(p.id) && !/^custom-[a-z0-9-]{1,60}$/.test(p.id)) ||
        typeof p.name !== 'string' || !p.name.trim() || [...p.name].length > 12 ||
        typeof p.short !== 'string' || p.short.length > 16 ||
        !Number.isInteger(p.icon) || !Number.isInteger(p.color)) fail(400);
    ids.add(p.id);
  }
  if (board.archivedSubjects.some(id => !ids.has(id))) fail(400);
  for (const [date, day] of Object.entries(board.days)) {
    if (!dayKey(date) || !object(day)) fail(400);
    for (const [id, list] of Object.entries(day)) {
      if (!ids.has(id) || !Array.isArray(list)) fail(400);
      const seen = new Set();
      for (const item of list) {
        if (!fields(item,['id','book','detail','due','note','lessonTitle','ts','manual','source']) ||
            typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id) ||
            !Number.isSafeInteger(item.ts) || typeof item.book !== 'string' || !item.book.trim() ||
            Object.entries(item).some(([k,v]) => k === 'ts' ? false : k === 'manual'
              ? typeof v !== 'boolean' : typeof v !== 'string' || v.length > 8192)) fail(400);
        seen.add(item.id);
      }
    }
  }
}

async function read(req, max = limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > max) fail(413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json(req, max) {
  const bytes = await read(req, max);
  try { return JSON.parse(bytes); } catch { fail(400); }
}

async function proxy(req, env, audio) {
  const key = audio ? 'ASR' : 'LLM';
  const url = env[key + '_URL'], token = env[key + '_KEY'], model = env[key + '_MODEL'];
  if (!url || !token || !model) fail(503);
  const headers = {Authorization:'Bearer ' + token};
  let body;
  if (audio) {
    const bytes = await read(req, limit + 65536);
    const data = await new Response(bytes, {headers:{'content-type':req.headers['content-type']}}).formData();
    const file = data.get('file');
    if (!(file instanceof Blob) || file.size > limit) fail(400);
    body = new FormData();
    body.set('file', file, 'voice.wav');
    if (env.ASR_FORMAT !== 'deepseek') body.set('model', model);
  } else {
    const input = await json(req, 256 * 1024);
    if (!Array.isArray(input?.messages)) fail(400);
    if (env.LLM_SESSION && new URL(url).hostname === 'opencode.ai') {
      headers['x-opencode-session'] = env.LLM_SESSION;
    }
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({messages:input.messages, model, temperature:input.temperature,
      response_format:input.response_format, stream:false});
  }
  const result = await fetch(url, {method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(90000)});
  if (!result.ok) fail(502);
  return result.json();
}

export function createApp(env) {
  const code = env.AUTH_CODE;
  if (!/^[!-~]{16,256}$/.test(code ?? '')) throw new Error('Set AUTH_CODE to a long random ASCII string');
  const token = digest('ai:' + code).toString('hex');
  const dir = env.DATA_DIR || './data';
  mkdirSync(dir,{recursive:true});
  const file = join(dir, 'homework.json');
  let current = {revision:0, subjects:[], archivedSubjects:[], days:{}};
  try { current = JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  check(current);
  function commit(next) {
    check(next);
    next.revision = current.revision + 1;
    const payload = JSON.stringify(next);
    if (Buffer.byteLength(payload) > limit) fail(413);
    writeFileSync(file+'.tmp', payload, {flush:true,mode:0o600});
    renameSync(file+'.tmp', file);
    current = next;
  }
  return createServer(async (req,res) => {
    const send = (status, value) => {
      res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      res.end(JSON.stringify(value));
    };
    try {
      const route = req.method + ' ' + req.url;
      if (route === 'GET /health') return send(200, {ok:true,version:'1.0.0',asrModel:env.ASR_MODEL,llmModel:env.LLM_MODEL});
      if (route === 'POST /v1/activate') {
        const data = await json(req, 4096);
        if (typeof data?.code !== 'string' || !timingSafeEqual(digest(data.code), digest(code))) fail(401);
        return send(200,{token});
      }
      const auth = digest(req.headers.authorization || '');
      const full = timingSafeEqual(auth,digest('Bearer '+code));
      if (!full && !timingSafeEqual(auth,digest('Bearer '+token))) fail(401);
      if (route === 'GET /v1/activation') return send(200,{ok:true});
      if (['POST /v1/chat/completions','POST /v1/audio/transcriptions','POST /v1/speech_to_text'].includes(route)) {
        return send(200,await proxy(req,env,!route.endsWith('completions')));
      }
      if (!full) fail(403);
      if (route === 'GET /v1/homework') return send(200,current);
      // No await between reading the current revision and committing its replacement.
      if (route === 'PUT /v1/homework') {
        const next = await json(req);
        if (next?.revision !== current.revision) fail(409);
        commit(next);
        return send(200,current);
      }
      if (route === 'POST /v1/items') {
        const {date,subject,item} = await json(req,65536) || {};
        if (typeof date !== 'string' || !dayKey(date) || typeof subject !== 'string' ||
            ![...builtins,...current.subjects.map(p=>p.id)].includes(subject) || !object(item)) fail(400);
        const next = structuredClone(current);
        const list = (next.days[date] ??= {})[subject] ??= [];
        const same = list.find(v=>v.id === item.id);
        if (same && JSON.stringify(same) !== JSON.stringify(item)) fail(409);
        if (!same) { list.push(item); commit(next); }
        return send(200,current);
      }
      fail(404);
    } catch (e) { send(e.status || 500,{error:'Request failed'}); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp(process.env).listen(Number(process.env.PORT || 8080),process.env.HOST || '127.0.0.1');
}
