// Live 16:9 Classroom Screen Simulator & Theme/Card Style helpers

export const BUILTIN_THEMES = [
  {
    id: 'light',
    name: '默认浅色',
    base: 'light',
    builtin: true,
    colors: {
      surface: '#F4F7F5',
      surfaceContainerLow: '#FFFFFF',
      primary: '#006D40',
      primaryContainer: '#D4F4E2',
      onPrimaryContainer: '#002110',
      onSurface: '#171D19',
      onSurfaceVariant: '#5A6A61',
      outlineVariant: '#D8E3DC',
    },
    board: { top: '#EEF6F1', bottom: '#F8FBF9', gutter: 11 },
    chrome: { dock: 'rgba(255,255,255,0.94)', dockRadius: 24 },
    card: { fill: '#FFFFFF', ink: '#171D19', accent: '#006D40', radius: 18, shadow: 10, border: 1, padding: 1, gap: 1, stripe: true, divider: true },
  },
  {
    id: 'dark',
    name: '深夜护眼',
    base: 'dark',
    builtin: true,
    colors: {
      surface: '#111613',
      surfaceContainerLow: '#19211D',
      primary: '#67D9A1',
      primaryContainer: '#004E2E',
      onPrimaryContainer: '#B7F7D6',
      onSurface: '#E5EDE8',
      onSurfaceVariant: '#9EB1A6',
      outlineVariant: '#2D3A33',
    },
    board: { top: '#0D1310', bottom: '#151E19', gutter: 11 },
    chrome: { dock: 'rgba(26,35,30,0.94)', dockRadius: 24 },
    card: { fill: '#1A231E', ink: '#E7EFEA', accent: '#67D9A1', radius: 18, shadow: 14, border: 1, padding: 1, gap: 1, stripe: true, divider: true },
  },
  {
    id: 'christmas',
    name: '冬日雪松',
    base: 'light',
    builtin: true,
    colors: {
      surface: '#EDF5F0',
      surfaceContainerLow: '#FFFDF8',
      primary: '#B92C2C',
      primaryContainer: '#FCE2DE',
      onPrimaryContainer: '#5A1111',
      onSurface: '#1E2A22',
      onSurfaceVariant: '#53685B',
      outlineVariant: '#C7DDD0',
    },
    board: { top: '#DCEFE4', bottom: '#F6FBF7', gutter: 11 },
    chrome: { dock: 'rgba(255,252,246,0.94)', dockRadius: 26 },
    card: { fill: '#FFFDF9', ink: '#1E2A22', accent: '#B92C2C', radius: 22, shadow: 12, border: 1.2, padding: 1.05, gap: 1.05, stripe: true, divider: true },
  },
];

export const CARD_PRESETS = {
  '': { label: '跟随主题', style: null },
  classic_green: {
    label: '青翠校园',
    style: { radius: 20, border: 1, shadow: 10, padding: 1.02, gap: 1.05, fill: '#F7FBF8', accent: '#1F7A4C', stripe: true, divider: true },
  },
  warm_paper: {
    label: '暖纸手账',
    style: { radius: 18, border: 1, shadow: 9, padding: 1.04, gap: 1.1, fill: '#FFFBF2', accent: '#B06D22', stripe: false, divider: true },
  },
  ocean_blue: {
    label: '海洋蓝调',
    style: { radius: 22, border: 1, shadow: 12, padding: 1.04, gap: 1.08, fill: '#F2F8FF', accent: '#1D62A6', stripe: true, divider: true },
  },
  holiday_christmas: {
    label: '节日雪松',
    style: { radius: 24, border: 1.5, shadow: 14, padding: 1.05, gap: 1.1, fill: '#FFFDF8', accent: '#B92C2C', stripe: true, divider: true },
  },
  custom: { label: '自定义', style: null },
};

