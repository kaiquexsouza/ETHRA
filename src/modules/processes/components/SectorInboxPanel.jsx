import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Inbox, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import StatusBadge from '@/components/common/StatusBadge';
import PageNavigation from '@/components/common/PageNavigation';
import usePagination from '@/hooks/usePagination';
import { useSectorInbox } from '@/components/app/SectorInboxProvider';
import {
  PROCESS_STAGE_LABELS,
  PROCESS_STATUS_LABELS,
} from '@/modules/processes/config/processConfig';

export default function SectorInboxPanel({
  sectorKeys = [],
  title = 'Caixa de entrada do setor',
  followType = '',
}) {
  const inbox = useSectorInbox();
  const location = useLocation();
  const [view, setView] = useState('inbox');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('');
  const keysKey = sectorKeys.join('|');
  useEffect(() => {
    setView('inbox');
    setSearch('');
    setStage('');
  }, [inbox?.scopeKey, keysKey]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('inbox') === '1') {
      setView('inbox');
      setSearch('');
      setStage('');
    }
  }, [location.key, location.search]);
  const visibleKeys = (inbox?.sectors || [])
    .filter((sector) => sectorKeys.includes(sector.key))
    .map((sector) => sector.key);
  const rows = inbox?.rows || [];
  const incoming = rows.filter((row) => row.recipient && visibleKeys.includes(row.sector_key));
  const following = followType ? rows.filter((row) => row.process_type === followType) : [];
  const buckets = {
    inbox: incoming,
    new: incoming.filter((row) => row.unread),
    seen: incoming.filter((row) => !row.unread),
    forwarded: following.filter((row) => !row.terminal && !visibleKeys.includes(row.sector_key)),
    closed: following.filter((row) => row.terminal),
  };
  const filtered = useMemo(() => {
    const normalize = (value) =>
      String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const term = normalize(search);
    return [...(buckets[view] || [])]
      .filter(
        (row) =>
          (!stage || row.current_stage === stage) &&
          (!term ||
            normalize(
              `${row.protocol_number} ${row.subject} ${row.requester_name} ${row.origin_label} ${row.unit_label}`,
            ).includes(term)),
      )
      .sort(
        (a, b) =>
          Number(b.unread) - Number(a.unread) ||
          String(b.arrived_at || b.last_movement_at).localeCompare(
            String(a.arrived_at || a.last_movement_at),
          ),
      );
  }, [rows, view, keysKey, search, stage]);
  const page = usePagination(
    filtered,
    `${inbox?.scopeKey}:${view}:${keysKey}:${search}:${stage}`,
    10,
  );
  if (!inbox || (!visibleKeys.length && !inbox.error && !inbox.loading)) return null;
  const tabs = [
    ['inbox', 'Caixa de entrada'],
    ['new', 'Novas'],
    ['seen', 'Visualizadas'],
    ...(followType
      ? [
          ['forwarded', 'Em outros setores'],
          ['closed', 'Encerradas'],
        ]
      : []),
  ];
  return (
    <section className="mb-6 overflow-hidden rounded-xl border bg-card" aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <Inbox className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-semibold">{title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Pedidos encaminhados pelo Protocolo e pelos demais setores. A visualização não aprova
              nem movimenta o processo.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void inbox.refresh();
          }}
          disabled={inbox.refreshing}
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${inbox.refreshing ? 'motion-safe:animate-spin' : ''}`}
          />
          Atualizar
        </Button>
      </div>
      {view === 'closed' && inbox.closedHasMore && (
        <p
          role="status"
          className="status-info mx-4 mt-4 rounded-lg border px-3 py-2 text-xs sm:mx-5"
        >
          Mostrando os {inbox.closedLimit} processos encerrados mais recentes. O histórico completo
          está em Protocolos, com filtros por ano, tipo e situação.
        </p>
      )}
      {(inbox.error || inbox.readError) && (
        <p
          role="alert"
          className="m-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {inbox.error || inbox.readError}
        </p>
      )}
      <div
        className="flex flex-wrap gap-2 border-b p-3"
        role="group"
        aria-label="Filtrar caixa de entrada"
      >
        {tabs.map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={view === key ? 'default' : 'ghost'}
            aria-pressed={view === key}
            onClick={() => {
              setView(key);
              setStage('');
            }}
            disabled={Boolean(inbox.error)}
          >
            {label}
            <span className="ml-2 rounded-full bg-background/20 px-1.5 text-xs tabular-nums">
              {inbox.error ? '—' : buckets[key].length}
            </span>
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 p-4">
        <label className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Buscar na caixa de entrada"
            placeholder="Protocolo, assunto, solicitante ou setor"
            className="w-full rounded-lg border bg-background py-2.5 pl-9 pr-3 text-sm"
          />
        </label>
        <select
          value={stage}
          onChange={(event) => setStage(event.target.value)}
          aria-label="Filtrar etapa da caixa de entrada"
          className="max-w-full rounded-lg border bg-background px-3 py-2 text-sm"
        >
          <option value="">Todas as etapas</option>
          {[...new Set((buckets[view] || []).map((row) => row.current_stage))].map((value) => (
            <option key={String(value)} value={String(value)}>
              {PROCESS_STAGE_LABELS[String(value)] || String(value)}
            </option>
          ))}
        </select>
        {(search || stage) && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch('');
              setStage('');
            }}
          >
            Limpar filtros
          </Button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-4 py-3">Solicitação</th>
              <th className="px-4 py-3">Origem / unidade</th>
              <th className="px-4 py-3">Responsável agora / etapa</th>
              <th className="px-4 py-3">Chegada / andamento</th>
              <th className="px-4 py-3">Acesso</th>
            </tr>
          </thead>
          <tbody>
            {inbox.error || !page.rows.length ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-muted-foreground">
                  {inbox.loading
                    ? 'Carregando caixa de entrada...'
                    : inbox.error
                      ? 'A caixa de entrada está indisponível. Nenhum resultado vazio foi presumido.'
                      : search || stage
                        ? 'Nenhuma solicitação corresponde aos filtros. Limpe os filtros para ver o setor.'
                        : 'Nenhuma solicitação neste recorte da unidade selecionada no topo.'}
                </td>
              </tr>
            ) : (
              page.rows.map((row) => (
                <tr key={row.id} className="border-t align-top hover:bg-muted/20">
                  <td className="max-w-sm px-4 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={row.href} className="font-semibold text-primary hover:underline">
                        {row.protocol_number}
                      </Link>
                      {row.unread && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          Nova
                        </span>
                      )}
                      {row.priority === 'urgent' && (
                        <span className="text-xs font-semibold text-destructive">Urgente</span>
                      )}
                    </div>
                    <p className="mt-1 break-words">{row.subject}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{row.requester_name}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p>{row.origin_label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{row.unit_label}</p>
                  </td>
                  <td className="max-w-xs px-4 py-4">
                    <p className="font-medium">{row.sector_label}</p>
                    <p className="my-1 text-xs text-muted-foreground">
                      {PROCESS_STAGE_LABELS[row.current_stage] || row.current_stage}
                    </p>
                    <StatusBadge>{PROCESS_STATUS_LABELS[row.status] || row.status}</StatusBadge>
                  </td>
                  <td className="px-4 py-4 text-xs text-muted-foreground">
                    {row.arrived_at || row.last_movement_at
                      ? new Date(row.arrived_at || row.last_movement_at).toLocaleString('pt-BR')
                      : '—'}
                    {row.from_label && <p className="mt-1">De: {row.from_label}</p>}
                  </td>
                  <td className="px-4 py-4">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={row.href}>Abrir solicitação</Link>
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="p-4">
        <PageNavigation {...page} />
        <p className="mt-2 text-xs text-muted-foreground">
          Atualização automática a cada 30 segundos enquanto o app está ativo.{' '}
          {inbox.refreshedAt &&
            `Última consulta: ${new Date(inbox.refreshedAt).toLocaleTimeString('pt-BR')}.`}
        </p>
      </div>
    </section>
  );
}
