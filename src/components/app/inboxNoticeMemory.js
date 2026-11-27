// Session-only presentation state. This never acknowledges or changes a process.
const STORAGE_KEY = 'ethra:inbox-notices:v1';
const MAX_KEYS = 5000; // Same safe workspace ceiling as processInboxGateway/access.ts.
const validKey = (value) => typeof value === 'string' && /^[a-zA-Z0-9:_-]{1,240}$/.test(value);

export function sectorInboxScope({
  user,
  unitId,
  personaCode = '',
  simulation = false,
  permissions = [],
}) {
  return JSON.stringify([
    user?.id || '',
    user?.organization_id || '',
    user?.role || '',
    user?.access_profile_id || '',
    unitId || '',
    personaCode,
    simulation ? 'preview' : 'real',
    [...permissions].sort(),
  ]);
}

export function createInboxNoticeMemory({ storage }) {
  let scope = '';
  let keys = new Set();
  const start = (nextScope) => {
    if (scope === nextScope) return;
    scope = nextScope;
    keys = new Set();
    try {
      const raw = storage().getItem(STORAGE_KEY);
      if (!raw || raw.length > 1300000) return;
      const saved = JSON.parse(raw);
      if (
        saved.version === 1 &&
        saved.scope === scope &&
        Array.isArray(saved.keys) &&
        saved.keys.length <= MAX_KEYS &&
        saved.keys.every(validKey)
      )
        keys = new Set(saved.keys);
    } catch {
      /* Storage is optional; in-memory notices remain usable. */
    }
  };
  return {
    observe({ scopeKey, rows, sectors }) {
      if (!scopeKey) return '';
      start(scopeKey);
      const routes = new Map(
        sectors
          .filter(
            (s) => typeof s.path === 'string' && s.path.startsWith('/') && !s.path.startsWith('//'),
          )
          .map((s) => [s.key, s.path]),
      );
      const eligible = rows.filter(
        (row) =>
          row.unread && row.recipient && validKey(row.delivery_key) && routes.has(row.sector_key),
      );
      const arrivals = eligible.filter((row) => !keys.has(row.delivery_key));
      // Keep only IDs from the current complete workspace; no subjects, authors or timestamps.
      const nextKeys = [...new Set(eligible.map((row) => row.delivery_key))].slice(-MAX_KEYS);
      const changed = nextKeys.length !== keys.size || nextKeys.some((key) => !keys.has(key));
      keys = new Set(nextKeys);
      if (changed || !nextKeys.length) {
        try {
          storage().setItem(STORAGE_KEY, JSON.stringify({ version: 1, scope, keys: nextKeys }));
        } catch {
          /* A blocked/full store must not hide current counters or stop the app. */
        }
      }
      const latest = arrivals.sort((a, b) =>
        String(b.arrived_at || '').localeCompare(String(a.arrived_at || '')),
      )[0];
      return latest ? routes.get(latest.sector_key) : '';
    },
  };
}

export const inboxNoticeMemory = createInboxNoticeMemory({ storage: () => window.sessionStorage });