export const BUILTIN_SUBJECTS = [
  { id: 'chinese', name: '语文', short: '语', color: '#B3261E' },
  { id: 'math', name: '数学', short: '数', color: '#0B57D0' },
  { id: 'english', name: '英语', short: '英', color: '#8F5000' },
  { id: 'physics', name: '物理', short: '物', color: '#6A3BC4' },
  { id: 'chemistry', name: '化学', short: '化', color: '#00695C' },
  { id: 'biology', name: '生物', short: '生', color: '#2E6B32' },
  { id: 'politics', name: '政治', short: '政', color: '#A61B4A' },
  { id: 'history', name: '历史', short: '史', color: '#8D4E13' },
  { id: 'geography', name: '地理', short: '地', color: '#006874' },
  { id: 'other', name: '其他', short: '其', color: '#455A64' },
];

export const SAMPLE_BOARD = {
  chinese: [
    { book: '同步学与练', detail: '第 14 课《岳阳楼记》课后拓展', due: '明天早读交' },
    { book: '默写本', detail: '背诵并默写第三自然段', due: '明天默写' },
  ],
  math: [
    { book: '导学案', detail: 'P42-44 一元二次方程应用题 1-6', due: '明天交' },
    { book: '校本练习', detail: '订正昨天的错题并整理思路', due: '晚自习下课交' },
  ],
  english: [
    { book: '阳光课堂', detail: 'Unit 4 Section B 阅读理解两篇', due: '明天交' },
    { book: '单词听写', detail: '朗读并记忆 P28-29 重点短语', due: '明天早读交' },
  ],
  physics: [
    { book: '优化学案', detail: 'P18 凸透镜成像规律作图题', due: '明天交' },
  ],
  chemistry: [
    { book: '四翼练习', detail: 'P21 化学方程式配平专项训练', due: '下周一交' },
  ],
  history: [
    { book: '名校学案', detail: '整理第三单元时间轴笔记', due: '明天不交' },
  ],
};

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function argbToHex(val, fallback = '') {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(val.trim())) {
    const clean = val.trim();
    return clean.length === 9 ? '#' + clean.slice(3) : clean.toUpperCase();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    const rgb = (val >>> 0) & 0xffffff;
    return '#' + rgb.toString(16).padStart(6, '0').toUpperCase();
  }
  return fallback;
}

export function hexToArgbInt(hex) {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return null;
  return (0xff000000 | parseInt(clean.slice(1), 16)) >>> 0;
}

export function resolveThemeObject(themeId, themePackMap) {
  if (themeId && themePackMap && themePackMap[themeId]) {
    const pack = themePackMap[themeId];
    const base = pack.base === 'dark' ? BUILTIN_THEMES[1] : BUILTIN_THEMES[0];
    return {
      ...base,
      ...pack,
      colors: { ...base.colors, ...(pack.colors || {}) },
      board: { ...base.board, ...(pack.board || {}) },
      chrome: { ...base.chrome, ...(pack.chrome || {}) },
      card: { ...base.card, ...(pack.card || {}) },
    };
  }
  return BUILTIN_THEMES.find((t) => t.id === themeId) || BUILTIN_THEMES[0];
}

export function resolveCardVisual(policy, themeObj) {
  const baseCard = {
    radius: 18,
    border: 1,
    shadow: 10,
    padding: 1,
    gap: 1,
    fill: '',
    accent: '',
    ink: '',
    stripe: true,
    divider: true,
    caption: '',
    parts: {},
    ...(themeObj?.card || {}),
  };
  const presetId = policy?.cardStylePreset || '';
  if (presetId && presetId !== 'custom' && CARD_PRESETS[presetId]?.style) {
    Object.assign(baseCard, CARD_PRESETS[presetId].style);
  }
  if (presetId === 'custom' && policy?.cardStyleCustom && typeof policy.cardStyleCustom === 'object') {
    const c = policy.cardStyleCustom;
    if (c.radius != null) baseCard.radius = Number(c.radius);
    if (c.border != null) baseCard.border = Number(c.border);
    if (c.shadow != null) baseCard.shadow = Number(c.shadow);
    if (c.padding != null) baseCard.padding = Number(c.padding);
    if (c.gap != null) baseCard.gap = Number(c.gap);
    if (c.stripe != null) baseCard.stripe = Boolean(c.stripe);
    if (c.divider != null) baseCard.divider = Boolean(c.divider);
    if (c.caption != null) baseCard.caption = String(c.caption);
    if (c.fill != null) baseCard.fill = argbToHex(c.fill, baseCard.fill);
    if (c.accent != null) baseCard.accent = argbToHex(c.accent, baseCard.accent);
    if (c.parts && typeof c.parts === 'object') baseCard.parts = c.parts;
  }
  return baseCard;
}

