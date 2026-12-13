import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
const base='http://127.0.0.1:8080';
const page=await browser.newPage({viewport:{width:1440,height:900}});
const requests=[];
const errors=[];
page.on('pageerror',e=>errors.push(e.name));
page.on('request',req=>{if(req.method()!=='GET')requests.push(req.method());});
page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,150));});
const request=(url)=>page.waitForResponse(r=>r.url()===base+url && r.ok(),{timeout:35000});
try{
  const guest=request('/v1/changes?after=-1');
  await page.goto(base+'/');
  await guest;
  await page.waitForSelector('flutter-view',{state:'attached'});
  await page.waitForSelector('#loading',{state:'detached'});
  await page.waitForTimeout(1800);
  await page.screenshot({path:'guest.png'});
  const incoming=request('/v1/public');
  const date=new Date().toISOString().slice(0,10);
  const add=await fetch(base+'/v1/items',{method:'POST',headers:{Authorization:'Bearer '+process.env.AUTH_CODE},
    body:JSON.stringify({date,subject:'math',item:{id:'android-demo',book:'同步练习册',detail:'第 18 页',ts:Date.now()}})});
  assert.equal(add.status,200);
  const event=await incoming;
  assert.equal((await event.json()).revision,1);
  await page.waitForTimeout(1000);
  await page.screenshot({path:'live.png'});
  assert.deepEqual(requests,[]);
  console.log('PASS browser read-only and live arrival');
  await page.mouse.click(1344,852);
  await page.waitForTimeout(900);
  await page.screenshot({path:'unlock.png'});
  const authorized=request('/v1/homework');
  await page.keyboard.type(process.env.AUTH_CODE);
  await page.keyboard.press('Enter');
  await authorized;
  await page.waitForTimeout(950);
  await page.mouse.click(1344,852);
  await page.waitForTimeout(900);
  await page.screenshot({path:'editor.png'});
  // Use a second, unauthenticated tab to confirm that a write from the
  // Flutter editor reaches the server and becomes visible to a spectator.
  const watcher = await browser.newPage({viewport:{width:1440,height:900}});
  const snapshot=()=>watcher.waitForResponse(r=>r.url()===base+'/v1/public' && r.ok());
  const first=watcher.waitForResponse(r=>r.url()===base+'/v1/changes?after=-1' && r.ok());
  await watcher.goto(base+'/');
  await first;
  await watcher.waitForSelector('#loading',{state:'detached'});
  await page.mouse.click(1188,740);
  await page.waitForTimeout(800);
  await page.screenshot({path:'subject.png'});
  await page.mouse.click(557,656); // Custom homework
  await page.waitForTimeout(850);
  await page.screenshot({path:'custom.png'});
  await page.mouse.click(504,282); // 试卷
  await page.waitForTimeout(350);
  await page.mouse.click(419,423); // 全册复习
  await page.waitForTimeout(350);
  const saved=page.waitForResponse(r=>r.request().method()==='PUT' && r.url()===base+'/v1/homework');
  const changed=snapshot();
  await page.mouse.click(997,744); // Submit
  assert.equal((await saved).status(),200);
  const received=await (await changed).json();
  assert.equal(received.days[date].math.length,2);
  assert.ok(received.days[date].math.some(item=>item.book==='试卷'));
  await watcher.waitForTimeout(1000);
  const fallback=await browser.newPage();
  await fallback.route('**/flutter_bootstrap.js',r=>r.abort());
  await fallback.goto(base+'/');
  await fallback.waitForSelector('#today[data-ready=true]');
  assert.match(await fallback.locator('#today').innerText(),/同步练习册/);
  assert.match(await fallback.locator('#today').innerText(),/试卷/);
  assert.equal(await fallback.locator('#retry').isVisible(),true);
  await fallback.screenshot({path:'instant.png'});
  await fallback.close();
  console.log('PASS system-font preview with current homework and retry without Flutter');
  await watcher.screenshot({path:'received.png'});
  console.log('PASS Flutter editor -> server -> live spectator in separate browser context');
  assert.deepEqual(errors,[]);
  console.log('PASS browser authorized read and board rendering');
}finally{
  await page.screenshot({path:'last.png'}).catch(()=>{});
  await browser.close();
}
