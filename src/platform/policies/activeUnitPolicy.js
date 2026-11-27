// UI preference only. The server independently authorizes every read/write.
// ETHRA operates with one concrete active unit at a time. The previous "*" /
// "all units" mode caused ambiguous worklists and is intentionally retired.
export function resolveUnitSelection(units, preference, ready = true) {
  if (!ready) return { status: 'loading', unit: null, unitId: '', hasScope: false };

  const normalizedUnits = Array.isArray(units) ? units.filter((row) => row?.id) : [];
  const preferred = preference && preference !== '*' ? preference : '';
  const unit = normalizedUnits.find((row) => row.id === preferred) || null;

  if (unit) {
    return {
      status: 'selected',
      unit,
      unitId: unit.id,
      hasScope: true,
      autoSelected: false,
    };
  }

  const fallback = normalizedUnits[0] || null;
  if (fallback) {
    return {
      status: 'selected',
      unit: fallback,
      unitId: fallback.id,
      hasScope: true,
      autoSelected: true,
      replacedPreference: Boolean(preference),
    };
  }

  return {
    status: preference ? 'invalid' : 'unselected',
    unit: null,
    unitId: '',
    hasScope: false,
    autoSelected: false,
  };
}

export function readUnitPreference(storage, userId) {
  try {
    const owner = storage.getItem('ethra_unit_owner');
    if (owner && owner !== userId) return '';
    const concreteUnit = storage.getItem('ethra_unit') || '';
    if (concreteUnit) return concreteUnit;

    // Legacy cleanup: the application no longer works in ambiguous "*" mode.
    if (storage.getItem('ethra_unit_mode') === 'all') {
      storage.removeItem('ethra_unit_mode');
      return '';
    }
    return '';
  } catch {
    return '';
  }
}

export function saveUnitPreference(storage, userId, value) {
  try {
    const concrete = value && value !== '*' ? value : '';
    storage.setItem('ethra_unit_owner', userId);
    storage.setItem('ethra_unit', concrete);
    storage.setItem('ethra_unit_mode', 'single');
  } catch {
    /* Persistence is optional. Authorization never depends on it. */
  }
}
