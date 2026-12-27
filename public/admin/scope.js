import { esc } from './simulator.js';

const sections = [
  ['workbench', '作业看板', 'M3 4h18v13H3z M8 21h8 M12 17v4 M7 8h10 M7 12h6'],
  ['permissions', '使用权限', 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6'],
  ['packages', '主题与插件', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
  ['notify', '通知与指令', 'M3 9h5l12-5v16L8 15H3z M8 9v6l2 6H6l-2-6'],
  ['updates', '版本推送', 'M12 16V3 M7 8l5-5 5 5 M3 14v6h18v-6'],
  ['detail', '班级与设备', 'M2 4h14v12H2z M6 20h6 M9 16v4 M15 10h7v11h-7z'],
  ['library', '资源库', 'M3 4h5v16H3z M10 4h4v16h-4z M16 5l4-1 3 15-4 1z'],
  ['ai', 'AI 服务', 'M12 3q0 8 9 9-9 1-9 9-1-8-9-9 8-1 9-9z M19 2v5m-2.5-2.5h5'],
  ['settings', '系统设置', 'M3 6h5m4 0h9M3 18h10m4 0h4 M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
];

export function scopeLabel(state) {
  const list = state.selectedTargets;
  if (list[0].scope === 'global') return '整个学校';
  if (list.length === 1) return nameOf(state, list[0]);
  return list[0].scope === 'class' ? list.length + ' 个班级' : list.length + ' 台设备';
}

export function nameOf(state, target) {
  if (target.scope === 'global') return '整个学校';
  const source = target.scope === 'class' ? state.classes : state.devices;
  return source.find(x => x.id === target.targetId)?.name || '目标已移除';
}

export function scopedDevices(state) {
  const ids = new Set(state.selectedTargets.map(t => t.targetId));
  const scope = state.focusTarget.scope;
  return state.devices.filter(d => scope === 'global' || ids.has(scope === 'class' ? d.classId : d.id));
}

export function navigation(state) {
  const devices = scopedDevices(state);
  const pending = state.pairings.filter(p => p.status === 'pending').length;
  const nav = sections.map(([key, title, path], i) =>
    `${i === 5 ? '<small>管理</small>' : ''}
    <button data-nav="${key}" ${state.view === key ? 'aria-current="page"' : ''}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>
      ${title}${key === 'detail' && pending ? ' (' + pending + ')' : ''}
    </button>`).join('');
  return `<aside class="rail">
    <header class="topbar"><img class="brand-logo" src="./brand.svg" alt=""/><strong>作业帖集控</strong></header>
    <button id="scope-picker" aria-haspopup="dialog"><span>应用范围</span><strong>${esc(scopeLabel(state))}</strong></button>
    <div class="scope-info">${devices.length} 台设备 · ${devices.filter(d=>d.online).length} 台在线</div>
    <nav aria-label="集控设置">${nav}</nav>
    <footer><div title="${esc(state.org?.name)}">${esc(state.org?.name)}</div><button class="btn ghost sm" data-action="logout">退出</button></footer>
  </aside>`;
}

export function openPicker(state, openModal, closeModal, onApply) {
  let mode = state.focusTarget.scope;
  const chosen = { class: new Set(), device: new Set() };
  for (const t of state.selectedTargets) chosen[t.scope]?.add(t.targetId);
  openModal('选择应用范围', `<div id="scope-options"></div>`, {
    footHtml: '<button class="btn" id="cancel-range">取消</button><button class="btn primary" id="confirm-range">应用范围</button>',
  });
  const root = document.getElementById('scope-options');
  const apply = document.getElementById('confirm-range');
  const update = () => {
    const n = chosen[mode]?.size || 0;
    apply.disabled = mode !== 'global' && !n;
    apply.textContent = n ? '应用范围 (' + n + ')' : '应用范围';
  };
  const draw = () => {
    const rows = mode === 'class' ? state.classes : state.devices;
    root.innerHTML = `<div class="range-tabs">${[['global','整个学校'],['class','指定班级'],['device','具体设备']].map(([key,label]) =>
      `<button data-range="${key}" aria-pressed="${mode === key}">${label}</button>`).join('')}</div>
      ${mode === 'global' ? `<p>包括全校 ${state.classes.length} 个班级和 ${state.devices.length} 台设备。新接入的设备也会继承全校设置。</p>` :
      `<div class="row"><input type="search" class="input" placeholder="搜索名称、年级或 IP" aria-label="搜索目标"/><button class="btn sm ghost" data-pick="all">全选</button><button class="btn sm ghost" data-pick="none">清空</button></div>
      <div class="range-list">${rows.map(row => {
        const info = mode === 'class' ? (row.grade || '') + ' · ' + state.devices.filter(d=>d.classId === row.id).length + ' 台设备' :
          [row.className, row.ip, row.online ? '在线' : '离线'].filter(Boolean).join(' · ');
        return `<label><input type="checkbox" data-select-target="${mode}" data-target-id="${esc(row.id)}" ${chosen[mode].has(row.id) ? 'checked' : ''}/><span>${esc(row.name)}<small>${esc(info.replace(/^ · /,''))}</small></span></label>`;
      }).join('') || '<p>还没有可选目标</p>'}</div>`}`;
    update();
  };
  root.onclick = e => {
    const { range, pick } = e.target.dataset;
    if (range) { mode = range; draw(); }
    if (pick) {
      for (const input of root.querySelectorAll('label:not([hidden]) input')) {
        input.checked = pick === 'all';
        chosen[mode][input.checked ? 'add' : 'delete'](input.dataset.targetId);
      }
      update();
    }
  };
  root.oninput = ({target}) => {
    if (target.type === 'search') {
      for (const label of root.querySelectorAll('label')) label.hidden = !label.textContent.toLowerCase().includes(target.value.trim().toLowerCase());
    } else {
      chosen[mode][target.checked ? 'add' : 'delete'](target.dataset.targetId);
      update();
    }
  };
  apply.onclick = () => {
    const targets = mode === 'global' ? [{scope:mode,targetId:''}] : [...chosen[mode]].map(targetId => ({scope:mode,targetId}));
    if (!targets.length) return;
    closeModal();
    onApply(targets);
  };
  document.getElementById('cancel-range').onclick = closeModal;
  draw();
}
