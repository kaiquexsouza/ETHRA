import SectorInboxPanel from '@/modules/processes/components/SectorInboxPanel';
import { useActiveUnit } from '@/components/app/ActiveUnitProvider';
import TaskDrawer from '@/components/common/TaskDrawer';
import usePagination from '@/hooks/usePagination';
import PageNavigation from '@/components/common/PageNavigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Package,
  Plus,
  Search,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import PurchaseReceiptPanel from '@/modules/inventory/components/PurchaseReceiptPanel';
import SupplyIntelligencePanel from '@/modules/inventory/components/SupplyIntelligencePanel';
import InventoryTaxonomyManager from '@/modules/inventory/components/InventoryTaxonomyManager';
import StockQueriesPanel from '@/modules/inventory/components/StockQueriesPanel';
import {
  createInventoryLocation,
  createInventoryProduct,
  setInventoryProductStatus,
} from '@/modules/inventory/services/catalogService';
import { loadInventoryWorkspace } from '@/modules/inventory/services/inventoryQueryService';
import {
  approveInventoryRequest,
  createInventoryRequest,
  deliverInventoryRequest,
  openInventoryCount,
  postInventoryAdjustment,
  postInventoryCount,
  postInventoryIssue,
  postInventoryReceipt,
  postInventoryTransfer,
} from '@/modules/inventory/services/inventoryService';
import {
  INVENTORY_COUNT_STATUS_LABELS,
  INVENTORY_LOCATION_TYPE_LABELS,
  INVENTORY_MOVEMENT_LABELS,
  INVENTORY_REQUEST_STATUS_LABELS,
  inventoryDaysUntil,
} from '@/modules/inventory/config/inventoryConfig';
import { appPrompt } from '@/components/common/AppDialog';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const qty = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

const tabs = [
  ['overview', 'Visão geral'],
  ['queries', 'Consultas • Saldos e validade'],
  ['planning', 'Inteligência & Reposição'],
  ['receipts', 'Recebimentos'],
  ['movements', 'Movimentações'],
  ['requests', 'Requisições'],
  ['counts', 'Inventário físico'],
  ['stocks', 'Cadastros • Estoques'],
  ['taxonomy', 'Cadastros • Classificação'],
  ['products', 'Cadastros • Itens'],
];

