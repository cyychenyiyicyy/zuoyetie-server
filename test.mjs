import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get as httpGet } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants as zlibConstants, deflateRawSync, gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, createPublicKey, randomBytes, verify as cryptoVerify } from 'node:crypto';
import { createApp } from './server.mjs';
import { openDatabase, shanghaiTodayKey } from './src/db.mjs';

async function startServer(t, env) {
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

// =========================================================================
// 1. Legacy v1 Compatibility Tests + H10/H17/H19 Isolation & Migration
// =========================================================================

test('v1 legacy: auth, mobile append, desktop CAS, checkin registered, invalid writes, restart & homework.json migration', async (t) => {
  const code = randomBytes(24).toString('hex');
  const dir = mkdtempSync(join(tmpdir(), 'zyt-'));
  // H19: Seed legacy homework.json before boot to verify automatic migration + .migrated rename!
  writeFileSync(
    join(dir, 'homework.json'),
    JSON.stringify({
      revision: 3,
      subjects: [],
      archivedSubjects: [],
      days: {
        '2026-12-10': { math: [{ id: 'old1', book: '旧练习册', detail: 'P10', due: '', note: '私有备注', ts: 5 }] },
      },
      checkin: {
        seatCount: 45,
        excludedSeats: [45],
        days: {
          '2026-12-10': { leaveSeats: [2], missing: { old1: [5, 8] }, registered: ['old1'] },
        },
      },
    }),
    'utf8'
  );

  const env = { AUTH_CODE: code, DATA_DIR: dir };
  let url = await startServer(t, env);
  assert.equal(existsSync(join(dir, 'homework.json')), false, 'legacy homework.json must be renamed after migration');
  assert.ok(
    readdirSync(dir).some((f) => f.startsWith('homework.json.migrated')),
    'migrated backup file must exist'
  );

  const call = (method, route, data, credential = code) =>
    fetch(url + '/v1/' + route, {
      method,
      headers: { Authorization: 'Bearer ' + credential },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  const get = async () => (await call('GET', 'homework')).json();

  assert.throws(() => createApp({ AUTH_CODE: '123', DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-bad-')) }));
  assert.equal((await call('GET', 'homework', undefined, 'bad')).status, 401);

  const { token } = await (await call('POST', 'activate', { code })).json();
  assert.equal((await call('GET', 'activation', undefined, token)).status, 200);
  assert.equal((await call('GET', 'homework', undefined, token)).status, 403);

  const migrated = await get();
  assert.equal(migrated.revision, 3);
  assert.equal(migrated.days['2026-12-10'].math[0].book, '旧练习册');
  assert.deepEqual(migrated.checkin.days['2026-12-10'].registered, ['old1']);

  const add = { date: shanghaiTodayKey(), subject: 'math', item: { id: 'a', book: '练习册', ts: 1 } };
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', 'items', add)).status, 200);
  assert.equal((await call('PUT', 'homework', migrated)).status, 409);

  const board = await get();
  assert.equal(board.revision, 4);
  assert.equal(board.days[add.date].math.length, 1);
  assert.equal((await call('PUT', 'homework', { ...board, ai: {} })).status, 400);
  assert.equal((await call('POST', 'items', { ...add, subject: '__proto__' })).status, 400);

  const results = await Promise.all([1, 2].map(() => call('PUT', 'homework', board)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);

  // Restart persistence via SQLite WAL
  url = await startServer(t, env);
  assert.deepEqual(await get(), { ...board, revision: 5 });
});

test('OpenAI compatible chat and multipart transcription use configured routes and models', async (t) => {
  const code = randomBytes(24).toString('hex');
  const originalFetch = globalThis.fetch;
  const llmEndpoint = 'https://gateway.example/custom/v1/chat/completions';
  const base = await startServer(t, {
    AUTH_CODE: code,
    DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-')),
    LLM_URL: llmEndpoint,

    LLM_KEY: 'chat',
    LLM_MODEL: 'model',
    ASR_URL: 'https://audio.example',
    ASR_KEY: 'voice',
    ASR_MODEL: 'asr',

  });
  t.mock.method(globalThis, 'fetch', async (endpoint, { headers, body }) => {
    if (endpoint === llmEndpoint) {
      assert.deepEqual(Object.keys(headers).sort(), ['Authorization', 'Content-Type']);
      assert.equal(JSON.parse(body).model, 'model');
      assert.equal(headers.Authorization, 'Bearer chat');
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    }
    assert.equal(headers.Authorization, 'Bearer voice');
    assert.equal(endpoint, 'https://audio.example/v1/audio/transcriptions');
    assert.deepEqual([...body.keys()], ['file','model']);
    assert.equal(body.get('model'), 'asr');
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
  assert.equal((await post('audio/transcriptions', data)).text, '数学');
  assert.equal((await post('chat/completions', JSON.stringify({ messages: [{role:'user',content:'hi'}] }))).choices[0].message.content, 'ok');
});

test('v1 legacy: public board privacy projection, changes, six digit code & non-DoS rate limiter', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'web-'));
  const dir = mkdtempSync(join(tmpdir(), 'private-'));
  writeFileSync(join(root, 'index.html'), '作业帖');
  const env = { AUTH_CODE: '032719', PUBLIC_READ: '1', WEB_ROOT: root, DATA_DIR: dir };
  const store = openDatabase(dir, env);
  store.setKv('ai_config', {enabled:true, llmProviders: ['first','second'].map(model =>
    ({id:model,baseUrl:'https://gateway.example/openai',apiKey:'test',model}))});
  store.close();
  const base = await startServer(t, env);
  const get = globalThis.fetch;
  const call = (path, init = {}) => get(base + path, init);
  assert.match(await (await call('/')).text(), /board-root/);
  assert.equal((await call('/ai-signing.key')).status, 404);
  const pub0 = await (await call('/v1/public')).json();
  assert.equal(pub0.checkin, undefined, 'public board must strip checkin');
  assert.equal(pub0.publicWindowDays, 7);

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
  const today = shanghaiTodayKey();
  const body = JSON.stringify({
    date: today,
    subject: 'math',
    item: { id: 'a', book: '练习册', note: '老师私密备注', ts: 12 },
  });
  assert.equal((await call('/v1/items', { headers, method: 'POST', body })).status, 200);
  assert.equal((await (await watch).json()).revision, 1);

  // H8: Public projection includes today's book but strips private teacher `note`
  const pub1 = await (await call('/v1/public')).json();
  assert.equal(pub1.days[today].math[0].book, '练习册');
  assert.equal(pub1.days[today].math[0].note, undefined);

  const tried = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://gateway.example/openai/chat/completions');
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
  assert.deepEqual(tried, ['first', 'second']);

  for (let i = 0; i < 8; i++) {
    assert.equal((await call('/v1/homework', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
  }
  assert.equal((await call('/v1/activate', { method: 'POST', body: JSON.stringify({ code: 'wrong' }) })).status, 429);
  assert.equal((await call('/v1/public')).status, 200);
});

// =========================================================================
// 2. Central Control v2.0 Full Security, Zero-Touch & Ops Test Suite
// =========================================================================

test('v2 central control: F1-F3, H2-H25, M1-M25, L5-L6 full end-to-end verification', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-v2-'));
  const base = await startServer(t, { DATA_DIR: dir });

  // M7: /health must NOT leak orgName, classCount or onlineDevices
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.version, '2.1.0');
  assert.equal(health.mode, 'central-control');
  assert.equal(health.classCount, undefined);
  assert.equal(health.orgName, undefined);

  // Built-in frontends: /admin/, /, /m/ + CSP header + /install.sh & /install.ps1
  const adminHtmlRes = await fetch(base + '/admin/');
  assert.equal(adminHtmlRes.status, 200);
  assert.match(adminHtmlRes.headers.get('content-security-policy'), /connect-src 'self';/);
  assert.equal((await fetch(base + '/admin/', { headers: { 'If-None-Match': adminHtmlRes.headers.get('etag') } })).status, 304);

  const mobileHtmlRes = await fetch(base + '/m/');
  assert.equal(mobileHtmlRes.status, 200);
  const mobileHtml = await mobileHtmlRes.text();
  assert.match(mobileHtml, /作业帖/);

  // Unified desktop & mobile web: mobile UA hitting `/` serves the exact same unified UI directly (no divergent mobile redirect)
  const mobileRootRes = await fetch(base + '/', {
    headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' },
    redirect: 'manual',
  });
  assert.equal(mobileRootRes.status, 200);
  assert.equal(await mobileRootRes.text(), mobileHtml);

  // One-line installers
  assert.match(await (await fetch(base + '/install.sh')).text(), /enrollment\.json/);
  assert.match(await (await fetch(base + '/install.ps1')).text(), /enrollment\.json/);

  // 1. Setup Wizard (F2: min 8-char password, classes private by default unless publicRead: true)
  const weakSetup = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orgName: '示例中学', username: 'admin', password: '123' }),
  });
  assert.equal(weakSetup.status, 400);

  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orgName: '示例实验中学',
      orgSubtitle: '全校智慧教室作业集控中心',
      username: 'admin',
      password: 'strong-password-2026',
      unenrollCode: 'EXIT9999',
      initialClasses: [
        { name: '高一(1)班', grade: '高一', enrollCode: 'ENROLL11', publicRead: true },
        { name: '高一(2)班', grade: '高一', enrollCode: 'ENROLL22', publicRead: false },
      ],
    }),
  });
  assert.equal(setupRes.status, 200);
  let adminCookie = setupRes.headers.get('set-cookie')?.split(';')[0] || '';
  assert.ok(adminCookie.includes('zyt_admin='));

  const adminCall = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { Cookie: adminCookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null), headers: res.headers };
  };

  // F2: Setup wizard permanently locked once admin exists
  assert.equal((await adminCall('POST', '/api/v1/admin/setup', { orgName: 'Hack', username: 'x', password: 'password1234' })).status, 409);

  // H7 & H8: Unauthenticated bootstrap ONLY returns public_read=1 classes and NEVER returns deviceCount!
  const boot1 = await (await fetch(base + '/api/v1/bootstrap')).json();
  assert.equal(boot1.initialized, true);
  assert.equal(boot1.orgName, '示例实验中学');
  assert.ok(boot1.signingPublicKey, 'bootstrap must publish server Ed25519 public key');
  assert.equal(boot1.classes.length, 1, 'private class 2 must be hidden from unauthenticated bootstrap');
  assert.equal(boot1.classes[0].name, '高一(1)班');
  assert.equal(boot1.classes[0].deviceCount, undefined, 'deviceCount must NOT be leaked');

  const allClasses = (await adminCall('GET', '/api/v1/admin/classes')).json;
  const class1 = allClasses.find((c) => c.name === '高一(1)班');
  const class2 = allClasses.find((c) => c.name === '高一(2)班');
  assert.ok(class1.readCode && class1.editCode && class1.enrollCode);
  assert.notEqual(class1.readCode, class1.editCode);

  // 2. Atomic Pairing Code (H25) + Hardware Identity Dedup & Clone Detection (H2)
  const pairStart = await (
    await fetch(base + '/api/v1/enroll/pair/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceName: '高一1班希沃大屏',
        platform: 'windows',
        appVersion: '2.0.0',
        machineId: 'HW-MACHINE-001',
        macAddress: 'aa-bb-cc-dd-ee-01',
      }),
    })
  ).json();
  assert.match(pairStart.displayCode, /^\d{3}-\d{3}$/);

  const approved = await adminCall('POST', `/api/v1/admin/pairings/${pairStart.pairingId}/approve`, {
    classId: class1.id,
    deviceName: '高一1班一体机',
  });
  assert.equal(approved.status, 200);

  // Concurrent race poll: exactly ONE gets the deviceToken, second gets 'claimed' (never empty token!)
  const [pA, pB] = await Promise.all([
    fetch(base + `/api/v1/enroll/pair/poll/${pairStart.pairingId}`).then((r) => r.json()),
    fetch(base + `/api/v1/enroll/pair/poll/${pairStart.pairingId}`).then((r) => r.json()),
  ]);
  const approvedResp = pA.status === 'approved' ? pA : pB;
  const claimedResp = pA.status === 'approved' ? pB : pA;
  assert.equal(approvedResp.status, 'approved');
  assert.ok(approvedResp.deviceToken.startsWith('zt_dev_'));
  assert.equal(claimedResp.status, 'claimed');
  const dev1Token = approvedResp.deviceToken;
  const dev1Id = approvedResp.deviceId;

  // H2: Zero-Touch MAC Auto-Provisioning + Deduplication on same machineId
  const ruleRes = await adminCall('POST', '/api/v1/admin/provisioning-rules', {
    classId: class2.id,
    matchType: 'mac',
    pattern: '11:22:33:44:55:66',
    deviceNameTemplate: '高一2班自动部署大屏',
  });
  assert.equal(ruleRes.status, 201);

  const invite = await adminCall('POST', '/api/v1/admin/invites', {maxUses:10});
  assert.equal(invite.status, 201);
  const auto = (extra = {}) => fetch(base + '/api/v1/enroll/auto', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({machineId:'HW-MACHINE-002', macAddress:'11:22:33:44:55:66',platform:'linux',...extra}),
  });
  assert.equal((await auto()).status,401);
  const inviteCode = invite.json.code;
  const auto1 = await (await auto({inviteCode})).json();
  assert.equal(auto1.status, 'approved');
  assert.equal(auto1.class.id, class2.id);
  const dev2Id = auto1.deviceId;
  assert.equal((await auto({inviteCode,machineId:'other'})).status,409);
  const dev2Token = auto1.deviceToken;

  // H2: Cloned token detection on heartbeat with mismatched machineId
  await fetch(base + '/api/v1/device/heartbeat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev2Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ machineId: 'CLONED-OTHER-MACHINE', macAddress: '99:88:77:66:55:44' }),
  });
  const devsAfterClone = (await adminCall('GET', '/api/v1/admin/devices')).json;
  const dev2Row = devsAfterClone.find((d) => d.id === dev2Id);
  assert.ok(dev2Row.cloneAlert, 'mismatched hardware heartbeat must raise cloneAlert');

  // 3. Three-Layer Policy, Global Monotonic policyVersion (M1) & 1-Click Rollback (U3)
  const pGlobal = await adminCall('PUT', '/api/v1/admin/policies?scope=global', {
    theme: 'dark',
    lockTheme: true,
    autoStart: true,
    cardStylePreset: 'holiday_christmas',
    localExitPin: 'OFFLINE777',
  });
  const pClass = await adminCall('PUT', `/api/v1/admin/policies?scope=class&targetId=${encodeURIComponent(class1.id)}`, {
    scale: 1.2,
    lockSettings: true,
    settingsPin: '4321',
  });
  assert.ok(pClass.json.version > pGlobal.json.version, 'policyVersion must be globally monotonic');

  const polGet = (await adminCall('GET', `/api/v1/admin/policies?scope=class&targetId=${encodeURIComponent(class1.id)}`)).json;
  assert.equal(polGet.layerSources.theme, 'global');
  assert.equal(polGet.layerSources.scale, 'class');

  const polHist = (await adminCall('GET', '/api/v1/admin/policies/history?scope=global')).json;
  assert.ok(polHist.length >= 1);
  const rbRes = await adminCall('POST', '/api/v1/admin/policies/rollback', { historyId: polHist[0].id });
  assert.equal(rbRes.status, 200);

  // 4. Split Class Credentials (readCode vs editCode) + Token Revocation on Rotate (H5) + Privacy Projection (H8)
  const today = shanghaiTodayKey();
  const addC1 = await fetch(base + '/api/v1/device/items', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1Token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date: today,
      subject: 'math',
      item: { id: 'm1', book: '同步练习', detail: 'P42', due: '明天交', note: '老师私密备注', ts: 100 },
    }),
  });
  assert.equal(addC1.status, 200);

  // Unauthenticated public view strips `note` & `checkin`
  const pubAnon = await (await fetch(base + `/api/v1/public/classes/${class1.slug}/board`)).json();
  assert.equal(pubAnon.role, 'public');
  assert.equal(pubAnon.board.days[today].math[0].note, undefined);
  assert.equal(pubAnon.board.checkin, undefined);

  // Private class 2 requires unlock
  assert.equal((await fetch(base + `/api/v1/public/classes/${class2.slug}/board`)).status, 403);

  // Unlock class1 with readCode -> gets full board (including note) but CANNOT edit
  const readUnlock = await (
    await fetch(base + `/api/v1/public/classes/${class1.id}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: class1.readCode }),
    })
  ).json();
  assert.equal(readUnlock.role, 'read');
  assert.equal(readUnlock.editable, false);

  const readBoard = await (
    await fetch(base + `/api/v1/public/classes/${class1.id}/board`, {
      headers: { Authorization: 'Bearer ' + readUnlock.token },
    })
  ).json();
  assert.equal(readBoard.board.days[today].math[0].note, '老师私密备注');

  const readCannotPut = await fetch(base + `/api/v1/public/classes/${class1.id}/board`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + readUnlock.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(readBoard.board),
  });
  assert.equal(readCannotPut.status, 401);

  // Unlock class2 with editCode via unlock-by-code -> rotates codes -> old token IMMEDIATELY rejected!
  const editUnlock = await (
    await fetch(base + '/api/v1/public/unlock-by-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: class2.editCode }),
    })
  ).json();
  assert.equal(editUnlock.role, 'edit');
  assert.equal(editUnlock.classId, class2.id);

  await adminCall('PATCH', `/api/v1/admin/classes/${class2.id}`, { rotateCodes: true });
  const staleRes = await fetch(base + `/api/v1/public/classes/${class2.id}/board`, {
    headers: { Authorization: 'Bearer ' + editUnlock.token },
  });
  assert.equal(staleRes.status, 403, 'rotating class codes must immediately invalidate old web sessions');

  // 5. H3 & F3: Safe Commands (clear_day requires date, Ed25519 signed, no stale commands for new devices!)
  const badClear = await adminCall('POST', '/api/v1/admin/commands', { scope: 'class', targetId: class1.id, type: 'clear_day', payload: {} });
  assert.equal(badClear.status, 400);

  const okClear = await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'class',
    targetId: class1.id,
    type: 'clear_day',
    payload: { date: '2026-01-01' },
  });
  assert.equal(okClear.status, 201);
  assert.ok(okClear.json.signature, 'command must be Ed25519 signed');

  // Verify Ed25519 signature of command using raw 32-byte server public key!
  const rawPub = Buffer.from(boot1.signingPublicKey, 'base64');
  assert.equal(rawPub.length, 32, 'Ed25519 raw public key must be 32 bytes for Flutter client');
  const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
  const pubKeyObj = createPublicKey({
    key: Buffer.concat([spkiPrefix, rawPub]),
    format: 'der',
    type: 'spki',
  });
  const canonicalCmd = JSON.stringify({
    id: okClear.json.id,
    scope: okClear.json.scope,
    targetId: okClear.json.targetId,
    type: okClear.json.type,
    payload: okClear.json.payload,
    createdAt: okClear.json.createdAt,
    expiresAt: okClear.json.expiresAt,
  });
  assert.equal(
    cryptoVerify(null, Buffer.from(canonicalCmd, 'utf8'), pubKeyObj, Buffer.from(okClear.json.signature, 'base64')),
    true,
    'Ed25519 signature on command must verify cleanly'
  );

  // 6. Section 6 & H6: Legacy JSON / Node plugin endpoints deprecated in v2.1.0 (unified Mortise .mortise only)
  const legacyPlugPost = await adminCall('POST', '/api/v1/admin/plugins', {
    manifest: { id: 'school.node-demo', name: 'Node 演示插件', version: '2.0.0', permissions: ['runtime:node'], runtimeScript: 'runtime.mjs' },
    runtimeSource: 'console.log("hi");',
  });
  assert.equal(legacyPlugPost.status, 410, 'legacy JSON / Node plugin creation must be deprecated (410 Gone)');
  assert.match(String(legacyPlugPost.json?.error || ''), /\.mortise/);

  const nodePolicy = '/api/v1/admin/plugins/school.node-demo/node-policy';
  assert.equal((await adminCall('PUT', nodePolicy, { allowNode: true })).status, 400);

  // 7. F1: Forced Update Scope Safety (empty targetClassIds MUST affect 0 devices, never whole school!) + Streaming Upload + Range
  const fakeInstaller = Buffer.from('ZUOYETIE-V2-INSTALLER-'.repeat(2048));
  const expectedSha = createHash('sha256').update(fakeInstaller).digest('hex');
  const upRes = await fetch(
    base + '/api/v1/admin/updates/upload?version=2.0.0&platform=windows&fileName=Zuoyetie-2.0.0-windows-x64.zip',
    { method: 'POST', headers: { Cookie: adminCookie, 'Content-Type': 'application/octet-stream' }, body: fakeInstaller }
  );
  assert.equal(upRes.status, 201);
  const asset = await upRes.json();
  assert.equal(asset.sha256, expectedSha);

  await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode: 'pinned',
    targetVersion: '2.0.0',
    scope: 'classes',
    targetClassIds: [],
  });
  const dev1UpdEmpty = await (await fetch(base + '/api/v1/device/updates/manifest?os=windows', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.equal(dev1UpdEmpty.mode, 'off', 'empty targetClassIds MUST NOT apply to whole school!');

  await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode: 'pinned',
    targetVersion: '2.0.0',
    scope: 'classes',
    targetClassIds: [class1.id],
    allowSkip: true,
  });
  const dev1Upd = await (await fetch(base + '/api/v1/device/updates/manifest?os=windows', { headers: { Authorization: 'Bearer ' + dev1Token } })).json();
  assert.equal(dev1Upd.mode, 'pinned');
  assert.equal(dev1Upd.allowSkip, true);
  assert.ok(dev1Upd.signature);

  const dlRange = await fetch(base + dev1Upd.release.assets[0].serverDownloadUrl, {
    headers: { Authorization: 'Bearer ' + dev1Token, Range: 'bytes=0-1023' },
  });
  assert.equal(dlRange.status, 206);
  assert.equal(dlRange.headers.get('x-checksum-sha256'), expectedSha);
  assert.ok(dlRange.headers.get('x-signature-ed25519'));

  const resource = base + dev1Upd.release.assets[0].serverDownloadUrl;
  const fetchAs = (url,token,method='GET')=>fetch(url,{method,headers:{Authorization:'Bearer '+token}});
  assert.equal((await fetchAs(resource,dev2Token)).status,403);
  await adminCall('PUT','/api/v1/admin/updates/policy',{
    mode:'pinned',targetVersion:'2.0.0',scope:'devices',targetDeviceIds:[dev2Id],message:'仅供指定设备',
  });
  const former = await (await fetchAs(base+'/api/v1/device/updates/manifest?os=windows',dev1Token)).json();
  assert.equal(former.mode,'off');
  assert.equal(former.release,null);
  assert.equal(former.message,'');
  assert.equal((await fetchAs(resource,dev1Token,'HEAD')).status,403);
  assert.equal((await fetchAs(resource,dev1Token)).status,403);
  assert.equal((await fetchAs(resource,dev2Token)).status,403,'wrong platform');
  assert.equal((await fetchAs(base+'/api/v1/admin/preview?scope=global',dev1Token)).status,401);
  assert.equal((await fetchAs(base+'/api/v1/admin/ai/config',dev2Token)).status,401);

  // 8. H4: AI config NEVER leaks plaintext API keys
  await adminCall('PUT', '/api/v1/admin/ai/config', {
    enabled: true,
    dailyQuotaPerClass: null,
    llmProviders: [{ id: 'p1', name: 'TestLLM', baseUrl: 'https://llm.local/v1', apiKey: 'sk-super-secret-1234', model: 'm1' }],
  });
  const safeAi = (await adminCall('GET', '/api/v1/admin/ai/config')).json;
  assert.equal(safeAi.dailyQuotaPerClass, null);
  assert.equal(JSON.stringify(safeAi).includes('sk-super-secret-1234'), false);

  assert.equal(safeAi.llmProviders[0].hasApiKey, true);
  const imagePath = '/api/v1/public/splash';
  const splashPath = '/api/v1/admin/splash';
  assert.equal((await fetch(base + imagePath)).status, 204);
  assert.equal((await fetch(base + splashPath, {method:'PUT'})).status, 401);
  assert.equal((await adminCall('PUT', splashPath, {invalid:true})).status, 400);
  const logo = readFileSync(new URL('./public/board/logo.png', import.meta.url));
  const upload = await fetch(base + splashPath,{method:'PUT',headers:{Cookie:adminCookie},body:logo});
  assert.equal(upload.status,200);
  const cover = await fetch(base + imagePath);
  assert.equal(cover.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await cover.arrayBuffer()),logo);
  assert.equal((await fetch(base + imagePath,{headers:{'if-none-match':cover.headers.get('etag')}})).status,304);
  const webpSample = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(24)]);
  assert.equal((await fetch(base + splashPath,{method:'PUT',headers:{Cookie:adminCookie},body:webpSample})).status,200);
  const webpCover = await fetch(base + imagePath);
  assert.equal(webpCover.headers.get('content-type'),'image/webp');
  assert.deepEqual(Buffer.from(await webpCover.arrayBuffer()),webpSample);
  assert.equal((await adminCall('DELETE',splashPath)).status,200);
  assert.equal((await fetch(base + imagePath)).status,204);
  const patchDev = await adminCall('PATCH', `/api/v1/admin/devices/${encodeURIComponent(dev1Id)}`, {
    name: '教室大屏 1 号',
    clearCloneAlert: true,
  });
  assert.equal(patchDev.status, 200);
  assert.equal((await adminCall('PUT','/api/v1/admin/ai/config',{llmProviders:[
    {...safeAi.llmProviders[0],baseUrl:'https://other.example/v1'}
  ]})).status,400);

  // 9. H20: Full Consistent WAL-Safe Backup & Online Atomic Restore + M19 Semester Archive
  const importRes = await adminCall('POST', `/api/v1/admin/classes/${class1.id}/import-legacy`, {
    subjects: [],
    archivedSubjects: [],
    days: {
      '2025-09-01': { math: [{ id: 'old_sem', book: '上学期旧作业', ts: 1 }] },
      [today]: { math: [{ id: 'cur_sem', book: '本学期作业', ts: 2 }] },
    },
  });
  assert.equal(importRes.status, 200);

  const arcRes = await adminCall('POST', `/api/v1/admin/classes/${class1.id}/archive-old`, {
    beforeDate: '2026-01-01',
    label: '2025年秋',
  });
  assert.equal(arcRes.status, 200);
  assert.equal(arcRes.json.archivedDaysCount, 1);

  const ann=await adminCall('POST','/api/v1/admin/announcements',{scope:'class',targetId:class1.id,text:'第一版'});
  assert.equal(ann.status,201);
  const boardUrl=base+'/api/v1/public/classes/'+class1.id+'/board';
  const beforeEdit=await fetch(boardUrl,{headers:{Cookie:adminCookie}});
  assert.equal(beforeEdit.status,200);
  const changedAnn=await adminCall('PATCH','/api/v1/admin/announcements/'+ann.json.id,{text:'改字'});
  assert.equal(changedAnn.status,200);
  const afterEdit=await fetch(boardUrl,{headers:{Cookie:adminCookie,'If-None-Match':beforeEdit.headers.get('etag')}});
  assert.equal(afterEdit.status,200);
  assert.notEqual(beforeEdit.headers.get('etag'),afterEdit.headers.get('etag'));
  const archiveUrl = '/api/v1/admin/classes/'+class1.id+'/archives';
  assert.ok((await adminCall('GET',archiveUrl+'?id='+arcRes.json.archiveId)).json.days);
  assert.equal((await adminCall('POST',archiveUrl,{id:arcRes.json.archiveId})).status,200);
  for (const route of ['commands','announcements']) {
    for (const scope of ['clazz', 'class', undefined]) {
      assert.equal((await adminCall('POST','/api/v1/admin/'+route,{scope,text:'demo',type:'popup',payload:{text:'demo'}})).status,400);
    }
  }
  assert.equal((await adminCall('GET','/api/v1/admin/logs')).status,200);
  assert.equal((await adminCall('DELETE','/api/v1/admin/devices/'+dev2Id)).status,200);
  assert.equal((await auto({inviteCode})).status,409);
  assert.ok(cryptoVerify(null,Buffer.from('state:v2:'+auto1.signedState),pubKeyObj,Buffer.from(auto1.stateSignature,'base64')));
  const bakRes = await fetch(base + '/api/v1/admin/backup', { headers: { Cookie: adminCookie } });
  assert.equal(bakRes.status, 200);
  const bakBuf = Buffer.from(await bakRes.arrayBuffer());
  assert.ok(bakBuf.length > 200);

  const restoreRes = await fetch(base + '/api/v1/admin/restore', {
    method: 'POST',
    headers: { Cookie: adminCookie, 'Content-Type': 'application/octet-stream' },
    body: bakBuf,
  });
  assert.equal(restoreRes.status, 200, await restoreRes.text());
  assert.equal((await adminCall('GET','/api/v1/admin/dashboard')).status,401);
  const login = await adminCall('POST','/api/v1/admin/login',{username:'admin',password:'strong-password-2026'});
  assert.equal(login.status,200);
  adminCookie = login.headers.get('set-cookie').split(';')[0];

  // 10. L5: Admin password change immediately revokes old sessions!
  const oldCookie = adminCookie;
  const pwdRes = await adminCall('POST', '/api/v1/admin/password', {
    currentPassword: 'strong-password-2026',
    newPassword: 'new-strong-password-2027',
  });
  assert.equal(pwdRes.status, 200);
  const newCookie = pwdRes.headers.get('set-cookie')?.split(';')[0] || '';
  assert.ok(newCookie && newCookie !== oldCookie);
  const oldSessionCheck = await fetch(base + '/api/v1/admin/dashboard', { headers: { Cookie: oldCookie } });
  assert.equal(oldSessionCheck.status, 401, 'old admin session MUST be revoked on password change');
  const newSessionCheck = await fetch(base + '/api/v1/admin/dashboard', { headers: { Cookie: newCookie } });
  assert.equal(newSessionCheck.status, 200);
});

test('upgrade old schema and restore signing identity on another machine', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-old-'));
  const original = openDatabase(dir);
  const key = original.signing.publicKeyBase64;
  // Seed authentic admin, classes, devices, and homework rows before downgrading schema to v2
  const now = Date.now();
  original.db.prepare(
    `INSERT INTO admins (id, username, password_hash, role, created_at)
     VALUES ('adm_legacy', 'admin', 'scrypt$legacy$hash', 'superadmin', ?)`
  ).run(now);
  original.db.prepare(
    `INSERT INTO classes (id, name, slug, join_code, read_code, edit_code, enroll_code, public_read, revision, board_json, created_at, updated_at)
     VALUES ('cls_legacy', '高二(8)班', 'g2-8', 'J11111', 'R11111', 'E11111', 'N11111', 0, 3, '{"revision":3,"subjects":[],"archivedSubjects":[],"days":{"2026-12-20":{"math":[{"id":"i1","book":"导学案"}]}}}', ?, ?)`
  ).run(now, now);
  original.db.prepare(
    `INSERT INTO devices (id, name, class_id, token_hash, status, enrolled_at, last_seen_at)
     VALUES ('dev_legacy', '高二8班大屏', 'cls_legacy', 'legacyhash', 'active', ?, ?)`
  ).run(now, now);
  original.db.exec(`DROP INDEX idx_devices_machine; ALTER TABLE devices DROP COLUMN machine_id; DROP INDEX idx_devices_mac;
    ALTER TABLE devices DROP COLUMN mac_address;
    PRAGMA user_version = 2;`);
  original.db.close();
  const upgraded = openDatabase(dir);
  assert.ok(upgraded.db.prepare('PRAGMA table_info(devices)').all().some(c=>c.name==='mac_address'));
  assert.ok(upgraded.db.prepare('PRAGMA table_info(devices)').all().some(c=>c.name==='machine_id'));
  assert.equal(upgraded.db.prepare("SELECT name FROM classes WHERE id='cls_legacy'").get().name, '高二(8)班');
  assert.equal(upgraded.db.prepare("SELECT name FROM devices WHERE id='dev_legacy'").get().name, '高二8班大屏');
  assert.match(upgraded.db.prepare("SELECT board_json FROM classes WHERE id='cls_legacy'").get().board_json, /导学案/);
  const other = openDatabase(mkdtempSync(join(tmpdir(),'zyt-new-')));
  const otherOriginalKey = other.signing.publicKeyBase64;
  assert.notEqual(key, otherOriginalKey);
  // Failed/corrupted restore must leave existing DB & signing identity untouched
  assert.throws(() => other.restoreFullBackupBuffer(Buffer.from('{"version":2,"dbBase64":"bad"}')));
  assert.equal(other.signing.publicKeyBase64, otherOriginalKey);
  const brokenPayload = JSON.stringify({
    version: 2,
    dbBase64: Buffer.from('not-sqlite').toString('base64'),
    signingPem: 'invalid-pem',
    pluginBundles: {},
  });
  assert.throws(() => other.restoreFullBackupBuffer(Buffer.from(brokenPayload)));
  assert.equal(other.signing.publicKeyBase64, otherOriginalKey);
  // Missing-table & plugin-SHA-mismatch backups must also fail cleanly without altering live DB/key
  const goodRaw = JSON.parse(gunzipSync(upgraded.createFullBackupBuffer()).toString('utf8'));
  const badPlugDir = mkdtempSync(join(tmpdir(), 'zyt-badplug-'));
  const badPlugStore = openDatabase(badPlugDir);
  badPlugStore.db.prepare(
    `INSERT INTO admins (id, username, password_hash, role, created_at) VALUES ('a1', 'admin', 'h', 'superadmin', ?)`
  ).run(now);
  badPlugStore.db.prepare(
    `INSERT INTO plugins (id, name, version, description, has_node_runtime, allow_node, manifest_json, bundle_sha256, created_at, updated_at)
     VALUES ('school.bad', 'Bad', '1.0.0', '', 0, 0, '{}', ?, ?, ?)`
  ).run('f'.repeat(64), now, now);
  const badPlugBak = JSON.parse(gunzipSync(badPlugStore.createFullBackupBuffer()).toString('utf8'));
  badPlugBak.pluginBundles['school.bad'] = JSON.stringify({ id: 'school.bad', version: '1.0.0', hasNodeRuntime: false, manifest: {}, files: {} });
  assert.throws(() => other.restoreFullBackupBuffer(Buffer.from(JSON.stringify(badPlugBak))));
  assert.equal(other.signing.publicKeyBase64, otherOriginalKey);
  badPlugStore.db.close();
  // Missing table in backup SQLite must be rejected without touching live DB/key
  const { DatabaseSync } = await import('node:sqlite');
  const missingTblPath = join(tmpdir(), `zyt-missing-${Date.now()}.db`);
  writeFileSync(missingTblPath, Buffer.from(goodRaw.sqliteBase64, 'base64'));
  const mtDb = new DatabaseSync(missingTblPath);
  mtDb.exec('DROP TABLE ai_usage_logs');
  mtDb.close();
  const missingTblBak = { ...goodRaw, sqliteBase64: readFileSync(missingTblPath).toString('base64') };
  assert.throws(() => other.restoreFullBackupBuffer(Buffer.from(JSON.stringify(missingTblBak))));
  assert.equal(other.signing.publicKeyBase64, otherOriginalKey);
  // Valid restore succeeds and preserves data + signing key
  other.restoreFullBackupBuffer(upgraded.createFullBackupBuffer());
  assert.equal(other.signing.publicKeyBase64, key);
  assert.equal(other.db.prepare("SELECT name FROM classes WHERE id='cls_legacy'").get().name, '高二(8)班');
  const payload = 'device-state';
  assert.ok(upgraded.signing.verify(payload,other.signing.sign(payload)));
  upgraded.db.close();
  other.db.close();

  // Authentic standalone old-DDL legacy SQLite database (created without machine_id/mac_address) upgrades cleanly
  const rawOldDir = mkdtempSync(join(tmpdir(), 'zyt-rawold-'));
  const rawDb = new DatabaseSync(join(rawOldDir, 'control.db'));
  rawDb.exec(`
    CREATE TABLE classes (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, join_code TEXT NOT NULL, read_code TEXT NOT NULL, edit_code TEXT NOT NULL, enroll_code TEXT NOT NULL DEFAULT '', public_read INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0, board_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, class_id TEXT, token_hash TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'active', enrolled_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL);
    CREATE TABLE pairings (id TEXT PRIMARY KEY, code TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', device_name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    PRAGMA user_version = 1;
  `);
  rawDb.prepare(`INSERT INTO classes (id,name,slug,join_code,read_code,edit_code,enroll_code,public_read,revision,board_json,created_at,updated_at) VALUES ('c1','高一(9)班','g1-9','J9','R9','E9','N9',0,1,'{"revision":1,"subjects":[],"archivedSubjects":[],"days":{"2026-12-20":{"chinese":[{"id":"x1","book":"古文观止"}]}}}',?,?)`).run(now, now);
  rawDb.prepare(`INSERT INTO devices (id,name,class_id,token_hash,status,enrolled_at,last_seen_at) VALUES ('d1','高一9班大屏','c1','tokhash9','active',?,?)`).run(now, now);
  rawDb.close();
  const migratedOld = openDatabase(rawOldDir);
  assert.equal(migratedOld.db.prepare("SELECT name FROM classes WHERE id='c1'").get().name, '高一(9)班');
  assert.equal(migratedOld.db.prepare("SELECT name FROM devices WHERE id='d1'").get().name, '高一9班大屏');
  assert.ok(migratedOld.db.prepare('PRAGMA table_info(devices)').all().some((c) => c.name === 'machine_id'));
  assert.ok(migratedOld.db.prepare('PRAGMA table_info(devices)').all().some((c) => c.name === 'mac_address'));
  migratedOld.db.close();
});

test('security regressions: enroll identity, PUBLIC_READ override, AI policy/quota, readOnlyMode, policy JSON validation & command bounds', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-sec-'));
  const base = await startServer(t, {
    DATA_DIR: dir,
    AUTH_CODE: '123456',
    PUBLIC_READ: '1',
    AI_UPSTREAM_URL: 'https://llm.example/v1/chat/completions',
    AI_UPSTREAM_KEY: 'sk-test-key',
    AI_MODEL: 'test-model',
  });
  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orgName: '安全测试中学',
      username: 'admin',
      password: 'strong-password-2026',
      initialClasses: ['高三(1)班'],
    }),
  });
  assert.equal(setupRes.status, 200);
  const cookie = setupRes.headers.get('set-cookie').split(';')[0];
  const adminCall = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { Cookie: cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const allCls = (await adminCall('GET', '/api/v1/admin/classes')).json;
  const cls = allCls.find((c) => c.name === '高三(1)班') || allCls[0];
  const defaultCls = allCls.find((c) => c.id === 'default');
  assert.ok(defaultCls);

  // 1. Empty machineId + macAddress rejected on all enrollment paths
  const inv = (await adminCall('POST', '/api/v1/admin/invites', { classId: cls.id, maxUses: 2, expiresHours: 24 })).json;
  assert.equal((await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, deviceName: '空标识机' }),
  })).status, 400);
  assert.equal((await fetch(base + '/api/v1/enroll/class', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ classId: cls.id, enrollCode: cls.enrollCode, deviceName: '空标识机' }),
  })).status, 400);
  assert.equal((await fetch(base + '/api/v1/enroll/pair/request', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceName: '空标识机' }),
  })).status, 400);

  // Enroll a real device with hardware identity
  const enr = await (await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, machineId: 'M-SEC-1', macAddress: 'aa:bb:cc:dd:ee:01', deviceName: '测试机1' }),
  })).json();
  assert.ok(enr.deviceToken);

  // 2. PUBLIC_READ=1 must NOT override admin disabling publicRead / publicWebBoard
  assert.equal((await fetch(base + '/v1/public')).status, 200);
  await adminCall('PATCH', `/api/v1/admin/classes/${defaultCls.id}`, { publicRead: false });
  assert.equal((await fetch(base + '/v1/public')).status, 403);
  assert.equal((await fetch(base + '/v1/changes')).status, 404);
  await adminCall('PATCH', `/api/v1/admin/classes/${defaultCls.id}`, { publicRead: true });
  assert.equal((await fetch(base + '/v1/public')).status, 200);
  await adminCall('PUT', '/api/v1/admin/org', { publicWebBoard: false });
  assert.equal((await fetch(base + '/v1/public')).status, 403);
  assert.equal((await fetch(base + '/v1/changes')).status, 404);
  await adminCall('PUT', '/api/v1/admin/org', { publicWebBoard: true });

  // 3. Edit code cannot invoke AI; allowAiLab=false blocks device AI; concurrent quota enforced
  const editAi = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + cls.editCode, 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(editAi.status, 403);

  await adminCall('PUT', '/api/v1/admin/ai/config', {
    enabled: true,
    allowAiLab: true,
    dailyQuotaPerClass: 1,
    llmProviders: [{ name: 'test', baseUrl: 'https://llm.example/v1', apiKey: 'sk-test-key', model: 'test-model', enabled: true }],
  });
  await adminCall('PUT', '/api/v1/admin/policies?scope=global', { allowAiLab: false });
  const blockedAi = await fetch(base + '/api/v1/device/ai/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + enr.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(blockedAi.status, 403);

  await adminCall('PUT', '/api/v1/admin/policies?scope=global', { allowAiLab: true });
  const nativeFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (String(url).startsWith('https://llm.example/')) {
      await new Promise((r) => setTimeout(r, 40));
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    }
    return nativeFetch(url, opts);
  });
  const callAi = () => nativeFetch(base + '/api/v1/device/ai/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + enr.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
  });
  const [ai1, ai2] = await Promise.all([callAi(), callAi()]);
  assert.deepEqual([ai1.status, ai2.status].sort((a, b) => a - b), [200, 429]);

  // 4. readOnlyMode blocks mobile/web/v1 writes
  await adminCall('PUT', '/api/v1/admin/policies?scope=global', { readOnlyMode: true });
  const unlock = await (await nativeFetch(base + `/api/v1/public/classes/${cls.id}/unlock`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: cls.editCode }),
  })).json();
  assert.ok(unlock.token);
  const roPut = await nativeFetch(base + `/api/v1/public/classes/${cls.id}/board`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + unlock.token, 'content-type': 'application/json' },
    body: JSON.stringify({ revision: 0, subjects: [], archivedSubjects: [], days: {} }),
  });
  assert.equal(roPut.status, 403);
  const roV1 = await nativeFetch(base + '/v1/homework', {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + cls.editCode, 'content-type': 'application/json' },
    body: JSON.stringify({ revision: 0, subjects: [], archivedSubjects: [], days: {} }),
  });
  assert.equal(roV1.status, 403);

  // 5. Invalid managedSubjects / managedWords / cardStyleCustom JSON rejected with 400
  assert.equal((await adminCall('PUT', '/api/v1/admin/policies?scope=global', {
    managedSubjects: [{ id: 'bad id!', name: '' }],
  })).status, 400);
  assert.equal((await adminCall('PUT', '/api/v1/admin/policies?scope=global', {
    managedWords: { math: [123] },
  })).status, 400);
  assert.equal((await adminCall('PUT', '/api/v1/admin/policies?scope=global', {
    cardStyleCustom: { radius: -99 },
  })).status, 400);

  // 6. Command ttlSec=-1 rejected, missing targetId rejected, cross-device ack rejected
  assert.equal((await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'global', type: 'sync_now', ttlSec: -1,
  })).status, 400);
  assert.equal((await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'device', targetId: 'nonexistent-dev', type: 'sync_now',
  })).status, 404);
  const cmdRes = await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'device', targetId: enr.deviceId, type: 'sync_now', ttlSec: 60,
  });
  assert.equal(cmdRes.status, 201);
  const enr2 = await (await nativeFetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, machineId: 'M-SEC-2', macAddress: 'aa:bb:cc:dd:ee:02', deviceName: '测试机2' }),
  })).json();
  const badAck = await nativeFetch(base + `/api/v1/device/commands/${cmdRes.json.id}/ack`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + enr2.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ ok: true }),
  });
  assert.equal(badAck.status, 403);

  // 7. Round 2 regressions: dailyQuotaPerClass=0 blocks, nonexistent policy/announcement targetId rejected, bulk revoke invites, structured device rejections
  await adminCall('PUT', '/api/v1/admin/ai/config', {
    enabled: true,
    allowAiLab: true,
    dailyQuotaPerClass: 0,
    llmProviders: [{ name: 'test', baseUrl: 'https://llm.example/v1', apiKey: 'sk-test-key', model: 'test-model', enabled: true }],
  });
  assert.equal((await callAi()).status, 429);
  assert.equal((await adminCall('PUT', '/api/v1/admin/policies?scope=class&targetId=nonexistent-cls', { theme: 'dark' })).status, 404);
  assert.equal((await adminCall('POST', '/api/v1/admin/announcements', { scope: 'device', targetId: 'nonexistent-dev', text: 'hi' })).status, 404);
  await nativeFetch(base + '/api/v1/device/heartbeat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + enr.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ appVersion: '2.0.0', rejections: ['插件 broken 签名无效'] }),
  });
  const devs = (await adminCall('GET', '/api/v1/admin/devices')).json;
  assert.deepEqual(devs.find((d) => d.id === enr.deviceId).rejections, ['插件 broken 签名无效']);
  const revAll = await adminCall('POST', '/api/v1/admin/invites/revoke-all');
  assert.equal(revAll.status, 200);
  assert.ok(revAll.json.revokedCount >= 1);
});

test('only one overlapping setup request can commit', async t => {
  const base=await startServer(t,{DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-setup-'))});
  const {request}=await import('node:http');
  const url=base+'/api/v1/admin/setup';
  const slow=request(url,{method:'POST',headers:{'content-type':'application/json'}});
  const reply=once(slow,'response');
  slow.write('{"orgName":"A","username":"first",');
  const fast=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({orgName:'B',username:'second',password:'test-123456789'})});
  assert.equal(fast.status,200);
  slow.end('"password":"test-123456789"}');
  assert.equal((await reply)[0].statusCode,409);
});

test('only official digests qualify upstream updates and a class policy cannot leak a release', async t => {
  const {createUpdateService}=await import('./src/updates.mjs');
  const store=openDatabase(mkdtempSync(join(tmpdir(),'zyt-signed-')));
  const updates=createUpdateService(store,{notifyUpdatePolicyChanged(){}});
  updates.updatePolicy({mode:'latest',scope:'classes',targetClassIds:['a']});
  let digest='';
  t.mock.method(globalThis,'fetch', async url=>{
    assert.ok(url.startsWith('https://api.github.com/') || url.startsWith('https://gitee.com/api/v5/'));
    if (url.startsWith('https://gitee.com/')) return new Response('not found', { status: 404 });
    return Response.json([{tag_name:'v2.1.0',assets:[
      {name:'app-linux.tar.gz',size:100,digest,browser_download_url:'https://github.com/school/app/releases/download/v2.1.0/app-linux.tar.gz'}
    ]}]);
  });
  const releaseFor = classId=>updates.resolveForDevice({classId,platform:'linux'}).release;
  await updates.syncFromGithub();
  assert.equal(releaseFor('a').assets.length,0);
  digest='sha256:'+'a'.repeat(64);
  await updates.syncFromGithub();
  assert.equal(releaseFor('a').assets[0].sha256,'a'.repeat(64));
  assert.equal(releaseFor('b'),null);
  store.db.exec('PRAGMA user_version=3');
  const dir=store.dataDir;
  store.close();
  const reopened=openDatabase(dir);
  try {
    assert.equal(reopened.db.prepare('SELECT sha256 FROM update_assets').get().sha256,'');
  } finally {reopened.close();}
});

test('mobile QR handoff tickets, persistent HttpOnly web sessions, logout revocation & readOnly policy', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-qr-'));
  const base = await startServer(t, { DATA_DIR: dir });

  // Setup org + private class + enroll 2 devices
  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orgName: '扫码测试中学',
      username: 'admin',
      password: 'admin-password-123',
      initialClasses: [{ name: '高一1班', grade: '高一', publicRead: false }],
    }),
  });
  assert.equal(setupRes.status, 200);
  const adminToken = (await setupRes.json()).token;
  const adminHeaders = { Authorization: 'Bearer ' + adminToken, 'content-type': 'application/json' };

  const classes = await (await fetch(base + '/api/v1/admin/classes', { headers: adminHeaders })).json();
  const cls = classes[0];
  const inv = await (await fetch(base + '/api/v1/admin/invites', {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ classId: cls.id, maxUses: 5 }),
  })).json();

  const dev1 = await (await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, machineId: 'QR-DEV-1', macAddress: 'aa:bb:cc:dd:ee:11', deviceName: '一班白板' }),
  })).json();
  const dev2 = await (await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, machineId: 'QR-DEV-2', macAddress: 'aa:bb:cc:dd:ee:12', deviceName: '备用白板' }),
  })).json();

  // 1. Device 1 creates first QR ticket, then creates second (auto-revoking first unclaimed ticket)
  const qr1 = await (await fetch(base + '/api/v1/device/mobile-access', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'edit', ttlSec: 120 }),
  })).json();
  assert.equal(qr1.ok, true);
  assert.match(qr1.qrUrl, /\/m\/\?class=.*#qr=zt_qr_/);
  assert.ok(!qr1.qrUrl.includes(dev1.deviceToken), 'QR URL must never contain deviceToken');
  assert.ok(!qr1.qrUrl.includes(cls.editCode), 'QR URL must never contain raw editCode');

  const qr2 = await (await fetch(base + '/api/v1/device/mobile-access', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'edit', ttlSec: 120 }),
  })).json();
  assert.equal(qr2.ok, true);

  // Device 2 must not be able to poll or revoke Device 1's ticket
  assert.equal((await fetch(base + `/api/v1/device/mobile-access/${qr2.ticketId}`, {
    headers: { Authorization: 'Bearer ' + dev2.deviceToken },
  })).status, 404);

  // First ticket was auto-revoked when qr2 was issued
  const ticket1 = qr1.qrUrl.split('#qr=')[1];
  const badRedeem1 = await fetch(base + '/api/v1/public/mobile-qr/redeem', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: ticket1 }),
  });
  assert.equal(badRedeem1.status, 401);

  // Poll qr2 before scan -> pending
  const pollBefore = await (await fetch(base + `/api/v1/device/mobile-access/${qr2.ticketId}`, {
    headers: { Authorization: 'Bearer ' + dev1.deviceToken },
  })).json();
  assert.equal(pollBefore.status, 'pending');
  assert.equal(pollBefore.canRevokeSession, false);

  // 2. Redeem qr2 once -> sets 30d HttpOnly zyt_web cookie & returns revocable web token
  const ticket2 = qr2.qrUrl.split('#qr=')[1];
  const redeemRes = await fetch(base + '/api/v1/public/mobile-qr/redeem', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: ticket2 }),
  });
  assert.equal(redeemRes.status, 200);
  const setCookie = redeemRes.headers.get('set-cookie') || '';
  assert.match(setCookie, /zyt_web=zt_web_/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Max-Age=2592000/);
  const redeemed = await redeemRes.json();
  assert.equal(redeemed.role, 'edit');
  assert.equal(redeemed.editable, true);
  assert.equal(redeemed.classId, cls.id);

  // Replay of qr2 MUST fail (single-use atomic claim)
  const replay = await fetch(base + '/api/v1/public/mobile-qr/redeem', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: ticket2 }),
  });
  assert.equal(replay.status, 401);

  // 3. Mobile edits homework using ONLY the persisted HttpOnly cookie (no Authorization header, no auth code!)
  const webCookie = setCookie.split(';')[0];
  const classesWithCookie = await (await fetch(base + '/api/v1/public/classes', {
    headers: { Cookie: webCookie },
  })).json();
  assert.deepEqual(classesWithCookie.session, { classId: cls.id, role: 'edit' });
  assert.equal(classesWithCookie.classes.length, 1);

  const addRes = await fetch(base + `/api/v1/public/classes/${cls.id}/items`, {
    method: 'POST',
    headers: { Cookie: webCookie, 'content-type': 'application/json' },
    body: JSON.stringify({
      date: '2026-12-24',
      subject: 'math',
      item: { id: 'qr-hw-1', book: '导学案', detail: 'P10', due: '明天交', note: '', ts: 1 },
    }),
  });
  assert.equal(addRes.status, 200);

  // Device poll now reports claimed + canRevokeSession=true
  const pollClaimed = await (await fetch(base + `/api/v1/device/mobile-access/${qr2.ticketId}`, {
    headers: { Authorization: 'Bearer ' + dev1.deviceToken },
  })).json();
  assert.equal(pollClaimed.status, 'claimed');
  assert.equal(pollClaimed.canRevokeSession, true);

  // 4. Device revokes the issued mobile session -> mobile cookie immediately rejected
  const revokeRes = await fetch(base + `/api/v1/device/mobile-access/${qr2.ticketId}?revokeSession=1`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken },
  });
  assert.equal(revokeRes.status, 200);
  assert.equal((await revokeRes.json()).revokedSession, true);

  const afterRevoke = await fetch(base + `/api/v1/public/classes/${cls.id}/board`, {
    headers: { Cookie: webCookie },
  });
  assert.equal(afterRevoke.status, 403);

  // 5. Class unlock emits persistent HttpOnly cookie, and /api/v1/public/logout revokes & clears it
  const unlockRes = await fetch(base + '/api/v1/public/unlock-by-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: cls.editCode }),
  });
  assert.equal(unlockRes.status, 200);
  const unlockCookie = (unlockRes.headers.get('set-cookie') || '').split(';')[0];
  assert.match(unlockCookie, /^zyt_web=zt_web_/);

  const logoutRes = await fetch(base + '/api/v1/public/logout', {
    method: 'POST',
    headers: { Cookie: unlockCookie },
  });
  assert.equal(logoutRes.status, 200);
  assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/);
  assert.equal((await fetch(base + `/api/v1/public/classes/${cls.id}/board`, {
    headers: { Cookie: unlockCookie },
  })).status, 403);

  // 6. Central Control readOnlyMode forces mobile QR tickets to read-only
  await fetch(base + '/api/v1/admin/policies?scope=global', {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ readOnlyMode: true }),
  });
  const qrRo = await (await fetch(base + '/api/v1/device/mobile-access', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'edit' }),
  })).json();
  assert.equal(qrRo.role, 'read');
  assert.equal(qrRo.readOnlyForced, true);
  const redeemRo = await (await fetch(base + '/api/v1/public/mobile-qr/redeem', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: qrRo.qrUrl.split('#qr=')[1] }),
  })).json();
  assert.equal(redeemRo.role, 'read');
  assert.equal(redeemRo.editable, false);
});

test('server update service syncs releases from Gitee source and respects updateSource policy', async t => {
  const { createUpdateService } = await import('./src/updates.mjs');
  const store = openDatabase(mkdtempSync(join(tmpdir(), 'zyt-gitee-upd-')));
  const updates = createUpdateService(store, { notifyUpdatePolicyChanged() {} });
  try {
    const pol = updates.updatePolicy({ mode: 'latest', scope: 'global', updateSource: 'gitee' });
    assert.equal(pol.updateSource, 'gitee');

    const requested = [];
    t.mock.method(globalThis, 'fetch', async (url) => {
      requested.push(String(url));
      return Response.json([
        {
          tag_name: 'v2.0.2',
          prerelease: false,
          body: 'Gitee mirror release',
          created_at: '2026-12-20T00:00:00Z',
          assets: [
            {
              name: 'v2.0.2.tar.gz',
              browser_download_url: 'https://gitee.com/x3678/zuoyetie-flutter/repository/archive/v2.0.2.tar.gz',
            },
            {
              name: 'v2.0.2.zip',
              browser_download_url: 'https://gitee.com/x3678/zuoyetie-flutter/repository/archive/v2.0.2.zip',
            },
            {
              name: 'Zuoyetie-2.0.2-windows-x64.zip',
              browser_download_url: 'https://gitee.com/x3678/zuoyetie-flutter/releases/download/v2.0.2/Zuoyetie-2.0.2-windows-x64.zip',
            },
            {
              name: 'Zuoyetie-2.0.2-windows-x64.zip.sha256',
              browser_download_url: 'https://gitee.com/x3678/zuoyetie-flutter/releases/download/v2.0.2/Zuoyetie-2.0.2-windows-x64.zip.sha256',
            },
          ],
        },
      ]);
    });

    const synced = await updates.syncFromGithub();
    assert.equal(synced.source, 'Gitee');
    assert.equal(synced.syncedCount, 1);
    assert.ok(requested[0].startsWith('https://gitee.com/api/v5/repos/x3678/zuoyetie-flutter/releases'));
    assert.equal(synced.releases[0].tagName, 'v2.0.2');
    assert.equal(synced.releases[0].htmlUrl, 'https://gitee.com/x3678/zuoyetie-flutter/releases/tag/v2.0.2');
    assert.equal(synced.releases[0].assets.length, 1);
    assert.equal(synced.releases[0].assets[0].name, 'Zuoyetie-2.0.2-windows-x64.zip');
  } finally {
    store.close();
  }
});

// Helper to build a minimal valid ZIP (.ztp) buffer in memory for testing .ztp upload
function buildTestZip(entries) {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[i] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const compBuf = deflateRawSync(dataBuf);
    const crc = crc32(dataBuf);
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, compBuf);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centrals.push(central);
    offset += local.length + compBuf.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(centrals.length, 8);
  eocd.writeUInt16LE(centrals.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

test('v3 central upgrades: theme packs, .ztp zip plugins, batch targets, live preview, admin SSE, backup & brotli', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-v3-'));
  const base = await startServer(t, { DATA_DIR: dir });

  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orgName: '青松实验中学',
      username: 'admin',
      password: 'strong-password-2026',
      initialClasses: [
        { name: '初一(1)班', grade: '初一', publicRead: true },
        { name: '初一(2)班', grade: '初一', publicRead: true },
      ],
    }),
  });
  assert.equal(setupRes.status, 200);
  const cookie = setupRes.headers.get('set-cookie').split(';')[0];
  const adminCall = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { Cookie: cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null), headers: res.headers };
  };

  const classes = (await adminCall('GET', '/api/v1/admin/classes')).json;
  const cls1 = classes.find((c) => c.name === '初一(1)班');
  const cls2 = classes.find((c) => c.name === '初一(2)班');
  const inv = (await adminCall('POST', '/api/v1/admin/invites', { maxUses: 10 })).json;
  const dev1 = await (await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, classId: cls1.id, machineId: 'V3-M1', macAddress: 'aa:bb:cc:dd:ee:31', deviceName: '初一1班大屏' }),
  })).json();
  const dev2 = await (await fetch(base + '/api/v1/enroll/invite', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ inviteCode: inv.code, classId: cls2.id, machineId: 'V3-M2', macAddress: 'aa:bb:cc:dd:ee:32', deviceName: '初一2班大屏' }),
  })).json();
  assert.ok(dev1.deviceToken && dev2.deviceToken);

  // 1. Starter theme packs + custom .zytheme validation & Ed25519 signed delivery
  const starters = await adminCall('POST', '/api/v1/admin/themes/install-starters');
  assert.equal(starters.status, 200);
  assert.ok(starters.json.themes.length >= 4);

  assert.equal((await adminCall('POST', '/api/v1/admin/themes', {
    pack: { schema: 1, id: 'light', name: 'Illegal built-in overwrite', base: 'light' },
  })).status, 400);

  const customTheme = await adminCall('POST', '/api/v1/admin/themes', {
    pack: {
      schema: 1,
      id: 'campus_mint',
      name: '青松护眼主题',
      author: '电教组',
      version: '1.0.0',
      description: '全校统一护眼配色',
      base: 'light',
      colors: {
        surface: '#EEF7F2',
        surfaceContainerLow: '#FFFFFF',
        surfaceContainer: '#E4F2EA',
        primary: '#0F766E',
        onSurface: '#0F2924',
        onSurfaceVariant: '#4B6B63',
        outlineVariant: '#C6E2D5',
      },
      board: { layout: 'columns', top: '#EAF6F0', bottom: '#F5FBF8', gutter: 14 },
      card: { radius: 22, border: 1.5, shadow: 12, padding: 1.05, gap: 1.1, fill: '#FFFFFF', accent: '#0F766E', stripe: true, divider: true },
    },
    assignments: [{ scope: 'class', targetId: cls1.id, mode: 'apply' }],
  });
  assert.equal(customTheme.status, 201);
  assert.equal(customTheme.json.id, 'campus_mint');

  // Policy accepts custom theme ID and normalizes #hex card colors to ARGB ints for Flutter!
  const batchPol = await adminCall('PUT', '/api/v1/admin/policies/batch', {
    targets: [
      { scope: 'class', targetId: cls1.id },
      { scope: 'class', targetId: cls2.id },
    ],
    patch: {
      theme: 'campus_mint',
      customTitleBadge: '初一年级统一看板',
      cardStylePreset: 'custom',
      cardStyleCustom: { radius: 20, border: 1.5, shadow: 14, padding: 1.05, gap: 1.1, fill: '#F0FDFA', accent: '#0F766E' },
    },
  });
  assert.equal(batchPol.status, 200);
  assert.equal(batchPol.json.count, 2);

  // Assign theme to cls2 via multi-target assign without clobbering cls1
  const assignTh = await adminCall('POST', '/api/v1/admin/themes/campus_mint/assign-targets', {
    targets: [{ scope: 'class', targetId: cls2.id }],
    mode: 'lock',
  });
  assert.equal(assignTh.status, 200);
  assert.equal(assignTh.json.assignments.length, 2);

  // Device 1 state contains signed themes + Ed25519 signature verifies + pack downloads cleanly
  const state1 = await (await fetch(base + '/api/v1/device/state', {
    headers: { Authorization: 'Bearer ' + dev1.deviceToken },
  })).json();
  assert.equal(state1.policy.theme, 'campus_mint');
  assert.ok(Array.isArray(state1.themes) && state1.themes.length === 1);
  assert.equal(state1.themes[0].id, 'campus_mint');
  assert.equal(state1.themes[0].mode, 'apply');
  assert.ok(state1.themes[0].signature);
  const packRes = await fetch(base + state1.themes[0].downloadUrl, {
    headers: { Authorization: 'Bearer ' + dev1.deviceToken },
  });
  assert.equal(packRes.status, 200);
  const packJson = await packRes.json();
  assert.equal(packJson.id, 'campus_mint');
  assert.equal(packJson.colors.primary, '#0F766E');

  // Public board also returns policy + themePack for unified Web/Android rendering
  const pubBoard = await (await fetch(base + `/api/v1/public/classes/${cls1.slug}/board`)).json();
  assert.equal(pubBoard.policy.theme, 'campus_mint');
  assert.equal(pubBoard.policy.customTitleBadge, '初一年级统一看板');
  assert.equal(pubBoard.themePack.id, 'campus_mint');

  // 2. Legacy .ztp ZIP plugins are deprecated in v2.1.0 (410 Gone); unified .mortise upload & multi-target assign work cleanly
  const ztpBuf = buildTestZip({
    'my-plug/manifest.json': JSON.stringify({
      schemaVersion: 3,
      id: 'school.zip-demo',
      name: '压缩包示例插件',
      version: '1.2.0',
      description: '从 .ztp 安装',
      permissions: ['homework:read', 'dock:page', 'board:widget'],
      dockButton: { label: '值日', icon: 'groups' },
    }),
    'my-plug/page.html': '<div>Hello</div>',
  });
  const ztpRes = await fetch(base + '/api/v1/admin/plugins/upload-ztp', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
    body: ztpBuf,
  });
  assert.equal(ztpRes.status, 410, 'legacy .ztp upload must return 410 Gone');

  const legacySceneZip = buildTestZip({
    'manifest.json': JSON.stringify({
      schemaVersion: 3,
      id: 'school.scene',
      name: 'Scene',
      version: '1.0.0',
      permissions: ['ui:slots'],
      extension: { api: 1, views: [{ slot: 'before', size: [80, 20], draw: [{ kind: 'text', text: 'hello', w: 80, h: 20 }] }] },
    }),
  });
  assert.equal(
    (await fetch(base + '/api/v1/admin/plugins/upload-ztp', { method: 'POST', headers: { Cookie: cookie }, body: legacySceneZip })).status,
    410,
    'legacy zyt.scene.1 .ztp must return 410 Gone'
  );

  // Valid Mortise package uploads cleanly (via /upload-mortise or /upload-ztp), supports multi-target assign, and verifies Ed25519 signature
  const buildStoredZip = (entries) => {
    const body = [];
    const index = [];
    let offset = 0;
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[i] = c >>> 0;
    }
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    for (const [name, content] of Object.entries(entries)) {
      const filename = Buffer.from(name, 'ascii');
      const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(33, 12);
      header.writeUInt32LE(crc32(data), 14);
      header.writeUInt32LE(data.length, 18);
      header.writeUInt32LE(data.length, 22);
      header.writeUInt16LE(filename.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      header.copy(central, 6, 4);
      central.writeUInt32LE(offset, 42);
      index.push(central, filename);
      body.push(header, filename, data);
      offset += header.length + filename.length + data.length;
    }
    const cdir = Buffer.concat(index);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(entries).length, 8);
    end.writeUInt16LE(Object.keys(entries).length, 10);
    end.writeUInt32LE(cdir.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...body, cdir, end]);
  };
  const mortiseDemoBuf = buildStoredZip({
    'manifest.json': JSON.stringify({
      id: 'school.mortise-demo',
      version: '1.2.0',
      permissions: ['theme:write'],
      theme: { title: 'Mortise 示例扩展', accent: '#0F766E' },
    }),
  });
  const mortiseUp = await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
    body: mortiseDemoBuf,
  });
  assert.equal(mortiseUp.status, 201);
  const mortiseJson = await mortiseUp.json();
  assert.equal(mortiseJson.id, 'school.mortise-demo');
  assert.equal(mortiseJson.deprecated, false);

  const assignPlug = await adminCall('POST', '/api/v1/admin/plugins/school.mortise-demo/assign-targets', {
    targets: [
      { scope: 'class', targetId: cls1.id },
      { scope: 'device', targetId: dev2.deviceId },
    ],
    mode: 'required',
  });
  assert.equal(assignPlug.status, 200);
  assert.equal(assignPlug.json.assignments.length, 2);

  const stateFor = async (dev, modern = true) =>
    (
      await (
        await fetch(base + '/api/v1/device/state', {
          headers: { Authorization: 'Bearer ' + dev.deviceToken, ...(modern ? { 'X-Zyt-Mortise': '1' } : {}) },
        })
      ).json()
    ).plugins.find((p) => p.id === 'school.mortise-demo');
  assert.equal(await stateFor(dev1, false), undefined);
  const { signature, ...directive } = await stateFor(dev1, true);
  assert.equal(directive.version, '1.2.0');
  const bundle = await (
    await fetch(base + directive.downloadUrl, {
      headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'X-Zyt-Mortise': '1' },
    })
  ).json();
  const core = Object.fromEntries(['id', 'version', 'hasNodeRuntime', 'manifest', 'files'].map((k) => [k, bundle[k]]));
  assert.equal(createHash('sha256').update(JSON.stringify(core)).digest('hex'), directive.sha256);
  const { signingPublicKey } = await (await fetch(base + '/api/v1/bootstrap')).json();
  const key = createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(signingPublicKey, 'base64')]),
    format: 'der',
    type: 'spki',
  });
  const verifyMortise = (payload, sig) => cryptoVerify(null, Buffer.from(payload), key, Buffer.from(sig, 'base64'));
  assert.ok(verifyMortise('plugin:v2:' + JSON.stringify(directive), signature));
  assert.equal(verifyMortise('plugin:v2:' + JSON.stringify({ ...directive, mode: 'blocked' }), signature), false);
  assert.ok(verifyMortise('plugin:school.mortise-demo:1.2.0:' + directive.sha256, bundle.signature));

  // 3. Batch commands + batch announcements + live preview snapshot
  const batchCmd = await adminCall('POST', '/api/v1/admin/commands/batch', {
    targets: [
      { scope: 'device', targetId: dev1.deviceId },
      { scope: 'device', targetId: dev2.deviceId },
    ],
    type: 'popup',
    payload: { title: '通知', text: '大课间操集合' },
  });
  assert.equal(batchCmd.status, 201);
  assert.equal(batchCmd.json.count, 2);

  const batchAnn = await adminCall('POST', '/api/v1/admin/announcements/batch', {
    targets: [
      { scope: 'class', targetId: cls1.id },
      { scope: 'class', targetId: cls2.id },
    ],
    text: '明日上午 8:00 升旗仪式',
    level: 'info',
  });
  assert.equal(batchAnn.status, 201);
  assert.equal(batchAnn.json.count, 2);

  // Rich heartbeat telemetry + Admin Preview API
  await fetch(base + '/api/v1/device/heartbeat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({
      appVersion: '2.1.0',
      themeName: 'campus_mint',
      mode: 'board',
      viewport: '1920x1080',
      installedThemes: [{ id: 'campus_mint', version: '1.0.0' }],
    }),
  });
  const preview = await adminCall('GET', `/api/v1/admin/preview?scope=device&targetId=${encodeURIComponent(dev1.deviceId)}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.json.device.name, '初一1班大屏');
  assert.equal(preview.json.policy.theme, 'campus_mint');
  assert.equal(preview.json.themePack.id, 'campus_mint');
  assert.equal(preview.json.announcements.length, 1);
  assert.equal(preview.json.plugins.some((p) => p.id === 'school.mortise-demo'), true);

  // 4. Admin SSE stream receives live heartbeat event
  const ac = new AbortController();
  const sseRes = await fetch(base + '/api/v1/admin/events', { headers: { Cookie: cookie }, signal: ac.signal });
  assert.equal(sseRes.status, 200);
  const reader = sseRes.body.getReader();
  const dec = new TextDecoder();
  let sseText = '';
  const readUntil = async (needle) => {
    for (let i = 0; i < 20; i++) {
      if (sseText.includes(needle)) return true;
      const { value, done } = await reader.read();
      if (done) break;
      sseText += dec.decode(value, { stream: true });
    }
    return sseText.includes(needle);
  };
  assert.equal(await readUntil('event: connected'), true);
  await fetch(base + '/api/v1/device/heartbeat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + dev1.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ appVersion: '2.1.0', themeName: 'campus_mint' }),
  });
  assert.equal(await readUntil('event: device_heartbeat'), true);
  ac.abort();

  // 5. Full backup & restore preserves theme packs
  const bakBuf = Buffer.from(await (await fetch(base + '/api/v1/admin/backup', { headers: { Cookie: cookie } })).arrayBuffer());
  const restoreDir = mkdtempSync(join(tmpdir(), 'zyt-v3-restore-'));
  const restored = openDatabase(restoreDir);
  try {
    restored.restoreFullBackupBuffer(bakBuf);
    const row = restored.db.prepare("SELECT id, name FROM theme_packs WHERE id = 'campus_mint'").get();
    assert.equal(row?.name, '青松护眼主题');
  } finally {
    restored.close();
  }

  // 6. Brotli compression on static assets
  const brRes = await fetch(base + '/admin/app.js', { headers: { 'Accept-Encoding': 'br' } });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.headers.get('content-encoding'), 'br');
  const rawBuf = Buffer.from(await brRes.arrayBuffer());
  assert.ok(rawBuf.length > 0);
});

