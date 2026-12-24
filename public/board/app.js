import { winterScene, winterValley } from './winter.js';
const mount = new URL('./', import.meta.url).pathname.replace(/\/$/, '');
function boardFetch(path, options = {}) {
  const opts = { credentials: 'same-origin', ...options };
  if (opts.signal || opts.method) return fetch(mount + path, opts);
  const controller = new AbortController();
  // Keep the deadline active until the response body has arrived, too.
  setTimeout(() => controller.abort(), 15000);
  return fetch(mount + path, { ...opts, signal: controller.signal });
}

const BUILTIN_SUBJECTS = [
  { id: 'chinese', name: '语文', short: '语', light: '#B3261E', dark: '#FF8A80', books: ['同步学与练', '导学案', '默写', '背诵', '作文'] },
  { id: 'math', name: '数学', short: '数', light: '#0B57D0', dark: '#82B1FF', books: ['导学案', '校本作业', '优化学案', '练习册', '试卷'] },
  { id: 'english', name: '英语', short: '英', light: '#8F5000', dark: '#FFD180', books: ['校本作业', '阳光课堂', '练习册（大本）', '导学案', '背诵'] },
  { id: 'physics', name: '物理', short: '物', light: '#6A3BC4', dark: '#B388FF', books: ['优化学案', '校本作业', '练习册', '导学案', '试卷'] },
  { id: 'chemistry', name: '化学', short: '化', light: '#00695C', dark: '#80CBC4', books: ['校本作业', '导学案', '四翼练习', '练习册', '周练'] },
  { id: 'biology', name: '生物', short: '生', light: '#2E6B32', dark: '#A5D6A7', books: ['导学案', '名校学案', '学历案', '周练'] },
  { id: 'politics', name: '政治', short: '政', light: '#A61B4A', dark: '#F48FB1', books: ['名校学案', '导学案', '背诵', '试卷'] },
  { id: 'history', name: '历史', short: '史', light: '#8D4E13', dark: '#FFCC80', books: ['名校学案', '同步学与练', '导学案', '背诵'] },
  { id: 'geography', name: '地理', short: '地', light: '#006874', dark: '#80DEEA', books: ['名校学案', '地图册', '导学案', '周练'] },
  { id: 'other', name: '其他', short: '其', light: '#455A64', dark: '#B0BEC5', books: ['班务通知', '临时练习', '自主复习'] },
];

const DUE_PRESETS = ['明天交', '晚自习下课交', '今天放学前交', '明天默写', '明天早读交', '下周一交', '明天不交'];
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const preferences = {
  getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
  setItem(key, value) { try { localStorage.setItem(key, value); } catch {} },
};
const state = {
  org: { name: '作业帖', subtitle: '' },
  classes: [],
  activeClass: null,
  board: { revision: 0, subjects: [], archivedSubjects: [], days: {}, checkin: null },
  announcements: [],
  policy: {},
  activeDate: dateKeyOf(new Date()),
  lastTodayKey: dateKeyOf(new Date()),
  clockOffsetMs: 0,
  mode: 'board', // 'board' | 'checkin'
  theme: preferences.getItem('zyt_web_theme') || '',
  scale: Number(preferences.getItem('zyt_web_scale') || 1) || 1,
  zoomOpen: false,
  sessionToken: '', // In-memory only
  role: 'public', // 'public' | 'read' | 'edit'
  editable: false,
  connected: false,
  needsAuth: false,
  sse: null,
  sseKey: '',
  etag: '',
};

