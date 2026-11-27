import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { Link } from 'react-router-dom';
import TaskAction from '@/components/common/TaskAction';
import { useEffect, useMemo, useState } from 'react';
import {
  createAccountabilityCycle,
  createFundingSource,
  createPartnership,
  createWorkPlan,
  createWorkPlanGoal,
  loadGovernanceData,
} from '@/modules/governance/services/governanceService';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Building2, ClipboardCheck, Landmark, RefreshCw, Target } from 'lucide-react';

const inputClass = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const fmtDate = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR') : '—');
const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function Governance() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const canManage = effectiveIsAdmin || hasPermission('accountability.manage');
  const [tab, setTab] = useState('partnerships');
  const [data, setData] = useState({
    partnerships: [],
    plans: [],
    goals: [],
    cycles: [],
    funding: [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [part, setPart] = useState({
    legal_regime: 'OSC',
    instrument_type: 'collaboration_term',
    instrument_number: '',
    supervising_body: 'Secretaria de Estado da Saúde de Goiás',
    subject: '',
    start_date: '',
    end_date: '',
    total_value: '',
  });
  const [plan, setPlan] = useState({
    partnership_id: '',
    code: '',
    title: '',
    version: '1',
    start_date: '',
    end_date: '',
    approved_value: '',
  });
  const [goal, setGoal] = useState({
    work_plan_id: '',
    code: '',
    title: '',
    indicator: '',
    target_value: '',
    unit_measure: '',
    periodicity: 'monthly',
  });
  const [cycle, setCycle] = useState({
    partnership_id: '',
    work_plan_id: '',
    competence: '',
    period_start: '',
    period_end: '',
    due_date: '',
  });
  const [fund, setFund] = useState({
    partnership_id: '',
    code: '',
    name: '',
    source_type: 'state',
    reference: '',
    approved_value: '',
  });

  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setData(await loadGovernanceData({ organizationId, unitId: activeUnit.unitId }));
    } catch (e) {
      setError(e.message || 'Não foi possível carregar a governança.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const organizationId =
    activeUnit.units.find((unit) => unit.id === activeUnit.unitId)?.organization_id || '';
  const pName = (id) => {
    const p = data.partnerships.find((x) => x.id === id);
    return p ? `${p.instrument_number} — ${p.subject}` : '—';
  };
  const planName = (id) => {
    const p = data.plans.find((x) => x.id === id);
    return p ? `${p.code} — ${p.title}` : '—';
  };
  const stats = useMemo(
    () => ({
      p: data.partnerships.filter((x) => x.status === 'active').length,
      g: data.goals.filter((x) => x.status === 'active').length,
      c: data.cycles.filter((x) => !['approved'].includes(x.status)).length,
      f: data.funding
        .filter((x) => x.status === 'active')
        .reduce((s, x) => s + Number(x.approved_value || 0), 0),
    }),
    [data],
  );

  const run = async (fn) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!canManage)
        throw new Error(
          'Seu perfil possui acesso de consulta, mas não pode alterar a governança da parceria.',
        );
      if (!organizationId) throw new Error('Organização do usuário não configurada.');
      await fn();
      setNotice('Registro salvo com sucesso.');
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  };
  const savePart = (e) => {
    e.preventDefault();
    run(async () => {
      await createPartnership({
        organizationId,
        payload: {
          unit_id: activeUnit.unitId,
          ...part,
          total_value: Number(part.total_value || 0),
          transparency_required: true,
          tcehub_required: true,
          sgh_required: part.legal_regime === 'OSS',
          notes: '',
        },
        user,
      });
      setPart({
        ...part,
        instrument_number: '',
        subject: '',
        start_date: '',
        end_date: '',
        total_value: '',
      });
    });
  };
  const savePlan = (e) => {
    e.preventDefault();
    run(async () => {
      await createWorkPlan({
        organizationId,
        payload: {
          unit_id: activeUnit.unitId,
          ...plan,
          approved_value: Number(plan.approved_value || 0),
          notes: '',
        },
        user,
      });
      setPlan({ ...plan, code: '', title: '', start_date: '', end_date: '', approved_value: '' });
    });
  };
  const saveGoal = (e) => {
    e.preventDefault();
    run(async () => {
      await createWorkPlanGoal({
        organizationId,
        payload: {
          unit_id: activeUnit.unitId,
          ...goal,
          target_value: Number(goal.target_value || 0),
          notes: '',
        },
        user,
      });
      setGoal({ ...goal, code: '', title: '', indicator: '', target_value: '', unit_measure: '' });
    });
  };
  const saveCycle = (e) => {
    e.preventDefault();
    run(async () => {
      await createAccountabilityCycle({
        organizationId,
        payload: { unit_id: activeUnit.unitId, ...cycle, notes: '' },
        user,
      });
      setCycle({ ...cycle, competence: '', period_start: '', period_end: '', due_date: '' });
    });
  };
  const saveFund = (e) => {
    e.preventDefault();
    run(async () => {
      await createFundingSource({
        organizationId,
        payload: {
          unit_id: activeUnit.unitId,
          ...fund,
          approved_value: Number(fund.approved_value || 0),
          notes: '',
        },
        user,
      });
      setFund({ ...fund, code: '', name: '', reference: '', approved_value: '' });
    });
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Governança pública"
        title="Parcerias, metas e prestação de contas"
        description="O ETHRA passa a ligar a operação ao instrumento jurídico, plano de trabalho, meta e fonte do recurso. OSC e OSS são tratados como regimes distintos."
        action={
          <Button variant="outline" onClick={load} disabled={busy}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ActiveUnitSummary />
        <Link to="/relatorios" className="text-sm font-medium text-primary">
          Consultar execução financeira e produção →
        </Link>
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {!canManage && (
        <div className="mb-4 rounded-xl border bg-muted/25 p-3 text-sm text-muted-foreground">
          Modo consulta: alterações exigem a permissão{' '}
          <strong>Gerenciar parcerias, planos, metas e prestação de contas</strong>.
        </div>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Building2} label="Parcerias ativas" value={stats.p} />
        <Stat icon={Target} label="Metas ativas" value={stats.g} />
        <Stat icon={ClipboardCheck} label="Prestações em aberto" value={stats.c} />
        <Stat icon={Landmark} label="Fontes cadastradas" value={money(stats.f)} />
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        {[
          ['partnerships', 'Parcerias'],
          ['plans', 'Planos & metas'],
          ['cycles', 'Prestação de contas'],
          ['funding', 'Fontes de recurso'],
        ].map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={tab === k ? 'default' : 'outline'}
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
          >
            {l}
          </Button>
        ))}
      </div>

      {tab === 'partnerships' && (
        <div className="space-y-5">
          <TaskAction
            title="Cadastrar parceria"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form onSubmit={savePart} className="grid gap-3">
              <Select
                label="Regime"
                value={part.legal_regime}
                onChange={(v) => setPart({ ...part, legal_regime: v })}
                options={[
                  ['OSC', 'OSC'],
                  ['OSS', 'OSS'],
                  ['other', 'Outro'],
                ]}
              />
              <Select
                label="Instrumento"
                value={part.instrument_type}
                onChange={(v) => setPart({ ...part, instrument_type: v })}
                options={[
                  ['collaboration_term', 'Termo de colaboração'],
                  ['promotion_term', 'Termo de fomento'],
                  ['management_contract', 'Contrato de gestão'],
                  ['agreement', 'Convênio'],
                  ['other', 'Outro'],
                ]}
              />
              <Field label="Número">
                <Input
                  required
                  value={part.instrument_number}
                  onChange={(e) => setPart({ ...part, instrument_number: e.target.value })}
                />
              </Field>
              <Field label="Objeto">
                <Input
                  required
                  value={part.subject}
                  onChange={(e) => setPart({ ...part, subject: e.target.value })}
                />
              </Field>
              <Field label="Órgão supervisor">
                <Input
                  value={part.supervising_body}
                  onChange={(e) => setPart({ ...part, supervising_body: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Início">
                  <Input
                    type="date"
                    required
                    value={part.start_date}
                    onChange={(e) => setPart({ ...part, start_date: e.target.value })}
                  />
                </Field>
                <Field label="Fim">
                  <Input
                    type="date"
                    required
                    value={part.end_date}
                    onChange={(e) => setPart({ ...part, end_date: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Valor">
                <Input
                  type="number"
                  step="0.01"
                  value={part.total_value}
                  onChange={(e) => setPart({ ...part, total_value: e.target.value })}
                />
              </Field>
              <Button disabled={busy}>Salvar parceria</Button>
            </form>
          </TaskAction>
          <Card title="Parcerias cadastradas">
            {data.partnerships.length ? (
              data.partnerships.map((p) => (
                <Row
                  key={p.id}
                  title={`${p.legal_regime} • ${p.instrument_number}`}
                  subtitle={p.subject}
                  meta={`${fmtDate(p.start_date)} → ${fmtDate(p.end_date)} • ${money(p.total_value)}`}
                  badge={p.status}
                />
              ))
            ) : (
              <Empty />
            )}
          </Card>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-5">
          <TaskAction
            title="Novo plano de trabalho"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form onSubmit={savePlan} className="grid gap-3">
              <EntitySelect
                label="Parceria"
                value={plan.partnership_id}
                onChange={(v) => setPlan({ ...plan, partnership_id: v })}
                rows={data.partnerships}
                text={(x) => `${x.instrument_number} — ${x.subject}`}
              />
              <Field label="Código">
                <Input
                  required
                  value={plan.code}
                  onChange={(e) => setPlan({ ...plan, code: e.target.value })}
                />
              </Field>
              <Field label="Título">
                <Input
                  required
                  value={plan.title}
                  onChange={(e) => setPlan({ ...plan, title: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Início">
                  <Input
                    type="date"
                    required
                    value={plan.start_date}
                    onChange={(e) => setPlan({ ...plan, start_date: e.target.value })}
                  />
                </Field>
                <Field label="Fim">
                  <Input
                    type="date"
                    required
                    value={plan.end_date}
                    onChange={(e) => setPlan({ ...plan, end_date: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Valor aprovado">
                <Input
                  type="number"
                  step="0.01"
                  value={plan.approved_value}
                  onChange={(e) => setPlan({ ...plan, approved_value: e.target.value })}
                />
              </Field>
              <Button disabled={busy}>Salvar plano</Button>
            </form>
          </TaskAction>
          <TaskAction
            title="Nova meta"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form onSubmit={saveGoal} className="grid gap-3">
              <EntitySelect
                label="Plano"
                value={goal.work_plan_id}
                onChange={(v) => setGoal({ ...goal, work_plan_id: v })}
                rows={data.plans}
                text={(x) => `${x.code} — ${x.title}`}
              />
              <Field label="Código">
                <Input
                  required
                  value={goal.code}
                  onChange={(e) => setGoal({ ...goal, code: e.target.value })}
                />
              </Field>
              <Field label="Meta">
                <Input
                  required
                  value={goal.title}
                  onChange={(e) => setGoal({ ...goal, title: e.target.value })}
                />
              </Field>
              <Field label="Indicador">
                <Input
                  required
                  value={goal.indicator}
                  onChange={(e) => setGoal({ ...goal, indicator: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Valor-meta">
                  <Input
                    type="number"
                    step="any"
                    value={goal.target_value}
                    onChange={(e) => setGoal({ ...goal, target_value: e.target.value })}
                  />
                </Field>
                <Field label="Unidade">
                  <Input
                    value={goal.unit_measure}
                    onChange={(e) => setGoal({ ...goal, unit_measure: e.target.value })}
                  />
                </Field>
              </div>
              <Button disabled={busy}>Salvar meta</Button>
            </form>
          </TaskAction>
          <div className="xl:col-span-2">
            <Card title="Planos e metas">
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  {data.plans.map((x) => (
                    <Row
                      key={x.id}
                      title={`${x.code} — ${x.title}`}
                      subtitle={pName(x.partnership_id)}
                      meta={`${fmtDate(x.start_date)} → ${fmtDate(x.end_date)}`}
                      badge={x.status}
                    />
                  ))}
                </div>
                <div>
                  {data.goals.map((x) => (
                    <Row
                      key={x.id}
                      title={`${x.code} — ${x.title}`}
                      subtitle={planName(x.work_plan_id)}
                      meta={`${x.indicator} • alvo ${x.target_value ?? '—'} ${x.unit_measure || ''}`}
                      badge={x.status}
                    />
                  ))}
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'cycles' && (
        <div className="space-y-5">
          <TaskAction
            title="Abrir competência"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form onSubmit={saveCycle} className="grid gap-3">
              <EntitySelect
                label="Parceria"
                value={cycle.partnership_id}
                onChange={(v) => setCycle({ ...cycle, partnership_id: v })}
                rows={data.partnerships}
                text={(x) => `${x.instrument_number} — ${x.subject}`}
              />
              <EntitySelect
                label="Plano de trabalho"
                value={cycle.work_plan_id}
                onChange={(v) => setCycle({ ...cycle, work_plan_id: v })}
                rows={data.plans.filter(
                  (x) => !cycle.partnership_id || x.partnership_id === cycle.partnership_id,
                )}
                text={(x) => `${x.code} — ${x.title}`}
              />
              <Field label="Competência">
                <Input
                  required
                  placeholder="09/2026"
                  value={cycle.competence}
                  onChange={(e) => setCycle({ ...cycle, competence: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Início">
                  <Input
                    type="date"
                    required
                    value={cycle.period_start}
                    onChange={(e) => setCycle({ ...cycle, period_start: e.target.value })}
                  />
                </Field>
                <Field label="Fim">
                  <Input
                    type="date"
                    required
                    value={cycle.period_end}
                    onChange={(e) => setCycle({ ...cycle, period_end: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Prazo de entrega">
                <Input
                  type="date"
                  required
                  value={cycle.due_date}
                  onChange={(e) => setCycle({ ...cycle, due_date: e.target.value })}
                />
              </Field>
              <Button disabled={busy}>Abrir prestação</Button>
            </form>
          </TaskAction>
          <Card title="Competências">
            {data.cycles.length ? (
              data.cycles.map((c) => (
                <Row
                  key={c.id}
                  title={c.competence}
                  subtitle={pName(c.partnership_id)}
                  meta={`${fmtDate(c.period_start)} → ${fmtDate(c.period_end)} • prazo ${fmtDate(c.due_date)}`}
                  badge={c.status}
                />
              ))
            ) : (
              <Empty />
            )}
          </Card>
        </div>
      )}

      {tab === 'funding' && (
        <div className="space-y-5">
          <TaskAction
            title="Cadastrar fonte"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form onSubmit={saveFund} className="grid gap-3">
              <EntitySelect
                label="Parceria"
                value={fund.partnership_id}
                onChange={(v) => setFund({ ...fund, partnership_id: v })}
                rows={data.partnerships}
                text={(x) => `${x.instrument_number} — ${x.subject}`}
              />
              <Field label="Código">
                <Input
                  required
                  value={fund.code}
                  onChange={(e) => setFund({ ...fund, code: e.target.value })}
                />
              </Field>
              <Field label="Nome">
                <Input
                  required
                  value={fund.name}
                  onChange={(e) => setFund({ ...fund, name: e.target.value })}
                />
              </Field>
              <Select
                label="Origem"
                value={fund.source_type}
                onChange={(v) => setFund({ ...fund, source_type: v })}
                options={[
                  ['federal', 'Federal'],
                  ['state', 'Estadual'],
                  ['municipal', 'Municipal'],
                  ['amendment', 'Emenda'],
                  ['own', 'Recursos próprios'],
                  ['other', 'Outra'],
                ]}
              />
              <Field label="Referência">
                <Input
                  value={fund.reference}
                  onChange={(e) => setFund({ ...fund, reference: e.target.value })}
                />
              </Field>
              <Field label="Valor aprovado">
                <Input
                  type="number"
                  step="0.01"
                  value={fund.approved_value}
                  onChange={(e) => setFund({ ...fund, approved_value: e.target.value })}
                />
              </Field>
              <Button disabled={busy}>Salvar fonte</Button>
            </form>
          </TaskAction>
          <Card title="Fontes de recurso">
            {data.funding.length ? (
              data.funding.map((f) => (
                <Row
                  key={f.id}
                  title={`${f.code} — ${f.name}`}
                  subtitle={pName(f.partnership_id)}
                  meta={`${f.source_type} • ${money(f.approved_value)}${f.reference ? ` • ${f.reference}` : ''}`}
                  badge={f.status}
                />
              ))
            ) : (
              <Empty />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
function Stat({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <Icon className="h-4 w-4 text-muted-foreground" />
      <p className="mt-3 text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
function Card({ title, children }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="mb-4 font-heading text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function Field({ label, children }) {
  return (
    <label className="space-y-2 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Select({ label, value, onChange, options }) {
  return (
    <Field label={label}>
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}
function EntitySelect({ label, value, onChange, rows, text }) {
  return (
    <Field label={label}>
      <select
        required
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Selecione</option>
        {rows.map((x) => (
          <option key={x.id} value={x.id}>
            {text(x)}
          </option>
        ))}
      </select>
    </Field>
  );
}
// Partnership, work plan, goal, accountability cycle and amendment statuses (schema enums).
const STATUS_LABELS = {
  planning: 'Em planejamento',
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  closed: 'Encerrado',
  draft: 'Rascunho',
  approved: 'Aprovado',
  superseded: 'Substituído',
  completed: 'Concluído',
  preparation: 'Em preparação',
  review: 'Em revisão',
  submitted: 'Enviado',
  with_findings: 'Com ressalvas',
  rejected: 'Reprovado',
  available: 'Disponível',
  executing: 'Em execução',
  cancelled: 'Cancelado',
};
function Row({ title, subtitle, meta, badge }) {
  return (
    <div className="mb-2 rounded-lg border p-3 last:mb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {badge && <Badge variant="outline">{STATUS_LABELS[badge] || badge}</Badge>}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{meta}</p>
    </div>
  );
}
function Empty() {
  return (
    <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      Nenhum registro ainda.
    </div>
  );
}
