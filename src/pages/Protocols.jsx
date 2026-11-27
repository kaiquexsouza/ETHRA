import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { filterProtocols, protocolCreatedAt } from '@/modules/processes/config/protocolList';
import SectorInboxPanel from '@/modules/processes/components/SectorInboxPanel';
import StatusBadge from '@/components/common/StatusBadge';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  PROCESS_STATUS_LABELS,
  PROCESS_TYPE_LABELS,
} from '@/modules/processes/config/processConfig';
import { loadProtocolsContext } from '@/modules/processes/services/processService';

const PROTOCOLS_LIST_STATE_KEY = 'ethra:protocols:list-state';

const readProtocolsListState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(PROTOCOLS_LIST_STATE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
};

export default function Protocols() {
  const { effectivePermissions, isExperienceSimulation } = useAuth();
  const activeUnit = useActiveUnit();
  const [initialListState] = useState(() => readProtocolsListState());
  const [items, setItems] = useState([]);
  const [truncated, setTruncated] = useState({ value: false, limit: 0 });
  const units = activeUnit.units;
  const [q, setQ] = useState(initialListState.q || '');
  const [year, setYear] = useState(initialListState.year ?? String(new Date().getFullYear()));
  const [type, setType] = useState(initialListState.type || '');
  const [status, setStatus] = useState(initialListState.status || '');
  const unitFilter = activeUnit.unitId;
  const [from, setFrom] = useState(initialListState.from || '');
  const [to, setTo] = useState(initialListState.to || '');
  const [requester, setRequester] = useState(initialListState.requester || '');
  const [protocol, setProtocol] = useState(initialListState.protocol || '');
  const [order, setOrder] = useState(initialListState.order || 'created_desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setItems([]);
    setError('');
    setLoading(Boolean(activeUnit.hasScope || activeUnit.loading));
    if (!activeUnit.hasScope)
      return () => {
        current = false;
      };
    loadProtocolsContext({
      unitId: activeUnit.unitId,
      previewPermissions: isExperienceSimulation ? effectivePermissions : undefined,
      year,
      type,
      status,
      order,
    })
      .then(({ processes, truncated: more, limit }) => {
        if (!current) return;
        setItems(processes);
        setTruncated({ value: more, limit });
      })
      .catch((err) => {
        if (current)
          setError(
            err?.response?.data?.error || err.message || 'Não foi possível carregar os protocolos.',
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
    // Year, type, status and order are filtered by the server.
  }, [activeUnit.scopeKey, activeUnit.hasScope, year, type, status, order]);
  const visibleItems = items;

  const availableYears = useMemo(
    () =>
      [
        ...new Set([
          ...visibleItems.map((process) => Number(process.year)).filter(Boolean),
          ...Array.from({ length: 6 }, (_, index) => new Date().getFullYear() - index),
          ...(year ? [Number(year)] : []),
        ]),
      ].sort((a, b) => b - a),
    [visibleItems],
  );

  const filtered = useMemo(
    () =>
      filterProtocols(
        visibleItems,
        {
          q,
          year,
          type,
          status,
          unitId: unitFilter,
          from,
          to,
          requester,
          protocol,
          order,
        },
        activeUnit.unit?.time_zone || 'America/Sao_Paulo',
      ),
    [
      visibleItems,
      q,
      year,
      type,
      status,
      unitFilter,
      from,
      to,
      requester,
      protocol,
      order,
      activeUnit.unit?.time_zone,
    ],
  );

  const unitName = (id) => units.find((unit) => unit.id === id)?.code || '—';

  const listPage = usePagination(
    filtered,
    `${q}:${year}:${type}:${status}:${unitFilter}:${order}:${from}:${to}:${requester}:${protocol}`,
    15,
    initialListState.page || 1,
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(
        PROTOCOLS_LIST_STATE_KEY,
        JSON.stringify({
          q,
          from,
          to,
          requester,
          protocol,
          year,
          type,
          status,
          unitId: unitFilter,
          order,
          page: listPage.page,
        }),
      );
    } catch {
      // A tela continua funcional sem sessionStorage.
    }
  }, [q, year, type, status, unitFilter, order, from, to, requester, protocol, listPage.page]);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Gestão processual"
        title="Protocolos"
        description="Acompanhe compras e contratações em uma única linha processual, por unidade, data e numeração."
        action={
          <Button asChild>
            <Link to="/protocolos/novo">
              <Plus className="mr-2 h-4 w-4" />
              Novo processo
            </Link>
          </Button>
        }
      />

      <SectorInboxPanel
        sectorKeys={['origin', 'legal']}
        title="Caixa de entrada — Meu setor e aprovações"
      />

      {truncated.value && (
        <p role="status" className="status-warning mb-4 rounded-lg border p-3 text-sm">
          Mostrando os {truncated.limit.toLocaleString('pt-BR')} protocolos mais recentes deste
          recorte. Use ano, tipo ou situação para ver os demais; nenhum resultado foi omitido sem
          aviso.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs">
          Criado a partir de
          <input
            aria-label="Data inicial do protocolo"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
          />
        </label>
        <label className="text-xs">
          Criado até
          <input
            aria-label="Data final do protocolo"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
          />
        </label>
        <label className="text-xs">
          Solicitante
          <input
            aria-label="Filtrar por solicitante"
            value={requester}
            onChange={(e) => setRequester(e.target.value)}
            className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
          />
        </label>
        <label className="text-xs">
          Número do protocolo
          <input
            aria-label="Filtrar por protocolo"
            value={protocol}
            onChange={(e) => setProtocol(e.target.value)}
            className="mt-1 w-full rounded-md border bg-background p-2 text-sm"
          />
        </label>
      </div>
      {from && to && from > to && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          A data final deve ser igual ou posterior à inicial.
        </p>
      )}
      <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        <label className="relative xl:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Buscar protocolo, assunto, solicitante ou setor"
            className="w-full rounded-md border bg-background py-2.5 pl-9 pr-3 text-sm"
          />
        </label>

        <ActiveUnitSummary />

        <select
          value={year}
          onChange={(event) => setYear(event.target.value)}
          className="rounded-md border bg-background px-3 py-2 text-sm"
          aria-label="Filtrar protocolos por ano"
        >
          <option value="">Todos os anos</option>
          {(availableYears.length ? availableYears : [new Date().getFullYear()]).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>

        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          className="rounded-md border bg-background px-3 py-2 text-sm"
          aria-label="Filtrar protocolos por tipo"
        >
          <option value="">Todos os tipos</option>
          <option value="purchase">Compra</option>
          <option value="contracting">Contratação</option>
        </select>

        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-md border bg-background px-3 py-2 text-sm"
          aria-label="Filtrar protocolos por status"
        >
          <option value="">Todos os status</option>
          {Object.entries(PROCESS_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>

        <select
          value={order}
          onChange={(event) => setOrder(event.target.value)}
          className="rounded-md border bg-background px-3 py-2 text-sm"
          aria-label="Ordenar protocolos"
        >
          <option value="created_desc">Mais recentes</option>
          <option value="created_asc">Mais antigos</option>
          <option value="number_desc">Número decrescente</option>
          <option value="number_asc">Número crescente</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Criado em</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Assunto</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Solicitante</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="px-4 py-8 text-muted-foreground" colSpan={7}>
                    Carregando...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-muted-foreground" colSpan={7}>
                    {error
                      ? 'Falha ao carregar os registros.'
                      : 'Nenhum processo encontrado neste recorte.'}
                  </td>
                </tr>
              ) : (
                listPage.rows.map((process) => (
                  <tr
                    key={process.id}
                    className="border-t align-top transition-colors hover:bg-muted/30"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      <Link className="hover:underline" to={`/protocolos/${process.id}`}>
                        {process.protocol_number}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {formatDate(protocolCreatedAt(process))}
                    </td>
                    <td className="px-4 py-3">{unitName(process.unit_id)}</td>
                    <td className="px-4 py-3">
                      {PROCESS_TYPE_LABELS[process.process_type] || process.process_type}
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <p className="break-words leading-5">{process.subject}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                        {PROCESS_STATUS_LABELS[process.status] || process.status}
                      </StatusBadge>
                    </td>
                    <td className="max-w-[220px] break-words px-4 py-3 leading-5">
                      {process.requester_name}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-3">
          <PageNavigation {...listPage} />
        </div>
      </div>
    </div>
  );
}
