import {createServer} from 'node:http';
import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {createReadStream, existsSync, mkdirSync, realpathSync, statSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join, extname, sep, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const limit = 8 * 1024 * 1024;
const digest = value => createHash('sha256').update(value).digest();
const fail = status => { throw Object.assign(new Error(), {status}); };
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const fields = (obj, allowed) => object(obj) &&
  Object.keys(obj).every(k => allowed.includes(k));
const dayKey = s => /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
const builtins = 'chinese math english physics chemistry biology politics history geography other'.split(' ');

const seatList = v => Array.isArray(v) && v.length <= 200 &&
  v.every(n => Number.isInteger(n) && n >= 1 && n <= 200) &&
  new Set(v).size === v.length;

function check(board) {
  if (!fields(board, ['revision','subjects','archivedSubjects','days','checkin']) ||
      !Array.isArray(board.subjects) || !Array.isArray(board.archivedSubjects) ||
      !object(board.days) || !Number.isSafeInteger(board.revision)) fail(400);
  if (board.checkin !== undefined) {
    const c = board.checkin;
    if (!fields(c, ['seatCount','excludedSeats','days']) ||
        !Number.isInteger(c.seatCount) || c.seatCount < 1 || c.seatCount > 200 ||
        !seatList(c.excludedSeats) || !object(c.days)) fail(400);
    for (const [date, rec] of Object.entries(c.days)) {
      if (!dayKey(date) || !fields(rec, ['leaveSeats','missing']) ||
          !seatList(rec.leaveSeats) || !object(rec.missing)) fail(400);
      for (const [itemId, seats] of Object.entries(rec.missing)) {
        if (typeof itemId !== 'string' || !itemId.trim() || itemId.length > 128 ||
            !seatList(seats)) fail(400);
      }
    }
  }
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

const freeModels = ['glm-4.7-flash','glm-4.5-flash'];
async function glm(req, key) {
  const {messages, response_format} = await json(req,256*1024);
  if(!Array.isArray(messages) || messages.length > 120 || messages.some(m=>
    !['user','assistant','system'].includes(m?.role) || typeof m.content !== 'string')) fail(400);
  for(const model of freeModels){
    try {
      const res=await fetch('https://open.bigmodel.cn/api/paas/v4/chat/completions',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(38000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({model,messages:messages.map(({role,content})=>({role,content})),
          thinking:{type:'disabled'},stream:false,max_tokens:4096,
          response_format:response_format?.type==='json_object'?{type:'json_object'}:undefined})
      });
      if(!res.ok){await res.body?.cancel();continue;}
      const out=await res.json();
      if(typeof out?.choices?.[0]?.message?.content==='string' && out.choices[0].message.content.trim())return out;
    } catch { /* The next free endpoint is the only fallback. */ }
  }
  fail(502);
}

const media={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript',
  '.css':'text/css','.wasm':'application/wasm','.json':'application/json','.webmanifest':'application/manifest+json; charset=utf-8',
  '.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.ttf':'font/ttf','.otf':'font/otf','.woff2':'font/woff2','.ico':'image/x-icon'};
function serve(req,res,root) {
  const raw=req.url.split('?')[0];
  let path;
  try{path=decodeURIComponent(raw);}catch{fail(400);}
  if(path==='/' && !root)fail(404);
  if(!root||!path.startsWith('/')||path.includes('\\')||path.includes('\0')||
    path.split('/').some(part=>part.startsWith('.')))fail(404);
  let file,st;
  try{
    file=realpathSync(join(root,path==='/'?'index.html':path));
    st=statSync(file);
  }catch{fail(404);}
  if(!file.startsWith(root+sep)||!st.isFile())fail(404);
  res.writeHead(200,{'content-type':media[extname(file)]||'application/octet-stream',
    'content-length':st.size,'cache-control':'no-cache','x-content-type-options':'nosniff',
    'x-frame-options':'DENY','referrer-policy':'no-referrer',
    'permissions-policy':'camera=(), microphone=(self), geolocation=()'});
  if(req.method==='HEAD')return res.end();
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}

async function proxy(req, env, audio) {
  if(!audio && env.GLM_KEY)return glm(req,env.GLM_KEY);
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
  if(!/^(?:\d{6}|[!-~]{16,256})$/.test(code??''))throw new Error('Use six digits or 16-256 random ASCII characters');
  const defaultWeb=join(dirname(fileURLToPath(import.meta.url)),'web');
  const root=env.WEB_ROOT ? realpathSync(env.WEB_ROOT)
    : (env.WEB_ROOT===undefined && existsSync(join(defaultWeb,'index.html')) ? realpathSync(defaultWeb) : null);
  const isPublic=env.PUBLIC_READ==='1';
  const waiters=new Set();
  const failures=new Map();
  let attemptStart=0,total=0;
  function authorize(req,valid){
    const now=Date.now();
    if(now-attemptStart>=600000){attemptStart=now;total=0;failures.clear();}
    const addr=(env.TRUST_LOCAL_PROXY==='1' && ['::1','127.0.0.1'].includes(req.socket.remoteAddress)
      && req.headers['x-real-ip']) || req.socket.remoteAddress;
    if(total>=80 || (failures.get(addr)||0)>=6) fail(429);
    if(!valid){total++;failures.set(addr,(failures.get(addr)||0)+1);fail(401);}
  }
  const dir = env.DATA_DIR || './data';
  mkdirSync(dir,{recursive:true});
  const keyFile=join(dir,'ai-signing.key');
  if(!existsSync(keyFile))writeFileSync(keyFile,randomBytes(32),{mode:0o600,flag:'wx'});
  const token=createHmac('sha256',readFileSync(keyFile)).update('ai:'+code).digest('hex');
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
    for(const wake of [...waiters])wake();
  }
  return createServer(async (req,res) => {
    const send = (status, value) => {
      res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      res.end(JSON.stringify(value));
    };
    try {
      const route = req.method + ' ' + req.url;
      if (route === 'GET /health') return send(200,{ok:true,version:'1.1.0',publicRead:isPublic,asrModel:env.ASR_MODEL,llmModel:env.GLM_KEY?freeModels[0]:env.LLM_MODEL});
      if ((req.method==='GET'||req.method==='HEAD') && !req.url.startsWith('/v1/'))return serve(req,res,root);
      if (route==='GET /v1/public') {
        if(!isPublic)fail(403);
        return send(200,current);
      }
      if (route.startsWith('GET /v1/changes?')) {
        if(!isPublic)fail(404);
        const after=new URL(req.url,'http://localhost').searchParams.get('after');
        if(after!==String(current.revision))return send(200,{revision:current.revision});
        if(waiters.size>=512)fail(503);
        const release=()=>{clearTimeout(timer);waiters.delete(wake);};
        const wake=()=>{release();if(!res.destroyed)send(200,{revision:current.revision});};
        const timer=setTimeout(wake,22000);
        res.once('close',release);
        waiters.add(wake);
        return;
      }
      if (route === 'POST /v1/activate') {
        const data = await json(req, 4096);
        authorize(req,typeof data?.code==='string' && timingSafeEqual(digest(data.code),digest(code)));
        return send(200,{token});
      }
      if(!req.headers.authorization)fail(401);
      const auth = digest(req.headers.authorization);
      const full = timingSafeEqual(auth,digest('Bearer '+code));
      authorize(req,full || timingSafeEqual(auth,digest('Bearer '+token)));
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
