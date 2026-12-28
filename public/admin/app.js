import {navigation, openPicker, scopeLabel, scopedDevices} from './scope.js';
import {pushView, progressView, releaseFor} from './push.js';
import { BUILTIN_THEMES, esc } from './simulator.js';
import { renderLibraryView, renderAiView, renderSettingsView, packageManager } from './library-views.js';

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const snackRoot = document.getElementById('snackbar-root');

// Supports both root `/` and subpath `PUBLIC_BASE_URL` (e.g. `/board/admin/`).
const BASE_PATH = new URL('../', import.meta.url).pathname.replace(/\/+$/, '');
const apiUrl = (p) => (p.startsWith('/') ? `${BASE_PATH}${p}` : p);

function formatViewport(vp) {
  if (!vp) return '—';
  if (typeof vp === 'string') return vp;
  if (typeof vp === 'object' && vp.w && vp.h) return `${vp.w}×${vp.h}`;
  return '—';
}

function formatCloneAlert(alert) {
  if (!alert) return '';
  if (typeof alert === 'string') return alert;
  if (typeof alert === 'object') {
    const parts = [];
    if (alert.anchoredMac && alert.reportedMac) {
      parts.push(`MAC ${alert.anchoredMac} → ${alert.reportedMac}`);
    } else if (alert.reportedMac) {
      parts.push(`MAC ${alert.reportedMac}`);
    }
    if (alert.ip) parts.push(`IP ${alert.ip}`);
    return parts.join(' · ') || '硬件指纹与初次接入不一致';
  }
  return String(alert);
}

function isEditingFormField() {
  const active = document.activeElement;
  if (!active || !appEl.contains(active)) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable;
}

const state = {
  booted: false,
  initialized: true,
  authed: false,
  sseLive: false,
  sse: null,

  view: 'workbench',
  libraryTab: 'themes',

  dashboard: null,
  org: null,
  splash: {},
  classes: [],
  devices: [],
  pairings: [],
  themes: [],
  themePacks: {}, // id -> full pack object
  plugins: [],
  announcements: [],
  commands: [],
  updates: { policy: {}, releases: [] },
  ai: { enabled: false, llmProviders: [], asrProviders: [] },
  invites: [],
  provisioningRules: [],
  audits: [],
  serverLogs: [],

  // Target-first selection
  pushChoice: null,
  focusTarget: { scope: 'global', targetId: '' }, // active target for screen & single-edit
  selectedTargets: [{ scope: 'global', targetId: '' }], // 1 or many targets


  // Live preview & policy draft
  preview: null,
  draftPatch: {},
  draftDirty: false,
  liveSync: true,
  liveSyncTimer: null,

};

function snack(msg, kind = 'info') {
  const el = document.createElement('div');
  el.className = `snack ${kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : ''}`;
  el.textContent = msg;
  snackRoot.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(method, path, body, { raw = false } = {}) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    if (raw) {
      init.body = body;
      init.headers['Content-Type'] = 'application/octet-stream';
    } else {
      init.body = JSON.stringify(body);
      init.headers['Content-Type'] = 'application/json';
    }
  }
  const res = await fetch(apiUrl(path), init);
  if (res.status === 401 && !path.includes('/login') && !path.includes('/setup')) {
    state.authed = false;
    stopSse();
    render();
    throw new Error('登录已失效，请重新登录');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

function targetKey(t) {
  return `${t.scope}:${t.targetId || ''}`;
}

function getEffectiveTargets() {
  return state.selectedTargets;
}

function countImpactedDevices() {
  return scopedDevices(state).length;
}

function describeTarget(t) {
  if (!t || t.scope === 'global') return '全校';
  if (t.scope === 'class') {
    const c = state.classes.find((x) => x.id === t.targetId);
    return c ? c.name : '班级';
  }
  const d = state.devices.find((x) => x.id === t.targetId);
  return d ? d.name : '设备';
}

function getMergedPreviewPolicy() {
  const base = state.preview?.policy || {};
  const merged = { ...base };
  for (const [k, v] of Object.entries(state.draftPatch)) {
    if (k === 'subjectCards') {
      merged.subjectCards = {...merged.subjectCards, ...v};
    } else if (v === null) {
      delete merged[k];
    } else {
      merged[k] = v;
    }
  }
  return merged;
}

function getActiveThemeId(mergedPolicy) {
  if (mergedPolicy.theme) return mergedPolicy.theme;
  if (state.preview?.effectiveThemeId) return state.preview.effectiveThemeId;
  return state.org?.defaultTheme || 'light';
}

async function ensureThemePackLoaded(themeId) {
  if (!themeId || ['light', 'dark', 'christmas'].includes(themeId)) return;
  if (state.themePacks[themeId]) return;
  try {
    const pack = await api('GET', `/api/v1/admin/themes/${encodeURIComponent(themeId)}/pack`);
    state.themePacks[themeId] = pack;
  } catch {
    // ignore missing
  }
}

async function loadAllThemePacks() {
  await Promise.all((state.themes || []).map((t) => ensureThemePackLoaded(t.id)));
}

function stopSse() {
  if (state.sse) {
    state.sse.close();
    state.sse = null;
  }
  state.sseLive = false;
}

let sseRefreshTimer = null;
function scheduleSseRefresh({ previewOnly = false, heartbeat = false } = {}) {
  if (heartbeat && sseRefreshTimer) return;
  clearTimeout(sseRefreshTimer);
  sseRefreshTimer = setTimeout(async () => {
    sseRefreshTimer = null;
    if (!state.authed || state.view === 'updates') return;
    try {
      if (previewOnly) {
        await refreshPreview({ keepDraft: state.draftDirty });
        refreshScreen();
      } else {
        await refreshCoreData({ keepDraft: state.draftDirty });
        // Avoid tearing down DOM while admin is actively typing in forms or modals.
        if (state.view === 'updates' || heartbeat && (isEditingFormField() || modalRoot.innerHTML.trim() !== '')) {
          refreshScreen();
          return;
        }
        render();
      }
    } catch {
      // ignore transient
    }
  }, heartbeat ? 350 : 120);
}

function startSse() {
  stopSse();
  try {
    const es = new EventSource(apiUrl('/api/v1/admin/events'));
    state.sse = es;
    es.addEventListener('connected', () => {
      if (!state.sseLive) scheduleSseRefresh({previewOnly:true});
      state.sseLive = true;
      const dot = document.querySelector('.sse-dot');
      if (dot) dot.classList.add('live');
    });
    es.addEventListener('device_heartbeat', event => {
      const {device} = JSON.parse(event.data);
      const i = state.devices.findIndex(d => d.id === device.id);
      if (i < 0) state.devices.push(device);
      else state.devices[i] = device;
      if (state.view === 'updates') paintProgress();
      else if (state.view === 'workbench' || state.view === 'detail') scheduleSseRefresh({ heartbeat: true });
    });
    es.addEventListener('update_cache', event => {
      const {assetId, progress} = JSON.parse(event.data);
      const asset = state.updates.releases.flatMap(r=>r.assets).find(a=>a.id===assetId);
      if (!asset) return;
      asset.downloadProgress = progress;
      asset.cached = progress.status === 'done';
      if (asset.cached) asset.size = progress.received;
      paintProgress();
    });
    es.addEventListener('update', refreshTransfers);
    es.addEventListener('appearance', () => scheduleSseRefresh({heartbeat:true}));
    es.addEventListener('homework', () => scheduleSseRefresh({ previewOnly: true }));
    es.addEventListener('pairings', () => scheduleSseRefresh());
    es.addEventListener('themes', () => scheduleSseRefresh());
    es.addEventListener('plugins', () => scheduleSseRefresh());
    es.addEventListener('announcements', () => scheduleSseRefresh());
    es.addEventListener('policy', () => {
      if (!state.draftDirty) scheduleSseRefresh({ previewOnly: true });
    });
    es.onerror = () => {
      state.sseLive = false;
      const dot = document.querySelector('.sse-dot');
      if (dot) dot.classList.remove('live');
    };
  } catch {
    // ignore
  }
}

let previewSequence = 0;
let draftRevision = 0;
let targetAtEdit = '';
const targetSignature = () => JSON.stringify(getEffectiveTargets().map(targetKey));
const expandedPanels = new Set(['colors']);
let designSubject = 'chinese';
appEl.addEventListener('toggle', event => {
  const panel = event.target.dataset?.panel;
  if (!panel) return;
  if (event.target.open) expandedPanels.add(panel);
  else expandedPanels.delete(panel);
}, true);

function discardDraft() {
  clearTimeout(state.liveSyncTimer);
  draftRevision++;
  state.draftDirty = false;
  state.draftPatch = {};
  targetAtEdit = '';
}

async function refreshPreview({ keepDraft = false } = {}) {
  if (state.draftDirty && targetAtEdit !== targetSignature()) discardDraft();
  const token = ++previewSequence;
  const revision = draftRevision;
  const t = state.focusTarget || { scope: 'global', targetId: '' };
  const qs = `scope=${encodeURIComponent(t.scope)}${t.targetId ? `&targetId=${encodeURIComponent(t.targetId)}` : ''}`;
  const previous = state.preview;
  const hint = previous?.appearanceDigest || '';
  const prev = await api('GET', `/api/v1/admin/preview?${qs}&appearance=${encodeURIComponent(hint)}`);
  if (hint && prev.appearanceDigest === hint && !prev.appearance) prev.appearance = previous.appearance;
  if (token !== previewSequence || targetKey(t) !== targetKey(state.focusTarget)) return;
  state.preview = prev;
  if (prev.themePack && prev.effectiveThemeId) {
    state.themePacks[prev.effectiveThemeId] = prev.themePack;
  }
  if (!keepDraft && revision === draftRevision && !state.draftDirty) discardDraft();
}

async function refreshCoreData({ keepDraft = false, prefetchedOrg = null } = {}) {
  const [dash, org, splash, classes, devices, pairings, themes, plugins, anns, cmds] = await Promise.all([
    api('GET', '/api/v1/admin/dashboard'),
    prefetchedOrg ? Promise.resolve(prefetchedOrg) : api('GET', '/api/v1/admin/org'),
    api('GET', '/api/v1/admin/splash').catch(() => ({ enabled: false })),
    api('GET', '/api/v1/admin/classes'),
    api('GET', '/api/v1/admin/devices'),
    api('GET', '/api/v1/admin/pairings'),
    api('GET', '/api/v1/admin/themes'),
    api('GET', '/api/v1/admin/plugins'),
    api('GET', '/api/v1/admin/announcements'),
    api('GET', '/api/v1/admin/commands'),
  ]);
  state.dashboard = dash;
  state.org = org;
  state.splash = splash;
  state.classes = classes;
  state.devices = devices;
  state.pairings = pairings;
  state.themes = themes;
  state.plugins = plugins;
  state.announcements = anns;
  state.commands = cmds;
  // A removed member may never silently widen the remaining scope.
  const valid = state.selectedTargets.filter(t => t.scope === 'global' ||
    (t.scope === 'class' ? classes : devices).some(row=>row.id===t.targetId));
  if (valid.length !== state.selectedTargets.length) {
    discardDraft();
    state.selectedTargets = valid.length ? valid : [{scope:'global',targetId:''}];
    state.focusTarget = state.selectedTargets[0];
    snack('所选目标已变更，请核对应用范围');
  }
  await loadAllThemePacks();
  await refreshPreview({ keepDraft });
}

async function loadLibraryExtra() {
  const upd = await api('GET', '/api/v1/admin/updates/policy');
  state.updates = upd;
}

async function loadAi() {
  state.ai = await api('GET', '/api/v1/admin/ai/config');
}

async function loadSettingsExtra() {
  const [invites, rules, logs] = await Promise.all([
    api('GET', '/api/v1/admin/invites').catch(() => []),
    api('GET', '/api/v1/admin/provisioning-rules').catch(() => []),
    api('GET', '/api/v1/admin/logs').catch(() => ({ logs: [] })),
  ]);
  state.invites = invites;
  state.provisioningRules = rules;
  state.audits = state.dashboard?.recentAudits || [];
  state.serverLogs = Array.isArray(logs?.logs) ? logs.logs : Array.isArray(logs) ? logs : [];
}

const ADMIN_WARM_KEY = 'zyt.admin.warm.v1';
const adminBootStart = performance.now();
let adminWarm = false;
try { adminWarm = localStorage.getItem(ADMIN_WARM_KEY) === '1'; } catch {}
let adminBootTick = null;

function bootStep(step, label, pctOverride) {
  const progress = document.getElementById('admin-meter');
  if (!progress) return;
  const pct = typeof pctOverride === 'number' ? pctOverride : ({ 1: 14, 2: 34, 3: 56, 4: 80, 5: 100 }[step] ?? 12);
  progress.value = pct;
  const stepEl = document.getElementById('admin-step');
  const countEl = document.getElementById('admin-count');
  const hintEl = document.getElementById('admin-hint');
  if (stepEl) stepEl.textContent = label;
  if (countEl) countEl.textContent = step === 0 ? '连接中断' : (pct + '%');
  if (hintEl) {
    const waited = Math.floor((performance.now() - adminBootStart) / 1000);
    const baseHint = step === 0
      ? '请检查网络或服务状态后重试'
      : adminWarm
        ? '正在初始化界面，请稍候'
        : '首次加载资源较多，请耐心等待';
    hintEl.textContent = step > 0 && waited >= 8 ? `${baseHint} · 已等待 ${waited} 秒` : baseHint;
  }
}

async function boot() {
  bootStep(2, '正在连接集控服务', 32);
  adminBootTick = setInterval(() => {
    const progress = document.getElementById('admin-meter');
    if (!progress) { clearInterval(adminBootTick); return; }
    const waited = Math.floor((performance.now() - adminBootStart) / 1000);
    const cur = Number(progress.value) || 12;
    if (cur < 92) progress.value = Math.min(92, cur + 1);
    const countEl = document.getElementById('admin-count');
    if (countEl && countEl.textContent !== '连接中断') countEl.textContent = Math.round(progress.value) + '%';
    const hintEl = document.getElementById('admin-hint');
    if (hintEl && waited >= 8) {
      const baseHint = adminWarm ? '正在初始化界面，请稍候' : '首次加载资源较多，请耐心等待';
      hintEl.textContent = `${baseHint} · 已等待 ${waited} 秒`;
    }
    if (waited >= 15) {
      const retry = document.getElementById('admin-retry');
      if (retry) retry.hidden = false;
    }
  }, 1000);
  try {
    const b = await fetch(apiUrl('/api/v1/bootstrap')).then((r) => r.json());
    state.initialized = Boolean(b.initialized);
    if (!state.initialized) {
      clearInterval(adminBootTick);
      try { localStorage.setItem(ADMIN_WARM_KEY, '1'); } catch {}
      state.booted = true;
      render();
      return;
    }
    try {
      bootStep(3, '正在验证管理会话', 56);
      const org = await api('GET', '/api/v1/admin/org');
      bootStep(4, '正在同步班级与设备', 80);
      await refreshCoreData({ prefetchedOrg: org });
      bootStep(5, '正在打开控制台', 100);
      state.authed = true;
      startSse();
    } catch {
      state.authed = false;
    }
  } catch (e) {
    clearInterval(adminBootTick);
    bootStep(0, '连接失败，请重新加载', 32);
    const retry = document.getElementById('admin-retry');
    if (retry) retry.hidden = false;
    return;
  }
  clearInterval(adminBootTick);
  try { localStorage.setItem(ADMIN_WARM_KEY, '1'); } catch {}
  state.booted = true;
  render();
}

// Keep one Flutter surface alive through changes to the inspector and SSE refreshes.
let serial = 0;
const projections = new Map();
function presentBoard(id, studioPack = null) {
  const slot = document.getElementById(id);
  const data = state.preview;
  if (!slot || !data) return;
  const cls = data.class || { id: '', name: state.org?.name || '作业帖' };
  const meta = data.device?.meta || {};
  const viewport = meta.viewport;
  const width = Math.max(800, Math.min(4096, Number(viewport?.w) || 1440));
  const height = Math.max(500, Math.min(3072, Number(viewport?.h) || 900));
  const policy = getMergedPreviewPolicy();
  for (const key of Object.keys(policy)) {
    if (/pin|token|password|secret/i.test(key)) delete policy[key];
  }
  if (studioPack) {
    delete policy.cardStylePreset;
    delete policy.cardStyleCustom;
  }
  policy.theme = studioPack?.id || getActiveThemeId(policy);
  if (policy.scale == null && Number.isFinite(meta.scale)) policy.scale = meta.scale;
  const activeDate = /^\d{4}-\d{2}-\d{2}$/.test(meta.activeDate) ? meta.activeDate : data.today;
  const mode = meta.mode === 'checkin' ? 'checkin' : 'board';
  const art = data.appearance;
  const resolvedPack =
    studioPack ||
    (art?.themePack?.id === policy.theme ? art.themePack : null) ||
    state.themePacks[policy.theme] ||
    (data.effectiveThemeId === policy.theme ? data.themePack : null) ||
    null;
  const payload = {
    class: cls, org: data.org, policy,
    board: art ? {...data.board, cardStyles:art.cardStyles, cardBg:art.cardBg, prefs:art.prefs} : data.board,
    themePack: resolvedPack,
    announcements: data.announcements,
    activeDate,
    mode,
  };
  let entry = projections.get(id);
  if (entry?.slot !== slot) {
    disposeBoard(id);
    const frame = document.createElement('iframe');
    frame.title = '教室大屏';
    frame.tabIndex = -1;
    frame.inert = true;
    frame.src = apiUrl('/?projection=desktop');
    slot.classList.add('classroom-screen');
    slot.dataset.state = 'loading';
    const observer = new ResizeObserver(() => fitScreen(entry));
    const errBox = document.createElement('div');
    errBox.className = 'classroom-error';
    errBox.innerHTML = '<strong>教室大屏预览加载超时或失败</strong><p>请检查网络连接，或点击下方按钮重新加载预览</p><button type="button" class="btn sm primary">重新加载大屏</button>';
    errBox.querySelector('button').addEventListener('click', () => {
      disposeBoard(id);
      presentBoard(id, studioPack);
    });
    entry = {slot, frame, observer, ready: false, key: '', payload: null, width, height};
    projections.set(id, entry);
    slot.replaceChildren(frame, errBox);
    observer.observe(slot);
    entry.timer = setTimeout(() => {
      if (slot.dataset.state !== 'painted') slot.dataset.state = 'error';
    }, 60000);
  }
  const viewportChanged = entry.width !== width || entry.height !== height;
  entry.width = width;
  entry.height = height;
  slot.dataset.viewportW = String(width);
  slot.dataset.viewportH = String(height);
  fitScreen(entry);
  if (viewportChanged) requestAnimationFrame(() => fitScreen(entry));
  const key = JSON.stringify(payload);
  if (key === entry.key) return;
  entry.key = key;
  entry.payload = {...payload, serial: ++serial};
  if (slot.dataset.classId !== cls.id) slot.dataset.state = 'loading';
  sendBoard(entry);
}
function fitScreen({frame, slot, width, height}) {
  if (!slot.isConnected || !width || !height) return;
  slot.style.aspectRatio = width + '/' + height;
  frame.width = width;
  frame.height = height;
  const cw = slot.clientWidth;
  const ch = slot.clientHeight;
  if (!cw || !ch) return;
  const scale = Math.min(cw / width, ch / height);
  frame.style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
}
function sendBoard(entry) {
  if (!entry.ready || !entry.payload || entry.editSubject) return;
  entry.frame.contentWindow?.postMessage('zyt:board:' + JSON.stringify(entry.payload), location.origin);
}
function disposeBoard(id) {
  const entry = projections.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.observer.disconnect();
  projections.delete(id);
}
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || typeof event.data !== 'string') return;
  for (const entry of projections.values()) {
    const {frame, slot, payload} = entry;
    if (!frame.isConnected || event.source !== frame.contentWindow) continue;
    if (event.data === 'zyt:ready') {
      entry.ready = true;
      sendBoard(entry);
    } else if (entry.editSubject && event.data.startsWith('zyt:design:')) {
      if (entry.editScope !== targetSignature()) return;
      const id = entry.editSubject;
      const saved = JSON.parse(event.data.slice('zyt:design:'.length));
      if (Object.hasOwn(saved, id)) mutateDraft({subjectCards:{[id]:saved[id]}});
    } else if (entry.editSubject && event.data === 'zyt:editor-closed') {
      entry.editSubject = null;
      slot.classList.remove('editing');
      frame.inert = true;
      render();
      sendBoard(entry);
    } else if (payload && event.data === 'zyt:painted:' + payload.serial) {
      clearTimeout(entry.timer);
      slot.dataset.state = 'painted';
      slot.dataset.serial = String(payload.serial);
      slot.dataset.classId = payload.class.id;
      slot.dataset.revision = String(payload.board.revision);
      slot.dataset.theme = String(payload.policy?.theme || '');
      slot.dataset.mode = String(payload.mode || 'board');
      slot.dataset.activeDate = String(payload.activeDate || '');
    } else if (event.data === 'zyt:failed') {
      slot.dataset.state = 'error';
    } else if (event.data.startsWith('zyt:progress:')) {
      try {
        const info = JSON.parse(event.data.slice('zyt:progress:'.length));
        if (info?.error && slot.dataset.state !== 'painted') slot.dataset.state = 'error';
      } catch {}
    }
  }
});
function refreshScreen() {
  presentBoard('classroom');
}

