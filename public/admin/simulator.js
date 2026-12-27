// Inspector values only. The actual board is always rendered by Flutter.

export const BUILTIN_THEMES = [
  {
    id: 'light',
    name: '白板',
    base: 'light',
    builtin: true,
    colors: {
      surface: '#F4F8F6',
      surfaceContainerLow: '#FFFFFF',
      primary: '#006D40',
      primaryContainer: '#9CF8C8',
      onPrimaryContainer: '#00210F',
      onSurface: '#171D19',
      onSurfaceVariant: '#3F4941',
      outlineVariant: '#BFC9BF',
    },
    board: { top: '#EEF6F1', bottom: '#F8FBF9', gutter: 11 },
    chrome: { dock: 'rgba(255,255,255,0.94)', dockRadius: 999 },
    card: { fill: '#FFFFFF', ink: '#171D19', accent: '#006D40', radius: 18, shadow: 10, border: 1, padding: 1, gap: 1, stripe: true, divider: true },
  },
  {
    id: 'dark',
    name: '黑板',
    base: 'dark',
    builtin: true,
    colors: {
      surface: '#101410',
      surfaceContainerLow: '#181D19',
      primary: '#7EDBAE',
      primaryContainer: '#00522E',
      onPrimaryContainer: '#C9F3DE',
      onSurface: '#E0E4DE',
      onSurfaceVariant: '#BFC9BF',
      outlineVariant: '#3F4941',
    },
    board: { top: '#101410', bottom: '#181D19', gutter: 11 },
    chrome: { dock: 'rgba(28,33,29,0.94)', dockRadius: 999 },
    card: { fill: '#1D2927', ink: '#E0E4DE', accent: '#7EDBAE', radius: 18, shadow: 14, border: 1, padding: 1, gap: 1, stripe: true, divider: true },
  },
  {
    id: 'christmas',
    name: '暖冬圣诞',
    base: 'light',
    builtin: true,
    colors: {
      surface: '#FAF2E7',
      surfaceContainerLow: '#FFFDF9',
      primary: '#C43632',
      primaryContainer: '#FCE2DF',
      onPrimaryContainer: '#6E1815',
      onSurface: '#2B221B',
      onSurfaceVariant: '#6B5A4C',
      outlineVariant: '#E5D4BE',
    },
    board: { top: '#FAF2E7', bottom: '#F3E7D7', gutter: 11 },
    chrome: { dock: '#FFFDF2', dockRadius: 25 },
    card: { fill: '#FFFDF9', ink: '#2B221B', accent: '#C43632', radius: 22, shadow: 12, border: 1.2, padding: 1.05, gap: 1.05, stripe: true, divider: true },
  },
];

export const CARD_PRESETS = {
  '': { label: '跟随主题', style: null },
  classic_green: {
    label: '浅绿',
    style: { radius: 20, border: 1, shadow: 10, padding: 1.02, gap: 1.05, fill: '#F7FBF8', accent: '#1F7A4C', stripe: true, divider: true },
  },
  warm_paper: {
    label: '米白',
    style: { radius: 18, border: 1, shadow: 9, padding: 1.04, gap: 1.1, fill: '#FFFBF2', accent: '#B06D22', stripe: false, divider: true },
  },
  ocean_blue: {
    label: '浅蓝',
    style: { radius: 22, border: 1, shadow: 12, padding: 1.04, gap: 1.08, fill: '#F2F8FF', accent: '#1D62A6', stripe: true, divider: true },
  },
  holiday_christmas: {
    label: '节日红',
    style: { radius: 24, border: 1.5, shadow: 14, padding: 1.05, gap: 1.1, fill: '#FFF7F4', accent: '#C62828', stripe: true, divider: true, caption: '节日快乐 · 认真完成作业' },
  },
  custom: { label: '自定义', style: null },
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
