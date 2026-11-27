import { inboxNoticeMemory, sectorInboxScope } from './inboxNoticeMemory';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import {
  loadSectorInbox,
  acknowledgeSectorArrival,
} from '@/modules/processes/services/processInboxService';

const InboxContext = createContext(/** @type {any} */ (null));
const EMPTY_ROWS = [];
export function SectorInboxProvider({ children }) {
  const {
    user,
    accessReady,
    effectivePermissions = [],
    isExperienceSimulation,
    experiencePersona,
  } = useAuth();
  const queryClient = useQueryClient();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const unitReady = Boolean(activeUnit?.hasScope);
  const [notice, setNotice] = useState({ scopeKey: '', path: '' });
  const [readFailure, setReadFailure] = useState({ scopeKey: '', message: '' });
  const pendingReads = useRef(new Set());
  const permissionKey = [...effectivePermissions].sort().join('|');
  const scopeKey = sectorInboxScope({
    user,
    unitId,
    personaCode: experiencePersona?.code || '',
    simulation: isExperienceSimulation,
    permissions: effectivePermissions,
  });
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const ready = Boolean(user?.id && accessReady && unitReady);
  const queryKey = useMemo(() => ['sector-inbox', scopeKey], [scopeKey]);
  const previewPermissions = isExperienceSimulation ? effectivePermissions : undefined;
  const query = useQuery({
    queryKey,
    queryFn: () => loadSectorInbox({ unitId, previewPermissions }),
    enabled: ready,
    staleTime: 10000,
    refetchInterval: (current) => (current.state.error ? 60000 : 30000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false,
    gcTime: 0,
  });
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey],
  );
  useEffect(() => {
    const syncWorkflow = () => {
      void refresh();
    };
    window.addEventListener('ethra:process-changed', syncWorkflow);
    window.addEventListener('ethra:inbox-read', syncWorkflow);
    return () => {
      window.removeEventListener('ethra:process-changed', syncWorkflow);
      window.removeEventListener('ethra:inbox-read', syncWorkflow);
    };
  }, [refresh]);
  const rows = ready && !query.isError ? query.data?.processes || EMPTY_ROWS : EMPTY_ROWS;
  const sectors = ready && !query.isError ? query.data?.sectors || EMPTY_ROWS : EMPTY_ROWS;
  const autoPopupPath = ready && !query.isError && notice.scopeKey === scopeKey ? notice.path : '';
  const readError = ready && readFailure.scopeKey === scopeKey ? readFailure.message : '';
  useEffect(() => {
    currentScope.current = scopeKey;
    setNotice((current) => (current.scopeKey === scopeKey ? current : { scopeKey, path: '' }));
    setReadFailure((current) =>
      current.scopeKey === scopeKey ? current : { scopeKey, message: '' },
    );
    return () => {
      currentScope.current = '';
    };
  }, [scopeKey]);
  useEffect(() => {
    // Pending/failed reads cannot replace a previously complete session snapshot.
    if (!ready || query.isError || !query.data) return;
    const path = inboxNoticeMemory.observe({ scopeKey, rows, sectors });
    // Never cover the decision controls of an open process: the badge counter is
    // enough there. The arrival popup is shown on lists and dashboards only.
    const onDetailPage =
      typeof window !== 'undefined' &&
      /^\/(protocolos|compras|contratos|financeiro|almoxarifado)\/[^/]+/.test(
        window.location.pathname,
      ) &&
      !/^\/protocolos\/novo/.test(window.location.pathname);
    if (path && !onDetailPage) setNotice({ scopeKey, path });
  }, [rows, sectors, scopeKey, ready, query.isError, query.data]);
  useEffect(() => {
    if (!notice.path) return;
    const timer = setTimeout(
      () =>
        setNotice((current) =>
          current === notice ? { scopeKey: notice.scopeKey, path: '' } : current,
        ),
      6000,
    );
    return () => clearTimeout(timer);
  }, [notice]);

  const markViewed = useCallback(
    async (processId, loadedLastMovement) => {
      const row = rows.find((item) => item.id === processId && item.recipient && item.unread);
      if (
        !row ||
        query.isError ||
        (loadedLastMovement && loadedLastMovement !== row.last_movement_at)
      )
        return;
      const token = `${scopeKey}:${row.delivery_key}`;
      if (pendingReads.current.has(token)) return;
      pendingReads.current.add(token);
      try {
        const result = await acknowledgeSectorArrival({
          processId: row.id,
          sectorKey: row.sector_key,
          deliveryKey: row.delivery_key,
          unitId: row.unit_id,
          previewPermissions,
        });
        if (result.preview || currentScope.current !== scopeKey) return;
        setReadFailure({ scopeKey, message: '' });
        queryClient.setQueryData(queryKey, (/** @type {any} */ previous) => {
          if (!previous) return previous;
          const processes = previous.processes.map((item) =>
            item.delivery_key === row.delivery_key ? { ...item, unread: false } : item,
          );
          return {
            ...previous,
            processes,
            sectors: previous.sectors.map((sector) => ({
              ...sector,
              unread: processes.filter(
                (item) => item.sector_key === sector.key && item.recipient && item.unread,
              ).length,
            })),
          };
        });
      } catch (error) {
        if (currentScope.current !== scopeKey) return;
        setReadFailure({
          scopeKey,
          message:
            error.message ||
            'Não foi possível registrar a visualização. O aviso de novo foi mantido.',
        });
      } finally {
        pendingReads.current.delete(token);
      }
    },
    [
      rows,
      query.isError,
      scopeKey,
      unitId,
      permissionKey,
      isExperienceSimulation,
      queryClient,
      queryKey,
    ],
  );

  return (
    <InboxContext.Provider
      value={{
        rows,
        sectors,
        unitId,
        scopeKey,
        loading:
          Boolean(activeUnit?.loading) || (query.isPending && query.fetchStatus === 'fetching'),
        refreshing: query.isFetching,
        error:
          activeUnit?.error ||
          (!unitReady && !activeUnit?.loading
            ? activeUnit?.message || 'Selecione uma unidade autorizada no topo.'
            : query.error?.message || ''),
        readError,
        refreshedAt: query.data?.refreshed_at || '',
        closedHasMore: Boolean(query.data?.closed_has_more),
        closedLimit: Number(query.data?.closed_limit || 0),
        refresh,
        markViewed,
        autoPopupPath,
        closeAutoPopup: () => setNotice({ scopeKey, path: '' }),
      }}
    >
      {children}
    </InboxContext.Provider>
  );
}

export const useSectorInbox = () => useContext(InboxContext);

export function ProcessInboxReadMarker({ process }) {
  const inbox = useSectorInbox();
  const row = inbox?.rows.find((item) => item.id === process?.id);
  useEffect(() => {
    if (process?.id && row?.unread && row?.last_movement_at === process.last_movement_at)
      void inbox.markViewed(process.id, process.last_movement_at);
  }, [process?.id, process?.last_movement_at, row?.delivery_key]);
  return null;
}
