import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8080';
const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'ci-password-1234';

function findBrowserExecutable() {
  return (
    process.env.CHROME_PATH ||
    '/usr/bin/chromium' ||
    '/usr/bin/google-chrome'
  );
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? undefined : 'chrome',
  }).catch(() =>
    chromium.launch({ headless: true, executablePath: findBrowserExecutable() })
  );

  try {
    // 1. Admin Console Login + Create Public Class + Verify Chinese Localization
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/admin/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#login-form, .admin-shell', { timeout: 10000 });
    const loginBtn = page.locator('#login-form button[type="submit"]');
    if (await loginBtn.isVisible()) {
      await page.fill('#login-form input[name="username"]', ADMIN_USER);
      await page.fill('#login-form input[name="password"]', ADMIN_PASS);
      await loginBtn.click();
      await page.waitForSelector('.admin-shell', { timeout: 10000 });
    }
    await page.screenshot({ path: 'admin-dashboard.png' });
    const failed = [];
    page.on('pageerror', e => failed.push(e.message));
    page.on('response', r => {
      if (r.url().includes('/api/v1/admin/') && r.status() >= 400) failed.push(r.status()+' '+r.url());
    });
    const tabs = await page.locator('[data-nav]').evaluateAll(els=>els.map(e=>e.dataset.nav));
    if(tabs.length < 7) throw Error('Missing admin tabs');
    for (const tab of tabs) {
      await page.locator('[data-nav="'+tab+'"]').click();
      await page.locator('[data-nav="'+tab+'"].active').waitFor({timeout:8000});
      await page.waitForLoadState('networkidle', {timeout:10000});
      await page.locator('.main-col .card').first().waitFor({timeout:8000});
      if (/加载.*中…/.test(await page.locator('.main-col').innerText())) throw Error('Tab stuck: '+tab);
      if(failed.length) throw Error(failed.join(', '));
    }

    for (const [tab, editors] of Object.entries({
      policies:['policy-form'], announcements:['popup-form','quick-cmd-form'],
      updates:['update-policy-form'], system:['org-form','pwd-change-form'],
    })) {
      await page.locator('.nav-item[data-nav="'+tab+'"]').click();
      for (const id of editors) {
        await page.locator('[data-editor="'+id+'"]').click();
        await page.waitForSelector('.modal-dialog #'+id, {timeout:3000});
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#'+id).count(),0);
      }
    }
    await page.locator('#edit-splash').click();
    await page.locator('#settings-editor input').setInputFiles({
      name:'sample.png', mimeType:'image/png', buffer:Buffer.from(await (await fetch(BASE+'/logo.png')).arrayBuffer())
    });
    await page.locator('.splash-preview').waitFor({state:'visible'});
    await page.locator('#settings-editor button[type=submit]').click();
    await page.locator('#reset-splash').waitFor();
    assert.equal((await fetch(BASE+'/api/v1/public/splash')).status,200);
    const splashPage = await ctx.newPage();
    await splashPage.goto(BASE+'/',{waitUntil:'domcontentloaded'});
    await splashPage.getByText(/HidaTerm/).first().waitFor({timeout:5000});
    await splashPage.close();
    await page.locator('#reset-splash').click();
    await page.locator('#cfm-ok').click();
    await page.locator('#reset-splash').waitFor({state:'detached'});
    assert.equal((await fetch(BASE+'/api/v1/public/splash')).status,204);
    await page.locator('.nav-item[data-nav="ai"]').click();
    await page.locator('[data-provider="llmProviders"]').first().click();
    await page.fill('#settings-editor [name=name]','线路一');
    await page.fill('#settings-editor [name=baseUrl]','https://gateway.example/v1');
    await page.fill('#settings-editor [name=model]','example');
    await page.fill('#settings-editor [name=apiKey]','mock-token');
    await page.locator('#settings-editor button[type=submit]').click();
    await page.getByText('线路一',{exact:true}).waitFor();
    await page.locator('[data-remove-provider]').first().click();
    await page.locator('#cfm-ok').click();
    await page.getByText('线路一',{exact:true}).waitFor({state:'detached'});
    if(failed.length) throw Error(failed.join(', '));

    // Create a class with publicRead enabled via API using authenticated cookies
    const cookies = await ctx.cookies();
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const clsRes = await fetch(`${BASE}/api/v1/admin/classes`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'E2E测试一班', grade: '高一', publicRead: true }),
    });
    assert.equal(clsRes.status, 201);
    const cls = await clsRes.json();

    // Seed homework + checkin with one unregistered item and one registered item
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const seed = await fetch(`${BASE}/api/v1/admin/classes/${encodeURIComponent(cls.id)}/homework`, {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        subjects: [],
        archivedSubjects: [],
        days: {
          [today]: {
            math: [
              { id: 'hw1', book: '导学案', detail: 'P12 <script>alert(1)</script>', due: '明天交', note: '私有备注', ts: 1 },
              { id: 'hw2', book: '练习册', detail: 'P5', due: '', note: '', ts: 2 },
            ],
          },
        },
        checkin: {
          seatCount: 40,
          excludedSeats: [],
          days: {
            [today]: { leaveSeats: [3], missing: { hw1: [7] }, registered: ['hw1'] },
          },
        },
      }),
    });

    assert.equal(seed.status, 200, await seed.text());
    // 2. Verify Desktop Board `/` (no admin link, zero XSS, smooth zoom, privacy stripped)
    const deskCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const desk = await deskCtx.newPage();
    const otherRes = await fetch(BASE+'/api/v1/admin/classes', {
      method:'POST', headers:{Cookie:cookieHeader,'Content-Type':'application/json'},
      body:JSON.stringify({name:'延迟测试班',grade:'高一',publicRead:true}),
    });
    assert.equal(otherRes.status,201);
    const other = await otherRes.json();
    const privateRes = await fetch(BASE+'/api/v1/admin/classes', {
      method:'POST', headers:{Cookie:cookieHeader,'Content-Type':'application/json'},
      body:JSON.stringify({name:'私有测试班',grade:'高一',publicRead:false}),
    });
    assert.equal(privateRes.status,201);
    const privateSlug = encodeURIComponent((await privateRes.json()).slug);
    for (const url of ['/c/'+privateSlug+'?desktop=1','/m/?class='+privateSlug]) {
      await desk.goto(BASE+url,{waitUntil:'domcontentloaded'});
      await desk.getByText('输入班级码解锁',{exact:true}).first().waitFor({timeout:10000});
      if(await desk.locator('.subject-card').count()) throw Error('Private link selected public class');
    }
    let xssTriggered = false;
    desk.on('dialog', async (d) => { xssTriggered = true; await d.dismiss(); });
    await desk.goto(`${BASE}/c/${encodeURIComponent(cls.slug)}?desktop=1`, { waitUntil: 'domcontentloaded' });
    await desk.waitForSelector('.subject-card', { timeout: 15000 });
    assert.equal(xssTriggered, false, 'XSS must NEVER execute');
    const adminLinkCount = await desk.locator('a[href="/admin/"]').count();
    assert.equal(adminLinkCount, 0, 'Desktop parent/student board must NOT expose /admin/ link');
    await desk.screenshot({ path: 'desktop-board.png' });
    assert.doesNotMatch(await desk.locator('body').innerText(), /获取源代码|AGPL/);
    await desk.click('#btn-about');
    await desk.locator('#modal-root a').waitFor();
    await desk.click('#board-modal-close');
    await desk.click('#btn-theme');
    await desk.click('#btn-theme');
    await desk.waitForSelector('.winter-tree .subject-card');
    assert.equal(await desk.locator('.winter-tree .hw-item').count(), 2);
    assert.doesNotMatch(await desk.locator('.winter-tree').innerText(), /私有备注/);
    await desk.click('#btn-auth');
    await desk.fill('#unlock-form input', cls.editCode);
    await desk.click('#unlock-form button');
    await desk.getByText('私有备注', { exact: true }).waitFor();
    // Persistent web session: reload must stay authenticated without re-entering code!
    await desk.reload({ waitUntil: 'domcontentloaded' });
    await desk.getByText('私有备注', { exact: true }).waitFor({ timeout: 10000 });
    const edit = desk.locator('[data-edit-item]').first();
    const del = desk.locator('[data-del-item]').first();
    const a = await edit.boundingBox(), b = await del.boundingBox();
    assert.ok(a.x + a.width <= b.x, 'edit and delete controls overlap');
    await edit.click();
    await desk.waitForSelector('#hw-add-form');
    await desk.click('#board-modal-close');
    await desk.click('#btn-add');
    await desk.fill('#hw-book-in', '保留新作业草稿');
    await desk.click('[data-pick-sub="english"]');
    assert.equal(await desk.inputValue('#hw-book-in'), '保留新作业草稿');
    await desk.click('#board-modal-close');
    await desk.click('#btn-auth');
    await desk.waitForSelector('.winter-tree .subject-card');
    assert.doesNotMatch(await desk.locator('body').innerText(), /私有备注/);
    assert.equal(xssTriggered, false);
    await desk.screenshot({ path: 'winter-board.png' });

    // 3. Verify Mobile PWA `/m/` (mobile viewport, unlock with readCode, verify 未登记 vs 缺交 1 人)
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mob = await mobCtx.newPage();
    mob.on('dialog', async (d) => { xssTriggered = true; await d.dismiss(); });
    await mob.goto(`${BASE}/m/?class=${encodeURIComponent(cls.slug)}`, { waitUntil: 'domcontentloaded' });
    await mob.waitForSelector('.subject-card', { timeout: 15000 });
    assert.equal(xssTriggered, false);
    await mob.screenshot({ path: 'mobile-board.png' });

    // Unlock mobile with readCode and check checkin tab
    await mob.locator('#mobile-dock [data-action="open-auth"]').click();
    await mob.waitForSelector('#auth-code-input', { timeout: 5000 });
    await mob.fill('#auth-code-input', cls.readCode);
    await mob.click('#auth-form button[type="submit"]');
    await mob.waitForTimeout(600);
    await mob.locator('#mobile-dock [data-action="switch-mode"][data-mode="checkin"]').click();
    await mob.waitForTimeout(300);
    await mob.locator('#mobile-datebar input[type="date"]').fill(today);
    await mob.waitForTimeout(500);
    const checkinHtml = await mob.locator('#app').innerText();
    assert.match(checkinHtml, /缺.*1.*人|7号/);
    assert.match(checkinHtml, /未登记/);
    await mob.screenshot({ path: 'mobile-checkin.png' });

    // Hold the first class response until the next selection has rendered.
    for (const [tab, select, first, second] of [
      [desk, '#class-switcher', other.slug, cls.slug],
      [mob, '#mobile-class-select', other.id, cls.id],
    ]) {
      const slow = '**/classes/' + encodeURIComponent(first) + '/board';
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await tab.route(slow, async route => {
        const response = await route.fetch();
        await gate;
        await route.fulfill({ response });
      });
      const requested = tab.waitForRequest(slow, {timeout:5000});
      await tab.selectOption(select, first);
      await requested;
      const ready = tab.waitForResponse('**/classes/'+encodeURIComponent(second)+'/board');
      await tab.selectOption(select, second);
      await ready;
      const late = tab.waitForResponse(slow);
      release();
      await late;
      await tab.waitForTimeout(150);
      assert.equal(await tab.inputValue(select), second);
      assert.doesNotMatch(await tab.locator('body').innerText(), /私有备注/);
      await tab.unroute(slow);
    }

    // 4. Verify Passwordless Mobile QR Handoff + Persistence across reload
    const invRes = await fetch(`${BASE}/api/v1/admin/invites`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: cls.id, maxUses: 2 }),
    });
    assert.equal(invRes.status, 201);
    const inv = await invRes.json();
    const enrRes = await fetch(`${BASE}/api/v1/enroll/invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: inv.code,
        machineId: 'E2E-QR-DEV',
        macAddress: 'aa:bb:cc:dd:ee:99',
        deviceName: 'E2E白板',
      }),
    });
    assert.equal(enrRes.status, 200);
    const dev = await enrRes.json();
    const qrCreateRes = await fetch(`${BASE}/api/v1/device/mobile-access`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dev.deviceToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'edit', ttlSec: 120 }),
    });
    assert.equal(qrCreateRes.status, 200);
    const qrInfo = await qrCreateRes.json();
    assert.match(qrInfo.qrUrl, /#qr=zt_qr_/);

    const qrCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const qrPage = await qrCtx.newPage();
    await qrPage.goto(qrInfo.qrUrl, { waitUntil: 'domcontentloaded' });
    await qrPage.getByText('私有备注', { exact: true }).waitFor({ timeout: 10000 });
    assert.equal(await qrPage.evaluate(() => location.hash), '', '#qr= fragment must be stripped immediately');
    // Reload without #qr= — persistent HttpOnly cookie + localStorage keeps edit auth!
    await qrPage.reload({ waitUntil: 'domcontentloaded' });
    await qrPage.getByText('私有备注', { exact: true }).waitFor({ timeout: 10000 });
    await qrPage.screenshot({ path: 'mobile-qr-edit.png' });
    await qrCtx.close();

    console.log('WEB_E2E_ALL_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
