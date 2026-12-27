import { esc } from './simulator.js';
import { scopedDevices } from './scope.js';

const bytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const opt = (value, label, active) => `<option value="${esc(value)}" ${value === active ? 'selected' : ''}>${esc(label)}</option>`;
const applicable = (policy, device) => policy.scope === 'global' ||
  (policy.scope === 'devices' ? policy.targetDeviceIds?.includes(device.id) : policy.targetClassIds?.includes(device.classId));
const platformName = { windows:'Windows', linux:'Linux', android:'Android', macos:'macOS' };

export function releaseFor(updates, choice) {
  if (choice === 'latest') return updates.releases.find(r => updates.policy.includePreRelease || !r.isPreRelease);
  return updates.releases.find(r => 'tag:' + r.tagName === choice);
}

function policyChoice({policy:p,releases}) {
  if (!['pinned','rollback'].includes(p.mode)) return p.mode || 'off';
  const rel = releases.find(r => p.targetTag ? r.tagName === p.targetTag : r.version === p.targetVersion);
  return rel ? 'tag:' + rel.tagName : 'off';
}

function meter(value, label) {
  return `<progress aria-label="${esc(label)}" max="100" ${value == null ? '' : 'value="' + value + '"'}></progress>`;
}

function cacheRow(asset) {
  const p = asset.downloadProgress || {};
  const busy = p.status === 'downloading';
  const done = asset.cached;
  const pct = done ? 100 : busy ? (p.total ? Math.min(99, Math.floor(p.received / p.total * 100)) : null) : 0;
  const label = platformName[asset.platform] || asset.platform;
  const info = done ? '已校验 · ' + bytes(asset.size) :
    p.error || (busy ? [bytes(p.received),p.total && ' / ' + bytes(p.total),p.speed && ' · ' + bytes(p.speed) + '/s'].filter(Boolean).join('') : '等待缓存');
  return `<div class="transfer">
    <div><strong>${esc(label)}</strong><small title="${esc(asset.name)}">${esc(asset.name)}</small></div>
    <div>${meter(pct,label + ' 缓存进度')}<small>${esc(info)}</small></div>
    ${done || busy ? '<span>' + (pct == null ? '下载中' : pct + '%') + '</span>' :
      '<button type="button" class="btn sm" data-cache-asset="' + esc(asset.id) + '">' + (p.error ? '重试' : '缓存') + '</button>'}
  </div>`;
}

function deviceRow(d, active, rel, policy) {
  const meta = d.meta || {};
  const version = rel.version;
  const reached = d.appVersion?.replace(/^v/i,'') === version;
  const text = meta.updateStatus || '';
  const reported = meta.updateVersion || text.match(/\bv(\d+\.\d+\.\d+(?:-[\w.]+)?)/i)?.[1];
  const fresh = active && applicable(policy,d) && (!reported || reported === version) && (!policy.pushedAt || meta.updateAt >= policy.pushedAt);
  const pct = Number.isFinite(meta.updateProgress) ? Math.round(meta.updateProgress * 100) : Number(text.match(/(\d{1,3})\s*%/)?.[1]);
  let status = !active || !applicable(policy,d) ? '尚未推送' : d.online ? '等待设备响应' : '等待上线';
  let progress = '';
  if (reached) status = '已是目标版本';
  else if (fresh && text) {
    status = text;
    if (!/失败|错误|拒绝|撤回/.test(text) && /下载|校验|安装|重启|连接集控/.test(text)) {
      progress = meter(Number.isFinite(pct) ? Math.min(100,pct) : null, d.name + ' 更新进度');
    }
  }
  return `<div class="transfer device" data-device="${esc(d.id)}">
    <div><strong>${esc(d.name)}</strong><small>${esc([d.className, d.appVersion && 'v'+d.appVersion].filter(Boolean).join(' · '))}</small></div>
    <div>${progress}<span>${esc(status)}</span></div>
    <small class="${d.online ? 'connected' : ''}">${d.online ? '在线' : '离线'}</small></div>`;
}