function dateKeyOf(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayKey() {
  return dateKeyOf(new Date(Date.now() + state.clockOffsetMs));
}

function shiftDateKey(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKeyOf(new Date(y, m - 1, d + delta));
}

function formatDateLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}月${d}日 ${WEEKDAYS[dt.getDay()]}`;
}

function relativeDateHeadline(key) {
  const today = todayKey();
  if (key === today) return '今天';
  if (key === shiftDateKey(today, -1)) return '昨天 · 回今天';
  if (key === shiftDateKey(today, 1)) return '明天 · 回今天';
  return `${key.slice(5)} · 回今天`;
}

function dueUrgency(due) {
  const s = String(due || '');
  if (!s) return '';
  if (s.includes('今天') || s.includes('放学')) return 'today';
  if (s.includes('晚自习') || s.includes('今晚')) return 'night';
  if (s.includes('明天') || s.includes('明早') || s.includes('早读')) return 'tomorrow';
  if (s.includes('下周') || s.includes('周末') || s.includes('后天')) return 'later';
  return 'custom';
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg, isError = false) {
  const root = document.getElementById('snackbar-root');
  const el = document.createElement('div');
  el.className = `snackbar ${isError ? 'error' : ''}`;
  el.textContent = msg;
  root.replaceChildren(el);
  setTimeout(() => { if (el.isConnected) el.remove(); }, 3200);
}

function currentTheme() {
  return state.theme || state.policy.theme || state.org.defaultTheme || 'light';
}

function applyThemeAndScale() {
  const theme = currentTheme();
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--board-scale', String(state.scale));
}

function allSubjects() {
  const map = new Map();
  for (const s of BUILTIN_SUBJECTS) map.set(s.id, s);
  for (const p of state.board.subjects || []) {
    const existing = map.get(p.id);
    const palette = ['#0B57D0', '#B3261E', '#00695C', '#6A3BC4', '#8F5000', '#2E6B32'];
    const color = existing?.light || palette[Math.abs(p.color || 0) % palette.length];
    map.set(p.id, {
      id: p.id,
      name: p.name,
      short: p.short || String(p.name || '科').slice(0, 1),
      light: color,
      dark: existing?.dark || '#9CF8C8',
      books: existing?.books || ['练习册', '导学案', '试卷'],
    });
  }
  const archived = new Set(state.board.archivedSubjects || []);
  return [...map.values()].filter((s) => !archived.has(s.id));
}

function balanceColumns(entries) {
  if (entries.length === 0) return [];
  const colCount = entries.length === 1 ? 1 : entries.length === 2 ? 2 : 3;
  const cols = Array.from({ length: colCount }, () => ({ weight: 0, cards: [] }));
  const weighted = entries.map((e, idx) => ({
    ...e,
    order: idx,
    weight: 1.4 + e.items.reduce((sum, it) => sum + 1 + (it.note ? 0.45 : 0) + ((it.detail || '').length > 22 ? 0.35 : 0), 0),
  }));
  const sorted = [...weighted].sort((a, b) => b.weight - a.weight);
  for (const card of sorted) {
    let best = cols[0];
    for (const c of cols) if (c.weight < best.weight) best = c;
    best.cards.push(card);
    best.weight += card.weight;
  }
  for (const c of cols) c.cards.sort((a, b) => a.order - b.order);
  return cols;
}

function headersWithAuth(extra = {}) {
  return state.sessionToken ? { ...extra, Authorization: `Bearer ${state.sessionToken}` } : extra;
}

// Fetch streaming keeps private authorization out of URLs, history and access logs.
class BoardEvents extends EventTarget {
  constructor(url, token) {
    super();
    this.abort = new AbortController();
    this.connect(url, token);
  }
  close() { this.abort.abort(); clearTimeout(this.timer); }
  async connect(url, token, delay = 1000) {
    const attempt = new AbortController();
    const {signal} = attempt;
    const stop = () => attempt.abort();
    this.abort.signal.addEventListener('abort',stop,{once:true});
    let watchdog = setTimeout(stop, 20000);
    try {
      const headers = {Accept:'text/event-stream'};
      if (token) headers.Authorization = 'Bearer ' + token;
      const res = await boardFetch(url, {headers,signal,cache:'no-store',redirect:'error'});
      if (!res.ok || !res.body) throw Error('HTTP '+res.status);
      this.onopen?.();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let line = '';
      while (!signal.aborted) {
        clearTimeout(watchdog);
        watchdog = setTimeout(stop, 65000);
        const chunk = await reader.read();
        if (chunk.done) break;
        const parts = (line + decoder.decode(chunk.value,{stream:true})).split('\n');
        line = parts.pop();
        for (const part of parts) if (part.startsWith('event:')) {
          delay = 1000;
          this.dispatchEvent(new Event(part.slice(6).trim()));
        }
      }
    } catch { /* reconnect unless explicitly closed */ }
    clearTimeout(watchdog);
    this.abort.signal.removeEventListener('abort',stop);
    if (!this.abort.signal.aborted) {
      this.onerror?.();
      this.timer = setTimeout(()=>this.connect(url, token, Math.min(60000, delay * 2)), delay + Math.random()*600);
    }
  }
}

function closeSse() {
  if (state.sse) {
    state.sse.close();
    state.sse = null;
    state.sseKey = '';
  }
}

// M8 & H13: Stable SSE stream per (classId, sessionToken) without reconnect storm on updates
function ensureSse(classId) {
  if (!classId || state.needsAuth) {
    closeSse();
    return;
  }
  const key = `${classId}::${state.sessionToken}`;
  if (state.sse && state.sseKey === key) return;
  closeSse();
  const es = new BoardEvents('/api/v1/public/classes/'+encodeURIComponent(classId)+'/events',state.sessionToken);
  const onUpdate = () => fetchClassBoard(classId, { fromSse: true });
  es.addEventListener('homework', onUpdate);
  es.addEventListener('announcements', onUpdate);
  es.addEventListener('policy', onUpdate);
  es.onopen = () => { state.connected = true; updateLiveDot(); };
  es.onerror = () => { state.connected = false; updateLiveDot(); };
  state.sse = es;
  state.sseKey = key;
}

let boardRequest = 0;
let sessionEpoch = 0;
const WEB_SESSIONS_KEY = 'zyt_web_sessions_v1';

function isAuthenticated() {
  return state.role === 'read' || state.role === 'edit' || Boolean(state.sessionToken);
}

function readSessionStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(WEB_SESSIONS_KEY) || 'null');
    if (parsed && typeof parsed === 'object' && parsed.sessions && typeof parsed.sessions === 'object') {
      return parsed;
    }
  } catch {}
  return { lastClassId: '', sessions: {} };
}

function writeSessionStore(storeObj) {
  try { localStorage.setItem(WEB_SESSIONS_KEY, JSON.stringify(storeObj)); } catch {}
}

function findSavedSession(classIdOrSlug) {
  const storeObj = readSessionStore();
  if (!classIdOrSlug) return null;
  if (storeObj.sessions[classIdOrSlug]?.token) return storeObj.sessions[classIdOrSlug];
  for (const item of Object.values(storeObj.sessions)) {
    if (item?.token && (item.id === classIdOrSlug || item.slug === classIdOrSlug)) return item;
  }
  return null;
}

function saveCurrentSession() {
  try {
    const c = state.activeClass;
    if (c && state.sessionToken && (state.role === 'edit' || state.role === 'read')) {
      const storeObj = readSessionStore();
      storeObj.sessions[c.id] = { id: c.id, slug: c.slug || c.id, token: state.sessionToken, role: state.role, updatedAt: Date.now() };
      storeObj.lastClassId = c.id;
      writeSessionStore(storeObj);
    }
  } catch {}
}

function removeSavedSession(classIdOrSlug) {
  try {
    const storeObj = readSessionStore();
    if (!classIdOrSlug) {
      localStorage.removeItem(WEB_SESSIONS_KEY);
      return;
    }
    for (const [k, item] of Object.entries(storeObj.sessions)) {
      if (k === classIdOrSlug || item?.id === classIdOrSlug || item?.slug === classIdOrSlug) {
        delete storeObj.sessions[k];
        if (storeObj.lastClassId === k || storeObj.lastClassId === item?.id) {
          storeObj.lastClassId = Object.keys(storeObj.sessions)[0] || '';
        }
      }
    }
    writeSessionStore(storeObj);
  } catch {}
}

function extractQrTicketFromLocation() {
  let ticket = '';
  const hashParams = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  if (hashParams.get('qr')) {
    ticket = String(hashParams.get('qr')).trim();
    hashParams.delete('qr');
  }
  const searchParams = new URLSearchParams(location.search || '');
  if (!ticket && searchParams.get('qr')) {
    ticket = String(searchParams.get('qr')).trim();
  }
  if (ticket) {
    searchParams.delete('qr');
    const nextSearch = searchParams.toString();
    const nextHash = hashParams.toString();
    const cleanUrl = location.pathname + (nextSearch ? '?' + nextSearch : '') + (nextHash ? '#' + nextHash : '');
    try { history.replaceState(null, '', cleanUrl); } catch {}
  }
  return ticket;
}

function leaveBoard({ dropSaved = false } = {}) {
  if (dropSaved && state.activeClass) removeSavedSession(state.activeClass.id || state.activeClass.slug);
  ++sessionEpoch;
  ++boardRequest;
  closeSse();
  state.board = { revision: 0, subjects: [], archivedSubjects: [], days: {} };
  state.policy = {};
  state.announcements = [];
  state.connected = false;
  state.sessionToken = '';
  state.role = 'public';
  state.editable = false;
  state.etag = '';
  document.getElementById('modal-root').replaceChildren();
}

async function fetchClassBoard(classSlugOrId, { fromSse = false } = {}) {
  const request = ++boardRequest;
  if (!fromSse) state.needsAuth = false;
  try {
    const hdrs = headersWithAuth(fromSse && state.etag ? { 'If-None-Match': state.etag } : {});
    const res = await boardFetch(`/api/v1/public/classes/${encodeURIComponent(classSlugOrId)}/board`, {
      headers: hdrs,
      cache: 'no-store',
    });
    if (request !== boardRequest || res.status === 304) return;
    if (res.status === 403 || res.status === 401) {
      const hadToken = Boolean(state.sessionToken);
      removeSavedSession(classSlugOrId);
      leaveBoard();
      // H13: Remember requested class so unlock modal works immediately!
      const known = state.classes.find((c) => c.slug === classSlugOrId || c.id === classSlugOrId);
      state.activeClass = known || { id: classSlugOrId, slug: classSlugOrId, name: classSlugOrId, publicRead: false };
      state.needsAuth = true;
      state.connected = false;
      closeSse();
      render();
      if (hadToken) toast('班级授权已失效，请重新扫码或输入班级码', true);
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (request !== boardRequest) return;
    state.etag = res.headers.get('etag') || '';
    if (typeof data.serverTime === 'number') state.clockOffsetMs = data.serverTime - Date.now();
    if (state.sessionToken && data.role === 'public') {
      removeSavedSession(data.class?.id || classSlugOrId);
      state.sessionToken = '';
      toast('班级授权已失效，已切换为公开只读；如需编辑请重新输入班级码');
    }
    state.org = data.org || state.org;
    state.activeClass = data.class;
    state.board = data.board || { revision: 0, subjects: [], archivedSubjects: [], days: {} };
    state.announcements = data.announcements || [];
    state.policy = data.policy || {};
    state.role = data.role || (data.editable ? 'edit' : 'public');
    state.editable = Boolean(data.editable);
    saveCurrentSession();
    state.needsAuth = false;
    state.connected = true;
    document.title = `${state.org.name} · ${state.activeClass.name} · 作业帖`;
    applyThemeAndScale();
    render();
    ensureSse(state.activeClass.id);
  } catch {
    if (request !== boardRequest) return;
    state.connected = false;
    updateLiveDot();
    if (!fromSse && !state.activeClass) showRetry();
    else if (!fromSse) render();
  }
}

function updateLiveDot() {
  const dot = document.getElementById('live-dot');
  const txt = document.getElementById('live-txt');
  if (dot) dot.className = `live-dot ${state.connected ? '' : 'err'}`;
  if (txt) {
    txt.textContent = state.editable
      ? '已授权编辑'
      : state.role === 'read'
        ? '本班只读'
        : state.connected
          ? '实时查看'
          : '正在重连';
  }
}

async function saveBoardChanges(nextBoard) {
  if (!state.activeClass || !state.editable) return false;
  const session = sessionEpoch;
  const res = await boardFetch(`/api/v1/public/classes/${encodeURIComponent(state.activeClass.id)}/board`, {
    method: 'PUT',
    headers: headersWithAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(nextBoard),
  });
  if (session !== sessionEpoch) return false;
  if (res.status === 409) {
    toast('其他设备刚更新了作业，正在自动刷新…', true);
    state.etag = '';
    await fetchClassBoard(state.activeClass.id);
    return false;
  }
  if (!res.ok) {
    toast('保存失败，请检查编辑授权', true);
    return false;
  }
  const saved = await res.json();
  if (session !== sessionEpoch) return false;
  state.board = saved;
  state.etag = '';
  render();
  return true;
}

function openModal(title, html, { wide = false, onMount } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-scrim" id="board-scrim">
      <div class="modal-card ${wide ? 'wide' : ''}">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button class="pill-btn" id="board-modal-close">关闭</button>
        </div>
        ${html}
      </div>
    </div>
  `;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('board-modal-close').onclick = close;
  document.getElementById('board-scrim').onclick = (e) => { if (e.target.id === 'board-scrim') close(); };
  if (onMount) onMount(close);
}

