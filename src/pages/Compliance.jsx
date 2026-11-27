import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpenCheck, CalendarClock, Plus, ShieldCheck } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import OfficialClinicalReadiness from '@/modules/clinical/components/OfficialClinicalReadiness';
import {
  createComplianceRequirement,
  loadComplianceWorkspace,
  registerComplianceEvidence,
} from '@/modules/governance/services/complianceService';
import { appPrompt } from '@/components/common/AppDialog';

const DOMAIN_LABELS = {
  OSC: 'OSC',
  OSS: 'OSS',
  LGPD: 'LGPD',
  ANPD: 'ANPD',
  CFM: 'CFM',
  COFEN: 'Cofen',
  SBIS: 'SBIS',
  RNDS: 'RNDS',
  TCE_GO: 'TCE-GO',
  SES_GO: 'SES-GO',
  SMS_RIO_VERDE: 'SMS Rio Verde',
  clinical: 'Assistencial',
  billing: 'Faturamento',
  regulation: 'Regulação',
  transparency: 'Transparência',
  other: 'Outro',
};
const JURIS_LABELS = {
  federal: 'Federal',
  goias: 'Goiás',
  municipal: 'Municipal',
  internal: 'Interno',
};
const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const daysTo = (date) =>
  date ? Math.ceil((new Date(`${date}T23:59:59`).getTime() - Date.now()) / 86400000) : null;