export default function Warehouse() {
  const { user, effectiveIsAdmin, hasPermission, isExperienceSimulation, effectivePermissions } =
    useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const revision = useRef(0);
  const [loadedScope, setLoadedScope] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const canManage = Boolean(effectiveIsAdmin || hasPermission('inventory.manage'));
  const canApprove = Boolean(effectiveIsAdmin || hasPermission('inventory.approve'));
  const canCount = Boolean(effectiveIsAdmin || hasPermission('inventory.count'));
  const canRequest = Boolean(effectiveIsAdmin || hasPermission('inventory.request'));
  const canFullView = Boolean(
    effectiveIsAdmin ||
      ['inventory.view', 'inventory.manage', 'inventory.approve', 'inventory.count'].some(
        hasPermission,
      ),
  );
  const requestedTab = searchParams.get('tab') || '';
  const allowedTab =
    tabs.some(([key]) => key === requestedTab) && (canFullView || requestedTab === 'requests');

  const tab = allowedTab ? requestedTab : canFullView ? 'overview' : 'requests';
  const setTab = (value) => {
    if (!tabs.some(([key]) => key === value) || (!canFullView && value !== 'requests')) return;
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('tab', value);
      return next;
    });
  };
  const [departments, setDepartments] = useState([]),
    [locations, setLocations] = useState([]),
    [products, setProducts] = useState([]),
    [materialTypes, setMaterialTypes] = useState([]),
    [groups, setGroups] = useState([]),
    [subgroups, setSubgroups] = useState([]),
    [uoms, setUoms] = useState([]),
    [balances, setBalances] = useState([]),
    [batches, setBatches] = useState([]),
    [movements, setMovements] = useState([]),
    [requests, setRequests] = useState([]),
    [requestItems, setRequestItems] = useState([]),
    [counts, setCounts] = useState([]),
    [countItems, setCountItems] = useState([]),
    [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [showLocationForm, setShowLocationForm] = useState(false),
    [showProductForm, setShowProductForm] = useState(false),
    [showMovementForm, setShowMovementForm] = useState(false);

  const load = async () => {
    const request = ++revision.current;
    setLoading(true);
    setError('');
    setLoadedScope('');
    if (!activeUnit?.hasScope || !unitId) {
      setLoading(false);
      return;
    }
    try {
      const data = await loadInventoryWorkspace({
        unitId,
        previewPermissions: isExperienceSimulation ? effectivePermissions : undefined,
      });
      if (request !== revision.current) return;
      setLoadedScope(activeUnit.scopeKey);
      setDepartments(data.departments);
      setLocations(data.locations);
      setProducts(data.products);
      setMaterialTypes(data.materialTypes || []);
      setGroups(data.groups);
      setSubgroups(data.subgroups);
      setUoms(data.uoms);
      setBalances(data.balances);
      setBatches(data.batches);
      setMovements(data.movements);
      setRequests(data.requests);
      setRequestItems(data.requestItems);
      setCounts(data.counts);
      setCountItems(data.countItems);
      setSuppliers(data.suppliers);
    } catch (err) {
      if (request === revision.current)
        setError(err.message || 'Não foi possível carregar o Almoxarifado.');
    } finally {
      if (request === revision.current) setLoading(false);
    }
  };
  useEffect(() => {
    setShowLocationForm(false);
    setShowProductForm(false);
    setShowMovementForm(false);
    load();
    return () => {
      revision.current++;
    };
  }, [activeUnit?.scopeKey, activeUnit?.hasScope]);
  useEffect(() => {
    if (requestedTab && !allowedTab)
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set('tab', canFullView ? 'overview' : 'requests');
          return next;
        },
        { replace: true },
      );
  }, [allowedTab, requestedTab, canFullView]);

  const unit = activeUnit?.unit || null;
  const orgProducts = useMemo(
    () =>
      products.filter((p) => !unit?.organization_id || p.organization_id === unit.organization_id),
    [products, unit?.organization_id],
  );
  const activeProducts = useMemo(
    () => orgProducts.filter((p) => p.status === 'active'),
    [orgProducts],
  );
  const scopedLocations = useMemo(
    () => locations.filter((l) => !unit?.id || l.unit_id === unit.id),
    [locations, unit?.id],
  );
  const scopedBalances = useMemo(
    () => balances.filter((b) => !unit?.id || b.unit_id === unit.id),
    [balances, unit?.id],
  );
  const scopedBatches = useMemo(
    () => batches.filter((b) => !unit?.id || b.unit_id === unit.id),
    [batches, unit?.id],
  );
  const scopedMovements = useMemo(
    () => movements.filter((m) => !unit?.id || m.unit_id === unit.id),
    [movements, unit?.id],
  );
  const scopedRequests = useMemo(
    () => requests.filter((r) => !unit?.id || r.unit_id === unit.id),
    [requests, unit?.id],
  );
  const scopedCounts = useMemo(
    () => counts.filter((c) => !unit?.id || c.unit_id === unit.id),
    [counts, unit?.id],
  );
  const central = scopedLocations.find((l) => l.location_type === 'central') || scopedLocations[0];
  const userSectorStock = scopedLocations.find((l) => l.department_id === user?.department_id);

  const productById = (id) => orgProducts.find((p) => p.id === id);
  const locationById = (id) => scopedLocations.find((l) => l.id === id);
  const departmentById = (id) => departments.find((d) => d.id === id);
  const supplierById = (id) => suppliers.find((s) => s.id === id);
  const stockTotal = (productId) =>
    scopedBalances
      .filter((b) => b.product_id === productId)
      .reduce((s, b) => s + Number(b.quantity || 0), 0);
  const stockValue = scopedBalances.reduce(
    (sum, b) => sum + Number(b.quantity || 0) * Number(b.average_cost || 0),
    0,
  );
  const centralBalances = central
    ? scopedBalances.filter((b) => b.location_id === central.id)
    : scopedBalances;
  const lowStock = centralBalances.filter((b) => {
    const p = productById(b.product_id);
    const threshold = Number(p?.reorder_point || p?.minimum_stock || 0);
    return threshold > 0 && Number(b.quantity || 0) <= threshold;
  });
  const expiring = scopedBatches
    .filter(
      (b) =>
        Number(b.quantity || 0) > 0 &&
        b.expiration_date &&
        inventoryDaysUntil(b.expiration_date) <= 90,
    )
    .sort((a, b) => String(a.expiration_date).localeCompare(String(b.expiration_date)));
  const pendingRequests = scopedRequests.filter((r) =>
    ['pending', 'approved', 'partially_delivered'].includes(r.status),
  );
  const ownRequestOnly = !canManage && !canApprove;
  const visibleRequests = ownRequestOnly
    ? scopedRequests.filter((r) => r.requester_user_id === user?.id)
    : scopedRequests;

  const flash = (message) => {
    setNotice(message);
    setTimeout(() => setNotice(''), 3500);
  };
  if (activeUnit?.loading)
    return (
      <p role="status" className="p-8 text-sm">
        Verificando unidade e acesso...
      </p>
    );
  if (!activeUnit?.hasScope || !unitId)
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader
          title={canFullView ? 'Estoque / Almoxarifado' : 'Minhas requisições'}
          description="Selecione uma unidade concreta no topo para consultar ou movimentar materiais."
        />
        <p role="status" className="rounded-xl border p-4">
          {activeUnit?.message ||
            'Esta rotina não consolida movimentações de várias unidades. Selecione a unidade no topo.'}
        </p>
      </div>
    );
  if (error)
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader title="Estoque / Almoxarifado" description={unit?.name || ''} />
        <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-destructive">
          {error}
        </p>
        <Button className="mt-3" onClick={load}>
          Tentar novamente
        </Button>
      </div>
    );
  if (loading || loadedScope !== activeUnit?.scopeKey)
    return (
      <div role="status" className="p-8 text-sm text-muted-foreground">
        Carregando Almoxarifado...
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Suprimentos"
        title={canFullView ? 'Estoque / Almoxarifado' : 'Minhas requisições'}
        description={
          canFullView
            ? 'Consulte saldos, lotes, validades e acompanhe recebimentos, movimentações e requisições.'
            : 'Solicite materiais e acompanhe suas requisições na unidade selecionada.'
        }
        action={
          canManage ? (
            <Button
              onClick={() => {
                setTab('movements');
                setShowMovementForm(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Nova movimentação
            </Button>
          ) : null
        }
      />
      {canFullView && (
        <details className="mb-4" open={tab === 'overview' || tab === 'receipts'}>
          <summary className="cursor-pointer rounded-lg border bg-card px-4 py-3 text-sm font-medium">
            Caixa do setor • pedidos recebidos
          </summary>
          <SectorInboxPanel sectorKeys={['inventory']} title="Caixa de entrada — Almoxarifado" />
        </details>
      )}
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="mb-5 flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="text-xs font-medium xl:hidden">
          Área do almoxarifado
          <select
            aria-label="Área do almoxarifado"
            value={tab}
            onChange={(event) => setTab(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm"
          >
            {tabs
              .filter(([key]) => canFullView || key === 'requests')
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <div
          className="hidden min-w-0 gap-1 overflow-x-auto xl:flex"
          role="group"
          aria-label="Áreas do almoxarifado"
        >
          {tabs
            .filter(([key]) => canFullView || key === 'requests')
            .map(([key, label]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${tab === key ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted'}`}
              >
                {label}
              </button>
            ))}
        </div>
        <p className="px-2 text-xs text-muted-foreground">
          Unidade ativa: <strong>{unit?.code}</strong>
        </p>
      </div>

      {tab === 'overview' && (
        <Overview
          unit={unit}
          locations={scopedLocations}
          products={activeProducts}
          stockValue={stockValue}
          lowStock={lowStock}
          expiring={expiring}
          pendingRequests={pendingRequests}
          productById={productById}
          locationById={locationById}
        />
      )}
      {tab === 'queries' && (
        <StockQueriesPanel
          products={activeProducts}
          locations={scopedLocations}
          balances={scopedBalances}
          batches={scopedBatches}
          movements={scopedMovements}
          requests={scopedRequests}
          departments={departments}
        />
      )}
      {tab === 'planning' && <SupplyIntelligencePanel unit={unit} />}
      {tab === 'stocks' && (
        <StocksTab
          canManage={canManage}
          user={user}
          unit={unit}
          departments={departments}
          locations={scopedLocations}
          balances={scopedBalances}
          showForm={showLocationForm}
          setShowForm={setShowLocationForm}
          onChanged={async (m) => {
            flash(m);
            await load();
          }}
        />
      )}
      {tab === 'taxonomy' && (
        <InventoryTaxonomyManager
          user={user}
          unit={unit}
          materialTypes={materialTypes.filter(
            (item) => item.organization_id === unit?.organization_id,
          )}
          groups={groups.filter((g) => g.organization_id === unit?.organization_id)}
          subgroups={subgroups.filter((s) => s.organization_id === unit?.organization_id)}
          uoms={uoms.filter((item) => item.organization_id === unit?.organization_id)}
          products={orgProducts}
          canManage={canManage}
          onChanged={async (m) => {
            flash(m);
            await load();
          }}
        />
      )}
      {tab === 'products' && (
        <ProductsTab
          canManage={canManage}
          user={user}
          unit={unit}
          products={orgProducts}
          materialTypes={materialTypes}
          groups={groups}
          subgroups={subgroups}
          uoms={uoms}
          showForm={showProductForm}
          setShowForm={setShowProductForm}
          stockTotal={stockTotal}
          onChanged={async (m) => {
            flash(m);
            await load();
          }}
        />
      )}
      {tab === 'receipts' &&
        (canManage ? (
          <PurchaseReceiptPanel
            user={user}
            unit={unit}
            locations={scopedLocations}
            onChanged={async () => {
              flash('Entrada registrada no estoque.');
              await load();
            }}
          />
        ) : (
          <ReadOnlyNote
            title="Recebimentos de compras"
            text="Somente usuários do Almoxarifado com permissão de movimentação podem lançar entradas físicas."
          />
        ))}
      {tab === 'movements' && (
        <MovementsTab
          error={error}
          canManage={canManage}
          user={user}
          unit={unit}
          locations={scopedLocations}
          products={activeProducts}
          balances={scopedBalances}
          batches={scopedBatches}
          suppliers={suppliers}
          movements={scopedMovements}
          showForm={showMovementForm}
          setShowForm={setShowMovementForm}
          productById={productById}
          locationById={locationById}
          supplierById={supplierById}
          onChanged={async (m) => {
            flash(m);
            await load();
          }}
          setError={setError}
        />
      )}
      {tab === 'requests' && (
        <RequestsTab
          error={error}
          user={user}
          unit={unit}
          canRequest={canRequest}
          canApprove={canApprove || canManage}
          locations={scopedLocations}
          products={activeProducts}
          batches={scopedBatches}
          requests={visibleRequests}
          requestItems={requestItems}
          central={central}
          userSectorStock={userSectorStock}
          productById={productById}
          locationById={locationById}
          departmentById={departmentById}
          onChanged={async (m) => {
            flash(m);
            await load();
          }}
          setError={setError}
        />
      )}
      {tab === 'counts' &&
        (canCount ? (
          <CountsTab
            user={user}
            unit={unit}
            locations={scopedLocations}
            products={products}
            counts={scopedCounts}
            countItems={countItems}
            productById={productById}
            locationById={locationById}
            onChanged={async (m) => {
              flash(m);
              await load();
            }}
            setError={setError}
          />
        ) : (
          <ReadOnlyNote
            title="Inventário físico"
            text="A contagem e os ajustes de inventário exigem permissão específica do Almoxarifado."
          />
        ))}
    </div>
  );
}

function Overview({
  unit: _unit,
  locations,
  products,
  stockValue,
  lowStock,
  expiring,
  pendingRequests,
  productById,
  locationById,
}) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric icon={WarehouseIcon} label="Estoques / subestoques" value={locations.length} />
        <Metric icon={Package} label="Produtos ativos" value={products.length} />
        <Metric icon={Boxes} label="Valor em estoque" value={money(stockValue)} />
        <Metric
          icon={AlertTriangle}
          label="Abaixo do mínimo"
          value={lowStock.length}
          warn={lowStock.length > 0}
        />
        <Metric icon={ClipboardList} label="Requisições abertas" value={pendingRequests.length} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-5">
          <h2 className="font-heading font-semibold">Reposição necessária</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Produtos no estoque central abaixo do estoque mínimo/ponto de reposição.
          </p>
          <div className="mt-4 space-y-2">
            {lowStock.length === 0 ? (
              <Empty text="Nenhum item abaixo do mínimo." />
            ) : (
              lowStock.slice(0, 8).map((b) => {
                const p = productById(b.product_id);
                return (
                  <div
                    key={b.id}
                    className="flex items-start justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium leading-5">
                        {p?.description || 'Produto'}
                      </p>
                      <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                        {p?.code} • mínimo {qty(p?.reorder_point || p?.minimum_stock)} {p?.unit}
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap font-semibold text-amber-700">
                      {qty(b.quantity)} {p?.unit}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <h2 className="font-heading font-semibold">Lotes próximos do vencimento</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Janela de 90 dias, com prioridade para o vencimento mais próximo.
          </p>
          <div className="mt-4 space-y-2">
            {expiring.length === 0 ? (
              <Empty text="Nenhum lote próximo do vencimento." />
            ) : (
              expiring.slice(0, 8).map((b) => {
                const p = productById(b.product_id);
                const days = inventoryDaysUntil(b.expiration_date);
                return (
                  <div
                    key={b.id}
                    className="flex items-start justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium leading-5">{p?.description}</p>
                      <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                        Lote {b.lot_number || '—'} • {locationById(b.location_id)?.name}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={`font-semibold ${days < 0 ? 'text-destructive' : days <= 30 ? 'text-amber-700' : ''}`}
                      >
                        {new Date(`${b.expiration_date}T00:00:00`).toLocaleDateString('pt-BR')}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {days < 0 ? `${Math.abs(days)} dia(s) vencido` : `${days} dia(s)`}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      <details className="rounded-xl border bg-card p-4">
        <summary className="cursor-pointer text-sm font-medium">
          Como funciona o almoxarifado
        </summary>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          O estoque central abastece estoques setoriais e subestoques. Toda entrada, transferência,
          baixa e ajuste gera movimentação rastreável. Requisições dos setores podem ser aprovadas e
          atendidas pelo Almoxarifado, preservando saldo por local, custo médio, lote e validade.
        </p>
      </details>
    </div>
  );
}

function StocksTab({
  canManage,
  user,
  unit,
  departments,
  locations,
  balances,
  showForm,
  setShowForm,
  onChanged,
}) {
  const [form, setForm] = useState({
      code: '',
      name: '',
      department_id: '',
      parent_location_id: '',
      location_type: 'sector',
      allow_negative: false,
      notes: '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const parentOptions = locations.filter((l) => l.location_type !== 'substock');
  const save = async (e) => {
    e.preventDefault();
    if (!unit) return;
    setBusy(true);
    setError('');
    try {
      await createInventoryLocation({
        organizationId: unit.organization_id,
        unitId: unit.id,
        code: form.code,
        name: form.name,
        departmentId: form.department_id,
        parentLocationId: form.parent_location_id,
        locationType: form.location_type,
        allowNegative: form.allow_negative,
        notes: form.notes,
        user,
      });
      setForm({
        code: '',
        name: '',
        department_id: '',
        parent_location_id: '',
        location_type: 'sector',
        allow_negative: false,
        notes: '',
      });
      setShowForm(false);
      await onChanged('Estoque criado.');
    } catch (err) {
      setError(err.message || 'Não foi possível criar o estoque.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      {canManage && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => setShowForm((v) => !v)}>
            <Plus className="mr-2 h-4 w-4" />
            {showForm ? 'Fechar' : 'Novo estoque / subestoque'}
          </Button>
        </div>
      )}
      {error && <InlineError text={error} />}{' '}
      {canManage && (
        <TaskDrawer
          open={showForm}
          onOpenChange={setShowForm}
          title="Cadastrar estoque"
          busy={busy}
        >
          {error && <InlineError text={error} />}
          <form
            onSubmit={save}
            className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2 lg:grid-cols-3"
          >
            <Field label="Código">
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="input"
                placeholder="Ex.: ALMOX-CENTRAL"
              />
            </Field>
            <Field label="Nome">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input"
                placeholder="Ex.: Almoxarifado Central"
              />
            </Field>
            <Field label="Tipo">
              <select
                value={form.location_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    location_type: e.target.value,
                    parent_location_id:
                      e.target.value === 'substock' ? form.parent_location_id : '',
                  })
                }
                className="input"
              >
                {Object.entries(INVENTORY_LOCATION_TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Centro de custo / setor vinculado">
              <select
                value={form.department_id}
                onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                className="input"
              >
                <option value="">Sem centro de custo / setor específico</option>
                {departments
                  .filter((d) => d.organization_id === unit.organization_id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </Field>
            {form.location_type === 'substock' && (
              <Field label="Estoque pai">
                <select
                  required
                  value={form.parent_location_id}
                  onChange={(e) => setForm({ ...form, parent_location_id: e.target.value })}
                  className="input"
                >
                  <option value="">Selecione</option>
                  {parentOptions.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Observações" wide>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="input"
              />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={form.allow_negative}
                onChange={(e) => setForm({ ...form, allow_negative: e.target.checked })}
              />
              Permitir saldo negativo
            </label>
            <div className="flex justify-end md:col-span-2 lg:col-span-3">
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Criar estoque'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {locations.length === 0 ? (
          <Empty text="Nenhum estoque cadastrado." />
        ) : (
          locations.map((l) => {
            const bs = balances.filter((b) => b.location_id === l.id);
            const value = bs.reduce(
              (s, b) => s + Number(b.quantity || 0) * Number(b.average_cost || 0),
              0,
            );
            const parent = locations.find((x) => x.id === l.parent_location_id);
            return (
              <div key={l.id} className="rounded-xl border bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
                      {INVENTORY_LOCATION_TYPE_LABELS[l.location_type]}
                    </p>
                    <h3 className="mt-1 break-words font-heading text-lg font-semibold leading-6">
                      {l.name}
                    </h3>
                    <p className="mt-1 break-words text-xs leading-4 text-muted-foreground">
                      {l.code}
                      {l.department_id
                        ? ` • ${departments.find((d) => d.id === l.department_id)?.name || 'Setor'}`
                        : ''}
                    </p>
                    {parent && (
                      <p className="mt-1 break-words text-[11px] leading-4 text-muted-foreground">
                        Subestoque de: <strong>{parent.name}</strong>
                      </p>
                    )}
                  </div>
                  <WarehouseIcon className="h-5 w-5 shrink-0 text-primary" />
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <SmallMetric
                    label="SKUs com saldo"
                    value={bs.filter((b) => Number(b.quantity || 0) > 0).length}
                  />
                  <SmallMetric label="Valor estimado" value={money(value)} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function ProductsTab({
  canManage,
  user,
  unit,
  products,
  materialTypes,
  groups,
  subgroups,
  uoms,
  showForm,
  setShowForm,
  stockTotal,
  onChanged,
}) {
  const activeMaterialTypes = materialTypes
    .filter((item) => item.organization_id === unit.organization_id && item.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const activeGroups = groups
    .filter((g) => g.organization_id === unit.organization_id && g.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '—';
  const materialTypeName = (id) => materialTypes.find((item) => item.id === id)?.name || '—';
  const subgroupName = (id) => subgroups.find((s) => s.id === id)?.name || '—';
  const [q, setQ] = useState(''),
    [statusFilter, setStatusFilter] = useState('active'),
    [form, setForm] = useState({
      code: '',
      description: '',
      specification: '',
      material_type_id: '',
      group_id: '',
      subgroup_id: '',
      unit: 'UN',
      barcode: '',
      manufacturer: '',
      minimum_stock: '',
      maximum_stock: '',
      reorder_point: '',
      lot_control: false,
      expiration_control: false,
      notes: '',
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const availableGroups = activeGroups.filter(
    (group) =>
      !form.material_type_id ||
      !group.material_type_id ||
      group.material_type_id === form.material_type_id,
  );
  const availableSubgroups = subgroups.filter(
    (s) => s.group_id === form.group_id && s.status === 'active',
  );
  const filtered = products.filter(
    (p) =>
      p.organization_id === unit.organization_id &&
      (!statusFilter || p.status === statusFilter) &&
      (!q ||
        `${p.code} ${p.description} ${materialTypeName(p.material_type_id)} ${groupName(p.group_id)} ${subgroupName(p.subgroup_id)} ${p.barcode}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  );
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createInventoryProduct({ organizationId: unit.organization_id, data: form, user });
      setForm({
        code: '',
        description: '',
        specification: '',
        material_type_id: '',
        group_id: '',
        subgroup_id: '',
        unit: 'UN',
        barcode: '',
        manufacturer: '',
        minimum_stock: '',
        maximum_stock: '',
        reorder_point: '',
        lot_control: false,
        expiration_control: false,
        notes: '',
      });
      setShowForm(false);
      await onChanged('Produto cadastrado com Grupo → Subgrupo.');
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar o produto.');
    } finally {
      setBusy(false);
    }
  };
  const changeStatus = async (product) => {
    const next = product.status === 'active' ? 'inactive' : 'active';
    const reason =
      next === 'inactive'
        ? (await appPrompt(
            'Motivo da inativação do produto:',
            'Duplicidade / reclassificação cadastral',
          )) || ''
        : '';
    if (next === 'inactive' && !reason) return;
    setBusy(true);
    setError('');
    try {
      await setInventoryProductStatus({ product, status: next, reason, user });
      await onChanged(
        next === 'inactive' ? 'Produto inativado sem exclusão do histórico.' : 'Produto reativado.',
      );
    } catch (err) {
      setError(err.message || 'Não foi possível alterar o status do produto.');
    } finally {
      setBusy(false);
    }
  };
  const listPage = usePagination(filtered, `${q}:${statusFilter}:${unit.id}`, 20);
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <div className="flex max-w-2xl flex-1 gap-2">
          <label className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar produto, código, grupo, subgrupo ou código de barras"
              className="w-full rounded-lg border bg-background py-2.5 pl-9 pr-3 text-sm"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border bg-background px-3 py-2 text-sm"
          >
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
            <option value="">Todos</option>
          </select>
        </div>
        {canManage && (
          <Button variant="outline" onClick={() => setShowForm((v) => !v)}>
            <Plus className="mr-2 h-4 w-4" />
            {showForm ? 'Fechar' : 'Novo produto'}
          </Button>
        )}
      </div>
      {error && <InlineError text={error} />}{' '}
      {canManage && (
        <TaskDrawer
          open={showForm}
          onOpenChange={setShowForm}
          title="Cadastrar produto"
          busy={busy}
        >
          {error && <InlineError text={error} />}
          <form
            onSubmit={save}
            className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2 lg:grid-cols-4"
          >
            <Field label="Código">
              <input
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Descrição" wide>
              <input
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Unidade">
              <select
                required
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="input"
              >
                {uoms.map((u) => (
                  <option key={u.id} value={u.code}>
                    {u.code} — {u.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Especificação" wide>
              <input
                value={form.specification}
                onChange={(e) => setForm({ ...form, specification: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Tipo de Material">
              <select
                required
                value={form.material_type_id}
                onChange={(e) =>
                  setForm({
                    ...form,
                    material_type_id: e.target.value,
                    group_id: '',
                    subgroup_id: '',
                  })
                }
                className="input"
              >
                <option value="">Selecione</option>
                {activeMaterialTypes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Grupo">
              <select
                required
                value={form.group_id}
                onChange={(e) => setForm({ ...form, group_id: e.target.value, subgroup_id: '' })}
                className="input"
              >
                <option value="">Selecione</option>
                {availableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Subgrupo">
              <select
                required
                value={form.subgroup_id}
                onChange={(e) => setForm({ ...form, subgroup_id: e.target.value })}
                className="input"
              >
                <option value="">Selecione</option>
                {availableSubgroups.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fabricante">
              <input
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Código de barras">
              <input
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Estoque mínimo">
              <input
                type="number"
                min="0"
                step="0.001"
                value={form.minimum_stock}
                onChange={(e) => setForm({ ...form, minimum_stock: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Ponto de reposição">
              <input
                type="number"
                min="0"
                step="0.001"
                value={form.reorder_point}
                onChange={(e) => setForm({ ...form, reorder_point: e.target.value })}
                className="input"
              />
            </Field>
            <Field label="Estoque máximo">
              <input
                type="number"
                min="0"
                step="0.001"
                value={form.maximum_stock}
                onChange={(e) => setForm({ ...form, maximum_stock: e.target.value })}
                className="input"
              />
            </Field>
            <div className="flex flex-wrap items-end gap-4 pb-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.lot_control}
                  onChange={(e) => setForm({ ...form, lot_control: e.target.checked })}
                />
                Controlar lote
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.expiration_control}
                  onChange={(e) => setForm({ ...form, expiration_control: e.target.checked })}
                />
                Controlar validade
              </label>
            </div>
            <div className="flex justify-end md:col-span-2 lg:col-span-4">
              <Button disabled={busy}>{busy ? 'Salvando...' : 'Cadastrar produto'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="bg-muted/45 text-left">
              <tr>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Tipo de Material</th>
                <th className="px-4 py-3">Grupo → Subgrupo</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3 text-right">Saldo total</th>
                <th className="px-4 py-3">Controle</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              ) : (
                listPage.rows.map((p) => (
                  <tr
                    key={p.id}
                    className={`border-t ${p.status === 'inactive' ? 'opacity-60' : ''}`}
                  >
                    <td className="max-w-md px-4 py-3">
                      <p className="break-words font-semibold leading-5">
                        {p.code} — {p.description}
                      </p>
                      <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                        {p.specification || p.barcode || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">{materialTypeName(p.material_type_id)}</td>
                    <td className="px-4 py-3">
                      <p
                        className={p.classification_status === 'classified' ? '' : 'text-amber-700'}
                      >
                        {groupName(p.group_id)} → {subgroupName(p.subgroup_id)}
                      </p>
                      {p.classification_status !== 'classified' && (
                        <p className="mt-1 text-[10px] font-semibold text-amber-700">
                          REVISÃO NECESSÁRIA
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">{p.unit}</td>
                    <td className="px-4 py-3 text-right font-semibold">{qty(stockTotal(p.id))}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {p.lot_control && <Badge text="Lote" />}
                        {p.expiration_control && <Badge text="Validade" />}
                        {!p.lot_control && !p.expiration_control && (
                          <span className="text-xs text-muted-foreground">Simples</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge text={p.status === 'active' ? 'Ativo' : 'Inativo'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => changeStatus(p)}
                        >
                          {p.status === 'active' ? 'Inativar' : 'Reativar'}
                        </Button>
                      )}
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

function MovementsTab({
  error = '',
  canManage,
  user,
  unit,
  locations,
  products,
  balances: _balances,
  batches,
  suppliers,
  movements,
  showForm,
  setShowForm,
  productById,
  locationById,
  supplierById: _supplierById,
  onChanged,
  setError,
}) {
  const initial = {
    type: 'receipt',
    source_location_id: '',
    destination_location_id:
      locations.find((l) => l.location_type === 'central')?.id || locations[0]?.id || '',
    product_id: '',
    quantity: '',
    unit_cost: '',
    batch_id: '',
    lot_number: '',
    expiration_date: '',
    supplier_id: '',
    purchase_process_id: '',
    invoice_number: '',
    reason: '',
    notes: '',
  };
  const [form, setForm] = useState(initial),
    [busy, setBusy] = useState(false),
    [q, setQ] = useState('');
  useEffect(
    () =>
      setForm((f) => ({
        ...f,
        destination_location_id:
          f.destination_location_id ||
          locations.find((l) => l.location_type === 'central')?.id ||
          locations[0]?.id ||
          '',
      })),
    [locations],
  );
  const sourceBatches = batches.filter(
    (b) =>
      b.location_id === form.source_location_id &&
      b.product_id === form.product_id &&
      Number(b.quantity || 0) > 0,
  );
  const filtered = movements.filter(
    (m) =>
      !q ||
      `${productById(m.product_id)?.description || ''} ${m.movement_type} ${m.invoice_number || ''} ${m.performed_by_name || ''}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const base = {
        organizationId: unit.organization_id,
        unitId: unit.id,
        productId: form.product_id,
        quantity: Number(form.quantity),
        user,
        notes: form.notes,
      };
      if (form.type === 'receipt')
        await postInventoryReceipt({
          ...base,
          locationId: form.destination_location_id,
          unitCost: Number(form.unit_cost || 0),
          lotNumber: form.lot_number,
          expirationDate: form.expiration_date,
          supplierId: form.supplier_id,
          invoiceNumber: form.invoice_number,
        });
      if (form.type === 'transfer')
        await postInventoryTransfer({
          ...base,
          sourceLocationId: form.source_location_id,
          destinationLocationId: form.destination_location_id,
          batchId: form.batch_id,
        });
      if (form.type === 'issue')
        await postInventoryIssue({
          ...base,
          locationId: form.source_location_id,
          batchId: form.batch_id,
        });
      if (form.type === 'adjustment')
        await postInventoryAdjustment({
          organizationId: unit.organization_id,
          unitId: unit.id,
          locationId: form.source_location_id,
          productId: form.product_id,
          difference: Number(form.quantity),
          reason: form.reason,
          notes: form.notes,
          user,
        });
      setForm(initial);
      setShowForm(false);
      await onChanged('Movimentação registrada e saldo atualizado.');
    } catch (err) {
      setError(err.message || 'Não foi possível registrar a movimentação.');
    } finally {
      setBusy(false);
    }
  };
  const listPage = usePagination(filtered, `${q}:${unit.id}`, 20);
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <label className="relative max-w-xl flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar movimentação"
            className="w-full rounded-lg border bg-background py-2.5 pl-9 pr-3 text-sm"
          />
        </label>
        {canManage && (
          <Button variant="outline" onClick={() => setShowForm((v) => !v)}>
            <ArrowRightLeft className="mr-2 h-4 w-4" />
            {showForm ? 'Fechar' : 'Movimentar estoque'}
          </Button>
        )}
      </div>
      {canManage && (
        <TaskDrawer
          open={showForm}
          onOpenChange={setShowForm}
          title="Movimentar estoque"
          busy={busy}
        >
          {error && <InlineError text={error} />}
          <form
            onSubmit={submit}
            className="grid gap-4 rounded-xl border bg-card p-5 md:grid-cols-2 lg:grid-cols-4"
          >
            <Field label="Operação">
              <select
                value={form.type}
                onChange={(e) =>
                  setForm({
                    ...initial,
                    type: e.target.value,
                    source_location_id: e.target.value === 'receipt' ? '' : locations[0]?.id || '',
                    destination_location_id:
                      e.target.value === 'receipt'
                        ? locations.find((l) => l.location_type === 'central')?.id ||
                          locations[0]?.id ||
                          ''
                        : '',
                  })
                }
                className="input"
              >
                <option value="receipt">Entrada manual</option>
                <option value="transfer">Transferência entre estoques</option>
                <option value="issue">Baixa / consumo</option>
                <option value="adjustment">Ajuste de saldo (+/-)</option>
              </select>
            </Field>
            {form.type !== 'receipt' && (
              <Field label="Estoque de origem">
                <select
                  required
                  value={form.source_location_id}
                  onChange={(e) =>
                    setForm({ ...form, source_location_id: e.target.value, batch_id: '' })
                  }
                  className="input"
                >
                  <option value="">Selecione</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {['receipt', 'transfer'].includes(form.type) && (
              <Field label={form.type === 'receipt' ? 'Estoque de entrada' : 'Estoque de destino'}>
                <select
                  required
                  value={form.destination_location_id}
                  onChange={(e) => setForm({ ...form, destination_location_id: e.target.value })}
                  className="input"
                >
                  <option value="">Selecione</option>
                  {locations
                    .filter((l) => l.id !== form.source_location_id)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code} — {l.name}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <Field label="Produto">
              <select
                required
                value={form.product_id}
                onChange={(e) => setForm({ ...form, product_id: e.target.value, batch_id: '' })}
                className="input"
              >
                <option value="">Selecione</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.description}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={form.type === 'adjustment' ? 'Diferença (+ entrada / - saída)' : 'Quantidade'}
            >
              <input
                required
                type="number"
                step="0.001"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="input"
              />
            </Field>
            {form.type === 'receipt' && (
              <>
                <Field label="Custo unitário">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.unit_cost}
                    onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
                    className="input"
                  />
                </Field>
                <Field label="Fornecedor">
                  <select
                    value={form.supplier_id}
                    onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
                    className="input"
                  >
                    <option value="">Sem fornecedor</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.legal_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Nota Fiscal">
                  <input
                    value={form.invoice_number}
                    onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                    className="input"
                  />
                </Field>
                <Field label="Lote">
                  <input
                    value={form.lot_number}
                    onChange={(e) => setForm({ ...form, lot_number: e.target.value })}
                    className="input"
                  />
                </Field>
                <Field label="Validade">
                  <input
                    type="date"
                    value={form.expiration_date}
                    onChange={(e) => setForm({ ...form, expiration_date: e.target.value })}
                    className="input"
                  />
                </Field>
              </>
            )}
            {['transfer', 'issue'].includes(form.type) && sourceBatches.length > 0 && (
              <Field label="Lote">
                <select
                  value={form.batch_id}
                  onChange={(e) => setForm({ ...form, batch_id: e.target.value })}
                  className="input"
                >
                  <option value="">Selecione o lote</option>
                  {sourceBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.lot_number || 'Sem lote'} • {qty(b.quantity)} •{' '}
                      {b.expiration_date
                        ? new Date(`${b.expiration_date}T00:00:00`).toLocaleDateString('pt-BR')
                        : 'sem validade'}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {form.type === 'adjustment' && (
              <Field label="Motivo">
                <input
                  required
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="input"
                  placeholder="Ex.: avaria, contagem, perda"
                />
              </Field>
            )}
            <Field label="Observações" wide>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="input"
              />
            </Field>
            <div className="flex justify-end md:col-span-2 lg:col-span-4">
              <Button disabled={busy}>{busy ? 'Registrando...' : 'Confirmar movimentação'}</Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="bg-muted/45 text-left">
              <tr>
                <th className="px-4 py-3">Data/hora</th>
                <th className="px-4 py-3">Movimento</th>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Origem → Destino</th>
                <th className="px-4 py-3 text-right">Qtd.</th>
                <th className="px-4 py-3 text-right">Valor</th>
                <th className="px-4 py-3">Responsável</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhuma movimentação.
                  </td>
                </tr>
              ) : (
                listPage.rows.map((m) => (
                  <tr key={m.id} className="border-t">
                    <td className="px-4 py-3">{new Date(m.occurred_at).toLocaleString('pt-BR')}</td>
                    <td className="px-4 py-3">
                      <Badge text={INVENTORY_MOVEMENT_LABELS[m.movement_type] || m.movement_type} />
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <p className="break-words font-medium leading-5">
                        {productById(m.product_id)?.description || '—'}
                      </p>
                      {m.lot_number && (
                        <p className="mt-0.5 break-words text-xs text-muted-foreground">
                          Lote {m.lot_number}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {locationById(m.source_location_id)?.name || 'Externo'}{' '}
                      <span className="text-muted-foreground">→</span>{' '}
                      {locationById(m.destination_location_id)?.name || 'Consumo/saída'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{qty(m.quantity)}</td>
                    <td className="px-4 py-3 text-right">{money(m.total_value)}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {m.performed_by_name}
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

function RequestsTab({
  error = '',
  user,
  unit,
  canRequest,
  canApprove,
  locations,
  products,
  batches,
  requests,
  requestItems,
  central,
  userSectorStock,
  productById,
  locationById,
  departmentById,
  onChanged,
  setError,
}) {
  const [showForm, setShowForm] = useState(false),
    [form, setForm] = useState({
      source_location_id: central?.id || '',
      destination_location_id: userSectorStock?.id || '',
      priority: 'normal',
      justification: '',
    }),
    [draft, setDraft] = useState([]),
    [line, setLine] = useState({ product_id: '', quantity_requested: '' }),
    [busy, setBusy] = useState(false),
    [expanded, setExpanded] = useState(''),
    [batchByProduct, setBatchByProduct] = useState({});
  useEffect(
    () =>
      setForm((f) => ({
        ...f,
        source_location_id: f.source_location_id || central?.id || '',
        destination_location_id: f.destination_location_id || userSectorStock?.id || '',
      })),
    [central?.id, userSectorStock?.id],
  );
  const addLine = () => {
    if (!line.product_id || Number(line.quantity_requested) <= 0) return;
    setDraft((d) => [...d, { ...line, quantity_requested: Number(line.quantity_requested) }]);
    setLine({ product_id: '', quantity_requested: '' });
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const req = await createInventoryRequest({
        organizationId: unit.organization_id,
        unitId: unit.id,
        requesterDepartmentId: user.department_id,
        sourceLocationId: form.source_location_id,
        destinationLocationId: form.destination_location_id,
        priority: form.priority,
        justification: form.justification,
        items: draft,
        user,
      });
      setDraft([]);
      setShowForm(false);
      await onChanged(`Requisição ${req.request_number} enviada ao Almoxarifado.`);
    } catch (err) {
      setError(err.message || 'Não foi possível criar a requisição.');
    } finally {
      setBusy(false);
    }
  };
  const approve = async (r) => {
    setBusy(true);
    setError('');
    try {
      const items = requestItems.filter((i) => i.request_id === r.id);
      await approveInventoryRequest({ request: r, items, user });
      await onChanged(`${r.request_number} aprovada.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const deliver = async (r) => {
    setBusy(true);
    setError('');
    try {
      const items = requestItems.filter((i) => i.request_id === r.id);
      await deliverInventoryRequest({ request: r, items, batchesByProduct: batchByProduct, user });
      setExpanded('');
      setBatchByProduct({});
      await onChanged(`${r.request_number} atendida e saldos transferidos.`);
    } catch (err) {
      setError(err.message || 'Não foi possível atender a requisição.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        {canRequest && (
          <Button variant="outline" onClick={() => setShowForm((v) => !v)}>
            <Plus className="mr-2 h-4 w-4" />
            {showForm ? 'Fechar' : 'Nova requisição'}
          </Button>
        )}
      </div>
      {canRequest && (
        <TaskDrawer open={showForm} onOpenChange={setShowForm} title="Nova requisição" busy={busy}>
          {error && <InlineError text={error} />}
          <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-5">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Field label="Estoque solicitante">
                <select
                  required
                  value={form.destination_location_id}
                  onChange={(e) => setForm({ ...form, destination_location_id: e.target.value })}
                  className="input"
                >
                  <option value="">Selecione</option>
                  {locations
                    .filter((l) => l.location_type !== 'central' || l.id === userSectorStock?.id)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Solicitar de">
                <select
                  required
                  value={form.source_location_id}
                  onChange={(e) => setForm({ ...form, source_location_id: e.target.value })}
                  className="input"
                >
                  <option value="">Selecione</option>
                  {locations
                    .filter((l) => l.id !== form.destination_location_id)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Prioridade">
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="input"
                >
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgente</option>
                </select>
              </Field>
              <Field label="Justificativa">
                <input
                  value={form.justification}
                  onChange={(e) => setForm({ ...form, justification: e.target.value })}
                  className="input"
                />
              </Field>
            </div>
            <div className="rounded-xl border bg-muted/15 p-4">
              <div className="grid gap-3 md:grid-cols-[1fr_160px_auto]">
                <select
                  value={line.product_id}
                  onChange={(e) => setLine({ ...line, product_id: e.target.value })}
                  className="input"
                >
                  <option value="">Produto</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.description}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={line.quantity_requested}
                  onChange={(e) => setLine({ ...line, quantity_requested: e.target.value })}
                  placeholder="Quantidade"
                  className="input"
                />
                <Button type="button" variant="outline" onClick={addLine}>
                  Adicionar
                </Button>
              </div>
              <div className="mt-3 space-y-2">
                {draft.map((d, i) => (
                  <div
                    key={`${d.product_id}-${i}`}
                    className="flex items-start justify-between gap-3 rounded-lg border bg-background p-3 text-sm"
                  >
                    <span className="min-w-0 break-words leading-5">
                      {productById(d.product_id)?.description} —{' '}
                      <strong>
                        {qty(d.quantity_requested)} {productById(d.product_id)?.unit}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft((x) => x.filter((_, idx) => idx !== i))}
                      className="text-xs text-destructive"
                    >
                      remover
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end">
              <Button disabled={busy || !draft.length}>
                {busy ? 'Enviando...' : 'Enviar requisição'}
              </Button>
            </div>
          </form>
        </TaskDrawer>
      )}
      <div className="space-y-3">
        {requests.length === 0 ? (
          <Empty text="Nenhuma requisição de estoque." />
        ) : (
          requests.map((r) => {
            const items = requestItems.filter((i) => i.request_id === r.id);
            const needsBatch = items.some((i) => {
              const p = productById(i.product_id);
              return p?.lot_control || p?.expiration_control;
            });
            return (
              <div key={r.id} className="rounded-xl border bg-card p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{r.request_number}</h3>
                      <Badge text={INVENTORY_REQUEST_STATUS_LABELS[r.status] || r.status} />
                      {r.priority === 'urgent' && (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                          URGENTE
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.requester_name} •{' '}
                      {departmentById(r.requester_department_id)?.name || 'Setor'} •{' '}
                      {new Date(r.requested_at).toLocaleString('pt-BR')}
                    </p>
                    <p className="mt-2 text-sm">
                      {locationById(r.source_location_id)?.name} →{' '}
                      {locationById(r.destination_location_id)?.name}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {items.map((i) => (
                        <span
                          key={i.id}
                          className="rounded-lg border bg-muted/15 px-2.5 py-1 text-xs"
                        >
                          {productById(i.product_id)?.description}:{' '}
                          {qty(i.quantity_delivered || i.quantity_approved || i.quantity_requested)}{' '}
                          {productById(i.product_id)?.unit}
                        </span>
                      ))}
                    </div>
                    {r.justification && (
                      <p className="mt-3 text-sm text-muted-foreground">{r.justification}</p>
                    )}
                  </div>
                  {canApprove && (
                    <div className="flex flex-wrap gap-2">
                      {r.status === 'pending' && (
                        <Button size="sm" onClick={() => approve(r)} disabled={busy}>
                          Aprovar
                        </Button>
                      )}
                      {r.status === 'approved' && (
                        <Button
                          size="sm"
                          onClick={() => setExpanded(expanded === r.id ? '' : r.id)}
                          disabled={busy}
                        >
                          Atender
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {expanded === r.id && r.status === 'approved' && (
                  <div className="mt-4 rounded-xl border bg-muted/15 p-4">
                    <p className="text-sm font-semibold">Separação / atendimento</p>
                    {needsBatch && (
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        {items.map((i) => {
                          const p = productById(i.product_id);
                          if (!p?.lot_control && !p?.expiration_control) return null;
                          const options = batches.filter(
                            (b) =>
                              b.location_id === r.source_location_id &&
                              b.product_id === i.product_id &&
                              Number(b.quantity || 0) > 0,
                          );
                          return (
                            <Field key={i.id} label={`Lote — ${p.description}`}>
                              <select
                                required
                                value={batchByProduct[i.product_id] || ''}
                                onChange={(e) =>
                                  setBatchByProduct({
                                    ...batchByProduct,
                                    [i.product_id]: e.target.value,
                                  })
                                }
                                className="input"
                              >
                                <option value="">Selecione</option>
                                {options.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.lot_number || 'Lote'} • saldo {qty(b.quantity)} •{' '}
                                    {b.expiration_date
                                      ? new Date(
                                          `${b.expiration_date}T00:00:00`,
                                        ).toLocaleDateString('pt-BR')
                                      : 'sem validade'}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-4 flex justify-end">
                      <Button onClick={() => deliver(r)} disabled={busy}>
                        {busy ? 'Atendendo...' : 'Confirmar atendimento e transferir saldo'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function CountsTab({
  user,
  unit,
  locations,
  products: _products,
  counts,
  countItems,
  productById,
  locationById,
  onChanged,
  setError,
}) {
  const [locationId, setLocationId] = useState(locations[0]?.id || ''),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(''),
    [localItems, setLocalItems] = useState([]);
  const open = async () => {
    setBusy(true);
    setError('');
    try {
      const c = await openInventoryCount({
        organizationId: unit.organization_id,
        unitId: unit.id,
        locationId,
        notes: '',
        user,
      });
      await onChanged(`Inventário ${c.count_number} aberto.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const selectCount = (id) => {
    setSelected(id);
    setLocalItems(countItems.filter((i) => i.count_id === id).map((i) => ({ ...i })));
  };
  const update = (id, value) =>
    setLocalItems((items) =>
      items.map((i) => (i.id === id ? { ...i, counted_quantity: value } : i)),
    );
  const post = async () => {
    const c = counts.find((x) => x.id === selected);
    if (!c) return;
    setBusy(true);
    setError('');
    try {
      await postInventoryCount({ count: c, items: localItems, user });
      setSelected('');
      setLocalItems([]);
      await onChanged(`${c.count_number} ajustado.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-end">
        <Field label="Abrir inventário do estoque">
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className="input"
          >
            <option value="">Selecione</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} — {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Button disabled={busy || !locationId} onClick={open}>
          <ClipboardCheck className="mr-2 h-4 w-4" />
          Abrir contagem
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-2">
          {counts.length === 0 ? (
            <Empty text="Nenhum inventário aberto." />
          ) : (
            counts.map((c) => (
              <button
                key={c.id}
                onClick={() => selectCount(c.id)}
                className={`w-full rounded-xl border p-4 text-left ${selected === c.id ? 'border-primary/40 bg-primary/5' : 'bg-card'}`}
              >
                <p className="font-semibold">{c.count_number}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {locationById(c.location_id)?.name} • {INVENTORY_COUNT_STATUS_LABELS[c.status]}
                </p>
              </button>
            ))
          )}
        </div>
        <div>
          {selected ? (
            <div className="rounded-xl border bg-card p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading font-semibold">Contagem física</h3>
                  <p className="text-xs text-muted-foreground">
                    Informe a quantidade física. A diferença será lançada como ajuste auditável.
                  </p>
                </div>
                <Button disabled={busy} onClick={post}>
                  Concluir e ajustar
                </Button>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[650px] text-sm">
                  <thead className="bg-muted/45">
                    <tr>
                      <th className="px-3 py-2 text-left">Produto</th>
                      <th className="px-3 py-2 text-right">Sistema</th>
                      <th className="px-3 py-2 text-right">Contado</th>
                      <th className="px-3 py-2 text-right">Diferença</th>
                    </tr>
                  </thead>
                  <tbody>
                    {localItems.map((i) => {
                      const diff = Number(i.counted_quantity || 0) - Number(i.system_quantity || 0);
                      return (
                        <tr key={i.id} className="border-t">
                          <td className="px-3 py-2">{productById(i.product_id)?.description}</td>
                          <td className="px-3 py-2 text-right">{qty(i.system_quantity)}</td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0"
                              step="0.001"
                              value={i.counted_quantity}
                              onChange={(e) => update(i.id, e.target.value)}
                              className="ml-auto block w-28 rounded-lg border bg-background px-2 py-1.5 text-right"
                            />
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold ${diff < 0 ? 'text-destructive' : diff > 0 ? 'text-emerald-700' : ''}`}
                          >
                            {diff > 0 ? '+' : ''}
                            {qty(diff)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <ReadOnlyNote
              title="Selecione um inventário"
              text="A contagem física compara o saldo do sistema com a quantidade encontrada no estoque e registra automaticamente os ajustes."
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value, warn = false }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <Icon className={`h-5 w-5 ${warn ? 'text-amber-600' : 'text-primary'}`} />
      <p className="mt-4 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
function SmallMetric({ label, value }) {
  return (
    <div className="rounded-lg bg-muted/25 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
}
function Badge({ text }) {
  return (
    <span className="inline-flex rounded-full border bg-muted/30 px-2 py-0.5 text-[10px] font-semibold">
      {text}
    </span>
  );
}
function Empty({ text }) {
  return (
    <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
function InlineError({ text }) {
  return (
    <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
      {text}
    </div>
  );
}
function ReadOnlyNote({ title, text }) {
  return (
    <div className="rounded-xl border bg-card p-6">
      <h2 className="font-heading font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}
function Field({ label, children, wide = false }) {
  return (
    <label className={`text-sm font-medium ${wide ? 'md:col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}
