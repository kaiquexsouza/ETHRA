import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import BackButton from '@/components/common/BackButton';
import { Button } from '@/components/ui/button';
import PurchaseItemsEditor from '@/components/purchases/PurchaseItemsEditor';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  createProcessRequest,
  createUnitOfMeasure,
  loadNewProcessContext,
  resolveInitialProcessForm,
  resolveProcessApproval,
  resolveRoutingTargets,
} from '@/modules/processes/services/processService';

export default function NewProcess() {
  const navigate = useNavigate();
  const activeUnit = useActiveUnit();
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get('type');
  const initialProcessType = requestedType === 'contracting' ? 'contracting' : 'purchase';
  const [units, setUnits] = useState([]);
  const [deps, setDeps] = useState([]);
  const [users, setUsers] = useState([]);
  const [positions, setPositions] = useState([]);
  const [routingRules, setRoutingRules] = useState([]);
  const [uoms, setUoms] = useState([]);
  const [governance, setGovernance] = useState({
    partnerships: [],
    plans: [],
    goals: [],
    funding: [],
    amendments: [],
  });
  const [requestItems, setRequestItems] = useState([]);
  const [pendingItem, setPendingItem] = useState(null);
  const [user, setUser] = useState(null);
  const [saving, setSaving] = useState(false);
  const [commandId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    process_type: initialProcessType,
    unit_id: '',
    requester_department_id: '',
    target_department_id: '',
    partnership_id: '',
    work_plan_id: '',
    goal_id: '',
    funding_source_id: '',
    parliamentary_amendment_id: '',
    funding_destination_confirmed: false,
    funding_destination_note: '',
    subject: '',
    description: '',
    priority: 'normal',
  });

  useEffect(() => {
    loadNewProcessContext()
      .then(
        ({
          units: u,
          departments: d,
          users: allUsers,
          positions: allPositions,
          routingRules: rules,
          uoms: measures,
          governance: gov,
          user: me,
        }) => {
          setUnits(u);
          setDeps(d);
          setUsers(allUsers);
          setPositions(allPositions);
          setRoutingRules(rules);
          setUoms(measures);
          setGovernance(gov);
          setUser(me);
          const initial = resolveInitialProcessForm({
            units: u,
            departments: d,
            routingRules: rules,
            user: me,
            preferredUnitId: activeUnit.unitId,
          });
          const targetForRequestedType =
            resolveRoutingTargets({
              processType: initialProcessType,
              routingRules: rules,
              departments: d,
            })[0] || null;
          setForm((f) => ({
            ...f,
            process_type: initialProcessType,
            unit_id: initial.preferredUnit,
            requester_department_id: initial.requesterDepartmentId,
            target_department_id: targetForRequestedType?.id || initial.targetId,
          }));
        },
      )
      .catch(() => setError('Não foi possível carregar os dados necessários.'));
  }, []);

  const requesterDepartment = useMemo(
    () => deps.find((d) => d.id === form.requester_department_id),
    [deps, form.requester_department_id],
  );
  const targetDepartment = useMemo(
    () => deps.find((d) => d.id === form.target_department_id),
    [deps, form.target_department_id],
  );
  const approval = useMemo(
    () => resolveProcessApproval({ requesterDepartment, departments: deps, positions, users }),
    [requesterDepartment, positions, deps, users],
  );
  const approvalRequired = Boolean(approval.required);
  // The requester usually cannot read other users' records. A position holder or a
  // department approver id is enough to know the server will route to someone.
  const approverLinked = Boolean(
    approval.user ||
      approval.position?.holder_user_id ||
      requesterDepartment?.approval_user_id ||
      requesterDepartment?.coordinator_user_id,
  );

  const relevantTargets = useMemo(
    () =>
      resolveRoutingTargets({ processType: form.process_type, routingRules, departments: deps }),
    [deps, form.process_type, routingRules],
  );
  const governancePlans = useMemo(
    () =>
      governance.plans.filter(
        (x) => !form.partnership_id || x.partnership_id === form.partnership_id,
      ),
    [governance.plans, form.partnership_id],
  );
  const governanceGoals = useMemo(
    () =>
      governance.goals.filter((x) => !form.work_plan_id || x.work_plan_id === form.work_plan_id),
    [governance.goals, form.work_plan_id],
  );
  const governanceFunding = useMemo(
    () =>
      governance.funding.filter(
        (x) => !form.partnership_id || x.partnership_id === form.partnership_id,
      ),
    [governance.funding, form.partnership_id],
  );
  const selectedFunding = useMemo(
    () => governance.funding.find((x) => x.id === form.funding_source_id) || null,
    [governance.funding, form.funding_source_id],
  );
  const selectedAmendment = useMemo(
    () =>
      governance.amendments.find(
        (x) =>
          x.id === form.parliamentary_amendment_id ||
          x.id === selectedFunding?.parliamentary_amendment_id,
      ) || null,
    [governance.amendments, form.parliamentary_amendment_id, selectedFunding],
  );

  const setProcessType = (type) => {
    const target = resolveRoutingTargets({ processType: type, routingRules, departments: deps })[0];
    setForm((f) => ({ ...f, process_type: type, target_department_id: target?.id || '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!user) return;
    if (!requesterDepartment) {
      setError('Selecione o setor solicitante.');
      return;
    }
    if (!targetDepartment) {
      setError('Selecione o setor de destino.');
      return;
    }
    if (selectedAmendment && !form.funding_destination_confirmed) {
      setError(
        'Confirme que a despesa é compatível com a finalidade da emenda antes de abrir o processo.',
      );
      return;
    }
    // An item typed in the editor but not yet added is part of what the requester meant.
    const itemsToSend =
      form.process_type === 'purchase' && pendingItem
        ? [
            ...requestItems,
            { id: `local-${Date.now()}`, sequence: requestItems.length + 1, ...pendingItem },
          ]
        : requestItems;
    if (form.process_type === 'purchase' && itemsToSend.length === 0) {
      setError(
        'Inclua pelo menos um item na solicitação de compra antes de enviar para liberação.',
      );
      return;
    }

    setSaving(true);
    setError('');
    try {
      const { process: created } = await createProcessRequest({
        form,
        requestItems: itemsToSend,
        commandId,
      });
      navigate(`/protocolos/${created.id}`);
    } catch (err) {
      setError(err.message || 'Não foi possível criar o processo.');
    } finally {
      setSaving(false);
    }
  };

  const regularUserLocked = Boolean(user && user.role !== 'admin' && user.department_id);
  const addLocalItem = async (payload) =>
    setRequestItems((items) => [
      ...items,
      { id: `local-${Date.now()}-${Math.random()}`, sequence: items.length + 1, ...payload },
    ]);
  const updateLocalItem = async (item, payload) =>
    setRequestItems((items) =>
      items.map((x, index) => (x.id === item.id ? { ...x, ...payload, sequence: index + 1 } : x)),
    );
  const removeLocalItem = async (item) =>
    setRequestItems((items) =>
      items.filter((x) => x.id !== item.id).map((x, index) => ({ ...x, sequence: index + 1 })),
    );
  const addUom = async ({ code, label }) => {
    const existing = uoms.find((u) => u.code?.toUpperCase() === code.toUpperCase());
    if (existing) return existing;
    const organizationId =
      requesterDepartment?.organization_id ||
      units.find((x) => x.id === form.unit_id)?.organization_id ||
      user?.organization_id;
    const created = await createUnitOfMeasure({ organizationId, code, label, user });
    setUoms((list) => [...list, created]);
    return created;
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Novo protocolo"
        title="Abrir solicitação"
        description="A solicitação nasce no setor de origem, respeita a chefia imediata prevista no organograma da organização e só então é encaminhada ao setor responsável."
      />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <form
        onSubmit={submit}
        className="grid gap-5 rounded-xl border bg-card p-5 sm:p-6 md:grid-cols-2"
      >
        <div className="md:col-span-2">
          <p className="mb-2 text-sm font-medium">Tipo de processo</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setProcessType('purchase')}
              className={`rounded-xl border p-5 text-left transition ${form.process_type === 'purchase' ? 'border-[#189bd2]/35 bg-[#189bd2]/5 shadow-sm' : 'hover:bg-muted/30'}`}
            >
              <strong>Compra</strong>
              <p className="mt-1 text-sm text-muted-foreground">
                Aquisição de produtos, materiais ou bens.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setProcessType('contracting')}
              className={`rounded-xl border p-5 text-left transition ${form.process_type === 'contracting' ? 'border-[#45ad7d]/35 bg-[#45ad7d]/5 shadow-sm' : 'hover:bg-muted/30'}`}
            >
              <strong>Contratação</strong>
              <p className="mt-1 text-sm text-muted-foreground">
                Contratação de serviços e formalização contratual.
              </p>
            </button>
          </div>
        </div>

        <label className="text-sm font-medium">
          Unidade
          <select
            required
            value={form.unit_id}
            onChange={(e) => setForm({ ...form, unit_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Selecione</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} — {u.name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium">
          Setor solicitante
          <select
            required
            disabled={regularUserLocked}
            value={form.requester_department_id}
            onChange={(e) => setForm({ ...form, requester_department_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal disabled:opacity-70"
          >
            <option value="">Selecione</option>
            {deps.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {regularUserLocked && (
            <span className="mt-1.5 block text-xs text-muted-foreground">
              Definido pelo cadastro do usuário.
            </span>
          )}
        </label>

        <label className="text-sm font-medium md:col-span-2">
          Encaminhar para
          <select
            required
            value={form.target_department_id}
            onChange={(e) => setForm({ ...form, target_department_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Selecione o setor responsável</option>
            {relevantTargets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <span className="mt-1.5 block text-xs text-muted-foreground">
            Este será o destino após a liberação hierárquica do setor solicitante.
          </span>
        </label>

        <div className="md:col-span-2 rounded-xl border bg-muted/25 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-sm">
              <ShieldCheck className="h-4 w-4 text-[#45ad7d]" />
              <span className="font-semibold">Fluxo de liberação</span>
            </div>
            <div className="hidden h-px flex-1 bg-border sm:block" />
            <p className="text-xs text-muted-foreground">
              Toda ação gera movimentação + assinatura eletrônica com data e hora.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <Step ok={Boolean(requesterDepartment)}>
              {requesterDepartment?.name || 'Setor solicitante'}
            </Step>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <Step ok={!approvalRequired || approverLinked}>
              Liberação hierárquica: {approvalRequired ? approval.label : 'Não exigida'}
              {approvalRequired && !approverLinked
                ? ' • nenhum titular vinculado (somente administração poderá liberar)'
                : ''}
            </Step>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <Step ok={Boolean(targetDepartment)}>
              {targetDepartment?.name || 'Setor de destino'}
            </Step>
          </div>
        </div>

        <div className="md:col-span-2 rounded-xl border bg-card p-4">
          <div className="mb-3">
            <p className="text-sm font-semibold">Vínculo de governança e recurso</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Opcional na abertura. Quando informado, o processo já nasce ligado à parceria pública,
              plano de trabalho, meta e fonte de recurso para facilitar execução, prestação de
              contas e transparência.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs font-medium">
              Parceria / instrumento
              <select
                value={form.partnership_id}
                onChange={(e) =>
                  setForm({
                    ...form,
                    partnership_id: e.target.value,
                    work_plan_id: '',
                    goal_id: '',
                    funding_source_id: '',
                    parliamentary_amendment_id: '',
                    funding_destination_confirmed: false,
                    funding_destination_note: '',
                  })
                }
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm font-normal"
              >
                <option value="">Não vincular agora</option>
                {governance.partnerships.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legal_regime} • {p.instrument_number} — {p.subject}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Plano de trabalho
              <select
                value={form.work_plan_id}
                disabled={!form.partnership_id}
                onChange={(e) => setForm({ ...form, work_plan_id: e.target.value, goal_id: '' })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm font-normal disabled:opacity-60"
              >
                <option value="">Não definido</option>
                {governancePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Meta vinculada
              <select
                value={form.goal_id}
                disabled={!form.work_plan_id}
                onChange={(e) => setForm({ ...form, goal_id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm font-normal disabled:opacity-60"
              >
                <option value="">Não definida</option>
                {governanceGoals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} — {g.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Fonte de recurso
              <select
                value={form.funding_source_id}
                onChange={(e) => {
                  const funding = governance.funding.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    funding_source_id: e.target.value,
                    parliamentary_amendment_id: funding?.parliamentary_amendment_id || '',
                    funding_destination_confirmed: false,
                    funding_destination_note: '',
                  });
                }}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm font-normal disabled:opacity-60"
              >
                <option value="">Não definida</option>
                {governanceFunding.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {selectedAmendment && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold">
                Recurso vinculado à emenda {selectedAmendment.code}
              </p>
              <p className="mt-1 text-sm leading-6 text-amber-950">
                <strong>Destinação:</strong> {selectedAmendment.purpose}
              </p>
              {selectedAmendment.purpose_details && (
                <p className="mt-1 text-xs leading-5 text-amber-900">
                  {selectedAmendment.purpose_details}
                </p>
              )}
              <label className="mt-3 flex items-start gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.funding_destination_confirmed}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      funding_destination_confirmed: e.target.checked,
                    })
                  }
                />
                Confirmo que esta solicitação é compatível com a finalidade específica da emenda.
              </label>
              <label className="mt-3 block text-xs font-medium">
                Justificativa do vínculo
                <textarea
                  rows={2}
                  value={form.funding_destination_note}
                  onChange={(e) => setForm({ ...form, funding_destination_note: e.target.value })}
                  placeholder="Explique brevemente como a despesa atende à destinação."
                  className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 text-sm font-normal"
                />
              </label>
            </div>
          )}
        </div>

        <label className="text-sm font-medium md:col-span-2">
          Assunto
          <input
            required
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            placeholder="Ex.: Aquisição de computadores para o setor administrativo"
          />
        </label>

        <label className="text-sm font-medium md:col-span-2">
          Descrição da necessidade
          <textarea
            required
            rows={6}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            placeholder="Descreva de forma clara o que é necessário e a justificativa."
          />
        </label>

        {form.process_type === 'purchase' && (
          <div className="md:col-span-2">
            <PurchaseItemsEditor
              items={requestItems}
              unitOptions={uoms}
              editable
              busy={saving}
              title="Itens da solicitação"
              description="O próprio setor solicitante deve informar aqui todos os itens, quantidades e unidades. Quando o processo chegar ao Compras, esta lista já estará pronta para receber apenas os valores das cotações."
              onAdd={addLocalItem}
              onUpdate={updateLocalItem}
              onRemove={removeLocalItem}
              onAddUnit={addUom}
              onDraftChange={setPendingItem}
            />
          </div>
        )}

        <label className="text-sm font-medium">
          Prioridade
          <select
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="normal">Normal</option>
            <option value="urgent">Urgente</option>
          </select>
        </label>

        <div className="flex items-end justify-end gap-2">
          <BackButton fallback="/protocolos" label="Cancelar" />
          <Button disabled={saving}>
            {saving ? 'Criando...' : 'Criar e enviar para liberação'}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Step({ children, ok }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${ok ? 'border-[#45ad7d]/25 bg-[#45ad7d]/5 text-foreground' : 'bg-muted text-muted-foreground'}`}
    >
      {ok && <CheckCircle2 className="h-3.5 w-3.5 text-[#45ad7d]" />}
      {children}
    </span>
  );
}