function renderCanvasSvg(canvas) {
  if (!canvas || !Array.isArray(canvas.back) || canvas.back.length === 0) return '';
  const w = Number(canvas.width) || 1600;
  const h = Number(canvas.height) || 900;
  const defs = [];
  const shapes = [];
  canvas.back.forEach((item, idx) => {
    let fill = item.fill;
    if (Array.isArray(fill) && fill.length >= 2) {
      const gid = `sim-g-${idx}`;
      const stops = fill
        .map((c, i) => `<stop offset="${Math.round((i / (fill.length - 1)) * 100)}%" stop-color="${esc(c)}" />`)
        .join('');
      defs.push(`<linearGradient id="${gid}" x1="0%" y1="0%" x2="0%" y2="100%">${stops}</linearGradient>`);
      fill = `url(#${gid})`;
    }
    const fillAttr = typeof fill === 'string' ? esc(fill) : 'transparent';
    if (item.type === 'rect') {
      shapes.push(
        `<rect x="${Number(item.x) || 0}" y="${Number(item.y) || 0}" width="${Number(item.width) || 0}" height="${Number(item.height) || 0}" rx="${Number(item.radius) || 0}" fill="${fillAttr}" />`
      );
    } else if (item.type === 'ellipse') {
      const rx = (Number(item.width) || 0) / 2;
      const ry = (Number(item.height) || 0) / 2;
      const cx = (Number(item.x) || 0) + rx;
      const cy = (Number(item.y) || 0) + ry;
      shapes.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fillAttr}" />`);
    }
  });
  return `<svg class="sim-canvas-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${shapes.join('')}</svg>`;
}