export function progressView(state, choice) {
  const {policy} = state.updates;
  const rel = releaseFor(state.updates, choice);
  if (!rel) return '';
  const active = policyChoice(state.updates) === choice;
  const devices = scopedDevices(state);
  const assets = rel.assets.filter(a => a.platform === 'windows' ? /\.zip$/i.test(a.name) :
    a.platform === 'linux' ? /\.tar\.gz$/i.test(a.name) : true);
  const ready = assets.filter(a => a.cached).length;
  const complete = devices.filter(d=>d.appVersion?.replace(/^v/i,'') === rel.version).length;
  return `<h3>服务器缓存 <small>${ready} / ${assets.length} 已就绪</small></h3>
    ${assets.map(cacheRow).join('') || '<p>此版本没有适用的更新包</p>'}
    <h3>设备进度 <small>${complete} / ${devices.length} 已达目标版本</small></h3>
    ${devices.map(d=>deviceRow(d,active,rel,policy)).join('') || '<p>该范围还没有设备</p>'}`;
}

export function pushView(state, archive) {
  const {policy:p, releases} = state.updates;
  const current = policyChoice(state.updates);
  const choice = state.pushChoice ?? current;
  const currentScope = p.scope === 'devices' ? p.targetDeviceIds?.length + ' 台设备' :
    p.scope === 'classes' ? p.targetClassIds?.length + ' 个班级' : '整个学校';
  const timing = state.installTiming || p.timing || 'startup';
  return `<div class="push">
    <div class="row-between"><span id="active-policy">${current === 'off' ? '未启用托管更新' : '当前策略 · ' + esc(currentScope) + ' · ' + esc(current === 'latest' ? '跟随最新版' : p.targetTag || p.targetVersion)}</span>
    <button type="button" class="btn sm" data-action="sync-releases">同步版本列表</button></div>
    <form id="update-policy-form">
      <label class="setting"><span>推送版本<small>选择后自动缓存并校验安装包</small></span>
        <select class="select" name="release">
          ${opt('off','关闭托管更新',choice)}${opt('latest','自动跟随最新版',choice)}
          ${releases.map(r=>opt('tag:'+r.tagName,r.tagName+(r.isPreRelease?' · 预览版':''),choice)).join('')}
        </select></label>
      <label class="setting"><span>安装时机<small>下载完成后生效</small></span>
        <select class="select" name="timing">
          ${[['startup','下次启动'],['immediate','立即重启安装'],['idle','空闲 2 分钟后重启'],['window','指定维护时段'],['confirm','由教室确认']].map(([k,v])=>opt(k,v,timing)).join('')}
        </select></label>
      <div class="setting" id="window-times" ${timing==='window'?'':'hidden'}>维护时段<div class="row">
        <input type="time" class="input" aria-label="开始时间" name="windowStart" value="${esc(p.windowStart)}"/>至
        <input type="time" class="input" aria-label="结束时间" name="windowEnd" value="${esc(p.windowEnd)}"/></div></div>
      <details class="push-more"><summary>更多选项</summary>
        <label class="setting">版本来源<select class="select" name="updateSource">${[['auto','自动选择'],['gitee','Gitee'],['github','GitHub']].map(([k,v])=>opt(k,v,p.updateSource)).join('')}</select></label>
        <label class="setting">回退到指定版本<input type="checkbox" name="rollback" ${p.mode==='rollback'?'checked':''}/></label>
        <label class="setting">允许教室跳过更新<input type="checkbox" name="allowSkip" ${p.allowSkip?'checked':''}/></label>
      </details>
      <div class="row-between push-footer"><span>范围内在线 ${scopedDevices(state).filter(d=>d.online).length} / ${scopedDevices(state).length} 台</span>
        <button class="btn primary" type="submit">${choice==='off'?'保存策略':'推送更新'}</button></div>
    </form>
    <section id="transfers">${progressView(state,choice)}</section>
    <details class="push-more"><summary>离线上传与缓存管理</summary>${archive}</details>
  </div>`;
}
