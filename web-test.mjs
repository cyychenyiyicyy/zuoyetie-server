import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const launchOpts = process.env.BROWSER_EXECUTABLE
  ? {executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox']}
  : {channel: 'chrome', args: ['--no-sandbox', '--enable-unsafe-swiftshader']};

const browser = await chromium.launch(launchOpts);
const base = process.env.BASE_URL || 'http://127.0.0.1:8080';
const shotPrefix = process.env.SHOT_DIR ? process.env.SHOT_DIR.replace(/[\\/]+$/, '') + '/' : '';
const page = await browser.newPage({viewport: {width: 1440, height: 900}});
const requests = [];
const errors = [];
page.on('pageerror', e => errors.push(e.message || e.name));
page.on('request', req => { if (req.method() !== 'GET') requests.push(req.method()); });
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 150)); });
const waitOk = (url) => page.waitForResponse(r => r.url() === base + url && r.ok(), {timeout: 15000});

function localDateKey(delta = 0) {
  const d = new Date();
  d.setDate(d.getDate() + delta);
  const p = n => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

try {
  // 1. Instant guest load (zero WASM wait)
  const guest = waitOk('/v1/public');
  await page.goto(base + '/');
  await guest;
  await page.waitForSelector('#app .state-card, #app .board-grid', {timeout: 5000});
  await page.screenshot({path: shotPrefix + 'guest.png'});

  // 2. Live push via /v1/items -> /v1/changes -> live DOM update
  const incoming = waitOk('/v1/public');
  const today = localDateKey(0);
  const add = await fetch(base + '/v1/items', {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + process.env.AUTH_CODE},
    body: JSON.stringify({
      date: today,
      subject: 'math',
      item: {id: 'android-demo', book: '同步练习册', detail: '第 18 页', due: '晚修交', ts: Date.now()}
    })
  });
  assert.equal(add.status, 200);
  const event = await incoming;
  assert.equal((await event.json()).revision, 1);
  await page.waitForSelector('text=同步练习册', {timeout: 5000});
  await page.screenshot({path: shotPrefix + 'live.png'});
  assert.deepEqual(requests, []);
  console.log('PASS instant HTML read-only and live arrival');

  // 3. Unlock edit mode & add homework -> live spectator receives it
  await page.locator('.desktop-dock [data-action="open-auth"]').click();
  await page.fill('#auth-code-input', process.env.AUTH_CODE);
  const authorized = waitOk('/v1/homework');
  await page.click('#auth-form button[type="submit"]');
  await authorized;
  await page.waitForSelector('.desktop-dock [data-action="open-add-hw"]', {timeout: 5000});

  const watcher = await browser.newPage({viewport: {width: 1440, height: 900}});
  const snap = () => watcher.waitForResponse(r => r.url() === base + '/v1/public' && r.ok(), {timeout: 15000});
  const first = snap();
  await watcher.goto(base + '/');
  await first;

  await page.locator('.desktop-dock [data-action="open-add-hw"]').click();
  await page.locator('[data-action="hw-pick-subject"][data-subject="math"]').click();
  await page.locator('[data-action="hw-pick-book"][data-book="试卷"]').click();
  await page.fill('#hw-detail', '全册复习');
  await page.locator('[data-action="hw-pick-due"][data-due="早读交"]').click();
  const saved = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === base + '/v1/homework');
  const changed = snap();
  await page.click('#hw-form button[type="submit"]');
  assert.equal((await saved).status(), 200);
  const received = await (await changed).json();
  assert.equal(received.days[today].math.length, 2);
  assert.ok(received.days[today].math.some(item => item.book === '试卷'));
  await watcher.waitForSelector('text=全册复习', {timeout: 5000});
  await watcher.screenshot({path: shotPrefix + 'received.png'});
  console.log('PASS HTML editor -> server -> live spectator in separate browser context');

  // 4. Switch to Check-in mode, register leave + missing seats, verify persistence
  await page.locator('.desktop-dock [data-action="switch-mode"][data-mode="checkin"]').click();
  await page.waitForSelector('.hero-card', {timeout: 5000});
  // Switch to today so we have the 2 math items ready to check in
  await page.locator('.desktop-dock input[data-action="date-pick"]').fill(today);
  await page.locator('.desktop-dock [data-action="open-register"]').click();
  await page.waitForSelector('.seat-grid', {timeout: 5000});
  const put1 = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === base + '/v1/homework');
  await page.locator('.seat-grid [data-seat="7"]').click(); // Leave seat 7
  assert.equal((await put1).status(), 200);
  await page.locator('.rail-panel [data-action="select-target"][data-target="android-demo"]').click();
  const put2 = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === base + '/v1/homework');
  await page.locator('.seat-grid [data-seat="5"]').click(); // Missing seat 5
  assert.equal((await put2).status(), 200);
  await page.screenshot({path: shotPrefix + 'desktop-checkin-register.png'});
  await page.locator('.desktop-dock [data-action="close-register"]').click();
  await page.waitForSelector('.rollup-card', {timeout: 5000});
  await page.screenshot({path: shotPrefix + 'desktop-checkin-overview.png'});
  console.log('PASS desktop check-in leave & missing registration');

  // 5. Mobile viewport (390x844) full responsiveness & zero horizontal overflow
  const mobile = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  mobile.on('pageerror', e => errors.push('mobile:' + (e.message || e.name)));
  const mInit = mobile.waitForResponse(r => r.url() === base + '/v1/public' && r.ok(), {timeout: 15000});
  await mobile.goto(base + '/');
  await mInit;
  await mobile.waitForSelector('.mobile-dock', {timeout: 5000});
  const overflowBoard = await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(overflowBoard, false, 'Mobile board has horizontal overflow');
  await mobile.screenshot({path: shotPrefix + 'mobile-board.png'});

  await mobile.locator('.mobile-dock [data-action="switch-mode"][data-mode="checkin"]').click();
  await mobile.locator('.mobile-datebar input[data-action="date-pick"]').fill(today);
  await mobile.waitForSelector('.hero-card', {timeout: 5000});
  const overflowCheckin = await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(overflowCheckin, false, 'Mobile check-in overview has horizontal overflow');
  await mobile.screenshot({path: shotPrefix + 'mobile-checkin.png'});

  // Unlock on mobile & verify mobile seat registration sheet has zero overflow
  await mobile.locator('.mobile-dock [data-action="open-auth"]').click();
  await mobile.fill('#auth-code-input', process.env.AUTH_CODE);
  const mAuth = mobile.waitForResponse(r => r.url() === base + '/v1/homework' && r.ok(), {timeout: 15000});
  await mobile.click('#auth-form button[type="submit"]');
  await mAuth;
  await mobile.locator('.mobile-dock [data-action="open-register"]').click();
  await mobile.waitForSelector('.seat-grid', {timeout: 5000});
  const overflowReg = await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(overflowReg, false, 'Mobile check-in register has horizontal overflow');
  await mobile.screenshot({path: shotPrefix + 'mobile-checkin-register.png'});
  console.log('PASS mobile 390x844 board, check-in overview & seat registration');

  assert.deepEqual(errors, []);
  await watcher.close();
  await mobile.close();
} finally {
  await browser.close();
}
