import { useMemo, useState } from 'react';
import { FolderTree, Plus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  classifyInventoryProduct,
  createInventoryGroup,
  createInventoryMaterialType,
  createInventorySubgroup,
  createUnitOfMeasure,
  getSubgroupsForGroup,
  setMasterDataStatus,
  setTaxonomyStatus,
} from '@/modules/inventory/services/taxonomyService';

export default function InventoryTaxonomyManager({
  user,
  unit,
  materialTypes,
  groups,
  subgroups,
  uoms,
  products,
  canManage,
  onChanged,
}) {
  const [materialTypeForm, setMaterialTypeForm] = useState({
    code: '',
    name: '',
    description: '',
  });
  const [uomForm, setUomForm] = useState({ code: '', label: '', description: '' });
  const [groupForm, setGroupForm] = useState({
    material_type_id: '',
    code: '',
    name: '',
    description: '',
  });
  const [subgroupForm, setSubgroupForm] = useState({
    group_id: '',
    code: '',
    name: '',
    description: '',
  });
  const [classification, setClassification] = useState({
    product_id: '',
    group_id: '',
    subgroup_id: '',
    reason: '',
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [showMaterialType, setShowMaterialType] = useState(false),
    [showUom, setShowUom] = useState(false),
    [showGroup, setShowGroup] = useState(false),
    [showSubgroup, setShowSubgroup] = useState(false),
    [showClassification, setShowClassification] = useState(false);

  const activeMaterialTypes = useMemo(
    () => materialTypes.filter((item) => item.status === 'active').sort(sortByName),
    [materialTypes],
  );
  const activeGroups = useMemo(
    () => groups.filter((g) => g.status === 'active').sort(sortByName),
    [groups],
  );
  const pendingProducts = useMemo(
    () =>
      products
        .filter((p) => p.classification_status !== 'classified' || !p.group_id || !p.subgroup_id)
        .sort(sortByDescription),
    [products],
  );
  const selectedProduct = products.find((p) => p.id === classification.product_id);
  const selectedSubgroups = getSubgroupsForGroup(subgroups, classification.group_id);
  const materialTypeName = (id) =>
    materialTypes.find((item) => item.id === id)?.name || 'Legado / sem tipo';
  const groupName = (id) => groups.find((g) => g.id === id)?.name || '—';
  const subgroupName = (id) => subgroups.find((s) => s.id === id)?.name || '—';

  const run = async (fn, message) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged?.(message);
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a operação.');
    } finally {
      setBusy(false);
    }
  };
  const saveMaterialType = (e) => {
    e.preventDefault();
    return run(async () => {
      await createInventoryMaterialType({
        organizationId: unit.organization_id,
        ...materialTypeForm,
        user,
      });
      setMaterialTypeForm({ code: '', name: '', description: '' });
      setShowMaterialType(false);
    }, 'Tipo de Material criado.');
  };
  const saveUom = (e) => {
    e.preventDefault();
    return run(async () => {
      await createUnitOfMeasure({
        organizationId: unit.organization_id,
        ...uomForm,
        user,
      });
      setUomForm({ code: '', label: '', description: '' });
      setShowUom(false);
    }, 'Unidade de medida criada.');
  };
  const saveGroup = (e) => {
    e.preventDefault();
    return run(async () => {
      await createInventoryGroup({
        organizationId: unit.organization_id,
        materialTypeId: groupForm.material_type_id,
        code: groupForm.code,
        name: groupForm.name,
        description: groupForm.description,
        user,
      });
      setGroupForm({ material_type_id: '', code: '', name: '', description: '' });
      setShowGroup(false);
    }, 'Grupo de produtos criado.');
  };
  const saveSubgroup = (e) => {
    e.preventDefault();
    return run(async () => {
      await createInventorySubgroup({
        organizationId: unit.organization_id,
        groupId: subgroupForm.group_id,
        code: subgroupForm.code,
        name: subgroupForm.name,
        description: subgroupForm.description,
        user,
      });
      setSubgroupForm({ group_id: '', code: '', name: '', description: '' });
      setShowSubgroup(false);
    }, 'Subgrupo de produtos criado.');
  };
  const saveClassification = (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    return run(async () => {
      await classifyInventoryProduct({
        product: selectedProduct,
        groupId: classification.group_id,
        subgroupId: classification.subgroup_id,
        reason: classification.reason,
        user,
      });
      setClassification({ product_id: '', group_id: '', subgroup_id: '', reason: '' });
      setShowClassification(false);
    }, 'Produto classificado com histórico preservado.');
  };
  const toggleMasterStatus = (entity, entityName) =>
    run(
      async () =>
        setMasterDataStatus({
          entity,
          entityName,
          status: entity.status === 'active' ? 'inactive' : 'active',
          user,
        }),
      entity.status === 'active' ? 'Cadastro inativado.' : 'Cadastro reativado.',
    );
  const toggleStatus = (entity) =>
    run(
      async () =>
        setTaxonomyStatus({
          entity,
          status: entity.status === 'active' ? 'inactive' : 'active',
          user,
        }),
      entity.status === 'active' ? 'Classificação inativada.' : 'Classificação reativada.',
    );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
              Cadastros mestres
            </p>
            <h2 className="mt-1 font-heading text-lg font-semibold">
              Tipo de Material e Unidade de Medida
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              A hierarquia de novos itens passa a ser Tipo de Material → Grupo → Subgrupo → Item.
              Cadastros legados sem tipo continuam operáveis e podem ser saneados progressivamente.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setShowMaterialType((value) => !value)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Novo tipo
              </Button>
              <Button variant="outline" onClick={() => setShowUom((value) => !value)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Nova unidade
              </Button>
            </div>
          )}
        </div>

        {showMaterialType && canManage && (
          <form
            onSubmit={saveMaterialType}
            className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-[160px_1fr_1.4fr_auto]"
          >
            <input
              required
              value={materialTypeForm.code}
              onChange={(e) => setMaterialTypeForm({ ...materialTypeForm, code: e.target.value })}
              placeholder="Código"
              className="input"
            />
            <input
              required
              value={materialTypeForm.name}
              onChange={(e) => setMaterialTypeForm({ ...materialTypeForm, name: e.target.value })}
              placeholder="Tipo de Material"
              className="input"
            />
            <input
              value={materialTypeForm.description}
              onChange={(e) =>
                setMaterialTypeForm({ ...materialTypeForm, description: e.target.value })
              }
              placeholder="Descrição / critério"
              className="input"
            />
            <Button disabled={busy}>Criar tipo</Button>
          </form>
        )}

        {showUom && canManage && (
          <form
            onSubmit={saveUom}
            className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-[140px_1fr_1.4fr_auto]"
          >
            <input
              required
              value={uomForm.code}
              onChange={(e) => setUomForm({ ...uomForm, code: e.target.value })}
              placeholder="UN, CX, FR..."
              className="input"
            />
            <input
              required
              value={uomForm.label}
              onChange={(e) => setUomForm({ ...uomForm, label: e.target.value })}
              placeholder="Descrição"
              className="input"
            />
            <input
              value={uomForm.description}
              onChange={(e) => setUomForm({ ...uomForm, description: e.target.value })}
              placeholder="Observação"
              className="input"
            />
            <Button disabled={busy}>Criar unidade</Button>
          </form>
        )}

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Tipos de Material
            </p>
            <div className="space-y-2">
              {materialTypes.length ? (
                [...materialTypes].sort(sortByName).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.code}
                        {item.description ? ' • ' + item.description : ''}
                        {item.status === 'inactive' ? ' • inativo' : ''}
                      </p>
                    </div>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => toggleMasterStatus(item, 'InventoryMaterialType')}
                      >
                        {item.status === 'active' ? 'Inativar' : 'Reativar'}
                      </Button>
                    )}
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  Nenhum Tipo de Material cadastrado.
                </div>
              )}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Unidades de Medida
            </p>
            <div className="space-y-2">
              {uoms.length ? (
                [...uoms].sort(sortByName).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {item.code} — {item.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.description || ''}
                        {item.status === 'inactive' ? ' • inativo' : ''}
                      </p>
                    </div>
                    {canManage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => toggleMasterStatus(item, 'UnitOfMeasure')}
                      >
                        {item.status === 'active' ? 'Inativar' : 'Reativar'}
                      </Button>
                    )}
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  Nenhuma unidade de medida cadastrada.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <FolderTree className="h-5 w-5 text-primary" />
              <h2 className="font-heading text-lg font-semibold">Grupos e Subgrupos</h2>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Taxonomia obrigatória do catálogo. O Grupo representa a natureza principal do item e o
              Subgrupo refina sua característica. Alterações preservam o código do produto e geram
              histórico de reclassificação.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setShowGroup((v) => !v)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Novo grupo
              </Button>
              <Button variant="outline" onClick={() => setShowSubgroup((v) => !v)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Novo subgrupo
              </Button>
            </div>
          )}
        </div>
        {error && (
          <div className="mt-4 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </div>
        )}
        {showGroup && canManage && (
          <form
            onSubmit={saveGroup}
            className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-[1fr_160px_1fr_1.3fr_auto]"
          >
            <select
              required
              value={groupForm.material_type_id}
              onChange={(e) => setGroupForm({ ...groupForm, material_type_id: e.target.value })}
              className="input"
            >
              <option value="">Tipo de Material</option>
              {activeMaterialTypes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <input
              required
              value={groupForm.code}
              onChange={(e) => setGroupForm({ ...groupForm, code: e.target.value })}
              placeholder="Código"
              className="input"
            />
            <input
              required
              value={groupForm.name}
              onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
              placeholder="Nome do grupo"
              className="input"
            />
            <input
              value={groupForm.description}
              onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })}
              placeholder="Descrição / critério"
              className="input"
            />
            <Button disabled={busy}>Criar grupo</Button>
          </form>
        )}
        {showSubgroup && canManage && (
          <form
            onSubmit={saveSubgroup}
            className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-[1fr_160px_1fr_1.2fr_auto]"
          >
            <select
              required
              value={subgroupForm.group_id}
              onChange={(e) => setSubgroupForm({ ...subgroupForm, group_id: e.target.value })}
              className="input"
            >
              <option value="">Grupo</option>
              {activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <input
              required
              value={subgroupForm.code}
              onChange={(e) => setSubgroupForm({ ...subgroupForm, code: e.target.value })}
              placeholder="Código"
              className="input"
            />
            <input
              required
              value={subgroupForm.name}
              onChange={(e) => setSubgroupForm({ ...subgroupForm, name: e.target.value })}
              placeholder="Nome do subgrupo"
              className="input"
            />
            <input
              value={subgroupForm.description}
              onChange={(e) => setSubgroupForm({ ...subgroupForm, description: e.target.value })}
              placeholder="Descrição / critério"
              className="input"
            />
            <Button disabled={busy}>Criar subgrupo</Button>
          </form>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {groups.sort(sortByName).map((group) => {
          const children = subgroups.filter((s) => s.group_id === group.id).sort(sortByName);
          const productCount = products.filter((p) => p.group_id === group.id).length;
          return (
            <div
              key={group.id}
              className={`rounded-xl border bg-card p-5 ${group.status === 'inactive' ? 'opacity-60' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
                    {group.code}
                  </p>
                  <h3 className="mt-1 font-heading text-lg font-semibold">{group.name}</h3>
                  <p className="mt-1 text-xs font-medium text-primary">
                    {materialTypeName(group.material_type_id)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {productCount} produto(s) classificado(s)
                    {group.description ? ` • ${group.description}` : ''}
                  </p>
                </div>
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleStatus(group)}
                    disabled={busy}
                  >
                    {group.status === 'active' ? 'Inativar' : 'Reativar'}
                  </Button>
                )}
              </div>
              <div className="mt-4 space-y-2">
                {children.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                    Nenhum subgrupo cadastrado.
                  </div>
                ) : (
                  children.map((sub) => (
                    <div
                      key={sub.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${sub.status === 'inactive' ? 'opacity-60' : ''}`}
                    >
                      <div>
                        <p className="text-sm font-medium">{sub.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {sub.code} • {products.filter((p) => p.subgroup_id === sub.id).length}{' '}
                          produto(s)
                        </p>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => toggleStatus(sub)}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          {sub.status === 'active' ? 'Inativar' : 'Reativar'}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
              Saneamento cadastral
            </p>
            <h2 className="mt-1 font-heading text-lg font-semibold">Classificação e DE/PARA</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Itens legados podem ser classificados ou reclassificados sem perder código e
              histórico. Produtos já classificados exigem motivo quando houver mudança de Grupo →
              Subgrupo.
            </p>
          </div>
          {canManage && products.length > 0 && (
            <Button onClick={() => setShowClassification((v) => !v)}>
              <RefreshCw className="mr-1.5 h-4 w-4" />
              Classificar / reclassificar
            </Button>
          )}
        </div>
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {pendingProducts.length === 0 ? (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground md:col-span-2">
              Nenhum produto pendente de classificação.
            </div>
          ) : (
            pendingProducts.slice(0, 30).map((p) => (
              <div key={p.id} className="rounded-lg border p-3">
                <p className="font-medium">
                  {p.code} — {p.description}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Atual: {groupName(p.group_id)} → {subgroupName(p.subgroup_id)} • status{' '}
                  {p.classification_status || 'pendente'}
                </p>
              </div>
            ))
          )}
        </div>
        {showClassification && canManage && (
          <form
            onSubmit={saveClassification}
            className="mt-5 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-2 lg:grid-cols-4"
          >
            <select
              required
              value={classification.product_id}
              onChange={(e) => {
                const p = products.find((x) => x.id === e.target.value);
                setClassification({
                  ...classification,
                  product_id: e.target.value,
                  group_id: p?.group_id || '',
                  subgroup_id: p?.subgroup_id || '',
                  reason: '',
                });
              }}
              className="input"
            >
              <option value="">Produto</option>
              {products
                .filter((p) => p.status === 'active')
                .sort(sortByDescription)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.description}
                  </option>
                ))}
            </select>
            <select
              required
              value={classification.group_id}
              onChange={(e) =>
                setClassification({ ...classification, group_id: e.target.value, subgroup_id: '' })
              }
              className="input"
            >
              <option value="">Grupo</option>
              {activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              required
              value={classification.subgroup_id}
              onChange={(e) =>
                setClassification({ ...classification, subgroup_id: e.target.value })
              }
              className="input"
            >
              <option value="">Subgrupo</option>
              {selectedSubgroups.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              value={classification.reason}
              onChange={(e) => setClassification({ ...classification, reason: e.target.value })}
              placeholder="Motivo / DE-PARA"
              className="input"
            />
            <div className="flex justify-end lg:col-span-4">
              <Button
                disabled={
                  busy ||
                  !classification.product_id ||
                  !classification.group_id ||
                  !classification.subgroup_id
                }
              >
                Salvar classificação
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function sortByName(a, b) {
  return String(a.name || a.description || '').localeCompare(
    String(b.name || b.description || ''),
    'pt-BR',
  );
}
function sortByDescription(a, b) {
  return String(a.description || a.name || '').localeCompare(
    String(b.description || b.name || ''),
    'pt-BR',
  );
}
