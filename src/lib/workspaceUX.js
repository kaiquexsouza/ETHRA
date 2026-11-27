// UI-only helpers. These never grant permissions, fetch records or persist patient data.
export const normalizeSearch = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
export const matchesSearch = (value, query) =>
  normalizeSearch(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => normalizeSearch(value).includes(word));
export function paginateRows(rows = [], requestedPage = 1, requestedSize = 10) {
  const size = Math.max(1, Math.min(100, Math.trunc(Number(requestedSize)) || 10));
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.max(1, Math.min(pages, Math.trunc(Number(requestedPage)) || 1));
  const start = (page - 1) * size;
  return {
    rows: rows.slice(start, start + size),
    page,
    size,
    pages,
    total: rows.length,
    from: rows.length ? start + 1 : 0,
    to: Math.min(start + size, rows.length),
  };
}
export function routeBelongsTo(pathname, path) {
  const base = path.split('?')[0];
  return pathname === base || (base !== '/' && pathname.startsWith(base + '/'));
}
export function visibleNavigation(sections, permissionMap, isAdmin, hasPermission) {
  return sections
    .filter((section) => !section.adminOnly || isAdmin)
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => item.path !== '/requisicoes')
        .filter(
          (item) =>
            isAdmin || Boolean(permissionMap[item.path] && hasPermission(permissionMap[item.path])),
        )
        .filter(
          (item) =>
            item.path !== '/almoxarifado' ||
            isAdmin ||
            [
              'inventory.view',
              'inventory.manage',
              'inventory.approve',
              'inventory.count',
              'inventory.request',
            ].some(hasPermission),
        )
        .map((item) =>
          item.path === '/almoxarifado' &&
          !isAdmin &&
          !['inventory.view', 'inventory.manage', 'inventory.approve', 'inventory.count'].some(
            hasPermission,
          )
            ? {
                ...item,
                label: 'Minhas requisições',
                path: '/almoxarifado?tab=requests',
                keywords: [...(item.keywords || []), 'requisição', 'material', 'consumo interno'],
              }
            : item,
        ),
    }))
    .filter((section) => section.items.length);
}
