const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
  classes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5"/></svg>',
  devices: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  policy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
  announce: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  popup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  plugins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/></svg>',
  updates: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>',
  system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

const NAV_ITEMS = [
  { group: '总览' },
  { id: 'dashboard', label: '仪表盘', icon: 'dashboard' },
  { id: 'classes', label: '班级管理', icon: 'classes' },
  { id: 'devices', label: '设备与绑定', icon: 'devices', badgeKey: 'pendingPairings' },
  { group: '集控下发' },
  { id: 'policies', label: '集控策略中心', icon: 'policy' },
  { id: 'announcements', label: '顶部滚动公告', icon: 'announce' },
  { id: 'commands', label: '远程弹窗与指令', icon: 'popup' },
  { id: 'plugins', label: '远程插件管理', icon: 'plugins' },
  { group: '运维与服务' },
  { id: 'updates', label: '强制更新与包缓存', icon: 'updates' },
  { id: 'ai', label: 'AI 集中代理', icon: 'ai' },
  { id: 'system', label: '系统与审计', icon: 'system' },
];

const state = {
  theme: localStorage.getItem('zyt_admin_theme') || 'light',
  status: null,
  tab: location.hash.replace('#', '') || 'dashboard',
  drawerOpen: false,
  dashboard: null,
  classes: [],
  devices: [],
  pairings: [],
  invites: [],
  policyScope: 'global',
  policyTargetId: '',
  policyData: null,
  announcements: [],
  commands: [],
  plugins: [],
  updatesData: null,
  aiConfig: null,
  aiStats: null,
  orgConfig: null,
  audits: [],
};

