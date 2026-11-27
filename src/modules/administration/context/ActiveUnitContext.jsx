import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { loadAuthorizedUnits } from '@/modules/administration/services/unitContextService';
import {
  readUnitPreference,
  resolveUnitSelection,
  saveUnitPreference,
} from '@/platform/policies/activeUnitPolicy';

const Context = createContext(/** @type {any} */ (null));
export function ActiveUnitProvider({ children }) {
  const { user, accessReady, effectivePermissions = [], isExperienceSimulation } = useAuth();
  const client = useQueryClient();
  const unitChangeGuards = useRef(new Set());
  const registerUnitChangeGuard = useCallback((guard) => {
    unitChangeGuards.current.add(guard);
    return () => {
      unitChangeGuards.current.delete(guard);
    };
  }, []);
  const userId = user?.id || '';
  const accessKey = `${userId}:${user?.organization_id || ''}:${user?.role || ''}:${user?.access_profile_id || ''}:${isExperienceSimulation ? 'preview' : 'real'}:${[...effectivePermissions].sort().join('|')}`;
  const [selection, setSelection] = useState(() => ({
    owner: userId,
    value: readUnitPreference(localStorage, userId),
  }));
  const preference = selection.owner === userId ? selection.value : '';
  const query = useQuery({
    queryKey: ['active-unit-context', accessKey],
    queryFn: () => loadAuthorizedUnits({ expectedUserId: userId }),
    enabled: Boolean(userId && accessReady),
    staleTime: 30000,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const units = query.isError ? [] : query.data || [];
  const state = resolveUnitSelection(
    units,
    preference,
    !query.isPending && !query.isError && Boolean(accessReady),
  );
  const chooseUnit = useCallback(
    (value) => {
      if (!value || value === '*' || !units.some((unit) => unit.id === value)) return;
      if ([...unitChangeGuards.current].some((guard) => guard(value) === false)) return;
      saveUnitPreference(localStorage, userId, value);
      setSelection({ owner: userId, value });
      window.dispatchEvent(
        new CustomEvent('ethra:unit', { detail: { source: 'active-unit', value } }),
      );
    },
    [userId, units],
  );

  useEffect(() => {
    if (!userId || !state.autoSelected || !state.unitId) return;
    saveUnitPreference(localStorage, userId, state.unitId);
    setSelection({ owner: userId, value: state.unitId });
    window.dispatchEvent(
      new CustomEvent('ethra:unit', {
        detail: { source: 'active-unit', value: state.unitId, automatic: true },
      }),
    );
  }, [userId, state.autoSelected, state.unitId]);
  useEffect(() => {
    const next = readUnitPreference(localStorage, userId);
    saveUnitPreference(localStorage, userId, next);
    setSelection({ owner: userId, value: next });
    const changed = (event) => {
      if (event.detail?.source === 'active-unit') return;
      // Bridge older modules until their selectors are migrated. Validate through this provider.
      setSelection({ owner: userId, value: readUnitPreference(localStorage, userId) });
    };
    const storageChange = (event) => {
      if (['ethra_unit', 'ethra_unit_mode', 'ethra_unit_owner'].includes(event.key)) changed(event);
    };
    window.addEventListener('ethra:unit', changed);
    window.addEventListener('storage', storageChange);
    return () => {
      window.removeEventListener('ethra:unit', changed);
      window.removeEventListener('storage', storageChange);
    };
  }, [userId]);
  const error = query.error?.message || '';
  const message =
    error ||
    (state.status === 'invalid'
      ? 'Nenhuma unidade autorizada está disponível para este acesso.'
      : state.status === 'unselected'
        ? 'Nenhuma unidade autorizada está disponível para este acesso.'
        : '');
  return (
    <Context.Provider
      value={{
        ...state,
        status: error ? 'error' : state.status,
        hasScope: !error && state.hasScope,
        units,
        preference,
        chooseUnit,
        registerUnitChangeGuard,
        error,
        message,
        accessKey,
        scopeKey: `${accessKey}:${state.unitId}:${state.status}`,
        loading: query.isPending || !accessReady,
        refresh: () => client.invalidateQueries({ queryKey: ['active-unit-context', accessKey] }),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useActiveUnit = () => useContext(Context);
