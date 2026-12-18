import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { createApp } from './server.mjs';

async function startServer(t, env) {
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

// =========================================================================
// 1. Legacy v1 Compatibility Tests (Android companion + legacy desktop)
// =========================================================================

test('v1 legacy: auth, mobile append, desktop CAS, invalid writes, restart', async (t) => {
  const code = randomBytes(24).toString('hex');
  const env = { AUTH_CODE: code, DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-')) };
  let url = await startServer(t, env);
  const call = (method, route, data, credential = code) =>
    fetch(url + '/v1/' + route, {
      method,
      headers: { Authorization: 'Bearer ' + credential },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  const get = async () => (await call('GET', 'homework')).json();

  // Invalid AUTH_CODE format is rejected; empty env boots into v2 setup mode cleanly
  assert.throws(() => createApp({ AUTH_CODE: '123', DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-bad-')) }));

  assert.equal((await call('GET', 'homework', undefined, 'bad')).status, 401);
  const { token } = await (await call('POST', 'activate', { code })).json();
  assert.equal((await call('GET', 'activation', undefined, token)).status, 200);
  assert.equal((await call('GET', 'homework', undefined, token)).status, 403);
  const empty = await get();
  const add = { date: '2026-12-13', subject: 'math', item: { id: 'a', book: '练习册', ts: 1 } };
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', 'items', add)).status, 200);
  assert.equal((await call('PUT', 'homework', empty)).status, 409);
  const board = await get();
  assert.equal(board.revision, 1);
  assert.equal(board.days[add.date].math.length, 1);
  assert.equal((await call('PUT', 'homework', { ...board, ai: {} })).status, 400);
  assert.equal((await call('POST', 'items', { ...add, subject: '__proto__' })).status, 400);
  const results = await Promise.all([1, 2].map(() => call('PUT', 'homework', board)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);

  // Restart persistence via SQLite WAL
  url = await startServer(t, env);
  assert.deepEqual(await get(), { ...board, revision: 2 });
});

test('v1 legacy: AI proxy keeps upstream keys on the server and supports file-only ASR', async (t) => {
  const code = randomBytes(24).toString('hex');
  const originalFetch = globalThis.fetch;
  const llmEndpoint = 'https://opencode.ai/example';
  const base = await startServer(t, {
    AUTH_CODE: code,
    DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-')),
    LLM_URL: llmEndpoint,
    LLM_SESSION: 'session',
    LLM_KEY: 'chat',
    LLM_MODEL: 'model',
    ASR_URL: 'https://api.deepseek.com/v1/tools/asr',
    ASR_KEY: 'voice',
    ASR_MODEL: 'asr',
    ASR_FORMAT: 'deepseek',
  });
  t.mock.method(globalThis, 'fetch', async (endpoint, { headers, body }) => {
    if (endpoint === llmEndpoint) {
      assert.equal(headers['x-opencode-session'], 'session');
      assert.equal(headers.Authorization, 'Bearer chat');
      return Response.json({ answer: 'ok' });
    }
    assert.equal(headers.Authorization, 'Bearer voice');
    assert.deepEqual([...body.keys()], ['file']);
    return Response.json({ text: '数学' });
  });
  const post = async (route, body) =>
    (await originalFetch(base + '/v1/' + route, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + code },
      body,
    })).json();
  const data = new FormData();
  data.append('file', new Blob(['sample']), 'voice.wav');
  assert.equal((await post('speech_to_text', data)).text, '数学');
  assert.equal((await post('chat/completions', JSON.stringify({ messages: [] }))).answer, 'ok');
});

test('v1 legacy: read only public board, changes, six digit code, write and AI permissions', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'web-'));
  const dir = mkdtempSync(join(tmpdir(), 'private-'));
  writeFileSync(join(root, 'index.html'), '作业帖');
  const env = { AUTH_CODE: '032719', PUBLIC_READ: '1', WEB_ROOT: root, DATA_DIR: dir, GLM_KEY: 'mock-only' };
  const base = await startServer(t, env);
  const get = globalThis.fetch;
  const call = (path, init = {}) => get(base + path, init);
  assert.equal(await (await call('/')).text(), '作业帖');
  assert.equal((await call('/ai-signing.key')).status, 404);
  const board = await (await call('/v1/public')).json();
  assert.deepEqual(Object.keys(board).sort(), ['archivedSubjects', 'days', 'revision', 'subjects']);
  for (const [method, path] of [
    ['PUT', 'homework'],
    ['POST', 'items'],
    ['POST', 'chat/completions'],
    ['POST', 'speech_to_text'],
  ]) {
    assert.equal((await call('/v1/' + path, { method })).status, 401);
  }
  const watch = call('/v1/changes?after=0');
  const headers = { Authorization: 'Bearer ' + env.AUTH_CODE };
  const body = JSON.stringify({ date: '2026-12-13', subject: 'math', item: { id: 'a', book: '练习册', ts: 12 } });
  assert.equal((await call('/v1/items', { headers, method: 'POST', body })).status, 200);
  assert.equal((await (await watch).json()).revision, 1);
  assert.equal((await (await call('/v1/public')).json()).days['2026-12-13'].math[0].book, '练习册');
  const tried = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
    const model = JSON.parse(options.body).model;
    tried.push(model);
    return tried.length === 1 ? new Response('', { status: 429 }) : Response.json({ choices: [{ message: { content: 'ok' } }] });
  });
  const reply = await call('/v1/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: 'unexpected', messages: [{ role: 'user', content: 'test' }] }),
  });
  assert.equal(reply.status, 200);
  assert.deepEqual(tried, ['glm-4.7-flash', 'glm-4.5-flash']);
  for (let i = 0; i < 6; i++) {
    assert.equal((await call('/v1/homework', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
  }
  assert.equal((await call('/v1/activate', { method: 'POST', body: JSON.stringify({ code: 'wrong' }) })).status, 429);
  assert.equal((await call('/v1/public')).status, 200);
});

// =========================================================================
// 2. Central Control v2.0 Full End-to-End Integration Tests
// =========================================================================

test('v2 central control: setup wizard, multi-class, 4 enrollment modes, 3-layer policy, announcements, popups, plugins, pinned updates with Range cache, AI proxy & MD3 web', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-v2-'));
  const base = await startServer(t, { DATA_DIR: dir });

  // 0. Health & uninitialized bootstrap
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.mode, 'central-control');
  assert.equal(health.initialized, false);

  const boot0 = await (await fetch(base + '/api/v1/bootstrap')).json();
  assert.equal(boot0.initialized, false);

  // Serve built-in MD3 Admin Console & MD3 Web Homework Board with ETag/304
  const adminHtmlRes = await fetch(base + '/admin/');
  assert.equal(adminHtmlRes.status, 200);
  assert.match(await adminHtmlRes.text(), /作业帖/);
  const admin304 = await fetch(base + '/admin/', { headers: { 'If-None-Match': adminHtmlRes.headers.get('etag') } });
  assert.equal(admin304.status, 304);

  const boardHtmlRes = await fetch(base + '/');
  assert.equal(boardHtmlRes.status, 200);
  assert.match(await boardHtmlRes.text(), /作业帖/);
  assert.equal((await fetch(base + '/missing-file.json')).status, 404);

  // 1. First-run Deployment Setup Wizard (auto-fills school name, admin account & initial classes)
  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orgName: '星海实验中学',
      orgSubtitle: '全校智慧教室作业集控中心',
      username: 'admin',
      password: 'strong-password-2026',
      unenrollCode: 'EXIT9999',
      initialClasses: [
        { name: '高一(1)班', grade: '高一', joinCode: '100101', editCode: '888111', publicRead: true },
        { name: '高一(2)班', grade: '高一', joinCode: '100102', editCode: '888222', publicRead: true },
      ],
    }),
  });
  assert.equal(setupRes.status, 200);
  const setupCookie = setupRes.headers.get('set-cookie')?.split(';')[0] || '';
  assert.ok(setupCookie.includes('zyt_admin='), 'setup should issue admin session cookie');

  const adminCall = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        Cookie: setupCookie,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null), headers: res.headers };
  };

  // Duplicate setup must be rejected
  assert.equal((await adminCall('POST', '/api/v1/admin/setup', { orgName: 'Hack', username: 'a', password: 'password123' })).status, 409);

  // Bootstrap now exposes school name & selectable classes
  const boot1 = await (await fetch(base + '/api/v1/bootstrap')).json();
  assert.equal(boot1.initialized, true);
  assert.equal(boot1.orgName, '星海实验中学');
  assert.equal(boot1.classes.length, 2);
  const class1 = boot1.classes.find((c) => c.name === '高一(1)班');
  const class2 = boot1.classes.find((c) => c.name === '高一(2)班');
  assert.ok(class1 && class2);

  // 2. Enrollment Method A: 6-digit Pairing Code (Device Flow) + Admin One-Click Approval
  const pairStart = await (
    await fetch(base + '/api/v1/enroll/pair/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName: '高一1班希沃大屏', platform: 'windows', appVersion: '1.7.0' }),
    })
  ).json();
  assert.match(pairStart.displayCode, /^\d{3}-\d{3}$/);
  assert.match(pairStart.code, /^\d{6}$/);
  assert.ok(pairStart.pairingId);

  const pollPending = await (await fetch(base + `/api/v1/enroll/pair/poll/${pairStart.pairingId}`)).json();
  assert.equal(pollPending.status, 'pending');

  const pendingList = await adminCall('GET', '/api/v1/admin/pairings');
  assert.equal(pendingList.status, 200);
  assert.ok(pendingList.json.some((p) => p.id === pairStart.pairingId));

  const approved = await adminCall('POST', `/api/v1/admin/pairings/${pairStart.pairingId}/approve`, {
    classId: class1.id,
    deviceName: '高一1班一体机',
  });
  assert.equal(approved.status, 200);

  const pollDone = await (await fetch(base + `/api/v1/enroll/pair/poll/${pairStart.pairingId}`)).json();
  assert.equal(pollDone.status, 'approved');
  assert.ok(pollDone.deviceToken.startsWith('zt_dev_'));
  assert.equal(pollDone.org.name, '星海实验中学');
  assert.equal(pollDone.class.id, class1.id);
  const dev1Token = pollDone.deviceToken;
  const dev1Id = pollDone.deviceId;

  // 3. Enrollment Method B: One-paste ZYT1 Invite Bundle
  const invRes = await adminCall('POST', '/api/v1/admin/invites', {
    classId: class2.id,
    label: '高一2班快捷绑定码',
    maxUses: 5,
    expiresInHours: 24,
  });
  assert.equal(invRes.status, 201);
  assert.ok(invRes.json.joinBundle.startsWith('ZYT1:'));

  const invEnroll = await (
    await fetch(base + '/api/v1/enroll/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode: invRes.json.code, deviceName: '高一2班大屏', platform: 'linux', appVersion: '1.7.0' }),
    })
  ).json();
  assert.equal(invEnroll.status, 'approved');
  assert.equal(invEnroll.class.id, class2.id);
  const dev2Token = invEnroll.deviceToken;

  // 4. Enrollment Method C: Class Discovery + Join Code
  const classEnroll = await (
    await fetch(base + '/api/v1/enroll/class', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: class1.id, joinCode: '100101', deviceName: '高一1班讲台副屏', platform: 'windows' }),
    })
  ).json();
  assert.equal(classEnroll.status, 'approved');
  assert.equal(classEnroll.class.id, class1.id);
  const dev3Token = classEnroll.deviceToken;
  const dev3Id = classEnroll.deviceId;

  // 5. Three-Layer Policy Inheritance (global -> class -> device)
  await adminCall('PUT', '/api/v1/admin/policies?scope=global', {
    theme: 'dark', lockTheme: true, allowCardStudio: false, allowAiLab: true, customTitleBadge: '星海示范校',
  });
  await adminCall('PUT', `/api/v1/admin/policies?scope=class&targetId=${encodeURIComponent(class1.id)}`, {
    scale: 1.2, lockScale: true, allowAiLab: false,
  });
  await adminCall('PUT', `/api/v1/admin/policies?scope=device&targetId=${encodeURIComponent(dev1Id)}`, {
    readOnlyMode: true, lockUnenroll: true,
  });

  const dev1State = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.equal(dev1State.policy.theme, 'dark'); // from global
  assert.equal(dev1State.policy.lockTheme, true); // from global
  assert.equal(dev1State.policy.allowCardStudio, false); // from global
  assert.equal(dev1State.policy.scale, 1.2); // overridden by class
  assert.equal(dev1State.policy.allowAiLab, false); // overridden by class
  assert.equal(dev1State.policy.readOnlyMode, true); // overridden by device
  assert.equal(dev1State.policy.lockUnenroll, true); // overridden by device

  const dev2State = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev2Token } })).json();
  assert.equal(dev2State.policy.theme, 'dark'); // global
  assert.equal(dev2State.policy.allowAiLab, true); // class2 didn't disable AI Lab
  assert.equal(dev2State.policy.readOnlyMode, false); // device default

  // 6. Managed Class-Scoped Homework Sync + Read-Only Enforcement + Multi-Class Public Board
  const roWrite = await fetch(base + '/api/v1/device/homework', {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 0, subjects: [], archivedSubjects: [], days: {} }),
  });
  assert.equal(roWrite.status, 403); // dev1 has readOnlyMode=true!

  // dev3 in class1 is NOT read-only, can write class1 homework
  const addHw = await fetch(base + '/api/v1/device/items', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev3Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date: '2026-12-18',
      subject: 'math',
      item: { id: 'm1', book: '同步练习', detail: 'P42 1-5题', due: '明早交', ts: 100 },
    }),
  });
  assert.equal(addHw.status, 200);

  // Public web board API returns class1 homework & class2 remains isolated!
  const pubC1 = await (await fetch(base + `/api/v1/public/classes/${class1.slug}/board`)).json();
  assert.equal(pubC1.board.days['2026-12-18'].math[0].book, '同步练习');
  const pubC2 = await (await fetch(base + `/api/v1/public/classes/${class2.slug}/board`)).json();
  assert.equal(pubC2.board.days['2026-12-18'], undefined);

  // Web edit unlock via class joinCode
  const unlockRes = await (
    await fetch(base + `/api/v1/public/classes/${class1.id}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '100101' }),
    })
  ).json();
  assert.ok(unlockRes.token);

  // 7. Top Scrolling Announcements & Instant Remote Popups + Ack Tracking
  const annRes = await adminCall('POST', '/api/v1/admin/announcements', {
    scope: 'global',
    text: '本周五下午 15:00 全校大扫除，请各班提前整理卫生区',
    tone: 'warning',
    speed: 'normal',
    closable: true,
    pinned: true,
  });
  assert.equal(annRes.status, 201);

  const cmdRes = await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'class',
    targetId: class1.id,
    type: 'popup',
    payload: { title: '紧急广播', body: '请高一(1)班课代表立刻到教务处领取试卷', severity: 'urgent', requireAck: true, autoCloseSec: 0 },
  });
  assert.equal(cmdRes.status, 201);
  const cmdId = cmdRes.json.id;

  const dev1After = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.equal(dev1After.announcements.length, 1);
  assert.match(dev1After.announcements[0].text, /全校大扫除/);
  assert.ok(dev1After.pendingCommands.some((c) => c.id === cmdId));

  const ackRes = await fetch(base + `/api/v1/device/commands/${cmdId}/ack`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true, message: 'read' }),
  });
  assert.equal(ackRes.status, 200);

  const dev1AfterAck = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.ok(!dev1AfterAck.pendingCommands.some((c) => c.id === cmdId));

  // 8. Remote Plugin Repository & Distribution (including .ztplugin.json runtimeSource upload!)
  const plugUpload = await adminCall('POST', '/api/v1/admin/plugins', {
    manifest: {
      schemaVersion: 2,
      id: 'school.morning-duty',
      name: '校级值日提醒',
      version: '1.2.0',
      author: '星海信息中心',
      permissions: ['dock:page', 'ui:notify', 'runtime:node'],
      runtimeScript: 'runtime.mjs',
      dockPages: [{ id: 'home', label: '值日', icon: 'duty', title: '值日安排', body: { type: 'text', props: { text: '全校统一值日表' } } }],
    },
    runtimeSource: 'process.stdout.write(JSON.stringify({notice:"ok"})+"\\n");\n',
    assignments: [{ scope: 'global', targetId: '', mode: 'required', enabled: true }],
  });
  assert.equal(plugUpload.status, 201);

  const dev1WithPlug = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  const managedPlug = dev1WithPlug.plugins.find((p) => p.id === 'school.morning-duty');
  assert.ok(managedPlug);
  assert.equal(managedPlug.mode, 'required');

  const bundleRes = await (
    await fetch(base + managedPlug.downloadUrl, { headers: { Authorization: 'Bearer ' + dev1Token } })
  ).json();
  assert.equal(bundleRes.manifest.id, 'school.morning-duty');
  assert.match(bundleRes.files['runtime.mjs'], /notice:"ok"/);

  // 9. Forced Pinned Update + Server Package Cache + HTTP Range (206) Streaming + SHA-256
  const fakeInstaller = Buffer.from('ZUOYETIE-INSTALLER-PAYLOAD-'.repeat(2048));
  const expectedSha = createHash('sha256').update(fakeInstaller).digest('hex');

  const uploadPkgRes = await fetch(
    base + '/api/v1/admin/updates/upload?version=2.1.0&platform=windows&fileName=Zuoyetie-2.1.0-Setup-x64.exe&notes=Pinned',
    {
      method: 'POST',
      headers: { Cookie: setupCookie, 'Content-Type': 'application/octet-stream' },
      body: fakeInstaller,
    },
  );
  assert.equal(uploadPkgRes.status, 201);
  const uploadedAsset = await uploadPkgRes.json();
  assert.equal(uploadedAsset.sha256, expectedSha);

  await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode: 'pinned',
    targetVersion: '2.1.0',
    allowSkip: false,
    preferServerDownload: true,
    message: '学校要求全校升级至 v2.1.0 稳定版',
  });

  const devUpdateState = await (await fetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.equal(devUpdateState.update.mode, 'pinned');
  assert.equal(devUpdateState.update.allowSkip, false);
  assert.equal(devUpdateState.update.targetVersion, '2.1.0');
  assert.equal(devUpdateState.update.preferServerDownload, true);
  const winAsset = devUpdateState.update.release.assets.find((a) => a.platform === 'windows');
  assert.ok(winAsset && winAsset.cached && winAsset.serverDownloadUrl);

  // Full download check
  const dlFull = await fetch(base + winAsset.serverDownloadUrl, { headers: { Authorization: 'Bearer ' + dev1Token } });
  assert.equal(dlFull.status, 200);
  assert.equal(dlFull.headers.get('x-checksum-sha256'), expectedSha);
  assert.equal(Buffer.from(await dlFull.arrayBuffer()).length, fakeInstaller.length);

  // HTTP Range (206 Partial Content) resumable high-speed download check
  const dlRange = await fetch(base + winAsset.serverDownloadUrl, {
    headers: { Authorization: 'Bearer ' + dev1Token, Range: 'bytes=0-1023' },
  });
  assert.equal(dlRange.status, 206);
  assert.equal(Buffer.from(await dlRange.arrayBuffer()).length, 1024);

  // 10. Centralized AI Config + Device Proxy + Stats
  await adminCall('PUT', '/api/v1/admin/ai/config', {
    enabled: true,
    useGlmFree: false,
    llmProviders: [{ id: 'p1', name: 'SchoolLLM', baseUrl: 'https://llm.school.local/v1', apiKey: 'sk-school', model: 'school-7b', enabled: true }],
    dailyQuotaPerClass: 100,
  });
  const origFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (endpoint, init) => {
    if (String(endpoint).startsWith('https://llm.school.local')) {
      assert.equal(init.headers.Authorization, 'Bearer sk-school');
      return Response.json({ choices: [{ message: { content: '集控AI回复' } }] });
    }
    return origFetch(endpoint, init);
  });
  const aiRes = await (
    await origFetch(base + '/api/v1/device/ai/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    })
  ).json();
  assert.equal(aiRes.choices[0].message.content, '集控AI回复');

  const statsRes = await adminCall('GET', '/api/v1/admin/ai/stats');
  assert.equal(statsRes.status, 200);
  assert.ok(statsRes.json.summary.some((r) => r.kind === 'llm' && r.total >= 1));

  // 11. Unenroll Lock Enforcement
  const badUnenroll = await origFetch(base + '/api/v1/device/unenroll', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ unlockCode: 'WRONG' }),
  });
  assert.equal(badUnenroll.status, 403);

  const okUnenroll = await origFetch(base + '/api/v1/device/unenroll', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ unlockCode: 'EXIT9999' }),
  });
  assert.equal(okUnenroll.status, 200);

  // Revoked device token is immediately rejected
  const afterRevoke = await origFetch(base + '/api/v1/device/state', { headers: { Authorization: 'Bearer ' + dev1Token } });
  assert.equal(afterRevoke.status, 401);

  // Dashboard & Audit Logs
  const dash = await adminCall('GET', '/api/v1/admin/dashboard');
  assert.equal(dash.status, 200);
  assert.equal(dash.json.org.name, '星海实验中学');
  assert.ok(dash.json.metrics.totalClasses >= 2);
  assert.ok(dash.json.metrics.hostedPlugins >= 1);
  assert.ok(dash.json.metrics.cachedPackages >= 1);
  assert.ok(dash.json.recentAudits.length > 0);
});