function updateInspectorFooter() {
  const pill = document.getElementById('draft-status-pill');
  const saveBtn = document.getElementById('btn-apply-policy');
  if (pill) {
    pill.textContent = state.draftDirty ? (state.liveSync ? '同步中…' : '未保存') : '已保存';
    pill.className = `badge-pill ${state.draftDirty ? 'warn' : 'ok'}`;
  }
  if (saveBtn) saveBtn.disabled = !state.draftDirty;
}

function mutateDraft(patchObj, { immediateSim = true, autoPush = true } = {}) {
  if (targetAtEdit !== targetSignature()) discardDraft();
  targetAtEdit = targetSignature();
  draftRevision++;
  if (patchObj.subjectCards) patchObj.subjectCards = {...state.draftPatch.subjectCards,...patchObj.subjectCards};
  Object.assign(state.draftPatch, patchObj);
  state.draftDirty = true;
  if (immediateSim) refreshScreen();
  updateInspectorFooter();
  if (autoPush && state.liveSync) {
    clearTimeout(state.liveSyncTimer);
    state.liveSyncTimer = setTimeout(() => applyPolicyChanges({ silent: true }), 360);
  }
}

let writeTail = Promise.resolve();
function applyPolicyChanges({ silent = false } = {}) {
  clearTimeout(state.liveSyncTimer);
  if (!state.draftDirty || targetAtEdit !== targetSignature()) return;
  const targets = structuredClone(getEffectiveTargets());
  const patch = structuredClone(state.draftPatch);
  const revision = draftRevision;
  writeTail = writeTail.then(() => savePolicy({ targets, patch, revision, silent }));
  return writeTail;
}

async function savePolicy({ targets, patch, revision, silent }) {
  if (revision !== draftRevision || targetAtEdit !== targetSignature() || (silent && !state.liveSync)) return;
  // If user selected a custom theme pack via theme picker, also ensure the pack is distributed to targets
  const chosenTheme = patch.theme;
  try {
    if (targets.length === 1) {
      const t = targets[0];
      const qs = `scope=${encodeURIComponent(t.scope)}${t.targetId ? `&targetId=${encodeURIComponent(t.targetId)}` : ''}`;
      await api('PUT', `/api/v1/admin/policies?${qs}`, patch);
    } else {
      await api('PUT', '/api/v1/admin/policies/batch', { targets, patch });
    }
    if (chosenTheme && !['light', 'dark', 'christmas'].includes(chosenTheme) && state.themes.some((x) => x.id === chosenTheme)) {
      await api('POST', `/api/v1/admin/themes/${encodeURIComponent(chosenTheme)}/assign-targets`, {
        targets,
        mode: patch.lockTheme ? 'lock' : 'apply',
      });
    }
    if (revision !== draftRevision || targetAtEdit !== targetSignature()) return;
    discardDraft();
    await refreshPreview({ keepDraft: false });
    refreshScreen();
    updateInspectorFooter();
    if (!silent) snack(`已应用到 ${targets.length} 个目标（影响 ${countImpactedDevices(targets)} 台设备）`, 'ok');
  } catch (e) {
    if (revision === draftRevision) { state.liveSync = false; render(); }
    snack('保存策略失败：' + e.message, 'err');
  }
}

// =========================================================================
// Rendering: Auth & Setup
// =========================================================================
function renderSetup() {
  return `
    <div class="auth-wrap">
      <div class="auth-card wide">
        <div class="auth-head">
          <img class="brand-logo" src="./brand.svg" alt="作业帖" />
          <div>
            <div class="auth-title">欢迎使用作业帖集控中心</div>
            <div class="auth-sub">设置学校名称和管理员账号</div>
          </div>
        </div>
        <form id="setup-form">
          <div class="grid-2">
            <div class="field">
              <div class="field-label">学校 / 机构名称</div>
              <input class="input" name="orgName" required placeholder="例如：实验中学" />
            </div>
            <div class="field">
              <div class="field-label">副标题（选填）</div>
              <input class="input" name="orgSubtitle" placeholder="智慧教室每日作业集控" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <div class="field-label">管理员账号</div>
              <input class="input" name="username" value="admin" required />
            </div>
            <div class="field">
              <div class="field-label">管理员密码（至少 8 位）</div>
              <input class="input" type="password" name="password" minlength="8" required placeholder="请设置强密码" />
            </div>
          </div>
          <div class="field">
            <div class="field-label">初始班级列表（每行一个，选填）</div>
            <textarea class="textarea" name="initialClasses" placeholder="高一(1)班&#10;高一(2)班&#10;高一(3)班">高一(1)班
高一(2)班</textarea>
          </div>
          <button type="submit" class="btn primary block" style="padding:10px">完成初始化并进入控制中心</button>
        </form>
      </div>
    </div>`;
}