test('v3 regressions: theme specificity precedence, ETag on in-place pack edit, policy locks, atomic batch & PUBLIC_RECENT_DAYS', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'zyt-v3-reg-'));
  const base = await startServer(t, { DATA_DIR: dir, PUBLIC_RECENT_DAYS: '12' });

  const setupRes = await fetch(base + '/api/v1/admin/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      orgName: '回归测试中学',
      username: 'admin',
      password: 'strong-password-2026',
    }),
  });
  assert.equal(setupRes.status, 200);
  const cookie = setupRes.headers.get('set-cookie').split(';')[0];
  const adminCall = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { Cookie: cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null), headers: res.headers };
  };

  // 1. PUBLIC_RECENT_DAYS populates org.publicWindowDays
  const orgRes = await adminCall('GET', '/api/v1/admin/org');
  assert.equal(orgRes.status, 200);
  assert.equal(orgRes.json.publicWindowDays, 12);

  // Create class
  const c1 = (await adminCall('POST', '/api/v1/admin/classes', { name: '高二3班', publicRead: true })).json;

  // 2. Upload two themes: class-level applied earlier, global applied later -> class must STILL win!
  const packClass = {
    schema: 1, id: 'cls_emerald', name: '班级翡翠', version: '1.0.0', base: 'light',
    colors: { surface: '#eef8f2', primary: '#0a7a48' },
  };
  const packGlobal = {
    schema: 1, id: 'glb_ocean', name: '全校海洋', version: '1.0.0', base: 'light',
    colors: { surface: '#eef4fb', primary: '#1b5da8' },
  };
  assert.equal((await adminCall('POST', '/api/v1/admin/themes', { pack: packClass })).status, 201);
  assert.equal((await adminCall('POST', '/api/v1/admin/themes/cls_emerald/assign-targets', {
    targets: [{ scope: 'class', targetId: c1.id }], mode: 'apply',
  })).status, 200);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal((await adminCall('POST', '/api/v1/admin/themes', { pack: packGlobal })).status, 201);
  assert.equal((await adminCall('POST', '/api/v1/admin/themes/glb_ocean/assign-targets', {
    targets: [{ scope: 'global' }], mode: 'apply',
  })).status, 200);

  // Also set policy locks & seatCount
  assert.equal((await adminCall('PUT', `/api/v1/admin/policies?scope=class&targetId=${encodeURIComponent(c1.id)}`, {
    lockScale: true, lockSubjects: true, allowClearDay: false, seatCount: 46, excludedSeats: [10],
  })).status, 200);

  // Unlock with editCode so authenticated policy fields (seatCount/excludedSeats) are returned
  const unlock = await fetch(base + '/api/v1/public/unlock-by-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: c1.editCode }),
  });
  assert.equal(unlock.status, 200);
  const { token } = await unlock.json();

  const denied = await fetch(base + '/api/v1/public/classes/' + c1.id + '/board', {
    method:'PUT', headers:{Authorization:'Bearer ' + token, 'content-type':'application/json'},
    body:JSON.stringify({revision:0,subjects:[],archivedSubjects:['math'],days:{}})
  });
  assert.equal(denied.status,403);
  const b1 = await fetch(base + `/api/v1/public/classes/${c1.id}/board`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(b1.status, 200);
  const etag1 = b1.headers.get('etag');
  const b1Json = await b1.json();
  assert.equal(b1Json.policy.theme, 'cls_emerald', 'class theme assignment must beat global');
  assert.equal(b1Json.policy.lockScale, true);
  assert.equal(b1Json.policy.allowClearDay, false);
  assert.equal(b1Json.policy.seatCount, 46);
  assert.deepEqual(b1Json.policy.excludedSeats, [10]);

  // 3. Edit cls_emerald in-place with SAME version -> ETag must change (no stale 304!)
  const editedPack = { ...packClass, colors: { surface: '#fff6e8', primary: '#b45a27' } };
  assert.equal((await adminCall('POST', '/api/v1/admin/themes', { pack: editedPack })).status, 201);
  const b2 = await fetch(base + `/api/v1/public/classes/${c1.id}/board`, {
    headers: { Authorization: `Bearer ${token}`, 'If-None-Match': etag1 },
  });
  assert.equal(b2.status, 200, 'in-place theme pack edit must invalidate ETag');
  const b2Json = await b2.json();
  assert.equal(b2Json.themePack.colors.primary, '#b45a27');

  // 4. Atomic batch announcements: invalid target #2 rolls back target #1
  const beforeAnns = (await adminCall('GET', '/api/v1/admin/announcements')).json.length;
  const badBatch = await adminCall('POST', '/api/v1/admin/announcements/batch', {
    targets: [{ scope: 'class', targetId: c1.id }, { scope: 'class', targetId: 'nonexistent-cls' }],
    text: '原子性测试公告',
  });
  assert.equal(badBatch.status, 404);
  const afterAnns = (await adminCall('GET', '/api/v1/admin/announcements')).json.length;
  assert.equal(afterAnns, beforeAnns, 'failed batch announcement must not commit partial rows');

  // 5. Update timing modes (idle / immediate / custom window) + signed restart_update command (single & batch)
  const devEnr = await fetch(base + '/api/v1/enroll/class', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enrollCode: c1.enrollCode, deviceName: '高二3班大屏', platform: 'windows', machineId: 'M-RST-1' }),
  });
  assert.equal(devEnr.status, 200);
  const devInfo = await devEnr.json();

  const idlePol = await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode: 'latest',
    timing: 'idle',
    windowStart: '19:30',
    windowEnd: '06:30',
    scope: 'classes',
    targetClassIds: [c1.id],
    allowSkip: false,
  });
  assert.equal(idlePol.status, 200);
  assert.equal(idlePol.json.policy.timing, 'idle');
  assert.equal(idlePol.json.policy.windowStart, '19:30');
  assert.equal(idlePol.json.policy.windowEnd, '06:30');

  const immPol = await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode: 'latest',
    timing: 'immediate',
    windowStart: '19:30',
    windowEnd: '06:30',
    scope: 'global',
    targetClassIds: [],
    allowSkip: false,
  });
  assert.equal(immPol.status, 200);
  assert.equal(immPol.json.policy.timing, 'immediate');

  const rstCmd = await adminCall('POST', '/api/v1/admin/commands', {
    scope: 'device',
    targetId: devInfo.deviceId,
    type: 'restart_update',
    payload: { force: true },
  });
  assert.equal(rstCmd.status, 201);
  assert.equal(rstCmd.json.type, 'restart_update');
  assert.ok(rstCmd.json.signature, 'restart_update command must be Ed25519 signed');

  const batchRst = await adminCall('POST', '/api/v1/admin/commands/batch', {
    targets: [{ scope: 'class', targetId: c1.id }],
    type: 'restart_update',
    payload: { force: true },
  });
  assert.equal(batchRst.status, 201);
  assert.equal(batchRst.json.count, 1);

  const stateFrom = async origin => (await fetch(origin + '/api/v1/device/state', {
    headers: { Authorization: 'Bearer ' + devInfo.deviceToken },
  })).json();
  const devState = await stateFrom(base);
  const parsedState = JSON.parse(devState.signedState);
  assert.equal(parsedState.update.timing, 'immediate');
  assert.ok(
    (devState.pendingCommands || []).some((c) => c.type === 'restart_update' && c.signature),
    'device must receive signed restart_update command in pendingCommands'
  );
  const cutoff = Date.now();
  const heldBase = await startServer(t, { DATA_DIR: dir, DEVICE_UPDATE_CUTOFF_MS: String(cutoff) });
  const held = JSON.parse((await stateFrom(heldBase)).signedState);
  assert.equal(held.update.mode, 'off');
  assert.equal(held.update.release, null);
  assert.equal(held.update.targetVersion, '');
  assert.ok(!held.pendingCommands.some(c => ['check_update','restart_update'].includes(c.type)));
  const original = JSON.parse((await stateFrom(base)).signedState);
  assert.equal(original.update.mode, 'latest');
  assert.ok(original.pendingCommands.some(c => c.type === 'restart_update'));
  const resumed = await adminCall('PUT', '/api/v1/admin/updates/policy', {
    mode:'pinned', targetVersion:'2.0.6', scope:'global',
  });
  assert.equal(resumed.status, 200);
  const fresh = JSON.parse((await stateFrom(heldBase)).signedState);
  assert.equal(fresh.update.mode, 'pinned');
  assert.ok(!fresh.pendingCommands.some(c => c.type === 'restart_update'));

});

