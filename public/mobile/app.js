import { winterScene } from '../winter.js';
const mount = new URL('../', import.meta.url).pathname.replace(/\/$/, '');
function boardFetch(path, options = {}) {
  const opts = { credentials: 'same-origin', ...options };
  if (opts.signal || opts.method) return fetch(mount + path, opts);
  const controller = new AbortController();
  // Keep the deadline active until the response body has arrived, too.
  setTimeout(() => controller.abort(), 15000);
  return fetch(mount + path, { ...opts, signal: controller.signal });
}

(function () {
  'use strict';

  const BUILTIN_SUBJECTS = [
    { id: 'chinese', name: '语文', short: '语', light: '#B3261E', dark: '#FF8A80', books: ['同步学与练', '同步学与练·评价作业', '导学案', '默写', '背诵', '作文'] },
    { id: 'math', name: '数学', short: '数', light: '#0B57D0', dark: '#82B1FF', books: ['导学案', '校本作业', '优化学案', '练习册', '试卷', '订正'] },
    { id: 'english', name: '英语', short: '英', light: '#8F5000', dark: '#FFD180', books: ['校本作业', '阳光课堂', '练习册（大本）', '导学案', '听写', '背诵'] },
    { id: 'physics', name: '物理', short: '物', light: '#6A3BC4', dark: '#B388FF', books: ['优化学案', '练习', '校本作业', '练习册（小本）', '导学案', '试卷'] },
    { id: 'chemistry', name: '化学', short: '化', light: '#00695C', dark: '#80CBC4', books: ['校本作业', '导学案', '四翼练习', '练习册（大本）', '周练', '试卷'] },
    { id: 'biology', name: '生物', short: '生', light: '#2E6B32', dark: '#A5D6A7', books: ['导学案', '名校学案', '学历案', '周练', '错题整理'] },
    { id: 'politics', name: '政治', short: '政', light: '#A61B4A', dark: '#F48FB1', books: ['名校学案', '名校学案·评价作业', '导学案', '背诵', '周练'] },
    { id: 'history', name: '历史', short: '史', light: '#6D4C41', dark: '#BCAAA4', books: ['导学案', '校本作业', '练习册（大本）', '试卷', '背诵'] },
    { id: 'geography', name: '地理', short: '地', light: '#00618A', dark: '#81D4FA', books: ['名校学案', '名校学案·评价作业', '导学案', '周练', '试卷'] },
    { id: 'other', name: '其他', short: '其', light: '#58665F', dark: '#B0BCB6', books: ['其他', '订正', '临时练习'] },
  ];

  const DUE_OPTIONS = ['', '晚修交', '早读交', '明天交', '周五交', '下周一交'];
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const ICONS = {
    board: '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    checkin: '<svg class="icon" viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    plus: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    lock: '<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    unlock: '<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/></svg>',
    left: '<svg class="icon" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    right: '<svg class="icon" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>',
    sun: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg class="icon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>',
    copy: '<svg class="icon" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    seats: '<svg class="icon" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    edit: '<svg class="icon" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    leave: '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9.5 14.5l5 5M14.5 14.5l-5 5"/></svg>',
    bell: '<svg class="icon" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    more: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/></svg>',
    desktop: '<svg class="icon" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  };

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function formatDateKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function parseDateKey(key) {
    const p = String(key).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function shiftDateKey(key, deltaDays) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + deltaDays);
    return formatDateKey(d);
  }
  function todayKey() { return formatDateKey(new Date(Date.now() + state.clockOffsetMs)); }

  // L2: Pick most recent past day that actually has homework (handles Saturday makeup classes!)
  function defaultCheckinDateKey() {
    const t = todayKey();
    const days = state.board?.days || {};
    const pastWithHw = Object.keys(days)
      .filter((k) => k < t && Object.values(days[k] || {}).some((arr) => Array.isArray(arr) && arr.length > 0))
      .sort();
    if (pastWithHw.length > 0) return pastWithHw[pastWithHw.length - 1];
    const now = parseDateKey(t);
    now.setDate(now.getDate() - (now.getDay() === 1 ? 3 : 1));
    return formatDateKey(now);
  }

  function describeDate(key) {
    const d = parseDateKey(key);
    const t = parseDateKey(todayKey());
    const diff = Math.round((d - t) / 86400000);
    let rel = '';
    if (diff === 0) rel = '今天';
    else if (diff === -1) rel = '昨天';
    else if (diff === -2) rel = '前天';
    else if (diff === 1) rel = '明天';
    else if (diff === -3 && t.getDay() === 1) rel = '上周五';
    else rel = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    const md = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()];
    return { rel, md, diff };
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function isDark() { return document.documentElement.classList.contains('dark'); }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '#0f5f49').replace('#', '');
    const n = parseInt(clean, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }

  const state = {
    org: { name: '作业帖', subtitle: '' },
    classes: [],
    activeClass: null, // { id, slug, name, grade, publicRead }
    requestedSlug: new URLSearchParams(location.search).get('class') || '',
    board: null,
    announcements: [],
    sessionToken: '', // Per-tab session, never store class codes.
    role: 'public', // 'public' | 'read' | 'edit'
    lockedOnly: false,
    mode: 'board', // 'board' | 'checkin'
    boardDate: formatDateKey(new Date()),
    checkinDate: formatDateKey(new Date(Date.now() - 86400000)),
    checkinDateTouched: false,
    lastTodayKey: formatDateKey(new Date()),
    clockOffsetMs: 0,
    subjectFilter: 'all',
    checkinEditing: false,
    checkinTarget: '__leave__',
    syncStatus: 'connecting',
    saving: false,
    modal: null,
    toastTimer: null,
    sse: null,
    sseKey: '',
    etag: '',
  };

  function canEdit() { return state.role === 'edit'; }
  function canViewCheckin() { return state.role === 'read' || state.role === 'edit'; }
  function isAuthenticated() { return state.role === 'read' || state.role === 'edit' || Boolean(state.sessionToken); }

  function activeDate() {
    return state.mode === 'board' ? state.boardDate : state.checkinDate;
  }

  function setActiveDate(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
    if (state.mode === 'board') state.boardDate = key;
    else {
      state.checkinDate = key;
      state.checkinDateTouched = true;
    }
    render();
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function authHeaders(extra = {}) {
    return state.sessionToken ? { ...extra, Authorization: 'Bearer ' + state.sessionToken } : extra;
  }

  function getSubjects() {
    const map = new Map();
    for (const b of BUILTIN_SUBJECTS) map.set(b.id, { ...b });
    const customList = Array.isArray(state.board?.subjects) ? state.board.subjects : [];
    for (const s of customList) {
      const pal = BUILTIN_SUBJECTS[Math.abs(Number(s.color || 0)) % BUILTIN_SUBJECTS.length] || BUILTIN_SUBJECTS[0];
      const base = map.get(s.id);
      map.set(s.id, {
        id: s.id,
        name: s.name,
        short: s.short || [...String(s.name || '科')][0] || '科',
        light: pal.light,
        dark: pal.dark,
        books: base ? base.books : ['练习册', '导学案', '试卷'],
      });
    }
    const order = [];
    const archived = new Set(Array.isArray(state.board?.archivedSubjects) ? state.board.archivedSubjects : []);
    for (const b of BUILTIN_SUBJECTS) order.push({ ...map.get(b.id), archived: archived.has(b.id) });
    for (const s of customList) {
      if (!BUILTIN_SUBJECTS.some((b) => b.id === s.id)) {
        order.push({ ...map.get(s.id), archived: archived.has(s.id) });
      }
    }
    return order;
  }

  function getDayMap(dateKey) {
    return (state.board && state.board.days && state.board.days[dateKey]) || {};
  }

  function getDayGroups(dateKey) {
    const day = getDayMap(dateKey);
    const subjects = getSubjects();
    const groups = [];
    for (const sub of subjects) {
      const list = Array.isArray(day[sub.id]) ? day[sub.id] : [];
      if (list.length > 0) groups.push({ subject: sub, items: list });
    }
    return groups;
  }

  function getCheckinModel() {
    const c = state.board && state.board.checkin;
    const seatCount = c && Number.isInteger(c.seatCount) ? c.seatCount : 50;
    const excludedSeats = Array.isArray(c?.excludedSeats) ? c.excludedSeats : [];
    const excludedSet = new Set(excludedSeats);
    const activeSeats = [];
    for (let i = 1; i <= seatCount; i++) {
      if (!excludedSet.has(i)) activeSeats.push(i);
    }
    const days = (c && c.days && typeof c.days === 'object') ? c.days : {};
    return { seatCount, excludedSeats, excludedSet, activeSeats, days };
  }

  // H11: Distinguish unregistered vs all-submitted using `registered` + `missing`!
  function getDayCheckin(dateKey) {
    const model = getCheckinModel();
    const rec = model.days[dateKey] || { leaveSeats: [], missing: {}, registered: [] };
    const leaveSeats = (Array.isArray(rec.leaveSeats) ? rec.leaveSeats : [])
      .map(Number)
      .filter((s) => Number.isInteger(s) && s >= 1 && s <= model.seatCount && !model.excludedSet.has(s))
      .sort((a, b) => a - b);
    const leaveSet = new Set(leaveSeats);
    const registeredSet = new Set(Array.isArray(rec.registered) ? rec.registered.map(String) : []);
    const missingObj = rec.missing && typeof rec.missing === 'object' ? rec.missing : {};

    const missingFor = (itemId) => {
      const raw = Array.isArray(missingObj[itemId]) ? missingObj[itemId] : [];
      return raw
        .map(Number)
        .filter((s) => Number.isInteger(s) && s >= 1 && s <= model.seatCount && !model.excludedSet.has(s) && !leaveSet.has(s))
        .sort((a, b) => a - b);
    };
    const isRegistered = (itemId) => registeredSet.has(itemId) || missingFor(itemId).length > 0;
    return { model, leaveSeats, leaveSet, registeredSet, missingFor, isRegistered };
  }

  function sanitizeBoardForPut(board) {
    const out = {
      revision: board.revision,
      subjects: Array.isArray(board.subjects) ? board.subjects : [],
      archivedSubjects: Array.isArray(board.archivedSubjects) ? board.archivedSubjects : [],
      days: board.days || {},
    };
    if (board.checkin !== undefined) {
      const cleanDays = {};
      for (const [dk, rec] of Object.entries(board.checkin.days || {})) {
        const cleanMissing = {};
        for (const [iid, seats] of Object.entries(rec.missing || {})) {
          const uniq = [...new Set(seats)]
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= board.checkin.seatCount)
            .sort((a, b) => a - b);
          if (uniq.length > 0) cleanMissing[iid] = uniq;
        }
        const uniqLeave = [...new Set(rec.leaveSeats || [])]
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= board.checkin.seatCount)
          .sort((a, b) => a - b);
        const uniqReg = [...new Set((rec.registered || []).filter((id) => typeof id === 'string' && id.trim()))];
        if (uniqLeave.length > 0 || Object.keys(cleanMissing).length > 0 || uniqReg.length > 0) {
          cleanDays[dk] = {
            leaveSeats: uniqLeave,
            missing: cleanMissing,
            ...(uniqReg.length > 0 ? { registered: uniqReg } : {}),
          };
        }
      }
      out.checkin = {
        seatCount: board.checkin.seatCount,
        excludedSeats: [...new Set(board.checkin.excludedSeats || [])]
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= board.checkin.seatCount)
          .sort((a, b) => a - b),
        days: cleanDays,
      };
    }
    return out;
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

  // M8 + H13: Maintain stable SSE stream without reconnecting on every event; pass sessionToken for private classes
  function ensureSse(classId) {
    if (!classId || state.lockedOnly) {
      closeSse();
      return;
    }
    const key = classId + '::' + state.sessionToken;
    if (state.sse && state.sseKey === key) return;
    closeSse();
    const es = new BoardEvents('/api/v1/public/classes/'+encodeURIComponent(classId)+'/events',state.sessionToken);
    const onChange = () => {
      if (!state.saving) refreshActiveBoard({ silent: true });
    };
    es.addEventListener('homework', onChange);
    es.addEventListener('announcements', onChange);
    es.addEventListener('policy', onChange);
    es.onopen = () => {
      state.syncStatus = canEdit() ? 'unlocked' : state.role === 'read' ? 'read' : 'live';
      updateStatusBadge();
    };
    es.onerror = () => {
      if (state.syncStatus !== 'locked') {
        state.syncStatus = 'offline';
        updateStatusBadge();
      }
    };
    state.sse = es;
    state.sseKey = key;
  }

  let boardRequest = 0;
  let sessionEpoch = 0;
  const WEB_SESSIONS_KEY = 'zyt_web_sessions_v1';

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

  function saveSession() {
    try {
      const { activeClass: c, sessionToken: token, role } = state;
      if (c && token && (role === 'edit' || role === 'read')) {
        const storeObj = readSessionStore();
        storeObj.sessions[c.id] = { id: c.id, slug: c.slug || c.id, token, role, updatedAt: Date.now() };
        storeObj.lastClassId = c.id;
        writeSessionStore(storeObj);
      }
    } catch {}
  }

  function removeSavedSession(classIdOrSlug) {
    try {
      sessionStorage.removeItem('zyt-mobile');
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

  function restoreSession() {
    try {
      // One-time migration from legacy per-tab sessionStorage
      const legacy = JSON.parse(sessionStorage.getItem('zyt-mobile') || 'null');
      if (legacy?.token && legacy?.id) {
        const storeObj = readSessionStore();
        if (!storeObj.sessions[legacy.id]) {
          storeObj.sessions[legacy.id] = { id: legacy.id, slug: legacy.slug || legacy.id, token: legacy.token, role: 'read', updatedAt: Date.now() };
          if (!storeObj.lastClassId) storeObj.lastClassId = legacy.id;
          writeSessionStore(storeObj);
        }
        sessionStorage.removeItem('zyt-mobile');
      }
      const storeObj = readSessionStore();
      const saved = state.requestedSlug
        ? findSavedSession(state.requestedSlug)
        : (storeObj.lastClassId ? storeObj.sessions[storeObj.lastClassId] : Object.values(storeObj.sessions)[0]) || null;
      if (!saved?.token) return;
      if (!state.requestedSlug) state.requestedSlug = saved.slug || saved.id;
      state.sessionToken = saved.token;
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

  async function redeemQrTicket(ticket) {
    try {
      const res = await boardFetch('/api/v1/public/mobile-qr/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        showToast(data.error || '二维码已失效或已被使用，请在教室端刷新后重试');
        return null;
      }
      state.sessionToken = data.token;
      state.role = data.editable ? 'edit' : (data.role || 'read');
      state.requestedSlug = data.classSlug || data.classId || state.requestedSlug;
      state.activeClass = {
        id: data.classId,
        slug: data.classSlug || data.classId,
        name: data.className || '班级',
        publicRead: false,
      };
      saveSession();
      return data;
    } catch {
      showToast('扫码授权失败，请检查网络连接');
      return null;
    }
  }

  function clearSession({ dropSaved = false } = {}) {
    if (dropSaved) removeSavedSession(state.activeClass?.id || state.requestedSlug);
    state.badge = '';
    document.documentElement.style.removeProperty('--board-scale');
    ++boardRequest;
    ++sessionEpoch;
    closeSse();
    Object.assign(state, { sessionToken: '', role: 'public', etag: '', board: null,
      winter: false, announcements: [], modal: null, saving: false, checkinEditing: false, subjectFilter: 'all' });
  }

  async function refreshActiveBoard({ silent = false } = {}) {
    if (!state.activeClass) return;
    const request = ++boardRequest;
    if (!silent) {
      state.syncStatus = 'connecting';
      updateStatusBadge();
    }
    try {
      const headers = authHeaders(state.etag ? { 'If-None-Match': state.etag } : {});
      const res = await boardFetch('/api/v1/public/classes/' + encodeURIComponent(state.activeClass.id) + '/board', {
        headers,
        cache: 'no-store',
      });
      if (request !== boardRequest) return;
      if (res.status === 304) {
        state.syncStatus = canEdit() ? 'unlocked' : state.role === 'read' ? 'read' : 'live';
        updateStatusBadge();
        return;
      }
      if (res.status === 403 || res.status === 401) {
        if (state.sessionToken) showToast('授权已过期，请重新扫码或输入班级码');
        clearSession({ dropSaved: true });
        state.lockedOnly = true;
        state.syncStatus = 'locked';
        closeSse();
        render();
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const nextEtag = res.headers.get('etag') || '';
      const data = await res.json();
      if (request !== boardRequest) return;
      if (typeof data.serverTime === 'number') {
        state.clockOffsetMs = data.serverTime - Date.now();
      }
      if (state.sessionToken && data.role === 'public') {
        const wasPublicReadable = Boolean(data.class?.publicRead);
        clearSession({ dropSaved: true });
        if (!wasPublicReadable) {
          state.lockedOnly = true;
          state.syncStatus = 'locked';
          render();
          showToast('授权已过期，请重新扫码或输入班级码');
          return;
        }
        showToast('班级编辑/只读授权已过期，已切换为公开浏览；如需编辑请重新扫码或输入班级码');
      }
      const policy = data.policy || {};
      const localTheme = (() => { try { return localStorage.getItem('zuoyetie-theme') || ''; } catch { return ''; } })();
      if (policy.theme && (policy.lockTheme || !localTheme) && state.policyTheme !== policy.theme) {
        document.documentElement.classList.toggle('dark', policy.theme === 'dark');
        state.policyTheme = policy.theme;
      }
      state.badge = policy.customTitleBadge || '';
      document.documentElement.style.setProperty('--board-scale',String(Math.min(1.5,Math.max(.8,Number(policy.scale)||1))));
      state.etag = nextEtag;
      state.org = data.org || state.org;
      state.winter = (data.policy?.theme || state.org.defaultTheme) === 'christmas';
      state.activeClass = data.class || state.activeClass;
      state.board = data.board || { revision: 0, subjects: [], archivedSubjects: [], days: {} };
      state.announcements = Array.isArray(data.announcements) ? data.announcements : [];
      state.role = data.role === 'edit' && data.editable === false ? 'read' : data.role || (data.editable ? 'edit' : 'public');
      saveSession();
      state.lockedOnly = false;
      state.syncStatus = canEdit() ? 'unlocked' : state.role === 'read' ? 'read' : 'live';
      if (!state.checkinDateTouched) state.checkinDate = defaultCheckinDateKey();
      document.title = (state.org.name || '作业帖') + ' · ' + (state.activeClass.name || '') + ' · 作业帖';
      render();
      ensureSse(state.activeClass.id);
    } catch {
      if (request !== boardRequest) return;
      if (!silent) {
        state.syncStatus = 'offline';
        render();
      }
    }
  }

  async function loadInitial() {
    state.syncStatus = 'connecting';
    updateStatusBadge();
    try {
      const qrTicket = extractQrTicketFromLocation();
      let qrRedeemed = null;
      if (qrTicket) {
        qrRedeemed = await redeemQrTicket(qrTicket);
      }
      if (!qrRedeemed) {
        restoreSession();
      }
      const res = await boardFetch('/api/v1/public/classes', { headers: authHeaders(), cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (typeof data.serverTime === 'number') state.clockOffsetMs = data.serverTime - Date.now();
      state.org = data.org || state.org;
      state.classes = Array.isArray(data.classes) ? data.classes : [];
      const picked =
        state.classes.find((c) => c.slug === state.requestedSlug || c.id === state.requestedSlug) ||
        (!state.requestedSlug && data.session?.classId && state.classes.find((c) => c.id === data.session.classId)) ||
        (!state.requestedSlug && state.classes[0]) ||
        null;

      if (picked) {
        state.activeClass = picked;
        if (!state.sessionToken) {
          const saved = findSavedSession(picked.id) || findSavedSession(picked.slug);
          if (saved?.token) state.sessionToken = saved.token;
        }
        await refreshActiveBoard();
        if (qrRedeemed) {
          showToast(canEdit() ? '扫码授权成功，可直接编辑作业' : '扫码授权成功（本班只读）');
        }
        return;
      }

      if (qrRedeemed && state.activeClass) {
        state.classes = [state.activeClass, ...state.classes];
        await refreshActiveBoard();
        showToast(canEdit() ? '扫码授权成功，可直接编辑作业' : '扫码授权成功（本班只读）');
        return;
      }

      // H8: All classes are private (or requested private slug) — prompt for class read/edit code cleanly!
      if (state.requestedSlug) {
        state.activeClass = { id: state.requestedSlug, slug: state.requestedSlug, name: state.requestedSlug, publicRead: false };
      }
      state.lockedOnly = true;
      state.board = null;
      state.syncStatus = 'locked';
      render();
    } catch {
      state.syncStatus = 'offline';
      render();
    }
  }

  async function unlockWithCode(code) {
    const session = sessionEpoch;
    const clean = String(code || '').trim();
    if (!clean) return { ok: false, message: '请输入本班只读码或编辑码' };
    try {
      const endpoint = state.activeClass
        ? '/api/v1/public/classes/' + encodeURIComponent(state.activeClass.id) + '/unlock'
        : '/api/v1/public/unlock-by-code';
      const res = await boardFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      if (res.status === 401 || res.status === 403) {
        return { ok: false, message: '班级授权码不正确，请核对只读码或编辑码' };
      }
      if (res.status === 429) return { ok: false, message: '尝试次数过多，请稍后再试' };
      if (!res.ok) return { ok: false, message: '解锁失败（HTTP ' + res.status + '）' };
      const data = await res.json();
      if (session !== sessionEpoch) return {ok: false, message: '班级已切换'};
      closeSse();
      state.sessionToken = data.token;
      state.role = data.role || (data.editable ? 'edit' : 'read');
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
      saveSession();
      state.modal = null;
      await refreshActiveBoard();
      showToast(state.role === 'edit' ? '已解锁编辑权限' : '已解锁本班只读与缺交查看');
      return { ok: true };
    } catch {
      return { ok: false, message: '无法连接服务器，请检查网络' };
    }
  }

  async function lockEditMode() {
    const prevToken = state.sessionToken;
    const activeCls = state.activeClass;
    clearSession({ dropSaved: true });
    render();
    try {
      await boardFetch('/api/v1/public/logout', {
        method: 'POST',
        headers: prevToken ? { Authorization: 'Bearer ' + prevToken } : {},
      });
    } catch {}
    if (activeCls && activeCls.publicRead) {
      await refreshActiveBoard();
      showToast('已退出授权，恢复公开只读');
    } else {
      state.board = null;
      state.lockedOnly = true;
      state.syncStatus = 'locked';
      render();
      showToast('已退出班级授权');
    }
  }

  async function mutateBoard(mutator, toastMsg) {
    if (!canEdit() || !state.board || !state.activeClass) {
      state.modal = { type: 'auth', value: '', error: '' };
      renderModal();
      return false;
    }
    const session = sessionEpoch;
    state.saving = true;
    updateStatusBadge();
    try {
      let base = structuredClone(state.board);
      for (let attempt = 0; attempt < 2; attempt++) {
        mutator(base);
        const payload = sanitizeBoardForPut(base);
        const res = await boardFetch('/api/v1/public/classes/' + encodeURIComponent(state.activeClass.id) + '/board', {
          method: 'PUT',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });
        if (session !== sessionEpoch) return false;
        if (res.ok) {
          const saved = await res.json();
          if (session !== sessionEpoch) return false;
          state.board = saved;
          state.etag = '';
          state.saving = false;
          render();
          if (toastMsg) showToast(toastMsg);
          return true;
        }
        if (res.status === 409 && attempt === 0) {
          const latest = await boardFetch('/api/v1/public/classes/' + encodeURIComponent(state.activeClass.id) + '/board', {
            headers: authHeaders(),
            cache: 'no-store',
          });
          if (latest.ok) {
            const d = await latest.json();
            if (session !== sessionEpoch) return false;
            base = d.board;
            continue;
          }
        }
        if (res.status === 401 || res.status === 403) {
          state.saving = false;
          lockEditMode();
          showToast('编辑授权已失效，请重新输入编辑码');
          return false;
        }
        throw new Error('HTTP ' + res.status);
      }
    } catch {
      if (session !== sessionEpoch) return false;
      state.saving = false;
      updateStatusBadge();
      showToast('保存失败，请稍后重试');
      return false;
    }
    state.saving = false;
    updateStatusBadge();
    return false;
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(successMsg); }
    catch { showToast('复制失败，请手动复制'); }
    document.body.removeChild(ta);
  }

  function buildBoardSummaryText(dateKey) {
    const info = describeDate(dateKey);
    const groups = getDayGroups(dateKey);
    const title = [state.org.name, state.activeClass?.name].filter(Boolean).join(' · ');
    if (!groups.length) return title + ' ' + info.md + ' 暂无作业';
    const lines = ['【' + title + ' ' + info.md + ' 作业】'];
    for (const g of groups) {
      lines.push('', g.subject.name + '：');
      g.items.forEach((it, idx) => {
        let line = (idx + 1) + '. ' + it.book;
        if (it.detail) line += ' ' + it.detail;
        if (it.due) line += '（' + it.due + '）';
        if (it.note) line += ' - ' + it.note;
        lines.push(line);
      });
    }
    return lines.join('\n');
  }

  function buildCheckinSummaryText(dateKey) {
    const info = describeDate(dateKey);
    const groups = getDayGroups(dateKey);
    const chk = getDayCheckin(dateKey);
    const lines = ['【' + (state.activeClass?.name || '') + ' ' + info.md + ' 作业缺交登记】'];
    lines.push(chk.leaveSeats.length > 0 ? '请假：' + chk.leaveSeats.map((s) => s + '号').join('、') : '请假：无');
    for (const g of groups) {
      for (const it of g.items) {
        const miss = chk.missingFor(it.id);
        const reg = chk.isRegistered(it.id);
        const title = g.subject.name + ' · ' + it.book + (it.detail ? ' ' + it.detail : '');
        if (!reg) lines.push('[未登记] ' + title);
        else if (miss.length === 0) lines.push('[已齐] ' + title);
        else lines.push('[缺交] ' + title + '：' + miss.map((s) => s + '号').join('、'));
      }
    }
    return lines.join('\n');
  }

  function updateStatusBadge() {
    const dot = document.getElementById('status-dot');
    const txt = document.getElementById('status-text');
    if (!dot || !txt) return;
    dot.className = 'status-dot';
    if (state.saving) {
      dot.classList.add('warn');
      txt.textContent = '保存中';
    } else if (state.syncStatus === 'unlocked') {
      txt.textContent = '编辑模式';
    } else if (state.syncStatus === 'read') {
      txt.textContent = '本班只读';
    } else if (state.syncStatus === 'live') {
      txt.textContent = '实时同步';
    } else if (state.syncStatus === 'locked') {
      dot.classList.add('warn');
      txt.textContent = '需班级码';
    } else if (state.syncStatus === 'offline') {
      dot.classList.add('err');
      txt.textContent = '连接异常';
    } else {
      dot.classList.add('warn');
      txt.textContent = '连接中';
    }
  }

  function toggleTheme() {
    const nextDark = !isDark();
    document.documentElement.classList.toggle('dark', nextDark);
    try { localStorage.setItem('zuoyetie-theme', nextDark ? 'dark' : 'light'); } catch {}
    render();
  }

  function makeItemId() {
    return 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function renderTopbar() {
    updateStatusBadge();
    const titleEl = document.getElementById('brand-title');
    if (titleEl) titleEl.textContent = [state.org.name || '作业帖', state.badge].filter(Boolean).join(' · ');

    const clsWrap = document.getElementById('class-picker-wrap');
    if (clsWrap) {
      if (state.classes.length > 1) {
        clsWrap.innerHTML =
          '<select class="class-select-pill" id="mobile-class-select" aria-label="切换班级">' +
          state.classes
            .map((c) => '<option value="' + esc(c.id) + '"' + (state.activeClass?.id === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>')
            .join('') +
          '</select>';
      } else if (state.activeClass) {
        clsWrap.innerHTML = '<span class="class-badge-pill">' + esc(state.activeClass.name) + '</span>';
      } else {
        clsWrap.innerHTML = '';
      }
    }

    const actions = document.getElementById('topbar-actions');
    const dark = isDark();
    const copyAction = state.mode === 'board' ? 'copy-board' : 'copy-checkin';
    actions.innerHTML =
      '<button class="icon-btn" data-action="' + copyAction + '" title="复制汇总" aria-label="复制汇总">' + ICONS.copy + '</button>' +
      '<button class="icon-btn" data-action="toggle-theme" title="切换深浅色" aria-label="切换深浅色">' + (dark ? ICONS.sun : ICONS.moon) + '</button>';

    const annBar = document.getElementById('ann-banner');
    if (annBar) {
      if (state.announcements.length > 0) {
        const top = state.announcements[0];
        annBar.onclick = () => window.alert(state.announcements.map(a => [a.text,a.detail].filter(Boolean).join('\n')).join('\n\n'));
        annBar.title = '点击查看公告详情';
        annBar.className = 'ann-banner show tone-' + esc(top.tone || 'info');
        annBar.innerHTML =
          '<span class="ann-pill">公告</span>' +
          '<span class="ann-text">' + esc(state.announcements.map((a) => a.text).join('  ·  ')) + '</span>';
      } else {
        annBar.className = 'ann-banner';
        annBar.innerHTML = '';
      }
    }

    const mDate = document.getElementById('mobile-datebar');
    const cur = activeDate();
    const info = describeDate(cur);
    const targetQuick = state.mode === 'board' ? todayKey() : defaultCheckinDateKey();
    const quickLabel = state.mode === 'board' ? '回今天' : '回最近作业日';
    mDate.innerHTML =
      '<div class="date-stepper">' +
        '<button class="date-nav-btn" data-action="date-prev" aria-label="前一天">' + ICONS.left + '</button>' +
        '<div class="date-picker-trigger">' +
          '<div class="date-picker-label">' +
            '<span class="date-rel">' + esc(info.rel) + '</span>' +
            '<span class="date-full">' + esc(info.md) + '</span>' +
          '</div>' +
          '<input class="date-input-native" type="date" value="' + esc(cur) + '" data-action="date-pick" aria-label="选择日期">' +
        '</div>' +
        '<button class="date-nav-btn" data-action="date-next" aria-label="后一天">' + ICONS.right + '</button>' +
      '</div>' +
      (cur !== targetQuick ? '<button class="quick-date-chip" data-action="date-quick">' + esc(quickLabel) + '</button>' : '');
  }

  function renderBoardMode() {
    const dateKey = state.boardDate;
    const groups = getDayGroups(dateKey);
    const chk = getDayCheckin(dateKey);
    const dark = isDark();
    const editable = canEdit();

    let html = '';
    if (state.role === 'public' && state.board?.publicWindowDays) {
      html += '<div class="privacy-hint">当前为公开只读视图（仅展示近 ' + esc(state.board.publicWindowDays) + ' 天作业）；输入本班只读码或编辑码可查看全部历史与缺交登记。</div>';
    }

    if (groups.length > 1) {
      const totalItems = groups.reduce((s, g) => s + g.items.length, 0);
      html += '<div class="filter-row">';
      html += '<button class="filter-chip' + (state.subjectFilter === 'all' ? ' active' : '') + '" data-action="filter-subject" data-subject="all">全部 <span class="filter-count">' + totalItems + '</span></button>';
      for (const g of groups) {
        html += '<button class="filter-chip' + (state.subjectFilter === g.subject.id ? ' active' : '') + '" data-action="filter-subject" data-subject="' + esc(g.subject.id) + '">' + esc(g.subject.name) + ' <span class="filter-count">' + g.items.length + '</span></button>';
      }
      html += '</div>';
    }

    if (!groups.some(g => g.subject.id === state.subjectFilter)) state.subjectFilter = 'all';
    const visibleGroups = state.subjectFilter === 'all' ? groups : groups.filter((g) => g.subject.id === state.subjectFilter);

    if (!visibleGroups.length) {
      const info = describeDate(dateKey);
      html += '<div class="state-card">' +
        '<div class="state-icon">' + ICONS.board + '</div>' +
        '<h2 class="state-title">' + esc(info.md) + ' 暂无作业</h2>' +
        '<p class="state-desc">可切换日期查看历史作业' + (editable ? '，或点击下方按钮立即布置作业。' : '，输入编辑码解锁后即可在线布置。') + '</p>' +
        (editable
          ? '<button class="btn btn-primary" data-action="open-add-hw">' + ICONS.plus + ' 添加作业</button>'
          : '<button class="btn btn-tonal" data-action="open-auth">' + ICONS.unlock + ' 输入班级码</button>') +
      '</div>';
      return html;
    }

    html += state.winter ? '<div class="winter-tree">' + winterScene() : '<div class="board-grid">';
    for (const g of visibleGroups) {
      const accent = dark && !state.winter ? g.subject.dark : g.subject.light;
      const badgeBg = hexToRgba(accent, dark ? 0.22 : 0.13);
      html += '<section class="subject-card" data-subject-card="' + esc(g.subject.id) + '">' +
        '<div class="subject-accent-bar" style="background:' + accent + '"></div>' +
        '<div class="subject-head">' +
          '<div class="subject-head-left">' +
            '<div class="subject-badge" style="background:' + badgeBg + ';color:' + accent + '">' + esc(g.subject.short) + '</div>' +
            '<div>' +
              '<div class="subject-name" style="color:' + accent + '">' + esc(g.subject.name) + '</div>' +
              '<div class="subject-sub">' + g.items.length + ' 项作业</div>' +
            '</div>' +
          '</div>' +
          (editable ? '<button class="subject-add-mini" style="background:' + badgeBg + ';color:' + accent + '" data-action="open-add-hw" data-subject="' + esc(g.subject.id) + '">' + ICONS.plus + ' 添加</button>' : '') +
        '</div>' +
        '<div class="hw-list">';

      for (const it of g.items) {
        const missing = canViewCheckin() ? chk.missingFor(it.id) : [];
        html += '<article class="hw-item' + (editable ? ' editable' : '') + '">' +
          '<div class="hw-top">' +
            '<div class="hw-title">' + esc(it.book) + (it.detail ? '<span class="hw-detail">' + esc(it.detail) + '</span>' : '') + '</div>' +
            '<div class="hw-tags">' +
              (it.due ? '<span class="tag-due">' + esc(it.due) + '</span>' : '') +
              (missing.length > 0 ? '<button class="tag-missing" data-action="jump-checkin" data-date="' + esc(dateKey) + '" data-item="' + esc(it.id) + '">缺交 ' + missing.length + ' 人</button>' : '') +
            '</div>' +
          '</div>' +
          (it.lessonTitle ? '<div class="hw-lesson">' + esc(it.lessonTitle) + '</div>' : '') +
          (it.note ? '<div class="hw-note">' + esc(it.note) + '</div>' : '') +
          (editable
            ? '<div class="hw-item-actions">' +
                '<button class="mini-link-btn" data-action="open-edit-hw" data-subject="' + esc(g.subject.id) + '" data-id="' + esc(it.id) + '">编辑</button>' +
                '<button class="mini-link-btn danger" data-action="delete-hw" data-subject="' + esc(g.subject.id) + '" data-id="' + esc(it.id) + '">删除</button>' +
              '</div>'
            : '') +
        '</article>';
      }
      html += '</div></section>';
    }
    html += '</div>';
    return html;
  }

  function renderCheckinOverview() {
    if (!canViewCheckin()) {
      return '<div class="state-card">' +
        '<div class="state-icon">' + ICONS.lock + '</div>' +
        '<h2 class="state-title">缺交登记仅限本班查看</h2>' +
        '<p class="state-desc">为保护学生隐私，公开链接不展示缺交座号与请假名单。请输入本班只读码或编辑码解锁查看。</p>' +
        '<button class="btn btn-primary" data-action="open-auth">' + ICONS.unlock + ' 输入班级只读码 / 编辑码</button>' +
      '</div>';
    }

    const dateKey = state.checkinDate;
    const info = describeDate(dateKey);
    const groups = getDayGroups(dateKey);
    const flatItems = [];
    for (const g of groups) {
      for (const it of g.items) flatItems.push({ subject: g.subject, item: it });
    }
    const chk = getDayCheckin(dateKey);
    const activeCount = chk.model.activeSeats.length;
    const expectedCount = Math.max(0, activeCount - chk.leaveSeats.length);
    const registeredItems = flatItems.filter((e) => chk.isRegistered(e.item.id));
    let totalMissing = 0;
    const byStudent = new Map();
    for (const entry of registeredItems) {
      const miss = chk.missingFor(entry.item.id);
      totalMissing += miss.length;
      for (const s of miss) {
        if (!byStudent.has(s)) byStudent.set(s, []);
        const arr = byStudent.get(s);
        if (!arr.includes(entry.subject.name)) arr.push(entry.subject.name);
      }
    }
    const totalExpectedEntries = expectedCount * registeredItems.length;
    const rate = totalExpectedEntries === 0 ? (registeredItems.length === 0 ? 0 : 1) : Math.max(0, (totalExpectedEntries - totalMissing) / totalExpectedEntries);
    const pct = registeredItems.length === 0 ? '--' : Math.round(rate * 100) + '%';
    const r = 27;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - rate);
    const dark = isDark();
    const editable = canEdit();

    let html = '<div class="bento-top">';
    html += '<section class="hero-card">' +
      '<div class="hero-left">' +
        '<div class="ring-wrap">' +
          '<svg class="ring-svg" viewBox="0 0 68 68">' +
            '<circle cx="34" cy="34" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="6"/>' +
            '<circle cx="34" cy="34" r="' + r + '" fill="none" stroke="#8CE9B8" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
          '</svg>' +
          '<div class="ring-center"><span class="ring-pct">' + esc(pct) + '</span><span class="ring-lbl">提交率</span></div>' +
        '</div>' +
        '<div>' +
          '<div class="hero-meta-top"><span class="hero-badge">' + esc(info.rel) + '</span><span class="hero-kicker">作业提交总览</span></div>' +
          '<div class="hero-date">' + esc(info.md) + '</div>' +
          '<div class="hero-sub">已登记 ' + registeredItems.length + ' / ' + flatItems.length + ' 项 · 参与登记 ' + activeCount + ' 人</div>' +
        '</div>' +
      '</div>' +
      '<div class="hero-stats">' +
        '<div class="hero-stat"><div class="hero-stat-val">' + expectedCount + '</div><div class="hero-stat-lbl">应交人数</div></div>' +
        '<div class="hero-stat"><div class="hero-stat-val" style="color:#ffd875">' + chk.leaveSeats.length + '</div><div class="hero-stat-lbl">请假人数</div></div>' +
        '<div class="hero-stat"><div class="hero-stat-val" style="color:' + (totalMissing > 0 ? '#ff9696' : '#8ce9b8') + '">' + totalMissing + '</div><div class="hero-stat-lbl">缺交人次</div></div>' +
      '</div>' +
    '</section>';

    const hasLeave = chk.leaveSeats.length > 0;
    html += '<section class="leave-bento' + (hasLeave ? '' : ' allclear') + (editable ? ' clickable' : '') + '"' + (editable ? ' data-action="open-register" data-target="__leave__"' : '') + '>' +
      '<div class="leave-head">' +
        '<div class="leave-icon">' + (hasLeave ? ICONS.leave : ICONS.check) + '</div>' +
        '<div>' +
          '<div class="leave-title">' + (hasLeave ? '当日请假' : '全员出勤') + '</div>' +
          '<div class="leave-sub">' + (hasLeave ? '共 ' + chk.leaveSeats.length + ' 人请假，不计入缺交' : '实到 ' + expectedCount + ' / ' + activeCount + ' 人，无请假') + '</div>' +
        '</div>' +
      '</div>' +
      (hasLeave ? '<div class="seat-pill-wrap">' + chk.leaveSeats.map((s) => '<span class="seat-pill leave">' + esc(s) + '号</span>').join('') + '</div>' : '') +
    '</section>';
    html += '</div>';

    if (!groups.length) {
      html += '<div class="state-card">' +
        '<div class="state-icon">' + ICONS.checkin + '</div>' +
        '<h2 class="state-title">' + esc(info.md) + ' 暂无需要登记的作业</h2>' +
        '<p class="state-desc">先在「作业看板」布置该日作业，或切换日期查看其他天的缺交记录。</p>' +
        '<button class="btn btn-tonal" data-action="switch-mode" data-mode="board">前往作业看板</button>' +
      '</div>';
      return html;
    }

    html += '<div class="board-grid">';
    for (const g of groups) {
      const accent = dark ? g.subject.dark : g.subject.light;
      const badgeBg = hexToRgba(accent, dark ? 0.22 : 0.13);
      const subRegCount = g.items.filter((it) => chk.isRegistered(it.id)).length;
      const subMiss = g.items.reduce((sum, it) => sum + chk.missingFor(it.id).length, 0);
      const statusText = subRegCount === 0 ? '未登记' : subMiss === 0 ? '已交齐' : '缺交 ' + subMiss + ' 人次';
      const statusBg = subRegCount === 0 ? 'var(--surface-muted)' : subMiss === 0 ? 'var(--ok-soft)' : 'var(--danger-soft)';
      const statusFg = subRegCount === 0 ? 'var(--text-2)' : subMiss === 0 ? 'var(--ok)' : 'var(--danger)';

      html += '<section class="subject-card">' +
        '<div class="subject-accent-bar" style="background:' + accent + '"></div>' +
        '<div class="subject-head">' +
          '<div class="subject-head-left">' +
            '<div class="subject-badge" style="background:' + badgeBg + ';color:' + accent + '">' + esc(g.subject.short) + '</div>' +
            '<div>' +
              '<div class="subject-name" style="color:' + accent + '">' + esc(g.subject.name) + '</div>' +
              '<div class="subject-sub">' + g.items.length + ' 项作业</div>' +
            '</div>' +
          '</div>' +
          '<span class="rail-status" style="background:' + statusBg + ';color:' + statusFg + '">' + esc(statusText) + '</span>' +
        '</div>' +
        '<div class="hw-list">';

      for (const it of g.items) {
        const reg = chk.isRegistered(it.id);
        const miss = chk.missingFor(it.id);
        const sub = Math.max(0, expectedCount - miss.length);
        const itemPct = !reg ? 0 : expectedCount === 0 ? 100 : Math.round((sub / expectedCount) * 100);
        const barColor = !reg ? 'var(--border-strong)' : miss.length === 0 ? 'var(--ok)' : accent;

        html += '<article class="hw-item' + (editable ? ' editable' : '') + '"' + (editable ? ' data-action="open-register" data-target="' + esc(it.id) + '"' : '') + '>' +
          '<div class="hw-top">' +
            '<div class="hw-title">' + esc(it.book) + (it.detail ? '<span class="hw-detail">' + esc(it.detail) + '</span>' : '') + '</div>' +
            (it.due ? '<span class="tag-due">' + esc(it.due) + '</span>' : '') +
          '</div>' +
          '<div class="progress-row">' +
            '<div class="progress-track"><div class="progress-fill" style="width:' + itemPct + '%;background:' + barColor + '"></div></div>' +
            '<span class="progress-text">' +
              (!reg ? '尚未登记' : miss.length === 0 ? '全员已交 (' + expectedCount + '/' + expectedCount + ')' : '已交 ' + sub + '/' + expectedCount + ' · 缺 ' + miss.length + ' 人') +
            '</span>' +
          '</div>' +
          (!reg
            ? '<div class="unreg-pill">未登记提交情况' + (editable ? ' · 点击登记' : '') + '</div>'
            : miss.length === 0
              ? '<div class="done-pill">' + ICONS.check + ' 本项作业已全部交齐</div>'
              : '<div class="seat-pill-wrap">' + miss.map((s) => '<span class="seat-pill missing">' + esc(s) + '号</span>').join('') + '</div>') +
        '</article>';
      }
      html += '</div></section>';
    }
    html += '</div>';

    const sortedStudents = [...byStudent.entries()].sort((a, b) => a[0] - b[0]);
    if (sortedStudents.length > 0) {
      html += '<section class="rollup-card">' +
        '<div class="rollup-head">' +
          '<span style="color:var(--danger)">' + ICONS.bell + '</span>' +
          '<span class="rollup-title">待补交同学速览（共 ' + sortedStudents.length + ' 人）</span>' +
          '<span class="rollup-sub">按座号汇总，请以下同学尽快补交</span>' +
        '</div>' +
        '<div class="rollup-grid">' +
          sortedStudents.map(([seat, subs]) => '<span class="rollup-chip"><span class="rollup-seat">' + esc(seat) + '号</span><span>' + esc(subs.join(' · ')) + '</span></span>').join('') +
        '</div>' +
      '</section>';
    } else if (registeredItems.length > 0) {
      html += '<section class="rollup-card" style="display:flex;align-items:center;gap:10px;border-color:var(--allclear-border);background:var(--allclear-bg)">' +
        '<span style="color:var(--ok)">' + ICONS.check + '</span>' +
        '<div><div class="rollup-title" style="color:var(--ok)">已登记项目全部交齐</div><div class="rollup-sub">共 ' + registeredItems.length + ' 项已登记作业均已完成提交。</div></div>' +
      '</section>';
    }
    return html;
  }

  function renderCheckinRegister() {
    const dateKey = state.checkinDate;
    const info = describeDate(dateKey);
    const groups = getDayGroups(dateKey);
    const flatItems = [];
    for (const g of groups) {
      for (const it of g.items) flatItems.push({ subject: g.subject, item: it });
    }
    if (state.checkinTarget !== '__leave__' && !flatItems.some((e) => e.item.id === state.checkinTarget)) {
      state.checkinTarget = flatItems.length ? flatItems[0].item.id : '__leave__';
    }
    const isLeave = state.checkinTarget === '__leave__';
    const activeEntry = isLeave ? null : flatItems.find((e) => e.item.id === state.checkinTarget);
    const currentIdx = activeEntry ? flatItems.indexOf(activeEntry) : -1;

    const chk = getDayCheckin(dateKey);
    const activeSeats = chk.model.activeSeats;
    const expectedCount = Math.max(0, activeSeats.length - chk.leaveSeats.length);
    const regEntries = flatItems.filter((e) => chk.isRegistered(e.item.id));
    let totalMissing = 0;
    for (const e of regEntries) totalMissing += chk.missingFor(e.item.id).length;
    const totalExpectedEntries = expectedCount * regEntries.length;
    const rate = totalExpectedEntries === 0 ? 0 : Math.max(0, (totalExpectedEntries - totalMissing) / totalExpectedEntries);
    const pct = regEntries.length === 0 ? '--' : Math.round(rate * 100) + '%';
    const r = 18;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - rate);
    const dark = isDark();

    const activeMissing = activeEntry ? chk.missingFor(activeEntry.item.id) : [];
    const activeMissingSet = new Set(activeMissing);
    const activeRegistered = activeEntry ? chk.isRegistered(activeEntry.item.id) : false;
    const selectedSeats = isLeave ? chk.leaveSeats : activeMissing;

    let railHtml = '<aside class="rail-panel">' +
      '<div class="rail-mini-hero">' +
        '<div style="position:relative;width:44px;height:44px;flex-shrink:0">' +
          '<svg style="width:44px;height:44px;transform:rotate(-90deg)" viewBox="0 0 44 44">' +
            '<circle cx="22" cy="22" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="4.5"/>' +
            '<circle cx="22" cy="22" r="' + r + '" fill="none" stroke="#8CE9B8" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
          '</svg>' +
          '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900">' + esc(pct) + '</div>' +
        '</div>' +
        '<div>' +
          '<div style="font-size:14.5px;font-weight:900">' + esc(info.md) + '</div>' +
          '<div style="font-size:11.5px;opacity:0.8">应交 ' + expectedCount + ' · 请假 ' + chk.leaveSeats.length + ' · 缺交 ' + totalMissing + '</div>' +
        '</div>' +
      '</div><div class="rail-scroll">';

    railHtml += '<button class="rail-item' + (isLeave ? ' selected' : '') + '" style="' + (isLeave ? 'border-color:#d48806;border-left:4px solid #d48806' : '') + '" data-action="select-target" data-target="__leave__">' +
      '<div class="rail-item-top">' +
        '<span class="rail-badge" style="background:var(--amber-soft);color:var(--amber-deep)">请假</span>' +
        '<span class="rail-status" style="background:var(--amber-soft);color:var(--amber-deep)">' + (chk.leaveSeats.length ? '请假 ' + chk.leaveSeats.length + ' 人' : '无请假') + '</span>' +
      '</div><div class="rail-title">请假人员登记</div></button>';

    for (const e of flatItems) {
      const sel = !isLeave && e.item.id === state.checkinTarget;
      const accent = dark ? e.subject.dark : e.subject.light;
      const reg = chk.isRegistered(e.item.id);
      const miss = chk.missingFor(e.item.id);
      const stBg = !reg ? 'var(--surface-muted)' : miss.length ? 'var(--danger-soft)' : 'var(--ok-soft)';
      const stFg = !reg ? 'var(--text-2)' : miss.length ? 'var(--danger)' : 'var(--ok)';
      const stLbl = !reg ? '未登记' : miss.length ? '缺交 ' + miss.length : '已齐';
      railHtml += '<button class="rail-item' + (sel ? ' selected' : '') + '" style="' + (sel ? 'border-color:' + accent + ';border-left:4px solid ' + accent : '') + '" data-action="select-target" data-target="' + esc(e.item.id) + '">' +
        '<div class="rail-item-top">' +
          '<span class="rail-badge" style="background:' + hexToRgba(accent, dark ? 0.22 : 0.13) + ';color:' + accent + '">' + esc(e.subject.name) + '</span>' +
          '<span class="rail-status" style="background:' + stBg + ';color:' + stFg + '">' + esc(stLbl) + '</span>' +
        '</div>' +
        '<div class="rail-title">' + esc(e.item.book + (e.item.detail ? ' ' + e.item.detail : '')) + '</div>' +
      '</button>';
    }
    railHtml += '</div></aside>';

    const heading = isLeave
      ? '请假人员登记'
      : activeEntry.subject.name + ' · ' + activeEntry.item.book + (activeEntry.item.detail ? ' ' + activeEntry.item.detail : '');
    const subHeading = isLeave
      ? '点选座号标记当日请假，请假同学自动不计入缺交'
      : '点选下方座号快速登记或取消缺交 · 实交 ' + Math.max(0, expectedCount - activeMissing.length) + ' / ' + expectedCount;

    let seatHtml = '<section class="seat-panel">' +
      '<div class="seat-panel-head">' +
        '<div><div class="seat-panel-title">' + esc(heading) + '</div><div class="seat-panel-sub">' + esc(subHeading) + '</div></div>' +
        '<div class="legend">' +
          '<span><i class="legend-dot" style="background:var(--keycap-bg);border:1px solid var(--border-strong)"></i>已交</span>' +
          (!isLeave ? '<span><i class="legend-dot" style="background:#d32f2f"></i>缺交 (' + activeMissing.length + ')</span>' : '') +
          '<span><i class="legend-dot" style="background:#d48806"></i>请假 (' + chk.leaveSeats.length + ')</span>' +
        '</div>' +
      '</div><div class="seat-grid">';

    for (const s of activeSeats) {
      const sLeave = chk.leaveSet.has(s);
      const sMiss = !isLeave && !sLeave && activeMissingSet.has(s);
      const cls = sLeave ? 'keycap leave' : (sMiss ? 'keycap missing' : 'keycap');
      const tag = sLeave ? '<span class="keycap-tag">假</span>' : (sMiss ? '<span class="keycap-tag">缺</span>' : '');
      seatHtml += '<button class="' + cls + '" data-action="toggle-seat" data-seat="' + esc(s) + '">' + tag + esc(s) + '</button>';
    }
    seatHtml += '</div>';

    let nextBtn = '';
    if (flatItems.length > 0) {
      if (isLeave) nextBtn = '<button class="btn btn-tonal" data-action="select-target" data-target="' + esc(flatItems[0].item.id) + '">登记作业</button>';
      else if (currentIdx >= 0 && currentIdx < flatItems.length - 1) nextBtn = '<button class="btn btn-tonal" data-action="select-target" data-target="' + esc(flatItems[currentIdx + 1].item.id) + '">下一项</button>';
      else nextBtn = '<button class="btn btn-primary" data-action="close-register">' + ICONS.check + ' 完成查看总览</button>';
    } else {
      nextBtn = '<button class="btn btn-primary" data-action="close-register">' + ICONS.check + ' 返回总览</button>';
    }

    seatHtml += '<div class="seat-footer">' +
      '<div class="seat-footer-chips">' +
        (selectedSeats.length === 0
          ? '<span style="color:' + (isLeave ? 'var(--text-2)' : activeRegistered ? 'var(--ok)' : 'var(--text-2)') + '">' +
            (isLeave ? '当前无人请假' : activeRegistered ? '本项作业已登记：全员交齐' : '本项尚未登记（点选缺交座号或点右侧“标为已齐”）') + '</span>'
          : '<span style="color:' + (isLeave ? 'var(--amber-deep)' : 'var(--danger)') + '">' + (isLeave ? '请假 ' : '缺交 ') + selectedSeats.length + ' 人：</span>' +
            selectedSeats.map((s) => '<span class="seat-pill ' + (isLeave ? 'leave' : 'missing') + '" style="font-size:12.5px;padding:2px 8px">' + esc(s) + '号</span>').join('')) +
      '</div>' +
      '<div class="seat-footer-actions">' +
        (!isLeave ? '<button class="btn btn-ghost" data-action="clear-target">' + ICONS.check + ' 标为已齐</button>' : selectedSeats.length > 0 ? '<button class="btn btn-ghost" data-action="clear-target">清空请假</button>' : '') +
        nextBtn +
      '</div>' +
    '</div></section>';

    return '<div class="workbench">' + railHtml + seatHtml + '</div>';
  }

  function renderDocks() {
    const mDock = document.getElementById('mobile-dock');
    const dDock = document.getElementById('desktop-dock');
    const cur = activeDate();
    const info = describeDate(cur);
    const editable = canEdit();

    let ctaAction = 'open-auth';
    let ctaHtml = ICONS.unlock + ' 输入班级码';
    if (editable) {
      if (state.mode === 'board') {
        ctaAction = 'open-add-hw';
        ctaHtml = ICONS.plus + ' 添加作业';
      } else if (state.checkinEditing) {
        ctaAction = 'close-register';
        ctaHtml = ICONS.check + ' 完成登记';
      } else {
        ctaAction = 'open-register';
        ctaHtml = ICONS.edit + ' 开始登记';
      }
    }

    mDock.innerHTML =
      '<button class="mobile-primary-cta" data-action="' + ctaAction + '">' + ctaHtml + '</button>' +
      '<div class="md3-nav-bar">' +
        '<button class="tab-btn' + (state.mode === 'board' ? ' active' : '') + '" data-action="switch-mode" data-mode="board"><span class="tab-pill">' + ICONS.board + '</span><span>作业看板</span></button>' +
        '<button class="tab-btn' + (state.mode === 'checkin' ? ' active' : '') + '" data-action="switch-mode" data-mode="checkin"><span class="tab-pill">' + ICONS.checkin + '</span><span>缺交登记</span></button>' +
        '<button class="tab-btn' + (state.modal?.type === 'more' ? ' active' : '') + '" data-action="open-more"><span class="tab-pill">' + ICONS.more + '</span><span>更多</span></button>' +
      '</div>';

    const dark = isDark();
    dDock.innerHTML =
      '<div class="dock-group">' +
        '<div class="capsule">' +
          '<button class="date-nav-btn" data-action="date-prev" aria-label="前一天">' + ICONS.left + '</button>' +
          '<div class="date-picker-trigger" style="min-width:128px">' +
            '<div class="date-picker-label"><span class="date-rel">' + esc(info.rel) + '</span><span class="date-full">' + esc(info.md) + '</span></div>' +
            '<input class="date-input-native" type="date" value="' + esc(cur) + '" data-action="date-pick" aria-label="选择日期">' +
          '</div>' +
          '<button class="date-nav-btn" data-action="date-next" aria-label="后一天">' + ICONS.right + '</button>' +
        '</div>' +
        '<div class="capsule">' +
          '<button class="mode-pill' + (state.mode === 'board' ? ' active' : '') + '" data-action="switch-mode" data-mode="board">' + ICONS.board + ' 看板</button>' +
          '<button class="mode-pill' + (state.mode === 'checkin' ? ' active' : '') + '" data-action="switch-mode" data-mode="checkin">' + ICONS.checkin + ' 登记</button>' +
        '</div>' +
      '</div>' +
      '<div class="dock-group">' +
        '<div class="capsule">' +
          '<button class="dock-tool" data-action="toggle-theme">' + (dark ? ICONS.sun : ICONS.moon) + (dark ? ' 浅色' : ' 深色') + '</button>' +
          '<button class="dock-tool" data-action="' + (state.mode === 'board' ? 'copy-board' : 'copy-checkin') + '">' + ICONS.copy + ' 复制汇总</button>' +
          (editable ? '<button class="dock-tool" data-action="open-seats">' + ICONS.seats + ' 座位设置</button>' : '') +
          (isAuthenticated() ? '<button class="dock-tool" data-action="lock-edit">' + ICONS.lock + ' 退出授权</button>' : '') +
        '</div>' +
        '<button class="dock-cta" data-action="' + ctaAction + '">' + ctaHtml + '</button>' +
      '</div>';
  }

  function renderModal() {
    const root = document.getElementById('modal-root');
    if (!state.modal) { root.innerHTML = ''; return; }
    const m = state.modal;

    if (m.type === 'auth') {
      root.innerHTML =
        '<div class="backdrop" data-action="close-backdrop">' +
          '<form class="sheet" id="auth-form">' +
            '<div class="sheet-handle"></div>' +
            '<div class="sheet-head">' +
              '<h3 class="sheet-title">输入班级只读码或编辑码</h3>' +
              '<button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">' + ICONS.close + '</button>' +
            '</div>' +
            '<p class="state-desc" style="text-align:left;margin-bottom:14px">只读码可查看本班完整历史与缺交登记；编辑码可同时添加/修改作业与登记缺交。解锁后本设备将记住授权（30 天免重复输入），可随时退出授权或在后台重置。</p>' +
            '<div class="field">' +
              '<label class="field-label" for="auth-code-input">' + (state.activeClass ? esc(state.activeClass.name) + ' 班级码' : '班级只读码 / 编辑码') + '</label>' +
              '<input class="input" id="auth-code-input" type="password" autocomplete="off" placeholder="输入 6-32 位只读码或编辑码" value="' + esc(m.value || '') + '" required autofocus>' +
              (m.error ? '<div class="error-msg">' + esc(m.error) + '</div>' : '') +
            '</div>' +
            '<div class="sheet-actions">' +
              '<button type="button" class="btn btn-ghost" data-action="close-modal">取消</button>' +
              '<button type="submit" class="btn btn-primary">' + ICONS.unlock + ' 确认解锁</button>' +
            '</div>' +
          '</form>' +
        '</div>';
      setTimeout(() => document.getElementById('auth-code-input')?.focus(), 30);
      return;
    }

    if (m.type === 'homework') {
      const subjects = getSubjects().filter((s) => !s.archived || s.id === m.subjectId);
      const curSub = subjects.find((s) => s.id === m.subjectId) || subjects[0];
      root.innerHTML =
        '<div class="backdrop" data-action="close-backdrop">' +
          '<form class="sheet" id="hw-form">' +
            '<div class="sheet-handle"></div>' +
            '<div class="sheet-head">' +
              '<h3 class="sheet-title">' + (m.editId ? '编辑作业' : '添加作业') + '（' + esc(describeDate(state.boardDate).md) + '）</h3>' +
              '<button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">' + ICONS.close + '</button>' +
            '</div>' +
            '<div class="field"><span class="field-label">学科</span><div class="chip-wrap">' +
              subjects.map((s) => '<button type="button" class="opt-chip' + (s.id === curSub.id ? ' selected' : '') + '" data-action="hw-pick-subject" data-subject="' + esc(s.id) + '">' + esc(s.name) + '</button>').join('') +
            '</div></div>' +
            '<div class="field"><label class="field-label" for="hw-book">练习册 / 作业类型</label><div class="chip-wrap" style="margin-bottom:8px">' +
              curSub.books.map((b) => '<button type="button" class="opt-chip' + (m.book === b ? ' selected' : '') + '" data-action="hw-pick-book" data-book="' + esc(b) + '">' + esc(b) + '</button>').join('') +
            '</div><input class="input" id="hw-book" placeholder="输入练习册名称或任务类型" value="' + esc(m.book || '') + '" required></div>' +
            '<div class="field"><label class="field-label" for="hw-detail">页码 / 具体要求</label><input class="input" id="hw-detail" placeholder="例如：P16-17、全册复习" value="' + esc(m.detail || '') + '"></div>' +
            '<div class="field"><span class="field-label">提交时间</span><div class="chip-wrap">' +
              DUE_OPTIONS.map((d) => '<button type="button" class="opt-chip' + ((m.due || '') === d ? ' selected' : '') + '" data-action="hw-pick-due" data-due="' + esc(d) + '">' + esc(d || '不指定') + '</button>').join('') +
            '</div></div>' +
            '<div class="field"><label class="field-label" for="hw-note">备注（选填）</label><textarea class="textarea" id="hw-note" placeholder="选填补充说明">' + esc(m.note || '') + '</textarea></div>' +
            '<div class="sheet-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + ICONS.check + ' 保存作业</button></div>' +
          '</form>' +
        '</div>';
      return;
    }

    if (m.type === 'seats') {
      const chk = getCheckinModel();
      root.innerHTML =
        '<div class="backdrop" data-action="close-backdrop">' +
          '<form class="sheet" id="seats-form">' +
            '<div class="sheet-handle"></div>' +
            '<div class="sheet-head"><h3 class="sheet-title">班级座位号设置</h3><button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">' + ICONS.close + '</button></div>' +
            '<div class="field"><label class="field-label" for="seat-count">全班总座号数（1 ~ 200）</label><input class="input" id="seat-count" type="number" min="1" max="200" value="' + esc(chk.seatCount) + '" required></div>' +
            '<div class="field"><label class="field-label" for="seat-excluded">排除的座号（逗号或空格分隔）</label><input class="input" id="seat-excluded" placeholder="例如：12, 30" value="' + esc(chk.excludedSeats.join(', ')) + '"></div>' +
            '<div class="sheet-actions"><button type="button" class="btn btn-ghost" data-action="close-modal">取消</button><button type="submit" class="btn btn-primary">' + ICONS.check + ' 保存设置</button></div>' +
          '</form>' +
        '</div>';
      return;
    }

    if (m.type === 'more') {
      const dark = isDark();
      const desktopHref = state.activeClass ? mount + '/c/' + encodeURIComponent(state.activeClass.slug) + '?desktop=1' : mount + '/?desktop=1';
      root.innerHTML =
        '<div class="backdrop" data-action="close-backdrop">' +
          '<div class="sheet">' +
            '<div class="sheet-handle"></div>' +
            '<div class="sheet-head"><h3 class="sheet-title">更多操作</h3><button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">' + ICONS.close + '</button></div>' +
            '<div style="display:flex;flex-direction:column;gap:10px">' +
              '<button class="btn btn-ghost" style="justify-content:flex-start" data-action="' + (state.mode === 'board' ? 'copy-board' : 'copy-checkin') + '">' + ICONS.copy + ' 复制当日' + (state.mode === 'board' ? '作业文本' : '缺交汇总') + '</button>' +
              '<button class="btn btn-ghost" style="justify-content:flex-start" data-action="toggle-theme">' + (dark ? ICONS.sun : ICONS.moon) + (dark ? ' 切换到浅色模式' : ' 切换到深色模式') + '</button>' +
              '<a class="btn btn-ghost" style="justify-content:flex-start;text-decoration:none" href="' + esc(desktopHref) + '">' + ICONS.desktop + ' 切换到桌面大屏看板</a>' +
              (canEdit()
                ? '<button class="btn btn-ghost" style="justify-content:flex-start" data-action="open-seats">' + ICONS.seats + ' 班级座位号设置</button>'
                : '') +
              (isAuthenticated()
                ? '<button class="btn btn-danger" style="justify-content:flex-start" data-action="lock-edit">' + ICONS.lock + ' 退出班级授权</button>'
                : '<button class="btn btn-tonal" style="justify-content:flex-start" data-action="open-auth">' + ICONS.unlock + ' 输入班级只读码 / 编辑码</button>') +
            '</div>' +
            '<div class="agpl-foot">作业帖服务端 · AGPL-3.0 · <a href="https://github.com/cyychenyiyicyy/zuoyetie-server" target="_blank" rel="noopener">获取源码</a></div>' +
          '</div>' +
        '</div>';
    }
  }

  function render() {
    renderTopbar();
    renderDocks();
    const app = document.getElementById('app');

    if (state.lockedOnly && !state.board) {
      app.innerHTML =
        '<div class="state-card">' +
          '<div class="state-icon">' + ICONS.lock + '</div>' +
          '<h2 class="state-title">请输入班级授权码</h2>' +
          '<p class="state-desc">当前班级受隐私保护，输入本班只读码即可查看作业与缺交登记，输入编辑码可在线编辑。</p>' +
          '<button class="btn btn-primary" data-action="open-auth">' + ICONS.unlock + ' 输入班级码解锁</button>' +
        '</div>';
    } else if (!state.board) {
      app.innerHTML =
        '<div class="state-card">' +
          '<div class="state-icon">' + ICONS.board + '</div>' +
          '<h2 class="state-title">' + (state.syncStatus === 'offline' ? '无法连接作业帖服务器' : '正在同步班级作业…') + '</h2>' +
          '<p class="state-desc">' + (state.syncStatus === 'offline' ? '请检查校园网络连接或服务器状态后重试。' : '正在获取作业。') + '</p>' +
          (state.syncStatus === 'offline' ? '<button class="btn btn-primary" data-action="retry-load">重新连接</button>' : '') +
        '</div>';
    } else if (state.mode === 'board') {
      app.innerHTML = renderBoardMode();
    } else {
      app.innerHTML = (state.checkinEditing && canEdit()) ? renderCheckinRegister() : renderCheckinOverview();
    }

    renderModal();
  }

  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const act = btn.dataset.action;

    if (act === 'toggle-theme') {
      if (state.modal?.type === 'more') state.modal = null;
      toggleTheme();
    } else if (act === 'retry-load') {
      loadInitial();
    } else if (act === 'date-prev') {
      setActiveDate(shiftDateKey(activeDate(), -1));
    } else if (act === 'date-next') {
      setActiveDate(shiftDateKey(activeDate(), 1));
    } else if (act === 'date-quick') {
      setActiveDate(state.mode === 'board' ? todayKey() : defaultCheckinDateKey());
    } else if (act === 'switch-mode') {
      const nextMode = btn.dataset.mode;
      if (nextMode !== state.mode) {
        state.mode = nextMode;
        state.checkinEditing = false;
        state.subjectFilter = 'all';
        render();
      }
    } else if (act === 'filter-subject') {
      state.subjectFilter = btn.dataset.subject || 'all';
      render();
    } else if (act === 'copy-board') {
      if (state.modal?.type === 'more') state.modal = null;
      renderModal();
      copyText(buildBoardSummaryText(state.boardDate), '已复制当日作业');
    } else if (act === 'copy-checkin') {
      if (state.modal?.type === 'more') state.modal = null;
      renderModal();
      copyText(buildCheckinSummaryText(state.checkinDate), '已复制缺交汇总');
    } else if (act === 'open-auth') {
      state.modal = { type: 'auth', value: '', error: '' };
      renderModal();
    } else if (act === 'lock-edit') {
      lockEditMode();
    } else if (act === 'open-more') {
      state.modal = { type: 'more' };
      renderModal();
    } else if (act === 'open-seats') {
      state.modal = { type: 'seats' };
      renderModal();
    } else if (act === 'close-backdrop') {
      if (ev.target === btn) { state.modal = null; renderModal(); }
    } else if (act === 'close-modal') {
      state.modal = null;
      renderModal();
    } else if (act === 'jump-checkin') {
      state.mode = 'checkin';
      state.checkinDate = btn.dataset.date || state.boardDate;
      state.checkinDateTouched = true;
      state.checkinTarget = btn.dataset.item || '__leave__';
      state.checkinEditing = false;
      render();
    } else if (act === 'open-register') {
      if (!canEdit()) { state.modal = { type: 'auth', value: '', error: '' }; renderModal(); return; }
      state.checkinEditing = true;
      if (btn.dataset.target) state.checkinTarget = btn.dataset.target;
      render();
    } else if (act === 'close-register') {
      state.checkinEditing = false;
      render();
    } else if (act === 'select-target') {
      state.checkinTarget = btn.dataset.target || '__leave__';
      render();
    } else if (act === 'open-add-hw') {
      if (!canEdit()) { state.modal = { type: 'auth', value: '', error: '' }; renderModal(); return; }
      const subId = btn.dataset.subject || (state.subjectFilter !== 'all' ? state.subjectFilter : 'chinese');
      state.modal = { type: 'homework', subjectId: subId, book: '', detail: '', due: '', note: '', editId: null };
      renderModal();
    } else if (act === 'open-edit-hw') {
      if (!canEdit()) return;
      const subId = btn.dataset.subject;
      const id = btn.dataset.id;
      const found = (getDayMap(state.boardDate)[subId] || []).find((it) => it.id === id);
      if (!found) return;
      state.modal = {
        type: 'homework',
        subjectId: subId,
        origSubjectId: subId,
        editId: id,
        book: found.book || '',
        detail: found.detail || '',
        due: found.due || '',
        note: found.note || '',
      };
      renderModal();
    } else if (act === 'delete-hw') {
      if (!window.confirm('确定删除这项作业及对应缺交记录吗？')) return;
      const subId = btn.dataset.subject;
      const id = btn.dataset.id;
      const dateKey = state.boardDate;
      await mutateBoard((b) => {
        const day = b.days[dateKey];
        if (!day || !Array.isArray(day[subId])) return;
        day[subId] = day[subId].filter((it) => it.id !== id);
        const rec = b.checkin?.days?.[dateKey];
        if (rec?.missing) delete rec.missing[id];
        if (Array.isArray(rec?.registered)) rec.registered = rec.registered.filter(x=>x!==id);
        if (day[subId].length === 0) delete day[subId];
        if (Object.keys(day).length === 0) delete b.days[dateKey];
      }, '已删除作业');
    } else if (act === 'hw-pick-subject') {
      if (!state.modal) return;
      state.modal.subjectId = btn.dataset.subject;
      state.modal.book = document.getElementById('hw-book')?.value || state.modal.book;
      state.modal.detail = document.getElementById('hw-detail')?.value || state.modal.detail;
      state.modal.note = document.getElementById('hw-note')?.value || state.modal.note;
      renderModal();
    } else if (act === 'hw-pick-book') {
      if (!state.modal) return;
      state.modal.book = btn.dataset.book;
      state.modal.detail = document.getElementById('hw-detail')?.value || state.modal.detail;
      state.modal.note = document.getElementById('hw-note')?.value || state.modal.note;
      renderModal();
    } else if (act === 'hw-pick-due') {
      if (!state.modal) return;
      state.modal.due = btn.dataset.due;
      state.modal.book = document.getElementById('hw-book')?.value || state.modal.book;
      state.modal.detail = document.getElementById('hw-detail')?.value || state.modal.detail;
      state.modal.note = document.getElementById('hw-note')?.value || state.modal.note;
      renderModal();
    } else if (act === 'toggle-seat') {
      const seat = Number(btn.dataset.seat);
      const dateKey = state.checkinDate;
      const isLeave = state.checkinTarget === '__leave__';
      const chk = getDayCheckin(dateKey);
      if (!isLeave && chk.leaveSet.has(seat)) {
        showToast(seat + '号已标记请假，可在「请假人员登记」调整');
        return;
      }
      const target = state.checkinTarget;
      await mutateBoard((b) => {
        if (!b.checkin) b.checkin = { seatCount: 50, excludedSeats: [], days: {} };
        if (!b.checkin.days[dateKey]) b.checkin.days[dateKey] = { leaveSeats: [], missing: {}, registered: [] };
        const rec = b.checkin.days[dateKey];
        if (!Array.isArray(rec.registered)) rec.registered = [];
        if (isLeave) {
          const set = new Set(rec.leaveSeats || []);
          if (set.has(seat)) set.delete(seat);
          else {
            set.add(seat);
            for (const k of Object.keys(rec.missing || {})) {
              rec.missing[k] = (rec.missing[k] || []).filter((s) => s !== seat);
            }
          }
          rec.leaveSeats = [...set].sort((a, b2) => a - b2);
        } else {
          if (!rec.registered.includes(target)) rec.registered.push(target);
          const set = new Set(rec.missing[target] || []);
          if (set.has(seat)) set.delete(seat);
          else set.add(seat);
          rec.missing[target] = [...set].sort((a, b2) => a - b2);
        }
      });
    } else if (act === 'clear-target') {
      const dateKey = state.checkinDate;
      const isLeave = state.checkinTarget === '__leave__';
      const target = state.checkinTarget;
      await mutateBoard((b) => {
        if (!b.checkin) b.checkin = { seatCount: 50, excludedSeats: [], days: {} };
        if (!b.checkin.days[dateKey]) b.checkin.days[dateKey] = { leaveSeats: [], missing: {}, registered: [] };
        const rec = b.checkin.days[dateKey];
        if (!Array.isArray(rec.registered)) rec.registered = [];
        if (isLeave) {
          rec.leaveSeats = [];
        } else {
          if (!rec.registered.includes(target)) rec.registered.push(target);
          delete rec.missing[target];
        }
      }, isLeave ? '已清空请假名单' : '已登记为全员交齐');
    }
  });

  document.addEventListener('change', (ev) => {
    const target = ev.target;
    if (target?.id === 'mobile-class-select') {
      const picked = state.classes.find((c) => c.id === target.value);
      if (picked) {
        clearSession();
        state.activeClass = picked;
        const saved = findSavedSession(picked.id) || findSavedSession(picked.slug);
        if (saved?.token) state.sessionToken = saved.token;
        state.lockedOnly = !picked.publicRead && !state.sessionToken;
        render();
        state.checkinDateTouched = false;
        history.replaceState(null, '', mount + '/m/?class=' + encodeURIComponent(picked.slug));
        refreshActiveBoard();
      }
    } else if (target?.dataset?.action === 'date-pick' && target.value) {
      setActiveDate(target.value);
    }
  });

  document.addEventListener('submit', async (ev) => {
    const form = ev.target;
    if (!form) return;
    if (form.id === 'auth-form') {
      ev.preventDefault();
      const code = document.getElementById('auth-code-input')?.value || '';
      const res = await unlockWithCode(code);
      if (!res.ok && state.modal) {
        state.modal.value = code;
        state.modal.error = res.message;
        renderModal();
      }
    } else if (form.id === 'hw-form') {
      ev.preventDefault();
      const m = state.modal;
      if (!m) return;
      const book = (document.getElementById('hw-book')?.value || '').trim();
      const detail = (document.getElementById('hw-detail')?.value || '').trim();
      const note = (document.getElementById('hw-note')?.value || '').trim();
      if (!book) { showToast('请填写练习册或作业类型'); return; }
      const dateKey = state.boardDate;
      const subjectId = m.subjectId;
      const origSubjectId = m.origSubjectId || subjectId;
      const editId = m.editId;
      const due = m.due || '';
      const ok = await mutateBoard((b) => {
        if (!b.days[dateKey]) b.days[dateKey] = {};
        if (editId) {
          const origList = b.days[dateKey][origSubjectId] || [];
          const old = origList.find((it) => it.id === editId);
          b.days[dateKey][origSubjectId] = origList.filter((it) => it.id !== editId);
          if (b.days[dateKey][origSubjectId].length === 0) delete b.days[dateKey][origSubjectId];
          const nextItem = {
            ...old, id: editId,
            book,
            detail,
            due,
            note,
            ...(old?.lessonTitle ? { lessonTitle: old.lessonTitle } : {}),
            ts: old?.ts || Date.now(),
            ...(old?.manual ? { manual: true } : {}),
            ...(old?.source ? { source: old.source } : {}),
          };
          if (!b.days[dateKey][subjectId]) b.days[dateKey][subjectId] = [];
          const index = origList.findIndex(it=>it.id===editId);
          if (origSubjectId === subjectId && index >= 0) b.days[dateKey][subjectId].splice(index,0,nextItem);
          else b.days[dateKey][subjectId].push(nextItem);
        } else {
          if (!b.days[dateKey][subjectId]) b.days[dateKey][subjectId] = [];
          b.days[dateKey][subjectId].push({ id: makeItemId(), book, detail, due, note, ts: Date.now(), manual: true });
        }
      }, editId ? '已更新作业' : '已添加作业');
      if (ok) { state.modal = null; renderModal(); }
    } else if (form.id === 'seats-form') {
      ev.preventDefault();
      const count = Math.max(1, Math.min(200, parseInt(document.getElementById('seat-count')?.value || '50', 10) || 50));
      const rawEx = (document.getElementById('seat-excluded')?.value || '').trim();
      const excluded = [...new Set(
        rawEx.split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= count)
      )].sort((a, b) => a - b);
      const ok = await mutateBoard((b) => {
        if (!b.checkin) b.checkin = { seatCount: count, excludedSeats: excluded, days: {} };
        else { b.checkin.seatCount = count; b.checkin.excludedSeats = excluded; }
      }, '已保存班级座位设置');
      if (ok) { state.modal = null; renderModal(); }
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.modal) { state.modal = null; renderModal(); }
  });

  // M9: Automatic midnight rollover so morning views never get stuck on yesterday!
  setInterval(() => {
    const nowDay = todayKey();
    if (nowDay !== state.lastTodayKey) {
      if (state.boardDate === state.lastTodayKey) state.boardDate = nowDay;
      if (!state.checkinDateTouched) state.checkinDate = defaultCheckinDateKey();
      state.lastTodayKey = nowDay;
      render();
    }
  }, 30000);

  window.addEventListener('beforeunload', closeSse);

  render();
  loadInitial();
})();