function renderLogin() {
  return `
    <div class="auth-wrap">
      <div class="auth-card">
        <div class="auth-head">
          <img class="brand-logo" src="./brand.svg" alt="作业帖" />
          <div>
            <div class="auth-title">作业帖集控中心</div>
            <div class="auth-sub">管理员登录</div>
          </div>
        </div>
        <form id="login-form">
          <div class="field">
            <div class="field-label">用户名</div>
            <input class="input" name="username" value="admin" autocomplete="username" required />
          </div>
          <div class="field">
            <div class="field-label">密码</div>
            <input class="input" type="password" name="password" autocomplete="current-password" required />
          </div>
          <button type="submit" class="btn primary block" style="padding:10px;margin-top:6px">登录控制中心</button>
        </form>
      </div>
    </div>`;
}

// =========================================================================
// Rendering: Target-First Spatial Workbench
// =========================================================================
function pendingDevices() {
  const pending = (state.pairings || []).filter((p) => p.status === 'pending');

  const pendingHtml = pending.length
    ? `
      <div class="pending-banner">
        <div class="pending-banner-title">
          <span>待审批新教室设备 (${pending.length})</span>
        </div>
        ${pending
          .slice(0, 3)
          .map(
            (p) => `
            <div class="pending-item">
              <div class="row-between">
                <strong>${esc(p.deviceName || '新教室电脑')}</strong>
                <span class="badge-pill warn mono">${esc(p.displayCode || p.code)}</span>
              </div>
              <div class="muted" style="font-size:11px;margin:3px 0 6px">${esc(p.platform || 'desktop')} · ${esc(p.ip || '')}</div>
              <div class="row" style="gap:5px">
                <select class="select sm" data-pair-class="${esc(p.id)}" style="flex:1">
                  ${state.classes
                    .map((c) => `<option value="${esc(c.id)}" ${c.id === p.preferredClassId ? 'selected' : ''}>${esc(c.name)}</option>`)
                    .join('')}
                </select>
                <button type="button" class="btn xs primary" data-approve-pair="${esc(p.id)}">批准</button>
                <button type="button" class="btn xs danger" data-reject-pair="${esc(p.id)}">拒</button>
              </div>
            </div>`
          )
          .join('')}
      </div>`
    : '';

  return pendingHtml;
}

function renderStagePane() {
  const targets = getEffectiveTargets();
  const impacted = countImpactedDevices(targets);
  const dev = state.preview?.device;
  const cls = state.preview?.class;

  const titleLabel = '作业看板';
  const boardUrl = apiUrl(cls?.slug ? `/c/${encodeURIComponent(cls.slug)}` : '/');
  const meta = dev?.meta || {};
  const vpW = Math.max(800, Math.min(4096, Number(meta.viewport?.w) || 1440));
  const vpH = Math.max(500, Math.min(3072, Number(meta.viewport?.h) || 900));
  const merged = getMergedPreviewPolicy();
  const activeScale = merged.scale ?? (Number.isFinite(meta.scale) ? meta.scale : 1);
  const activeMode = meta.mode === 'checkin' ? '交作业登记' : '作业看板';
  const activeDate = /^\d{4}-\d{2}-\d{2}$/.test(meta.activeDate) ? meta.activeDate : (state.preview?.today || '');
  const stageMetaParts = [
    cls?.name,
    `${vpW}×${vpH}`,
    `${Math.round(activeScale * 100)}%`,
    activeMode,
    ...(activeDate && activeDate !== state.preview?.today ? [activeDate] : []),
    ...(dev?.name ? [dev.name] : []),
  ];

  return `
    <main class="stage-pane">
      <div class="stage-header">
        <div class="stage-target-info">
          <div class="stage-target-title">
            <span>${esc(titleLabel)}</span>
            ${impacted ? '<span class="muted">共 ' + impacted + ' 台设备</span>' : ''}
            ${dev?.online ? `<span class="badge-pill ok">● 实时在线</span>` : state.focusTarget.scope === 'device' ? `<span class="badge-pill">离线</span>` : ''}
          </div>
          <div class="stage-meta-line">${esc(stageMetaParts.join(' · '))}</div>
        </div>
        <div class="row-wrap">
          <label class="live-sync-pill ${state.liveSync ? 'on' : ''}" title="将科目卡片和窗口设置同步到所选范围">
            <span>实时同步</span>
            <span class="switch"><input type="checkbox" id="toggle-live-sync" ${state.liveSync ? 'checked' : ''} /><span class="switch-track"></span></span>
          </label>
          <button class="btn primary announce" data-quick-action="popup">
            <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="M3 9h5l12-5v16L8 15H3z M8 9v6l2 6H6l-2-6"/></svg>通知与公告
          </button>
        </div>
      </div>
      <div id="classroom" aria-label="教室大屏"></div>
      <div class="stage-actions-bar">
        ${targets.length > 1 ? `<select id="preview-target" class="select sm" aria-label="切换预览">${targets.map((t,i)=>`<option value="${i}" ${targetKey(t)===targetKey(state.focusTarget)?'selected':''}>预览 · ${esc(describeTarget(t))}</option>`).join('')}</select>` :
        `<span class="stage-meta-line">${dev ? (state.preview?.appearance ? '已同步设备外观' : '等待设备上报外观') : '班级预览'}</span>`}
        <div class="row">
          <button class="btn sm ghost" data-action="expand-board">全屏预览</button>
          <details class="stage-more"><summary>更多操作</summary><div>
            <a href="${boardUrl}" target="_blank" rel="noopener">打开网页看板</a>
            <button data-quick-cmd="sync_now">立即同步</button>
            <button data-quick-cmd="reload_plugins">重载插件</button>
            <button data-quick-cmd="check_update">检查更新</button>
            <button data-quick-cmd="restart_update">立即重启更新</button>
            ${targets.length===1?'<button data-action="open-policy-history">历史版本</button>':''}
          </div></details>
        </div>
      </div>

    </main>`;
}

function sourceTag(key) {
  if (state.selectedTargets.length > 1) return '';
  const src = state.preview?.layerSources?.[key];
  const scope = state.focusTarget.scope;
  if (!src || src === 'default') return '';
  if (src === scope && scope !== 'global') {
    return `<button type="button" class="btn xs ghost" data-reset-key="${esc(key)}" title="清除当前层覆盖，恢复继承上级">恢复继承</button>`;
  }
  const label = src === 'global' ? '继承全校' : src === 'class' ? '继承班级' : '本机覆盖';
  return `<span class="badge-pill" style="font-size:10.5px;padding:1px 6px">${label}</span>`;
}

function renderInspectorAppearance(merged) {
  const subjects = new Map(Object.entries({chinese:'语文',math:'数学',english:'英语',physics:'物理',chemistry:'化学',biology:'生物',politics:'政治',history:'历史',geography:'地理',other:'其他'}));
  const board = state.preview?.board || {};
  for (const subject of [...(board.subjects || []),...(merged.managedSubjects || [])]) subjects.set(subject.id,subject.name);
  for (const id of board.archivedSubjects || []) subjects.delete(id);
  if (!subjects.has(designSubject)) designSubject = subjects.keys().next().value;
  const local = state.preview?.appearance;
  const designed = id => merged.subjectCards?.[id] ? '集控设计' :
    local?.cardStyles?.[id]?.image ? '设备背景' : local?.cardStyles?.[id] || local?.cardBg?.[id] ? '设备设计' : '';

  return `
    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">分科目卡片</div>
      </div>
      <div class="subject-editor">
        <select id="design-subject" aria-label="设计科目" class="select">
          ${[...subjects].map(([id,name])=>`<option value="${esc(id)}" ${id===designSubject?'selected':''}>${esc(name)}${designed(id)?' · '+designed(id):''}</option>`).join('')}
        </select>
        <button class="btn soft" id="edit-design">设计卡片</button>
      </div>
      <label class="switch-row">
        <div class="switch-info">
          <div class="switch-title">锁定卡片样式 ${sourceTag('lockCardStyles')}</div>

        </div>
        <span class="switch"><input type="checkbox" data-policy-bool="lockCardStyles" ${merged.lockCardStyles ? 'checked' : ''} /><span class="switch-track"></span></span>
      </label>
    </div>

    <details class="inspector-section" data-panel="window" ${expandedPanels.has('window') ? 'open':''}><summary>标题与窗口</summary>
      <div class="field">
        <div class="field-label"><span>看板标题</span>${sourceTag('customTitleBadge')}</div>
        <input class="input sm" data-policy-str="customTitleBadge" maxlength="60" value="${esc(merged.customTitleBadge || '')}" placeholder="如：高一年级统一作业板" />
      </div>
      <div class="slider-row">
        <div class="slider-head">
          <span>全局缩放比例 ${sourceTag('scale')}</span>
          <span class="slider-val" id="val-scale">${merged.scale ? `${Math.round(merged.scale * 100)}%` : '跟随设备'}</span>
        </div>
        <input type="range" class="range-input" min="80" max="180" step="5" value="${Math.round((merged.scale || 1) * 100)}" data-policy-scale="1" />
      </div>
      <div class="grid-2" style="margin-top:8px">
        <div class="field">
          <div class="field-label">启动窗口</div>
          <select class="select sm" data-policy-select="startupWindow">
            <option value="" ${!merged.startupWindow ? 'selected' : ''}>不覆盖</option>
            <option value="fullscreen" ${merged.startupWindow === 'fullscreen' ? 'selected' : ''}>全屏看板</option>
            <option value="maximized" ${merged.startupWindow === 'maximized' ? 'selected' : ''}>最大化</option>
            <option value="normal" ${merged.startupWindow === 'normal' ? 'selected' : ''}>常规窗口</option>
          </select>
        </div>
        <div class="field">
          <div class="field-label">开机自启动</div>
          <select class="select sm" data-policy-tribool="autoStart">
            <option value="" ${merged.autoStart == null ? 'selected' : ''}>跟随本机</option>
            <option value="true" ${merged.autoStart === true ? 'selected' : ''}>强制开启</option>
            <option value="false" ${merged.autoStart === false ? 'selected' : ''}>强制关闭</option>
          </select>
        </div>
      </div>
    </details>`;
}

function getAssignmentModeForTarget(assignments, target) {
  const hit = (assignments || []).find((a) => a.scope === target.scope && (a.targetId || '') === (target.targetId || ''));
  return hit ? hit.mode : 'remove';
}

function renderInspectorPackages() {
  const focus = state.focusTarget;
  const targetCount = getEffectiveTargets().length;
  const merged = getMergedPreviewPolicy();
  const activeTheme = getActiveThemeId(merged);

  const themeRows = (state.themes || []).length
    ? state.themes
        .map((t) => {
          const curMode = targetCount === 1 ? getAssignmentModeForTarget(t.assignments, focus) : '';
          return `
            <div class="assign-item">
              <div class="row-between">
                <div>
                  <strong style="font-size:13px">${esc(t.name)}</strong>
                  <div class="muted mono" style="font-size:11px">${esc(t.id)} · v${esc(t.version)}</div>
                </div>
                <button type="button" class="btn xs ghost" data-edit-theme="${esc(t.id)}">编辑</button>
              </div>
              <div class="assign-seg">
                ${[
                  ['remove', '未分配'],
                  ['install', '仅安装'],
                  ['apply', '立即应用'],
                  ['lock', '强制锁定'],
                ]
                  .map(
                    ([mode, label]) =>
                      `<button type="button" class="${curMode === mode ? 'active' : ''}" data-assign-theme="${esc(t.id)}" data-mode="${mode}">${label}</button>`
                  )
                  .join('')}
              </div>
            </div>`;
        })
        .join('')
    : `<div class="muted" style="font-size:12.5px">暂无主题包，可点击上方按钮一键安装或上传 .zytheme。</div>`;

  const pluginRows = (state.plugins || []).length
    ? state.plugins
        .map((p) => {
          const curMode = targetCount === 1 ? getAssignmentModeForTarget(p.assignments, focus) : '';
          return `
            <div class="assign-item">
              <div class="row-between">
                <div>
                  <strong style="font-size:13px">${esc(p.name)}</strong>
                  <div class="muted mono" style="font-size:11px">${esc(p.id)} · v${esc(p.version)}</div>
                </div>
                ${p.hasNodeRuntime ? `<span class="badge-pill ${p.allowNode ? 'warn' : 'danger'}">Node</span>` : ''}
              </div>
              <div class="assign-seg">
                ${[
                  ['remove', '未分配'],
                  ['required', '必装'],
                  ['optional', '可选'],
                  ['blocked', '禁用'],
                ]
                  .map(
                    ([mode, label]) =>
                      `<button type="button" class="${curMode === mode ? 'active' : ''} ${mode === 'blocked' ? 'danger-opt' : ''}" data-assign-plugin="${esc(p.id)}" data-mode="${mode}">${label}</button>`
                  )
                  .join('')}
              </div>
            </div>`;
        })
        .join('')
    : `<div class="muted" style="font-size:12.5px">暂无插件，可上传 .ztp 压缩包或安装官方示例插件。</div>`;

  return `
    <div class="inspector-section">
      <div class="inspector-sec-head"><div class="inspector-sec-title">内置主题</div>${sourceTag('theme')}</div>
      <div class="row" style="flex-wrap:wrap">
        <select id="builtin-theme" aria-label="内置主题" class="select" style="width:auto;flex:1">
          ${BUILTIN_THEMES.some(t=>t.id===activeTheme)?'':'<option value="" disabled selected>选择内置主题</option>'}
          ${BUILTIN_THEMES.map(t=>'<option value="'+esc(t.id)+'" '+(t.id===activeTheme?'selected':'')+'>'+esc(t.name)+'</option>').join('')}
        </select>
        <label class="row"><input type="checkbox" id="builtin-lock" ${merged.lockTheme?'checked':''}> 锁定主题</label>
        <button type="button" class="btn soft" id="apply-builtin">应用</button>
      </div>
    </div>
    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">主题包</div>
        <div class="row" style="gap:5px">
          <button type="button" class="btn xs soft" data-action="new-theme-studio">新建主题包</button>
          <button type="button" class="btn xs soft" data-action="install-starter-themes">官方示例</button>
          <label class="btn xs" style="cursor:pointer">上传<input type="file" accept=".zytheme,.json" id="quick-upload-theme" style="display:none" /></label>
        </div>
      </div>
      ${themeRows}
    </div>

    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">插件</div>
        <div class="row" style="gap:5px">
          <button type="button" class="btn xs soft" data-action="install-starter-plugins">官方示例</button>
          <label class="btn xs" style="cursor:pointer">上传<input type="file" accept=".ztp,.zip,.json,.ztplugin.json" id="quick-upload-plugin" style="display:none" /></label>
        </div>
      </div>
      ${pluginRows}
    </div>`;
}