document.documentElement.dataset.theme = state.theme;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fmtBytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function toast(msg, isError = false) {
  const root = document.getElementById('snackbar-root');
  const el = document.createElement('div');
  el.className = `snackbar ${isError ? 'error' : ''}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function copyText(text, label = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
  } catch {
    prompt('请手动复制：', text);
  }
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  let body = opts.body;
  if (body && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(path, { ...opts, headers, body, credentials: 'same-origin' });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) {
    if (res.status === 401 && state.status?.authenticated) {
      state.status.authenticated = false;
      render();
    }
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function openModal(title, bodyHtml, { wide = false, onMount } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-scrim" id="modal-scrim">
      <div class="modal-dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="modal-title">
          <span>${esc(title)}</span>
          <button class="btn icon-btn" id="modal-close-btn" title="关闭">✕</button>
        </div>
        <div id="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('modal-close-btn').onclick = close;
  document.getElementById('modal-scrim').onclick = (e) => { if (e.target.id === 'modal-scrim') close(); };
  if (onMount) onMount(close);
  return close;
}

async function loadTabData(tab = state.tab) {
  try {
    if (tab === 'dashboard') {
      state.dashboard = await api('/api/v1/admin/dashboard');
    } else if (tab === 'classes') {
      state.classes = await api('/api/v1/admin/classes');
    } else if (tab === 'devices') {
      const [classes, devices, pairings, invites] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/pairings'),
        api('/api/v1/admin/invites'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.pairings = pairings;
      state.invites = invites;
    } else if (tab === 'policies') {
      state.classes = await api('/api/v1/admin/classes');
      const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
      state.policyData = await api(`/api/v1/admin/policies?${qs}`);
    } else if (tab === 'announcements') {
      const [classes, announcements] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/announcements'),
      ]);
      state.classes = classes;
      state.announcements = announcements;
    } else if (tab === 'commands') {
      const [classes, devices, commands] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/commands'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.commands = commands;
    } else if (tab === 'plugins') {
      const [classes, plugins] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/plugins'),
      ]);
      state.classes = classes;
      state.plugins = plugins;
    } else if (tab === 'updates') {
      const [classes, updatesData] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/updates/policy'),
      ]);
      state.classes = classes;
      state.updatesData = updatesData;
    } else if (tab === 'ai') {
      const [aiConfig, aiStats] = await Promise.all([
        api('/api/v1/admin/ai/config'),
        api('/api/v1/admin/ai/stats?days=7'),
      ]);
      state.aiConfig = aiConfig;
      state.aiStats = aiStats;
    } else if (tab === 'system') {
      const [orgConfig, audits] = await Promise.all([
        api('/api/v1/admin/org'),
        api('/api/v1/admin/audit?limit=80'),
      ]);
      state.orgConfig = orgConfig;
      state.audits = audits;
    }
  } catch (err) {
    toast(err.message, true);
  }
  render();
}

function renderSetupWizard() {
  return `
    <div class="center-shell">
      <div class="auth-card setup-card">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:20px">
          <div class="brand-mark lg">
            <svg viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="currentColor" opacity="0.14"/><path d="M9 10.5h14M9 16h10M9 21.5h7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="22.5" cy="21" r="3.5" fill="currentColor"/></svg>
          </div>
          <div>
            <h1 style="margin:0;font-size:22px;font-weight:800">部署初始化 · 作业帖集控中心</h1>
            <div class="muted" style="font-size:13px">配置学校或服务名称、管理员账号与首批班级，部署完成即可接入全校教室大屏</div>
          </div>
        </div>
        <form id="setup-form">
          <div class="form-row">
            <div class="field">
              <label>学校名称 / 服务名称 *</label>
              <input type="text" name="orgName" required placeholder="例如：厦门第一中学 作业帖集控" />
              <span class="hint">教室电脑连接集控后将自动显示此名称</span>
            </div>
            <div class="field">
              <label>服务副标题</label>
              <input type="text" name="orgSubtitle" value="智慧教室每日作业集控平台" />
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>管理员账号 *</label>
              <input type="text" name="username" required value="admin" />
            </div>
            <div class="field">
              <label>管理员密码（至少 6 位）*</label>
              <input type="password" name="password" required minlength="6" placeholder="请设置强密码" />
            </div>
          </div>
          <div class="field">
            <label>快速创建首批班级（每行一个，可稍后继续增改）</label>
            <textarea name="classes" rows="4" placeholder="高一(1)班&#10;高一(2)班&#10;高一(3)班">高一(1)班
高一(2)班
高一(3)班</textarea>
          </div>
          <div class="switch-row">
            <div>
              <div class="switch-title">允许教室端 6 位配对码审批加入</div>
              <div class="switch-sub">推荐开启：教室大屏生成短配对码，管理员后台点选班级一键批准</div>
            </div>
            <label class="md-switch"><input type="checkbox" name="allowPairingCode" checked /><span class="md-switch-track"></span></label>
          </div>
          <div class="switch-row">
            <div>
              <div class="switch-title">默认开启网页版公开只读看板</div>
              <div class="switch-sub">家长和学生可直接打开网页查看各班今日作业</div>
            </div>
            <label class="md-switch"><input type="checkbox" name="publicWebBoard" checked /><span class="md-switch-track"></span></label>
          </div>
          <div style="margin-top:20px;display:flex;justify-content:flex-end">
            <button type="submit" class="btn filled">完成初始化并进入管理后台</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderLogin() {
  return `
    <div class="center-shell">
      <div class="auth-card">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:22px">
          <div class="brand-mark lg">
            <svg viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="currentColor" opacity="0.14"/><path d="M9 10.5h14M9 16h10M9 21.5h7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="22.5" cy="21" r="3.5" fill="currentColor"/></svg>
          </div>
          <div>
            <h1 style="margin:0;font-size:21px;font-weight:800">${esc(state.status.orgName || '作业帖集控中心')}</h1>
            <div class="muted" style="font-size:13px">${esc(state.status.orgSubtitle || '管理员登录')}</div>
          </div>
        </div>
        <form id="login-form">
          <div class="field">
            <label>管理员账号</label>
            <input type="text" name="username" required value="admin" autocomplete="username" />
          </div>
          <div class="field">
            <label>密码</label>
            <input type="password" name="password" required autocomplete="current-password" autofocus />
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-top:20px">
            <a href="/" class="btn text">返回网页版作业帖</a>
            <button type="submit" class="btn filled">登录管理后台</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderDashboard() {
  const d = state.dashboard;
  if (!d) return '<div class="card">加载中…</div>';
  const m = d.metrics;
  const updModeMap = { off: '未强制', latest: '强制最新正式版', pinned: `强制指定 v${d.updatePolicy.targetVersion || '?'}` };
  return `
    ${m.pendingPairings > 0 ? `
      <div class="card hero" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
        <div>
          <div style="font-weight:800;font-size:16px">有 ${m.pendingPairings} 台教室设备正在等待配对审批</div>
          <div class="muted" style="font-size:13px">前往「设备与绑定」核对 6 位配对码并分配班级即可秒连</div>
        </div>
        <button class="btn filled" data-nav="devices">立即审批设备</button>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon">${ICONS.devices}</div><div class="kpi-label">在线教室设备</div></div>
        <div class="kpi-value tabular">${m.onlineDevices} <span style="font-size:16px;font-weight:600" class="muted">/ ${m.totalDevices}</span></div>
        <div class="kpi-hint">实时 SSE 长连接在线监控</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon secondary">${ICONS.classes}</div><div class="kpi-label">活跃班级 / 今日作业</div></div>
        <div class="kpi-value tabular">${m.totalClasses} <span style="font-size:16px;font-weight:600" class="muted">班 · ${m.todayHomeworkTotal} 条</span></div>
        <div class="kpi-hint">全校班级作业统一同步托管</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon tertiary">${ICONS.updates}</div><div class="kpi-label">强制更新与本地镜像</div></div>
        <div class="kpi-value" style="font-size:20px;margin-top:4px">${esc(updModeMap[d.updatePolicy.mode] || '未强制')}</div>
        <div class="kpi-hint">已缓存 ${m.cachedPackages} 个安装包（${fmtBytes(m.cachedPackageBytes)}）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon warning">${ICONS.plugins}</div><div class="kpi-label">托管插件 / 生效公告</div></div>
        <div class="kpi-value tabular">${m.hostedPlugins} <span style="font-size:16px;font-weight:600" class="muted">插件 · ${m.activeAnnouncements} 公告</span></div>
        <div class="kpi-hint">策略变更毫秒级直推大屏</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">快捷集控操作</h3>
          <div class="card-sub">一键管理全校班级、发送紧急广播或推送插件更新</div>
        </div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn filled" data-nav="commands">${ICONS.popup} 发送全校弹窗</button>
        <button class="btn tonal" data-nav="announcements">${ICONS.announce} 发布滚动公告</button>
        <button class="btn tonal" data-nav="classes">${ICONS.classes} 创建新班级</button>
        <button class="btn outlined" data-nav="updates">${ICONS.updates} 同步安装包到本机</button>
        <button class="btn outlined" data-nav="policies">${ICONS.policy} 编辑全校集控策略</button>
        <a class="btn outlined" href="/" target="_blank">${ICONS.external} 打开 MD3 网页版看板</a>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">各班级运行态势</h3><div class="card-sub">实时作业数量与在线终端统计</div></div>
          <button class="btn text sm" data-nav="classes">管理全部 →</button>
        </div>
        ${d.classSummaries.length === 0
          ? '<div class="empty-state">暂未创建班级，请先创建班级以供教室设备绑定</div>'
          : `<div class="table-wrap"><table class="md-table">
              <thead><tr><th>班级</th><th>今日作业</th><th>在线设备</th><th>网页看板</th></tr></thead>
              <tbody>
                ${d.classSummaries.map((c) => `
                  <tr>
                    <td><strong>${esc(c.name)}</strong> ${c.grade ? `<span class="chip">${esc(c.grade)}</span>` : ''}</td>
                    <td class="tabular">${c.todayCount} 项</td>
                    <td class="tabular"><span class="dot ${c.onlineDevices > 0 ? 'online' : 'offline'}"></span> ${c.onlineDevices}/${c.totalDevices}</td>
                    <td><a class="btn text sm" href="/c/${encodeURIComponent(c.slug)}" target="_blank">查看</a></td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div><h3 class="card-title">客户端版本分布与最近审计</h3><div class="card-sub">追踪旧版本终端与管理员操作记录</div></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">
          ${Object.keys(d.versionDistribution).length === 0
            ? '<span class="muted">暂无已注册设备</span>'
            : Object.entries(d.versionDistribution).map(([v, cnt]) => `<span class="chip primary">v${esc(v)} · ${cnt} 台</span>`).join('')
          }
        </div>
        <div class="table-wrap"><table class="md-table">
          <thead><tr><th>时间</th><th>操作者</th><th>动作</th></tr></thead>
          <tbody>
            ${d.recentAudits.slice(0, 8).map((a) => `
              <tr>
                <td class="muted tabular" style="font-size:12px">${fmtTime(a.createdAt)}</td>
                <td>${esc(a.actor)}</td>
                <td><span class="mono">${esc(a.action)}</span> <span class="muted">${esc(a.target)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>
      </div>
    </div>
  `;
}

function renderClasses() {
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">班级列表（共 ${state.classes.length} 个）</h3>
          <div class="card-sub">教室电脑接入集控时需要选择所属班级；每个班级拥有独立作业看板与 6 位快捷加入码</div>
        </div>
        <button class="btn filled" id="btn-new-class">${ICONS.plus} 新建班级</button>
      </div>
      ${state.classes.length === 0
        ? '<div class="empty-state">还没有任何班级，点击右上角「新建班级」开始配置</div>'
        : `<div class="grid-3">
          ${state.classes.map((c) => `
            <div class="card tonal" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                <div>
                  <div style="font-size:16px;font-weight:800">${esc(c.name)}</div>
                  <div class="muted" style="font-size:12px">${esc(c.grade || '未分年级')} · 路径 /c/${esc(c.slug)}</div>
                </div>
                <span class="chip ${c.publicRead ? 'primary' : 'warning'}">${c.publicRead ? '公开只读' : '需授权查看'}</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <span class="chip secondary tabular">设备 ${c.deviceCount} 台</span>
                <span class="chip tertiary tabular">今日作业 ${c.todayCount} 项</span>
                <span class="chip mono">加入码 ${esc(c.joinCode)}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:6px">
                <a class="btn tonal sm" href="/c/${encodeURIComponent(c.slug)}" target="_blank">${ICONS.external} 网页看板</a>
                <button class="btn outlined sm" data-edit-class="${esc(c.id)}">编辑</button>
                <button class="btn outlined sm" data-rotate-code="${esc(c.id)}">换加入码</button>
                <button class="btn text sm" style="color:var(--md-error)" data-del-class="${esc(c.id)}">归档</button>
              </div>
            </div>
          `).join('')}
        </div>`
      }
    </div>
  `;
}

function renderDevices() {
  const pending = state.pairings.filter((p) => p.status === 'pending');
  return `
    <div class="card hero">
      <div class="card-head">
        <div>
          <h3 class="card-title">待审批的 6 位配对码请求（${pending.length}）</h3>
          <div class="card-sub">教室电脑无需输入任何密码，打开「设置 → 集控中心 → 配对码加入」获取 6 位短码后，在此选择班级一键批准</div>
        </div>
        <button class="btn outlined sm" id="btn-refresh-devices">${ICONS.refresh} 刷新队列</button>
      </div>
      ${pending.length === 0
        ? '<div class="muted" style="padding:8px 0">当前没有等待审批的设备。你也可以在下方生成「一键接入邀请串」批量部署。</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>配对码</th><th>设备信息</th><th>来源 IP / 版本</th><th>分配班级</th><th>操作</th></tr></thead>
          <tbody>
            ${pending.map((p) => `
              <tr>
                <td><span class="pair-code">${esc(p.displayCode)}</span></td>
                <td><strong>${esc(p.deviceName)}</strong><div class="muted" style="font-size:12px">${esc(p.platform || 'Desktop')} ${esc(p.osVersion || '')}</div></td>
                <td class="mono">${esc(p.ip)}<div class="muted">v${esc(p.appVersion || '?')}</div></td>
                <td>
                  <select id="pair-cls-${esc(p.id)}" style="min-width:160px">
                    ${state.classes.map((c) => `<option value="${esc(c.id)}" ${p.preferredClassId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                  </select>
                </td>
                <td style="white-space:nowrap">
                  <button class="btn filled sm" data-approve-pair="${esc(p.id)}">批准加入</button>
                  <button class="btn danger sm" data-reject-pair="${esc(p.id)}">拒绝</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">一键接入邀请串 & 批量预置配置（Zero-Touch）</h3>
          <div class="card-sub">生成 ZYT1 接入串复制到教室端一键直连，或导出 enrollment.json 随安装包批量部署</div>
        </div>
        <button class="btn tonal" id="btn-new-invite">${ICONS.plus} 生成接入邀请</button>
      </div>
      ${state.invites.length === 0
        ? '<div class="muted">暂无活跃邀请码</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>备注 / 范围</th><th>邀请码</th><th>使用情况</th><th>一键接入串</th><th>操作</th></tr></thead>
          <tbody>
            ${state.invites.map((i) => `
              <tr>
                <td><strong>${esc(i.label || '接入邀请')}</strong><div class="muted" style="font-size:12px">${esc(i.className)}</div></td>
                <td class="mono">${esc(i.code)}</td>
                <td class="tabular">${i.usedCount} / ${i.maxUses || '不限'}${i.expiresAt ? `<div class="muted" style="font-size:11px">至 ${fmtTime(i.expiresAt)}</div>` : ''}</td>
                <td><button class="btn outlined sm" data-copy-bundle="${esc(i.joinBundle)}">复制 ZYT1 接入串</button></td>
                <td>
                  <button class="btn tonal sm" data-dl-prov="${esc(i.id)}">导出预置 JSON</button>
                  <button class="btn text sm" style="color:var(--md-error)" data-del-invite="${esc(i.id)}">吊销</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">已注册教室终端（${state.devices.length} 台）</h3>
          <div class="card-sub">每台终端拥有独立可吊销凭证，实时上报心跳、版本与在线状态</div>
        </div>
      </div>
      ${state.devices.length === 0
        ? '<div class="empty-state">暂无已绑定设备</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>状态</th><th>设备名称</th><th>所属班级</th><th>版本 / 系统</th><th>最近心跳</th><th>操作</th></tr></thead>
          <tbody>
            ${state.devices.map((d) => `
              <tr>
                <td><span class="chip ${d.online ? 'primary' : ''}"><span class="dot ${d.online ? 'online' : 'offline'}"></span> ${d.online ? '在线' : '离线'}</span></td>
                <td><strong>${esc(d.name)}</strong><div class="mono muted">${esc(d.ip)}</div></td>
                <td>${esc(d.className || '未分配')}</td>
                <td><span class="chip">v${esc(d.appVersion || '?')}</span> <span class="muted">${esc(d.platform || '')}</span></td>
                <td class="muted tabular" style="font-size:12px">${fmtTime(d.lastSeenAt)}</td>
                <td style="white-space:nowrap">
                  <button class="btn tonal sm" data-edit-dev="${esc(d.id)}">改绑班级</button>
                  <button class="btn outlined sm" data-sync-dev="${esc(d.id)}">推送同步</button>
                  <button class="btn danger sm" data-revoke-dev="${esc(d.id)}">吊销解绑</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>
  `;
}

function renderPolicies() {
  const pd = state.policyData;
  if (!pd) return '<div class="card">加载策略中…</div>';
  const eff = pd.effective || {};
  const isGlobal = state.policyScope === 'global';
  const sw = (name, title, sub, val) => `
    <div class="switch-row">
      <div><div class="switch-title">${title}</div><div class="switch-sub">${sub}</div></div>
      <label class="md-switch"><input type="checkbox" name="${name}" ${val ? 'checked' : ''} /><span class="md-switch-track"></span></label>
    </div>`;

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">三层集控策略下发（全局 → 班级覆盖 → 单机）</h3>
          <div class="card-sub">策略保存后通过 SSE 毫秒级推送至所有在线教室端，自动接管外观、权限、座位与安全锁</div>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <div class="segmented">
            <button type="button" class="${isGlobal ? 'active' : ''}" data-pol-scope="global">全校全局策略</button>
            <button type="button" class="${!isGlobal ? 'active' : ''}" data-pol-scope="class">按班级覆盖</button>
          </div>
          ${!isGlobal ? `
            <select id="policy-class-select" style="width:auto;min-width:170px">
              ${state.classes.map((c) => `<option value="${esc(c.id)}" ${state.policyTargetId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          ` : ''}
        </div>
      </div>

      <form id="policy-form">
        <div class="grid-2">
          <div class="card tonal">
            <h4 style="margin:0 0 12px">外观与展示管控</h4>
            <div class="form-row">
              <div class="field">
                <label>统一界面主题</label>
                <select name="theme">
                  <option value="" ${!eff.theme ? 'selected' : ''}>不强制（保持本机选择）</option>
                  <option value="light" ${eff.theme === 'light' ? 'selected' : ''}>白板（浅色 MD3）</option>
                  <option value="dark" ${eff.theme === 'dark' ? 'selected' : ''}>黑板（深色护眼）</option>
                  <option value="christmas" ${eff.theme === 'christmas' ? 'selected' : ''}>暖冬圣诞（节日主题）</option>
                </select>
              </div>
              <div class="field">
                <label>启动时窗口状态</label>
                <select name="startupWindow">
                  <option value="" ${!eff.startupWindow ? 'selected' : ''}>不强制</option>
                  <option value="normal" ${eff.startupWindow === 'normal' ? 'selected' : ''}>普通窗口</option>
                  <option value="maximized" ${eff.startupWindow === 'maximized' ? 'selected' : ''}>最大化</option>
                  <option value="fullscreen" ${eff.startupWindow === 'fullscreen' ? 'selected' : ''}>全屏展示</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label>强制字号缩放（0.80 – 1.80，留空不覆盖）</label>
                <input type="number" step="0.05" min="0.8" max="1.8" name="scale" value="${eff.scale ?? ''}" placeholder="例如 1.10" />
              </div>
              <div class="field">
                <label>顶栏自定义标语徽章</label>
                <input type="text" name="customTitleBadge" value="${esc(eff.customTitleBadge || '')}" placeholder="例如：高三冲刺 · 纪律严明" />
              </div>
            </div>
            ${sw('lockTheme', '锁定界面主题', '禁止教室端手动切换白板/黑板/节日主题', eff.lockTheme)}
            ${sw('lockScale', '锁定整屏字号缩放', '防止学生误触放大或缩小看板字号', eff.lockScale)}
            ${sw('lockStartupWindow', '锁定启动窗口状态', '统一强制保持全屏或最大化配置', eff.lockStartupWindow)}
            ${sw('allowCardStudio', '允许使用卡片工坊与贴纸', '关闭后禁止自定义卡片背景和贴纸', eff.allowCardStudio !== false)}
          </div>

          <div class="card tonal">
            <h4 style="margin:0 0 12px">功能权限与教室安全锁</h4>
            ${sw('allowAiLab', '允许开启「全天课堂 AI 识别」', '由集控 AI 代理统一提供识别能力', eff.allowAiLab !== false)}
            ${sw('allowVoiceAi', '允许长按「口述添加作业」', '控制语音转文字与 AI 拆解作业开关', eff.allowVoiceAi !== false)}
            ${sw('lockSubjects', '锁定科目与作业本设置', '禁止修改、删除或新增自定义科目', eff.lockSubjects)}
            ${sw('allowClearDay', '允许一键清空当日作业', '关闭可防学生恶作剧误清空作业墙', eff.allowClearDay !== false)}
            ${sw('allowWipeData', '允许「抹掉全部本地数据」', '强烈建议关闭以防数据丢失', eff.allowWipeData)}
            ${sw('allowMiniMode', '允许切换置顶紧凑小窗', '允许讲课期间收起到课件角落', eff.allowMiniMode !== false)}
            ${sw('allowLocalPlugins', '允许本地手动导入/卸载插件', '关闭后仅运行集控托管插件', eff.allowLocalPlugins !== false)}
            ${sw('lockUnenroll', '锁定退出集控权限', '教室端退出集控时须输入管理员密码或解除口令', eff.lockUnenroll)}
            ${sw('readOnlyMode', '只读展示模式（考试/公示期）', '仅从服务端拉取展示，禁止本机修改上传', eff.readOnlyMode)}
          </div>
        </div>

        <div class="card tonal" style="margin-top:16px">
          <h4 style="margin:0 0 12px">同步频率与班级座号统一下发</h4>
          <div class="form-row">
            <div class="field">
              <label>自动同步周期（秒，5–300）</label>
              <input type="number" min="5" max="300" name="syncIntervalSec" value="${eff.syncIntervalSec ?? 30}" />
            </div>
            <div class="field">
              <label>统一班级座位数（留空不覆盖）</label>
              <input type="number" min="1" max="120" name="seatCount" value="${eff.seatCount ?? ''}" placeholder="例如 48" />
            </div>
            <div class="field">
              <label>统一排除座号（逗号分隔）</label>
              <input type="text" name="excludedSeats" value="${Array.isArray(eff.excludedSeats) ? eff.excludedSeats.join(',') : ''}" placeholder="例如 12, 30" />
            </div>
          </div>
        </div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
          <button type="submit" class="btn filled">保存并实时推送策略</button>
        </div>
      </form>
    </div>
  `;
}

function renderAnnouncements() {
  const active = state.announcements.filter((a) => a.enabled);
  const preview = active[0];
  const classNameOf = (id) => state.classes.find((c) => c.id === id)?.name || id;
  return `
    ${preview ? `
      <div class="card">
        <div class="card-sub" style="margin-bottom:8px">客户端顶部公告滚动条实时预览：</div>
        <div class="marquee-preview ${esc(preview.tone)}">
          <span class="chip">${esc(preview.scope === 'global' ? '全校公告' : classNameOf(preview.targetId))}</span>
          <div class="marquee-track"><span class="marquee-text">${esc(preview.text)}</span></div>
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">顶部滚动公告列表（${state.announcements.length}）</h3>
          <div class="card-sub">支持向全校或指定班级投放顶部跑马灯公告条，客户端与网页版同步实时展示</div>
        </div>
        <button class="btn filled" id="btn-new-ann">${ICONS.plus} 发布新公告</button>
      </div>
      ${state.announcements.length === 0
        ? '<div class="empty-state">暂无公告，点击右上角发布顶部滚动信息条</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>状态</th><th>范围</th><th>级别</th><th>滚动内容</th><th>速度</th><th>操作</th></tr></thead>
          <tbody>
            ${state.announcements.map((a) => `
              <tr>
                <td><label class="md-switch"><input type="checkbox" data-toggle-ann="${esc(a.id)}" ${a.enabled ? 'checked' : ''} /><span class="md-switch-track"></span></label></td>
                <td>${a.scope === 'global' ? '<span class="chip primary">全校</span>' : `<span class="chip secondary">${esc(classNameOf(a.targetId))}</span>`}</td>
                <td><span class="chip ${a.tone === 'urgent' ? 'error' : a.tone === 'warning' ? 'warning' : a.tone === 'success' ? 'secondary' : 'tertiary'}">${esc(a.tone)}</span></td>
                <td><strong>${esc(a.text)}</strong>${a.detail ? `<div class="muted" style="font-size:12px">${esc(a.detail.slice(0, 80))}</div>` : ''}</td>
                <td>${esc(a.speed)}</td>
                <td style="white-space:nowrap">
                  <button class="btn danger sm" data-del-ann="${esc(a.id)}">删除</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>
  `;
}

function renderCommands() {
  const classNameOf = (id) => state.classes.find((c) => c.id === id)?.name || id;
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">发送即时远程弹窗</h3>
            <div class="card-sub">通过 SSE 通道 1 秒内直达教室大屏弹出 MD3 对话框，并回收各机已读回执</div>
          </div>
        </div>
        <form id="popup-form">
          <div class="form-row">
            <div class="field">
              <label>投放范围</label>
              <select name="scope" id="popup-scope">
                <option value="global">全校所有设备</option>
                <option value="class">指定班级</option>
                <option value="device">指定单台设备</option>
              </select>
            </div>
            <div class="field" id="popup-target-wrap" style="display:none">
              <label>选择目标</label>
              <select name="targetId" id="popup-target"></select>
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>弹窗标题 *</label>
              <input type="text" name="title" required placeholder="例如：紧急通知 · 下午大课间调休" />
            </div>
            <div class="field">
              <label>紧急程度</label>
              <select name="severity">
                <option value="info">普通通知 (Primary)</option>
                <option value="warning">重要提醒 (Warning)</option>
                <option value="urgent">紧急强提醒 (Error)</option>
                <option value="celebration">喜报/祝贺</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>弹窗正文内容 *</label>
            <textarea name="message" required placeholder="填写要展示在教室大屏的详细通知内容…"></textarea>
          </div>
          <div class="form-row">
            <div class="field">
              <label>阅读倒计时（秒，0 为可立即关闭）</label>
              <input type="number" name="countdownSec" min="0" max="60" value="0" />
            </div>
            <div class="field">
              <label>确认按钮文案</label>
              <input type="text" name="confirmLabel" value="我知道了" />
            </div>
          </div>
          <button type="submit" class="btn filled">${ICONS.popup} 立即推送弹窗</button>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">快捷运维指令下发</h3>
            <div class="card-sub">批量控制教室大屏同步、切换节日主题、重载插件或触发更新检查</div>
          </div>
        </div>
        <form id="quick-cmd-form">
          <div class="form-row">
            <div class="field">
              <label>指令动作</label>
              <select name="type" id="qcmd-type">
                <option value="sync_now">立即同步作业与集控策略</option>
                <option value="check_update">立即检查并拉取应用更新</option>
                <option value="reload_plugins">重新拉取并加载集控插件</option>
                <option value="set_theme">远程切换全校/班级主题</option>
              </select>
            </div>
            <div class="field">
              <label>目标班级（留空则全校）</label>
              <select name="classId">
                <option value="">全校所有设备</option>
                ${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field" id="qcmd-theme-wrap" style="display:none">
            <label>目标主题</label>
            <select name="theme">
              <option value="light">白板（浅色）</option>
              <option value="dark">黑板（深色）</option>
              <option value="christmas">暖冬圣诞</option>
            </select>
          </div>
          <button type="submit" class="btn tonal">立即下发运维指令</button>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3 class="card-title">指令下发历史与已读回执</h3></div>
      ${state.commands.length === 0
        ? '<div class="empty-state">暂未下发过远程指令</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>时间</th><th>类型</th><th>范围</th><th>内容摘要</th><th>已读回执</th></tr></thead>
          <tbody>
            ${state.commands.map((c) => {
              const pct = c.targetTotal > 0 ? Math.min(100, Math.round((c.ackCount / c.targetTotal) * 100)) : 0;
              return `
                <tr>
                  <td class="muted tabular" style="font-size:12px">${fmtTime(c.createdAt)}</td>
                  <td><span class="chip tertiary">${esc(c.type)}</span></td>
                  <td>${c.scope === 'global' ? '全校' : c.scope === 'class' ? esc(classNameOf(c.targetId)) : esc(c.targetId)}</td>
                  <td><strong>${esc(c.payload?.title || c.type)}</strong> <span class="muted">${esc(String(c.payload?.message || c.payload?.theme || '').slice(0, 60))}</span></td>
                  <td style="min-width:150px">
                    <div class="tabular" style="font-size:12px;margin-bottom:4px">已确认 ${c.ackCount} / ${c.targetTotal} 台 (${pct}%)</div>
                    <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table></div>`
      }
    </div>
  `;
}

function renderPlugins() {
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">远程插件托管仓库（${state.plugins.length} 个插件）</h3>
          <div class="card-sub">上传 .ztplugin.json 或 manifest.json 插件包，向全校或指定班级强制静默安装并统一下发设置项</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn tonal" id="btn-install-starters">上架官方集控插件模板</button>
          <button class="btn filled" id="btn-upload-plugin">${ICONS.plus} 上传插件包</button>
        </div>
      </div>
      ${state.plugins.length === 0
        ? '<div class="empty-state">尚未托管插件，可点击「上架官方集控插件模板」或上传由 @zuoyetie/plugin-sdk 打包的插件</div>'
        : `<div class="grid-2">
          ${state.plugins.map((p) => `
            <div class="card tonal" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div>
                  <div style="font-size:16px;font-weight:800">${esc(p.name)} <span class="chip">v${esc(p.version)}</span></div>
                  <div class="mono muted">${esc(p.id)} · ${esc(p.author)}</div>
                </div>
                <span class="chip secondary">${fmtBytes(p.bundleSize)}</span>
              </div>
              <div class="muted" style="font-size:13px">${esc(p.description)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${(p.permissions || []).map((perm) => `<span class="chip">${esc(perm)}</span>`).join('')}
              </div>
              <div style="font-size:12.5px">
                <strong>分发策略：</strong>
                ${p.assignments.length === 0
                  ? '<span class="muted">未分配（仅仓库存档）</span>'
                  : p.assignments.map((a) => `<span class="chip primary">${a.scope === 'global' ? '全校' : esc(a.targetId)} · ${esc(a.mode)}</span>`).join(' ')
                }
              </div>
              <div style="display:flex;gap:8px;margin-top:auto;padding-top:6px">
                <button class="btn filled sm" data-assign-plugin="${esc(p.id)}">配置下发范围与预设</button>
                <button class="btn danger sm" data-del-plugin="${esc(p.id)}">移除</button>
              </div>
            </div>
          `).join('')}
        </div>`
      }
    </div>
  `;
}

function renderUpdates() {
  const ud = state.updatesData;
  if (!ud) return '<div class="card">加载更新数据中…</div>';
  const pol = ud.policy;
  const rels = ud.releases || [];
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">强制更新策略配置</h3>
          <div class="card-sub">开启后，不符合版本要求的教室电脑将弹出不可关闭的强制更新窗口，并默认优先从本集控服务器高速下载安装包</div>
        </div>
      </div>
      <form id="update-policy-form">
        <div class="form-row">
          <div class="field">
            <label>强制更新模式</label>
            <select name="mode" id="upd-mode-sel">
              <option value="off" ${pol.mode === 'off' ? 'selected' : ''}>关闭强制更新（常规检查提示）</option>
              <option value="latest" ${pol.mode === 'latest' ? 'selected' : ''}>强制更新至最新版本（有新版必更新）</option>
              <option value="pinned" ${pol.mode === 'pinned' ? 'selected' : ''}>强制指定目标版本（指定版本必更新）</option>
            </select>
          </div>
          <div class="field" id="upd-pinned-wrap" style="${pol.mode === 'pinned' ? '' : 'display:none'}">
            <label>指定强制更新目标版本</label>
            <input type="text" name="targetVersion" list="rel-versions" value="${esc(pol.targetVersion || '')}" placeholder="例如 2.0.0" />
            <datalist id="rel-versions">
              ${rels.map((r) => `<option value="${esc(r.version)}">${esc(r.tagName)}</option>`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label>GitHub 镜像加速前缀（服务端拉包用）</label>
            <input type="text" name="mirrorPrefix" value="${esc(pol.mirrorPrefix || '')}" placeholder="https://gh-proxy.com/" />
          </div>
        </div>
        <div class="field">
          <label>强制更新弹窗提示语</label>
          <input type="text" name="message" value="${esc(pol.message || '')}" />
        </div>
        <div class="switch-row">
          <div>
            <div class="switch-title">默认优先从本集控服务器下载安装包（推荐）</div>
            <div class="switch-sub">客户端优先走内网/集控服务器 Range 断点直下，未缓存时自动回退 GitHub</div>
          </div>
          <label class="md-switch"><input type="checkbox" name="preferServerDownload" ${pol.preferServerDownload !== false ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div class="switch-row">
          <div>
            <div class="switch-title">包含预览版（Pre-release）</div>
            <div class="switch-sub">同步最新测试构建供全校或实验班试用</div>
          </div>
          <label class="md-switch"><input type="checkbox" name="includePreRelease" ${pol.includePreRelease ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div style="margin-top:14px;display:flex;justify-content:flex-end">
          <button type="submit" class="btn filled">保存并下发更新策略</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">安装包镜像缓存仓库（服务器本地加速）</h3>
          <div class="card-sub">将 GitHub Releases 的最新 Windows/Linux 安装包预先拉取到集控服务器磁盘，教室机下载极速稳定</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn tonal" id="btn-sync-gh">${ICONS.refresh} 从 GitHub 同步版本列表</button>
          <button class="btn outlined" id="btn-upload-pkg">${ICONS.plus} 手动上传安装包</button>
        </div>
      </div>
      ${rels.length === 0
        ? '<div class="empty-state">暂无版本记录，点击「从 GitHub 同步版本列表」或「手动上传安装包」</div>'
        : rels.map((r) => `
          <div class="card tonal" style="margin-bottom:12px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
              <div>
                <strong style="font-size:15.5px">${esc(r.tagName)}</strong>
                <span class="chip ${r.isPreRelease ? 'warning' : 'primary'}">${r.isPreRelease ? '预览版' : '正式版'}</span>
                <span class="muted" style="font-size:12px;margin-left:8px">发布于 ${esc(r.publishedAt.slice(0, 10) || '本地上传')}</span>
              </div>
              <button class="btn outlined sm" data-pin-ver="${esc(r.version)}" data-pin-tag="${esc(r.tagName)}">设为强制指定版本</button>
            </div>
            <div class="table-wrap"><table class="md-table">
              <thead><tr><th>平台</th><th>安装包文件名</th><th>体积</th><th>缓存状态</th><th>操作</th></tr></thead>
              <tbody>
                ${r.assets.map((a) => {
                  const dl = a.downloadProgress;
                  const pct = dl && dl.total > 0 ? Math.round((dl.received / dl.total) * 100) : 0;
                  return `
                    <tr>
                      <td><span class="chip">${esc(a.platform)}</span></td>
                      <td class="mono">${esc(a.name)}${a.sha256 ? `<div class="muted" style="font-size:11px">SHA256: ${esc(a.sha256.slice(0, 16))}…</div>` : ''}</td>
                      <td class="tabular">${fmtBytes(a.size)}</td>
                      <td>
                        ${a.cached
                          ? '<span class="chip primary">已缓存到服务器</span>'
                          : dl && dl.status === 'downloading'
                            ? `<div style="min-width:140px"><div style="font-size:11.5px">下载中 ${pct}% (${fmtBytes(dl.speed)}/s)</div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div></div>`
                            : dl && dl.status === 'error'
                              ? `<span class="chip error">失败: ${esc(dl.error.slice(0, 40))}</span>`
                              : '<span class="chip">未缓存（走上游）</span>'}
                      </td>
                      <td style="white-space:nowrap">
                        ${a.cached
                          ? `<button class="btn danger sm" data-del-asset="${esc(a.id)}">清理缓存</button>`
                          : `<button class="btn filled sm" data-cache-asset="${esc(a.id)}">下载到服务器</button>`}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table></div>
          </div>
        `).join('')
      }
    </div>
  `;
}

function renderAi() {
  const cfg = state.aiConfig;
  if (!cfg) return '<div class="card">加载 AI 配置中…</div>';
  const eff = cfg.effective || {};
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">集控 AI 统一代理服务</h3>
          <div class="card-sub">上游 API Key 仅存储在集控服务器，教室端加入集控后自动接管 AI 能力且永不泄露密钥</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="chip ${eff.llmReady ? 'primary' : 'warning'}">LLM: ${eff.llmReady ? esc(eff.llmModel) : '未就绪'}</span>
          <span class="chip ${eff.asrReady ? 'primary' : 'warning'}">ASR: ${eff.asrReady ? esc(eff.asrModel) : '未就绪'}</span>
          <button class="btn tonal sm" id="btn-test-ai">测试 LLM 连通性</button>
        </div>
      </div>

      <form id="ai-config-form">
        <div class="switch-row">
          <div><div class="switch-title">启用集控 AI 代理服务</div><div class="switch-sub">关闭后所有集控设备将暂停云端 AI 识别</div></div>
          <label class="md-switch"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div class="switch-row">
          <div><div class="switch-title">优先使用智谱 GLM Flash 免费线路（glm-4.7-flash → glm-4.5-flash）</div><div class="switch-sub">零费用自动容灾，适合教室大规模日常作业拆解</div></div>
          <label class="md-switch"><input type="checkbox" name="useGlmFree" ${cfg.useGlmFree ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div class="form-row" style="margin-top:12px">
          <div class="field">
            <label>智谱 GLM API Key（留空保持不变）</label>
            <input type="password" name="glmKey" value="${esc(cfg.glmKey || '')}" placeholder="输入智谱 API Key" />
          </div>
          <div class="field">
            <label>单班每日调用配额（0 为不限）</label>
            <input type="number" name="dailyQuotaPerClass" min="0" value="${cfg.dailyQuotaPerClass || 0}" />
          </div>
        </div>

        <div class="card tonal" style="margin-top:12px">
          <div class="card-head">
            <h4 style="margin:0">OpenAI 兼容 LLM 线路（按顺序自动降级）</h4>
            <button type="button" class="btn outlined sm" id="btn-add-llm">${ICONS.plus} 添加 LLM</button>
          </div>
          <div id="llm-list">
            ${(cfg.llmProviders || []).map((p, idx) => renderProviderRow('llm', p, idx)).join('') || '<div class="muted">未添加自定义 LLM 线路</div>'}
          </div>
        </div>

        <div class="card tonal" style="margin-top:12px">
          <div class="card-head">
            <h4 style="margin:0">语音识别 ASR 线路（按顺序自动降级）</h4>
            <button type="button" class="btn outlined sm" id="btn-add-asr">${ICONS.plus} 添加 ASR</button>
          </div>
          <div id="asr-list">
            ${(cfg.asrProviders || []).map((p, idx) => renderProviderRow('asr', p, idx)).join('') || '<div class="muted">未添加语音识别 ASR 线路</div>'}
          </div>
        </div>

        <div style="margin-top:16px;display:flex;justify-content:flex-end">
          <button type="submit" class="btn filled">保存 AI 代理配置</button>
        </div>
      </form>
    </div>

    ${state.aiStats ? `
      <div class="card">
        <div class="card-head"><h3 class="card-title">近 7 天各班级 AI 用量统计</h3></div>
        ${state.aiStats.byClass.length === 0
          ? '<div class="muted">暂无调用记录</div>'
          : `<div class="table-wrap"><table class="md-table">
            <thead><tr><th>班级</th><th>总调用</th><th>成功次数</th></tr></thead>
            <tbody>${state.aiStats.byClass.map((r) => `<tr><td>${esc(r.class_name)}</td><td class="tabular">${r.total}</td><td class="tabular">${r.succeeded}</td></tr>`).join('')}</tbody>
          </table></div>`
        }
      </div>
    ` : ''}
  `;
}

function renderProviderRow(kind, p, idx) {
  return `
    <div class="card" style="padding:12px;margin-bottom:8px" data-prov-row="${kind}" data-idx="${idx}">
      <div class="form-row">
        <div class="field" style="margin:0"><label>名称</label><input type="text" data-k="name" value="${esc(p.name || '')}" /></div>
        <div class="field" style="margin:0"><label>接口地址 (Base URL)</label><input type="text" data-k="baseUrl" value="${esc(p.baseUrl || '')}" placeholder="https://api.deepseek.com" /></div>
        <div class="field" style="margin:0"><label>模型名</label><input type="text" data-k="model" value="${esc(p.model || '')}" /></div>
        <div class="field" style="margin:0"><label>API Key</label><input type="password" data-k="apiKey" value="${esc(p.apiKeyMasked || '')}" placeholder="sk-..." /></div>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:8px">
        <button type="button" class="btn text sm" style="color:var(--md-error)" data-rm-prov="${kind}:${idx}">删除线路</button>
      </div>
    </div>
  `;
}

function renderSystem() {
  const o = state.orgConfig;
  if (!o) return '<div class="card">加载系统设置中…</div>';
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3 class="card-title">学校与服务基础信息</h3></div>
        <form id="org-form">
          <div class="field"><label>学校名称 / 服务名称</label><input type="text" name="name" required value="${esc(o.name)}" /></div>
          <div class="field"><label>服务副标题</label><input type="text" name="subtitle" value="${esc(o.subtitle)}" /></div>
          <div class="field">
            <label>网页版默认主题</label>
            <select name="defaultTheme">
              <option value="light" ${o.defaultTheme === 'light' ? 'selected' : ''}>白板（浅色）</option>
              <option value="dark" ${o.defaultTheme === 'dark' ? 'selected' : ''}>黑板（深色）</option>
              <option value="christmas" ${o.defaultTheme === 'christmas' ? 'selected' : ''}>暖冬圣诞</option>
            </select>
          </div>
          <div class="switch-row"><div><div class="switch-title">允许 6 位配对码审批接入</div></div><label class="md-switch"><input type="checkbox" name="allowPairingCode" ${o.allowPairingCode ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="switch-row"><div><div class="switch-title">允许输入班级加入码直接绑定</div></div><label class="md-switch"><input type="checkbox" name="allowClassJoinCode" ${o.allowClassJoinCode ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="switch-row"><div><div class="switch-title">自动批准班级申请（无需人工审批）</div></div><label class="md-switch"><input type="checkbox" name="autoApprove" ${o.autoApprove ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="form-row" style="margin-top:12px">
            <div class="field"><label>设备退出集控解除口令（留空不变）</label><input type="password" name="unenrollCode" placeholder="${o.hasUnenrollCode ? '已设置解除口令' : '未设置（默认校验管理员密码）'}" /></div>
            <div class="field"><label>修改当前管理员密码（留空不变）</label><input type="password" name="newPassword" minlength="6" placeholder="至少 6 位" /></div>
          </div>
          <div style="display:flex;gap:10px;justify-content:space-between;margin-top:14px">
            <a class="btn outlined" href="/api/v1/admin/backup" download="zuoyetie-central-backup.json">导出全量配置备份</a>
            <button type="submit" class="btn filled">保存系统设置</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-head"><h3 class="card-title">安全审计日志（最近 80 条）</h3></div>
        <div class="table-wrap" style="max-height:540px;overflow-y:auto"><table class="md-table">
          <thead><tr><th>时间</th><th>操作人</th><th>事件</th><th>目标</th></tr></thead>
          <tbody>
            ${state.audits.map((a) => `
              <tr>
                <td class="muted tabular" style="font-size:12px">${fmtTime(a.createdAt)}</td>
                <td>${esc(a.actor)}</td>
                <td class="mono">${esc(a.action)}</td>
                <td class="muted">${esc(a.target)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>
      </div>
    </div>
  `;
}

function renderShell() {
  const currentNav = NAV_ITEMS.find((n) => n.id === state.tab) || NAV_ITEMS[1];
  const pendingCount = state.dashboard?.metrics?.pendingPairings || state.pairings.filter((p) => p.status === 'pending').length;
  let body = '';
  switch (state.tab) {
    case 'dashboard': body = renderDashboard(); break;
    case 'classes': body = renderClasses(); break;
    case 'devices': body = renderDevices(); break;
    case 'policies': body = renderPolicies(); break;
    case 'announcements': body = renderAnnouncements(); break;
    case 'commands': body = renderCommands(); break;
    case 'plugins': body = renderPlugins(); break;
    case 'updates': body = renderUpdates(); break;
    case 'ai': body = renderAi(); break;
    case 'system': body = renderSystem(); break;
    default: body = renderDashboard();
  }

  return `
    <div class="admin-shell">
      <aside class="nav-drawer ${state.drawerOpen ? 'open' : ''}">
        <div class="nav-brand">
          <div class="brand-mark">
            <svg viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="10" fill="currentColor" opacity="0.14"/><path d="M9 10.5h14M9 16h10M9 21.5h7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="22.5" cy="21" r="3.5" fill="currentColor"/></svg>
          </div>
          <div style="min-width:0">
            <div class="nav-brand-name" title="${esc(state.status.orgName)}">${esc(state.status.orgName || '作业帖集控中心')}</div>
            <div class="nav-brand-sub">MD3 集控管理后台 v2.0</div>
          </div>
        </div>
        ${NAV_ITEMS.map((item) => {
          if (item.group) return `<div class="nav-group-label">${esc(item.group)}</div>`;
          const badge = item.badgeKey === 'pendingPairings' && pendingCount > 0 ? `<span class="nav-badge">${pendingCount}</span>` : '';
          return `<button class="nav-item ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">${ICONS[item.icon]}<span>${esc(item.label)}</span>${badge}</button>`;
        }).join('')}
        <div class="nav-footer">
          <a class="nav-item" href="/" target="_blank">${ICONS.external}<span>网页版作业帖</span></a>
          <button class="nav-item" id="btn-logout">${ICONS.logout}<span>退出登录 (${esc(state.status.username)})</span></button>
        </div>
      </aside>
      <div class="main-col">
        <header class="top-bar">
          <div style="display:flex;align-items:center;gap:12px">
            <button class="btn icon-btn mobile-menu-btn" id="btn-drawer">${ICONS.menu}</button>
            <h2 class="top-bar-title">${esc(currentNav.label)}</h2>
          </div>
          <div class="top-bar-actions">
            <button class="btn icon-btn" id="btn-refresh" title="刷新当前数据">${ICONS.refresh}</button>
            <button class="btn icon-btn" id="btn-theme" title="切换浅色/深色主题">${state.theme === 'dark' ? ICONS.sun : ICONS.moon}</button>
          </div>
        </header>
        <main class="page-body">${body}</main>
      </div>
    </div>
  `;
}

function bindEvents() {
  const setupForm = document.getElementById('setup-form');
  if (setupForm) {
    setupForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(setupForm);
      const initialClasses = String(fd.get('classes') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      try {
        await api('/api/v1/admin/setup', {
          method: 'POST',
          body: {
            orgName: fd.get('orgName'),
            orgSubtitle: fd.get('orgSubtitle'),
            username: fd.get('username'),
            password: fd.get('password'),
            allowPairingCode: fd.get('allowPairingCode') === 'on',
            publicWebBoard: fd.get('publicWebBoard') === 'on',
            initialClasses,
          },
        });
        toast('集控服务器初始化成功！');
        await bootstrap();
      } catch (err) { toast(err.message, true); }
    };
    return;
  }

  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(loginForm);
      try {
        await api('/api/v1/admin/login', { method: 'POST', body: { username: fd.get('username'), password: fd.get('password') } });
        toast('登录成功');
        await bootstrap();
      } catch (err) { toast(err.message, true); }
    };
    return;
  }

  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.onclick = () => {
      state.tab = el.dataset.nav;
      state.drawerOpen = false;
      location.hash = state.tab;
      loadTabData(state.tab);
    };
  });

  const drawerBtn = document.getElementById('btn-drawer');
  if (drawerBtn) drawerBtn.onclick = () => { state.drawerOpen = !state.drawerOpen; render(); };

  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) themeBtn.onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('zyt_admin_theme', state.theme);
    document.documentElement.dataset.theme = state.theme;
    render();
  };

  const refreshBtn = document.getElementById('btn-refresh');
  if (refreshBtn) refreshBtn.onclick = () => loadTabData(state.tab);

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) logoutBtn.onclick = async () => {
    await api('/api/v1/admin/logout', { method: 'POST' }).catch(() => {});
    await bootstrap();
  };

  // Classes handlers
  const newClsBtn = document.getElementById('btn-new-class');
  if (newClsBtn) newClsBtn.onclick = () => openClassModal();
  document.querySelectorAll('[data-edit-class]').forEach((btn) => {
    btn.onclick = () => openClassModal(state.classes.find((c) => c.id === btn.dataset.editClass));
  });
  document.querySelectorAll('[data-rotate-code]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/classes/${encodeURIComponent(btn.dataset.rotateCode)}`, { method: 'PATCH', body: { rotateJoinCode: true } });
      toast('已重置班级 6 位加入码');
      loadTabData('classes');
    };
  });
  document.querySelectorAll('[data-del-class]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('确定要归档该班级吗？')) return;
      await api(`/api/v1/admin/classes/${encodeURIComponent(btn.dataset.delClass)}`, { method: 'DELETE' });
      toast('班级已归档');
      loadTabData('classes');
    };
  });

  // Devices & Pairings & Invites handlers
  const refDev = document.getElementById('btn-refresh-devices');
  if (refDev) refDev.onclick = () => loadTabData('devices');

  document.querySelectorAll('[data-approve-pair]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.approvePair;
      const clsSel = document.getElementById(`pair-cls-${id}`);
      try {
        await api(`/api/v1/admin/pairings/${encodeURIComponent(id)}/approve`, {
          method: 'POST',
          body: { classId: clsSel?.value },
        });
        toast('已批准设备接入并签发独立设备凭证');
        loadTabData('devices');
      } catch (err) { toast(err.message, true); }
    };
  });
  document.querySelectorAll('[data-reject-pair]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/pairings/${encodeURIComponent(btn.dataset.rejectPair)}/reject`, { method: 'POST' });
      toast('已拒绝该配对请求');
      loadTabData('devices');
    };
  });
  const newInvBtn = document.getElementById('btn-new-invite');
  if (newInvBtn) newInvBtn.onclick = () => openInviteModal();
  document.querySelectorAll('[data-copy-bundle]').forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copyBundle, '已复制一键接入串（ZYT1），在客户端粘贴即可秒连');
  });
  document.querySelectorAll('[data-dl-prov]').forEach((btn) => {
    btn.onclick = () => {
      const inv = state.invites.find((i) => i.id === btn.dataset.dlProv);
      if (!inv) return;
      const payload = { version: 1, serverUrl: location.origin, inviteCode: inv.code, ...(inv.classId ? { classId: inv.classId } : {}), orgName: state.status.orgName };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `enrollment-${inv.code}.json`;
      a.click();
    };
  });
  document.querySelectorAll('[data-del-invite]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/invites/${encodeURIComponent(btn.dataset.delInvite)}`, { method: 'DELETE' });
      toast('邀请码已吊销');
      loadTabData('devices');
    };
  });
  document.querySelectorAll('[data-edit-dev]').forEach((btn) => {
    btn.onclick = () => openDeviceEditModal(state.devices.find((d) => d.id === btn.dataset.editDev));
  });
  document.querySelectorAll('[data-sync-dev]').forEach((btn) => {
    btn.onclick = async () => {
      await api('/api/v1/admin/commands', { method: 'POST', body: { scope: 'device', targetId: btn.dataset.syncDev, type: 'sync_now', payload: {} } });
      toast('已向该设备推送立即同步指令');
    };
  });
  document.querySelectorAll('[data-revoke-dev]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('确定要吊销该设备并解除其集控绑定吗？')) return;
      await api(`/api/v1/admin/devices/${encodeURIComponent(btn.dataset.revokeDev)}`, { method: 'DELETE' });
      toast('设备已吊销');
      loadTabData('devices');
    };
  });

  // Policies handlers
  document.querySelectorAll('[data-pol-scope]').forEach((btn) => {
    btn.onclick = () => {
      state.policyScope = btn.dataset.polScope;
      state.policyTargetId = state.policyScope === 'class' ? (state.classes[0]?.id || '') : '';
      loadTabData('policies');
    };
  });
  const polClsSel = document.getElementById('policy-class-select');
  if (polClsSel) polClsSel.onchange = () => { state.policyTargetId = polClsSel.value; loadTabData('policies'); };
  const polForm = document.getElementById('policy-form');
  if (polForm) {
    polForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(polForm);
      const boolKeys = ['lockTheme', 'lockScale', 'lockStartupWindow', 'allowCardStudio', 'allowAiLab', 'allowVoiceAi', 'lockSubjects', 'allowClearDay', 'allowWipeData', 'allowMiniMode', 'allowLocalPlugins', 'lockUnenroll', 'readOnlyMode'];
      const patch = {
        theme: fd.get('theme') || '',
        startupWindow: fd.get('startupWindow') || '',
        scale: fd.get('scale') ? Number(fd.get('scale')) : null,
        customTitleBadge: fd.get('customTitleBadge') || '',
        syncIntervalSec: Number(fd.get('syncIntervalSec') || 30),
        seatCount: fd.get('seatCount') ? Number(fd.get('seatCount')) : null,
        excludedSeats: String(fd.get('excludedSeats') || '').trim()
          ? String(fd.get('excludedSeats')).split(/[,，\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0)
          : null,
      };
      for (const k of boolKeys) patch[k] = fd.get(k) === 'on';
      try {
        const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
        await api(`/api/v1/admin/policies?${qs}`, { method: 'PUT', body: patch });
        toast('集控策略已保存并实时推送至教室大屏');
        loadTabData('policies');
      } catch (err) { toast(err.message, true); }
    };
  }

  // Announcements handlers
  const newAnn = document.getElementById('btn-new-ann');
  if (newAnn) newAnn.onclick = () => openAnnouncementModal();
  document.querySelectorAll('[data-toggle-ann]').forEach((cb) => {
    cb.onchange = async () => {
      await api(`/api/v1/admin/announcements/${encodeURIComponent(cb.dataset.toggleAnn)}`, { method: 'PATCH', body: { enabled: cb.checked } });
      toast(cb.checked ? '公告已启用并推送' : '公告已停用');
      loadTabData('announcements');
    };
  });
  document.querySelectorAll('[data-del-ann]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/announcements/${encodeURIComponent(btn.dataset.delAnn)}`, { method: 'DELETE' });
      toast('公告已删除');
      loadTabData('announcements');
    };
  });

  // Popup & Quick Commands
  const popScope = document.getElementById('popup-scope');
  const popTargetWrap = document.getElementById('popup-target-wrap');
  const popTarget = document.getElementById('popup-target');
  if (popScope) {
    popScope.onchange = () => {
      if (popScope.value === 'global') {
        popTargetWrap.style.display = 'none';
      } else {
        popTargetWrap.style.display = '';
        const list = popScope.value === 'class'
          ? state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
          : state.devices.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(d.className || '未分班')})</option>`);
        popTarget.innerHTML = list.join('');
      }
    };
  }
  const popForm = document.getElementById('popup-form');
  if (popForm) {
    popForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(popForm);
      try {
        await api('/api/v1/admin/commands', {
          method: 'POST',
          body: {
            scope: fd.get('scope'),
            targetId: fd.get('targetId') || '',
            type: 'popup',
            payload: {
              title: fd.get('title'),
              message: fd.get('message'),
              severity: fd.get('severity'),
              countdownSec: Number(fd.get('countdownSec') || 0),
              confirmLabel: fd.get('confirmLabel') || '我知道了',
            },
          },
        });
        toast('远程弹窗已实时下发！');
        popForm.reset();
        loadTabData('commands');
      } catch (err) { toast(err.message, true); }
    };
  }
  const qcmdType = document.getElementById('qcmd-type');
  if (qcmdType) qcmdType.onchange = () => {
    document.getElementById('qcmd-theme-wrap').style.display = qcmdType.value === 'set_theme' ? '' : 'none';
  };
  const qcmdForm = document.getElementById('quick-cmd-form');
  if (qcmdForm) {
    qcmdForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(qcmdForm);
      const classId = fd.get('classId');
      await api('/api/v1/admin/commands', {
        method: 'POST',
        body: {
          scope: classId ? 'class' : 'global',
          targetId: classId || '',
          type: fd.get('type'),
          payload: fd.get('type') === 'set_theme' ? { theme: fd.get('theme') } : {},
        },
      });
      toast('运维指令已下发');
      loadTabData('commands');
    };
  }

  // Plugins handlers
  const startersBtn = document.getElementById('btn-install-starters');
  if (startersBtn) startersBtn.onclick = async () => {
    await api('/api/v1/admin/plugins/install-official', { method: 'POST' });
    toast('已上架官方集控插件模板');
    loadTabData('plugins');
  };
  const upPlugBtn = document.getElementById('btn-upload-plugin');
  if (upPlugBtn) upPlugBtn.onclick = () => openUploadPluginModal();
  document.querySelectorAll('[data-assign-plugin]').forEach((btn) => {
    btn.onclick = () => openAssignPluginModal(state.plugins.find((p) => p.id === btn.dataset.assignPlugin));
  });
  document.querySelectorAll('[data-del-plugin]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('确认从集控仓库移除此插件？')) return;
      await api(`/api/v1/admin/plugins/${encodeURIComponent(btn.dataset.delPlugin)}`, { method: 'DELETE' });
      toast('插件已移除');
      loadTabData('plugins');
    };
  });

  // Updates handlers
  const updMode = document.getElementById('upd-mode-sel');
  if (updMode) updMode.onchange = () => {
    document.getElementById('upd-pinned-wrap').style.display = updMode.value === 'pinned' ? '' : 'none';
  };
  const updForm = document.getElementById('update-policy-form');
  if (updForm) {
    updForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(updForm);
      await api('/api/v1/admin/updates/policy', {
        method: 'PUT',
        body: {
          mode: fd.get('mode'),
          targetVersion: fd.get('targetVersion') || '',
          mirrorPrefix: fd.get('mirrorPrefix') || '',
          message: fd.get('message') || '',
          preferServerDownload: fd.get('preferServerDownload') === 'on',
          includePreRelease: fd.get('includePreRelease') === 'on',
        },
      });
      toast('强制更新策略已保存并推送至设备');
      loadTabData('updates');
    };
  }
  const syncGh = document.getElementById('btn-sync-gh');
  if (syncGh) syncGh.onclick = async () => {
    syncGh.disabled = true;
    try {
      const r = await api('/api/v1/admin/updates/sync-github', { method: 'POST' });
      toast(`已同步 ${r.syncedCount} 个 GitHub 版本`);
      loadTabData('updates');
    } catch (err) { toast(err.message, true); syncGh.disabled = false; }
  };
  const upPkg = document.getElementById('btn-upload-pkg');
  if (upPkg) upPkg.onclick = () => openUploadPackageModal();
  document.querySelectorAll('[data-pin-ver]').forEach((btn) => {
    btn.onclick = async () => {
      await api('/api/v1/admin/updates/policy', {
        method: 'PUT',
        body: { mode: 'pinned', targetVersion: btn.dataset.pinVer, targetTag: btn.dataset.pinTag },
      });
      toast(`已开启强制指定更新到 v${btn.dataset.pinVer}`);
      loadTabData('updates');
    };
  });
  document.querySelectorAll('[data-cache-asset]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api('/api/v1/admin/updates/cache-asset', { method: 'POST', body: { assetId: btn.dataset.cacheAsset } });
        toast('已开始在集控服务器后台下载缓存安装包');
        loadTabData('updates');
        const poll = setInterval(async () => {
          if (state.tab !== 'updates') return clearInterval(poll);
          state.updatesData = await api('/api/v1/admin/updates/policy');
          render();
          const stillDl = state.updatesData.releases.some((r) => r.assets.some((a) => a.downloadProgress?.status === 'downloading'));
          if (!stillDl) clearInterval(poll);
        }, 1800);
      } catch (err) { toast(err.message, true); }
    };
  });
  document.querySelectorAll('[data-del-asset]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/v1/admin/updates/assets/${encodeURIComponent(btn.dataset.delAsset)}`, { method: 'DELETE' });
      toast('已清理服务器缓存包');
      loadTabData('updates');
    };
  });

  // AI handlers
  const testAi = document.getElementById('btn-test-ai');
  if (testAi) testAi.onclick = async () => {
    testAi.disabled = true;
    try {
      const r = await api('/api/v1/admin/ai/test', { method: 'POST' });
      toast(`AI 代理连通正常：${r.reply}`);
    } catch (err) { toast(err.message, true); }
    testAi.disabled = false;
  };
  const addLlm = document.getElementById('btn-add-llm');
  if (addLlm) addLlm.onclick = () => {
    state.aiConfig.llmProviders = [...(state.aiConfig.llmProviders || []), { name: '新 LLM 线路', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', apiKey: '', enabled: true }];
    render();
  };
  const addAsr = document.getElementById('btn-add-asr');
  if (addAsr) addAsr.onclick = () => {
    state.aiConfig.asrProviders = [...(state.aiConfig.asrProviders || []), { name: '新 ASR 线路', baseUrl: 'https://api.openai.com/v1', model: 'whisper-1', apiKey: '', enabled: true }];
    render();
  };
  document.querySelectorAll('[data-rm-prov]').forEach((btn) => {
    btn.onclick = () => {
      const [kind, idxStr] = btn.dataset.rmProv.split(':');
      const key = kind === 'llm' ? 'llmProviders' : 'asrProviders';
      state.aiConfig[key].splice(Number(idxStr), 1);
      render();
    };
  });
  const aiForm = document.getElementById('ai-config-form');
  if (aiForm) {
    aiForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(aiForm);
      const collect = (kind) => [...document.querySelectorAll(`[data-prov-row="${kind}"]`)].map((row, i) => {
        const orig = (kind === 'llm' ? state.aiConfig.llmProviders : state.aiConfig.asrProviders)[i] || {};
        return {
          id: orig.id,
          name: row.querySelector('[data-k="name"]').value,
          baseUrl: row.querySelector('[data-k="baseUrl"]').value,
          model: row.querySelector('[data-k="model"]').value,
          apiKey: row.querySelector('[data-k="apiKey"]').value,
          enabled: true,
        };
      });
      try {
        await api('/api/v1/admin/ai/config', {
          method: 'PUT',
          body: {
            enabled: fd.get('enabled') === 'on',
            useGlmFree: fd.get('useGlmFree') === 'on',
            glmKey: fd.get('glmKey'),
            dailyQuotaPerClass: Number(fd.get('dailyQuotaPerClass') || 0),
            llmProviders: collect('llm'),
            asrProviders: collect('asr'),
          },
        });
        toast('AI 集中代理配置已保存');
        loadTabData('ai');
      } catch (err) { toast(err.message, true); }
    };
  }

  // System Org form
  const orgForm = document.getElementById('org-form');
  if (orgForm) {
    orgForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(orgForm);
      try {
        const body = {
          name: fd.get('name'),
          subtitle: fd.get('subtitle'),
          defaultTheme: fd.get('defaultTheme'),
          allowPairingCode: fd.get('allowPairingCode') === 'on',
          allowClassJoinCode: fd.get('allowClassJoinCode') === 'on',
          autoApprove: fd.get('autoApprove') === 'on',
        };
        if (fd.get('unenrollCode')) body.unenrollCode = fd.get('unenrollCode');
        if (fd.get('newPassword')) body.newPassword = fd.get('newPassword');
        await api('/api/v1/admin/org', { method: 'PUT', body });
        state.status.orgName = body.name;
        toast('系统设置已保存');
        loadTabData('system');
      } catch (err) { toast(err.message, true); }
    };
  }
}

function openClassModal(existing = null) {
  openModal(existing ? '编辑班级' : '新建班级', `
    <form id="cls-modal-form">
      <div class="field"><label>班级名称 *</label><input type="text" name="name" required value="${esc(existing?.name || '')}" placeholder="例如：高二(3)班" /></div>
      <div class="field"><label>所属年级</label><input type="text" name="grade" value="${esc(existing?.grade || '')}" placeholder="例如：高二" /></div>
      <div class="switch-row">
        <div><div class="switch-title">开启网页版公开只读看板</div><div class="switch-sub">家长与学生打开网页即可查看作业，修改仍需授权码</div></div>
        <label class="md-switch"><input type="checkbox" name="publicRead" ${existing ? (existing.publicRead ? 'checked' : '') : 'checked'} /><span class="md-switch-track"></span></label>
      </div>
      <div class="modal-actions">
        <button type="submit" class="btn filled">${existing ? '保存修改' : '创建班级'}</button>
      </div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('cls-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = { name: fd.get('name'), grade: fd.get('grade'), publicRead: fd.get('publicRead') === 'on' };
        try {
          if (existing) {
            await api(`/api/v1/admin/classes/${encodeURIComponent(existing.id)}`, { method: 'PATCH', body });
            toast('班级信息已更新');
          } else {
            await api('/api/v1/admin/classes', { method: 'POST', body });
            toast('新班级已创建');
          }
          close();
          loadTabData('classes');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openInviteModal() {
  openModal('生成一键接入邀请', `
    <form id="inv-modal-form">
      <div class="field"><label>备注名称</label><input type="text" name="label" placeholder="例如：高一年级批量装机" /></div>
      <div class="field">
        <label>预绑定班级（选「全校自选」则客户端连接时自行选择班级）</label>
        <select name="classId">
          <option value="">全校自选班级</option>
          ${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="field"><label>最大使用次数（0 为不限）</label><input type="number" name="maxUses" min="0" value="0" /></div>
        <div class="field"><label>有效期（小时，0 为永久有效）</label><input type="number" name="expiresHours" min="0" value="72" /></div>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">生成接入邀请</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('inv-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const created = await api('/api/v1/admin/invites', {
            method: 'POST',
            body: { label: fd.get('label'), classId: fd.get('classId') || null, maxUses: Number(fd.get('maxUses') || 0), expiresHours: Number(fd.get('expiresHours') || 0), serverUrl: location.origin },
          });
          close();
          await copyText(created.joinBundle, '邀请已生成，ZYT1 一键接入串已复制！');
          loadTabData('devices');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openDeviceEditModal(dev) {
  if (!dev) return;
  openModal('编辑设备与改绑班级', `
    <form id="dev-modal-form">
      <div class="field"><label>设备显示名称</label><input type="text" name="name" required value="${esc(dev.name)}" /></div>
      <div class="field">
        <label>所属班级</label>
        <select name="classId">
          ${state.classes.map((c) => `<option value="${esc(c.id)}" ${dev.classId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">保存</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('dev-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api(`/api/v1/admin/devices/${encodeURIComponent(dev.id)}`, { method: 'PATCH', body: { name: fd.get('name'), classId: fd.get('classId') } });
        toast('设备信息已更新');
        close();
        loadTabData('devices');
      };
    },
  });
}

function openAnnouncementModal() {
  openModal('发布顶部滚动公告', `
    <form id="ann-modal-form">
      <div class="form-row">
        <div class="field">
          <label>投放范围</label>
          <select name="scope" id="ann-scope-sel">
            <option value="global">全校所有班级</option>
            <option value="class">指定班级</option>
          </select>
        </div>
        <div class="field" id="ann-cls-wrap" style="display:none">
          <label>目标班级</label>
          <select name="targetId">${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>顶部滚动单行文案 *</label><input type="text" name="text" required placeholder="例如：本周五下午第三节召开全校期中表彰大会，请提前做好教室卫生。" /></div>
      <div class="field"><label>点击展开详情（可选）</label><textarea name="detail" placeholder="点击公告条时弹出的完整说明…"></textarea></div>
      <div class="form-row">
        <div class="field">
          <label>色调级别</label>
          <select name="tone">
            <option value="info">通知蓝绿 (info)</option>
            <option value="success">喜报绿 (success)</option>
            <option value="warning">提醒琥珀 (warning)</option>
            <option value="urgent">紧急红 (urgent)</option>
          </select>
        </div>
        <div class="field">
          <label>滚动速度</label>
          <select name="speed">
            <option value="slow">慢速</option>
            <option value="normal" selected>标准</option>
            <option value="fast">快速</option>
          </select>
        </div>
      </div>
      <div class="switch-row">
        <div><div class="switch-title">允许教室端临时收起</div></div>
        <label class="md-switch"><input type="checkbox" name="closable" /><span class="md-switch-track"></span></label>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">发布并实时推送</button></div>
    </form>
  `, {
    onMount: (close) => {
      const sel = document.getElementById('ann-scope-sel');
      sel.onchange = () => { document.getElementById('ann-cls-wrap').style.display = sel.value === 'class' ? '' : 'none'; };
      document.getElementById('ann-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api('/api/v1/admin/announcements', {
          method: 'POST',
          body: {
            scope: fd.get('scope'),
            targetId: fd.get('targetId') || '',
            text: fd.get('text'),
            detail: fd.get('detail') || '',
            tone: fd.get('tone'),
            speed: fd.get('speed'),
            closable: fd.get('closable') === 'on',
          },
        });
        toast('公告已发布并同步到所有教室');
        close();
        loadTabData('announcements');
      };
    },
  });
}

function openUploadPluginModal() {
  openModal('上传集控插件包', `
    <form id="plug-up-form">
      <div class="field">
        <label>选择插件文件（.ztplugin.json 或 manifest.json）</label>
        <input type="file" id="plug-file-input" accept=".json" />
      </div>
      <div class="field">
        <label>或直接粘贴插件 Manifest / Bundle JSON *</label>
        <textarea name="rawJson" id="plug-raw-json" rows="9" required placeholder='{"id":"school.my-plugin","name":"自定义插件","version":"1.0.0","author":"信息中心","permissions":["dock:capsule"],"dockCapsules":[...]}'></textarea>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">上传到集控插件仓库</button></div>
    </form>
  `, {
    wide: true,
    onMount: (close) => {
      document.getElementById('plug-file-input').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (f) document.getElementById('plug-raw-json').value = await f.text();
      };
      document.getElementById('plug-up-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const parsed = JSON.parse(document.getElementById('plug-raw-json').value);
          await api('/api/v1/admin/plugins', { method: 'POST', body: parsed });
          toast('插件已上传到仓库');
          close();
          loadTabData('plugins');
        } catch (err) { toast(`插件 JSON 无效：${err.message}`, true); }
      };
    },
  });
}