export function renderSimulatorHtml({
  orgName,
  className,
  todayKey,
  policy,
  themeId,
  themePackMap,
  board,
  useSampleData,
  announcements,
  plugins,
  popupPreview,
}) {
  const theme = resolveThemeObject(themeId, themePackMap);
  const card = resolveCardVisual(policy, theme);
  const colors = theme.colors || {};
  const isDark = theme.base === 'dark';

  const bgTop = theme.board?.top || colors.surface || (isDark ? '#0E1511' : '#EFF6F2');
  const bgBottom = theme.board?.bottom || colors.surfaceContainer || bgTop;
  const ink = colors.onSurface || (isDark ? '#E7EFEA' : '#171D19');
  const muted = colors.onSurfaceVariant || (isDark ? '#9EB1A6' : '#5E6E64');
  const primary = colors.primary || '#006D40';
  const primarySoft = colors.primaryContainer || (isDark ? '#0B513A' : '#D4F4E2');
  const primaryInk = colors.onPrimaryContainer || (isDark ? '#C5F9E0' : '#002110');
  const dockBg = theme.chrome?.dock || (isDark ? 'rgba(26,35,30,0.92)' : 'rgba(255,255,255,0.94)');
  const dockRadius = Math.min(40, Math.max(8, Number(theme.chrome?.dockRadius ?? 24)));
  const gutter = Math.min(20, Math.max(6, Math.round((Number(theme.board?.gutter) || 12) * 0.85)));

  const cardFill = card.fill || colors.surfaceContainerLow || (isDark ? '#1B2520' : '#FFFFFF');
  const cardInk = card.ink || ink;
  const cardBorderColor = colors.outlineVariant || (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(20,40,28,0.12)');
  const radiusPx = Math.round(Math.min(34, Math.max(0, Number(card.radius ?? 18))) * 0.85);
  const borderPx = Math.min(4, Math.max(0, Number(card.border ?? 1)));
  const shadowNum = Math.min(28, Math.max(0, Number(card.shadow ?? 10)));
  const padScale = Math.min(1.8, Math.max(0.5, Number(card.padding ?? 1)));
  const gapScale = Math.min(2.2, Math.max(0.4, Number(card.gap ?? 1)));
  const titleSize = Number(card.parts?.title?.size || 1);
  const titleWeight = card.parts?.title?.bold === false ? 500 : 700;
  const bookSize = Number(card.parts?.book?.size || 1);
  const bookWeight = card.parts?.book?.bold === false ? 500 : 700;
  const detailSize = Number(card.parts?.detail?.size || 1);

  const screenStyle = [
    `--sim-bg-top:${esc(bgTop)}`,
    `--sim-bg-bottom:${esc(bgBottom)}`,
    `--sim-ink:${esc(ink)}`,
    `--sim-muted:${esc(muted)}`,
    `--sim-primary:${esc(primary)}`,
    `--sim-primary-soft:${esc(primarySoft)}`,
    `--sim-primary-ink:${esc(primaryInk)}`,
    `--sim-dock-bg:${esc(dockBg)}`,
    `--sim-dock-radius:${dockRadius}px`,
    `--sim-gutter:${gutter}px`,
    `--card-fill:${esc(cardFill)}`,
    `--card-ink:${esc(cardInk)}`,
    `--card-border-color:${esc(cardBorderColor)}`,
    `--card-radius:${radiusPx}px`,
    `--card-border:${borderPx}px`,
    `--card-shadow-y:${Math.round(shadowNum * 0.35)}px`,
    `--card-shadow-blur:${Math.round(shadowNum * 1.4)}px`,
    `--card-shadow-alpha:${(Math.min(0.24, shadowNum * 0.008)).toFixed(3)}`,
    `--card-pad-y:${Math.round(9 * padScale)}px`,
    `--card-pad-x:${Math.round(11 * padScale)}px`,
    `--card-gap:${Math.round(5 * gapScale)}px`,
    `--part-title-size:${titleSize}`,
    `--part-title-weight:${titleWeight}`,
    `--part-book-size:${bookSize}`,
    `--part-book-weight:${bookWeight}`,
    `--part-detail-size:${detailSize}`,
  ].join(';');

  // Resolve homework cards (real today data OR sample data)
  const dayMap = board?.days?.[todayKey] || {};
  const hasRealToday = Object.values(dayMap).some((arr) => Array.isArray(arr) && arr.length > 0);
  const activeDay = (!useSampleData && hasRealToday) ? dayMap : SAMPLE_BOARD;

  const subjectDefs = Array.isArray(policy?.managedSubjects) && policy.managedSubjects.length > 0
    ? policy.managedSubjects
    : Array.isArray(board?.subjects) && board.subjects.length > 0
      ? board.subjects
      : BUILTIN_SUBJECTS;

  const subjectLookup = new Map();
  for (const s of BUILTIN_SUBJECTS) subjectLookup.set(s.id, s);
  for (const s of subjectDefs) {
    if (s && s.id) {
      const fb = subjectLookup.get(s.id);
      subjectLookup.set(s.id, {
        id: s.id,
        name: s.name || fb?.name || s.id,
        short: s.short || (s.name || fb?.name || '?').slice(0, 1),
        color: fb?.color || primary,
      });
    }
  }

  const cardEntries = Object.entries(activeDay)
    .filter(([, list]) => Array.isArray(list) && list.length > 0)
    .slice(0, 6);

  const cardsHtml = cardEntries
    .map(([subId, items]) => {
      const sub = subjectLookup.get(subId) || { id: subId, name: subId, short: subId.slice(0, 1), color: primary };
      const accent = card.accent || sub.color || primary;
      const rowsHtml = items
        .slice(0, 3)
        .map(
          (it, idx) => `
          <div class="sim-hw-row">
            <span class="sim-hw-num">${idx + 1}.</span>
            <div>
              ${it.book ? `<span class="sim-hw-book">${esc(it.book)}</span> ` : ''}
              <span class="sim-hw-detail">${esc(it.detail || '')}</span>
              ${it.due ? `<span class="sim-hw-due">${esc(it.due)}</span>` : ''}
            </div>
          </div>`
        )
        .join('');
      return `
        <div class="sim-card ${card.stripe ? 'has-stripe' : ''} ${card.divider ? 'has-divider' : ''}" style="--card-accent:${esc(accent)}">
          ${card.stripe ? '<div class="sim-card-stripe"></div>' : ''}
          <div class="sim-card-head">
            <div class="sim-card-sub">
              <span class="sim-sub-icon">${esc(sub.short)}</span>
              <span class="sim-sub-title">${esc(sub.name)}</span>
            </div>
            <span class="sim-sub-count">${items.length} 项</span>
          </div>
          ${card.caption ? `<div class="sim-card-caption">${esc(card.caption)}</div>` : ''}
          <div class="sim-hw-list">${rowsHtml}</div>
        </div>`;
    })
    .join('');

  const topAnn = Array.isArray(announcements) && announcements.length > 0 ? announcements[0] : null;
  const marqueeHtml = topAnn
    ? `<div class="sim-marquee ${esc(topAnn.tone || 'info')}">
         <span>公告</span>
         <span style="overflow:hidden;text-overflow:ellipsis">${esc(topAnn.text)}</span>
       </div>`
    : '';

  const locks = [];
  if (policy?.readOnlyMode) locks.push('只读');
  if (policy?.lockTheme) locks.push('锁定主题');
  if (policy?.lockCardStyles) locks.push('锁定卡片');
  if (policy?.scale) locks.push(`${Math.round(policy.scale * 100)}%`);

  const activePlugins = (Array.isArray(plugins) ? plugins : []).filter((p) => p.mode !== 'blocked').slice(0, 3);
  const pluginPillsHtml = activePlugins
    .map((p) => `<span class="sim-dock-pill plugin">${esc(p.name || p.id)}</span>`)
    .join('');

  const bgPngHtml = theme.board?.png
    ? `<div class="sim-bg-layer" style="background-image:url('data:image/png;base64,${esc(theme.board.png)}');opacity:${Number(theme.board.opacity ?? 0.35)}"></div>`
    : '';

  const christmasDecor =
    themeId === 'christmas'
      ? `<svg class="sim-canvas-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
           <circle cx="180" cy="120" r="14" fill="#fff" opacity=".65"/>
           <circle cx="480" cy="70" r="9" fill="#fff" opacity=".55"/>
           <circle cx="1180" cy="110" r="12" fill="#fff" opacity=".6"/>
           <circle cx="1440" cy="170" r="16" fill="#fff" opacity=".5"/>
           <path d="M0 840 Q420 760 840 835 T1600 810 L1600 900 L0 900 Z" fill="#ffffff" opacity=".72"/>
         </svg>`
      : '';

  const popupHtml = popupPreview
    ? `<div class="sim-popup-preview">
         <div style="font-weight:700;margin-bottom:3px">${esc(popupPreview.title || '集控弹窗通知')}</div>
         <div style="opacity:.9">${esc(popupPreview.message || '')}</div>
       </div>`
    : '';

  return `
    <div class="sim-bezel">
      <div class="sim-screen" style="${screenStyle}">
        ${renderCanvasSvg(theme.canvas)}
        ${christmasDecor}
        ${bgPngHtml}
        <div class="sim-topbar">
          <div class="sim-brand">
            <img src="./brand.svg" alt="作业帖" />
            <span class="sim-brand-name">${esc(className || orgName || '作业帖')}</span>
            ${policy?.customTitleBadge ? `<span class="sim-badge">${esc(policy.customTitleBadge)}</span>` : ''}
          </div>
          <div class="sim-top-meta">
            <span>${esc(todayKey)} · ${esc(theme.name)}</span>
            ${locks.map((l) => `<span class="sim-lock-chip">${esc(l)}</span>`).join('')}
          </div>
        </div>
        ${marqueeHtml}
        <div class="sim-board">${cardsHtml}</div>
        <div class="sim-dock-wrap">
          <div class="sim-dock">
            <span class="sim-dock-pill primary">布置作业</span>
            <span class="sim-dock-pill">交作业</span>
            <span class="sim-dock-pill">今天</span>
            <span class="sim-dock-pill">${esc(theme.name)}</span>
            ${pluginPillsHtml}
          </div>
        </div>
        ${popupHtml}
      </div>
    </div>`;
}