function renderInspectorPermissions(merged) {
  const switches = [
    ['readOnlyMode', '全员只读模式', '禁止网页端和教室端修改作业'],
    ['allowAiLab', '允许 AI 作业助手', '开启智能解析与 AI 工具'],
    ['allowVoiceAi', '允许语音录入 AI', '开启课堂语音转作业'],
    ['allowClearDay', '允许一键清空当日', '防误删时可关闭'],
    ['allowLocalPlugins', '允许教室本地装插件', '关闭后仅运行集控下发插件'],
    ['allowNodePlugins', '允许 Node 后端插件', '高权限，建议按需开启'],
    ['lockSettings', '锁定客户端设置', '修改本地设置需输入管理员 PIN'],
    ['lockUnenroll', '禁止随意退出集控', '解绑需管理员或离线退出口令'],
  ];

  const excludedStr = Array.isArray(merged.excludedSeats) ? merged.excludedSeats.join(', ') : '';

  return `
    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">功能权限</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:7px">
        ${switches
          .map(
            ([key, title, desc]) => `
            <label class="switch-row">
              <div class="switch-info">
                <div class="switch-title">${title} ${sourceTag(key)}</div>
                <div class="switch-desc">${desc}</div>
              </div>
              <span class="switch"><input type="checkbox" data-policy-bool="${key}" ${merged[key] ? 'checked' : ''} /><span class="switch-track"></span></span>
            </label>`
          )
          .join('')}
      </div>
      <div class="grid-2" style="margin-top:10px">
        <div class="field">
          <div class="field-label">设置锁 PIN（选填）</div>
          <input class="input sm" type="password" data-policy-pin="settingsPin" placeholder="${merged.settingsPinHash ? '已设置' : '如 4321'}" />
        </div>
        <div class="field">
          <div class="field-label">离线退出 PIN（选填）</div>
          <input class="input sm" type="password" data-policy-pin="localExitPin" placeholder="${merged.localExitPinHash ? '已设置' : '离线应急口令'}" />
        </div>
      </div>
    </div>

    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">座号与班务配置</div>
        ${sourceTag('seatCount')}
      </div>
      <div class="grid-2">
        <div class="field">
          <div class="field-label">班级总座号数</div>
          <input class="input sm" type="number" min="1" max="200" data-policy-int="seatCount" value="${merged.seatCount ?? ''}" placeholder="不覆盖" />
        </div>
        <div class="field">
          <div class="field-label">轮询同步间隔 (秒)</div>
          <input class="input sm" type="number" min="5" max="600" data-policy-int="syncIntervalSec" value="${merged.syncIntervalSec ?? 30}" />
        </div>
      </div>
      <div class="field">
        <div class="field-label">空座 / 排除座号（逗号分隔）</div>
        <input class="input sm" data-policy-seats="excludedSeats" value="${esc(excludedStr)}" placeholder="如：12, 35, 48" />
      </div>
    </div>`;
}

function renderInspectorNotify() {
  const targets = getEffectiveTargets();
  const relevantAnns = (state.announcements || []).filter((a) => targets.some(focus => {
    if (focus.scope === 'global') return a.scope === 'global';
    if (focus.scope === 'class') return a.scope === 'global' || (a.scope === 'class' && a.targetId === focus.targetId);
    const dev = state.devices.find((d) => d.id === focus.targetId);
    return a.scope === 'global' || (a.scope === 'class' && a.targetId === dev?.classId) || (a.scope === 'device' && a.targetId === focus.targetId);
  }));

  return `
    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">顶部公告</div>
        <span class="badge-pill brand">${targets.length} 个目标</span>
      </div>
      <form id="inline-ann-form">
        <div class="field">
          <input class="input sm" name="text" required placeholder="输入滚动公告内容，如：今日下午 4:30 大扫除" />
        </div>
        <div class="grid-2" style="margin-bottom:8px">
          <select class="select sm" name="tone">
            <option value="info">通知蓝</option>
            <option value="success">喜报绿</option>
            <option value="warning">提醒橙</option>
            <option value="urgent">紧急红</option>
          </select>
          <select class="select sm" name="speed">
            <option value="normal">常规滚动</option>
            <option value="slow">慢速</option>
            <option value="fast">快速</option>
          </select>
        </div>
        <button type="submit" class="btn primary sm block">发布公告到选中目标</button>
      </form>
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:6px">
        ${
          relevantAnns.length
            ? relevantAnns
                .slice(0, 6)
                .map(
                  (a) => `
                  <div class="assign-item" style="margin:0;padding:8px">
                    <div class="row-between">
                      <span class="badge-pill ${a.tone === 'urgent' ? 'danger' : a.tone === 'warning' ? 'warn' : a.tone === 'success' ? 'ok' : 'info'}">${esc(a.scope === 'global' ? '全校' : a.scope === 'class' ? '班级' : '设备')}</span>
                      <button type="button" class="btn xs danger" data-del-ann="${esc(a.id)}">删除</button>
                    </div>
                    <div style="font-size:12.5px">${esc(a.text)}</div>
                  </div>`
                )
                .join('')
            : `<div class="muted" style="font-size:12px">当前目标暂无生效公告</div>`
        }
      </div>
    </div>

    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">弹窗通知</div>
      </div>
      <form id="inline-popup-form">
        <div class="field">
          <input class="input sm" name="title" placeholder="弹窗标题（如：教务处紧急通知）" />
        </div>
        <div class="field">
          <textarea class="textarea" style="min-height:60px" name="message" required placeholder="输入要立即弹出在教室屏幕上的正文内容"></textarea>
        </div>
        <button type="submit" class="btn soft sm block">立即推送弹窗</button>
      </form>
    </div>

    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">最近指令回执</div>
      </div>
      ${
        (state.commands || []).slice(0, 5).length
          ? state.commands
              .slice(0, 5)
              .map(
                (c) => {
                  const labels = {
                    popup: '弹窗通知',
                    sync_now: '立即同步',
                    set_theme: '切换主题',
                    clear_day: '清空看板',
                    reload_plugins: '重载插件',
                    check_update: '检查更新',
                    restart_update: '立即重启更新',
                    unenroll: '解除绑定',
                  };
                  return `
                <div class="row-between" style="padding:5px 0;border-bottom:1px solid var(--border);font-size:12px">
                  <span><strong>${esc(labels[c.type] || c.type)}</strong> · <span class="muted">${esc(c.scope)}</span></span>
                  <span class="badge-pill ${c.ackCount >= c.targetTotal && c.targetTotal > 0 ? 'ok' : ''}">回执 ${c.ackCount}/${c.targetTotal}</span>
                </div>`;
                }
              )
              .join('')
          : `<div class="muted" style="font-size:12px">暂无下发指令</div>`
      }
    </div>`;
}

function renderInspectorDetail() {
  const targets = getEffectiveTargets();
  if (targets.length > 1) {
    return `
      <div class="inspector-section">
        <div class="inspector-sec-head">
          <div class="inspector-sec-title">已多选目标 (${targets.length})</div>
          <button type="button" class="btn xs ghost" data-action="clear-multi">清空</button>
        </div>
        <div class="chip-bar">
          ${targets
            .map(
              (t) =>
                `<span class="badge-pill brand">${esc(describeTarget(t))} <button type="button" class="btn xs ghost" style="padding:0 3px" data-remove-multi="${esc(targetKey(t))}">×</button></span>`
            )
            .join('')}
        </div>
        <div class="muted" style="font-size:12px;margin-top:10px">当前任意外观、卡片、主题包、插件与权限调整，都会一次性同步到这 ${targets.length} 个目标（共 ${countImpactedDevices(targets)} 台设备）。</div>
      </div>`;
  }

  const f = state.focusTarget;
  if (f.scope === 'device') {
    const d = state.devices.find((x) => x.id === f.targetId);
    if (!d) return `<div class="muted">设备未找到</div>`;
    return `
      <div class="inspector-section">
        <div class="inspector-sec-head">
          <div class="inspector-sec-title">教室设备档案</div>
          <span class="badge-pill ${d.online ? 'ok' : ''}">${d.online ? '在线' : '离线'}</span>
        </div>
        ${
          d.cloneAlert
            ? `<div class="pending-banner" style="margin-bottom:10px;background:#fee2e2;border-color:#fecaca">
                 <div style="font-size:12px;font-weight:700;color:#991b1b">检测到硬件指纹变动：${esc(formatCloneAlert(d.cloneAlert))}</div>
                 <button type="button" class="btn xs danger" style="margin-top:6px" data-clear-clone="${esc(d.id)}">确认并清除告警</button>
               </div>`
            : ''
        }
        <form id="device-edit-form">
          <div class="field">
            <div class="field-label">设备名称</div>
            <input class="input sm" name="name" value="${esc(d.name)}" required />
          </div>
          <div class="field">
            <div class="field-label">所属班级</div>
            <select class="select sm" name="classId">
              <option value="">未分配</option>
              ${state.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === d.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="muted mono" style="font-size:11.5px;line-height:1.7;margin-bottom:10px">
            版本：${esc(d.appVersion || '未知')} · 系统：${esc(d.platform || '—')}<br/>
            IP：${esc(d.ip || d.lastIp || '—')} · MAC：${esc(d.macAddress || '—')}<br/>
            当前画面：${esc(d.meta?.theme || '默认')} / ${esc(formatViewport(d.meta?.viewport))}
          </div>
          <div class="row-between">
            <button type="button" class="btn sm danger" data-revoke-device="${esc(d.id)}">解绑设备</button>
            <button type="submit" class="btn sm primary">保存修改</button>
          </div>
        </form>
      </div>`;
  }

  if (f.scope === 'class') {
    const c = state.classes.find((x) => x.id === f.targetId);
    if (!c) return `<div class="muted">班级未找到</div>`;
    return `
      <div class="inspector-section">
        <div class="inspector-sec-head">
          <div class="inspector-sec-title">班级信息与访问码</div>
          <button type="button" class="btn xs danger" data-archive-class="${esc(c.id)}">归档班级</button>
        </div>
        <form id="class-edit-form">
          <div class="grid-2">
            <div class="field">
              <div class="field-label">班级名称</div>
              <input class="input sm" name="name" value="${esc(c.name)}" required />
            </div>
            <div class="field">
              <div class="field-label">年级</div>
              <input class="input sm" name="grade" value="${esc(c.grade || '')}" />
            </div>
          </div>
          <label class="switch-row" style="margin-bottom:10px">
            <div class="switch-info">
              <div class="switch-title">允许家长/学生免密公开查看</div>
              <div class="switch-desc">仅展示作业列表，自动隐藏老师私密备注与交作业座号</div>
            </div>
            <span class="switch"><input type="checkbox" name="publicRead" ${c.publicRead ? 'checked' : ''} /><span class="switch-track"></span></span>
          </label>
          <button type="submit" class="btn sm primary block">保存班级信息</button>
        </form>
      </div>

      <div class="inspector-section">
        <div class="inspector-sec-head">
          <div class="inspector-sec-title">通行码</div>
          <button type="button" class="btn xs soft" data-rotate-class="${esc(c.id)}">重置全部码</button>
        </div>
        ${[
          ['家长只读码', c.readCode],
          ['老师编辑码', c.editCode],
          ['教室绑定码', c.enrollCode],
        ]
          .map(
            ([label, code]) => `
            <div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--border)">
              <span class="muted" style="font-size:12.5px">${label}</span>
              <div class="row" style="gap:6px">
                <strong class="mono">${esc(code)}</strong>
                <button type="button" class="btn xs" data-copy-text="${esc(code)}">复制</button>
              </div>
            </div>`
          )
          .join('')}
      </div>`;
  }

  // Global summary
  const m = state.dashboard?.metrics || {};
  const vDist = state.dashboard?.versionDistribution || {};
  return `
    <div class="inspector-section">
      <div class="inspector-sec-head">
        <div class="inspector-sec-title">全校运行概况</div>
        <span class="badge-pill brand">v${esc(state.dashboard?.serverVersion || '2.0.6')}</span>
      </div>
      <div class="muted" style="font-size:12.5px;line-height:1.9">
        学校名称：<strong>${esc(state.org?.name || '—')}</strong><br/>
        班级数量：<strong>${m.totalClasses ?? 0}</strong> 个 · 接入设备：<strong>${m.totalDevices ?? 0}</strong> 台（在线 ${m.onlineDevices ?? 0} 台）<br/>
        托管主题包：<strong>${m.hostedThemes ?? state.themes.length}</strong> 套 · 插件包：<strong>${m.hostedPlugins ?? state.plugins.length}</strong> 个<br/>
        今日全校作业总量：<strong>${m.todayHomeworkTotal ?? 0}</strong> 项
      </div>
      ${
        Object.keys(vDist).length
          ? `<div class="field" style="margin-top:10px">
               <div class="field-label">客户端版本分布</div>
               <div class="chip-bar">${Object.entries(vDist)
                 .map(([v, cnt]) => `<span class="badge-pill mono">${esc(v)} × ${cnt}</span>`)
                 .join('')}</div>
             </div>`
          : ''
      }
    </div>`;
}

