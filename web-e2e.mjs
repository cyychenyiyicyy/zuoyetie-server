import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8080';
const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'ci-password-1234';
const SHOT_DIR = process.env.SHOT_DIR || '.';

function findBrowserExecutable() {
  return (
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    process.env.CHROME_PATH ||
    '/usr/bin/chromium'
  );
}

async function run() {
  mkdirSync(SHOT_DIR, { recursive: true });
  const browser = await chromium
    .launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
      channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? undefined : 'chrome',
    })
    .catch(() =>
      chromium.launch({ headless: true, executablePath: findBrowserExecutable() })
    );

  try {
    // 1. Target-First Admin Console + Live Screen Simulator + Card Studio + Theme/Plugin Packs
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
    const failed = [];
    page.on('pageerror', (e) => failed.push('pageerror: ' + e.message));
    page.on('response', (r) => {
      if (r.url().includes('/api/v1/admin/') && r.status() >= 400) {
        failed.push(`${r.status()} ${r.url()}`);
      }
    });

    // Verify official brand logo loaded cleanly (naturalWidth > 0)
    const logoLoaded = await page.locator('.topbar img.brand-logo').evaluate((img) => img.complete && img.naturalWidth > 0);
    assert.equal(logoLoaded, true, 'Official brand logo must load cleanly in admin topbar');

    // Create two classes & seed homework for live simulation
    const cookies = await ctx.cookies();
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const cls1 = await (
      await fetch(`${BASE}/api/v1/admin/classes`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '高一（1）班', grade: '高一', publicRead: true }),
      })
    ).json();
    const cls2 = await (
      await fetch(`${BASE}/api/v1/admin/classes`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '高一（2）班', grade: '高一', publicRead: true }),
      })
    ).json();
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    await fetch(`${BASE}/api/v1/admin/classes/${encodeURIComponent(cls1.id)}/homework`, {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        subjects: [],
        archivedSubjects: [],
        days: {
          [today]: {
            chinese: [{ id: 'c1', book: '同步学与练', detail: '岳阳楼记第三段背诵', due: '明天早读交', note: '私有备注', ts: 1 }],
            math: [{ id: 'm1', book: '导学案', detail: 'P42-44 一元二次方程', due: '明天交', note: '', ts: 2 }],
            english: [{ id: 'e1', book: '阳光课堂', detail: 'Unit 4 阅读两篇', due: '明天交', note: '', ts: 3 }],
          },
        },
      }),
    });

    // Reload workbench to see new classes & select cls1 directly
    // (Never use waitUntil: 'networkidle' because /admin/ holds a live Admin SSE EventSource open!)
    await page.reload({ waitUntil: 'domcontentloaded' });
    const cls1Node = page.locator(`[data-select-target="class"][data-target-id="${cls1.id}"]`);
    await cls1Node.waitFor({ timeout: 15000 });
    await cls1Node.click();
    const surface = page.locator('#classroom');
    const painted = async (prev = 0, id = cls1.id) => {
      await page.waitForFunction(({prev,id})=>{
        const slot = document.querySelector('#classroom');
        return slot?.dataset.state === 'painted' && slot.dataset.classId === id && Number(slot.dataset.serial)>prev;
      },{prev,id},{timeout:90000});
      return Number(await surface.getAttribute('data-serial'));
    };
    let serial = await painted();
    const frame = page.frames().find(f=>f.url().includes('projection=desktop'));
    assert.ok(frame, 'actual Flutter projection required');
    await frame.locator('flt-glass-pane, flutter-view').first().waitFor({state:'attached',timeout:15000});
    assert.equal(await page.locator('.sim-screen,[data-action=toggle-sample-data]').count(),0);
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(750);
    await page.screenshot({path:join(SHOT_DIR,'00-admin-appearance.png')});
    // A second client updates the server. SSE must paint the new revision on the
    // same surface, including when switching to a genuinely empty classroom.
    const url = BASE + '/api/v1/admin/classes/' + cls1.id + '/homework';
    const headers = {Cookie:cookieHeader, 'Content-Type':'application/json'};
    const received = await (await fetch(BASE+'/api/v1/admin/preview?scope=class&targetId='+cls1.id,{headers})).json();
    received.board.days[today].math[0].detail = 'P42-44 一元二次方程（订正）';
    const update = await fetch(url,{method:'PUT',headers,body:JSON.stringify(received.board)});
    assert.ok(update.ok,'class update');
    serial = await painted(serial);
    assert.ok(Number(await surface.getAttribute('data-revision')) > received.board.revision);
    await page.locator('[data-select-target="class"][data-target-id="'+cls2.id+'"]').click();
    serial = await painted(serial,cls2.id);
    await page.screenshot({path:join(SHOT_DIR,'00b-empty-class.png')});
    await cls1Node.click();
    serial = await painted(serial);

    // Enroll a real classroom device on cls1 and send live heartbeat telemetry
    // (viewport, dark theme, scale, check-in mode) — verify SSE updates the real
    // Flutter projection proportionally without reloading the iframe.
    const cls1Inv = await (
      await fetch(`${BASE}/api/v1/admin/invites`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ classId: cls1.id, maxUses: 2 }),
      })
    ).json();
    const cls1Dev = await (
      await fetch(`${BASE}/api/v1/enroll/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteCode: cls1Inv.code,
          machineId: 'E2E-CLS1-BOARD',
          macAddress: 'aa:bb:cc:dd:ee:11',
          deviceName: '高一1班希沃大屏',
        }),
      })
    ).json();
    const hbRes = await fetch(`${BASE}/api/v1/device/heartbeat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cls1Dev.deviceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        platform: 'windows',
        appVersion: '2.0.5',
        viewport: { w: 1920, h: 1080 },
        theme: 'dark',
        scale: 1.15,
        activeDate: today,
        mode: 'checkin',
      }),
    });
    assert.ok(hbRes.ok, 'device heartbeat must succeed');
    await page.waitForFunction(
      (prev) => {
        const slot = document.querySelector('#classroom');
        return (
          slot?.dataset.state === 'painted' &&
          slot.dataset.viewportW === '1920' &&
          slot.dataset.viewportH === '1080' &&
          slot.dataset.theme === 'dark' &&
          slot.dataset.mode === 'checkin' &&
          Number(slot.dataset.serial) > prev
        );
      },
      serial,
      { timeout: 20000 }
    );
    serial = Number(await surface.getAttribute('data-serial'));
    assert.ok(!frame.isDetached(), 'device telemetry update must not reload projection iframe');
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOT_DIR, '00c-device-telemetry-sync.png') });

    // Restore device back to 1440x900 light board mode for policy editing checks
    await fetch(`${BASE}/api/v1/device/heartbeat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cls1Dev.deviceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        platform: 'windows',
        appVersion: '2.0.5',
        viewport: { w: 1440, h: 900 },
        theme: 'light',
        scale: 1.0,
        activeDate: today,
        mode: 'board',
      }),
    });
    await page.waitForFunction(
      (prev) => {
        const slot = document.querySelector('#classroom');
        return (
          slot?.dataset.state === 'painted' &&
          slot.dataset.viewportW === '1440' &&
          slot.dataset.mode === 'board' &&
          Number(slot.dataset.serial) > prev
        );
      },
      serial,
      { timeout: 20000 }
    );
    serial = Number(await surface.getAttribute('data-serial'));

    await page.locator('[data-panel=window] summary').click();
    await page.fill('[data-policy-str="customTitleBadge"]', '高一年级统一看板');
    serial = await painted(serial);
    await page.locator('[data-card-preset="warm_paper"]').click();
    serial = await painted(serial);
    assert.ok(!frame.isDetached(),'screen should not reload during edits');
    await page.locator('[data-card-color="accent"][data-hex="#1D62A6"]').click();
    await page.locator('#draft-status-pill', { hasText: '已保存' }).waitFor({ timeout: 10000 });
    await painted(serial);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOT_DIR, '01-admin-workbench-live-sim.png') });

    // Test Multi-Select mode: select both classes and install + apply official theme packs!
    await page.locator('[data-tree-mode="multi"]').click();
    await page.locator('[data-action="select-all-classes"]').click();
    await page.locator('[data-inspector-tab="packages"]').click();
    await page.locator('[data-action="install-starter-themes"]').click();
    await page.waitForSelector('[data-assign-theme="campus-emerald"]', { timeout: 8000 });
    await page.locator('[data-assign-theme="campus-emerald"][data-mode="apply"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOT_DIR, '02-admin-multi-select-packages.png') });

    // Switch to Library & Settings views cleanly (zero errors)
    await page.locator('[data-nav="library"]').click();
    await page.waitForSelector('.repo-grid .repo-card', { timeout: 8000 });
    await page.screenshot({ path: join(SHOT_DIR, '03-admin-library-themes.png') });

    await page.locator('[data-nav="settings"]').click();
    await page.waitForSelector('#org-form', { timeout: 8000 });
    await page.locator('#edit-splash').click();
    await page.locator('#settings-editor input[type="file"]').setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: Buffer.from(await (await fetch(`${BASE}/admin/logo.png`)).arrayBuffer()),
    });
    await page.locator('#settings-editor button[type="submit"]').click();
    await page.locator('#reset-splash').waitFor({ timeout: 8000 });
    assert.equal((await fetch(`${BASE}/api/v1/public/splash`)).status, 200);
    await page.locator('#reset-splash').click();
    await page.locator('#cfm-ok').click();
    await page.locator('#reset-splash').waitFor({ state: 'detached', timeout: 8000 });
    assert.equal((await fetch(`${BASE}/api/v1/public/splash`)).status, 204);
    assert.deepEqual(failed, [], 'Admin console must have zero page errors or 4xx/5xx API errors');

    // 2. Verify Unified Web Board on BOTH Desktop (1366x860) AND Mobile (390x844)
    //    AND strictly enforce ZERO external font / CDN requests!
    const externalRequests = [];
    const checkUnifiedViewport = async (label, path, viewport, shotName) => {
      const vCtx = await browser.newContext({ viewport });
      const vPage = await vCtx.newPage();
      vPage.on('request', (req) => {
        const u = req.url();
        if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) {
          externalRequests.push(`${label}: ${u}`);
        }
      });
      const vErrors = [];
      vPage.on('pageerror', (e) => vErrors.push(e.message));
      const loaded = vPage.waitForResponse(r => r.url().includes('/api/v1/public/classes/') && r.url().endsWith('/board') && r.status() === 200, {timeout:60000});
      await vPage.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      const snapshot = await (await loaded).json();
      assert.equal(snapshot.class.id,cls1.id);
      assert.equal(snapshot.policy.cardStylePreset,'custom');
      assert.equal(snapshot.policy.cardStyleCustom.accent,0xff1d62a6);
      assert.equal(snapshot.board.days[today].chinese[0].book,'同步学与练');
      assert.equal(snapshot.board.days[today].chinese[0].note,undefined);
      // Wait for Flutter first frame (flutter-view / canvas) or fallback board
      await vPage.waitForSelector('flutter-view, flt-glass-pane, .subject-card', { timeout: 30000 });
      await vPage.waitForTimeout(2000);
      await vPage.screenshot({ path: join(SHOT_DIR, shotName) });
      assert.deepEqual(vErrors, [], `${label} must have zero JS errors`);
      await vCtx.close();
    };

    await checkUnifiedViewport(
      'DesktopWeb',
      `/c/${encodeURIComponent(cls1.slug)}`,
      { width: 1366, height: 860 },
      '04-unified-desktop-web.png'
    );
    await checkUnifiedViewport(
      'MobileWeb',
      `/m/?class=${encodeURIComponent(cls1.slug)}`,
      { width: 390, height: 844 },
      '05-unified-mobile-web.png'
    );

    // ZERO Google Fonts / gstatic / external CDN calls!
    assert.deepEqual(
      externalRequests,
      [],
      `Expected ZERO external font/CDN requests, got: ${externalRequests.join('; ')}`
    );

    // 3. Verify Passwordless Mobile QR Handoff clears #qr= fragment immediately
    const inv = await (
      await fetch(`${BASE}/api/v1/admin/invites`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: cls2.id, maxUses: 2 }),
      })
    ).json();
    const dev = await (
      await fetch(`${BASE}/api/v1/enroll/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteCode: inv.code,
          machineId: 'E2E-QR-V3',
          macAddress: 'aa:bb:cc:dd:ee:99',
          deviceName: 'E2E白板',
        }),
      })
    ).json();
    const qrInfo = await (
      await fetch(`${BASE}/api/v1/device/mobile-access`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${dev.deviceToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'edit', ttlSec: 120 }),
      })
    ).json();
    assert.match(qrInfo.qrUrl, /#qr=zt_qr_/);
    const qrCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const qrPage = await qrCtx.newPage();
    await qrPage.goto(qrInfo.qrUrl, { waitUntil: 'domcontentloaded' });
    await qrPage.waitForSelector('flutter-view, flt-glass-pane, .subject-card', { timeout: 30000 });
    await qrPage.waitForFunction(() => location.hash === '', null, { timeout: 15000 });
    assert.equal(await qrPage.evaluate(() => location.hash), '', '#qr= fragment must be cleared immediately');
    await qrCtx.close();

    console.log('WEB_E2E_ALL_PASSED');
  } finally {
    await browser.close();
  }
}

await run().catch((err) => {
  console.error(err);
  process.exit(1);
});
