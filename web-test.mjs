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
  const guest=request('/v1/public');
  await page.goto(base+'/');
  await guest;
  await page.waitForSelector('flutter-view',{state:'attached'});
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
  assert.deepEqual(errors,[]);
  console.log('PASS browser authorized read and board rendering');
}finally{
  await page.screenshot({path:'last.png'}).catch(()=>{});
  await browser.close();
}