function saveFooter() {
  return `
      <div class="inspector-footer">
        <span id="draft-status-pill" role="status" class="badge-pill" style="margin-right:auto">${state.draftDirty ? '未保存' : '已保存'}</span>
        <button type="button" class="btn sm ghost" data-action="reset-draft">重置</button>
        <button type="button" class="btn sm primary" id="btn-apply-policy" ${state.draftDirty ? '' : 'disabled'}>应用更改</button>
      </div>`;
}

function mainPanel() {
  if (state.view === 'workbench') return `<div class="workbench">${renderStagePane()}
    <aside class="inspector-pane"><div class="inspector-body">${renderInspectorAppearance(getMergedPreviewPolicy())}</div>${saveFooter()}</aside></div>`;
  if (state.view === 'library') return renderLibraryView(state);
  if (state.view === 'settings') return renderSettingsView(state);
  const panels = {
    ai: ['AI 服务', () => renderAiView(state)],
    packages: ['主题与插件', renderInspectorPackages],
    permissions: ['使用权限', () => renderInspectorPermissions(getMergedPreviewPolicy()) + saveFooter()],
    notify: ['通知与指令', renderInspectorNotify],
    detail: ['班级与设备', () => pendingDevices() + renderInspectorDetail() +
      '<div class="row"><button class="btn" data-action="open-new-class">新建班级</button><button class="btn" data-action="open-enroll-guide">接入设备</button></div>'],
    updates: ['版本推送', () => pushView(state,packageManager(state))],
  };
  const [title,content] = panels[state.view];
  const targets = getEffectiveTargets();
  const scope = state.view === 'ai' ? '全校共用 · 设备使用权限在「使用权限」中设置' : targets.length === 1 ? scopeLabel(state) : targets.map(describeTarget).join('、');
  return `<main class="page-scroll"><div class="settings-sheet"><h1>${title}</h1>
    <div class="scope-caption" title="${esc(scope)}">${esc(scope)}</div>${content()}</div></main>`;
}

function renderShell() {
  return `<div class="admin-shell">${navigation(state)}${mainPanel()}</div>`;
}

async function canChangeScope() {
  if (state.draftDirty && state.liveSync) await applyPolicyChanges();
  if (state.draftDirty) snack('请先应用或重置更改');
  return !state.draftDirty;
}

function paintProgress() {
  const transfer = document.getElementById('transfers');
  const form = document.getElementById('update-policy-form');
  if (!transfer || !form) return;
  transfer.innerHTML = progressView(state,form.elements.release.value);
  const devices = scopedDevices(state);
  const online = devices.filter(d=>d.online).length;
  document.querySelector('.scope-info').textContent = devices.length + ' 台设备 · ' + online + ' 台在线';
  form.querySelector('.push-footer span').textContent = '范围内在线 ' + online + ' / ' + devices.length + ' 台';
}

let fetchingTransfers = false;
async function refreshTransfers() {
  if (!state.authed || state.view !== 'updates' || fetchingTransfers) return;
  fetchingTransfers = true;
  try {
    const [devices, updates] = await Promise.all([api('GET','/api/v1/admin/devices'),api('GET','/api/v1/admin/updates/policy')]);
    if (state.view !== 'updates') return;
    state.devices = devices;
    state.updates = updates;
    paintProgress();
  } catch { /* SSE or the next refresh will reconcile the snapshot. */ }
  finally { fetchingTransfers = false; }
}
// Reconcile after lost SSE events, server restarts and devices silently going offline.
setInterval(() => { if (!document.hidden) refreshTransfers(); }, 8000);

appEl.addEventListener('change', async ({target}) => {
  if (target.id === 'design-subject') {
    designSubject = target.value;
    render();
    return;
  }
  if (target.id === 'preview-target') {
    if (!await canChangeScope()) { render(); return; }
    state.focusTarget = state.selectedTargets[Number(target.value)];
    await refreshPreview();
    render();
    return;
  }
  if (target.form?.id !== 'update-policy-form') return;
  if (target.name === 'timing') {
    state.installTiming = target.value;
    document.getElementById('window-times').hidden = target.value !== 'window';
  }
  if (target.name !== 'release') return;
  const choice = state.pushChoice = target.value;
  target.form.querySelector('[type="submit"]').textContent = choice === 'off' ? '保存策略' : '推送更新';
  const release = releaseFor(state.updates,choice);
  paintProgress();
  if (!release) return;
  try {
    const res = await api('POST','/api/v1/admin/updates/prepare',{tagName:release.tagName});
    if (choice === state.pushChoice) {
      state.updates.releases = res.releases;
      paintProgress();
    }
  } catch (err) { snack(err.message,'err'); }
});

function render() {
  if (!state.booted) return;
  if (!state.initialized) {
    appEl.innerHTML = renderSetup();
    return;
  }
  if (!state.authed) {
    disposeBoard('classroom');
    appEl.innerHTML = renderLogin();
    return;
  }
  // Replacing an iframe reloads CanvasKit. Patch only the surrounding controls.
  const shell = renderShell();
  if (state.view === 'workbench' && appEl.querySelector('#classroom')) {
    const next = document.createElement('template');
    next.innerHTML = shell;
    for (const selector of ['.rail', '.stage-header', '.stage-actions-bar', '.inspector-pane']) {
      const current = appEl.querySelector(selector);
      const replacement = next.content.querySelector(selector);
      if (!current || !replacement) continue;
      const scroll = current.querySelector('.inspector-body')?.scrollTop || 0;
      current.replaceWith(replacement);
      const scrolling = replacement.querySelector('.inspector-body');
      if (scrolling) scrolling.scrollTop = scroll;
    }
  } else {
    disposeBoard('classroom');
    appEl.innerHTML = shell;
  }
  if (state.view === 'workbench') refreshScreen();
  const nav = appEl.querySelector('.rail nav [aria-current]');
  if (nav && window.innerWidth <= 960) nav.parentNode.scrollLeft = nav.offsetLeft - 80;
}

// =========================================================================
// Modals (Theme Pack Visual Studio, Quick Dialogs, Confirm)
// =========================================================================
function closeModal() {
  disposeBoard('theme-studio-preview');
  modalRoot.innerHTML = '';
}

