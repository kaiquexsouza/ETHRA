export const ETHRA_THEME_STORAGE_KEY = 'ethra_theme';
export const ETHRA_THEMES = ['light', 'dark', 'system'];

export function normalizeTheme(value) {
  return ETHRA_THEMES.includes(value) ? value : 'system';
}

export function resolveTheme(theme, systemPrefersDark = false) {
  const normalized = normalizeTheme(theme);
  if (normalized === 'system') return systemPrefersDark ? 'dark' : 'light';
  return normalized;
}

export function nextTheme(theme) {
  const normalized = normalizeTheme(theme);
  const index = ETHRA_THEMES.indexOf(normalized);
  return ETHRA_THEMES[(index + 1) % ETHRA_THEMES.length];
}
