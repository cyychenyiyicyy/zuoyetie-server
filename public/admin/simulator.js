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

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