function openModal(title, bodyHtml, { wide = false, footHtml = '' } = {}) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title">${esc(title)}</div>
          <button type="button" class="btn xs ghost" id="modal-close-btn">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
      </div>
    </div>`;
}

function confirmDialog(title, message, onConfirm) {
  openModal(
    title,
    `<div style="font-size:14px;line-height:1.6">${esc(message)}</div>`,
    {
      footHtml: `<button type="button" class="btn" id="cfm-cancel">取消</button><button type="button" class="btn danger" id="cfm-ok">确认执行</button>`,
    }
  );
  document.getElementById('cfm-cancel')?.addEventListener('click', closeModal);
  document.getElementById('cfm-ok')?.addEventListener('click', async () => {
    closeModal();
    await onConfirm();
  });
}

function openThemeStudioModal(existingPack = null) {
  const isEdit = Boolean(existingPack);
  const p = existingPack
    ? structuredClone(existingPack)
    : {
        schema: 1,
        id: 'school-custom-' + Math.floor(100 + Math.random() * 900),
        name: '校园定制主题',
        author: state.org?.name || '学校教务处',
        version: '1.0.0',
        description: '可视化设计的校园专属作业看板主题',
        base: 'light',
        colors: { surface: '#EEF7F2', surfaceContainerLow: '#FFFFFF', primary: '#006D40', onSurface: '#171D19', onSurfaceVariant: '#56675D', outlineVariant: '#C7DBD0' },
        board: { layout: 'columns', top: '#E8F6EE', bottom: '#F7FBF9', gutter: 14 },
        chrome: { dock: '#FFFFFF', dockRadius: 24, buttonRadius: 14 },
        card: { fill: '#FFFFFF', accent: '#006D40', radius: 20, shadow: 12, border: 1, padding: 1.05, gap: 1.1, stripe: true, divider: true },
      };

  const renderForm = () => `
    <form id="theme-studio-form">
      <div class="grid-3">
        <div class="field">
          <div class="field-label">主题 ID（英文字母数字）</div>
          <input class="input sm mono" name="id" value="${esc(p.id)}" ${isEdit ? 'readonly' : ''} pattern="^[a-z][a-z0-9_-]{0,47}$" required />
        </div>
        <div class="field">
          <div class="field-label">主题名称</div>
          <input class="input sm" name="name" value="${esc(p.name)}" required maxlength="40" />
        </div>
        <div class="field">
          <div class="field-label">明暗基底</div>
          <select class="select sm" name="base">
            <option value="light" ${p.base !== 'dark' ? 'selected' : ''}>浅色模式</option>
            <option value="dark" ${p.base === 'dark' ? 'selected' : ''}>深色模式</option>
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <div class="field-label">作者</div>
          <input class="input sm" name="author" value="${esc(p.author || '')}" maxlength="50" />
        </div>
        <div class="field">
          <div class="field-label">简介</div>
          <input class="input sm" name="description" value="${esc(p.description || '')}" maxlength="120" />
        </div>
      </div>
      <div class="grid-3" style="margin:10px 0">
        <div class="field"><div class="field-label">背景顶部色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="bgTop" value="${esc(p.board?.top || '#E8F6EE')}" /></div>
        <div class="field"><div class="field-label">背景底部色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="bgBottom" value="${esc(p.board?.bottom || '#F7FBF9')}" /></div>
        <div class="field"><div class="field-label">主题强调色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="primary" value="${esc(p.colors?.primary || '#006D40')}" /></div>
        <div class="field"><div class="field-label">卡片底色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="cardFill" value="${esc(p.card?.fill || '#FFFFFF')}" /></div>
        <div class="field"><div class="field-label">卡片文字色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="ink" value="${esc(p.colors?.onSurface || '#171D19')}" /></div>
        <div class="field"><div class="field-label">底栏底色</div><input type="color" class="color-picker-input" style="width:100%;height:34px" name="dock" value="${esc(p.chrome?.dock || '#FFFFFF')}" /></div>
      </div>
      <div class="grid-3">
        <div class="field"><div class="field-label">卡片圆角 (0-40)</div><input class="input sm" type="number" min="0" max="40" name="radius" value="${Number(p.card?.radius ?? 20)}" /></div>
        <div class="field"><div class="field-label">阴影强度 (0-28)</div><input class="input sm" type="number" min="0" max="28" name="shadow" value="${Number(p.card?.shadow ?? 12)}" /></div>
        <div class="field"><div class="field-label">底栏圆角 (0-60)</div><input class="input sm" type="number" min="0" max="60" name="dockRadius" value="${Number(p.chrome?.dockRadius ?? 24)}" /></div>
      </div>
      <div class="field">
        <div class="field-label">可选静态 PNG 背景图（不超过 1MB）</div>
        <input class="input sm" type="file" accept="image/png" name="bgPng" />
      </div>
      <div id="theme-studio-preview" style="margin-top:10px"></div>
      <div class="row-between" style="margin-top:14px">
        <label class="row" style="font-size:12.5px"><input type="checkbox" name="applyToSelected" checked /> 保存后立即应用到当前选中的目标</label>
        <div class="row">
          <button type="button" class="btn" id="ts-cancel">取消</button>
          <button type="submit" class="btn primary">保存主题包</button>
        </div>
      </div>
    </form>`;

  openModal(isEdit ? `编辑主题包 · ${p.name}` : '可视化创建主题包 (.zytheme)', renderForm(), { wide: true });

  let uploadedPngBase64 = p.board?.png || '';
  const buildPack = (form) => {
    const fd = new FormData(form);
    const isDark = fd.get('base') === 'dark';
    const nextPack = {
      schema: 1,
      id: String(fd.get('id') || '').trim(),
      name: String(fd.get('name') || '').trim(),
      author: String(fd.get('author') || '集控中心').trim(),
      version: p.version || '1.0.0',
      description: String(fd.get('description') || '').trim(),
      base: isDark ? 'dark' : 'light',
      colors: {
        ...(p.colors || {}),
        surface: String(fd.get('bgTop')),
        surfaceContainerLow: String(fd.get('cardFill')),
        primary: String(fd.get('primary')),
        onSurface: String(fd.get('ink')),
      },
      board: {
        layout: 'columns',
        top: String(fd.get('bgTop')),
        bottom: String(fd.get('bgBottom')),
        gutter: 14,
        ...(uploadedPngBase64 ? { png: uploadedPngBase64, opacity: 0.35 } : {}),
      },
      chrome: {
        dock: String(fd.get('dock')),
        dockRadius: Math.max(0, Math.min(100, Number(fd.get('dockRadius') || 24))),
        buttonRadius: 14,
      },
      card: {
        ...(p.card || {}),
        fill: String(fd.get('cardFill')),
        ink: String(fd.get('ink')),
        accent: String(fd.get('primary')),
        radius: Math.max(0, Math.min(48, Number(fd.get('radius') || 20))),
        shadow: Math.max(0, Math.min(30, Number(fd.get('shadow') || 12))),
        border: 1,
        padding: 1.04,
        gap: 1.1,
        stripe: true,
        divider: true,
      },
    };
    return nextPack;
  };

  const form = document.getElementById('theme-studio-form');
  let studioPreviewTimer = null;
  const refreshStudioPreview = () => {
    const pack = buildPack(form);
    const mount = document.getElementById('theme-studio-preview');
    if (mount) presentBoard('theme-studio-preview', pack);
  };
  const scheduleStudioPreview = () => {
    clearTimeout(studioPreviewTimer);
    studioPreviewTimer = setTimeout(refreshStudioPreview, 60);
  };
  refreshStudioPreview();

  form.addEventListener('input', scheduleStudioPreview);
  form.querySelector('input[name="bgPng"]')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
    uploadedPngBase64 = btoa(bin);
    refreshStudioPreview();
  });
  document.getElementById('ts-cancel')?.addEventListener('click', closeModal);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const pack = buildPack(form);
      const applyNow = form.querySelector('input[name="applyToSelected"]')?.checked;
      await api('POST', '/api/v1/admin/themes', { pack });
      state.themePacks[pack.id] = pack;
      if (applyNow) {
        const targets = getEffectiveTargets();
        await api('POST', `/api/v1/admin/themes/${encodeURIComponent(pack.id)}/assign-targets`, { targets, mode: 'apply' });
        if (targets.length === 1) {
          const t = targets[0];
          const qs = `scope=${encodeURIComponent(t.scope)}${t.targetId ? `&targetId=${encodeURIComponent(t.targetId)}` : ''}`;
          await api('PUT', `/api/v1/admin/policies?${qs}`, { theme: pack.id });
        } else {
          await api('PUT', '/api/v1/admin/policies/batch', { targets, patch: { theme: pack.id } });
        }
      }
      closeModal();
      await refreshCoreData();
      render();
      snack(`主题包「${pack.name}」已保存${applyNow ? '并应用到选中目标' : ''}`, 'ok');
    } catch (err) {
      snack('保存主题包失败：' + err.message, 'err');
    }
  });
}

function openNewClassModal() {
  openModal(
    '新建班级',
    `<form id="new-class-form">
       <div class="field"><div class="field-label">班级名称</div><input class="input" name="name" required placeholder="例如：高一(3)班" /></div>
       <div class="field"><div class="field-label">年级</div><input class="input" name="grade" placeholder="例如：高一" /></div>
       <label class="switch-row" style="margin-bottom:14px">
         <div class="switch-info"><div class="switch-title">允许家长/学生免密公开查看</div></div>
         <span class="switch"><input type="checkbox" name="publicRead" checked /><span class="switch-track"></span></span>
       </label>
       <button type="submit" class="btn primary block">创建班级</button>
     </form>`
  );
  document.getElementById('new-class-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const created = await api('POST', '/api/v1/admin/classes', {
        name: String(fd.get('name') || '').trim(),
        grade: String(fd.get('grade') || '').trim(),
        publicRead: fd.get('publicRead') === 'on',
      });
      closeModal();
      state.focusTarget = { scope: 'class', targetId: created.id };
      state.selectedTargets = [{ scope: 'class', targetId: created.id }];
      await refreshCoreData();
      render();
      snack(`班级「${created.name}」已创建`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  });
}

function openEnrollGuideModal() {
  const origin = `${window.location.origin}${BASE_PATH}`;
  openModal(
    '接入教室新设备',
    `<div class="field">
       <div class="field-label">方式一：在教室电脑打开作业帖 → 设置 → 校园集控 → 填写服务器地址</div>
       <div class="code-box">${esc(origin)}</div>
     </div>
     <div class="field">
       <div class="field-label">方式二：Windows 终端一键预配置</div>
       <div class="code-box">irm ${esc(origin)}/install.ps1 | iex</div>
     </div>
     <div class="field">
       <div class="field-label">方式三：Linux / 统信 / 麒麟一键预配置</div>
       <div class="code-box">curl -fsSL ${esc(origin)}/install.sh | bash</div>
     </div>
     <div class="muted" style="font-size:12.5px">教室电脑提交配对请求后，会实时出现在左侧栏顶部的「待审批新教室设备」横幅中，一键批准即可上线。</div>`
  );
}

async function openPolicyHistoryModal() {
  const t = state.focusTarget;
  const qs = `scope=${encodeURIComponent(t.scope)}${t.targetId ? `&targetId=${encodeURIComponent(t.targetId)}` : ''}`;
  try {
    const hist = await api('GET', `/api/v1/admin/policies/history?${qs}`);
    openModal(
      `策略历史版本 · ${describeTarget(t)}`,
      hist.length
        ? hist
            .slice(0, 15)
            .map(
              (h) => `
              <div class="assign-item">
                <div class="row-between">
                  <div><strong>v${h.version}</strong> · <span class="muted">${esc(h.actor || 'admin')}</span> ${h.note ? `· ${esc(h.note)}` : ''}</div>
                  <button type="button" class="btn xs soft" data-rollback-id="${esc(h.id)}">回滚到此版</button>
                </div>
                <div class="muted mono" style="font-size:11px;word-break:break-all">${esc(JSON.stringify(h.patch || h.policy || {}))}</div>
              </div>`
            )
            .join('')
        : `<div class="muted">暂无策略历史记录</div>`
    );
  } catch (err) {
    snack(err.message, 'err');
  }
}

function openSplashModal(orientation) {
  openModal(
    orientation === 'portrait' ? '配置竖版开屏图' : '配置横版开屏图',
    `<form id="settings-editor">
       <div class="field">
         <div class="field-label">选择 PNG、JPEG 或 WebP 图片（最大 4MB）</div>
         <input class="input" type="file" accept="image/png,image/jpeg,image/webp" required />
       </div>
       <img class="splash-preview" id="splash-preview-img" style="display:none" alt="开屏预览" />
       <button type="submit" class="btn primary block">上传并生效</button>
     </form>`
  );
  const form = document.getElementById('settings-editor');
  const fileIn = form.querySelector('input[type="file"]');
  const previewImg = document.getElementById('splash-preview-img');
  let previewUrl = '';
  fileIn.addEventListener('change', () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    previewImg.src = previewUrl;
    previewImg.style.display = 'block';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = fileIn.files?.[0];
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      state.splash = await api('PUT', '/api/v1/admin/splash?orientation='+orientation, buf, { raw: true });
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = '';
      }
      closeModal();
      render();
      snack('开屏图已更新', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  });
}

function openAiProviderModal(fieldKey) {
  openModal(
    fieldKey === 'llmProviders' ? '添加大模型对话线路 (LLM)' : '添加语音识别线路 (ASR)',
    `<form id="settings-editor">
       <div class="field"><div class="field-label">线路名称</div><input class="input" name="name" required placeholder="例如：DeepSeek / 通义千问" /></div>
       <div class="field"><div class="field-label">接口地址 (Base URL)</div><input class="input" name="baseUrl" required placeholder="https://api.example.com/v1" /></div>
       <div class="field"><div class="field-label">模型名称</div><input class="input" name="model" required placeholder="例如：deepseek-chat" /></div>
       <div class="field"><div class="field-label">API Key</div><input class="input" type="password" name="apiKey" required placeholder="sk-..." /></div>
       <button type="submit" class="btn primary block">添加并保存</button>
     </form>`
  );
  document.getElementById('settings-editor')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const list = [...(state.ai[fieldKey] || [])];
    list.push({
      name: String(fd.get('name') || '').trim(),
      baseUrl: String(fd.get('baseUrl') || '').trim(),
      model: String(fd.get('model') || '').trim(),
      apiKey: String(fd.get('apiKey') || '').trim(),
      enabled: true,
    });
    try {
      await api('PUT', '/api/v1/admin/ai/config', { ...state.ai, enabled: true, [fieldKey]: list });
      closeModal();
      await loadAi();
      render();
      snack('AI 线路已添加', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  });
}

function openPasswordModal() {
  openModal(
    '修改管理员密码',
    `<form id="pwd-change-form">
       <div class="field"><div class="field-label">当前密码</div><input class="input" type="password" name="currentPassword" required /></div>
       <div class="field"><div class="field-label">新密码（至少 8 位）</div><input class="input" type="password" name="newPassword" minlength="8" required /></div>
       <button type="submit" class="btn primary block">确认修改（其他登录将失效）</button>
     </form>`
  );
  document.getElementById('pwd-change-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('POST', '/api/v1/admin/password', {
        currentPassword: String(fd.get('currentPassword') || ''),
        newPassword: String(fd.get('newPassword') || ''),
      });
      closeModal();
      snack('管理员密码已更新', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  });
}

function openProvisioningRuleModal() {
  openModal(
    '添加零接触自动分组规则',
    `<form id="prov-rule-form">
       <div class="field"><div class="field-label">目标班级</div>
         <select class="select" name="classId" required>
           ${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
         </select>
       </div>
       <div class="grid-2">
         <div class="field"><div class="field-label">匹配维度</div>
           <select class="select" name="matchType">
             <option value="mac">MAC 地址</option>
             <option value="ip">固定 IP</option>
             <option value="cidr">网段 CIDR</option>
             <option value="hostname">主机名前缀</option>
           </select>
         </div>
         <div class="field"><div class="field-label">匹配值</div><input class="input" name="pattern" required placeholder="AA:BB:CC:DD:EE:FF" /></div>
       </div>
       <div class="field"><div class="field-label">自动命名模板（选填）</div><input class="input" name="deviceNameTemplate" placeholder="例如：高一1班大屏" /></div>
       <button type="submit" class="btn primary block">添加规则</button>
     </form>`
  );
  document.getElementById('prov-rule-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('POST', '/api/v1/admin/provisioning-rules', {
        classId: String(fd.get('classId') || ''),
        matchType: String(fd.get('matchType') || 'mac'),
        pattern: String(fd.get('pattern') || '').trim(),
        deviceNameTemplate: String(fd.get('deviceNameTemplate') || '').trim(),
      });
      closeModal();
      await loadSettingsExtra();
      render();
      snack('自动分组规则已添加', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  });
}

async function handleThemeUploadFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const pack = JSON.parse(text);
    const saved = await api('POST', '/api/v1/admin/themes', { pack });
    state.themePacks[saved.id] = pack;
    await refreshCoreData({ keepDraft: state.draftDirty });
    render();
    snack(`主题包「${saved.name}」上传成功`, 'ok');
  } catch (err) {
    snack('上传主题包失败：' + err.message, 'err');
  }
}

async function handlePluginUploadFile(file) {
  if (!file) return;
  try {
    if (file.name.toLowerCase().endsWith('.ztp') || file.name.toLowerCase().endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      const saved = await api('POST', '/api/v1/admin/plugins/upload-ztp', buf, { raw: true });
      await refreshCoreData({ keepDraft: state.draftDirty });
      render();
      snack(`插件包「${saved.name}」(.ztp) 上传成功`, 'ok');
    } else {
      const text = await file.text();
      const body = JSON.parse(text);
      const saved = await api('POST', '/api/v1/admin/plugins', body);
      await refreshCoreData({ keepDraft: state.draftDirty });
      render();
      snack(`插件「${saved.name}」上传成功`, 'ok');
    }
  } catch (err) {
    snack('上传插件失败：' + err.message, 'err');
  }
}

// =========================================================================
// Delegated Event Handlers (100% CSP-Safe, Zero Inline Scripts)
// =========================================================================
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalRoot.innerHTML) closeModal();
});

modalRoot.addEventListener('click', async (e) => {
  if (e.target.id === 'modal-backdrop' || e.target.id === 'modal-close-btn') {
    closeModal();
    return;
  }
  const rb = e.target.closest('[data-rollback-id]');
  if (rb) {
    try {
      await api('POST', '/api/v1/admin/policies/rollback', { historyId: rb.dataset.rollbackId });
      closeModal();
      await refreshCoreData();
      render();
      snack('策略已回滚并通知教室端', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  }
});

appEl.addEventListener('click', async (e) => {
  const el = e.target.closest('button, a, [data-select-target]');
  if (!el) return;

  if (el.id === 'edit-design') {
    const entry = projections.get('classroom');
    if (!entry?.ready || entry.slot.dataset.state !== 'painted') { snack('请等待看板加载完成'); return; }
    entry.editSubject = document.getElementById('design-subject').value;
    entry.editScope = targetSignature();
    entry.slot.classList.add('editing');
    entry.frame.inert = false;
    entry.frame.focus();
    entry.frame.contentWindow.postMessage('zyt:edit:' + entry.editSubject, location.origin);
    return;
  }
  if (el.id === 'scope-picker') {
    if (!await canChangeScope()) return;
    openPicker(state,openModal,closeModal,async targets => {
      const old = state.selectedTargets;
      const oldFocus = state.focusTarget;
      appEl.inert = true;
      state.selectedTargets = targets;
      state.focusTarget = targets[0];
      try {
        await refreshPreview();
        if (['library','settings','ai'].includes(state.view)) state.view = 'workbench';
      } catch (err) {
        state.selectedTargets = old;
        state.focusTarget = oldFocus;
        snack(err.message,'err');
      } finally { appEl.inert = false; }
      render();
    });
    return;
  }

  // Top nav
  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    if (!await canChangeScope()) return;
    const nextView = navBtn.dataset.nav;
    try {
      if (nextView === 'updates') {
        await Promise.all([loadLibraryExtra(), refreshCoreData({keepDraft:true})]);
        state.pushChoice = null;
        state.installTiming = null;
      }
      if (nextView === 'ai') await loadAi();
      if (nextView === 'settings') await loadSettingsExtra();
      state.view = nextView;
      render();
    } catch (err) { snack(err.message, 'err'); }
    return;
  }

  // Library sub-tabs
  const libTab = e.target.closest('[data-lib-tab]');
  if (libTab) {
    state.libraryTab = libTab.dataset.libTab;

    render();
    return;
  }

  if (e.target.closest('[data-remove-multi],[data-action="clear-multi"]') && !await canChangeScope()) return;

  // Remove target from multi-select chip
  const remMulti = e.target.closest('[data-remove-multi]');
  if (remMulti) {
    const k = remMulti.dataset.removeMulti;
    const left = state.selectedTargets.filter((t) => targetKey(t) !== k);
    state.selectedTargets = left.length ? left : [{ scope: 'global', targetId: '' }];
    state.focusTarget = state.selectedTargets[0];
    await refreshPreview({ keepDraft: false });
    render();
    return;
  }

  // Pairing approve / reject
  const apprBtn = e.target.closest('[data-approve-pair]');
  if (apprBtn) {
    const pid = apprBtn.dataset.approvePair;
    const sel = appEl.querySelector(`select[data-pair-class="${CSS.escape(pid)}"]`);
    try {
      await api('POST', `/api/v1/admin/pairings/${encodeURIComponent(pid)}/approve`, { classId: sel?.value || state.classes[0]?.id });
      await refreshCoreData();
      render();
      snack('设备已批准并上线', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }
  const rejBtn = e.target.closest('[data-reject-pair]');
  if (rejBtn) {
    try {
      await api('POST', `/api/v1/admin/pairings/${encodeURIComponent(rejBtn.dataset.rejectPair)}/reject`, {});
      await refreshCoreData();
      render();
      snack('已拒绝该配对请求');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (e.target.closest('#apply-builtin')) {
    const theme = document.getElementById('builtin-theme').value;
    if (!theme) return;
    mutateDraft({theme,lockTheme:document.getElementById('builtin-lock').checked,cardStylePreset:'',cardStyleCustom:null},{autoPush:false});
    await applyPolicyChanges();
    render();
    return;
  }

  // Reset single inherited policy key
  const resetKey = e.target.closest('[data-reset-key]');
  if (resetKey) {
    const key = resetKey.dataset.resetKey;
    mutateDraft({ [key]: null });
    await applyPolicyChanges();
    render();
    return;
  }

  // Assign theme pack mode directly to selected target(s)
  const assignTh = e.target.closest('[data-assign-theme]');
  if (assignTh) {
    const tid = assignTh.dataset.assignTheme;
    const mode = assignTh.dataset.mode;
    const targets = getEffectiveTargets();
    try {
      await api('POST', `/api/v1/admin/themes/${encodeURIComponent(tid)}/assign-targets`, { targets, mode });
      if (mode === 'apply' || mode === 'lock') {
        const patch = {theme:tid,lockTheme:mode === 'lock',cardStylePreset:'',cardStyleCustom:null};
        if (targets.length === 1) {
          const t = targets[0];
          const qs = `scope=${encodeURIComponent(t.scope)}${t.targetId ? `&targetId=${encodeURIComponent(t.targetId)}` : ''}`;
          await api('PUT', `/api/v1/admin/policies?${qs}`, patch);
        } else {
          await api('PUT', '/api/v1/admin/policies/batch', { targets, patch });
        }
      }
      await refreshCoreData();
      render();
      snack(mode === 'remove' ? '已取消该主题包分配' : `主题包已分配到 ${targets.length} 个目标`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  // Assign plugin mode directly to selected target(s)
  const assignPl = e.target.closest('[data-assign-plugin]');
  if (assignPl) {
    const pid = assignPl.dataset.assignPlugin;
    const mode = assignPl.dataset.mode;
    const targets = getEffectiveTargets();
    try {
      await api('POST', `/api/v1/admin/plugins/${encodeURIComponent(pid)}/assign-targets`, { targets, mode });
      await refreshCoreData();
      render();
      snack(mode === 'remove' ? '已取消插件分配' : `插件已下发到 ${targets.length} 个目标`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  // Quick command buttons below screen
  const quickCmd = e.target.closest('[data-quick-cmd]');
  if (quickCmd) {
    const type = quickCmd.dataset.quickCmd;
    if (type === 'restart_update' && !window.confirm('确定向当前范围发送立即重启更新指令？')) return;
    const targets = getEffectiveTargets();
    try {
      if (targets.length === 1) {
        await api('POST', '/api/v1/admin/commands', { scope: targets[0].scope, targetId: targets[0].targetId, type, payload: {} });
      } else {
        await api('POST', '/api/v1/admin/commands/batch', { targets, type, payload: {} });
      }
      await refreshCoreData({ keepDraft: state.draftDirty });
      render();
      snack(`已向 ${targets.length} 个目标发送指令`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }
  const quickAct = e.target.closest('[data-quick-action]');
  if (quickAct) {
    if (!await canChangeScope()) return;
    state.view = 'notify';
    render();
    return;
  }

  // Apply Policy button
  if (e.target.closest('#btn-apply-policy')) {
    await applyPolicyChanges();
    render();
    return;
  }

  // Named actions
  const actBtn = e.target.closest('[data-action]');
  if (actBtn) {
    const a = actBtn.dataset.action;
    if (a === 'logout') {
      await api('POST', '/api/v1/admin/logout', {}).catch(() => {});
      discardDraft();
      state.authed = false;
      stopSse();
      render();
    } else if (a === 'clear-multi') {
      state.selectedTargets = [{ scope: 'global', targetId: '' }];
      state.focusTarget = { scope: 'global', targetId: '' };
      await refreshPreview();
      render();
    } else if (a === 'expand-board') {
      const slot = document.getElementById('classroom');
      if(slot?.requestFullscreen) await slot.requestFullscreen();
    } else if (a === 'reset-draft') {
      discardDraft();
      render();
    } else if (a === 'open-new-class') {
      openNewClassModal();
    } else if (a === 'open-enroll-guide') {
      openEnrollGuideModal();
    } else if (a === 'open-policy-history') {
      await openPolicyHistoryModal();
    } else if (a === 'new-theme-studio') {
      openThemeStudioModal(null);
    } else if (a === 'install-starter-themes') {
      try {
        const res = await api('POST', '/api/v1/admin/themes/install-starters', {});
        await refreshCoreData({ keepDraft: state.draftDirty });
        render();
        snack(`已安装 ${(res.themes || []).length} 套官方主题包`, 'ok');
      } catch (err) {
        snack(err.message, 'err');
      }
    } else if (a === 'install-starter-plugins') {
      try {
        const res = await api('POST', '/api/v1/admin/plugins/install-official', {});
        await refreshCoreData({ keepDraft: state.draftDirty });
        render();
        snack(`已安装 ${(res.plugins || []).length} 个官方插件`, 'ok');
      } catch (err) {
        snack(err.message, 'err');
      }
    } else if (a === 'sync-releases') {
      actBtn.disabled = true;
      actBtn.textContent = '正在同步…';
      try {
        const res = await api('POST', '/api/v1/admin/updates/sync-github', {});
        await loadLibraryExtra();
        render();
        snack(`已从 ${res.source || '上游'} 同步 ${res.syncedCount || 0} 个版本`, 'ok');
      } catch (err) {
        snack(err.message, 'err');
      } finally {
        actBtn.disabled = false;
        actBtn.textContent = '同步版本列表';
      }
    } else if (a === 'save-ai-toggle') {
      try {
        await api('PUT', '/api/v1/admin/ai/config', { ...state.ai, enabled: !state.ai.enabled });
        await loadAi();
        render();
        snack(state.ai.enabled ? 'AI 代理已启用' : 'AI 代理已停用', 'ok');
      } catch (err) {
        snack(err.message, 'err');
      }
    } else if (a === 'create-invite') {
      try {
        await api('POST', '/api/v1/admin/invites', { maxUses: 10, expiresHours: 72 });
        await loadSettingsExtra();
        render();
        snack('新邀请码已生成', 'ok');
      } catch (err) {
        snack(err.message, 'err');
      }
    } else if (a === 'open-pwd-modal') {
      openPasswordModal();
    } else if (a === 'open-prov-modal') {
      openProvisioningRuleModal();
    } else if (a === 'refresh-logs') {
      await refreshCoreData({ keepDraft: state.draftDirty });
      await loadSettingsExtra();
      render();
      snack('日志已刷新');
    }
    return;
  }

  // Edit / Export / Delete theme
  const editTh = e.target.closest('[data-edit-theme]');
  if (editTh) {
    const tid = editTh.dataset.editTheme;
    await ensureThemePackLoaded(tid);
    openThemeStudioModal(state.themePacks[tid]);
    return;
  }
  const expTh = e.target.closest('[data-export-theme]');
  if (expTh) {
    const tid = expTh.dataset.exportTheme;
    await ensureThemePackLoaded(tid);
    const blob = new Blob([JSON.stringify(state.themePacks[tid], null, 2)], { type: 'application/json' });
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${tid}.zytheme`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    return;
  }
  const delTh = e.target.closest('[data-del-theme]');
  if (delTh) {
    const tid = delTh.dataset.delTheme;
    confirmDialog('删除主题包', `确定删除主题包 ${tid}？已安装设备将在下次同步后自动移除。`, async () => {
      await api('DELETE', `/api/v1/admin/themes/${encodeURIComponent(tid)}`);
      delete state.themePacks[tid];
      await refreshCoreData();
      render();
      snack('主题包已删除', 'ok');
    });
    return;
  }

  // Plugin Node toggle & delete
  const nodeTog = e.target.closest('[data-toggle-plugin-node]');
  if (nodeTog) {
    try {
      await api('PUT', `/api/v1/admin/plugins/${encodeURIComponent(nodeTog.dataset.togglePluginNode)}/node-policy`, {
        allowNode: nodeTog.dataset.nextAllow === '1',
      });
      await refreshCoreData();
      render();
      snack('插件 Node 权限已更新', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }
  const delPl = e.target.closest('[data-del-plugin]');
  if (delPl) {
    const pid = delPl.dataset.delPlugin;
    confirmDialog('删除插件', `确定从仓库删除插件 ${pid}？`, async () => {
      await api('DELETE', `/api/v1/admin/plugins/${encodeURIComponent(pid)}`);
      await refreshCoreData();
      render();
      snack('插件已删除', 'ok');
    });
    return;
  }

  // Delete announcement
  const delAnn = e.target.closest('[data-del-ann]');
  if (delAnn) {
    await api('DELETE', `/api/v1/admin/announcements/${encodeURIComponent(delAnn.dataset.delAnn)}`);
    await refreshCoreData({ keepDraft: state.draftDirty });
    render();
    snack('公告已删除', 'ok');
    return;
  }

  // Device clear clone / revoke
  const clrClone = e.target.closest('[data-clear-clone]');
  if (clrClone) {
    await api('PATCH', `/api/v1/admin/devices/${encodeURIComponent(clrClone.dataset.clearClone)}`, { clearCloneAlert: true });
    await refreshCoreData();
    render();
    snack('已清除硬件告警', 'ok');
    return;
  }
  const revDev = e.target.closest('[data-revoke-device]');
  if (revDev) {
    const did = revDev.dataset.revokeDevice;
    confirmDialog('解绑教室设备', '确定解绑该设备？解绑后该设备将立即失去同步权限。', async () => {
      await api('DELETE', `/api/v1/admin/devices/${encodeURIComponent(did)}`);
      state.focusTarget = { scope: 'global', targetId: '' };
      state.selectedTargets = [{ scope: 'global', targetId: '' }];
      await refreshCoreData();
      render();
      snack('设备已解绑', 'ok');
    });
    return;
  }

  // Class rotate / archive
  const rotCls = e.target.closest('[data-rotate-class]');
  if (rotCls) {
    confirmDialog('重置班级通行码', '重置后旧的只读码、编辑码和已登录的网页会话将立即失效，确定继续？', async () => {
      await api('PATCH', `/api/v1/admin/classes/${encodeURIComponent(rotCls.dataset.rotateClass)}`, { rotateCodes: true });
      await refreshCoreData();
      render();
      snack('通行码已全部重置', 'ok');
    });
    return;
  }
  const arcCls = e.target.closest('[data-archive-class]');
  if (arcCls) {
    const cid = arcCls.dataset.archiveClass;
    confirmDialog('归档班级', '归档后班级将从当前列表隐藏，历史数据仍保留在数据库中。', async () => {
      await api('DELETE', `/api/v1/admin/classes/${encodeURIComponent(cid)}`);
      state.focusTarget = { scope: 'global', targetId: '' };
      state.selectedTargets = [{ scope: 'global', targetId: '' }];
      await refreshCoreData();
      render();
      snack('班级已归档', 'ok');
    });
    return;
  }

  // Update cache / delete cache
  const cacheAsset = e.target.closest('[data-cache-asset]');
  if (cacheAsset) {
    try {
      await api('POST', '/api/v1/admin/updates/cache-asset', { assetId: cacheAsset.dataset.cacheAsset });
      await loadLibraryExtra();
      render();
      snack('已启动内网缓存任务', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }
  const delCache = e.target.closest('[data-del-cache]');
  if (delCache) {
    await api('DELETE', `/api/v1/admin/updates/assets/${encodeURIComponent(delCache.dataset.delCache)}`);
    await loadLibraryExtra();
    render();
    snack('已清理本地缓存', 'ok');
    return;
  }

  // Settings: splash, AI provider, invites, rules, copy
  if (el.dataset.splash) {
    openSplashModal(el.dataset.splash);
    return;
  }
  if (el.dataset.resetSplash) {
    confirmDialog('移除开屏图', '确定移除此方向的开屏图？如有另一张图片，将自动沿用。', async () => {
      state.splash = await api('DELETE', '/api/v1/admin/splash?orientation='+el.dataset.resetSplash);
      render();
      snack('已移除开屏图', 'ok');
    });
    return;
  }
  const addProv = e.target.closest('[data-provider]');
  if (addProv) {
    openAiProviderModal(addProv.dataset.provider);
    return;
  }
  const remProv = e.target.closest('[data-remove-provider]');
  if (remProv) {
    const field = remProv.dataset.removeProvider;
    const idx = Number(remProv.dataset.idx);
    confirmDialog('移除 AI 线路', '确定移除该 AI 接口线路？', async () => {
      const next = (state.ai[field] || []).filter((_, i) => i !== idx);
      await api('PUT', '/api/v1/admin/ai/config', { ...state.ai, [field]: next });
      await loadAi();
      render();
      snack('AI 线路已移除', 'ok');
    });
    return;
  }
  const delInv = e.target.closest('[data-del-invite]');
  if (delInv) {
    await api('DELETE', `/api/v1/admin/invites/${encodeURIComponent(delInv.dataset.delInvite)}`);
    await loadSettingsExtra();
    render();
    snack('邀请码已撤销', 'ok');
    return;
  }
  const delRule = e.target.closest('[data-del-rule]');
  if (delRule) {
    await api('DELETE', `/api/v1/admin/provisioning-rules/${encodeURIComponent(delRule.dataset.delRule)}`);
    await loadSettingsExtra();
    render();
    snack('自动分组规则已删除', 'ok');
    return;
  }
  const copyBtn = e.target.closest('[data-copy-text]');
  if (copyBtn) {
    await navigator.clipboard?.writeText(copyBtn.dataset.copyText).catch(() => {});
    snack('已复制到剪贴板', 'ok');
  }
});

// Live 60fps Input Events (Sliders, Color Pickers, Search, Text inputs)
appEl.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.policyStr) {
    mutateDraft({ [t.dataset.policyStr]: t.value });
    return;
  }
  if (t.dataset.policyScale) {
    const v = Number(t.value) / 100;
    const lbl = document.getElementById('val-scale');
    if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
    mutateDraft({ scale: v });
  }
});

