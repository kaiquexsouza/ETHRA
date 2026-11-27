import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import TaskAction from '@/components/common/TaskAction';
import { useEffect, useMemo, useState } from 'react';
import {
  createDataProtectionCase,
  createProcessingActivity,
  createRetentionPolicy,
  createSecurityIncident,
  loadPrivacyData,
} from '@/modules/privacy/services/privacyService';
import { useAuth } from '@/lib/AuthContext';
import ClinicalRetentionPanel from '@/modules/privacy/components/ClinicalRetentionPanel';
import ClinicalAccessAuditPanel from '@/modules/privacy/components/ClinicalAccessAuditPanel';
import IncidentResponsePanel from '@/modules/privacy/components/IncidentResponsePanel';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, Database, FileClock, RefreshCw, ShieldCheck } from 'lucide-react';

const fieldClass = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
// datetime-local fields hold local time; toISOString() alone would show UTC.
const localDateTime = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
export default function Privacy() {
  const { effectiveIsAdmin, hasPermission } = useAuth();
  const activeUnit = useActiveUnit();
  const canManage = effectiveIsAdmin || hasPermission('privacy.manage');
  const [tab, setTab] = useState('activities');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [data, setData] = useState({ activities: [], cases: [], policies: [], incidents: [] });
  const [activity, setActivity] = useState({
    name: '',
    purpose: '',
    legal_basis: '',
    legal_basis_detail: '',
    retention_period: '',
    risk_level: 'medium',
    sensitive_data: true,
    international_transfer: false,
  });
  const [privacyCase, setPrivacyCase] = useState({
    case_type: 'data_subject_request',
    title: '',
    description: '',
    risk_level: 'medium',
    contains_sensitive_data: false,
    due_date: '',
  });
  const [incident, setIncident] = useState({
    title: '',
    description: '',
    detected_at: localDateTime(),
    risk_level: 'high',
    contains_personal_data: true,
    contains_sensitive_data: true,
    affected_subjects_estimate: '',
    containment_actions: '',
  });
  const [policy, setPolicy] = useState({
    data_domain: 'clinical',
    record_type: 'Prontuário eletrônico',
    legal_basis: 'Lei 13.787/2018 e regras aplicáveis',
    retention_years: '20',
    retention_rule:
      '20 anos a partir do último registro, ressalvadas hipóteses de guarda superior/legal hold',
    disposal_method: 'Eliminação segura e auditável após validação jurídica e de retenção',
    review_date: '',
  });
  const organizationId =
    activeUnit.units.find((unit) => unit.id === activeUnit.unitId)?.organization_id || '';
  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setData(await loadPrivacyData({ organizationId }));
    } catch (e) {
      setError(e.message || 'Não foi possível carregar os registros de privacidade.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const run = async (fn) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!canManage)
        throw new Error(
          'Seu perfil possui acesso de consulta, mas não pode alterar registros de privacidade.',
        );
      if (!organizationId) throw new Error('Organização não configurada para o usuário.');
      await fn();
      setNotice('Registro salvo com rastreabilidade.');
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  };
  const saveActivity = (e) => {
    e.preventDefault();
    run(async () => {
      await createProcessingActivity({
        organizationId,
        payload: {
          unit_id: '',
          name: activity.name.trim(),
          purpose: activity.purpose.trim(),
          data_categories: activity.sensitive_data
            ? ['dados pessoais', 'dados pessoais sensíveis']
            : ['dados pessoais'],
          sensitive_data: activity.sensitive_data,
          data_subjects: [],
          legal_basis: activity.legal_basis.trim(),
          legal_basis_detail: activity.legal_basis_detail.trim(),
          controller: '',
          operators: [],
          sharing_parties: [],
          retention_period: activity.retention_period.trim(),
          security_controls: [],
          international_transfer: activity.international_transfer,
          risk_level: activity.risk_level,
          notes: '',
        },
      });
      setActivity({
        ...activity,
        name: '',
        purpose: '',
        legal_basis: '',
        legal_basis_detail: '',
        retention_period: '',
      });
    });
  };
  const saveCase = (e) => {
    e.preventDefault();
    run(async () => {
      const number = `DP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      await createDataProtectionCase({
        organizationId,
        payload: {
          unit_id: '',
          case_number: number,
          case_type: privacyCase.case_type,
          title: privacyCase.title.trim(),
          description: privacyCase.description.trim(),
          opened_at: new Date().toISOString(),
          due_date: privacyCase.due_date
            ? new Date(`${privacyCase.due_date}T23:59:59`).toISOString()
            : undefined,
          risk_level: privacyCase.risk_level,
          contains_sensitive_data: privacyCase.contains_sensitive_data,
          notes: '',
        },
      });
      setPrivacyCase({ ...privacyCase, title: '', description: '', due_date: '' });
    });
  };
  const saveIncident = (e) => {
    e.preventDefault();
    run(async () => {
      await createSecurityIncident({
        organizationId,
        payload: {
          unit_id: '',
          title: incident.title.trim(),
          description: incident.description.trim(),
          detected_at: new Date(incident.detected_at).toISOString(),
          contains_personal_data: incident.contains_personal_data,
          contains_sensitive_data: incident.contains_sensitive_data,
          affected_subjects_estimate: Number(incident.affected_subjects_estimate || 0),
          risk_level: incident.risk_level,
          containment_actions: incident.containment_actions.trim(),
        },
      });
      setIncident({
        ...incident,
        title: '',
        description: '',
        detected_at: localDateTime(),
        affected_subjects_estimate: '',
        containment_actions: '',
      });
    });
  };
  const savePolicy = (e) => {
    e.preventDefault();
    run(async () => {
      await createRetentionPolicy({
        organizationId,
        payload: {
          ...policy,
          retention_years: Number(policy.retention_years || 0),
          legal_hold_supported: true,
          notes: '',
        },
      });
      setPolicy({ ...policy, record_type: '', retention_rule: '', review_date: '' });
    });
  };
  const stats = useMemo(
    () => ({
      active: data.activities.filter((x) => x.status === 'active').length,
      risk: data.activities.filter((x) => ['high', 'critical'].includes(x.risk_level)).length,
      cases: data.cases.filter((x) => !['completed', 'closed'].includes(x.status)).length,
      incidents: data.incidents.filter((x) => x.status !== 'closed').length,
      policies: data.policies.filter((x) => x.status === 'active').length,
    }),
    [data],
  );
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Privacidade by design"
        title="LGPD & Proteção de Dados"
        description="Compliance operacional: registro de tratamentos, casos de proteção de dados, retenção e evidências. O módulo oferece controles e rastreabilidade; não representa por si só certificação de conformidade integral."
        action={
          <Button variant="outline" onClick={load} disabled={busy}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        }
      />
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
          Modo consulta: alterações exigem permissão de gestão de privacidade.
        </div>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat icon={Database} label="Tratamentos ativos" value={stats.active} />
        <Stat icon={AlertTriangle} label="Tratamentos alto/crítico" value={stats.risk} />
        <Stat icon={ShieldCheck} label="Casos abertos" value={stats.cases} />
        <Stat icon={AlertTriangle} label="Incidentes abertos" value={stats.incidents} />
        <Stat icon={FileClock} label="Políticas de retenção" value={stats.policies} />
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        {[
          ['activities', 'ROPA / Tratamentos'],
          ['cases', 'Casos / RIPD'],
          ['incidents', 'Incidentes'],
          ['retention', 'Retenção'],
          ...(canManage ? [['access', 'Acessos ao prontuário']] : []),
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
      {tab === 'activities' && (
        <div className="space-y-5">
          <TaskAction
            title="Nova atividade de tratamento"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form className="grid gap-3" onSubmit={saveActivity}>
              <Field label="Atividade">
                <Input
                  required
                  value={activity.name}
                  onChange={(e) => setActivity({ ...activity, name: e.target.value })}
                />
              </Field>
              <Field label="Finalidade">
                <Input
                  required
                  value={activity.purpose}
                  onChange={(e) => setActivity({ ...activity, purpose: e.target.value })}
                />
              </Field>
              <Field label="Hipótese / base legal">
                <Input
                  required
                  value={activity.legal_basis}
                  onChange={(e) => setActivity({ ...activity, legal_basis: e.target.value })}
                />
              </Field>
              <Field label="Detalhamento">
                <Input
                  value={activity.legal_basis_detail}
                  onChange={(e) => setActivity({ ...activity, legal_basis_detail: e.target.value })}
                />
              </Field>
              <Field label="Retenção">
                <Input
                  placeholder="Ex.: 5 anos após julgamento / 20 anos após último registro"
                  value={activity.retention_period}
                  onChange={(e) => setActivity({ ...activity, retention_period: e.target.value })}
                />
              </Field>
              <Select
                label="Risco"
                value={activity.risk_level}
                onChange={(v) => setActivity({ ...activity, risk_level: v })}
                options={['low', 'medium', 'high', 'critical']}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activity.sensitive_data}
                  onChange={(e) => setActivity({ ...activity, sensitive_data: e.target.checked })}
                />
                Envolve dados pessoais sensíveis
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activity.international_transfer}
                  onChange={(e) =>
                    setActivity({ ...activity, international_transfer: e.target.checked })
                  }
                />
                Há transferência internacional
              </label>
              <Button disabled={busy}>Salvar atividade</Button>
            </form>
          </TaskAction>
          <Card title="Registro de operações de tratamento">
            {data.activities.length ? (
              data.activities.map((a) => (
                <Row
                  key={a.id}
                  title={a.name}
                  subtitle={a.purpose}
                  meta={`${a.legal_basis} • retenção ${a.retention_period || 'não definida'}${a.sensitive_data ? ' • dado sensível' : ''}`}
                  badge={optionLabel(a.risk_level)}
                />
              ))
            ) : (
              <Empty />
            )}
          </Card>
        </div>
      )}
      {tab === 'cases' && (
        <div className="space-y-5">
          <TaskAction
            title="Abrir caso"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form className="grid gap-3" onSubmit={saveCase}>
              <Select
                label="Tipo"
                value={privacyCase.case_type}
                onChange={(v) => setPrivacyCase({ ...privacyCase, case_type: v })}
                options={[
                  ['data_subject_request', 'Direito do titular'],
                  ['impact_assessment', 'RIPD / avaliação de impacto'],
                  ['data_sharing_review', 'Revisão de compartilhamento'],
                  ['retention_review', 'Revisão de retenção'],
                ]}
              />
              <Field label="Título">
                <Input
                  required
                  value={privacyCase.title}
                  onChange={(e) => setPrivacyCase({ ...privacyCase, title: e.target.value })}
                />
              </Field>
              <Field label="Descrição">
                <textarea
                  className={`${fieldClass} min-h-24 py-2`}
                  required
                  value={privacyCase.description}
                  onChange={(e) => setPrivacyCase({ ...privacyCase, description: e.target.value })}
                />
              </Field>
              <Select
                label="Risco"
                value={privacyCase.risk_level}
                onChange={(v) => setPrivacyCase({ ...privacyCase, risk_level: v })}
                options={['low', 'medium', 'high', 'critical']}
              />
              <Field label="Prazo interno">
                <Input
                  type="date"
                  value={privacyCase.due_date}
                  onChange={(e) => setPrivacyCase({ ...privacyCase, due_date: e.target.value })}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={privacyCase.contains_sensitive_data}
                  onChange={(e) =>
                    setPrivacyCase({ ...privacyCase, contains_sensitive_data: e.target.checked })
                  }
                />
                Envolve dados sensíveis
              </label>
              <Button disabled={busy}>Abrir caso</Button>
            </form>
          </TaskAction>
          <Card title="Casos de proteção de dados">
            {data.cases.length ? (
              data.cases.map((c) => (
                <Row
                  key={c.id}
                  title={`${c.case_number} — ${c.title}`}
                  subtitle={c.description}
                  meta={`${optionLabel(c.case_type)} • aberto ${new Date(c.opened_at).toLocaleString('pt-BR')}${c.due_date ? ` • prazo ${new Date(c.due_date).toLocaleDateString('pt-BR')}` : ''}`}
                  badge={optionLabel(c.status)}
                />
              ))
            ) : (
              <Empty />
            )}
          </Card>
        </div>
      )}
      {tab === 'incidents' && (
        <div className="space-y-5">
          <TaskAction
            title="Registrar incidente"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form className="grid gap-3" onSubmit={saveIncident}>
              <Field label="Título">
                <Input
                  required
                  value={incident.title}
                  onChange={(e) => setIncident({ ...incident, title: e.target.value })}
                />
              </Field>
              <Field label="Descrição">
                <textarea
                  className={`${fieldClass} min-h-24 py-2`}
                  required
                  value={incident.description}
                  onChange={(e) => setIncident({ ...incident, description: e.target.value })}
                />
              </Field>
              <Field label="Detectado em">
                <Input
                  type="datetime-local"
                  required
                  value={incident.detected_at}
                  onChange={(e) => setIncident({ ...incident, detected_at: e.target.value })}
                />
              </Field>
              <Select
                label="Risco"
                value={incident.risk_level}
                onChange={(v) => setIncident({ ...incident, risk_level: v })}
                options={['low', 'medium', 'high', 'critical']}
              />
              <Field label="Titulares potencialmente afetados">
                <Input
                  type="number"
                  min="0"
                  value={incident.affected_subjects_estimate}
                  onChange={(e) =>
                    setIncident({ ...incident, affected_subjects_estimate: e.target.value })
                  }
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={incident.contains_personal_data}
                  onChange={(e) =>
                    setIncident({ ...incident, contains_personal_data: e.target.checked })
                  }
                />
                Envolve dados pessoais
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={incident.contains_sensitive_data}
                  onChange={(e) =>
                    setIncident({ ...incident, contains_sensitive_data: e.target.checked })
                  }
                />
                Envolve dados pessoais sensíveis
              </label>
              <Field label="Ações imediatas de contenção (se já houver)">
                <textarea
                  className={`${fieldClass} min-h-20 py-2`}
                  value={incident.containment_actions}
                  onChange={(e) =>
                    setIncident({ ...incident, containment_actions: e.target.value })
                  }
                />
              </Field>
              <Button disabled={busy}>Registrar incidente</Button>
            </form>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              O prazo de comunicação (3 dias úteis) começa a contar da detecção e é calculado pelo
              servidor. A decisão de comunicar à ANPD e aos titulares é registrada na avaliação de
              risco, depois da contenção.
            </p>
          </TaskAction>
          <IncidentResponsePanel
            organizationId={organizationId}
            incidents={data.incidents}
            canManage={canManage}
            onChanged={load}
          />
        </div>
      )}
      {tab === 'access' && canManage && (
        <ClinicalAccessAuditPanel organizationId={organizationId} />
      )}
      {tab === 'retention' && (
        <div className="space-y-5">
          <ClinicalRetentionPanel organizationId={organizationId} canManage={canManage} />
          <TaskAction
            title="Nova política de retenção"
            busy={busy}
            error={error}
            notice={notice}
            allowed={canManage}
          >
            <form className="grid gap-3" onSubmit={savePolicy}>
              <Select
                label="Domínio"
                value={policy.data_domain}
                onChange={(v) => setPolicy({ ...policy, data_domain: v })}
                options={[
                  'clinical',
                  'administrative',
                  'financial',
                  'supplier',
                  'employee',
                  'audit',
                  'other',
                ]}
              />
              <Field label="Tipo de registro">
                <Input
                  required
                  value={policy.record_type}
                  onChange={(e) => setPolicy({ ...policy, record_type: e.target.value })}
                />
              </Field>
              <Field label="Fundamento">
                <Input
                  value={policy.legal_basis}
                  onChange={(e) => setPolicy({ ...policy, legal_basis: e.target.value })}
                />
              </Field>
              <Field label="Anos">
                <Input
                  type="number"
                  min="0"
                  value={policy.retention_years}
                  onChange={(e) => setPolicy({ ...policy, retention_years: e.target.value })}
                />
              </Field>
              <Field label="Regra">
                <textarea
                  className={`${fieldClass} min-h-24 py-2`}
                  required
                  value={policy.retention_rule}
                  onChange={(e) => setPolicy({ ...policy, retention_rule: e.target.value })}
                />
              </Field>
              <Field label="Método de descarte">
                <Input
                  value={policy.disposal_method}
                  onChange={(e) => setPolicy({ ...policy, disposal_method: e.target.value })}
                />
              </Field>
              <Field label="Próxima revisão">
                <Input
                  type="date"
                  value={policy.review_date}
                  onChange={(e) => setPolicy({ ...policy, review_date: e.target.value })}
                />
              </Field>
              <Button disabled={busy}>Salvar política</Button>
            </form>
          </TaskAction>
          <Card title="Políticas vigentes">
            {data.policies.length ? (
              data.policies.map((p) => (
                <Row
                  key={p.id}
                  title={`${optionLabel(p.data_domain)} — ${p.record_type}`}
                  subtitle={p.retention_rule}
                  meta={`${p.retention_years || 0} ano(s) • ${p.legal_hold_supported ? 'legal hold suportado' : 'sem legal hold'} • ${p.disposal_method || 'descarte não definido'}`}
                  badge={optionLabel(p.status)}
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
    <div className="min-w-0 rounded-xl border bg-card p-4">
      <Icon className="h-4 w-4 text-muted-foreground" />
      <p className="mt-3 break-words text-xs leading-4 text-muted-foreground">{label}</p>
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
// Stored values stay in English (schema enums); people read Portuguese.
const OPTION_LABELS = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
  critical: 'Crítico',
  clinical: 'Clínico',
  administrative: 'Administrativo',
  financial: 'Financeiro',
  supplier: 'Fornecedores',
  employee: 'Colaboradores',
  audit: 'Auditoria',
  other: 'Outro',
  draft: 'Rascunho',
  active: 'Ativo',
  review: 'Em revisão',
  inactive: 'Inativo',
  open: 'Aberto',
  contained: 'Contido',
  investigation: 'Em investigação',
  notification: 'Em comunicação',
  remediation: 'Em remediação',
  closed: 'Encerrado',
  in_progress: 'Em andamento',
  pending: 'Pendente',
  resolved: 'Resolvido',
  cancelled: 'Cancelado',
  data_subject_request: 'Direito do titular',
  impact_assessment: 'RIPD / avaliação de impacto',
  data_sharing_review: 'Revisão de compartilhamento',
  retention_review: 'Revisão de retenção',
};
const optionLabel = (value) => OPTION_LABELS[value] || value;
function Select({ label, value, onChange, options }) {
  const normalized = options.map((x) => (Array.isArray(x) ? x : [x, optionLabel(x)]));
  return (
    <Field label={label}>
      <select className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {normalized.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Row({ title, subtitle, meta, badge }) {
  return (
    <div className="mb-2 rounded-lg border p-3 last:mb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium leading-5">{title}</p>
          <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{subtitle}</p>
        </div>
        {badge && (
          <Badge variant="outline" className="shrink-0">
            {badge}
          </Badge>
        )}
      </div>
      <p className="mt-2 break-words text-xs leading-5 text-muted-foreground">{meta}</p>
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