test('on-demand caching shares the fetch with policy warmup and concurrent HTTP Range / HEAD requests', async t => {
  const { createUpdateService } = await import('./src/updates.mjs');
  const { createServer } = await import('node:http');
  const store = openDatabase(mkdtempSync(join(tmpdir(), 'zyt-on-demand-')));
  t.after(() => store.close());
  const bytes = Buffer.from('installer-data');
  const sha = createHash('sha256').update(bytes).digest('hex');
  const url = 'https://gitee.com/owner/repo/releases/download/v9/app-windows.zip';
  let pulls = 0;
  let corrupt = false;
  const http = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async location => {
    if (location.startsWith('https://gitee.com/api/')) return Response.json([
      { tag_name:'v9', assets: [
        { name:'app-windows.zip', browser_download_url:url },
        { name:'app-windows.zip.sha256', browser_download_url:url+'.sha256' }
      ] }
    ]);
    if (location === url+'.sha256') return new Response(sha);
    assert.equal(location, url);
    pulls++;
    await new Promise(resolve => setTimeout(resolve, 80));
    return new Response(corrupt ? Buffer.alloc(bytes.length) : bytes);
  });
  const progress = [];
  const service = createUpdateService(store, {
    notifyUpdatePolicyChanged() {},
    broadcastAdmin(name, e) { progress.push([name,e.progress.status]); }
  });
  const {releases} = await service.syncFromGithub();
  const id = releases[0].assets[0].id;
  assert.throws(() => service.updatePolicy({scope:'devices',targetDeviceIds:[],mode:'latest'}), /设备/);
  service.updatePolicy({scope:'devices',targetDeviceIds:['d1','d2'],mode:'pinned',targetVersion:'9'});
  assert.equal(service.canDownload(id,{deviceId:'d1',platform:'windows'}),true);
  assert.equal(service.canDownload(id,{deviceId:'other',platform:'windows'}),false);
  assert.equal(service.canDownload(id,{deviceId:'d1',platform:'linux'}),false);
  const task = service.cacheAssetToServer(id);
  assert.equal(task.done,service.cacheAssetToServer(id).done);
  assert.equal(task.progress.status,'downloading');
  const server = createServer((req,res) => service.streamAssetDownload(req,res,id).catch(err => {
    res.writeHead(err.status || 500); res.end(err.message);
  })).listen(0,'127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const local = 'http://127.0.0.1:'+server.address().port;
  const [head,range] = await Promise.all([http(local,{method:'HEAD'}),http(local,{headers:{Range:'bytes=2-4'}})]);
  assert.equal(head.status,200);
  assert.equal(head.headers.get('x-checksum-sha256'),sha);
  assert.equal(range.status,206);
  assert.equal(await range.text(),'sta');
  assert.equal(pulls,1);
  assert.ok(progress.some(([key,status]) => key === 'update_cache' && status === 'done'));
  for (const deviceId of ['d1','d2']) assert.equal(service.resolveForDevice({deviceId}).release.assets[0].cached,true);
  for (const deviceId of ['other','']) assert.equal(service.resolveForDevice({deviceId}).release,null);
  service.removeCachedAsset(id);
  const result = await Promise.all(Array.from({length:5},()=>http(local).then(r=>r.text())));
  assert.deepEqual(result,Array(5).fill(bytes.toString()));
  assert.equal(pulls,2);
  assert.equal((await http(local,{headers:{'if-none-match':'"'+sha+'"'}})).status,304);
  assert.equal(pulls,2);
  service.removeCachedAsset(id);
  corrupt = true;
  assert.equal((await http(local)).status,502);
  assert.equal(service.listReleases()[0].assets[0].cached,false);
  corrupt = false;
  assert.equal((await http(local)).status,200);
  assert.equal(pulls,4);
  const file = store.db.prepare('SELECT local_path FROM update_assets WHERE id=?').get(id).local_path;
  // Same size, new content: no stale 304, and both waiters share a verified refill.
  writeFileSync(file,Buffer.alloc(bytes.length,0xab));
  assert.equal(service.listReleases()[0].assets[0].cached,false);
  const [fixed,partial]=await Promise.all([http(local),http(local,{headers:{range:'bytes=2-9999'}})]);
  assert.equal(fixed.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(Buffer.from(await fixed.arrayBuffer()),bytes);
  assert.equal(partial.status,206);
  assert.equal(await partial.text(),bytes.toString().slice(2));
  assert.equal(pulls,5);
  writeFileSync(file,bytes.subarray(0,3));
  assert.equal(service.listReleases()[0].assets[0].cached,false);
  assert.equal(await (await http(local)).text(),bytes.toString());
  assert.equal(pulls,6);
  store.db.prepare("UPDATE update_assets SET upstream_url='' WHERE id=?").run(id);
  writeFileSync(file,Buffer.alloc(bytes.length,0xcd));
  assert.equal((await http(local)).status,503);
  assert.equal(pulls,6);
});

test('scoped card designs inherit per subject, admin projection preserves desktop images privately, and splash orientation falls back',async t=>{
  const base = await startServer(t, { DATA_DIR:mkdtempSync(join(tmpdir(),'zyt-appearance-')),ADMIN_USERNAME:'admin',ADMIN_PASSWORD:'test-pw-1234',PUBLIC_READ:'1',ORG_NAME:'Test' });
  const call = async (path,method='GET',body,token) => {
    const r = await fetch(base+'/api/v1/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const data = await r.json();
    assert.ok(r.ok, path+': '+r.status+' '+(data.error || ''));
    return data;
  };
  const admin = (await call('admin/login','POST',{username:'admin',password:'test-pw-1234'})).token;
  const cls = await call('admin/classes','POST',{name:'初一测试班',publicRead:true},admin);
  const inv = await call('admin/invites','POST',{classId:cls.id,maxUses:1},admin);
  const device = await call('enroll/invite','POST',{inviteCode:inv.code,machineId:'SYNC-ART',deviceName:'Board'});
  const logo = readFileSync(new URL('./public/admin/logo.png',import.meta.url));
  const image = logo.toString('base64');
  const local = {cardStyles:{math:{image,radius:18}},cardBg:{},prefs:{showCardStickers:false},secret:'no'};
  await call('device/appearance','PUT',local,device.deviceToken);
  const query = 'admin/preview?scope=class&targetId='+cls.id;
  const preview = await call(query,'GET',undefined,admin);
  assert.equal(preview.appearance.cardStyles.math.image,image);
  assert.equal(preview.appearance.secret,undefined);
  assert.equal((await call(query+'&appearance='+preview.appearanceDigest,'GET',undefined,admin)).appearance,null);
  assert.ok(!JSON.stringify(await call('admin/devices','GET',undefined,admin)).includes(image));
  assert.ok(!JSON.stringify(await call('public/classes/'+cls.id+'/board')).includes(image));
  const design = (id,radius)=>({subjectCards:{[id]:radius?{style:{radius}}:null}});
  await call('admin/policies?scope=global','PUT',design('math',14),admin);
  const target = 'admin/policies?scope=class&targetId='+cls.id;
  await call(target,'PUT',design('math',22),admin);
  await call(target,'PUT',design('chinese',16),admin);
  const readPolicy = async () => (await call(query,'GET',undefined,admin)).policy.subjectCards;
  assert.equal((await readPolicy()).math.style.radius,22);
  await call(target,'PUT',design('math',null),admin);
  assert.equal((await readPolicy()).math.style.radius,14);
  assert.equal((await readPolicy()).chinese.style.radius,16);
  const splash = async (key,method) => fetch(base+'/api/v1/'+(method?'admin':'public')+'/splash'+(key?'?orientation='+key:''),{method,headers:method?{Authorization:'Bearer '+admin}:{},body:method==='PUT'?logo:undefined});
  assert.equal((await splash('portrait','PUT')).status,200);
  assert.equal((await splash('landscape')).status,200);
  assert.equal((await splash('')).status,200);
  assert.equal((await splash('bogus','PUT')).status,400);
  assert.equal((await splash('portrait','DELETE')).status,200);
  assert.equal((await splash('portrait')).status,204);
});

test('static handler serves precompressed .br sidecars, blocks direct .br reads, and tunes cache headers', async (t) => {
  const webRoot = mkdtempSync(join(tmpdir(), 'zyt-static-web-'));
  writeFileSync(join(webRoot, 'flutter_bootstrap.js'), '// boot\n' + 'a'.repeat(1200));
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>ok</title>');
  const sampleJs = 'console.log("' + 'x'.repeat(2048) + '");';
  const preBr = brotliCompressSync(Buffer.from(sampleJs), {
    params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11 },
  });
  writeFileSync(join(webRoot, 'main.dart.js'), sampleJs);
  writeFileSync(join(webRoot, 'main.dart.js.br'), preBr);
  mkdirSync(join(webRoot, 'assets', 'web-font'), { recursive: true });
  mkdirSync(join(webRoot, 'assets', 'fonts'), { recursive: true });
  writeFileSync(join(webRoot, 'assets', 'FontManifest.json'), '[]');
  writeFileSync(join(webRoot, 'assets', 'web-font', 'core.a1b2c3d4.otf'), Buffer.alloc(1024, 1));
  writeFileSync(join(webRoot, 'assets', 'fonts', 'MaterialIcons-Regular.otf'), Buffer.alloc(1024, 2));

  const base = await startServer(t, {
    DATA_DIR: mkdtempSync(join(tmpdir(), 'zyt-static-data-')),
    WEB_ROOT: webRoot,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-pw-1234',
    PUBLIC_READ: '1',
    ORG_NAME: 'Test',
  });

  const projection = await fetch(base + '/?projection=desktop');
  assert.equal(projection.status, 200);
  assert.match(projection.headers.get('content-security-policy'), /connect-src 'self' blob:;/);
  assert.match(projection.headers.get('content-security-policy'), /frame-ancestors 'self';/);
  const cached = await fetch(base + '/?projection=desktop', {
    headers: { 'If-None-Match': projection.headers.get('etag') },
  });
  assert.equal(cached.status, 304);
  assert.match(cached.headers.get('content-security-policy'), /connect-src 'self' blob:;/);

  const rawBrResp = await new Promise((resolve, reject) => {
    httpGet(base + '/main.dart.js', { headers: { 'accept-encoding': 'br' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  assert.equal(rawBrResp.status, 200);
  assert.equal(rawBrResp.headers['content-encoding'], 'br');
  assert.equal(rawBrResp.headers['cache-control'], 'no-cache');
  assert.match(String(rawBrResp.headers.vary || ''), /Accept-Encoding/i);
  assert.deepEqual(rawBrResp.body, preBr, 'must serve precompressed .br sidecar verbatim');
  assert.equal(brotliDecompressSync(rawBrResp.body).toString('utf8'), sampleJs);

  // Direct .br sidecar URL must NOT be served as a static file
  const rawBr = await fetch(base + '/main.dart.js.br');
  assert.equal(rawBr.status, 404);

  const manifestRes = await fetch(base + '/assets/FontManifest.json');
  assert.equal(manifestRes.status, 200);
  assert.equal(manifestRes.headers.get('cache-control'), 'no-cache');

  const iconRes = await fetch(base + '/assets/fonts/MaterialIcons-Regular.otf');
  assert.equal(iconRes.status, 200);
  assert.equal(iconRes.headers.get('cache-control'), 'no-cache');

  const hashedFont = await fetch(base + '/assets/web-font/core.a1b2c3d4.otf');
  assert.equal(hashedFont.status, 200);
  assert.equal(hashedFont.headers.get('cache-control'), 'public, max-age=31536000, immutable');

  const adminShellFont = await fetch(base + '/admin/shell-regular.woff2?v=208');
  assert.equal(adminShellFont.status, 200);
  assert.equal(adminShellFont.headers.get('cache-control'), 'public, max-age=31536000, immutable');

  const adminCss = await fetch(base + '/admin/styles.css?v=208');
  assert.equal(adminCss.status, 200);
  assert.equal(adminCss.headers.get('cache-control'), 'public, max-age=31536000, immutable');
});

test('mortise packages validate, enforce version gates, negotiate X-Zyt-Mortise and coexist with legacy .ztp', async (t) => {
  const { crc32 } = await import('node:zlib');
  function buildMortiseZip(entries) {
    const body = [];
    const index = [];
    let offset = 0;
    for (const [name, content] of Object.entries(entries)) {
      const filename = Buffer.from(name, 'ascii');
      const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(33, 12);
      header.writeUInt32LE(crc32(data), 14);
      header.writeUInt32LE(data.length, 18);
      header.writeUInt32LE(data.length, 22);
      header.writeUInt16LE(filename.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      header.copy(central, 6, 4);
      central.writeUInt32LE(offset, 42);
      index.push(central, filename);
      body.push(header, filename, data);
      offset += header.length + filename.length + data.length;
    }
    const dir = Buffer.concat(index);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(entries).length, 8);
    end.writeUInt16LE(Object.keys(entries).length, 10);
    end.writeUInt32LE(dir.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...body, dir, end]);
  }

  const dir = mkdtempSync(join(tmpdir(), 'zyt-mortise-'));
  const base = await startServer(t, {
    DATA_DIR: dir,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-pw-mortise-2027',
    ORG_NAME: 'Mortise 测试校',
  });
  const loginRes = await fetch(base + '/api/v1/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-pw-mortise-2027' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie').split(';')[0];

  const createCls = await fetch(base + '/api/v1/admin/classes', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ name: '高一(1)班' }),
  });
  assert.equal(createCls.status, 201);
  const cls = await createCls.json();
  const inv = await (
    await fetch(base + '/api/v1/admin/invites', {
      method: 'POST',
      headers: { Cookie: cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ classId: cls.id, maxUses: 2, expiresHours: 24 }),
    })
  ).json();
  const dev = await (
    await fetch(base + '/api/v1/enroll/invite', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        inviteCode: inv.code,
        machineId: 'M-MORTISE-1',
        macAddress: 'aa:bb:cc:dd:ee:99',
        deviceName: 'Mortise 教室大屏',
      }),
    })
  ).json();

  // Reject malformed / undeclared file / unknown permission
  const badZip = buildMortiseZip({
    'manifest.json': JSON.stringify({ id: 'bad.ext', version: '0.1.0', permissions: ['theme:write'], theme: { accent: '#123456' } }),
    'extra.txt': 'forbidden',
  });
  const badRes = await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
    body: badZip,
  });
  assert.equal(badRes.status, 400);

  // Upload valid Mortise theme + read-only slot package
  const v1Zip = buildMortiseZip({
    'manifest.json': JSON.stringify({
      id: 'mortise.notice-banner',
      version: '0.1.1',
      main: 'main.js',
      permissions: ['script', 'ui:slots', 'theme:write'],
      theme: { title: '晨曦提示条', accent: '#1D6B57', canvas: '#F3F8F5' },
    }),
    'main.js': "export default async ({ slots, h }) => { await slots.add('board.top', 'center', h('Text', { text: '早读安静自习' })) }\n",
  });
  const up1 = await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
    body: v1Zip,
  });
  assert.equal(up1.status, 201);
  const saved = await up1.json();
  assert.equal(saved.id, 'mortise.notice-banner');
  assert.equal(saved.manifest.mortise.api, 1);
  assert.equal(saved.manifest.mortise.digest, createHash('sha256').update(v1Zip).digest('hex'));
  assert.equal(saved.hasNodeRuntime, false);

  // Node policy cannot be enabled on Mortise packages
  const nodeDeny = await fetch(base + '/api/v1/admin/plugins/mortise.notice-banner/node-policy', {
    method: 'PUT',
    headers: { Cookie: cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ allowNode: true }),
  });
  assert.equal(nodeDeny.status, 400);

  // Same-version mutation & downgrade rejected with 409
  const tamperedSameVer = buildMortiseZip({
    'manifest.json': JSON.stringify({
      id: 'mortise.notice-banner',
      version: '0.1.1',
      permissions: ['theme:write'],
      theme: { title: '改了内容', accent: '#000000' },
    }),
  });
  assert.equal(
    (
      await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
        method: 'POST',
        headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
        body: tamperedSameVer,
      })
    ).status,
    409,
  );

  // Assign globally to devices
  const assignRes = await fetch(base + '/api/v1/admin/plugins/mortise.notice-banner/assign-targets', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'optional', targets: [{ scope: 'global' }] }),
  });
  assert.equal(assignRes.status, 200);

  // Legacy device (without X-Zyt-Mortise: 1) MUST NOT see or download Mortise package
  const legacyState = await (
    await fetch(base + '/api/v1/device/state', {
      headers: { Authorization: 'Bearer ' + dev.deviceToken, 'X-Zyt-Scene': '1' },
    })
  ).json();
  assert.equal(legacyState.plugins.some((p) => p.id === 'mortise.notice-banner'), false);
  const legacyDl = await fetch(base + '/api/v1/device/plugins/mortise.notice-banner/bundle', {
    headers: { Authorization: 'Bearer ' + dev.deviceToken, 'X-Zyt-Scene': '1' },
  });
  assert.equal(legacyDl.status, 403);

  // Mortise-capable device (with X-Zyt-Mortise: 1) receives signed directive & exact archive bytes
  const mortiseState = await (
    await fetch(base + '/api/v1/device/state', {
      headers: { Authorization: 'Bearer ' + dev.deviceToken, 'X-Zyt-Scene': '1', 'X-Zyt-Mortise': '1' },
    })
  ).json();
  const dirEntry = mortiseState.plugins.find((p) => p.id === 'mortise.notice-banner');
  assert.ok(dirEntry && dirEntry.signature);
  const bundleRes = await fetch(base + dirEntry.downloadUrl, {
    headers: { Authorization: 'Bearer ' + dev.deviceToken, 'X-Zyt-Scene': '1', 'X-Zyt-Mortise': '1' },
  });
  assert.equal(bundleRes.status, 200);
  const bundle = await bundleRes.json();
  assert.equal(bundle.sha256, dirEntry.sha256);
  const decodedArchive = Buffer.from(bundle.files['package.mortise.b64'], 'base64');
  assert.deepEqual(decodedArchive, v1Zip);

  // Extended Mortise package with assets/zuoyetie.json + assets/theme.json succeeds
  const extendedZip = buildMortiseZip({
    'manifest.json': JSON.stringify({
      id: 'mortise.newyear-extended',
      version: '0.1.1',
      main: 'main.js',
      permissions: ['script', 'theme:write', 'ui:slots', 'host:read', 'host:command', 'storage:kv'],
      assets: ['assets/zuoyetie.json', 'assets/theme.json'],
    }),
    'main.js': "export default async ({ slots, h }) => { await slots.add('board.center', 'center', h('Text', { text: '2027' })) }\n",
    'assets/zuoyetie.json': JSON.stringify({
      name: '晨光序 · 2027',
      author: '作业帖',
      description: '完整扩展元数据测试',
      icon: 'celebration',
      permissions: ['homework:read', 'settings:register', 'ui:notify', 'hooks:listen'],
    }),
    'assets/theme.json': JSON.stringify({
      schema: 1,
      id: 'newyear-2027-dawn',
      name: '晨光序 · 2027',
      base: 'light',
      colors: { surface: '#FFF9F4', primary: '#AB2839', onSurface: '#382425' },
    }),
  });
  const extUp = await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
    method: 'POST',
    headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
    body: extendedZip,
  });
  assert.equal(extUp.status, 201);
  const extSaved = await extUp.json();
  assert.equal(extSaved.name, '晨光序 · 2027');
  assert.equal(extSaved.icon, 'celebration');
  assert.equal(extSaved.manifest.mortise.hasThemePack, true);
  assert.ok(extSaved.permissions.includes('homework:read'));
  assert.ok(extSaved.permissions.includes('ui:notify'));
  assert.ok(extSaved.permissions.includes('hooks:listen'));

  // Reject forbidden permissions (homework:write / checkin:write / runtime:node) in assets/zuoyetie.json
  for (const forbiddenPerm of ['homework:write', 'checkin:write', 'runtime:node']) {
    const badPermZip = buildMortiseZip({
      'manifest.json': JSON.stringify({
        id: 'mortise.forbidden-perm',
        version: '0.1.1',
        main: 'main.js',
        permissions: ['script', 'host:command'],
        assets: ['assets/zuoyetie.json'],
      }),
      'main.js': 'export default async () => {}\n',
      'assets/zuoyetie.json': JSON.stringify({
        name: '非法权限包',
        permissions: [forbiddenPerm],
      }),
    });
    const res = await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
      method: 'POST',
      headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
      body: badPermZip,
    });
    assert.equal(res.status, 400, `server must reject ${forbiddenPerm} in Mortise descriptor`);
  }

  // Reject net:fetch without explicit domains allowlist
  const noDomainsNetZip = buildMortiseZip({
    'manifest.json': JSON.stringify({
      id: 'mortise.no-domains-net',
      version: '0.1.1',
      main: 'main.js',
      permissions: ['script', 'net:fetch'],
    }),
    'main.js': 'export default async () => {}\n',
  });
  assert.equal(
    (
      await fetch(base + '/api/v1/admin/plugins/upload-mortise', {
        method: 'POST',
        headers: { Cookie: cookie, 'content-type': 'application/octet-stream' },
        body: noDomainsNetZip,
      })
    ).status,
    400,
    'net:fetch without explicit domains allowlist must be rejected'
  );

  // Historical legacy .ztp row in SQLite: listed as deprecated=true in admin, NEVER delivered to devices, and can be deleted cleanly
  const directStore = openDatabase(dir);
  try {
    const ts = Date.now();
    directStore.db
      .prepare(
        `INSERT INTO plugins (id, name, version, author, description, icon, permissions_json, manifest_json, bundle_sha256, bundle_size, has_node_runtime, allow_node, is_official, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, 'extension', ?, ?, ?, 0, 0, 0, 0, ?, ?)`
      )
      .run(
        'legacy.old-ztp',
        '旧版 ZTP 插件',
        '1.0.0',
        '来自 v2.0.x 升级残留',
        JSON.stringify(['homework:read']),
        JSON.stringify({ schemaVersion: 3, id: 'legacy.old-ztp', name: '旧版 ZTP 插件', version: '1.0.0', permissions: ['homework:read'] }),
        'deadbeef',
        ts,
        ts
      );
    directStore.db
      .prepare(
        `INSERT INTO plugin_assignments (plugin_id, scope, target_id, mode, preset_settings_json, lock_settings, updated_at)
         VALUES (?, 'global', '', 'required', '{}', 0, ?)`
      )
      .run('legacy.old-ztp', ts);
  } finally {
    directStore.close();
  }
  const adminPluginsAfterLegacy = await (
    await fetch(base + '/api/v1/admin/plugins', { headers: { Cookie: cookie } })
  ).json();
  const legacyRow = adminPluginsAfterLegacy.find((p) => p.id === 'legacy.old-ztp');
  assert.ok(legacyRow, 'historical legacy plugin row should remain visible in admin for cleanup');
  assert.equal(legacyRow.deprecated, true);

  const stateWithLegacyRow = await (
    await fetch(base + '/api/v1/device/state', {
      headers: { Authorization: 'Bearer ' + dev.deviceToken, 'X-Zyt-Scene': '1', 'X-Zyt-Mortise': '1' },
    })
  ).json();
  assert.equal(
    stateWithLegacyRow.plugins.some((p) => p.id === 'legacy.old-ztp'),
    false,
    'historical legacy .ztp row MUST NOT be delivered to devices'
  );
  const delLegacy = await fetch(base + '/api/v1/admin/plugins/legacy.old-ztp', {
    method: 'DELETE',
    headers: { Cookie: cookie },
  });
  assert.equal(delLegacy.status, 200);
});