// Change Events (Checkboxes, Selects, File Uploads)
appEl.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'toggle-live-sync') {
    clearTimeout(state.liveSyncTimer);
    state.liveSync = t.checked;
    render();
    if (state.liveSync && state.draftDirty) await applyPolicyChanges();
    return;
  }
  if (t.id === 'upload-theme-file' || t.id === 'quick-upload-theme') {
    await handleThemeUploadFile(t.files?.[0]);
    t.value = '';
    return;
  }
  if (t.id === 'upload-plugin-file' || t.id === 'quick-upload-plugin') {
    await handlePluginUploadFile(t.files?.[0]);
    t.value = '';
    return;
  }
  if (t.id === 'restore-backup-file') {
    const file = t.files?.[0];
    if (!file) return;
    confirmDialog('确认在线恢复备份', '恢复备份将覆盖当前全部数据并要求重新登录，确定继续？', async () => {
      try {
        await api('POST', '/api/v1/admin/restore', await file.arrayBuffer(), { raw: true });
        state.authed = false;
        stopSse();
        render();
        snack('备份已恢复，请重新登录', 'ok');
      } catch (err) {
        snack('恢复失败：' + err.message, 'err');
      }
    });
    t.value = '';
    return;
  }
  if (t.dataset.policyBool) {
    mutateDraft({ [t.dataset.policyBool]: t.checked });
    return;
  }
  if (t.dataset.policySelect) {
    mutateDraft({ [t.dataset.policySelect]: t.value });
    return;
  }
  if (t.dataset.policyTribool) {
    const val = t.value === '' ? null : t.value === 'true';
    mutateDraft({ [t.dataset.policyTribool]: val });
    return;
  }
  if (t.dataset.policyInt) {
    const v = t.value.trim() === '' ? null : parseInt(t.value, 10);
    mutateDraft({ [t.dataset.policyInt]: Number.isFinite(v) ? v : null });
    return;
  }
  if (t.dataset.policySeats) {
    const arr = t.value
      .split(/[,，\s]+/)
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 200);
    mutateDraft({ [t.dataset.policySeats]: arr.length ? arr : null });
    return;
  }
  if (t.dataset.policyPin) {
    if (t.value.trim()) mutateDraft({ [t.dataset.policyPin]: t.value.trim() }, { immediateSim: false });
  }
});

