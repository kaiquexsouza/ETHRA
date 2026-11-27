import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, History } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import PageHeader from '@/components/common/PageHeader';
import StatusBadge from '@/components/common/StatusBadge';
import OperationalFields from '@/components/common/OperationalFields';
import TaskDrawer from '@/components/common/TaskDrawer';
import PageNavigation from '@/components/common/PageNavigation';
import usePagination from '@/hooks/usePagination';
import { Button } from '@/components/ui/button';
import { assetOperation, loadAssetUnits } from '../services/assetMaintenanceService';
import { ASSET_STATUS, MAINTENANCE_TYPES, assetFields } from '../config/assetMaintenanceConfig';

export default function AssetOperationsPage({ area }) {
  const { user, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const canManage = hasPermission(`${area}.manage`);
  const [units, setUnits] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('main');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(/** @type {any} */ (null));
  const [form, setForm] = useState(/** @type {any} */ ({}));
  const [history, setHistory] = useState(null);
  const sequence = useRef(0),
    loader = useRef(null);
  const load = async (preferred = unitId) => {
    const token = ++sequence.current;
    setLoading(true);
    setError('');
    setWorkspace(null);
    try {
      const rows = await loadAssetUnits(area);
      if (token !== sequence.current) return;
      setUnits(rows);
      const id = rows.some((row) => row.id === preferred) ? preferred : '';
      if (!id)
        throw new Error(
          'Sem acesso a esta área na unidade ativa. Selecione uma unidade autorizada no topo.',
        );
      const data = await assetOperation('workspace', { area, unitId: id });
      if (token === sequence.current) setWorkspace(data);
    } catch (err) {
      if (token === sequence.current) setError(err.message);
    } finally {
      if (token === sequence.current) setLoading(false);
    }
  };
  loader.current = load;
  useEffect(() => {
    setDialog(null);
    setHistory(null);
    if (activeUnit.hasScope) void loader.current(unitId);
    else {
      setWorkspace(null);
      setLoading(Boolean(activeUnit.loading));
    }
    return () => {
      sequence.current++;
    };
  }, [area, user?.id, unitId, activeUnit.scopeKey, activeUnit.hasScope]);
  useEffect(() => {
    setDialog(null);
    setHistory(null);
    setNotice('');
    setTab('main');
    setSearch('');
  }, [area, unitId]);
  const w = workspace || {};
  const rows = (
    area === 'assets' ? w.assets || [] : tab === 'plans' ? w.plans || [] : w.orders || []
  ).filter((row) =>
    `${row.asset_code || ''} ${row.name || ''} ${row.order_number || ''} ${row.problem_description || ''} ${(w.assets || []).find((asset) => asset.id === row.asset_id)?.name || ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const page = usePagination(rows, `${area}:${unitId}:${tab}:${search}`, 12);
  const open = (action, title, values = {}) => {
    setError('');
    setDialog({ action, title });
    setForm(values);
  };
  const button = (label, action, values = {}) => (
    <Button
      key={`${action}-${label}`}
      variant="outline"
      size="sm"
      onClick={() => open(action, label, values)}
      disabled={busy || loading}
    >
      {label}
    </Button>
  );
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await assetOperation(dialog.action, { ...form, area, unitId });
      setDialog(null);
      await load(unitId);
      setNotice(
        result.requires_explicit_release
          ? 'OS concluída. A disponibilidade do ativo exige liberação explícita no Patrimônio.'
          : 'Registro salvo. Movimentação física não gera depreciação, pagamento ou baixa de estoque automática.',
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const showHistory = async (id) => {
    try {
      const result = await assetOperation('history', { area, unitId, assetId: id });
      setHistory(result.events || []);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader
        eyebrow="Infraestrutura hospitalar"
        title={area === 'assets' ? 'Patrimônio' : 'Manutenção'}
        description={
          area === 'assets'
            ? 'Identidade física, origem no recebimento, localização e responsável. Não substitui escrituração ou depreciação contábil.'
            : 'Ordens corretivas e preventivas ligadas ao mesmo ativo; indisponibilidade refletida nos recursos da agenda cirúrgica.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            <ActiveUnitSummary units={units} />
            <Button variant="outline" onClick={() => load(unitId)} disabled={loading}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Atualizar
            </Button>
          </div>
        }
      />
      <div className="status-warning mb-4 rounded-xl border p-3 text-sm">
        Operação interna em homologação. A periodicidade preventiva e os critérios de liberação
        precisam ser informados pelos responsáveis da unidade; não são inferidos pelo sistema.
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {area === 'assets' && hasPermission('screen.maintenance') && (
          <Button variant="ghost" asChild>
            <Link to="/manutencao">Abrir Manutenção</Link>
          </Button>
        )}
        {area === 'maintenance' && hasPermission('screen.assets') && (
          <Button variant="ghost" asChild>
            <Link to="/patrimonio">Abrir Patrimônio / liberação do ativo</Link>
          </Button>
        )}
        {area === 'assets' && hasPermission('screen.inventory') && (
          <Button variant="ghost" asChild>
            <Link to="/almoxarifado?tab=receipts">Recebimentos de compras</Link>
          </Button>
        )}
        {area === 'assets' && canManage && button('Novo ativo', 'create_asset')}
        {area === 'maintenance' && (
          <>
            <Button variant={tab === 'main' ? 'default' : 'outline'} onClick={() => setTab('main')}>
              Ordens de serviço
            </Button>
            <Button
              variant={tab === 'plans' ? 'default' : 'outline'}
              onClick={() => setTab('plans')}
            >
              Planos preventivos
            </Button>
            {canManage && (
              <>
                {button('Nova OS', 'create_order', {
                  maintenanceType: 'corrective',
                  priority: 'normal',
                })}
                {button('Novo plano', 'create_plan', { maintenanceType: 'preventive' })}
              </>
            )}
          </>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 rounded-lg border border-primary/30 p-3 text-sm">
          {notice}
        </p>
      )}
      <label className="mb-4 block text-sm">
        Buscar ativo ou ordem
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
        />
      </label>
      {loading ? (
        <p className="p-6 text-sm text-muted-foreground">Carregando registros...</p>
      ) : !workspace && error ? (
        <p className="p-6 text-sm">Área indisponível. Nenhuma lista vazia foi presumida.</p>
      ) : (
        <section className="space-y-3">
          {page.rows.map((row) => (
            <article key={row.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">
                    {area === 'assets'
                      ? `${row.asset_code} • ${row.name}`
                      : tab === 'plans'
                        ? row.name
                        : row.order_number}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {area === 'assets'
                      ? `${row.location || 'Local não informado'} • ${row.serial_number || 'Série não informada'}`
                      : (w.assets || []).find((asset) => asset.id === row.asset_id)?.name ||
                        'Ativo não localizado'}
                  </p>
                </div>
                <StatusBadge>{ASSET_STATUS[row.status] || row.status}</StatusBadge>
              </div>
              {area === 'assets' ? (
                <>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Responsável:{' '}
                    {(w.people || []).find((person) => person.id === row.responsible_user_id)
                      ?.name || 'Não vinculado'}{' '}
                    • {row.available ? 'Disponível no cadastro operacional' : 'Uso indisponível'}
                    {row.source_receipt_id
                      ? ' • Origem vinculada ao recebimento'
                      : ' • Cadastro sem origem em recebimento estruturado'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canManage && (
                      <>
                        {button('Transferir localização / responsável', 'transfer_asset', {
                          assetId: row.id,
                          location: row.location,
                          responsibleUserId: row.responsible_user_id || '',
                        })}
                        {row.status === 'maintenance' &&
                          button('Registrar liberação do ativo', 'release_asset', {
                            assetId: row.id,
                          })}
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => showHistory(row.id)}>
                      <History className="mr-1 h-4 w-4" />
                      Histórico
                    </Button>
                  </div>
                </>
              ) : tab === 'plans' ? (
                <>
                  <p className="mt-2 text-sm">
                    {MAINTENANCE_TYPES[row.maintenance_type]} • A cada {row.interval_days} dias •
                    Próxima: {row.next_due_on}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{row.reference_note}</p>
                  {canManage &&
                    row.status === 'active' &&
                    row.next_due_on <= new Date().toISOString().slice(0, 10) && (
                      <div className="mt-3">
                        {button('Gerar OS deste ciclo vencido', 'generate_plan_order', {
                          planId: row.id,
                        })}
                      </div>
                    )}
                </>
              ) : (
                <>
                  <p className="mt-2 text-sm">{row.problem_description}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {MAINTENANCE_TYPES[row.maintenance_type] || row.maintenance_type} • Responsável:{' '}
                    {(w.people || []).find((person) => person.id === row.assigned_to)?.name ||
                      'Não atribuído'}{' '}
                    • {row.blocks_use ? 'Uso do equipamento bloqueado' : 'Sem bloqueio por esta OS'}
                  </p>
                  {row.resolution && (
                    <p className="mt-2 rounded-lg bg-muted/20 p-2 text-sm">{row.resolution}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canManage &&
                      (row.available_transitions || []).map((status) =>
                        button(ASSET_STATUS[status] || status, 'set_order_status', {
                          orderId: row.id,
                          status,
                          assignedTo: row.assigned_to || '',
                          resolution: '',
                        }),
                      )}
                    <Button variant="ghost" size="sm" onClick={() => showHistory(row.asset_id)}>
                      Histórico do ativo
                    </Button>
                  </div>
                </>
              )}
            </article>
          ))}
          {!page.rows.length && (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              Nenhum registro corresponde a esta unidade e ao filtro.
            </p>
          )}
          <PageNavigation {...page} />
        </section>
      )}
      <TaskDrawer
        open={Boolean(dialog)}
        onOpenChange={(value) => {
          if (!value && !busy) setDialog(null);
        }}
        title={dialog?.title || 'Operação'}
        busy={busy}
      >
        {dialog && (
          <form onSubmit={save} className="space-y-4">
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Unidade: {w.unit?.code || unitId}. A conclusão da OS não libera automaticamente o
              ativo.
            </p>
            <OperationalFields
              fields={assetFields(dialog.action, w, form)}
              values={form}
              onChange={(key, value) => setForm((previous) => ({ ...previous, [key]: value }))}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Cancelar
              </Button>
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Confirmar registro'}</Button>
            </div>
          </form>
        )}
      </TaskDrawer>
      <TaskDrawer
        open={history !== null}
        onOpenChange={(value) => {
          if (!value) setHistory(null);
        }}
        title="Histórico físico do ativo"
      >
        {(history || []).map((entry) => (
          <div key={entry.id} className="mb-3 rounded-lg border p-3 text-sm">
            <p className="font-semibold">{entry.event_type}</p>
            <p>{new Date(entry.occurred_at).toLocaleString('pt-BR')}</p>
            <p>{entry.reason}</p>
            {entry.from_location && (
              <p>
                {entry.from_location} → {entry.to_location}
              </p>
            )}
          </div>
        ))}
        {history?.length === 0 && (
          <p>Nenhum evento registrado; histórico anterior não foi fabricado.</p>
        )}
      </TaskDrawer>
    </div>
  );
}
