import { useEffect, useState } from 'react';
import { paginateRows } from '@/lib/workspaceUX';

function storageKey(resetKey, size) {
  if (typeof window === 'undefined') return '';
  return `ethra:pagination:${window.location.pathname}:${size}:${String(resetKey || '')}`;
}

function storedPage(resetKey, size, fallback) {
  const key = storageKey(resetKey, size);
  if (!key) return fallback;
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isFinite(value) && value >= 1 ? Math.trunc(value) : fallback;
  } catch {
    return fallback;
  }
}

export default function usePagination(rows = [], resetKey = '', size = 10, initialPage = 1) {
  const fallback = Math.max(1, Math.trunc(Number(initialPage)) || 1);
  const [selection, setSelection] = useState(() => ({
    key: resetKey,
    page: storedPage(resetKey, size, fallback),
  }));
  const page = selection.key === resetKey ? selection.page : storedPage(resetKey, size, 1);
  const paginated = paginateRows(rows, page, size);

  useEffect(() => {
    const key = storageKey(resetKey, size);
    if (!key) return;
    try {
      sessionStorage.setItem(key, String(paginated.page));
    } catch {
      // Paginação continua funcional sem sessionStorage.
    }
  }, [resetKey, size, paginated.page]);

  return {
    ...paginated,
    onPageChange: (next) => setSelection({ key: resetKey, page: next }),
  };
}
