import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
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