// Form Submissions
appEl.addEventListener('submit', async (e) => {
  const form = e.target;
  e.preventDefault();
  const fd = new FormData(form);

  if (form.id === 'setup-form') {
    const rawClasses = String(fd.get('initialClasses') || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await api('POST', '/api/v1/admin/setup', {
        orgName: String(fd.get('orgName') || '').trim(),
        orgSubtitle: String(fd.get('orgSubtitle') || '').trim(),
        username: String(fd.get('username') || '').trim(),
        password: String(fd.get('password') || ''),
        initialClasses: rawClasses.map((name) => ({ name, publicRead: true })),
      });
      state.initialized = true;
      state.authed = true;
      await refreshCoreData();
      startSse();
      render();
      snack('初始化完成，欢迎进入集控中心', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'login-form') {
    const login = form.querySelector('button[type=submit]');
    login.disabled = true;
    login.textContent = '正在验证身份…';
    try {
      await api('POST', '/api/v1/admin/login', {
        username: String(fd.get('username') || '').trim(),
        password: String(fd.get('password') || ''),
      });
      state.authed = true;
      login.textContent = '正在同步班级与设备…';
      await refreshCoreData();
      startSse();
      render();
    } catch (err) {
      login.disabled = false;
      login.textContent = '登录';
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'inline-ann-form') {
    const targets = getEffectiveTargets();
    const payload = {
      text: String(fd.get('text') || '').trim(),
      tone: String(fd.get('tone') || 'info'),
      speed: String(fd.get('speed') || 'normal'),
    };
    try {
      if (targets.length === 1) {
        await api('POST', '/api/v1/admin/announcements', { scope: targets[0].scope, targetId: targets[0].targetId, ...payload });
      } else {
        await api('POST', '/api/v1/admin/announcements/batch', { targets, ...payload });
      }
      form.reset();
      await refreshCoreData({ keepDraft: state.draftDirty });
      render();
      snack(`公告已发布到 ${targets.length} 个目标`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'inline-popup-form') {
    const targets = getEffectiveTargets();
    const title = String(fd.get('title') || '').trim() || '集控通知';
    const message = String(fd.get('message') || '').trim();
    try {
      if (targets.length === 1) {
        await api('POST', '/api/v1/admin/commands', { scope: targets[0].scope, targetId: targets[0].targetId, type: 'popup', payload: { title, message } });
      } else {
        await api('POST', '/api/v1/admin/commands/batch', { targets, type: 'popup', payload: { title, message } });
      }
      form.reset();
      await refreshCoreData({ keepDraft: state.draftDirty });
      render();
      snack(`弹窗已推送到 ${targets.length} 个目标`, 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'device-edit-form') {
    try {
      await api('PATCH', `/api/v1/admin/devices/${encodeURIComponent(state.focusTarget.targetId)}`, {
        name: String(fd.get('name') || '').trim(),
        classId: String(fd.get('classId') || ''),
      });
      await refreshCoreData();
      render();
      snack('设备信息已保存', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'class-edit-form') {
    try {
      await api('PATCH', `/api/v1/admin/classes/${encodeURIComponent(state.focusTarget.targetId)}`, {
        name: String(fd.get('name') || '').trim(),
        grade: String(fd.get('grade') || '').trim(),
        publicRead: fd.get('publicRead') === 'on',
      });
      await refreshCoreData();
      render();
      snack('班级信息已更新', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'org-form') {
    try {
      await api('PUT', '/api/v1/admin/org', {
        name: String(fd.get('name') || '').trim(),
        subtitle: String(fd.get('subtitle') || '').trim(),
        publicWebBoard: fd.get('publicWebBoard') === 'on',
        allowPairingCode: fd.get('allowPairingCode') === 'on',
        ...(String(fd.get('unenrollCode') || '').trim() ? { unenrollCode: String(fd.get('unenrollCode')).trim() } : {}),
      });
      await refreshCoreData();
      render();
      snack('学校设置已保存', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
    return;
  }

  if (form.id === 'update-policy-form') {
    const targets = getEffectiveTargets();
    const scope = {global:'global',class:'classes',device:'devices'}[targets[0].scope];
    const choice = fd.get('release');
    const release = releaseFor(state.updates, choice);
    const off = choice === 'off';
    if (!off && !release) { snack('请先同步版本或上传安装包', 'err'); return; }
    const mode = choice.startsWith('tag:') ? (fd.has('rollback') ? 'rollback' : 'pinned') : choice;
    const immediate = !off && fd.get('timing') === 'immediate';
    const patch = {
      mode, scope, timing:fd.get('timing'), windowStart:fd.get('windowStart'), windowEnd:fd.get('windowEnd'),
      updateSource:fd.get('updateSource'), allowSkip:fd.has('allowSkip'),
      targetTag: choice.startsWith('tag:') ? release.tagName : '',
      targetVersion: choice.startsWith('tag:') ? release.version : '',
      targetClassIds: targets.filter(t=>t.scope==='class').map(t=>t.targetId),
      targetDeviceIds: targets.filter(t=>t.scope==='device').map(t=>t.targetId),
    };
    const names = targets.map(describeTarget).join('、');
    const message = off ? '将关闭当前托管更新策略，所有设备都将停止接收该策略。' :
      `向${names}（共 ${scopedDevices(state).length} 台设备）${mode==='rollback'?'回退到':'推送'} ${release.tagName}。${immediate?'下载完成后将立即重启安装。':''}此操作会替换现有更新策略。`;
    confirmDialog(off ? '关闭托管更新' : immediate ? '推送并立即重启' : '确认版本推送', message, async () => {
      try {
        await api('PUT','/api/v1/admin/updates/policy',patch);
        if (immediate) {
          try {
            await api('POST','/api/v1/admin/commands/batch',{targets,type:'restart_update',payload:{force:true}});
          } catch (err) { snack('策略已保存，重启指令失败：' + err.message,'err'); }
        }
        await loadLibraryExtra();
        state.pushChoice = null;
        state.installTiming = null;
        render();
        snack(off ? '已关闭托管更新' : '已保存推送策略','ok');
      } catch (err) { snack(err.message,'err'); }
    });
    return;
  }

  if (form.id === 'upload-update-form') {
    const file = form.querySelector('input[name="file"]')?.files?.[0];
    if (!file) return;
    try {
      const qs = new URLSearchParams({
        version: String(fd.get('version') || '').trim(),
        platform: String(fd.get('platform') || 'windows'),
        fileName: file.name,
      });
      await api('POST', `/api/v1/admin/updates/upload?${qs}`, await file.arrayBuffer(), { raw: true });
      form.reset();
      await loadLibraryExtra();
      render();
      snack('安装包已上传并签名托管', 'ok');
    } catch (err) {
      snack(err.message, 'err');
    }
  }
});

boot();
