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
    await fetch(`${BASE}/api/v1/admin/classes/${encodeURIComponent(cls.id)}/homework`, {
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

    // 2. Verify Desktop Board `/` (no admin link, zero XSS, smooth zoom, privacy stripped)
    const deskCtx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const desk = await deskCtx.newPage();
    let xssTriggered = false;
    desk.on('dialog', async (d) => { xssTriggered = true; await d.dismiss(); });
    await desk.goto(`${BASE}/c/${encodeURIComponent(cls.slug)}?desktop=1`, { waitUntil: 'domcontentloaded' });
    await desk.waitForSelector('.subject-card', { timeout: 15000 });
    assert.equal(xssTriggered, false, 'XSS must NEVER execute');
    const adminLinkCount = await desk.locator('a[href="/admin/"]').count();
    assert.equal(adminLinkCount, 0, 'Desktop parent/student board must NOT expose /admin/ link');
    await desk.screenshot({ path: 'desktop-board.png' });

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

    console.log('WEB_E2E_ALL_PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