function openAssignPluginModal(plugin) {
  if (!plugin) return;
  const globalA = plugin.assignments.find((a) => a.scope === 'global');
  openModal(`配置插件分发 · ${plugin.name}`, `
    <form id="plug-assign-form">
      <div class="form-row">
        <div class="field">
          <label>下发范围</label>
          <select name="scope" id="pa-scope">
            <option value="global" ${!globalA || globalA.scope === 'global' ? 'selected' : ''}>全校所有设备</option>
            <option value="class">指定班级</option>
          </select>
        </div>
        <div class="field" id="pa-cls-wrap" style="display:none">
          <label>目标班级</label>
          <select name="targetId">${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field">
        <label>安装模式</label>
        <select name="mode">
          <option value="required" ${globalA?.mode === 'required' ? 'selected' : ''}>强制安装并锁定启用（不可卸载/关闭）</option>
          <option value="optional" ${globalA?.mode === 'optional' ? 'selected' : ''}>自动下发（允许教室手动开关）</option>
          <option value="blocked" ${globalA?.mode === 'blocked' ? 'selected' : ''}>强制禁用/卸载</option>
        </select>
      </div>
      <div class="field">
        <label>统一下发插件设置项预设（JSON 对象）</label>
        <textarea name="presetSettings" rows="5">${esc(JSON.stringify(globalA?.presetSettings || {}, null, 2))}</textarea>
      </div>
      <div class="switch-row">
        <div><div class="switch-title">锁定插件设置项</div><div class="switch-sub">禁止教室端自行覆盖上述预设参数</div></div>
        <label class="md-switch"><input type="checkbox" name="lockSettings" ${globalA?.lockSettings ? 'checked' : ''} /><span class="md-switch-track"></span></label>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">保存并推送到教室</button></div>
    </form>
  `, {
    onMount: (close) => {
      const sel = document.getElementById('pa-scope');
      sel.onchange = () => { document.getElementById('pa-cls-wrap').style.display = sel.value === 'class' ? '' : 'none'; };
      document.getElementById('plug-assign-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const presetSettings = JSON.parse(String(fd.get('presetSettings') || '{}'));
          await api(`/api/v1/admin/plugins/${encodeURIComponent(plugin.id)}/assignments`, {
            method: 'PUT',
            body: {
              assignments: [{
                scope: fd.get('scope'),
                targetId: fd.get('scope') === 'class' ? fd.get('targetId') : '',
                mode: fd.get('mode'),
                presetSettings,
                lockSettings: fd.get('lockSettings') === 'on',
              }],
            },
          });
          toast('插件远程分发策略已生效');
          close();
          loadTabData('plugins');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openUploadPackageModal() {
  openModal('手动上传安装包到集控镜像缓存', `
    <form id="pkg-up-form">
      <div class="form-row">
        <div class="field"><label>版本号 *</label><input type="text" name="version" required placeholder="例如 2.0.0" /></div>
        <div class="field">
          <label>目标平台 *</label>
          <select name="platform">
            <option value="windows">Windows (.exe / .zip)</option>
            <option value="linux">Linux (.deb / .tar.gz)</option>
          </select>
        </div>
      </div>
      <div class="field"><label>选择本地安装包文件 *</label><input type="file" name="file" required /></div>
      <div class="field"><label>更新说明</label><textarea name="notes" rows="3" placeholder="本版本更新内容…"></textarea></div>
      <div class="modal-actions"><button type="submit" class="btn filled">上传并缓存</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('pkg-up-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const file = fd.get('file');
        if (!file || !file.size) return toast('请选择安装包文件', true);
        try {
          const buf = await file.arrayBuffer();
          const qs = new URLSearchParams({
            version: fd.get('version'),
            platform: fd.get('platform'),
            fileName: file.name,
            notes: fd.get('notes') || '',
          });
          await api(`/api/v1/admin/updates/upload?${qs}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: new Uint8Array(buf),
          });
          toast('安装包已上传并完成 SHA-256 校验缓存');
          close();
          loadTabData('updates');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function render() {
  const root = document.getElementById('app');
  if (!state.status) return;
  if (!state.status.initialized) {
    root.innerHTML = renderSetupWizard();
  } else if (!state.status.authenticated) {
    root.innerHTML = renderLogin();
  } else {
    root.innerHTML = renderShell();
  }
  bindEvents();
}

async function bootstrap() {
  try {
    state.status = await api('/api/v1/admin/status');
    document.title = state.status.orgName ? `${state.status.orgName} · 集控管理后台` : '作业帖 · 集控管理后台';
    if (state.status.initialized && state.status.authenticated) {
      await loadTabData(state.tab);
    } else {
      render();
    }
  } catch (err) {
    toast(`无法连接服务器：${err.message}`, true);
  }
}

bootstrap();
