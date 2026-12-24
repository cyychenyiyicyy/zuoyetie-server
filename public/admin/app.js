const mount = new URL('../', import.meta.url).pathname.replace(/\/$/, '');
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
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l1.41 1.41"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

// U6: Clean 2-tier navigation — Daily Ops vs Advanced Settings
const NAV_ITEMS = [
  { group: '日常管理' },
  { id: 'dashboard', label: '概览', icon: 'dashboard' },
  { id: 'devices', label: '设备管理', icon: 'devices', badgeKey: 'pendingPairings' },
  { id: 'announcements', label: '通知管理', icon: 'announce' },
  { id: 'updates', label: '版本管理', icon: 'updates' },
  { group: '系统管理' },
  { id: 'classes', label: '班级管理', icon: 'classes' },
  { id: 'policies', label: '设备策略', icon: 'policy' },
  { id: 'plugins', label: '插件管理', icon: 'plugins' },
  { id: 'ai', label: 'AI 转发', icon: 'ai' },
  { id: 'system', label: '系统设置', icon: 'system' },
];

// U2: 100% Chinese display dictionaries
const TONE_ZH = { info: '普通通知', success: '喜报/完成', warning: '重要提醒', urgent: '紧急公告' };
const SPEED_ZH = { slow: '慢速', normal: '适中', fast: '快速' };
const CMD_ZH = {
  popup: '远程弹窗',
  sync_now: '立即同步',
  set_theme: '切换主题',
  clear_day: '清空指定日作业',
  reload_plugins: '重载插件',
  check_update: '检查更新',
  unenroll: '解除集控绑定',
};
const PERM_ZH = {
  'homework:read': '只读每日与近期多日作业及科目名',
  'subjects:read': '只读科目、作业本与常用词',
  'checkin:read': '只读作业登记、缺交与请假概况',
  'dock:page': '注册底栏独立页面',
  'dock:button': '注册底栏快捷按钮',
  'dock:capsule': '注册底栏实时信息胶囊',
  'banner:top': '显示顶部信息提示条',
  'board:widget': '在看板区域渲染插件微件',
  'settings:register': '注册插件设置表单',
  'ui:notify': '弹出底部轻提示条',
  'ui:modal': '弹出自定义对话框',
  'clipboard:write': '复制文本到剪贴板',
  'storage:kv': '读写插件私有持久化存储',
  'network:fetch': '运行时发起网络请求',
  'timer:schedule': '定时自动刷新数据',
  'theme:read': '读取当前主题与集控学校信息',
  'runtime:node': '运行本地 TypeScript/Node.js 脚本（集控下需管理员显式放行）',
};
const ASSIGN_MODE_ZH = { required: '强制安装', optional: '可选推荐', blocked: '禁止运行' };
const SOURCE_ZH = { default: '系统默认', global: '继承全校', class: '班级覆盖', device: '单机覆盖' };
const AUDIT_ZH = {
  'server.setup': '完成部署初始化',
  'admin.login': '管理员登录',
  'admin.password_change': '修改管理员密码（已吊销旧会话）',
  'org.update': '更新学校/服务基础信息',
  'class.create': '新建班级',
  'class.update': '更新班级信息/轮换凭证',
  'class.archive': '归档班级',
  'class.homework.update': '后台修改班级作业',
  'class.import_legacy': '导入旧版 homework.json',
  'class.archive_old': '按学期归档历史作业',
  'provisioning.create': '新增自动分班规则',
  'provisioning.delete': '删除自动分班规则',
  'pairing.approve': '批准 6 位配对码加入',
  'pairing.reject': '拒绝设备配对请求',
  'invite.create': '生成接入邀请串',
  'invite.revoke': '吊销接入邀请串',
  'invite.revoke_all': '吊销全部邀请串',
  'enroll.auto': '设备零接触自动分班接入',
  'enroll.invite': '设备凭邀请码接入',
  'enroll.class': '设备凭班级绑定码接入',
  'device.update': '修改设备名称/改绑班级',
  'device.revoke': '吊销并解绑设备',
  'device.unenroll': '设备主动退出集控',
  'device.clone_detected': '检测到疑似克隆凭证告警',
  'policy.update': '下发集控策略变更',
  'policy.rollback': '回滚集控策略版本',
  'announcement.create': '发布公告',
  'announcement.update': '修改顶部滚动公告',
  'announcement.delete': '删除顶部滚动公告',
  'command.popup': '推送即时远程弹窗',
  'command.sync_now': '下发立即同步指令',
  'command.set_theme': '远程切换教室主题',
  'command.clear_day': '下发清空指定日期作业指令',
  'command.reload_plugins': '下发重载插件指令',
  'command.check_update': '下发检查更新指令',
  'plugin.upload': '上传/更新托管插件',
  'plugin.install_official': '上架官方插件模板',
  'plugin.assign': '配置插件分发范围',
  'plugin.node_policy': '变更插件 Node 运行时审批',
  'plugin.delete': '移除托管插件',
  'updates.policy': '变更版本更新策略',
  'updates.sync_github': '从 GitHub 同步版本列表',
  'updates.cache': '缓存安装包至本服务器',
  'updates.upload': '手动上传安装包',
  'updates.delete_cache': '清理安装包缓存',
  'ai.config.update': '更新 AI 转发配置',
  'splash.update': '更新开屏图片',
  'system.backup': '导出全量一致备份包',
  'system.restore': '从备份包恢复数据库',
  'system.cleanup': '执行日志与缓存清理',
};

const state = {
  theme: (() => { try { return localStorage.getItem('zyt_admin_theme'); } catch { return ''; } })() || 'light',
  status: null,
  tab: location.hash.replace('#', '') || 'dashboard',
  drawerOpen: false,
  dashboard: null,
  classes: [],
  devices: [],
  pairings: [],
  invites: [],
  provRules: [],
  policyScope: 'global',
  policyTargetId: '',
  policyData: null,
  policyDirtyKeys: new Set(),
  announcements: [],
  commands: [],
  plugins: [],
  updatesData: null,
  aiConfig: null,
  aiStats: null,
  orgConfig: null,
  audits: [],
  logsData: null,
};

document.documentElement.dataset.theme = state.theme;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toast(msg, isError = false) {
  const root = document.getElementById('snackbar-root');
  const el = document.createElement('div');
  el.className = `snackbar ${isError ? 'error' : ''}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function copyText(text, label = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
  } catch {
    openModal('复制内容', `<textarea readonly>${esc(text)}</textarea>`);
  }
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  let body = opts.body;
  if (body && !(body instanceof Uint8Array) && !(body instanceof ArrayBuffer) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const res = await fetch(mount + path, { ...opts, headers, body, credentials: 'same-origin' });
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

function setupSwitches(root) {
  for (const input of root.querySelectorAll('.md-switch input')) {
    const row = input.closest('.switch-row');
    const title = row?.querySelector('.switch-title')?.firstChild?.textContent;
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', title || '启用公告');
    if (row) row.onclick = event => {
      if (!event.target.closest('button, a, label, input')) input.click();
    };
  }
}

function openModal(title, bodyHtml, { wide = false, onMount, onCancel } = {}) {
  const root = document.getElementById('modal-root');
  const previous = root.firstElementChild;
  const focus = document.activeElement;
  root.innerHTML = `
    <div class="modal-scrim">
      <div class="modal-dialog ${wide ? 'wide' : ''}" role="dialog" aria-label="${esc(title)}" aria-modal="true">
        <div class="modal-title">
          <span>${esc(title)}</span>
          <button class="btn text sm" data-dismiss>关闭</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  const layer = root.firstElementChild;
  const close = () => {
    if (!layer.isConnected) return;
    root.replaceChildren(...(previous ? [previous] : []));
    document.getElementById('app').inert = Boolean(previous);
    focus?.focus();
  };
  const cancel = () => { close(); onCancel?.(); };
  document.getElementById('app').inert = true;
  layer.querySelector('[data-dismiss]').onclick = cancel;
  layer.onclick = e => { if (e.target === layer) cancel(); };
  layer.onkeydown = e => { if (e.key === 'Escape') cancel(); };
  setupSwitches(layer);
  if (onMount) onMount(close);
  const firstField = layer.querySelector('input:not([type=hidden]), textarea, select, button[type=submit], #cfm-cancel');
  (firstField || layer.querySelector('button')).focus();
  return close;
}

function bindEditors() {
  document.querySelectorAll('[data-editor]').forEach(button => {
    button.onclick = () => {
      const id = button.dataset.editor;
      if (id === 'policy-form') state.policyDirtyKeys.clear();
      openModal(button.textContent.trim(), document.getElementById(id + '-template').innerHTML, {
        wide: ['policy-form','update-policy-form','org-form'].includes(id),
        onMount: bindEditorForm,
      });
    };
  });
}


// U4: Standardized high-risk confirmation dialog displaying exact affected scope!
function confirmDanger({ title, detail, impactText, confirmLabel = '确认执行' }) {
  return new Promise((resolve) => {
    openModal(title, `
      <div class="danger-box">
        <div style="font-weight:800;margin-bottom:4px">影响范围：${esc(impactText)}</div>
        <div>${esc(detail)}</div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn outlined" id="cfm-cancel">取消</button>
        <button type="button" class="btn danger" id="cfm-ok">${esc(confirmLabel)}</button>
      </div>
    `, {
      onCancel: () => resolve(false),
      onMount: (close) => {
        document.getElementById('cfm-cancel').onclick = () => { close(); resolve(false); };
        document.getElementById('cfm-ok').onclick = () => { close(); resolve(true); };
      },
    });
  });
}

const AUDIT_FIELD_ZH = {
  theme: '主题',
  lockTheme: '锁定主题',
  scale: '字号缩放',
  lockScale: '锁定字号',
  startupWindow: '启动窗口状态',
  lockStartupWindow: '锁定启动窗口',
  autoStart: '开机前台自启',
  autoStartWindow: '开机自启窗口',
  lockSettings: '锁定设置页',
  settingsPin: '设置解锁 PIN',
  settingsPinHash: '设置解锁 PIN',
  readOnlyMode: '只读模式',
  allowAiLab: '允许 AI 语音/解析',
  allowVoiceAi: '允许语音转写',
  allowCardStudio: '允许自定义卡片',
  lockCardStyles: '锁定卡片样式',
  lockSubjects: '锁定科目列表',
  allowClearDay: '允许清空当日',
  allowWipeData: '允许清空全部数据',
  allowMiniMode: '允许紧凑小窗',
  allowLocalPlugins: '允许本地插件',
  allowNodePlugins: '允许 Node 插件',
  lockUnenroll: '锁定退出集控',
  syncIntervalSec: '同步间隔（秒）',
  seatCount: '班级座位数',
  excludedSeats: '排除座号',
  managedSubjects: '统一科目',
  managedWords: '统一常用词',
  cardStylePreset: '卡片风格预设',
  cardStyleCustom: '自定义卡片样式',
  customTitleBadge: '顶部角标',
  localExitPin: '离线应急退出 PIN',
  localExitPinHash: '离线应急退出 PIN',
  exitProtected: '退出集控保护',
  beforeName: '原名称',
  afterName: '新名称',
  publicRead: '公开只读',
  toVersion: '目标版本',
  newVersion: '新版本号',
  count: '数量',
};

function formatAuditDetail(a) {
  const d = a.detail || {};
  if (d.diff && typeof d.diff === 'object') {
    const entries = Object.entries(d.diff).slice(0, 4).map(([k, v]) => `${AUDIT_FIELD_ZH[k] || k}: ${JSON.stringify(v.before)} 改为 ${JSON.stringify(v.after)}`);
    return entries.length ? entries.join('；') : `策略版本 v${d.version || ''}`;
  }
  if (d.before && d.after) {
    return `${JSON.stringify(d.before)} 改为 ${JSON.stringify(d.after)}`;
  }
  if (d.beforeMode !== undefined && d.afterMode !== undefined) {
    return `模式 ${d.beforeMode} 改为 ${d.afterMode}${d.targetVersion ? ` (v${d.targetVersion})` : ''}`;
  }
  if (d.text) return String(d.text);
  if (d.name) return String(d.name);
  if (d.className) return String(d.className);
  if (d.reportedMachineId) return `异常机器ID: ${d.reportedMachineId} (${d.ip || ''})`;
  return a.target || '—';
}

function countDevicesForScope(scope, targetId) {
  if (scope === 'global') return state.devices.length;
  if (scope === 'class') return state.devices.filter((d) => d.classId === targetId).length;
  if (scope === 'device') return 1;
  return 0;
}

