import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createApp} from './server.mjs';

test('auth, mobile append, desktop CAS, invalid writes, restart', async t=>{
  const code = randomBytes(24).toString('hex');
  const env = {AUTH_CODE:code, DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-'))};
  const start = async () => {
    const server = createApp(env).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    return 'http://127.0.0.1:'+server.address().port;
  };
  let url = await start();
  const call = (method, route, data, credential=code) =>
    fetch(url+'/v1/'+route,{method,headers:{Authorization:'Bearer '+credential}, body:JSON.stringify(data)});
  const get = async ()=>(await call('GET','homework')).json();
  assert.throws(()=>createApp({}));
  assert.equal((await call('GET','homework',undefined,'bad')).status,401);
  const {token} = await (await call('POST','activate',{code})).json();
  assert.equal((await call('GET','activation',undefined,token)).status,200);
  assert.equal((await call('GET','homework',undefined,token)).status,403);
  const empty = await get();
  const add = {date:'2026-12-13',subject:'math',item:{id:'a',book:'练习册',ts:1}};
  for (let i=0;i<2;i++) assert.equal((await call('POST','items',add)).status,200);
  assert.equal((await call('PUT','homework',empty)).status,409);
  const board = await get();
  assert.equal(board.revision,1);
  assert.equal(board.days[add.date].math.length,1);
  assert.equal((await call('PUT','homework',{...board,ai:{}})).status,400);
  assert.equal((await call('POST','items',{...add,subject:'__proto__'})).status,400);
  const results = await Promise.all([1,2].map(()=>call('PUT','homework',board)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  url = await start();
  assert.deepEqual(await get(),{...board,revision:2});
});

test('AI proxy keeps upstream keys on the server and supports file-only ASR', async t=>{
  const code = randomBytes(24).toString('hex');
  const originalFetch = globalThis.fetch;
  const url = 'https://opencode.ai/example';
  const server = createApp({AUTH_CODE:code,DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-')),
    LLM_URL:url,LLM_SESSION:'session',LLM_KEY:'chat',LLM_MODEL:'model',
    ASR_URL:'https://api.deepseek.com/v1/tools/asr',ASR_KEY:'voice',ASR_MODEL:'asr',ASR_FORMAT:'deepseek'
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  t.mock.method(globalThis,'fetch',async (endpoint,{headers,body})=>{
    if(endpoint===url) {
      assert.equal(headers['x-opencode-session'],'session');
      assert.equal(headers.Authorization,'Bearer chat');
      return Response.json({answer:'ok'});
    }
    assert.equal(headers.Authorization,'Bearer voice');
    assert.deepEqual([...body.keys()],['file']);
    return Response.json({text:'数学'});
  });
  const post=async (route,body)=>(await originalFetch(base+'/v1/'+route,{method:'POST',headers:{Authorization:'Bearer '+code},body})).json();
  const data=new FormData();
  data.append('file',new Blob(['sample']),'voice.wav');
  assert.equal((await post('speech_to_text',data)).text,'数学');
  assert.equal((await post('chat/completions',JSON.stringify({messages:[]}))).answer,'ok');
});

test('read only public board, changes, six digit code, write and AI permissions',async t=>{
  const root=mkdtempSync(join(tmpdir(),'web-'));
  const dir=mkdtempSync(join(tmpdir(),'private-'));
  writeFileSync(join(root,'index.html'),'作业帖');
  const env={AUTH_CODE:'032719',PUBLIC_READ:'1',WEB_ROOT:root,DATA_DIR:dir,GLM_KEY:'mock-only'};
  const app=createApp(env).listen(0,'127.0.0.1');
  t.after(()=>app.close());
  await once(app,'listening');
  const base='http://127.0.0.1:'+app.address().port;
  const get=globalThis.fetch;
  const call=(path,init={})=>get(base+path,init);
  assert.equal(await (await call('/')).text(),'作业帖');
  assert.equal((await call('/ai-signing.key')).status,404);
  const board=await (await call('/v1/public')).json();
  assert.deepEqual(Object.keys(board).sort(),['archivedSubjects','days','revision','subjects']);
  for(const [method,path] of [['PUT','homework'],['POST','items'],['POST','chat/completions'],['POST','speech_to_text']]){
    assert.equal((await call('/v1/'+path,{method})).status,401);
  }
  const watch=call('/v1/changes?after=0');
  const headers={Authorization:'Bearer '+env.AUTH_CODE};
  const body=JSON.stringify({date:'2026-12-13',subject:'math',item:{id:'a',book:'练习册',ts:12}});
  assert.equal((await call('/v1/items',{headers,method:'POST',body})).status,200);
  assert.equal((await (await watch).json()).revision,1);
  assert.equal((await (await call('/v1/public')).json()).days['2026-12-13'].math[0].book,'练习册');
  const tried=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    const model=JSON.parse(options.body).model;
    tried.push(model);
    return tried.length===1?new Response('',{status:429}):Response.json({choices:[{message:{content:'ok'}}]});
  });
  const reply=await call('/v1/chat/completions',{method:'POST',headers,body:JSON.stringify({model:'unexpected',messages:[{role:'user',content:'test'}]})});
  assert.equal(reply.status,200);
  assert.deepEqual(tried,['glm-4.7-flash','glm-4.5-flash']);
  for(let i=0;i<6;i++)assert.equal((await call('/v1/homework',{headers:{Authorization:'Bearer wrong'}})).status,401);
  assert.equal((await call('/v1/activate',{method:'POST',body:JSON.stringify({code:'wrong'})})).status,429);
  assert.equal((await call('/v1/public')).status,200);
});

test('checkin sync validates seats, persists across restart, and rejects malformed records', async t=>{
  const code = randomBytes(24).toString('hex');
  const env = {AUTH_CODE:code, DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-chk-')), PUBLIC_READ:'1'};
  const start = async () => {
    const server = createApp(env).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>server.close());
    return 'http://127.0.0.1:'+server.address().port;
  };
  let url = await start();
  const call = (method, route, data) =>
    fetch(url+'/v1/'+route,{method,headers:{Authorization:'Bearer '+code}, body:data===undefined?undefined:JSON.stringify(data)});
  const initial = await (await call('GET','homework')).json();
  const checkin = {
    seatCount: 48,
    excludedSeats: [12, 30],
    days: {
      '2026-12-14': {
        leaveSeats: [7, 23],
        missing: { m1: [5, 18] },
      },
    },
  };
  assert.equal((await call('PUT','homework',{...initial, checkin})).status, 200);
  const saved = await (await call('GET','homework')).json();
  assert.deepEqual(saved.checkin, checkin);
  assert.deepEqual((await (await fetch(url+'/v1/public')).json()).checkin, checkin);
  assert.equal((await call('PUT','homework',{...saved, checkin:{seatCount:0, excludedSeats:[], days:{}}})).status, 400);
  assert.equal((await call('PUT','homework',{...saved, checkin:{seatCount:48, excludedSeats:[5,5], days:{}}})).status, 400);
  assert.equal((await call('PUT','homework',{...saved, checkin:{seatCount:48, excludedSeats:[], days:{bad:{leaveSeats:[],missing:{}}}}})).status, 400);
  url = await start();
  assert.deepEqual((await (await call('GET','homework')).json()).checkin, checkin);
});

test('serves built-in prebuilt HTML web app by default when WEB_ROOT is unset', async t=>{
  const code = randomBytes(24).toString('hex');
  const app = createApp({AUTH_CODE:code, DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-webdef-')), PUBLIC_READ:'1'}).listen(0,'127.0.0.1');
  t.after(()=>app.close());
  await once(app,'listening');
  const base = 'http://127.0.0.1:' + app.address().port;
  const htmlRes = await fetch(base + '/');
  assert.equal(htmlRes.status, 200);
  assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
  const html = await htmlRes.text();
  assert.match(html, /<title>作业帖<\/title>/);
  const manifestRes = await fetch(base + '/manifest.webmanifest');
  assert.equal(manifestRes.status, 200);
  assert.match(manifestRes.headers.get('content-type') || '', /application\/manifest\+json/);
});