function openUnlockModal() {
  const clsName = state.activeClass?.name || '目标班级';
  openModal('输入班级只读码或编辑码', `
    <form id="unlock-form">
      <div class="field">
        <label>${state.activeClass ? `输入「${esc(clsName)}」只读码或编辑码` : '输入班级只读码或编辑码（系统将自动识别对应班级）'}</label>
        <input type="password" name="code" required autofocus placeholder="6-32 位只读码或编辑码" />
      </div>
      <div style="font-size:12.5px;color:var(--on-surface-variant);margin-bottom:14px">
        只读码可查看本班完整历史与缺交登记；编辑码可编辑作业与登记缺交。解锁后将在本浏览器自动记住登录状态（30 天免重复输入），可随时点击「退出授权」或在后台重置班级码使其失效。
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="submit" class="pill-btn primary">确认解锁</button>
      </div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('unlock-form').onsubmit = async (e) => {
        e.preventDefault();
        const form = e.target;
        const code = String(new FormData(e.target).get('code') || '').trim();
        const endpoint = state.activeClass
          ? `/api/v1/public/classes/${encodeURIComponent(state.activeClass.id)}/unlock`
          : '/api/v1/public/unlock-by-code';
        const res = await boardFetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        if (!res.ok) return toast('班级授权码无效，请核对只读码或编辑码', true);
        const data = await res.json();
        if (!form.isConnected) return;
        closeSse();
        state.sessionToken = data.token;
        state.role = data.role || (data.editable ? 'edit' : 'read');
        state.editable = Boolean(data.editable);
        state.etag = '';
        if (!state.activeClass || data.classId) {
          state.activeClass = {
            id: data.classId,
            slug: data.classSlug || data.classId,
            name: data.className || '班级',
            publicRead: false,
          };
        }
        if (!state.classes.some((c) => c.id === state.activeClass.id)) {
          state.classes = [state.activeClass, ...state.classes];
        }
        saveCurrentSession();
        close();
        toast(state.editable ? '已解锁班级编辑权限（已记住登录）' : '已解锁本班完整只读视图（已记住登录）');
        await fetchClassBoard(state.activeClass.id);
      };
    },
  });
}

// U8: Unified Add / Edit single homework modal
function openHomeworkModal({ subjectId = '', editItem = null } = {}) {
  if (!state.editable) return openUnlockModal();
  const subjects = allSubjects();
  let selectedSub = subjectId || subjects[0]?.id || 'math';
  const origSub = selectedSub;
  const isEdit = Boolean(editItem);
  let draft = editItem;

  const renderForm = (close) => {
    const subObj = subjects.find((s) => s.id === selectedSub) || subjects[0];
    const body = document.getElementById('add-hw-wrap');
    body.innerHTML = `
      <div class="field">
        <label>选择科目</label>
        <div class="chip-grid">
          ${subjects.map((s) => `<button type="button" class="choice-chip ${s.id === selectedSub ? 'active' : ''}" data-pick-sub="${esc(s.id)}">${esc(s.name)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>常用作业本快选</label>
        <div class="chip-grid">
          ${subObj.books.map((b) => `<button type="button" class="choice-chip" data-pick-book="${esc(b)}">${esc(b)}</button>`).join('')}
        </div>
      </div>
      <form id="hw-add-form">
        <div class="field"><label>作业本 / 标题 *</label><input type="text" name="book" id="hw-book-in" required value="${esc(draft?.book || '')}" placeholder="例如：导学案 / 练习册 / 背诵" /></div>
        <div class="field"><label>页码 / 具体要求</label><input type="text" name="detail" id="hw-detail-in" value="${esc(draft?.detail || '')}" placeholder="例如：P42-44 第 1-8 题" /></div>
        <div class="field">
          <label>截止时间</label>
          <input type="text" name="due" id="hw-due-in" value="${esc(draft?.due || '')}" placeholder="例如：明天交" />
          <div class="chip-grid" style="margin-top:6px">
            ${DUE_PRESETS.map((d) => `<button type="button" class="choice-chip" data-pick-due="${esc(d)}">${esc(d)}</button>`).join('')}
          </div>
        </div>
        <div class="field"><label>补充备注（可选）</label><input type="text" name="note" id="hw-note-in" value="${esc(draft?.note || '')}" placeholder="例如：第 5 题选做，红笔订正" /></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
          <button type="submit" class="pill-btn primary">${isEdit ? '保存修改' : `添加到 ${esc(formatDateLabel(state.activeDate))}`}</button>
        </div>
      </form>
    `;
    body.querySelectorAll('[data-pick-sub]').forEach((b) => {
      b.onclick = () => {
        {
          draft = {
            ...draft,
            book: document.getElementById('hw-book-in')?.value || '',
            detail: document.getElementById('hw-detail-in')?.value || '',
            due: document.getElementById('hw-due-in')?.value || '',
            note: document.getElementById('hw-note-in')?.value || '',
          };
        }
        selectedSub = b.dataset.pickSub;
        renderForm(close);
      };
    });
    body.querySelectorAll('[data-pick-book]').forEach((b) => {
      b.onclick = () => { document.getElementById('hw-book-in').value = b.dataset.pickBook; };
    });
    body.querySelectorAll('[data-pick-due]').forEach((b) => {
      b.onclick = () => { document.getElementById('hw-due-in').value = b.dataset.pickDue; };
    });
    document.getElementById('hw-add-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const book = String(fd.get('book') || '').trim();
      const detail = String(fd.get('detail') || '').trim();
      const due = String(fd.get('due') || '').trim();
      const note = String(fd.get('note') || '').trim();
      if (!book) return;

      if (isEdit) {
        const next = structuredClone(state.board);
        next.days[state.activeDate] ??= {};
        const oldList = next.days[state.activeDate][origSub] || [];
        const old = oldList.find((x) => x.id === editItem.id);
        if (!old) return toast('作业已发生变化，请关闭后重试', true);
        next.days[state.activeDate][origSub] = oldList.filter((x) => x.id !== editItem.id);
        if (next.days[state.activeDate][origSub].length === 0) delete next.days[state.activeDate][origSub];
        next.days[state.activeDate][selectedSub] ??= [];
        next.days[state.activeDate][selectedSub].push({
          ...old,
          id: editItem.id,
          book,
          detail,
          due,
          note,
          ts: old?.ts || Date.now(),
        });
        if (await saveBoardChanges(next)) {
          close();
          toast('已保存作业修改');
        }
        return;
      }

      const item = {
        id: 'web_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
        book,
        detail,
        due,
        note,
        ts: Date.now(),
        manual: true,
      };
      const session = sessionEpoch;
      const res = await boardFetch(`/api/v1/public/classes/${encodeURIComponent(state.activeClass.id)}/items`, {
        method: 'POST',
        headers: headersWithAuth({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ date: state.activeDate, subject: selectedSub, item }),
      });
      if (!res.ok) return toast('添加作业失败', true);
      const saved = await res.json();
      if (session !== sessionEpoch) return;
      state.board = saved;
      state.etag = '';
      close();
      toast(`已添加 ${subObj.name} 作业`);
      render();
    };
  };

  openModal(isEdit ? '编辑作业' : '添加今日作业', '<div id="add-hw-wrap"></div>', { onMount: (close) => renderForm(close) });
}

// U8: Interactive Check-in seat registration modal for Desktop Web Board
function openCheckinSeatModal(targetKey, titleLabel) {
  if (!state.editable) return openUnlockModal();
  const isLeave = targetKey === '__leave__';
  const c = state.board.checkin || { seatCount: 50, excludedSeats: [], days: {} };
  const seatCount = Number.isInteger(c.seatCount) ? c.seatCount : 50;
  const excluded = new Set(Array.isArray(c.excludedSeats) ? c.excludedSeats : []);
  const rec = c.days?.[state.activeDate] || { leaveSeats: [], missing: {}, registered: [] };
  const leaveSet = new Set(Array.isArray(rec.leaveSeats) ? rec.leaveSeats : []);
  const selected = new Set(isLeave ? [...leaveSet] : (Array.isArray(rec.missing?.[targetKey]) ? rec.missing[targetKey] : []));

  const renderGrid = () => {
    const wrap = document.getElementById('chk-seat-grid');
    if (!wrap) return;
    let html = '';
    for (let s = 1; s <= seatCount; s++) {
      if (excluded.has(s)) continue;
      const isLv = !isLeave && leaveSet.has(s);
      const on = selected.has(s);
      html += `<button type="button" class="choice-chip ${on ? 'active' : ''}" data-seat-btn="${s}" ${isLv ? 'disabled title="已请假"' : ''} style="min-width:44px;justify-content:center;${isLv ? 'opacity:0.45' : ''}">${s}${isLv ? '假' : ''}</button>`;
    }
    wrap.innerHTML = html;
    wrap.querySelectorAll('[data-seat-btn]').forEach((b) => {
      b.onclick = () => {
        const n = Number(b.dataset.seatBtn);
        if (selected.has(n)) selected.delete(n);
        else selected.add(n);
        renderGrid();
      };
    });
  };

  openModal(`登记：${titleLabel}`, `
    <div style="font-size:13px;color:var(--on-surface-variant);margin-bottom:10px">
      ${isLeave ? '点选当日请假座号（请假自动不计入缺交）：' : '点选缺交座号；若全员交齐请直接点击「保存登记」：'}
    </div>
    <div id="chk-seat-grid" class="chip-grid" style="max-height:52vh;overflow:auto;padding:4px 0"></div>
    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:16px">
      <button type="button" class="pill-btn" id="chk-clear-btn">${isLeave ? '清空请假' : '全部已齐'}</button>
      <button type="button" class="pill-btn primary" id="chk-save-btn">保存登记</button>
    </div>
  `, {
    wide: true,
    onMount: (close) => {
      renderGrid();
      document.getElementById('chk-clear-btn').onclick = () => { selected.clear(); renderGrid(); };
      document.getElementById('chk-save-btn').onclick = async () => {
        const next = structuredClone(state.board);
        next.checkin ??= { seatCount, excludedSeats: [...excluded], days: {} };
        next.checkin.days ??= {};
        next.checkin.days[state.activeDate] ??= { leaveSeats: [], missing: {}, registered: [] };
        const dayRec = next.checkin.days[state.activeDate];
        dayRec.missing ??= {};
        dayRec.registered = Array.isArray(dayRec.registered) ? dayRec.registered : [];
        const sorted = [...selected].sort((a, b) => a - b);
        if (isLeave) {
          dayRec.leaveSeats = sorted;
          for (const k of Object.keys(dayRec.missing)) {
            dayRec.missing[k] = (dayRec.missing[k] || []).filter((s) => !selected.has(s));
            if (dayRec.missing[k].length === 0) delete dayRec.missing[k];
          }
        } else {
          if (!dayRec.registered.includes(targetKey)) dayRec.registered.push(targetKey);
          if (sorted.length > 0) dayRec.missing[targetKey] = sorted;
          else delete dayRec.missing[targetKey];
        }
        if (await saveBoardChanges(next)) {
          close();
          toast('已保存缺交登记');
        }
      };
    },
  });
}

function openWeeklyOverview() {
  const [y, m, d] = state.activeDate.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const mondayOffset = (base.getDay() + 6) % 7;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const dk = shiftDateKey(state.activeDate, i - mondayOffset);
    const dayMap = state.board.days?.[dk] || {};
    let total = 0;
    for (const arr of Object.values(dayMap)) total += arr.length;
    days.push({ dk, total, dayMap });
  }
  const subMap = new Map(allSubjects().map((s) => [s.id, s]));
  openModal('本周作业总览', `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
      ${days.map((day) => `
        <div class="checkin-card" style="cursor:pointer;border-color:${day.dk === state.activeDate ? 'var(--primary)' : ''}" data-jump-day="${esc(day.dk)}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong>${esc(formatDateLabel(day.dk))}</strong>
            <span class="title-badge">${day.total} 项</span>
          </div>
          ${day.total === 0
            ? '<div style="font-size:12.5px;color:var(--on-surface-variant)">暂无作业</div>'
            : Object.entries(day.dayMap).map(([sid, list]) => `<div style="font-size:12.5px;margin-bottom:4px"><strong>${esc(subMap.get(sid)?.name || sid)}：</strong>${esc(list.map((i) => i.book + (i.detail ? ' ' + i.detail : '')).join('；'))}</div>`).join('')
          }
        </div>
      `).join('')}
    </div>
  `, {
    wide: true,
    onMount: (close) => {
      document.querySelectorAll('[data-jump-day]').forEach((el) => {
        el.onclick = () => { state.activeDate = el.dataset.jumpDay; close(); render(); };
      });
    },
  });
}

function openCalendarModal() {
  openModal('选择日期查看历史作业', `
    <div class="field">
      <label>跳转到指定日期</label>
      <input type="date" id="cal-date-input" value="${esc(state.activeDate)}" />
    </div>
    <div style="margin-top:12px">
      <div style="font-size:12.5px;font-weight:700;color:var(--on-surface-variant);margin-bottom:8px">最近有作业记录的日期</div>
      <div class="chip-grid">
        ${Object.keys(state.board.days || {}).sort().reverse().slice(0, 14).map((dk) => `<button class="choice-chip ${dk === state.activeDate ? 'active' : ''}" data-cal-pick="${esc(dk)}">${esc(dk)}</button>`).join('') || '<span style="color:var(--on-surface-variant)">暂无历史记录</span>'}
      </div>
    </div>
  `, {
    onMount: (close) => {
      document.getElementById('cal-date-input').onchange = (e) => {
        if (e.target.value) { state.activeDate = e.target.value; close(); render(); }
      };
      document.querySelectorAll('[data-cal-pick]').forEach((b) => {
        b.onclick = () => { state.activeDate = b.dataset.calPick; close(); render(); };
      });
    },
  });
}

function buildSummaryText() {
  const dayMap = state.board.days?.[state.activeDate] || {};
  const lines = [`${state.org.name} · ${state.activeClass?.name || ''}（${formatDateLabel(state.activeDate)}）`];
  for (const s of allSubjects()) {
    const items = dayMap[s.id];
    if (!items || !items.length) continue;
    lines.push('', `【${s.name}】`);
    items.forEach((it, idx) => {
      const due = it.due ? `（${it.due}）` : '';
      const note = it.note ? ` — ${it.note}` : '';
      lines.push(`${idx + 1}. ${[it.book, it.lessonTitle, it.detail].filter(Boolean).join(' ')}${due}${note}`);
    });
  }
  return lines.join('\n');
}

function renderBoardContent() {
  if (state.needsAuth) {
    return `
      <div class="empty-hero">
        <div class="empty-hero-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
        <h2>${esc(state.activeClass?.name || '班级作业看板')}受隐私保护</h2>
        <p>该班级未开放匿名浏览，请输入本班只读码或编辑码解锁查看。</p>
        <button class="pill-btn primary" id="btn-hero-unlock">输入班级码解锁</button>
      </div>
    `;
  }

  const dayMap = state.board.days?.[state.activeDate] || {};
  const subjects = allSubjects();
  const activeEntries = subjects
    .filter((s) => Array.isArray(dayMap[s.id]) && dayMap[s.id].length > 0)
    .map((s) => ({ subject: s, items: dayMap[s.id] }));

  if (state.mode === 'checkin') {
    if (state.role === 'public') {
      return `
        <div class="empty-hero">
          <div class="empty-hero-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
          <h2>缺交登记仅限本班访问</h2>
          <p>为保护学生隐私，公开只读链接不展示缺交座号与请假名单。请输入本班只读码或编辑码查看。</p>
          <button class="pill-btn primary" id="btn-hero-unlock">输入只读码 / 编辑码</button>
        </div>
      `;
    }

    // H11: Read `missing` + `registered` properly so unregistered items show "未登记"!
    const rec = state.board.checkin?.days?.[state.activeDate] || { leaveSeats: [], missing: {}, registered: [] };
    const leaves = Array.isArray(rec.leaveSeats) ? rec.leaveSeats : [];
    const missingMap = rec.missing && typeof rec.missing === 'object' ? rec.missing : {};
    const regSet = new Set(Array.isArray(rec.registered) ? rec.registered.map(String) : []);
    return `
      <div class="checkin-stage">
        <div class="checkin-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <strong>今日请假座号（${leaves.length} 人）</strong>
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:12.5px;color:var(--on-surface-variant)">与教室一体机实时同步</span>
              ${state.editable ? '<button class="pill-btn" data-edit-chk="__leave__" data-chk-title="当日请假座号">登记请假</button>' : ''}
            </div>
          </div>
          <div class="seat-chips">
            ${leaves.length ? leaves.map((s) => `<span class="seat-chip leave">${esc(s)} 号</span>`).join('') : '<span style="font-size:13px;color:var(--on-surface-variant)">今日全员出勤</span>'}
          </div>
        </div>
        ${activeEntries.length === 0
          ? '<div class="empty-hero"><h2>当日暂无作业登记项</h2><p>切换到「看板」模式查看或布置作业</p></div>'
          : activeEntries.map(({ subject, items }) => `
            <div class="checkin-card">
              <div style="font-weight:800;font-size:16px;margin-bottom:10px">${esc(subject.name)}</div>
              ${items.map((it) => {
                const miss = Array.isArray(missingMap[it.id]) ? missingMap[it.id] : [];
                const registered = regSet.has(it.id) || miss.length > 0;
                const badgeText = !registered ? '未登记' : miss.length ? `未交 ${miss.length} 人` : '已交齐';
                return `
                  <div style="padding:10px 0;border-top:1px solid color-mix(in srgb,var(--outline-variant) 40%,transparent)">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                      <span><strong>${esc(it.book)}</strong> ${esc(it.detail || '')}</span>
                      <div style="display:flex;align-items:center;gap:8px">
                        <span class="title-badge">${esc(badgeText)}</span>
                        ${state.editable ? `<button class="pill-btn" data-edit-chk="${esc(it.id)}" data-chk-title="${esc(subject.name + ' · ' + it.book)}">登记</button>` : ''}
                      </div>
                    </div>
                    ${miss.length ? `<div class="seat-chips">${miss.map((n) => `<span class="seat-chip missing">${esc(n)} 号</span>`).join('')}</div>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `).join('')
        }
      </div>
    `;
  }

  if (activeEntries.length === 0) {
    const tree = currentTheme() === 'christmas';
    return `
      ${tree ? '<div class="winter-tree" data-size="1">' + winterScene(1) : ''}
      <div class="empty-hero">
        <div class="empty-hero-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>
        <h2>${esc(formatDateLabel(state.activeDate))} 还没有作业</h2>
        <p>${state.editable ? '点击下方「添加作业」或「沿用昨天」快速布置作业' : '教室端更新作业后，本页会自动实时刷新呈现'}</p>
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          <button class="pill-btn primary" id="btn-empty-add">${state.editable ? '+ 添加作业' : '输入班级码解锁'}</button>
          <button class="pill-btn tonal" id="btn-empty-overview">查看本周总览</button>
        </div>
      </div>
      ${tree ? '</div>' : ''}
    `;
  }

  const tree = currentTheme() === 'christmas';
  const cols = tree ? [] : balanceColumns(activeEntries);
  if (tree) {
    for (let start = 0; start < activeEntries.length;) {
      const left = activeEntries.length - start;
      const width = Math.min(cols.length + 1, 3, left);
      const n = width === 3 && left === 4 ? 2 : width;
      cols.push({ cards: activeEntries.slice(start, start+n) });
      start += n;
    }
  }
  const sparseCls = cols.length === 1 ? 'sparse-1' : cols.length === 2 ? 'sparse-2' : '';
  const isDark = currentTheme() === 'dark';

  return `
    <div class="${tree ? 'winter-tree' : 'board-columns ' + sparseCls}" data-size="${Math.min(3,activeEntries.length)}">
      ${tree ? winterScene(activeEntries.length) : ''}
      ${cols.map((col) => `
        <div class="${tree ? 'winter-row' : 'board-col'}">
          ${col.cards.map(({ subject, items, weight }) => {
            const accent = isDark ? subject.dark : subject.light;
            const iconBg = isDark ? 'rgba(255,255,255,0.10)' : `${accent}24`;
            const iconFg = isDark ? '#F2F5F3' : accent;
            return `
              <article class="subject-card ${state.editable ? 'editable' : ''}" style="flex:${tree ? 1 : Math.max(1, Math.round(weight * 10))}" data-card-sub="${esc(subject.id)}">
                <div class="subject-head">
                  <div class="subject-icon" style="background:${iconBg};color:${iconFg}">${esc(subject.short)}</div>
                  <div class="subject-name" style="color:${accent}">${esc(subject.name)}</div>
                  <div class="subject-count">${items.length} 项</div>
                </div>
                <div class="hw-list">
                  ${items.map((it) => {
                    const urg = dueUrgency(it.due);
                    return `
                      <div class="hw-item">
                        <div class="hw-main">
                          <span class="hw-book">${esc(it.book)}</span>
                          ${it.lessonTitle ? `<span class="hw-lesson">${esc(it.lessonTitle)}</span>` : ''}
                          ${it.detail ? `<span class="hw-detail">${esc(it.detail)}</span>` : ''}
                          ${it.due ? `<span class="hw-due ${urg}">${esc(it.due)}</span>` : ''}
                        </div>
                        ${it.note ? `<div class="hw-note">${esc(it.note)}</div>` : ''}
                        ${state.editable
                          ? `<div class="hw-actions">
                              <button class="hw-del-btn" title="编辑此条" data-edit-item="${esc(subject.id)}::${esc(it.id)}">✎</button>
                              <button class="hw-del-btn" title="删除此条" data-del-item="${esc(subject.id)}::${esc(it.id)}">×</button>
                            </div>`
                          : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      `).join('')}
    </div>
  `;
}

function render() {
  const root = document.getElementById('board-root');
  const activeTheme = currentTheme();
  const themeLabel = activeTheme === 'dark' ? '黑板' : activeTheme === 'christmas' ? '圣诞' : '白板';
  const isToday = state.activeDate === todayKey();
  const topAnn = state.announcements[0];
  const marqueeDur = topAnn?.speed === 'fast' ? '12s' : topAnn?.speed === 'slow' ? '26s' : '18s';
  const mobileHref = state.activeClass ? `${mount}/m/?class=${encodeURIComponent(state.activeClass.slug)}` : mount + '/m/';

  root.innerHTML = `
    <div class="app-frame">
      <header class="title-bar">
        <div class="title-left">
          <button class="title-logo" type="button" id="btn-about" title="关于作业帖" aria-label="关于作业帖"><svg viewBox="0 0 24 24" fill="none"><path d="M5 7h14M5 12h10M5 17h7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="17" r="3" fill="currentColor"/></svg></button>
          <span class="title-org">${esc(state.org.name || '作业帖')}</span>
          ${state.classes.length > 1
            ? `<select class="class-select" id="class-switcher">
                ${state.classes.map((c) => `<option value="${esc(c.slug)}" ${state.activeClass?.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>`
            : state.activeClass ? `<span class="title-badge">${esc(state.activeClass.name)}</span>` : ''
          }
          ${state.policy.customTitleBadge ? `<span class="title-badge">${esc(state.policy.customTitleBadge)}</span>` : ''}
        </div>
        <div class="title-right">
          <span class="status-chip"><span class="live-dot ${state.connected ? '' : 'err'}" id="live-dot"></span><span id="live-txt">${state.editable ? '已授权编辑' : state.role === 'read' ? '本班只读' : state.connected ? '实时查看' : '连接中'}</span></span>
          <a class="pill-btn" href="${esc(mobileHref)}" title="切换到手机极速版">手机版</a>
          <button class="pill-btn ${isAuthenticated() ? 'tonal' : ''}" id="btn-auth">${isAuthenticated() ? '退出授权' : '班级码解锁'}</button>
        </div>
      </header>

      ${topAnn ? `
        <div class="marquee-bar ${esc(topAnn.tone || 'info')}" id="marquee-bar" style="--marquee-dur:${marqueeDur}">
          <span class="marquee-tag">集控公告</span>
          <div class="marquee-viewport"><span class="marquee-runner">${esc(state.announcements.map((a) => a.text).join('   ·   '))}</span></div>
        </div>
      ` : ''}

      <main class="board-stage">${activeTheme === 'christmas' && state.mode === 'board' && !state.needsAuth ? winterValley() : ''}${renderBoardContent()}</main>

      ${state.zoomOpen ? `
        <div class="zoom-popover">
          <strong style="font-size:13px">字号缩放</strong>
          <input type="range" id="zoom-slider" min="0.8" max="1.8" step="0.05" value="${state.scale}" />
          <span id="zoom-pct" style="min-width:44px;font-weight:800">${Math.round(state.scale * 100)}%</span>
          <button class="pill-btn" id="zoom-reset">100%</button>
        </div>
      ` : ''}

      <nav class="bottom-dock" aria-label="看板工具栏">
        <div class="dock-pill">
          <button class="dock-icon-btn" id="btn-prev" title="前一天">‹</button>
          <button class="dock-date-btn" id="btn-today">
            <span class="dock-date-top ${isToday ? '' : 'accent'}">${esc(relativeDateHeadline(state.activeDate))}</span>
            <span class="dock-date-sub">${esc(formatDateLabel(state.activeDate))}</span>
          </button>
          <button class="dock-icon-btn" id="btn-next" title="后一天">›</button>
          <button class="dock-icon-btn" id="btn-cal" title="日历"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></button>
        </div>

        <div class="dock-pill">
          <button class="mode-chip ${state.mode === 'board' ? 'active' : ''}" id="mode-board">看板</button>
          <button class="mode-chip ${state.mode === 'checkin' ? 'active' : ''}" id="mode-checkin">登记</button>
        </div>

        <div class="dock-spacer"></div>

        <div class="dock-pill tools">
          ${state.editable ? '<button class="dock-tool" id="btn-copy-yest"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><span>沿用昨天</span></button><div class="dock-sep"></div>' : ''}
          <button class="dock-tool ${state.zoomOpen ? 'active' : ''}" id="btn-zoom"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg><span id="dock-zoom-pct">${Math.round(state.scale * 100)}%</span></button>
          <button class="dock-tool" id="btn-theme"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2"/></svg><span>${themeLabel}</span></button>
          <button class="dock-tool" id="btn-overview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg><span>本周总览</span></button>
          <button class="dock-tool" id="btn-copy-txt"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg><span>复制清单</span></button>
          <button class="dock-tool dock-meta-hide" id="btn-full"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg><span>全屏</span></button>
        </div>

        <button class="dock-fab" id="btn-add">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>添加作业</span>
        </button>
      </nav>
    </div>
  `;

  bindEvents();
}

function bindEvents() {
  document.getElementById('btn-about').onclick = () => openModal('关于作业帖',
    '<p>作业帖集控服务 2.0 · GNU AGPL-3.0</p>' +
    '<a class="pill-btn tonal" href="https://github.com/cyychenyiyicyy/zuoyetie-server" target="_blank" rel="noopener">项目源代码</a>');
  const sw = document.getElementById('class-switcher');
  if (sw) sw.onchange = () => {
    const slug = sw.value;
    leaveBoard();
    state.activeClass = state.classes.find(c => c.slug === slug);
    const saved = findSavedSession(state.activeClass?.id) || findSavedSession(slug);
    if (saved?.token) state.sessionToken = saved.token;
    state.needsAuth = !state.activeClass?.publicRead && !state.sessionToken;
    history.replaceState(null, '', mount + '/c/' + encodeURIComponent(slug));
    render();
    fetchClassBoard(slug);
  };

  const authBtn = document.getElementById('btn-auth');
  if (authBtn) authBtn.onclick = async () => {
    if (isAuthenticated()) {
      const prevToken = state.sessionToken;
      const clsId = state.activeClass?.id || '';
      const wasPublic = Boolean(state.activeClass?.publicRead);
      leaveBoard({ dropSaved: true });
      state.needsAuth = !wasPublic;
      render();
      toast('已退出班级授权');
      try {
        await boardFetch('/api/v1/public/logout', {
          method: 'POST',
          headers: prevToken ? { Authorization: `Bearer ${prevToken}` } : {},
        });
      } catch {}
      if (clsId && wasPublic) await fetchClassBoard(clsId);
    } else {
      openUnlockModal();
    }
  };

  const heroUnlock = document.getElementById('btn-hero-unlock');
  if (heroUnlock) heroUnlock.onclick = openUnlockModal;

  const emptyAdd = document.getElementById('btn-empty-add');
  if (emptyAdd) emptyAdd.onclick = () => openHomeworkModal();

  const emptyOv = document.getElementById('btn-empty-overview');
  if (emptyOv) emptyOv.onclick = openWeeklyOverview;

  const marq = document.getElementById('marquee-bar');
  if (marq) marq.onclick = () => {
    openModal('集控公告详情', state.announcements.map((a) => `
      <div class="checkin-card" style="margin-bottom:10px">
        <div style="font-weight:800;margin-bottom:4px">${esc(a.text)}</div>
        ${a.detail ? `<div style="font-size:13.5px;color:var(--on-surface-variant);white-space:pre-wrap">${esc(a.detail)}</div>` : ''}
      </div>
    `).join(''));
  };

  document.getElementById('btn-prev').onclick = () => { state.activeDate = shiftDateKey(state.activeDate, -1); render(); };
  document.getElementById('btn-next').onclick = () => { state.activeDate = shiftDateKey(state.activeDate, 1); render(); };
  document.getElementById('btn-today').onclick = () => {
    const today = todayKey();
    if (state.activeDate === today) openCalendarModal();
    else { state.activeDate = today; render(); }
  };
  document.getElementById('btn-cal').onclick = openCalendarModal;
  document.getElementById('mode-board').onclick = () => { state.mode = 'board'; render(); };
  document.getElementById('mode-checkin').onclick = () => { state.mode = 'checkin'; render(); };

  document.getElementById('btn-zoom').onclick = () => { state.zoomOpen = !state.zoomOpen; render(); };
  // U1: Smooth zoom slider without tearing down DOM on oninput!
  const zs = document.getElementById('zoom-slider');
  if (zs) zs.oninput = () => {
    state.scale = Number(zs.value);
    preferences.setItem('zyt_web_scale', String(state.scale));
    applyThemeAndScale();
    const pct = `${Math.round(state.scale * 100)}%`;
    const p1 = document.getElementById('zoom-pct');
    const p2 = document.getElementById('dock-zoom-pct');
    if (p1) p1.textContent = pct;
    if (p2) p2.textContent = pct;
  };
  const zr = document.getElementById('zoom-reset');
  if (zr) zr.onclick = () => {
    state.scale = 1;
    preferences.setItem('zyt_web_scale', '1');
    applyThemeAndScale();
    if (zs) zs.value = '1';
    const p1 = document.getElementById('zoom-pct');
    const p2 = document.getElementById('dock-zoom-pct');
    if (p1) p1.textContent = '100%';
    if (p2) p2.textContent = '100%';
  };

  document.getElementById('btn-theme').onclick = () => {
    const cur = currentTheme();
    state.theme = cur === 'light' ? 'dark' : cur === 'dark' ? 'christmas' : 'light';
    preferences.setItem('zyt_web_theme', state.theme);
    applyThemeAndScale();
    render();
  };
  document.getElementById('btn-overview').onclick = openWeeklyOverview;
  document.getElementById('btn-copy-txt').onclick = async () => {
    try { await navigator.clipboard.writeText(buildSummaryText()); toast('已复制当日作业清单'); }
    catch { toast('复制失败', true); }
  };
  document.getElementById('btn-full').onclick = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };
  document.getElementById('btn-add').onclick = () => openHomeworkModal();

  const copyYest = document.getElementById('btn-copy-yest');
  if (copyYest) copyYest.onclick = async () => {
    const prevKey = shiftDateKey(state.activeDate, -1);
    const prevMap = state.board.days?.[prevKey];
    if (!prevMap) return toast('昨天没有可沿用的作业');
    const next = structuredClone(state.board);
    next.days[state.activeDate] ??= {};
    let added = 0;
    for (const [sid, list] of Object.entries(prevMap)) {
      next.days[state.activeDate][sid] ??= [];
      for (const it of list) {
        if (!next.days[state.activeDate][sid].some((x) => x.book === it.book && x.detail === it.detail)) {
          next.days[state.activeDate][sid].push({ ...it, id: 'web_' + Date.now().toString(36) + '_' + added, ts: Date.now() });
          added++;
        }
      }
    }
    if (!added) return toast('昨天作业已全部存在');
    if (await saveBoardChanges(next)) toast(`已沿用昨天 ${added} 条作业`);
  };

  document.querySelectorAll('[data-edit-item]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const [sid, itemId] = btn.dataset.editItem.split('::');
      const found = (state.board.days?.[state.activeDate]?.[sid] || []).find((i) => i.id === itemId);
      if (found) openHomeworkModal({ subjectId: sid, editItem: found });
    };
  });

  document.querySelectorAll('[data-del-item]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const [sid, itemId] = btn.dataset.delItem.split('::');
      const next = structuredClone(state.board);
      const list = next.days?.[state.activeDate]?.[sid];
      if (!list || !window.confirm('确定删除这项作业吗？')) return;
      next.days[state.activeDate][sid] = list.filter((i) => i.id !== itemId);
      if (next.days[state.activeDate][sid].length === 0) delete next.days[state.activeDate][sid];
      if (Object.keys(next.days[state.activeDate]).length === 0) delete next.days[state.activeDate];
      if (await saveBoardChanges(next)) toast('已删除作业');
    };
  });

  document.querySelectorAll('[data-edit-chk]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openCheckinSeatModal(btn.dataset.editChk, btn.dataset.chkTitle || '缺交登记');
    };
  });

  document.querySelectorAll('[data-card-sub]').forEach((card) => {
    card.onclick = () => {
      if (state.editable) openHomeworkModal({ subjectId: card.dataset.cardSub });
    };
  });
}

window.addEventListener('keydown', (e) => {
  if (document.getElementById('board-scrim')) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  if (e.key === 'ArrowLeft') { state.activeDate = shiftDateKey(state.activeDate, -1); render(); }
  else if (e.key === 'ArrowRight') { state.activeDate = shiftDateKey(state.activeDate, 1); render(); }
  else if (e.key === 't' || e.key === 'T') { state.activeDate = todayKey(); render(); }
  else if (e.key === 'd' || e.key === 'D') { document.getElementById('btn-theme')?.click(); }
});

// M9: Midnight auto-rollover
setInterval(() => {
  const nowDay = todayKey();
  if (nowDay !== state.lastTodayKey) {
    if (state.activeDate === state.lastTodayKey) state.activeDate = nowDay;
    state.lastTodayKey = nowDay;
    render();
  }
}, 30000);

window.addEventListener('beforeunload', closeSse);

function showRetry() {
  const root = document.getElementById('board-root');
  root.innerHTML = '<div class="board-loading">作业加载失败 <button class="btn" type="button">重新加载</button></div>';
  root.querySelector('button').onclick = init;
}

async function init() {
  applyThemeAndScale();
  try {
    const pathMatch = location.pathname.slice(mount.length).match(/^\/c\/([^/]+)/);
    let requested = pathMatch ? decodeURIComponent(pathMatch[1]) : '';
    let qrRedeemed = null;
    const qrTicket = extractQrTicketFromLocation();
    if (qrTicket) {
      try {
        const qRes = await boardFetch('/api/v1/public/mobile-qr/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket: qrTicket }),
        });
        const qData = await qRes.json().catch(() => ({}));
        if (qRes.ok && qData.token) {
          qrRedeemed = qData;
          state.sessionToken = qData.token;
          state.role = qData.editable ? 'edit' : (qData.role || 'read');
          state.editable = Boolean(qData.editable);
          state.activeClass = {
            id: qData.classId,
            slug: qData.classSlug || qData.classId,
            name: qData.className || '班级',
            publicRead: false,
          };
          requested = qData.classSlug || qData.classId || requested;
          saveCurrentSession();
        } else {
          toast(qData.error || '二维码已失效或已被使用', true);
        }
      } catch {
        toast('扫码授权失败，请检查网络', true);
      }
    } else {
      const storeObj = readSessionStore();
      const saved = requested
        ? findSavedSession(requested)
        : (storeObj.lastClassId ? storeObj.sessions[storeObj.lastClassId] : Object.values(storeObj.sessions)[0]) || null;
      if (saved?.token) {
        state.sessionToken = saved.token;
        if (!requested) requested = saved.slug || saved.id;
      }
    }

    const res = await boardFetch('/api/v1/public/classes', {
      headers: headersWithAuth(),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (typeof data.serverTime === 'number') state.clockOffsetMs = data.serverTime - Date.now();
    state.org = data.org || state.org;
    state.classes = data.classes || [];
    const picked =
      state.classes.find((c) => c.slug === requested || c.id === requested) ||
      (!requested && data.session?.classId && state.classes.find((c) => c.id === data.session.classId)) ||
      (!requested && (state.classes.find((c) => c.publicRead) || state.classes[0]));
    if (picked) {
      if (!state.sessionToken) {
        const saved = findSavedSession(picked.id) || findSavedSession(picked.slug);
        if (saved?.token) state.sessionToken = saved.token;
      }
      await fetchClassBoard(picked.slug);
      if (qrRedeemed) toast(state.editable ? '扫码授权成功，可直接编辑作业' : '扫码授权成功（本班只读）');
      return;
    }
    if (requested) {
      await fetchClassBoard(requested);
      if (qrRedeemed) toast(state.editable ? '扫码授权成功，可直接编辑作业' : '扫码授权成功（本班只读）');
      return;
    }
    // H8: Private classes by default — offer clean class code unlock without exposing /admin link!
    state.needsAuth = true;
    render();
  } catch {
    showRetry();
  }
}

init();
