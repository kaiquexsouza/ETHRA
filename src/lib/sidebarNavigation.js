import { matchesSearch, routeBelongsTo } from './workspaceUX.js';

// Receives only the navigation already filtered by the effective permissions.
export function filterNavigation(sections, query = '') {
  if (!query.trim()) return sections;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        matchesSearch([section.label, item.label, ...(item.keywords || [])].join(' '), query),
      ),
    }))
    .filter((section) => section.items.length);
}

export function activeNavigationPath(sections, pathname) {
  const candidates = sections
    .flatMap((section) => section.items)
    .flatMap((item) =>
      [item.path, ...(item.activePaths || [])]
        .filter((path) => routeBelongsTo(pathname, path))
        .map((path) => ({ path: item.path, specificity: path.split('?')[0].length })),
    );
  return candidates.sort((a, b) => b.specificity - a.specificity)[0]?.path || '';
}

export function initialCollapsedSections(sections, pathname) {
  const activePath = activeNavigationPath(sections, pathname);
  return Object.fromEntries(
    sections.map((section) => [
      section.label,
      !section.items.some((item) => item.path === activePath),
    ]),
  );
}
