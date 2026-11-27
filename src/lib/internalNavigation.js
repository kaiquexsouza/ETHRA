const CURRENT_KEY = 'ethra:navigation:current';
const PREVIOUS_KEY = 'ethra:navigation:previous';

export function isSafeInternalPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

export function rememberInternalLocation(location) {
  if (typeof sessionStorage === 'undefined') return;
  const next = `${location.pathname || '/'}${location.search || ''}${location.hash || ''}`;
  try {
    const current = sessionStorage.getItem(CURRENT_KEY) || '';
    if (current && current !== next) sessionStorage.setItem(PREVIOUS_KEY, current);
    sessionStorage.setItem(CURRENT_KEY, next);
  } catch {
    // Navegação continua funcional sem sessionStorage.
  }
}

export function rememberedPreviousLocation(current = '') {
  if (typeof sessionStorage === 'undefined') return '';
  try {
    const previous = sessionStorage.getItem(PREVIOUS_KEY) || '';
    return isSafeInternalPath(previous) && previous !== current ? previous : '';
  } catch {
    return '';
  }
}