export default function Compliance() {
  const { user, effectiveIsAdmin } = useAuth();
  const [rows, setRows] = useState([]),
    [users, setUsers] = useState([]),
    [evidences, setEvidences] = useState([]),
    [filter, setFilter] = useState(''),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    jurisdiction: 'goias',
    domain: 'OSC',
    reference: '',
    source_url: '',
    title: '',
    requirement: '',
    effective_date: '',
    review_date: '',
    evidence_module: '',
    evidence_notes: '',
    responsible_area: '',
    responsible_user_id: '',
  });
  const canCreate = effectiveIsAdmin;
  const load = () =>
    loadComplianceWorkspace().then(({ requirements, users, evidences }) => {
      setRows(requirements);
      setUsers(users);
      setEvidences(evidences);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar a matriz de conformidade.'));
  }, []);
  const visible = useMemo(
    () => rows.filter((r) => r.status !== 'superseded' && (!filter || r.domain === filter)),
    [rows, filter],
  );
  const overdue = visible.filter(
    (r) => daysTo(r.review_date) != null && daysTo(r.review_date) < 0,
  ).length;
  const dueSoon = visible.filter((r) => {
    const d = daysTo(r.review_date);
    return d != null && d >= 0 && d <= 30;
  }).length;
  const responsible = (row) => {
    const u = users.find((x) => x.id === row.responsible_user_id);
    return u?.full_name || u?.email || row.responsible_area || 'Não definido';
  };
  const evidenceFor = (id) =>
    evidences.filter((e) => e.requirement_id === id && e.status === 'valid');
  const save = async (e) => {
    e.preventDefault();
    if (!canCreate) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await createComplianceRequirement({ organizationId: user?.organization_id || '', form });
      setNotice('Requisito de conformidade cadastrado.');
      setShow(false);
      setForm({
        jurisdiction: 'goias',
        domain: 'OSC',
        reference: '',
        source_url: '',
        title: '',
        requirement: '',
        effective_date: '',
        review_date: '',
        evidence_module: '',
        evidence_notes: '',
        responsible_area: '',
        responsible_user_id: '',
      });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar o requisito.');
    } finally {
      setBusy(false);
    }
  };
  const updateEvidence = async (row) => {
    const reference = await appPrompt(
      'Informe a referência da evidência (ex.: protocolo, contrato, relatório, URL interna ou identificação):',
      '',
    );
    if (reference === null || !reference.trim()) return;
    const notes = await appPrompt(
      'Descreva brevemente como esta evidência demonstra atendimento ao requisito:',
      row.evidence_notes || '',
    );
    if (notes === null) return;
    setBusy(true);
    setError('');
    try {
      await registerComplianceEvidence({ row, reference, notes, user });
      setNotice('Evidência registrada com histórico próprio.');
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível registrar a evidência.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Governança"
        title="Matriz de Conformidade"
        description="Transforme leis, normas, portarias e obrigações institucionais em requisitos rastreáveis com responsável, revisão e evidência no ETHRA."
        action={
          canCreate ? (
            <Button onClick={() => setShow((v) => !v)}>
              <Plus className="mr-2 h-4 w-4" />
              {show ? 'Fechar' : 'Novo requisito'}
            </Button>
          ) : null
        }
      />
      <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50/60 p-4 text-sm text-sky-950">
        <strong>Governança de requisito, não parecer jurídico.</strong> Esta matriz organiza o que a
        instituição decidiu monitorar. A interpretação e atualização das normas continuam
        dependentes de validação jurídica/compliance.
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      <div className="mb-5">
        <OfficialClinicalReadiness />
      </div>
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Metric icon={BookOpenCheck} label="Requisitos ativos" value={visible.length} />
        <Metric
          icon={CalendarClock}
          label="Revisão em até 30 dias"
          value={dueSoon}
          warn={dueSoon > 0}
        />
        <Metric icon={AlertTriangle} label="Revisão vencida" value={overdue} warn={overdue > 0} />
      </div>

      {show && canCreate && (
        <form
          onSubmit={save}
          className="mb-5 grid gap-3 rounded-xl border bg-card p-5 md:grid-cols-2 lg:grid-cols-4"
        >
          <select
            className={field}
            value={form.jurisdiction}
            onChange={(e) => setForm({ ...form, jurisdiction: e.target.value })}
          >
            {Object.entries(JURIS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            className={field}
            value={form.domain}
            onChange={(e) => setForm({ ...form, domain: e.target.value })}
          >
            {Object.entries(DOMAIN_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input
            required
            className={field}
            placeholder="Referência normativa"
            value={form.reference}
            onChange={(e) => setForm({ ...form, reference: e.target.value })}
          />
          <input
            className={field}
            placeholder="URL da fonte oficial"
            value={form.source_url}
            onChange={(e) => setForm({ ...form, source_url: e.target.value })}
          />
          <input
            required
            className={field}
            placeholder="Título"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <textarea
            required
            rows={4}
            className="rounded-md border bg-background p-3 text-sm md:col-span-2 lg:col-span-4"
            placeholder="Requisito operacional a ser atendido"
            value={form.requirement}
            onChange={(e) => setForm({ ...form, requirement: e.target.value })}
          />
          <label className="text-xs font-medium">
            Vigência
            <input
              type="date"
              className={`${field} mt-1`}
              value={form.effective_date}
              onChange={(e) => setForm({ ...form, effective_date: e.target.value })}
            />
          </label>
          <label className="text-xs font-medium">
            Próxima revisão
            <input
              type="date"
              className={`${field} mt-1`}
              value={form.review_date}
              onChange={(e) => setForm({ ...form, review_date: e.target.value })}
            />
          </label>
          <input
            className={field}
            placeholder="Módulo / evidência esperada"
            value={form.evidence_module}
            onChange={(e) => setForm({ ...form, evidence_module: e.target.value })}
          />
          <input
            className={field}
            placeholder="Área responsável"
            value={form.responsible_area}
            onChange={(e) => setForm({ ...form, responsible_area: e.target.value })}
          />
          <select
            className={field}
            value={form.responsible_user_id}
            onChange={(e) => setForm({ ...form, responsible_user_id: e.target.value })}
          >
            <option value="">Responsável</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name || u.email}
              </option>
            ))}
          </select>
          <textarea
            rows={3}
            className="rounded-md border bg-background p-3 text-sm md:col-span-2 lg:col-span-4"
            placeholder="Evidência atual / observações"
            value={form.evidence_notes}
            onChange={(e) => setForm({ ...form, evidence_notes: e.target.value })}
          />
          <div className="flex justify-end md:col-span-2 lg:col-span-4">
            <Button disabled={busy}>Salvar requisito</Button>
          </div>
        </form>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={filter === '' ? 'default' : 'outline'}
          onClick={() => setFilter('')}
        >
          Todos
        </Button>
        {Object.entries(DOMAIN_LABELS).map(([v, l]) => (
          <Button
            key={v}
            size="sm"
            className="ethra-chip"
            variant={filter === v ? 'default' : 'outline'}
            onClick={() => setFilter(v)}
          >
            {l}
          </Button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3">Norma / requisito</th>
                <th className="px-4 py-3">Domínio</th>
                <th className="px-4 py-3">Responsável</th>
                <th className="px-4 py-3">Revisão</th>
                <th className="px-4 py-3">Evidência</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum requisito cadastrado neste filtro.
                  </td>
                </tr>
              ) : (
                visible.map((row) => {
                  const d = daysTo(row.review_date);
                  return (
                    <tr key={row.id} className="border-t">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{row.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.reference} • {JURIS_LABELS[row.jurisdiction] || row.jurisdiction}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {row.status === 'under_review' && (
                            <span className="ethra-chip status-warning rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                              Em revisão de aplicabilidade
                            </span>
                          )}
                          {row.source_url && (
                            <a
                              href={row.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-primary hover:underline"
                            >
                              Fonte oficial
                            </a>
                          )}
                        </div>
                        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
                          {row.requirement}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="ethra-chip rounded-full border bg-muted/30 px-2 py-1 text-xs font-semibold">
                          {DOMAIN_LABELS[row.domain] || row.domain}
                        </span>
                      </td>
                      <td className="px-4 py-3">{responsible(row)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            d != null && d < 0
                              ? 'font-semibold text-destructive'
                              : d != null && d <= 30
                                ? 'font-semibold text-amber-700'
                                : ''
                          }
                        >
                          {row.review_date
                            ? new Date(`${row.review_date}T00:00:00`).toLocaleDateString('pt-BR')
                            : 'Não definida'}
                        </span>
                        {d != null && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {d < 0 ? `${Math.abs(d)} dias vencida` : d === 0 ? 'hoje' : `${d} dias`}
                          </span>
                        )}
                      </td>
                      <td className="max-w-sm px-4 py-3">
                        <p className="font-medium">{row.evidence_module || '—'}</p>
                        <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">
                          {row.evidence_notes || 'Sem evidência registrada.'}
                        </p>
                        {evidenceFor(row.id).length > 0 && (
                          <p className="mt-2 text-[11px] font-semibold text-emerald-700">
                            {evidenceFor(row.id).length} evidência(s) preservada(s) • última:{' '}
                            {evidenceFor(row.id)[0]?.reference}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => updateEvidence(row)}
                        >
                          <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                          Evidência
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
function Metric({ icon: Icon, label, value, warn = false }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <Icon className={`h-5 w-5 ${warn ? 'text-amber-600' : 'text-primary'}`} />
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
