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

// Test a real Android-size Flutter iframe and save through the admin UI.
// Use the same signed-in test account, with an isolated mobile viewport.
async function checkCardUploads(browser, storageState, base, shotDir) {
  const ctx = await browser.newContext({
    storageState, viewport: { width: 412, height: 839 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 1,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
  });
  try {
    const page = await ctx.newPage();
    const blocked = [];
    page.on('console', msg => {
      if (msg.text().includes('connect-src') && msg.text().includes('blob:')) blocked.push('blob');
    });
    await page.goto(base + '/admin/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#classroom[data-state="painted"]', { timeout: 90000 });
    await page.selectOption('#design-subject', 'math');
    await page.click('#edit-design');
    await page.locator('#classroom.editing').waitFor();
    await page.waitForTimeout(1600);
    const samples = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const c = canvas.getContext('2d');
      canvas.width = 480;
      canvas.height = 960;
      c.fillStyle = '#008564';
      c.fillRect(50, 90, 360, 650);
      const sticker = canvas.toDataURL('image/png').split(',')[1];
      const webp = canvas.toDataURL('image/webp').split(',')[1];
      canvas.width = 800;
      canvas.height = 1200;
      const pixels = c.createImageData(800, 1200);
      let n = 713;
      for (let i = 0; i < pixels.data.length; i++) {
        n = (1664525 * n + 1013904223) >>> 0;
        pixels.data[i] = i % 4 === 3 ? 255 : n >>> 24;
      }
      c.putImageData(pixels, 0, 0);
      const photo = canvas.toDataURL('image/jpeg', .95).split(',')[1];
      return {sticker, webp, photo};
    });
    const pick = async (x, files) => {
      const [picker] = await Promise.all([
        page.waitForEvent('filechooser', {timeout:10000}),
        page.touchscreen.tap(x, 418),
      ]);
      assert.match(await picker.element().getAttribute('accept'), /image\/jpeg/);
      await picker.setFiles(files);
      await page.waitForTimeout(3000);
    };
    // Retrying both pickers also tests that the fifth tap reaches Save
    // when Flutter replaces the initial mobile semantics placeholder.
    const invalid = { name:'invalid.jpg', mimeType:'image/jpeg', buffer:Buffer.from('not an image') };
    await pick(84, [invalid]);
    await pick(217, invalid);
    await pick(84, [
      { name:'相册图片', mimeType:'image/png', buffer:Buffer.from(samples.sticker, 'base64') },
      { name:'sticker.webp', mimeType:'image/webp', buffer:Buffer.from(samples.webp, 'base64') },
    ]);
    await pick(217, { name:'photo.jpg', mimeType:'image/jpeg', buffer:Buffer.from(samples.photo, 'base64') });
    await page.screenshot({path:join(shotDir,'mobile-studio.png')});
    const saving = page.waitForResponse(r => r.url().includes('/admin/policies?') && r.request().method()==='PUT', {timeout:20000});
    await page.touchscreen.tap(320, 787);
    const result = await saving;
    assert.ok(result.ok(), 'save mobile card policy');
    const response = await result.json();
    const style = response.patch.subjectCards.math.style;
    const reread = await ctx.request.get(result.url());
    assert.ok(reread.ok());
    const persisted = (await reread.json()).patch.subjectCards.math.style;
    assert.ok(persisted.image === style.image, 'saved photo must survive reload');
    assert.ok(JSON.stringify(persisted.stickers) === JSON.stringify(style.stickers), 'saved stickers must survive reload');
    const stickers = style.stickers.filter(s => s.png);
    assert.equal(stickers.length, 2, 'PNG and WebP both imported');
    const checkPng = (value, maxBytes, maxDim) => {
      const data = Buffer.from(value, 'base64');
      assert.equal(data.readUInt32BE(0), 0x89504e47);
      assert.ok(data.length <= maxBytes);
      assert.ok(data.readUInt32BE(16) > 0 && data.readUInt32BE(16) < data.readUInt32BE(20));
      assert.ok(data.readUInt32BE(20) <= maxDim);
    };
    for (const s of stickers) checkPng(s.png, 750000, 400);
    checkPng(style.image, 1800000, 1200);
    assert.deepEqual(blocked, []);
    console.log('Mobile Card Studio PNG/WebP stickers + JPEG background saved');
  } finally {
    await ctx.close();
  }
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
    const shot = name => page.screenshot({path:join(SHOT_DIR,name+'.png')});
    const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
    const failed = [];
    page.on('pageerror', (e) => failed.push('pageerror: ' + e.message));
    page.on('response', (r) => {
      if (r.url().includes('/api/v1/admin/') && r.status() >= 400) {
        failed.push(`${r.status()} ${r.url()}`);
      }
    });

    await page.route('**/api/v1/admin/status',async route => {await delay(1200);await route.continue();},{times:1});
    await page.goto(`${BASE}/admin/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#admin-meter').waitFor();
    await shot('admin-loading');
    await page.waitForSelector('#login-form, .admin-shell', { timeout: 10000 });
    const loginBtn = page.locator('#login-form button[type="submit"]');
    if (await loginBtn.isVisible()) {
      await page.fill('#login-form input[name="username"]', ADMIN_USER);
      await page.fill('#login-form input[name="password"]', ADMIN_PASS);
      await loginBtn.click();
      await page.waitForSelector('.admin-shell', { timeout: 10000 });
    }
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
    const pick = async (mode, ids, capture) => {
      await page.click('#scope-picker');
      await page.click('[data-range="'+mode+'"]');
      if (mode !== 'global') {
        await page.click('[data-pick="none"]');
        for (const id of ids) await page.check('[data-target-id="'+id+'"]');
        if (!ids.length) await page.click('[data-pick="all"]');
      }
      if (capture) await shot(capture);
      await page.click('#confirm-range');
      await page.waitForSelector('#scope-options',{state:'detached'});
    };
    await page.waitForSelector('#classroom[data-state="painted"]',{timeout:90000});
    await shot('school');
    await pick('class',[cls1.id]);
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
    await pick('class',[cls2.id]);
    serial = await painted(serial,cls2.id);
    await page.screenshot({path:join(SHOT_DIR,'00b-empty-class.png')});
    await pick('class',[cls1.id]);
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

    const sample = async (portrait, art=false) => Buffer.from(await page.evaluate(({portrait,art})=>{
      const canvas = document.createElement('canvas');
      canvas.width = portrait ? 540 : 1280;
      canvas.height = portrait ? 1168 : 800;
      const c = canvas.getContext('2d');
      const g = c.createLinearGradient(0,0,canvas.width,canvas.height);
      g.addColorStop(0,art?'#fff9de':portrait?'#214866':'#1b574b');
      g.addColorStop(1,art?'#f8dd9d':portrait?'#73adb8':'#6faf92');
      c.fillStyle=g; c.fillRect(0,0,canvas.width,canvas.height);
      c.fillStyle='rgba(255,255,255,.14)';
      for (const side of [0,1]) {
        c.beginPath();c.arc(canvas.width*side,canvas.height*side,canvas.width*0.42,0,Math.PI*2);c.fill();
      }
      if (!art) {
        c.fillStyle='white';c.textAlign='center';c.font='500 42px sans-serif';
        c.fillText('云溪实验中学',canvas.width/2,canvas.height*0.46);
        c.font='24px sans-serif';c.fillText('每日作业看板',canvas.width/2,canvas.height*0.46+60);
      }
      return canvas.toDataURL().split(',')[1];
    },{portrait,art}),'base64');
    const localStyle = {radius:20, image:(await sample(false,true)).toString('base64')};
    const designResponse = await fetch(BASE+'/api/v1/device/appearance',{
      method:'PUT',headers:{Authorization:'Bearer '+cls1Dev.deviceToken,'Content-Type':'application/json'},
      body:JSON.stringify({cardStyles:{chinese:localStyle,english:{fill:0xffe3f3fe}},prefs:{showCardStickers:true}}),
    });
    assert.ok(designResponse.ok);
    serial = await painted(serial);
    await page.waitForTimeout(600);
    await shot('desktop-art');
    await page.selectOption('#design-subject','math');
    await page.click('#edit-design');
    await page.locator('#classroom.editing').waitFor();
    await page.waitForTimeout(1500);
    await shot('subject-studio');
    // Flutter draws this full-screen dialog on CanvasKit; use the 1440x900 viewport above.
    await page.mouse.click(1194,221);
    await page.waitForTimeout(350);
    const saving = page.waitForResponse(r=>r.url().includes('/admin/policies?') && r.request().method()==='PUT',{timeout:15000});
    await page.mouse.click(1320,845);
    const saved = await saving;
    assert.ok(saved.ok());
    const subjectPatch = (await saved.json()).patch.subjectCards;
    assert.deepEqual(Object.keys(subjectPatch),['math']);
    assert.ok(subjectPatch.math.style.parts);
    await page.locator('#classroom.editing').waitFor({state:'detached',timeout:8000});
    await page.waitForTimeout(450);
    await shot('subject-saved');
    await page.locator('[data-panel=window] summary').click();
    await page.fill('[data-policy-str="customTitleBadge"]', '高一年级统一看板');
    serial = await painted(serial);
    assert.ok(!frame.isDetached(),'screen should not reload during edits');
    assert.equal(await page.locator('[data-panel=uniform],[data-card-preset],[data-pick-theme],#builtin-theme').count(),0);
    await page.locator('#draft-status-pill', { hasText: '已保存' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOT_DIR, '01-admin-workbench-live-sim.png') });

    // Test Multi-Select mode: select both classes and install + apply official theme packs!
    await pick('class',[cls1.id,cls2.id],'class-picker');
    await page.locator('#scope-picker strong',{hasText:'2 个班级'}).waitFor();
    await shot('classes');
    await page.click('[data-nav="packages"]');
    await page.locator('[data-action="install-starter-themes"]').click();
    await page.waitForSelector('[data-assign-theme="campus-emerald"]', { timeout: 8000 });
    await page.locator('[data-assign-theme="campus-emerald"][data-mode="apply"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOT_DIR, '02-admin-multi-select-packages.png') });

    // Switch to Library & Settings views cleanly (zero errors)
    await page.locator('[data-nav="library"]').click();
    await page.waitForSelector('.repo-grid .repo-card', { timeout: 8000 });
    await page.screenshot({ path: join(SHOT_DIR, '03-admin-library-themes.png') });

    await page.click('[data-nav=ai]');
    await page.waitForSelector('[data-provider=llmProviders]');
    await page.waitForSelector('[data-provider=asrProviders]');
    await shot('ai-services');
    await page.locator('[data-nav="settings"]').click();
    await page.waitForSelector('#edit-splash');
    assert.equal(await page.locator('[data-provider],[data-action=save-ai-toggle]').count(),0);
    await page.waitForSelector('#org-form', { timeout: 8000 });
    const landscape = await sample(false);
    const portrait = await sample(true);
    await page.locator('#edit-splash').click();
    await page.locator('#settings-editor input[type="file"]').setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: landscape,
    });
    await page.locator('#settings-editor button[type="submit"]').click();
    await page.locator('#reset-splash').waitFor({ timeout: 8000 });
    assert.equal((await fetch(`${BASE}/api/v1/public/splash`)).status, 200);
    await page.click('#edit-splash-portrait');
    await page.locator('#settings-editor input[type=file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:portrait});
    await page.click('#settings-editor button[type=submit]');
    await page.waitForSelector('#reset-splash-portrait');
    await page.locator('.splash-settings').scrollIntoViewIfNeeded();
    await shot('splash-settings');
    for (const [name,bytes] of [['portrait',portrait],['landscape',landscape]]) {
      const response = await fetch(BASE+'/api/v1/public/splash?orientation='+name);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
    }
    await page.locator('#reset-splash').click();
    await page.locator('#cfm-ok').click();
    await page.locator('#reset-splash').waitFor({ state: 'detached', timeout: 8000 });
    assert.equal((await fetch(BASE+'/api/v1/public/splash')).status,200);
    await page.click('#reset-splash-portrait');
    await page.click('#cfm-ok');
    await page.locator('#reset-splash-portrait').waitFor({state:'detached'});
    assert.equal((await fetch(BASE+'/api/v1/public/splash')).status,204);
    for (const [orientation,bytes] of [['portrait',portrait],['landscape',landscape]]) {
      const response = await fetch(BASE+'/api/v1/admin/splash?orientation='+orientation,{method:'PUT',headers:{Cookie:cookieHeader},body:bytes});
      assert.ok(response.ok);
    }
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
      await vPage.route('**/api/v1/public/classes/*/board',async route => {
        await vPage.waitForFunction(()=>document.querySelector('#boot-meter')?.getAttribute('aria-valuenow')==='4',null,{timeout:15000});
        await vPage.waitForFunction(expected=>document.querySelector('#boot-shell.branded') && document.querySelector('#launch-art').naturalWidth===expected,viewport.width<viewport.height?540:1280,{timeout:10000});
        await vPage.screenshot({path:join(SHOT_DIR,label+'-loading.png')});
        await route.continue();
      },{times:1});
      await vPage.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      const snapshot = await (await loaded).json();
      await vPage.locator('#boot-shell').waitFor({state:'detached',timeout:30000});
      assert.equal(snapshot.class.id,cls1.id);
      assert.equal(snapshot.policy.theme,'campus-emerald');
      assert.equal(snapshot.policy.cardStylePreset,'');
      assert.deepEqual(snapshot.policy.subjectCards.math,subjectPatch.math);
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

    const sendStatus = async (device, updateStatus, appVersion='2.0.5') => {
      const response = await fetch(BASE+'/api/v1/device/heartbeat',{
        method:'POST',headers:{Authorization:'Bearer '+device.deviceToken,'Content-Type':'application/json'},
        body:JSON.stringify({appVersion, platform:device===dev?'linux':'windows', updateStatus,updateVersion:'2.0.6'}),
      });
      assert.ok(response.ok);
    };
    await sendStatus(dev,'');
    await page.click('[data-nav="updates"]');
    await page.waitForSelector('#update-policy-form');
    await pick('device',[],'device-picker');
    await page.locator('#scope-picker strong',{hasText:'2 台设备'}).waitFor();
    await shot('devices');
    if (process.env.TEST_CACHE) {
      await page.click('[data-action="sync-releases"]');
    } else {
      const upload = await fetch(BASE+'/api/v1/admin/updates/upload?version=2.0.6&platform=windows&fileName=test-windows.zip',{
        method:'POST',headers:{Cookie:cookieHeader,'Content-Type':'application/octet-stream'},body:'test fixture'
      });
      assert.ok(upload.ok);
      await page.click('[data-nav="updates"]');
    }
    const form = page.locator('#update-policy-form');
    await form.locator('select[name="release"]').selectOption('tag:v2.0.6');
    await form.locator('select[name="timing"]').selectOption('immediate');
    await form.locator('button[type="submit"]').click();
    await page.click('#cfm-ok');
    await page.waitForFunction(()=>document.querySelector('#active-policy')?.textContent.includes('2 台设备'));
    await sendStatus(cls1Dev,'后台下载 v2.0.6 · 64%');
    await sendStatus(dev,'正在连接集控 · v2.0.6');
    await page.getByText('后台下载 v2.0.6 · 64%').waitFor();
    await page.waitForTimeout(process.env.TEST_CACHE ? 3800 : 800);
    await shot('push-cache');
    if (process.env.TEST_CACHE) {
      await page.getByText('2 / 2 已就绪').waitFor({timeout:20000});
    }
    await sendStatus(cls1Dev,'安装程序已就绪 · 等待重启');
    await sendStatus(dev,'正在下载 v2.0.6 · 78%');
    await page.getByText('安装程序已就绪 · 等待重启').waitFor();
    await page.getByText('正在下载 v2.0.6 · 78%').waitFor();
    await shot('push-devices');
    await sendStatus(cls1Dev,'','2.0.6');
    await page.getByText('已是目标版本').waitFor();
    await page.setViewportSize({width:390,height:844});
    await shot('push-mobile');
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1440,height:900});
    for (const key of ['permissions','notify','detail']) {
      await page.click('[data-nav="'+key+'"]');
      await page.waitForSelector('.settings-sheet h1');
    }
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await checkCardUploads(browser, {cookies: await ctx.cookies(), origins: []}, BASE, SHOT_DIR);
    assert.deepEqual(failed,[]);
    console.log('WEB_E2E_ALL_PASSED');
  } finally {
    await browser.close();
  }
}

await run().catch((err) => {
  console.error(err);
  process.exit(1);
});