async function loadTabData(tab = state.tab) {
  try {
    if (tab === 'dashboard') {
      state.dashboard = await api('/api/v1/admin/dashboard');
    } else if (tab === 'classes') {
      const [classes, devices] = await Promise.all([api('/api/v1/admin/classes'), api('/api/v1/admin/devices')]);
      state.classes = classes;
      state.devices = devices;
    } else if (tab === 'devices') {
      const [classes, devices, pairings, invites, provRules] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/pairings'),
        api('/api/v1/admin/invites'),
        api('/api/v1/admin/provisioning-rules'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.pairings = pairings;
      state.invites = invites;
      state.provRules = provRules;
    } else if (tab === 'policies') {
      const [classes, devices] = await Promise.all([api('/api/v1/admin/classes'), api('/api/v1/admin/devices')]);
      state.classes = classes;
      state.devices = devices;
      if (state.policyScope === 'class' && !state.policyTargetId && classes[0]) state.policyTargetId = classes[0].id;
      if (state.policyScope === 'device' && !state.policyTargetId && devices[0]) state.policyTargetId = devices[0].id;
      const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
      state.policyData = await api(`/api/v1/admin/policies?${qs}`);
      state.policyDirtyKeys = new Set();
    } else if (tab === 'announcements' || tab === 'commands') {
      const [classes, devices, announcements, commands] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/announcements'),
        api('/api/v1/admin/commands'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.announcements = announcements;
      state.commands = commands;
    } else if (tab === 'plugins') {
      const [classes, devices, plugins] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/plugins'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.plugins = plugins;
    } else if (tab === 'updates') {
      const [classes, devices, updatesData] = await Promise.all([
        api('/api/v1/admin/classes'),
        api('/api/v1/admin/devices'),
        api('/api/v1/admin/updates/policy'),
      ]);
      state.classes = classes;
      state.devices = devices;
      state.updatesData = updatesData;
    } else if (tab === 'ai') {
      const [aiConfig, aiStats] = await Promise.all([
        api('/api/v1/admin/ai/config'),
        api('/api/v1/admin/ai/stats?days=7'),
      ]);
      state.aiConfig = aiConfig;
      state.aiStats = aiStats;
    } else if (tab === 'system') {
      const [orgConfig, audits, logsData, splash] = await Promise.all([
        api('/api/v1/admin/org'),
        api('/api/v1/admin/audit?limit=80'),
        api('/api/v1/admin/logs?limit=80'),
        api('/api/v1/admin/splash'),
      ]);
      state.orgConfig = orgConfig;
      state.splashEnabled = splash.enabled;
      state.audits = audits;
      state.logsData = logsData;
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
            <h1 style="margin:0;font-size:22px;font-weight:800">初始化作业帖</h1>

          </div>
        </div>
        <form id="setup-form">
          <div class="form-row">
            <div class="field">
              <label>服务名称 *</label>
              <input type="text" name="orgName" required placeholder="例如：示例中学 作业帖集控" />

            </div>
            <div class="field">
              <label>副标题</label>
              <input type="text" name="orgSubtitle" value="" />
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>管理员账号 *</label>
              <input type="text" name="username" required value="admin" />
            </div>
            <div class="field">
              <label>管理员密码（至少 8 位）*</label>
              <input type="password" name="password" required minlength="8" placeholder="请设置 8 位以上强密码" />
            </div>
          </div>
          <div class="field">
            <label>应急离线退出集控 PIN / 解除口令（建议设置）</label>
            <input type="password" name="unenrollCode" placeholder="服务器宕机时可在教室本地凭此口令应急脱管" />
          </div>
          <div class="field">
            <label>快速创建首批班级（每行一个，默认开启隐私保护）</label>
            <textarea name="classes" rows="4" placeholder="高一(1)班&#10;高一(2)班&#10;高一(3)班">高一(1)班
高一(2)班
高一(3)班</textarea>
          </div>
          <div class="switch-row">
            <div>
              <div class="switch-title">允许客户端 6 位配对码审批加入</div>

            </div>
            <label class="md-switch"><input type="checkbox" name="allowPairingCode" checked /><span class="md-switch-track"></span></label>
          </div>
          <div style="margin-top:20px;display:flex;justify-content:flex-end">
            <button type="submit" class="btn filled">完成初始化并进入后台</button>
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
            <h1 style="margin:0;font-size:21px;font-weight:800">作业帖管理后台</h1>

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
            <a href="${mount}/" class="btn text">返回网页版作业帖</a>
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
  const updModeMap = {
    off: '未强制',
    latest: '强制最新正式版',
    pinned: `强制指定 v${d.updatePolicy.targetVersion || '?'}`,
    rollback: `回滚至 v${d.updatePolicy.targetVersion || '?'}`,
  };
  return `
    ${m.cloneAlertCount > 0 ? `
      <div class="danger-box" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><strong>安全告警：检测到 ${m.cloneAlertCount} 台设备存在疑似克隆凭证！</strong> 可能是系统还原/镜像复制导致两台机器共用同一 Token。</div>
        <button class="btn danger sm" data-nav="devices">处理</button>
      </div>
    ` : ''}
    ${m.pendingPairings > 0 ? `
      <div class="card hero" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
        <div>
          <div style="font-weight:800;font-size:16px">有 ${m.pendingPairings} 台教室设备正在等待配对审批</div>

        </div>
        <button class="btn filled" data-nav="devices">立即审批设备</button>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon">${ICONS.devices}</div><div class="kpi-label">在线教室设备</div></div>
        <div class="kpi-value tabular">${m.onlineDevices} <span style="font-size:16px;font-weight:600" class="muted">/ ${m.totalDevices}</span></div>

      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon secondary">${ICONS.classes}</div><div class="kpi-label">活跃班级 / 今日作业</div></div>
        <div class="kpi-value tabular">${m.totalClasses} <span style="font-size:16px;font-weight:600" class="muted">班 · ${m.todayHomeworkTotal} 条</span></div>

      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon tertiary">${ICONS.updates}</div><div class="kpi-label">更新策略</div></div>
        <div class="kpi-value" style="font-size:20px;margin-top:4px">${esc(updModeMap[d.updatePolicy.mode] || '未强制')}</div>
        <div class="kpi-hint">已缓存 ${m.cachedPackages} 个包（${fmtBytes(m.cachedPackageBytes)}）</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-top"><div class="kpi-icon warning">${ICONS.plugins}</div><div class="kpi-label">托管插件 / 生效公告</div></div>
        <div class="kpi-value tabular">${m.hostedPlugins} <span style="font-size:16px;font-weight:600" class="muted">插件 · ${m.activeAnnouncements} 公告</span></div>
        <div class="kpi-hint">磁盘总占用 ${fmtBytes(d.disk?.totalBytes || 0)}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">班级概况</h3>
        </div>
        <button class="btn tonal sm" data-nav="classes">管理班级</button>
      </div>
      ${d.classSummaries.length === 0
        ? '<div class="empty-state">暂无班级</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>班级名称</th><th>年级</th><th>在线设备</th><th>今日作业</th><th>隐私状态</th><th>快捷访问</th></tr></thead>
          <tbody>
            ${d.classSummaries.map((c) => `
              <tr>
                <td><strong>${esc(c.name)}</strong></td>
                <td class="muted">${esc(c.grade || '—')}</td>
                <td class="tabular"><span class="chip ${c.onlineDevices > 0 ? 'primary' : ''}">${c.onlineDevices} / ${c.totalDevices} 台</span></td>
                <td class="tabular">${c.todayCount} 项</td>
                <td><span class="chip ${c.publicRead ? 'warning' : 'secondary'}">${c.publicRead ? '公开摘要（近7天）' : '私有保护'}</span></td>
                <td><a class="btn text sm" href="${mount}/c/${encodeURIComponent(c.slug)}" target="_blank">桌面看板</a> <a class="btn text sm" href="${mount}/m/?class=${encodeURIComponent(c.slug)}" target="_blank">手机版</a></td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>

    <div class="card">
      <div class="card-head"><h3 class="card-title">最近操作</h3><button class="btn text sm" data-nav="system">查看全部审计</button></div>
      <div class="table-wrap"><table class="md-table">
        <thead><tr><th>时间</th><th>操作人</th><th>操作内容</th><th>变更详情</th></tr></thead>
        <tbody>
          ${d.recentAudits.map((a) => `
            <tr>
              <td class="muted tabular" style="font-size:12px">${fmtTime(a.createdAt)}</td>
              <td>${esc(a.actor)}</td>
              <td><strong>${esc(AUDIT_ZH[a.action] || a.action)}</strong></td>
              <td class="muted" style="font-size:12.5px">${esc(formatAuditDetail(a))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table></div>
    </div>
  `;
}

function renderClasses() {
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">班级列表</h3>
        </div>
        <button class="btn filled" id="btn-new-class">${ICONS.plus} 新建班级</button>
      </div>
      ${state.classes.length === 0
        ? '<div class="empty-state">暂无班级</div>'
        : `<div class="grid-3">
          ${state.classes.map((c) => `
            <div class="card tonal" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                <div>
                  <div style="font-size:16px;font-weight:800">${esc(c.name)}</div>
                  <div class="muted" style="font-size:12px">${esc(c.grade || '未分年级')} · /c/${esc(c.slug)} · ${fmtBytes(c.boardBytes)}</div>
                </div>
                <span class="chip ${c.publicRead ? 'warning' : 'secondary'}">${c.publicRead ? '公开摘要' : '私有保护'}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <span class="chip primary tabular">设备 ${c.deviceCount} 台</span>
                <span class="chip tertiary tabular">今日 ${c.todayCount} 项</span>
              </div>
              <div class="code-pill-row">
                <div class="code-pill-line"><span>只读码</span><code class="mono">${esc(c.readCode)}</code><button class="btn text sm" data-copy-raw="${esc(c.readCode)}">复制</button></div>
                <div class="code-pill-line"><span>编辑码</span><code class="mono">${esc(c.editCode)}</code><button class="btn text sm" data-copy-raw="${esc(c.editCode)}">复制</button></div>
                <div class="code-pill-line"><span>教室绑定码</span><code class="mono">${esc(c.enrollCode)}</code><button class="btn text sm" data-copy-raw="${esc(c.enrollCode)}">复制</button></div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px">
                <a class="btn tonal sm" href="${mount}/c/${encodeURIComponent(c.slug)}" target="_blank">看板</a>
                <button class="btn outlined sm" data-edit-class="${esc(c.id)}">编辑</button>
                <button class="btn outlined sm" data-rotate-code="${esc(c.id)}">轮换三码</button>
                <button class="btn outlined sm" data-import-legacy="${esc(c.id)}">导入旧数据</button>
                <button class="btn outlined sm" data-archive-old="${esc(c.id)}">学期归档</button>
                <button class="btn text sm" data-archives="${esc(c.id)}">查看与恢复</button>
                <button class="btn text sm" style="color:var(--md-error)" data-del-class="${esc(c.id)}">归档班级</button>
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
  const origin = (location.origin + mount);
  const linuxCmd = `curl -fsSL ${origin}/install.sh | ZYT_INVITE=替换为邀请码 bash`;
  const winCmd = `$env:ZYT_INVITE=\'替换为邀请码\'; irm ${origin}/install.ps1 | iex`;
  return `
    <div class="card hero">
      <div class="card-head">
        <div>
          <h3 class="card-title">安装客户端</h3>
        </div>
      </div>
      <div class="grid-2">
        <div>
          <div class="muted" style="font-size:12.5px;margin-bottom:6px">Linux</div>
          <div class="copy-box"><code>${esc(linuxCmd)}</code><button class="btn tonal sm" data-copy-raw="${esc(linuxCmd)}">复制命令</button></div>
        </div>
        <div>
          <div class="muted" style="font-size:12.5px;margin-bottom:6px">Windows PowerShell</div>
          <div class="copy-box"><code>${esc(winCmd)}</code><button class="btn tonal sm" data-copy-raw="${esc(winCmd)}">复制命令</button></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">待审批设备</h3>
        </div>
        <button class="btn outlined sm" id="btn-refresh-devices">${ICONS.refresh} 刷新队列</button>
      </div>
      ${pending.length === 0
        ? '<div class="muted" style="padding:6px 0">当前没有等待审批的设备。</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>配对码</th><th>设备</th><th>IP / MAC / 版本</th><th>操作</th></tr></thead>
          <tbody>
            ${pending.map((p) => `
              <tr>
                <td><span class="pair-code">${esc(p.displayCode)}</span></td>
                <td><strong>${esc(p.deviceName)}</strong><div class="muted" style="font-size:12px">${esc(p.platform || '桌面端')} ${esc(p.osVersion || '')}</div></td>
                <td class="mono" style="font-size:12px">${esc(p.ip)}<div class="muted">${esc(p.macAddress || '未上报MAC')} · v${esc(p.appVersion || '?')}</div></td>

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

    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">自动分班</h3>
          </div>
          <button class="btn tonal sm" id="btn-new-prov">${ICONS.plus} 新增规则</button>
        </div>
        ${state.provRules.length === 0
          ? '<div class="muted">暂未配置自动分班规则</div>'
          : `<div class="table-wrap"><table class="md-table">
            <thead><tr><th>类型</th><th>匹配值</th><th>目标班级</th><th>操作</th></tr></thead>
            <tbody>
              ${state.provRules.map((r) => `
                <tr>
                  <td><span class="chip">${esc(r.matchType.toUpperCase())}</span></td>
                  <td class="mono">${esc(r.pattern)}</td>
                  <td><strong>${esc(r.className)}</strong></td>
                  <td><button class="btn text sm" style="color:var(--md-error)" data-del-prov="${esc(r.id)}">删除</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table></div>`
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">邀请码</h3>
          </div>
          <div style="display:flex;gap:6px">
            ${state.invites.length > 0 ? '<button class="btn outlined sm" style="color:var(--md-error)" id="btn-revoke-all-invites">全部吊销</button>' : ''}
            <button class="btn tonal sm" id="btn-new-invite">${ICONS.plus} 生成邀请</button>
          </div>
        </div>
        ${state.invites.length === 0
          ? '<div class="muted">暂无活跃邀请串</div>'
          : `<div class="table-wrap"><table class="md-table">
            <thead><tr><th>范围</th><th>用量</th><th>操作</th></tr></thead>
            <tbody>
              ${state.invites.map((i) => `
                <tr>
                  <td><strong>${esc(i.label || '接入邀请')}</strong><div class="muted" style="font-size:12px">${esc(i.className)} · ${esc(i.code)}</div></td>
                  <td class="tabular">${i.usedCount} / ${i.maxUses || '不限'}</td>
                  <td style="white-space:nowrap">
                    <button class="btn outlined sm" data-copy-bundle="${esc(i.joinBundle)}">复制串</button>
                    <button class="btn text sm" style="color:var(--md-error)" data-del-invite="${esc(i.id)}">吊销</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table></div>`
        }
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">已接入设备</h3>
        </div>
      </div>
      ${state.devices.length === 0
        ? '<div class="empty-state">暂无已绑定设备</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>状态</th><th>设备名称 / 硬件标识</th><th>所属班级</th><th>版本 / 系统</th><th>最近心跳</th><th>操作</th></tr></thead>
          <tbody>
            ${state.devices.map((d) => `
              <tr>
                <td>
                  <span class="chip ${d.online ? 'primary' : ''}"><span class="dot ${d.online ? 'online' : 'offline'}"></span> ${d.online ? '在线' : '离线'}</span>
                  ${d.cloneAlert ? '<div style="margin-top:4px"><span class="chip error">疑似克隆告警</span></div>' : ''}
                </td>
                <td>
                  <strong>${esc(d.name)}</strong>
                  <div class="mono muted" style="font-size:11.5px">${esc(d.ip)}${d.macAddress ? ` · ${esc(d.macAddress)}` : ''}</div>
                </td>
                <td>${esc(d.className || '未分配')}</td>
                <td>
                  <span class="chip">v${esc(d.appVersion || '?')}</span> <span class="muted">${esc(d.platform || '')} · ${esc(d.meta?.installType || '')}</span>
                  <div>${esc(d.meta?.updateStatus || '')}</div>
                  ${Array.isArray(d.rejections) && d.rejections.length > 0
                    ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px">${d.rejections.map((r) => `<span class="chip error" title="${esc(r)}">已拒项：${esc(r)}</span>`).join('')}</div>`
                    : ''}
                </td>
                <td class="muted tabular" style="font-size:12px">${fmtTime(d.lastSeenAt)}</td>
                <td style="white-space:nowrap">
                  <button class="btn tonal sm" data-edit-dev="${esc(d.id)}">改绑</button>
                  <button class="btn outlined sm" data-sync-dev="${esc(d.id)}">同步</button>
                  ${d.cloneAlert ? `<button class="btn outlined sm" data-clear-clone="${esc(d.id)}">忽略告警</button>` : ''}
                  <button class="btn danger sm" data-revoke-dev="${esc(d.id)}">解绑</button>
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
  const patch = pd.patch || {};
  const sources = pd.layerSources || {};
  const scope = state.policyScope;
  const isGlobal = scope === 'global';

  const badgeOf = (key) => {
    const src = sources[key] || 'default';
    const isOverriddenHere = !isGlobal && Object.prototype.hasOwnProperty.call(patch, key);
    const label = isOverriddenHere ? (scope === 'class' ? '本班覆盖' : '本机覆盖') : (SOURCE_ZH[src] || src);
    const resetBtn = isOverriddenHere
      ? ` <button type="button" class="btn text sm" style="padding:1px 6px;font-size:11px" data-clear-pol-key="${esc(key)}">恢复继承</button>`
      : '';
    return `<span class="source-tag ${isOverriddenHere ? 'override' : ''}">${esc(label)}</span>${resetBtn}`;
  };

  const sw = (name, title, val) => `
    <div class="switch-row">
      <div>
        <div class="switch-title">${title}${badgeOf(name)}</div>

      </div>
      <label class="md-switch"><input type="checkbox" name="${name}" data-pol-key="${name}" ${val ? 'checked' : ''} /><span class="md-switch-track"></span></label>
    </div>`;

  const affectedCount = countDevicesForScope(scope, state.policyTargetId);

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">策略范围</h3>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <div class="segmented">
            <button type="button" class="${scope === 'global' ? 'active' : ''}" data-pol-scope="global">全校</button>
            <button type="button" class="${scope === 'class' ? 'active' : ''}" data-pol-scope="class">按班级</button>
            <button type="button" class="${scope === 'device' ? 'active' : ''}" data-pol-scope="device">按设备</button>
          </div>
          ${scope === 'class' ? `
            <select id="policy-target-select" style="width:auto;min-width:170px">
              ${state.classes.map((c) => `<option value="${esc(c.id)}" ${state.policyTargetId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          ` : scope === 'device' ? `
            <select id="policy-target-select" style="width:auto;min-width:200px">
              ${state.devices.map((d) => `<option value="${esc(d.id)}" ${state.policyTargetId === d.id ? 'selected' : ''}>${esc(d.name)} (${esc(d.className || '未分班')})</option>`).join('')}
            </select>
          ` : ''}
          <button type="button" class="btn outlined sm" id="btn-pol-history">历史版本</button>
        </div>
      </div>

        <div class="editor-row"><span>影响 ${affectedCount} 台设备</span><button class="btn tonal" data-editor="policy-form">编辑策略</button></div>
        <template id="policy-form-template">
      <form id="policy-form">
        <div class="grid-2">
          <div class="card tonal">
            <h4 style="margin:0 0 12px">外观与启动</h4>
            <div class="form-row">
              <div class="field">
                <label>统一界面主题${badgeOf('theme')}</label>
                <select name="theme" data-pol-key="theme">
                  <option value="" ${!eff.theme ? 'selected' : ''}>不强制（保持本机）</option>
                  <option value="light" ${eff.theme === 'light' ? 'selected' : ''}>白板（浅色）</option>
                  <option value="dark" ${eff.theme === 'dark' ? 'selected' : ''}>黑板（深色护眼）</option>
                  <option value="christmas" ${eff.theme === 'christmas' ? 'selected' : ''}>暖冬圣诞</option>
                </select>
              </div>
              <div class="field">
                <label>启动窗口${badgeOf('startupWindow')}</label>
                <select name="startupWindow" data-pol-key="startupWindow">
                  <option value="" ${!eff.startupWindow ? 'selected' : ''}>不强制</option>
                  <option value="normal" ${eff.startupWindow === 'normal' ? 'selected' : ''}>普通窗口</option>
                  <option value="maximized" ${eff.startupWindow === 'maximized' ? 'selected' : ''}>最大化</option>
                  <option value="fullscreen" ${eff.startupWindow === 'fullscreen' ? 'selected' : ''}>全屏展示</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label>字号缩放 (0.80–1.80)${badgeOf('scale')}</label>
                <input type="number" step="0.05" min="0.8" max="1.8" name="scale" data-pol-key="scale" value="${eff.scale ?? ''}" placeholder="留空不覆盖" />
              </div>
              <div class="field">
                <label>顶栏标语徽章${badgeOf('customTitleBadge')}</label>
                <input type="text" name="customTitleBadge" data-pol-key="customTitleBadge" value="${esc(eff.customTitleBadge || '')}" placeholder="例如：距离高考 100 天" />
              </div>
            </div>
            <div class="form-row">
              <div class="field">
                <label>统一卡片风格（节日/活动）${badgeOf('cardStylePreset')}</label>
                <select name="cardStylePreset" data-pol-key="cardStylePreset">
                  <option value="" ${!eff.cardStylePreset ? 'selected' : ''}>跟随设备</option>
                  <option value="holiday_christmas" ${eff.cardStylePreset === 'holiday_christmas' ? 'selected' : ''}>节日暖冬统一风格</option>
                  <option value="classic_green" ${eff.cardStylePreset === 'classic_green' ? 'selected' : ''}>经典墨绿校园风格</option>
                  <option value="warm_paper" ${eff.cardStylePreset === 'warm_paper' ? 'selected' : ''}>护眼暖纸风格</option>
                  <option value="ocean_blue" ${eff.cardStylePreset === 'ocean_blue' ? 'selected' : ''}>清朗蔚蓝风格</option>
                </select>

              </div>
              <div class="field">
                <label>开机前台启动窗口${badgeOf('autoStartWindow')}</label>
                <select name="autoStartWindow" data-pol-key="autoStartWindow">
                  <option value="fullscreen" ${eff.autoStartWindow === 'fullscreen' ? 'selected' : ''}>开机全屏展示</option>
                  <option value="maximized" ${eff.autoStartWindow === 'maximized' ? 'selected' : ''}>开机最大化</option>
                  <option value="normal" ${eff.autoStartWindow === 'normal' ? 'selected' : ''}>开机普通窗口</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label>开机自启${badgeOf('autoStart')}</label>
              <select name="autoStart" data-pol-key="autoStart">
                <option value="" ${eff.autoStart === null || eff.autoStart === undefined ? 'selected' : ''}>跟随设备</option>
                <option value="true" ${eff.autoStart === true ? 'selected' : ''}>开启</option>
                <option value="false" ${eff.autoStart === false ? 'selected' : ''}>关闭</option>
              </select>
            </div>
            ${sw('lockTheme', '锁定界面主题', eff.lockTheme)}
            ${sw('lockScale', '锁定整屏字号缩放', eff.lockScale)}
            ${sw('lockStartupWindow', '锁定启动窗口状态', eff.lockStartupWindow)}
            ${sw('allowCardStudio', '允许使用卡片工坊', eff.allowCardStudio !== false)}
            ${sw('lockCardStyles', '锁定卡片样式', eff.lockCardStyles)}
          </div>

          <div class="card tonal">
            <h4 style="margin:0 0 12px">功能权限</h4>
            ${sw('allowAiLab', '允许「全天课堂 AI 识别」', eff.allowAiLab !== false)}
            ${sw('allowVoiceAi', '允许长按「口述添加作业」', eff.allowVoiceAi !== false)}
            ${sw('lockSubjects', '锁定科目与常用词设置', eff.lockSubjects)}
            ${sw('allowClearDay', '允许清空当日作业', eff.allowClearDay !== false)}
            ${sw('allowWipeData', '允许「抹掉全部本地数据」', eff.allowWipeData)}
            ${sw('allowMiniMode', '允许切换置顶紧凑小窗', eff.allowMiniMode !== false)}
            ${sw('allowLocalPlugins', '允许本地自装插件', eff.allowLocalPlugins !== false)}
            ${sw('allowNodePlugins', '允许运行插件脚本', eff.allowNodePlugins)}
            ${sw('lockSettings', '开启设置页 PIN 锁', eff.lockSettings)}
            ${sw('lockUnenroll', '锁定退出集控权限', eff.lockUnenroll)}
            ${sw('readOnlyMode', '只读模式', eff.readOnlyMode)}
            <div class="form-row" style="margin-top:10px">
              <div class="field">
                <label>设置页解锁 PIN（留空不变）${badgeOf('settingsPinHash')}</label>
                <input type="password" name="settingsPin" data-pol-key="settingsPin" placeholder="${eff.hasSettingsPin ? '已配置 PIN（输入新值覆盖）' : '4-16 位数字或字母'}" />
              </div>
              <div class="field">
                <label>离线应急退出 PIN（留空继承全局）${badgeOf('localExitPinHash')}</label>
                <input type="password" name="localExitPin" data-pol-key="localExitPin" placeholder="${eff.hasLocalExitPin ? '已配置离线应急 PIN' : '服务器宕机时离线脱管用'}" />
              </div>
            </div>
          </div>
        </div>

        <div class="card tonal" style="margin-top:16px">
          <h4 style="margin:0 0 12px">同步与班级设置</h4>
          <div class="form-row">
            <div class="field">
              <label>自动同步周期（秒，5–300）${badgeOf('syncIntervalSec')}</label>
              <input type="number" min="5" max="300" name="syncIntervalSec" data-pol-key="syncIntervalSec" value="${eff.syncIntervalSec ?? 30}" />
            </div>
            <div class="field">
              <label>统一班级座位数${badgeOf('seatCount')}</label>
              <input type="number" min="1" max="200" name="seatCount" data-pol-key="seatCount" value="${eff.seatCount ?? ''}" placeholder="留空不覆盖" />
            </div>
            <div class="field">
              <label>统一排除座号（逗号分隔）${badgeOf('excludedSeats')}</label>
              <input type="text" name="excludedSeats" data-pol-key="excludedSeats" value="${Array.isArray(eff.excludedSeats) ? eff.excludedSeats.join(',') : ''}" placeholder="例如 12, 30" />
            </div>
          </div>
          <div class="form-row">
            <div class="field">
              <label>统一自定义科目 JSON（可选）${badgeOf('managedSubjects')}</label>
              <textarea name="managedSubjects" data-pol-key="managedSubjects" rows="2" placeholder='例如 [{"id":"custom-tech","name":"信息","short":"信","icon":0,"color":2}]'>${eff.managedSubjects ? esc(JSON.stringify(eff.managedSubjects)) : ''}</textarea>
            </div>
            <div class="field">
              <label>统一常用词库 JSON（可选）${badgeOf('managedWords')}</label>
              <textarea name="managedWords" data-pol-key="managedWords" rows="2" placeholder='例如 {"math":["导学案","错题本"],"english":["听力","默写"]}'>${eff.managedWords ? esc(JSON.stringify(eff.managedWords)) : ''}</textarea>
            </div>
          </div>
        </div>

        <div class="sticky-save-bar">
          <div>
            <strong>当前作用范围：${scope === 'global' ? '全校' : scope === 'class' ? '班级覆盖' : '单机覆盖'}</strong>
            <span class="muted" style="margin-left:8px;font-size:13px">预计影响 ${affectedCount} 台终端 · 当前版本 v${pd.version || 0}</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <input type="text" name="_note" placeholder="变更备注（可选）" style="width:200px;padding:7px 12px" />
            <button type="submit" class="btn filled">保存策略</button>
          </div>
        </div>
      </form>
        </template>
    </div>
  `;
}

function renderAnnouncementsAndCommands() {
  const active = state.announcements.filter((a) => a.enabled);
  const preview = active[0];
  const classNameOf = (id) => state.classes.find((c) => c.id === id)?.name || id;
  return `
    ${preview ? `
      <div class="card">
        <div class="card-sub" style="margin-bottom:8px">公告预览</div>
        <div class="marquee-preview ${esc(preview.tone)}">
          <span class="chip">${esc(preview.scope === 'global' ? '全校公告' : classNameOf(preview.targetId))}</span>
          <div class="marquee-track"><span class="marquee-text">${esc(preview.text)}</span></div>
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">公告列表</h3>
        </div>
        <button class="btn filled" id="btn-new-ann">${ICONS.plus} 发布公告</button>
      </div>
      ${state.announcements.length === 0
        ? '<div class="empty-state">暂无公告</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>状态</th><th>范围</th><th>级别</th><th>滚动内容</th><th>滚动速度</th><th>操作</th></tr></thead>
          <tbody>
            ${state.announcements.map((a) => `
              <tr>
                <td><label class="md-switch"><input type="checkbox" data-toggle-ann="${esc(a.id)}" ${a.enabled ? 'checked' : ''} /><span class="md-switch-track"></span></label></td>
                <td>${a.scope === 'global' ? '<span class="chip primary">全校</span>' : `<span class="chip secondary">${esc(classNameOf(a.targetId))}</span>`}</td>
                <td><span class="chip ${a.tone === 'urgent' ? 'error' : a.tone === 'warning' ? 'warning' : a.tone === 'success' ? 'secondary' : 'tertiary'}">${esc(TONE_ZH[a.tone] || a.tone)}</span></td>
                <td><strong>${esc(a.text)}</strong>${a.detail ? `<div class="muted" style="font-size:12px">${esc(a.detail.slice(0, 80))}</div>` : ''}</td>
                <td>${esc(SPEED_ZH[a.speed] || a.speed)}</td>
                <td><button class="btn danger sm" data-del-ann="${esc(a.id)}">删除</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`
      }
    </div>

    <div class="grid-2">
      <div class="card">

        <div class="editor-row"><button class="btn tonal" data-editor="popup-form">发送弹窗</button></div>
        <template id="popup-form-template">
        <form id="popup-form">
          <div class="form-row">
            <div class="field">
              <label>投放范围</label>
              <select name="scope" id="popup-scope" required>
            <option value="" selected disabled>请选择投放范围</option>
                <option value="global">全校（${state.devices.length} 台）</option>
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
            <div class="field"><label>弹窗标题 *</label><input type="text" name="title" required placeholder="例如：紧急通知 · 下午大课间调整" /></div>
            <div class="field">
              <label>提醒级别</label>
              <select name="severity">
                <option value="info">普通通知</option>
                <option value="warning">重要提醒</option>
                <option value="urgent">紧急强提醒</option>
                <option value="celebration">喜报/祝贺</option>
              </select>
            </div>
          </div>
          <div class="field"><label>弹窗正文内容 *</label><textarea name="message" required placeholder="填写要展示在教室大屏的通知内容…"></textarea></div>
          <div class="form-row">
            <div class="field"><label>阅读倒计时（秒，0 为可立即关闭）</label><input type="number" name="countdownSec" min="0" max="60" value="0" /></div>
            <div class="field"><label>确认按钮文案</label><input type="text" name="confirmLabel" value="我知道了" /></div>
          </div>
          <button type="submit" class="btn filled">${ICONS.popup} 发送</button>
        </form>
        </template>
      </div>

      <div class="card">

        <div class="editor-row"><button class="btn tonal" data-editor="quick-cmd-form">发送指令</button></div>
        <template id="quick-cmd-form-template">
        <form id="quick-cmd-form">
          <div class="form-row">
            <div class="field">
              <label>指令动作</label>
              <select name="type" id="qcmd-type">
                <option value="sync_now">立即同步作业与策略</option>
                <option value="check_update">立即检查应用更新</option>
                <option value="reload_plugins">重载集控插件</option>
                <option value="set_theme">远程切换主题</option>
                <option value="clear_day">清空指定日期作业（高危）</option>
              </select>
            </div>
            <div class="field">
              <label>目标班级</label>
              <select name="classId" required>
                <option value="" disabled selected>请选择目标班级或全校</option>
                <option value="__all__">全校（${state.devices.length} 台）</option>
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
          <div class="field" id="qcmd-date-wrap" style="display:none">
            <label>指定要清空的日期（必填，防止次日误清空）*</label>
            <input type="date" name="date" value="${todayIso()}" />
          </div>
          <button type="submit" class="btn tonal">发送指令</button>
        </form>
        </template>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3 class="card-title">发送记录</h3></div>
      ${state.commands.length === 0
        ? '<div class="empty-state">暂未下发过远程指令</div>'
        : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>时间</th><th>指令类型</th><th>范围</th><th>内容摘要</th><th>已读回执</th></tr></thead>
          <tbody>
            ${state.commands.map((c) => {
              const pct = c.targetTotal > 0 ? Math.min(100, Math.round((c.ackCount / c.targetTotal) * 100)) : 0;
              return `
                <tr>
                  <td class="muted tabular" style="font-size:12px">${fmtTime(c.createdAt)}</td>
                  <td><span class="chip tertiary">${esc(CMD_ZH[c.type] || c.type)}</span></td>
                  <td>${c.scope === 'global' ? '全校' : c.scope === 'class' ? esc(classNameOf(c.targetId)) : esc(c.targetId)}</td>
                  <td><strong>${esc(c.payload?.title || CMD_ZH[c.type] || c.type)}</strong> <span class="muted">${esc(String(c.payload?.message || c.payload?.date || c.payload?.theme || '').slice(0, 60))}</span></td>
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
  const classNameOf = (id) => state.classes.find((c) => c.id === id)?.name || id;
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">插件列表</h3>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn tonal" id="btn-install-starters">添加内置插件</button>
          <button class="btn filled" id="btn-upload-plugin">${ICONS.plus} 上传插件包</button>
        </div>
      </div>
      ${state.plugins.length === 0
        ? '<div class="empty-state">暂无插件</div>'
        : `<div class="grid-2">
          ${state.plugins.map((p) => `
            <div class="card tonal" style="display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div>
                  <div style="font-size:16px;font-weight:800">${esc(p.name)} <span class="chip">v${esc(p.version)}</span></div>
                  <div class="mono muted">${esc(p.id)} · ${esc(p.author)}</div>
                </div>
                <span class="chip ${p.hasNodeRuntime ? (p.allowNode ? 'warning' : 'error') : 'primary'}">
                  ${p.hasNodeRuntime ? (p.allowNode ? 'Node 已审批' : '含 Node（未审批）') : '无脚本'}
                </span>
              </div>

              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${(p.permissions || []).map((perm) => `<span class="chip">${esc(PERM_ZH[perm] || perm)}</span>`).join('') || '<span class="muted" style="font-size:12px">无特殊权限</span>'}
              </div>
              <div style="font-size:12.5px">
                <strong>分发策略：</strong>
                ${p.assignments.length === 0
                  ? '<span class="muted">未分配（取消分配后客户端将自动卸载）</span>'
                  : p.assignments.map((a) => `<span class="chip primary">${a.scope === 'global' ? '全校' : esc(classNameOf(a.targetId))} · ${esc(ASSIGN_MODE_ZH[a.mode] || a.mode)}</span>`).join(' ')
                }
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:6px">
                <button class="btn filled sm" data-assign-plugin="${esc(p.id)}">设置分发</button>
                ${p.hasNodeRuntime ? `<button class="btn outlined sm" data-toggle-node="${esc(p.id)}" data-cur-node="${p.allowNode ? '1' : '0'}">${p.allowNode ? '撤回 Node 审批' : '审批 Node 执行'}</button>` : ''}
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
  const selectedIds = new Set(pol.targetClassIds || []);
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">更新策略</h3>
        </div>
      </div>
        <div class="editor-row"><span>${({off:'关闭',latest:'最新版本',pinned:'指定版本',rollback:'回退版本'})[pol.mode] || '关闭'} ${esc(pol.targetVersion || '')}</span><button class="btn tonal" data-editor="update-policy-form">编辑更新策略</button></div>
        <template id="update-policy-form-template">
      <form id="update-policy-form">
        <div class="form-row">
          <div class="field">
            <label>更新策略模式</label>
            <select name="mode" id="upd-mode-sel">
              <option value="off" ${pol.mode === 'off' ? 'selected' : ''}>关闭强制更新（仅常规提示）</option>
              <option value="latest" ${pol.mode === 'latest' ? 'selected' : ''}>强制更新至最新版本</option>
              <option value="pinned" ${pol.mode === 'pinned' ? 'selected' : ''}>强制指定目标版本</option>
              <option value="rollback" ${pol.mode === 'rollback' ? 'selected' : ''}>版本回滚至指定旧版本</option>
            </select>
          </div>
          <div class="field" id="upd-pinned-wrap" style="${pol.mode === 'pinned' || pol.mode === 'rollback' ? '' : 'display:none'}">
            <label>目标版本号</label>
            <input type="text" name="targetVersion" list="rel-versions" value="${esc(pol.targetVersion || '')}" placeholder="例如 2.0.0" />
            <datalist id="rel-versions">
              ${rels.map((r) => `<option value="${esc(r.version)}">${esc(r.tagName)}</option>`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label>推送范围</label>
            <select name="scope" id="upd-scope-sel">
              <option value="global" ${pol.scope !== 'classes' ? 'selected' : ''}>全校（${state.devices.length} 台）</option>
              <option value="classes" ${pol.scope === 'classes' ? 'selected' : ''}>仅指定班级（灰度发布）</option>
            </select>
          </div>
        </div>
        <div class="field" id="upd-classes-wrap" style="${pol.scope === 'classes' ? '' : 'display:none'}">
          <label>选择生效班级（至少选择一个班级）</label>
          <div style="display:flex;gap:10px;flex-wrap:wrap;padding:8px 0">
            ${state.classes.map((c) => `
              <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:var(--md-surface-container)">
                <input type="checkbox" name="targetClassIds" value="${esc(c.id)}" ${selectedIds.has(c.id) ? 'checked' : ''} />
                <span>${esc(c.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <div class="form-row">
          <div class="field"><label>安装时机</label><select name="timing">
          ${[['startup','每次启动时静默检查并安装（启动后 30 分钟空闲窗口）'],['immediate','立即静默更新（需满足允许重启时段且无人操作）'],['window','仅指定时段静默安装'],['confirm','需要老师确认']].map(([k,label]) => '<option value="'+k+'" '+((pol.timing || 'startup')===k?'selected':'')+'>'+label+'</option>').join('')}
          </select></div>
          <div class="field"><label>自动重启时段</label>
            <input type="time" required name="windowStart" value="${esc(pol.windowStart || '18:00')}" />
            <input type="time" required name="windowEnd" value="${esc(pol.windowEnd || '07:00')}" />
          </div>
        </div><div class="form-row">
          <div class="field"><label>弹窗提示语</label><input type="text" name="message" value="${esc(pol.message || '')}" /></div>
          <div class="field">
            <label>上游同步渠道</label>
            <select name="updateSource">
              <option value="auto" ${(pol.updateSource || 'auto') === 'auto' ? 'selected' : ''}>自动（Gitee 国内源优先）</option>
              <option value="gitee" ${pol.updateSource === 'gitee' ? 'selected' : ''}>仅 Gitee 国内源</option>
              <option value="github" ${pol.updateSource === 'github' ? 'selected' : ''}>仅 GitHub 官方源</option>
            </select>
          </div>
          <div class="field"><label>GitHub 镜像加速前缀</label><input type="text" name="mirrorPrefix" value="${esc(pol.mirrorPrefix || '')}" placeholder="https://gh-proxy.com/" /></div>
        </div>
        <div class="switch-row">
          <div><div class="switch-title">优先从本服务器下载</div></div>
          <label class="md-switch"><input type="checkbox" name="preferServerDownload" ${pol.preferServerDownload !== false ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div class="switch-row">
          <div><div class="switch-title">允许跳过更新</div></div>
          <label class="md-switch"><input type="checkbox" name="allowSkip" ${pol.allowSkip ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div class="switch-row">
          <div><div class="switch-title">包含预览版</div></div>
          <label class="md-switch"><input type="checkbox" name="includePreRelease" ${pol.includePreRelease ? 'checked' : ''} /><span class="md-switch-track"></span></label>
        </div>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">

          <button type="submit" class="btn filled">保存策略</button>
        </div>
      </form>
        </template>
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3 class="card-title">安装包</h3>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn tonal" id="btn-sync-gh">${ICONS.refresh} 同步 Gitee / GitHub 版本</button>
          <button class="btn outlined" id="btn-upload-pkg">${ICONS.plus} 上传安装包</button>
        </div>
      </div>
      ${rels.length === 0
        ? '<div class="empty-state">暂无版本记录，点击「同步 GitHub 版本」或「上传安装包」</div>'
        : rels.map((r) => `
          <div class="card tonal" style="margin-bottom:12px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap">
              <div>
                <strong style="font-size:15.5px">${esc(r.tagName)}</strong>
                <span class="chip ${r.isPreRelease ? 'warning' : 'primary'}">${r.isPreRelease ? '预览版' : '正式版'}</span>
                <span class="muted" style="font-size:12px;margin-left:8px">${esc(r.publishedAt.slice(0, 10) || '本地上传')}</span>
              </div>
              <div style="display:flex;gap:6px">
                <button class="btn outlined sm" data-pin-ver="${esc(r.version)}" data-pin-tag="${esc(r.tagName)}" data-pin-mode="pinned">指定为此版</button>
                <button class="btn text sm" data-pin-ver="${esc(r.version)}" data-pin-tag="${esc(r.tagName)}" data-pin-mode="rollback">回滚至此版</button>
              </div>
            </div>
            <div class="table-wrap"><table class="md-table">
              <thead><tr><th>平台</th><th>安装包</th><th>体积</th><th>缓存状态</th><th>操作</th></tr></thead>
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
                          ? '<span class="chip primary">已缓存（已校验）</span>'
                          : dl && dl.status === 'downloading'
                            ? `<div style="min-width:140px"><div style="font-size:11.5px">下载中 ${pct}% (${fmtBytes(dl.speed)}/s)</div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div></div>`
                            : dl && dl.status === 'error'
                              ? `<span class="chip error">${esc(dl.error.slice(0, 44))}</span>`
                              : '<span class="chip">未缓存</span>'}
                      </td>
                      <td style="white-space:nowrap">
                        ${a.cached
                          ? `<button class="btn danger sm" data-del-asset="${esc(a.id)}">清理缓存</button>`
                          : `<button class="btn filled sm" data-cache-asset="${esc(a.id)}">拉取到服务器</button>`}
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
  if (!cfg) return '<div class="card">正在加载…</div>';
  const providers = (key, title) => `
    <div class="card">
      <div class="card-head"><h3 class="card-title">${title}</h3>
        <button class="btn tonal" data-provider="${key}">添加线路</button>
      </div>
      ${cfg[key].map((p,i) => `<div class="editor-row">
        <div><strong>${esc(p.name)}</strong><div class="muted">${esc(p.model)}</div></div>
        <span class="chip ${p.enabled ? 'primary' : ''}">${p.enabled ? '已启用' : '已停用'}</span>
        <button class="btn text sm" data-provider="${key}" data-index="${i}">编辑</button>
        <button class="btn danger sm" data-remove-provider="${key}" data-index="${i}">删除</button>
      </div>`).join('') || '<div class="muted">暂无线路</div>'}
    </div>`;
  return `
    <div class="card">
      <div class="card-head"><h3 class="card-title">OpenAI 兼容接口</h3>
        <div class="actions"><button class="btn outlined" id="btn-test-ai" ${cfg.effective.llmReady ? '' : 'disabled'}>测试对话</button>
        <button class="btn filled" id="ai-limits">调用限制</button></div>
      </div>
      ${['enabled','allowAiLab','allowVoiceAi'].map((key,i) => `
        <div class="switch-row"><div class="switch-title">${['启用 AI 转发','允许作业识别','允许语音识别'][i]}</div>
          <label class="md-switch"><input type="checkbox" data-ai-toggle="${key}" ${cfg[key] ? 'checked' : ''}><span class="md-switch-track"></span></label>
        </div>`).join('')}
    </div>
    <div class="grid-2">${providers('llmProviders','对话线路')}${providers('asrProviders','语音线路')}</div>

    ${state.aiStats ? `
      <div class="card">
        <div class="card-head"><h3 class="card-title">近七天用量</h3></div>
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

function editSettings(title, fields, save) {
  openModal(title, `<form id="settings-editor">${fields}
    <div class="modal-actions"><button class="btn filled" type="submit">保存</button></div>
  </form>`, { onMount(close) {
    const form = document.getElementById('settings-editor');
    form.onsubmit = async event => {
      event.preventDefault();
      const data = new FormData(form);
      const submit = form.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        await save(data);
        close();
        toast('已保存');
        await loadTabData();
      } catch (err) { toast(err.message, true); }
      finally { submit.disabled = false; }
    };
  } });
}

function bindAiEditors() {
  const cfg = state.aiConfig;
  const save = body => api('/api/v1/admin/ai/config', { method: 'PUT', body });
  const limits = document.getElementById('ai-limits');
  if (!cfg || !limits) return;
  limits.onclick = () => editSettings('调用限制', `
    <div class="field"><label>每班每天（0 为禁用）</label><input type="number" min="0" name="daily" placeholder="留空不限" value="${cfg.dailyQuotaPerClass ?? ''}"></div>
    <div class="field"><label>每班每分钟</label><input type="number" min="1" name="group" required value="${cfg.maxPerClassPerMin}"></div>
    <div class="field"><label>每台设备每分钟</label><input type="number" min="1" name="device" required value="${cfg.maxPerDevicePerMin}"></div>`,
    fd => save({dailyQuotaPerClass: fd.get('daily') || null, maxPerClassPerMin: Number(fd.get('group')), maxPerDevicePerMin: Number(fd.get('device'))}));
  document.querySelectorAll('[data-ai-toggle]').forEach(input => input.onchange = async () => {
    input.disabled = true;
    try { await save({[input.dataset.aiToggle]:input.checked}); await loadTabData('ai'); }
    catch (err) { input.checked = !input.checked; toast(err.message, true); }
    finally { input.disabled = false; }
  });
  document.querySelectorAll('[data-provider]').forEach(button => button.onclick = () => {
    const key = button.dataset.provider;
    const index = Number(button.dataset.index ?? cfg[key].length);
    const p = cfg[key][index] || {};
    const type = key === 'llmProviders' ? '对话线路' : '语音线路';
    editSettings((p.id ? '编辑' : '添加') + type, `
      <div class="field"><label>线路名称</label><input name="name" required value="${esc(p.name)}"></div>
      <div class="field"><label>接口地址</label><input type="url" name="baseUrl" required value="${esc(p.baseUrl)}" placeholder="https://api.example.com/v1"></div>
      <div class="switch-row"><div class="switch-title">使用完整接口地址</div><label class="md-switch"><input type="checkbox" name="exactUrl" ${p.exactUrl ? 'checked' : ''}><span class="md-switch-track"></span></label></div>
      <div class="field"><label>模型名称</label><input name="model" required value="${esc(p.model)}"></div>
      <div class="field"><label>API 密钥</label><input type="password" name="apiKey" autocomplete="new-password" ${p.hasApiKey ? 'placeholder="留空保留原密钥"' : 'required'}></div>
      <div class="switch-row"><div class="switch-title">启用线路</div><label class="md-switch"><input type="checkbox" name="enabled" ${p.enabled !== false ? 'checked' : ''}><span class="md-switch-track"></span></label></div>`,
      fd => {
        const list = [...cfg[key]];
        list[index] = {id:p.id, ...Object.fromEntries(fd), exactUrl:fd.has('exactUrl'), enabled:fd.has('enabled')};
        return save({[key]:list});
      });
  });
  document.querySelectorAll('[data-remove-provider]').forEach(button => button.onclick = async () => {
    const key = button.dataset.removeProvider;
    const index = Number(button.dataset.index);
    if (!await confirmDanger({title:'删除线路',impactText:cfg[key][index].name,detail:'同时删除此线路的密钥。',confirmLabel:'删除'})) return;
    try { await save({[key]:cfg[key].filter((_,i) => i !== index)}); await loadTabData('ai'); }
    catch(err) { toast(err.message,true); }
  });
}

function bindSplashEditor() {
  const button = document.getElementById('edit-splash');
  if (!button) return;
  button.onclick = () => {
    editSettings('开屏图片', `
      <div class="field"><label>选择图片（PNG 或 JPEG，最大 4 MB）</label>
        <input type="file" name="image" accept="image/png,image/jpeg" required></div>
      <div class="splash-preview" hidden>
        <img alt="开屏预览"><div><img src="${mount}/logo.png" alt="">作业帖<img src="${mount}/author.png" alt="">HidaTerm</div>
      </div>`, async fd => {
        const file = fd.get('image');
        if (!file.size || file.size > 4194304) throw Error('请选择 4 MB 以内的图片');
        const preview = document.querySelector('.splash-preview > img');
        await preview.decode();
        await api('/api/v1/admin/splash', { method:'PUT', body:await file.arrayBuffer() });
      });
    const preview = document.querySelector('.splash-preview');
    const picture = preview.firstElementChild;
    if (state.splashEnabled) { picture.src = mount + '/api/v1/public/splash'; preview.hidden = false; }
    document.querySelector('#settings-editor input').onchange = e => {
      const file = e.target.files[0];
      preview.hidden = true;
      picture.removeAttribute('src');
      if (!file || file.size > 4194304) return toast('请选择 4 MB 以内的图片',true);
      const url = URL.createObjectURL(file);
      picture.onload = () => { URL.revokeObjectURL(url); preview.hidden = false; };
      picture.onerror = () => { URL.revokeObjectURL(url); toast('无法读取图片',true); };
      picture.src = url;
    };
  };
  const reset = document.getElementById('reset-splash');
  if (reset) reset.onclick = async () => {
    if (!await confirmDanger({title:'恢复默认开屏',impactText:'全部客户端',detail:'删除当前开屏图片。',confirmLabel:'恢复默认'})) return;
    try { await api('/api/v1/admin/splash',{method:'DELETE'}); await loadTabData('system'); }
    catch(err) { toast(err.message,true); }
  };
}

function renderSystem() {
  const o = state.orgConfig;
  if (!o) return '<div class="card">加载系统设置中…</div>';
  const disk = state.logsData?.disk || {};
  const logs = state.logsData?.logs || [];
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3 class="card-title">服务设置</h3></div>
        <div class="editor-row"><span>${esc(o.name)}</span><button class="btn tonal" data-editor="org-form">编辑基本设置</button></div>
        <template id="org-form-template">
        <form id="org-form">
          <div class="field"><label>服务名称</label><input type="text" name="name" required value="${esc(o.name)}" /></div>
          <div class="field"><label>副标题</label><input type="text" name="subtitle" value="${esc(o.subtitle)}" /></div>
          <div class="form-row">
            <div class="field">
              <label>网页版默认主题</label>
              <select name="defaultTheme">
                <option value="light" ${o.defaultTheme === 'light' ? 'selected' : ''}>白板（浅色）</option>
                <option value="dark" ${o.defaultTheme === 'dark' ? 'selected' : ''}>黑板（深色）</option>
                <option value="christmas" ${o.defaultTheme === 'christmas' ? 'selected' : ''}>暖冬圣诞</option>
              </select>
            </div>
            <div class="field">
              <label>公开天数（1 至 30）</label>
              <input type="number" name="publicWindowDays" min="1" max="30" value="${o.publicWindowDays || 7}" />
            </div>
          </div>
          <div class="switch-row"><div class="switch-title">允许公开班级在网页展示作业</div><label class="md-switch"><input type="checkbox" name="publicWebBoard" ${o.publicWebBoard ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="switch-row"><div><div class="switch-title">允许配对码接入</div></div><label class="md-switch"><input type="checkbox" name="allowPairingCode" ${o.allowPairingCode ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="switch-row"><div><div class="switch-title">允许班级码接入</div></div><label class="md-switch"><input type="checkbox" name="allowClassJoinCode" ${o.allowClassJoinCode ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="switch-row"><div><div class="switch-title">自动分班</div></div><label class="md-switch"><input type="checkbox" name="allowAutoProvision" ${o.allowAutoProvision !== false ? 'checked' : ''} /><span class="md-switch-track"></span></label></div>
          <div class="field" style="margin-top:10px">
            <label>退出口令（留空不变）</label>
            <input type="password" name="unenrollCode" placeholder="${o.hasUnenrollCode ? '已设置应急解除口令' : '建议设置'}" />
          </div>
          <div class="field">
            <label>服务器公钥</label>
            <div class="copy-box"><code>${esc(o.signingPublicKey || '')}</code><button type="button" class="btn text sm" data-copy-raw="${esc(o.signingPublicKey || '')}">复制</button></div>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:12px">
            <button type="submit" class="btn filled">保存基础设置</button>
          </div>
        </form>
        </template>
        <div class="editor-row"><span>开屏图片 · ${state.splashEnabled ? '自定义' : '默认'}</span>
          ${state.splashEnabled ? '<button class="btn text" id="reset-splash">恢复默认</button>' : ''}
          <button class="btn tonal" id="edit-splash">设置图片</button>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card">
          <div class="card-head"><h3 class="card-title">备份与维护</h3></div>
          <div class="muted" style="font-size:13px;margin-bottom:12px">
            当前占用：数据库 <strong>${fmtBytes(disk.dbBytes)}</strong> · 安装包缓存 <strong>${fmtBytes(disk.updatesBytes)}</strong> · 插件 <strong>${fmtBytes(disk.pluginsBytes)}</strong> · 日志 <strong>${fmtBytes(disk.logsBytes)}</strong>
          </div>
          <div class="muted" style="font-size:12.5px;margin-bottom:12px">备份含私钥，请加密保管。迁移时另存 server-secret.key。恢复后需重新登录和上传安装包。</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
            <a class="btn filled sm" href="${mount}/api/v1/admin/backup">下载备份</a>
            <label class="btn tonal sm" style="cursor:pointer">
              恢复备份
              <input type="file" id="restore-backup-input" accept=".gz,.zytbak,.json" style="display:none" />
            </label>
            <button class="btn outlined sm" id="btn-run-cleanup">清理缓存</button>
          </div>

        <div class="editor-row"><button class="btn tonal" data-editor="pwd-change-form">修改密码</button></div>
        <template id="pwd-change-form-template">
          <form id="pwd-change-form" style="border-top:1px solid color-mix(in srgb,var(--md-outline-variant) 50%,transparent);padding-top:12px">
            <div style="font-weight:700;margin-bottom:8px">保存后其他设备需重新登录</div>
            <div class="form-row">
              <div class="field"><label>当前密码</label><input type="password" name="currentPassword" required /></div>
              <div class="field"><label>新密码（至少 8 位）</label><input type="password" name="newPassword" required minlength="8" /></div>
            </div>
            <button type="submit" class="btn outlined sm">确认修改密码</button>
          </form>
        </template>
        </div>

        <div class="card">
          <div class="card-head"><h3 class="card-title">运行日志</h3></div>
          <div style="max-height:220px;overflow-y:auto;font-family:var(--font-mono);font-size:11.5px;background:var(--md-surface-container);padding:10px;border-radius:12px">
            ${logs.length === 0
              ? '<div class="muted">暂无错误或警告日志</div>'
              : logs.slice().reverse().map((l) => `<div>[${esc(l.ts.slice(11, 19))}] <strong>${esc(l.level.toUpperCase())}</strong> ${esc(l.message)}</div>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3 class="card-title">操作记录</h3></div>
      <div class="table-wrap" style="max-height:460px;overflow-y:auto"><table class="md-table">
        <thead><tr><th>时间</th><th>操作人</th><th>操作事件</th><th>变更前后详情</th><th>来源 IP</th></tr></thead>
        <tbody>
          ${state.audits.map((a) => `
            <tr>
              <td class="muted tabular" style="font-size:12px">${fmtTime(a.createdAt)}</td>
              <td>${esc(a.actor)}</td>
              <td><strong>${esc(AUDIT_ZH[a.action] || a.action)}</strong></td>
              <td class="muted" style="font-size:12.5px">${esc(formatAuditDetail(a))}</td>
              <td class="mono muted" style="font-size:12px">${esc(a.ip || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table></div>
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
    case 'announcements':
    case 'commands': body = renderAnnouncementsAndCommands(); break;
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
            <div class="nav-brand-sub">管理后台</div>
          </div>
        </div>
        ${NAV_ITEMS.map((item) => {
          if (item.group) return `<div class="nav-group-label">${esc(item.group)}</div>`;
          const badge = item.badgeKey === 'pendingPairings' && pendingCount > 0 ? `<span class="nav-badge">${pendingCount}</span>` : '';
          return `<button class="nav-item ${state.tab === item.id ? 'active' : ''}" data-nav="${item.id}">${ICONS[item.icon]}<span>${esc(item.label)}</span>${badge}</button>`;
        }).join('')}
        <div class="nav-footer">
          <a class="nav-item" href="${mount}/" target="_blank">${ICONS.external}<span>网页版作业帖</span></a>
          <button class="nav-item" id="btn-logout">${ICONS.logout}<span>退出登录</span></button>
          <div class="nav-agpl">AGPL-3.0 · <a href="https://github.com/cyychenyiyicyy/zuoyetie-server" target="_blank" rel="noopener">获取服务端源码</a></div>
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

function bindEditorForm(close) {
  document.querySelectorAll('.modal-dialog [data-copy-raw]').forEach(b => b.onclick = () => copyText(b.dataset.copyRaw));
  document.querySelectorAll('[data-clear-pol-key]').forEach((b) => {
    b.onclick = async () => {
      const k = b.dataset.clearPolKey;
      const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
      await api(`/api/v1/admin/policies?${qs}`, { method: 'PUT', body: { [k]: null, _note: `清除覆盖 ${k}` } });
      toast('已清除覆盖，恢复继承上层策略');
      close(); loadTabData('policies');
    };
  });

  const polForm = document.getElementById('policy-form');
  if (polForm) {
    polForm.querySelectorAll('[data-pol-key]').forEach((el) => {
      el.addEventListener('change', () => state.policyDirtyKeys.add(el.dataset.polKey));
      el.addEventListener('input', () => state.policyDirtyKeys.add(el.dataset.polKey));
    });
    polForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(polForm);
      const isGlobal = state.policyScope === 'global';
      const shouldInclude = (key) => isGlobal || state.policyDirtyKeys.has(key);

      const payload = { _note: String(fd.get('_note') || '').trim() };
      const strKeys = ['theme', 'startupWindow', 'autoStartWindow', 'customTitleBadge', 'cardStylePreset'];
      for (const k of strKeys) {
        if (shouldInclude(k)) payload[k] = fd.get(k);
      }
      if (shouldInclude('scale')) payload.scale = fd.get('scale') ? Number(fd.get('scale')) : null;
      if (shouldInclude('syncIntervalSec')) payload.syncIntervalSec = Number(fd.get('syncIntervalSec') || 30);
      if (shouldInclude('seatCount')) payload.seatCount = fd.get('seatCount') ? Number(fd.get('seatCount')) : null;
      if (shouldInclude('excludedSeats')) {
        const rawEx = String(fd.get('excludedSeats') || '').trim();
        payload.excludedSeats = rawEx ? rawEx.split(/[,，\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0) : null;
      }
      if (shouldInclude('managedSubjects')) {
        const txt = String(fd.get('managedSubjects') || '').trim();
        try { payload.managedSubjects = txt ? JSON.parse(txt) : null; }
        catch { return toast('统一自定义科目 JSON 格式错误', true); }
      }
      if (shouldInclude('managedWords')) {
        const txt = String(fd.get('managedWords') || '').trim();
        try { payload.managedWords = txt ? JSON.parse(txt) : null; }
        catch { return toast('统一常用词库 JSON 格式错误', true); }
      }
      if (shouldInclude('autoStart')) {
        const rawAuto = String(fd.get('autoStart') ?? '');
        payload.autoStart = rawAuto === 'true' ? true : rawAuto === 'false' ? false : null;
      }
      const boolKeys = [
        'lockTheme', 'lockScale', 'lockStartupWindow', 'allowCardStudio', 'lockCardStyles',
        'allowAiLab', 'allowVoiceAi', 'lockSubjects', 'allowClearDay', 'allowWipeData', 'allowMiniMode',
        'allowLocalPlugins', 'allowNodePlugins', 'lockSettings', 'lockUnenroll', 'readOnlyMode',
      ];
      for (const k of boolKeys) {
        if (shouldInclude(k)) payload[k] = fd.get(k) === 'on';
      }
      const sp = String(fd.get('settingsPin') || '').trim();
      if (sp) payload.settingsPin = sp;
      const lep = String(fd.get('localExitPin') || '').trim();
      if (lep) payload.localExitPin = lep;

      if (payload.readOnlyMode || payload.lockUnenroll) {
        const ok = await confirmDanger({
          title: '确认锁定设备',
          impactText: `${countDevicesForScope(state.policyScope, state.policyTargetId)} 台终端`,
          detail: '本次保存包含「只读展示模式」或「锁定退出集控权限」，将立即通过 SSE 推送生效。',
          confirmLabel: '确认推送策略',
        });
        if (!ok) return;
      }

      const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
      try {
        const res = await api(`/api/v1/admin/policies?${qs}`, { method: 'PUT', body: payload });
        toast(`策略 v${res.version} 已保存`);
        close(); loadTabData('policies');
      } catch (err) { toast(err.message, true); }
    };
  }
  const pScope = document.getElementById('popup-scope');
  if (pScope) {
    const syncTargets = () => {
      const wrap = document.getElementById('popup-target-wrap');
      const sel = document.getElementById('popup-target');
      if (pScope.value === 'global') { wrap.style.display = 'none'; return; }
      wrap.style.display = '';
      sel.innerHTML = pScope.value === 'class'
        ? state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')
        : state.devices.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(d.className || '未分班')})</option>`).join('');
    };
    pScope.onchange = syncTargets;
  }
  const popupForm = document.getElementById('popup-form');
  if (popupForm) {
    popupForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(popupForm);
      const scope = fd.get('scope');
      const targetId = scope === 'global' ? '' : fd.get('targetId');
      try {
        await api('/api/v1/admin/commands', {
          method: 'POST',
          body: {
            scope,
            targetId,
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
        toast('远程弹窗已通过签名通道推送至教室大屏');
        popupForm.reset();
        close(); loadTabData('announcements');
      } catch (err) { toast(err.message, true); }
    };
  }
  const qType = document.getElementById('qcmd-type');
  if (qType) qType.onchange = () => {
    document.getElementById('qcmd-theme-wrap').style.display = qType.value === 'set_theme' ? '' : 'none';
    document.getElementById('qcmd-date-wrap').style.display = qType.value === 'clear_day' ? '' : 'none';
  };
  const qForm = document.getElementById('quick-cmd-form');
  if (qForm) {
    qForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(qForm);
      const type = fd.get('type');
      const target = fd.get('classId');
      if (!target) return toast('请选择目标班级或全校', true);
      const scope = target === '__all__' ? 'global' : 'class';
      const classId = scope === 'global' ? '' : target;
      const payload = type === 'set_theme' ? { theme: fd.get('theme') } : type === 'clear_day' ? { date: fd.get('date') } : {};
      if (type === 'clear_day') {
        const ok = await confirmDanger({
          title: '清空指定日期作业',
          impactText: `${countDevicesForScope(scope, classId)} 台终端 · 日期 ${payload.date}`,
          detail: `该指令将清空目标设备在 ${payload.date} 的作业（不会波及其它日期），操作不可撤销。`,
          confirmLabel: '确认清空该日作业',
        });
        if (!ok) return;
      }
      try {
        await api('/api/v1/admin/commands', { method: 'POST', body: { scope, targetId: classId || '', type, payload } });
        toast('运维指令已下发');
        close(); loadTabData('announcements');
      } catch (err) { toast(err.message, true); }
    };
  }
  const updMode = document.getElementById('upd-mode-sel');
  if (updMode) updMode.onchange = () => {
    document.getElementById('upd-pinned-wrap').style.display = (updMode.value === 'pinned' || updMode.value === 'rollback') ? '' : 'none';
  };
  const updScope = document.getElementById('upd-scope-sel');
  if (updScope) updScope.onchange = () => {
    document.getElementById('upd-classes-wrap').style.display = updScope.value === 'classes' ? '' : 'none';
  };
  const updForm = document.getElementById('update-policy-form');
  if (updForm) {
    updForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(updForm);
      const mode = fd.get('mode');
      const scope = fd.get('scope');
      const targetClassIds = fd.getAll('targetClassIds').map(String);
      const affected = scope === 'global'
        ? state.devices.length
        : state.devices.filter((d) => targetClassIds.includes(d.classId)).length;
      if (mode !== 'off') {
        const ok = await confirmDanger({
          title: '确认下发更新策略',
          impactText: `${scope === 'global' ? '全校' : `${targetClassIds.length} 个班级`}（预计 ${affected} 台终端）`,
          detail: `模式：${mode}，目标版本：${fd.get('targetVersion') || '最新正式版'}。`,
          confirmLabel: '确认下发',
        });
        if (!ok) return;
      }
      try {
        await api('/api/v1/admin/updates/policy', {
          method: 'PUT',
          body: {
            mode,
            targetVersion: fd.get('targetVersion'),
            scope,
            targetClassIds,
            timing: fd.get('timing'), windowStart: fd.get('windowStart'), windowEnd: fd.get('windowEnd'),
            updateSource: fd.get('updateSource') || 'auto',
            mirrorPrefix: fd.get('mirrorPrefix'),
            message: fd.get('message'),
            preferServerDownload: fd.get('preferServerDownload') === 'on',
            allowSkip: fd.get('allowSkip') === 'on',
            includePreRelease: fd.get('includePreRelease') === 'on',
          },
        });
        toast('版本更新策略已保存并推送');
        close(); loadTabData('updates');
      } catch (err) { toast(err.message, true); }
    };
  }
  const orgForm = document.getElementById('org-form');
  if (orgForm) {
    orgForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(orgForm);
      const body = {
        name: fd.get('name'),
        subtitle: fd.get('subtitle'),
        defaultTheme: fd.get('defaultTheme'),
        publicWindowDays: Number(fd.get('publicWindowDays') || 7),
        publicWebBoard: fd.has('publicWebBoard'),
        allowPairingCode: fd.get('allowPairingCode') === 'on',
        allowClassJoinCode: fd.get('allowClassJoinCode') === 'on',
        allowAutoProvision: fd.get('allowAutoProvision') === 'on',
      };
      if (String(fd.get('unenrollCode') || '').trim()) body.unenrollCode = fd.get('unenrollCode');
      try {
        await api('/api/v1/admin/org', { method: 'PUT', body });
        state.status.orgName = body.name;
        toast('基础设置已保存');
        close(); loadTabData('system');
      } catch (err) { toast(err.message, true); }
    };
  }

  const pwdForm = document.getElementById('pwd-change-form');
  if (pwdForm) {
    pwdForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(pwdForm);
      try {
        await api('/api/v1/admin/password', {
          method: 'POST',
          body: { currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') },
        });
        close();
        toast('密码已更新，其余旧登录会话已全部吊销');
      } catch (err) { toast(err.message, true); }
    };
  }
}

function bindEvents() {
  setupSwitches(document.getElementById('app'));
  bindEditors();
  bindAiEditors();
  bindSplashEditor();
  const setupForm = document.getElementById('setup-form');
  if (setupForm) {
    setupForm.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(setupForm);
      const initialClasses = String(fd.get('classes') || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      try {
        const res = await api('/api/v1/admin/setup', {
          method: 'POST',
          body: {
            orgName: fd.get('orgName'),
            orgSubtitle: fd.get('orgSubtitle'),
            username: fd.get('username'),
            password: fd.get('password'),
            unenrollCode: fd.get('unenrollCode') || '',
            allowPairingCode: fd.get('allowPairingCode') === 'on',
            initialClasses,
          },
        });
        state.status = { initialized: true, authenticated: true, username: res.username, orgName: res.orgName, orgSubtitle: res.orgSubtitle };
        toast('部署初始化完成，欢迎使用作业帖集控中心 v2.0');
        await loadTabData('dashboard');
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
        const res = await api('/api/v1/admin/login', {
          method: 'POST',
          body: { username: fd.get('username'), password: fd.get('password') },
        });
        state.status = { initialized: true, authenticated: true, username: res.username, orgName: res.orgName };
        toast('登录成功');
        await loadTabData(state.tab);
      } catch (err) { toast(err.message, true); }
    };
    return;
  }

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.onclick = () => {
      state.tab = btn.dataset.nav;
      state.drawerOpen = false;
      location.hash = state.tab;
      loadTabData(state.tab);
    };
  });
  document.querySelectorAll('[data-copy-raw]').forEach((b) => {
    b.onclick = () => copyText(b.dataset.copyRaw, '已复制到剪贴板');
  });

  const drw = document.getElementById('btn-drawer');
  if (drw) drw.onclick = () => { state.drawerOpen = !state.drawerOpen; render(); };
  const ref = document.getElementById('btn-refresh');
  if (ref) ref.onclick = () => loadTabData(state.tab);
  const thm = document.getElementById('btn-theme');
  if (thm) thm.onclick = () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('zyt_admin_theme', state.theme); } catch {}
    document.documentElement.dataset.theme = state.theme;
    render();
  };
  const logout = document.getElementById('btn-logout');
  if (logout) logout.onclick = async () => {
    await api('/api/v1/admin/logout', { method: 'POST' }).catch(() => {});
    state.status.authenticated = false;
    render();
  };

  // Classes tab
  const btnNewCls = document.getElementById('btn-new-class');
  if (btnNewCls) btnNewCls.onclick = () => openClassModal();
  document.querySelectorAll('[data-edit-class]').forEach((b) => {
    b.onclick = () => {
      const cls = state.classes.find((c) => c.id === b.dataset.editClass);
      if (cls) openClassModal(cls);
    };
  });
  document.querySelectorAll('[data-rotate-code]').forEach((b) => {
    b.onclick = async () => {
      const cls = state.classes.find((c) => c.id === b.dataset.rotateCode);
      const ok = await confirmDanger({
        title: '确认轮换班级全部凭证',
        impactText: `班级「${cls?.name || ''}」所有已登录网页会话`,
        detail: '轮换后将生成全新只读码、编辑码与教室绑定码，旧网页会话立即失效（已入网教室机不受影响）。',
        confirmLabel: '确认轮换',
      });
      if (!ok) return;
      try {
        await api(`/api/v1/admin/classes/${encodeURIComponent(b.dataset.rotateCode)}`, { method: 'PATCH', body: { rotateCodes: true } });
        toast('已轮换三套凭证并吊销旧会话');
        loadTabData('classes');
      } catch (err) { toast(err.message, true); }
    };
  });
  document.querySelectorAll('[data-import-legacy]').forEach((b) => {
    b.onclick = () => {
      const cls = state.classes.find((c) => c.id === b.dataset.importLegacy);
      if (cls) openImportLegacyModal(cls);
    };
  });
  document.querySelectorAll('[data-archives]').forEach(b => {
    b.onclick = async () => {
      try {
        const url = '/api/v1/admin/classes/' + encodeURIComponent(b.dataset.archives) + '/archives';
        const rows = await api(url);
        if (!rows.length) return toast('暂无历史归档');
        openModal('历史归档', rows.map((r,i) => `<div class="editor-row">
          <strong>${esc(r.label)} · ${r.daysCount} 天</strong>
          <a class="btn text sm" href="${mount + url}?id=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">查看</a>
          <button class="btn tonal sm" data-restore="${i}">恢复</button></div>`).join(''), {onMount(close) {
          document.querySelectorAll('[data-restore]').forEach(button => button.onclick = async () => {
            const row = rows[button.dataset.restore];
            if (!await confirmDanger({title:'恢复归档', impactText:row.label, detail:'如有日期冲突将取消恢复。', confirmLabel:'恢复'})) return;
            try { await api(url, {method:'POST', body:{id:row.id}}); close(); toast('归档已恢复'); }
            catch (err) { toast(err.message, true); }
          });
        }});
      } catch (e) { toast(e.message, true); }
    };
  });
  document.querySelectorAll('[data-archive-old]').forEach((b) => {
    b.onclick = () => {
      const cls = state.classes.find((c) => c.id === b.dataset.archiveOld);
      if (cls) openArchiveOldModal(cls);
    };
  });
  document.querySelectorAll('[data-del-class]').forEach((b) => {
    b.onclick = async () => {
      const cls = state.classes.find((c) => c.id === b.dataset.delClass);
      const ok = await confirmDanger({
        title: '确认归档此班级',
        impactText: `班级「${cls?.name || ''}」（关联 ${cls?.deviceCount || 0} 台设备）`,
        detail: '归档后网页版与客户端将不再展示此班级，且该班所有网页会话立即失效。',
        confirmLabel: '确认归档',
      });
      if (!ok) return;
      try {
        await api(`/api/v1/admin/classes/${encodeURIComponent(b.dataset.delClass)}`, { method: 'DELETE' });
        toast('班级已归档');
        loadTabData('classes');
      } catch (err) { toast(err.message, true); }
    };
  });

  // Devices & Zero-Touch tab
  const refDev = document.getElementById('btn-refresh-devices');
  if (refDev) refDev.onclick = () => loadTabData('devices');
  const btnProv = document.getElementById('btn-new-prov');
  if (btnProv) btnProv.onclick = () => openProvisioningRuleModal();
  document.querySelectorAll('[data-del-prov]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/provisioning-rules/${encodeURIComponent(b.dataset.delProv)}`, { method: 'DELETE' });
      toast('已删除自动分班规则');
      loadTabData('devices');
    };
  });
  document.querySelectorAll('[data-approve-pair]').forEach(b => {
    b.onclick = () => {
      const id = b.dataset.approvePair;
      const device = state.pairings.find(p => p.id === id);
      openModal('批准设备接入', `
        <form id="pair-form">
          <div class="field"><label>班级</label><select name="classId" required>
            <option value="">选择班级</option>
            ${state.classes.map(c => `<option value="${esc(c.id)}" ${device?.preferredClassId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select></div>
          <div class="modal-actions"><button type="submit" class="btn filled">批准加入</button></div>
        </form>`, { onMount(close) {
          document.getElementById('pair-form').onsubmit = async e => {
            e.preventDefault();
            try {
              await api(`/api/v1/admin/pairings/${encodeURIComponent(id)}/approve`, { method: 'POST', body: { classId: new FormData(e.target).get('classId') } });
              close(); toast('已批准加入'); loadTabData('devices');
            } catch (err) { toast(err.message,true); }
          };
        } });
    };
  });
  document.querySelectorAll('[data-reject-pair]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/pairings/${encodeURIComponent(b.dataset.rejectPair)}/reject`, { method: 'POST', body: {} });
      toast('已拒绝配对请求');
      loadTabData('devices');
    };
  });
  const btnInv = document.getElementById('btn-new-invite');
  if (btnInv) btnInv.onclick = () => openInviteModal();
  const btnRevAll = document.getElementById('btn-revoke-all-invites');
  if (btnRevAll) {
    btnRevAll.onclick = async () => {
      const ok = await confirmDanger({
        title: '确认吊销全部活跃邀请码',
        impactText: `${state.invites.length} 条活跃邀请码`,
        detail: '吊销后这些邀请码将无法用于新设备入网或下载部署包（不影响已入网设备）。',
        confirmLabel: '全部吊销',
      });
      if (!ok) return;
      await api('/api/v1/admin/invites/revoke-all', { method: 'POST' });
      toast('已吊销全部活跃邀请码');
      loadTabData('devices');
    };
  }
  document.querySelectorAll('[data-copy-bundle]').forEach((b) => {
    b.onclick = () => copyText(b.dataset.copyBundle, '已复制 ZYT1 接入串');
  });
  document.querySelectorAll('[data-del-invite]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/invites/${encodeURIComponent(b.dataset.delInvite)}`, { method: 'DELETE' });
      toast('邀请码已吊销');
      loadTabData('devices');
    };
  });
  document.querySelectorAll('[data-edit-dev]').forEach((b) => {
    b.onclick = () => {
      const dev = state.devices.find((d) => d.id === b.dataset.editDev);
      if (dev) openDeviceEditModal(dev);
    };
  });
  document.querySelectorAll('[data-clear-clone]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/devices/${encodeURIComponent(b.dataset.clearClone)}`, { method: 'PATCH', body: { clearCloneAlert: true } });
      toast('已清除克隆告警标记');
      loadTabData('devices');
    };
  });
  document.querySelectorAll('[data-sync-dev]').forEach((b) => {
    b.onclick = async () => {
      await api('/api/v1/admin/commands', { method: 'POST', body: { scope: 'device', targetId: b.dataset.syncDev, type: 'sync_now', payload: {} } });
      toast('已向该设备推送立即同步指令');
    };
  });
  document.querySelectorAll('[data-revoke-dev]').forEach((b) => {
    b.onclick = async () => {
      const dev = state.devices.find((d) => d.id === b.dataset.revokeDev);
      const ok = await confirmDanger({
        title: '确认吊销并解绑设备',
        impactText: `教室终端「${dev?.name || ''}」`,
        detail: '吊销后该设备凭证立即失效，将退出集控并保留其本地历史作业不丢失。',
        confirmLabel: '确认解绑',
      });
      if (!ok) return;
      await api(`/api/v1/admin/devices/${encodeURIComponent(b.dataset.revokeDev)}`, { method: 'DELETE' });
      toast('设备已吊销并通知退出集控');
      loadTabData('devices');
    };
  });

  // Policies tab (U3: track dirty keys for non-global partial override!)
  document.querySelectorAll('[data-pol-scope]').forEach((b) => {
    b.onclick = () => {
      state.policyScope = b.dataset.polScope;
      state.policyTargetId =
        state.policyScope === 'class' ? (state.classes[0]?.id || '') :
        state.policyScope === 'device' ? (state.devices[0]?.id || '') : '';
      loadTabData('policies');
    };
  });
  const polSel = document.getElementById('policy-target-select');
  if (polSel) polSel.onchange = () => { state.policyTargetId = polSel.value; loadTabData('policies'); };
  const btnPolHist = document.getElementById('btn-pol-history');
  if (btnPolHist) btnPolHist.onclick = () => openPolicyHistoryModal();



  // Announcements & Commands tab
  const btnAnn = document.getElementById('btn-new-ann');
  if (btnAnn) btnAnn.onclick = () => openAnnouncementModal();
  document.querySelectorAll('[data-toggle-ann]').forEach((cb) => {
    cb.onchange = async () => {
      await api(`/api/v1/admin/announcements/${encodeURIComponent(cb.dataset.toggleAnn)}`, { method: 'PATCH', body: { enabled: cb.checked } });
      toast(cb.checked ? '公告已启用' : '公告已停用');
      loadTabData('announcements');
    };
  });
  document.querySelectorAll('[data-del-ann]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/announcements/${encodeURIComponent(b.dataset.delAnn)}`, { method: 'DELETE' });
      toast('公告已删除');
      loadTabData('announcements');
    };
  });



  // Plugins tab
  const btnStarters = document.getElementById('btn-install-starters');
  if (btnStarters) btnStarters.onclick = async () => {
    await api('/api/v1/admin/plugins/install-official', { method: 'POST', body: {} });
    toast('已添加内置插件');
    loadTabData('plugins');
  };
  const btnUpPlug = document.getElementById('btn-upload-plugin');
  if (btnUpPlug) btnUpPlug.onclick = () => openUploadPluginModal();
  document.querySelectorAll('[data-assign-plugin]').forEach((b) => {
    b.onclick = () => {
      const p = state.plugins.find((x) => x.id === b.dataset.assignPlugin);
      if (p) openAssignPluginModal(p);
    };
  });
  document.querySelectorAll('[data-toggle-node]').forEach((b) => {
    b.onclick = async () => {
      const allow = b.dataset.curNode !== '1';
      if (allow) {
        const ok = await confirmDanger({
          title: '安全确认：审批插件 Node 脚本执行权',
          impactText: `插件 ${b.dataset.toggleNode}`,
          detail: '批准后，已在策略开启「允许 Node 插件」的教室终端将运行该插件内含的 Node 脚本。请确认已审计其源码！',
          confirmLabel: '确认批准',
        });
        if (!ok) return;
      }
      await api(`/api/v1/admin/plugins/${encodeURIComponent(b.dataset.toggleNode)}/node-policy`, { method: 'PUT', body: { allowNode: allow } });
      toast(allow ? '已批准该插件的 Node 执行权限' : '已撤回该插件的 Node 执行权限');
      loadTabData('plugins');
    };
  });
  document.querySelectorAll('[data-del-plugin]').forEach((b) => {
    b.onclick = async () => {
      const ok = await confirmDanger({
        title: '确认移除托管插件',
        impactText: `插件 ${b.dataset.delPlugin}`,
        detail: '移除后，各教室终端同步状态时将自动卸载该集控插件。',
        confirmLabel: '确认移除',
      });
      if (!ok) return;
      await api(`/api/v1/admin/plugins/${encodeURIComponent(b.dataset.delPlugin)}`, { method: 'DELETE' });
      toast('插件已移除');
      loadTabData('plugins');
    };
  });

  // Updates tab

  const syncGh = document.getElementById('btn-sync-gh');
  if (syncGh) syncGh.onclick = async () => {
    syncGh.disabled = true;
    try {
      const res = await api('/api/v1/admin/updates/sync-github', { method: 'POST', body: {} });
      toast(`已同步 ${res.syncedCount} 个版本`);
      loadTabData('updates');
    } catch (err) { toast(err.message, true); syncGh.disabled = false; }
  };
  const upPkg = document.getElementById('btn-upload-pkg');
  if (upPkg) upPkg.onclick = () => openUploadPackageModal();
  document.querySelectorAll('[data-pin-ver]').forEach((b) => {
    b.onclick = async () => {
      document.querySelector('[data-editor="update-policy-form"]').click();
      const updForm = document.getElementById('update-policy-form');
      const mode = updForm.elements.namedItem('mode');
      mode.value = b.dataset.pinMode || 'pinned';
      mode.dispatchEvent(new Event('change'));
      const target = updForm.elements.namedItem('targetVersion');
      target.value = b.dataset.pinVer;
      updForm.scrollIntoView({block:'center'});
      target.focus();
      toast('请确认更新范围和时间');
    };
  });
  document.querySelectorAll('[data-cache-asset]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api('/api/v1/admin/updates/cache-asset', { method: 'POST', body: { assetId: b.dataset.cacheAsset } });
        toast('已开始拉取并校验 SHA-256，请稍候刷新进度');
        setTimeout(() => loadTabData('updates'), 1200);
      } catch (err) { toast(err.message, true); }
    };
  });
  document.querySelectorAll('[data-del-asset]').forEach((b) => {
    b.onclick = async () => {
      await api(`/api/v1/admin/updates/assets/${encodeURIComponent(b.dataset.delAsset)}`, { method: 'DELETE' });
      toast('已清理服务器安装包缓存');
      loadTabData('updates');
    };
  });

  // AI tab

  const testAi = document.getElementById('btn-test-ai');
  if (testAi) testAi.onclick = async () => {
    testAi.disabled = true;
    try {
      const res = await api('/api/v1/admin/ai/test', { method: 'POST', body: {} });
      toast(`AI 代理连通正常：${res.reply}`);
    } catch (err) { toast(err.message, true); }
    finally { testAi.disabled = false; }
  };

  // System & Backup tab


  const restoreInput = document.getElementById('restore-backup-input');
  if (restoreInput) {
    restoreInput.onchange = async () => {
      const file = restoreInput.files?.[0];
      if (!file) return;
      const ok = await confirmDanger({
        title: '从全量备份包恢复数据库',
        impactText: `文件「${file.name}」将覆盖当前全校数据`,
        detail: '恢复过程采用事务原子替换，完成后请刷新页面确认最新班级、策略与设备数据。',
        confirmLabel: '确认恢复数据',
      });
      if (!ok) { restoreInput.value = ''; return; }
      try {
        const buf = await file.arrayBuffer();
        const res = await api('/api/v1/admin/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: buf,
        });
        toast(`备份恢复成功（导出时间 ${res.exportedAt || ''}）`);
        loadTabData('system');
      } catch (err) { toast(err.message, true); }
      finally { restoreInput.value = ''; }
    };
  }

  const btnCleanup = document.getElementById('btn-run-cleanup');
  if (btnCleanup) btnCleanup.onclick = async () => {
    try {
      const res = await api('/api/v1/admin/maintenance/cleanup', { method: 'POST', body: { pruneUpdates: true, keepVersions: 3 } });
      toast(`清理完成，释放旧安装包 ${fmtBytes(res.pruned?.freedBytes || 0)}`);
      loadTabData('system');
    } catch (err) { toast(err.message, true); }
  };
}

// ============================================================
// Modals
// ============================================================
function openClassModal(existing = null) {
  openModal(existing ? `编辑班级 ${existing.name}` : '新建班级', `
    <form id="cls-modal-form">
      <div class="field"><label>班级名称 *</label><input type="text" name="name" required value="${esc(existing?.name || '')}" placeholder="例如：高一(5)班" /></div>
      <div class="field"><label>所属年级</label><input type="text" name="grade" value="${esc(existing?.grade || '')}" placeholder="例如：高一年级" /></div>
      <div class="form-row">
        <div class="field"><label>只读码（6-32位，留空自动生成）</label><input type="text" name="readCode" value="${esc(existing?.readCode || '')}" /></div>
        <div class="field"><label>编辑码（6-32位，留空自动生成）</label><input type="text" name="editCode" value="${esc(existing?.editCode || '')}" /></div>
        <div class="field"><label>教室绑定码（6-32位，留空自动生成）</label><input type="text" name="enrollCode" value="${esc(existing?.enrollCode || '')}" /></div>
      </div>
      <div class="switch-row">
        <div><div class="switch-title">允许公开查看作业摘要</div></div>
        <label class="md-switch"><input type="checkbox" name="publicRead" ${existing?.publicRead ? 'checked' : ''} /><span class="md-switch-track"></span></label>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">${existing ? '保存修改' : '创建班级'}</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('cls-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const body = {
          name: fd.get('name'),
          grade: fd.get('grade'),
          readCode: String(fd.get('readCode') || '').trim(),
          editCode: String(fd.get('editCode') || '').trim(),
          enrollCode: String(fd.get('enrollCode') || '').trim(),
          publicRead: fd.get('publicRead') === 'on',
        };
        try {
          if (existing) await api(`/api/v1/admin/classes/${encodeURIComponent(existing.id)}`, { method: 'PATCH', body });
          else await api('/api/v1/admin/classes', { method: 'POST', body });
          close();
          toast(existing ? '班级已更新' : '班级已创建');
          loadTabData('classes');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openImportLegacyModal(cls) {
  openModal(`导入作业至 ${cls.name}`, `

    <form id="imp-legacy-form">
      <div class="field"><label>选择 homework.json 文件</label><input type="file" id="imp-file" accept=".json" required /></div>
      <div class="modal-actions"><button type="submit" class="btn filled">导入</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('imp-legacy-form').onsubmit = async (e) => {
        e.preventDefault();
        const file = document.getElementById('imp-file').files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const res = await api(`/api/v1/admin/classes/${encodeURIComponent(cls.id)}/import-legacy`, { method: 'POST', body: parsed });
          close();
          toast(`导入完成（共 ${res.daysCount} 天记录，清洗提示 ${res.warnings.length} 条）`);
          loadTabData('classes');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openArchiveOldModal(cls) {
  openModal(`归档作业 ${cls.name}`, `

    <form id="arc-old-form">
      <div class="field"><label>归档此日期之前的作业 *</label><input type="date" name="beforeDate" required value="${todayIso()}" /></div>
      <div class="field"><label>学期标签（可选）</label><input type="text" name="label" placeholder="例如：2026年秋季学期" /></div>
      <div class="modal-actions"><button type="submit" class="btn filled">执行归档</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('arc-old-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api(`/api/v1/admin/classes/${encodeURIComponent(cls.id)}/archive-old`, {
            method: 'POST',
            body: { beforeDate: fd.get('beforeDate'), label: fd.get('label') },
          });
          close();
          toast(res.archivedDaysCount ? `已归档 ${res.archivedDaysCount} 天历史数据` : (res.message || '无符合条件的数据'));
          loadTabData('classes');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openProvisioningRuleModal() {
  openModal('添加分班规则', `
    <form id="prov-rule-form">
      <div class="field">
        <label>目标班级 *</label>
        <select name="classId" required>
          ${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="field">
          <label>匹配方式</label>
          <select name="matchType">
            <option value="mac">网卡 MAC 地址（最精准）</option>
            <option value="ip">固定 IP 地址</option>
            <option value="cidr">局域网段 CIDR（如 10.10.2.0/24）</option>
            <option value="hostname">主机名前缀（支持 * 通配）</option>
          </select>
        </div>
        <div class="field"><label>匹配值 *</label><input type="text" name="pattern" required placeholder="例如 AA:BB:CC:DD:EE:FF" /></div>
      </div>
      <div class="field"><label>自动命名模板（可选）</label><input type="text" name="deviceNameTemplate" placeholder="例如：高一(1)班 一体机" /></div>
      <div class="modal-actions"><button type="submit" class="btn filled">保存规则</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('prov-rule-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('/api/v1/admin/provisioning-rules', {
            method: 'POST',
            body: {
              classId: fd.get('classId'),
              matchType: fd.get('matchType'),
              pattern: fd.get('pattern'),
              deviceNameTemplate: fd.get('deviceNameTemplate'),
            },
          });
          close();
          toast('已添加自动分班规则');
          loadTabData('devices');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

async function openPolicyHistoryModal() {
  const qs = new URLSearchParams({ scope: state.policyScope, targetId: state.policyTargetId });
  try {
    const history = await api(`/api/v1/admin/policies/history?${qs}`);
    openModal('策略变更历史版本', history.length === 0
      ? '<div class="empty-state">当前层级尚无历史策略快照</div>'
      : `<div class="table-wrap"><table class="md-table">
          <thead><tr><th>版本</th><th>时间</th><th>操作人</th><th>备注</th><th>操作</th></tr></thead>
          <tbody>
            ${history.map((h) => `
              <tr>
                <td><span class="chip">v${h.version}</span></td>
                <td class="muted tabular" style="font-size:12px">${fmtTime(h.createdAt)}</td>
                <td>${esc(h.actor)}</td>
                <td class="muted">${esc(h.note || Object.keys(h.patch || {}).slice(0, 3).join(', ') || '—')}</td>
                <td><button class="btn tonal sm" data-rb-hist="${esc(h.id)}">回滚至此版</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table></div>`, {
      wide: true,
      onMount: (close) => {
        document.querySelectorAll('[data-rb-hist]').forEach((b) => {
          b.onclick = async () => {
            await api('/api/v1/admin/policies/rollback', { method: 'POST', body: { historyId: b.dataset.rbHist } });
            close();
            toast('策略已成功回滚并推送至终端');
            loadTabData('policies');
          };
        });
      },
    });
  } catch (err) { toast(err.message, true); }
}

function openInviteModal() {
  openModal('生成邀请码', `
    <form id="inv-modal-form">
      <div class="field"><label>邀请备注</label><input type="text" name="label" placeholder="例如：高一年级批量部署" /></div>
      <div class="field">
        <label>绑定目标班级</label>
        <select name="classId">
          <option value="">全校通用（客户端自选班级）</option>
          ${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-row">
        <div class="field"><label>最大可用次数（0 为不限）</label><input type="number" name="maxUses" min="0" value="5" /></div>
        <div class="field"><label>有效期（小时，0 为永久）</label><input type="number" name="expiresHours" min="0" value="24" /></div>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">生成接入邀请</button><small>邀请码可下载部署包。部署完成请立即吊销，解绑设备不会撤销邀请码。</small></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('inv-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const created = await api('/api/v1/admin/invites', {
            method: 'POST',
            body: { label: fd.get('label'), classId: fd.get('classId') || null, maxUses: Number(fd.get('maxUses') || 0), expiresHours: Number(fd.get('expiresHours') || 0), serverUrl: (location.origin + mount) },
          });
          close();
          await copyText(created.joinBundle, '邀请串已生成并自动复制到剪贴板');
          loadTabData('devices');
        } catch (err) { toast(err.message, true); }
      };
    },
  });
}

function openDeviceEditModal(dev) {
  openModal(`编辑设备 ${dev.name}`, `
    <form id="dev-edit-form">
      <div class="field"><label>设备显示名称</label><input type="text" name="name" required value="${esc(dev.name)}" /></div>
      <div class="field">
        <label>所属班级</label>
        <select name="classId">
          ${state.classes.map((c) => `<option value="${esc(c.id)}" ${dev.classId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">保存并推送</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('dev-edit-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api(`/api/v1/admin/devices/${encodeURIComponent(dev.id)}`, { method: 'PATCH', body: { name: fd.get('name'), classId: fd.get('classId') } });
        close();
        toast('设备已更新');
        loadTabData('devices');
      };
    },
  });
}

function openAnnouncementModal() {
  openModal('发布公告', `
    <form id="ann-modal-form">
      <div class="form-row">
        <div class="field">
          <label>投放范围</label>
          <select name="scope" id="ann-scope" required>
            <option value="" selected disabled>请选择投放范围</option>
            <option value="global">全校</option>
            <option value="class">指定班级</option>
          </select>
        </div>
        <div class="field" id="ann-cls-wrap" style="display:none">
          <label>目标班级</label>
          <select name="targetId">${state.classes.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>滚动公告文案 *</label><input type="text" name="text" required placeholder="例如：本周五下午 15:00 全校大扫除，请各班提前整理好作业本。" /></div>
      <div class="field"><label>点击展开详情（可选）</label><textarea name="detail" placeholder="补充说明…"></textarea></div>
      <div class="form-row">
        <div class="field">
          <label>色调级别</label>
          <select name="tone">
            <option value="info">普通通知（浅青）</option>
            <option value="success">喜报/完成（翠绿）</option>
            <option value="warning">重要提醒（琥珀）</option>
            <option value="urgent">紧急公告（醒目红）</option>
          </select>
        </div>
        <div class="field">
          <label>滚动速度</label>
          <select name="speed">
            <option value="slow">慢速</option>
            <option value="normal" selected>适中</option>
            <option value="fast">快速</option>
          </select>
        </div>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">立即发布</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('ann-scope').onchange = (e) => {
        document.getElementById('ann-cls-wrap').style.display = e.target.value === 'class' ? '' : 'none';
      };
      document.getElementById('ann-modal-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api('/api/v1/admin/announcements', {
          method: 'POST',
          body: {
            scope: fd.get('scope'),
            targetId: fd.get('scope') === 'class' ? fd.get('targetId') : '',
            text: fd.get('text'),
            detail: fd.get('detail'),
            tone: fd.get('tone'),
            speed: fd.get('speed'),
          },
        });
        close();
        toast('顶部滚动公告已发布');
        loadTabData('announcements');
      };
    },
  });
}

function openUploadPluginModal() {
  openModal('上传集控插件包', `
    <form id="plug-up-form">
      <div class="field">
        <label>选择 .ztplugin.json 或 manifest.json 文件</label>
        <input type="file" id="plug-file-in" accept=".json" />
      </div>
      <div class="field">
        <label>或直接粘贴 JSON 内容</label>
        <textarea name="json" id="plug-json-ta" rows="8" placeholder='{"schemaVersion":2,"id":"school.my-plugin","name":"插件名称","version":"1.0.0","permissions":["homework:read","dock:page"]}'></textarea>
      </div>
      <div class="modal-actions"><button type="submit" class="btn filled">上传</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('plug-file-in').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (f) document.getElementById('plug-json-ta').value = await f.text();
      };
      document.getElementById('plug-up-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const parsed = JSON.parse(document.getElementById('plug-json-ta').value);
          await api('/api/v1/admin/plugins', { method: 'POST', body: parsed });
          close();
          toast('插件已签名并上传至托管仓库');
          loadTabData('plugins');
        } catch (err) { toast(err.message || 'JSON 解析失败', true); }
      };
    },
  });
}

function openAssignPluginModal(plugin) {
  const existingGlobal = plugin.assignments.find((a) => a.scope === 'global');
  const existingClassIds = new Set(plugin.assignments.filter((a) => a.scope === 'class').map((a) => a.targetId));
  const settingsSchema = Array.isArray(plugin.manifest?.settings) ? plugin.manifest.settings : [];
  const curPreset = existingGlobal?.presetSettings || plugin.assignments[0]?.presetSettings || {};

  openModal(`配置插件分发 ${plugin.name}`, `
    <form id="plug-assign-form">
      <div class="form-row">
        <div class="field">
          <label>分发范围</label>
          <select name="scope" id="pa-scope">
            <option value="none" ${plugin.assignments.length === 0 ? 'selected' : ''}>暂不分发（自动卸载）</option>
            <option value="global" ${existingGlobal ? 'selected' : ''}>全校</option>
            <option value="classes" ${!existingGlobal && existingClassIds.size ? 'selected' : ''}>指定班级</option>
          </select>
        </div>
        <div class="field">
          <label>安装模式</label>
          <select name="mode">
            <option value="required" ${(plugin.assignments[0]?.mode || 'required') === 'required' ? 'selected' : ''}>强制静默安装并启用</option>
            <option value="optional" ${plugin.assignments[0]?.mode === 'optional' ? 'selected' : ''}>推荐安装（教室可选）</option>
            <option value="blocked" ${plugin.assignments[0]?.mode === 'blocked' ? 'selected' : ''}>禁止运行</option>
          </select>
        </div>
      </div>
      <div class="field" id="pa-classes-wrap" style="${!existingGlobal && existingClassIds.size ? '' : 'display:none'}">
        <label>勾选目标班级</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${state.classes.map((c) => `<label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" name="classIds" value="${esc(c.id)}" ${existingClassIds.has(c.id) ? 'checked' : ''} />${esc(c.name)}</label>`).join('')}
        </div>
      </div>
      ${settingsSchema.length > 0 ? `
        <div class="card tonal" style="margin-top:12px">
          <div style="font-weight:700;margin-bottom:8px">统一下发插件预设参数</div>
          ${settingsSchema.map((s) => `
            <div class="field">
              <label>${esc(s.label || s.key)}</label>
              <input type="text" name="preset_${esc(s.key)}" value="${esc(curPreset[s.key] ?? s.defaultValue ?? '')}" />
            </div>
          `).join('')}
        </div>
      ` : ''}
      <div class="modal-actions"><button type="submit" class="btn filled">保存并下发</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('pa-scope').onchange = (e) => {
        document.getElementById('pa-classes-wrap').style.display = e.target.value === 'classes' ? '' : 'none';
      };
      document.getElementById('plug-assign-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const scope = fd.get('scope');
        const mode = fd.get('mode');
        const presetSettings = {};
        for (const s of settingsSchema) {
          const val = fd.get(`preset_${s.key}`);
          if (val !== null) presetSettings[s.key] = s.type === 'slider' ? Number(val) : val;
        }
        const assignments = [];
        if (scope === 'global') assignments.push({ scope: 'global', targetId: '', mode, presetSettings, lockSettings: mode === 'required' });
        else if (scope === 'classes') {
          if (!fd.getAll('classIds').length) return toast('请选择班级',true);
          for (const cid of fd.getAll('classIds')) assignments.push({ scope: 'class', targetId: String(cid), mode, presetSettings, lockSettings: mode === 'required' });
        }
        await api(`/api/v1/admin/plugins/${encodeURIComponent(plugin.id)}/assignments`, { method: 'PUT', body: { assignments } });
        close();
        toast('插件分发策略已更新');
        loadTabData('plugins');
      };
    },
  });
}

function openUploadPackageModal() {
  openModal('上传安装包', `
    <form id="pkg-up-form">
      <div class="form-row">
        <div class="field"><label>版本号 *</label><input type="text" name="version" required placeholder="例如：2.0.0" /></div>
        <div class="field">
          <label>适用平台</label>
          <select name="platform">
            <option value="windows">Windows 用户版 (.zip)</option>
            <option value="linux">Linux / UOS 用户版 (.tar.gz)</option>
            <option value="android">Android (.apk)</option>
          </select>
        </div>
      </div>
      <div class="field"><label>选择安装包文件 *</label><input type="file" id="pkg-file-in" required /></div>
      <div class="field"><label>更新说明</label><input type="text" name="notes" placeholder="例如：2.0.0 全校集控升级版" /></div>
      <div class="modal-actions"><button type="submit" class="btn filled" id="pkg-up-submit">上传</button></div>
    </form>
  `, {
    onMount: (close) => {
      document.getElementById('pkg-up-form').onsubmit = async (e) => {
        e.preventDefault();
        const file = document.getElementById('pkg-file-in').files?.[0];
        if (!file) return;
        const fd = new FormData(e.target);
        const btn = document.getElementById('pkg-up-submit');
        btn.disabled = true;
        btn.textContent = '上传中…';
        try {
          const qs = new URLSearchParams({
            version: fd.get('version'),
            platform: fd.get('platform'),
            fileName: file.name,
            notes: fd.get('notes') || '',
          });
          const buf = await file.arrayBuffer();
          await api(`/api/v1/admin/updates/upload?${qs}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: buf,
          });
          close();
          toast('安装包已流式缓存并完成 SHA-256 计算');
          loadTabData('updates');
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = '上传';
        }
      };
    },
  });
}

function render() {
  const root = document.getElementById('app');
  if (!state.status) return;
  if (!state.status.authenticated) {
    document.getElementById('modal-root').replaceChildren();
    root.inert = false;
  }
  if (!state.status.initialized) root.innerHTML = renderSetupWizard();
  else if (!state.status.authenticated) root.innerHTML = renderLogin();
  else root.innerHTML = renderShell();
  bindEvents();
}

async function bootstrap() {
  try {
    state.status = await api('/api/v1/admin/status');
    render();
    if (state.status.initialized && state.status.authenticated) {
      await loadTabData(state.tab);
    }
  } catch (err) {
    document.getElementById('app').innerHTML = `<div class="center-shell"><div class="auth-card"><h3>无法连接集控服务器</h3><p class="muted">${esc(err.message)}</p></div></div>`;
  }
}

bootstrap();
