import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import ActiveUnitSummary from '@/modules/administration/components/ActiveUnitSummary';
import { useEffect, useMemo, useState } from 'react';
import { Cable, RefreshCw, ShieldCheck, Clock3, AlertTriangle, CheckCircle2 } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { listIntegrationJobs } from '@/modules/integrations/services/integrationService';

const LABELS = {
  RNDS_FHIR: 'RNDS / FHIR',
  SES_GO_FHIR: 'SES-GO / FHIR',
  MIRA_RIRA: 'MIRA / RIRA',
  SES_SGH: 'SES-GO / SGH',
  TCEHUB: 'TCEHub',
  BIONEXO: 'Bionexo',
  TRANSPARENCY_PORTAL: 'Portal da Transparência',
  TISS: 'TISS / ANS',
  ACCOUNTING: 'Contabilidade',
  OTHER: 'Outro',
};
const STATUS = {
  queued: 'Na fila',
  processing: 'Processando',
  sent: 'Enviado',
  confirmed: 'Confirmado',
  failed: 'Falhou',
  cancelled: 'Cancelado',
};
const dt = (v) => (v ? new Date(v).toLocaleString('pt-BR') : '—');

export default function Integrations() {
  const activeUnit = useActiveUnit();
  const organizationId =
    activeUnit.units.find((unit) => unit.id === activeUnit.unitId)?.organization_id || '';
  const [jobs, setJobs] = useState([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    setError('');
    try {
      setJobs(await listIntegrationJobs({ organizationId, unitId: activeUnit.unitId }));
    } catch (e) {
      setError(e.message || 'Não foi possível carregar as integrações.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const summary = useMemo(
    () => ({
      queued: jobs.filter((j) => ['queued', 'processing', 'sent'].includes(j.status)).length,
      confirmed: jobs.filter((j) => j.status === 'confirmed').length,
      failed: jobs.filter((j) => j.status === 'failed').length,
    }),
    [jobs],
  );
  const cards = Object.entries(LABELS).map(([code, label]) => {
    const related = jobs.filter((j) => j.integration_type === code);
    const last = related[0] || null;
    return { code, label, count: related.length, last };
  });
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Integrações"
        title="Hub de Integrações"
        description="Camada central para acompanhar RNDS/FHIR, SES-GO/FHIR, Regulação MIRA/RIRA, SES-GO/SGH, TCEHub, Bionexo, Portal da Transparência, TISS e sistemas contábeis sem espalhar integrações pelos módulos do ETHRA."
        action={
          <Button variant="outline" onClick={load} disabled={busy}>
            <RefreshCw className={`mr-2 h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        }
      />
      <div className="mb-4">
        <ActiveUnitSummary />
      </div>
      <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Governança de integração.</strong> Esta tela acompanha filas, tentativas e
        confirmações. Ela não afirma conexão ativa com sistemas externos sem credenciais,
        documentação técnica e homologação do respectivo provedor.
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Metric icon={Clock3} label="Pendentes / trânsito" value={summary.queued} />
        <Metric icon={CheckCircle2} label="Confirmadas" value={summary.confirmed} />
        <Metric
          icon={AlertTriangle}
          label="Falhas"
          value={summary.failed}
          warn={summary.failed > 0}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => (
          <div key={c.code} className="rounded-xl border bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="rounded-lg brand-gradient-soft p-2">
                <Cable className="h-5 w-5 text-primary" />
              </div>
              <span className="rounded-full border bg-muted/30 px-2.5 py-1 text-[10px] font-semibold">
                {c.count} job{c.count === 1 ? '' : 's'}
              </span>
            </div>
            <h2 className="mt-4 font-heading text-lg font-semibold">{c.label}</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              Último status:{' '}
              {c.last ? STATUS[c.last.status] || c.last.status : 'Sem execução registrada'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Última tentativa: {dt(c.last?.last_attempt_at || c.last?.created_at)}
            </p>
            {c.last?.response_summary && (
              <p className="mt-3 break-words rounded-lg bg-muted/25 p-3 text-xs leading-5">
                {c.last.response_summary}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="mt-6 rounded-xl border bg-card p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-700" />
          <h2 className="font-heading text-lg font-semibold">Regra arquitetural</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Módulos como Compras, Faturamento, Regulação e Governança produzem eventos internos.
          Conectores externos devem consumir esses eventos por esta camada, com idempotência,
          tentativas controladas, registro de resposta e auditoria.
        </p>
      </div>
    </div>
  );
}
function Metric({ icon: Icon, label, value, warn = false }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <Icon className={`h-5 w-5 ${warn ? 'text-destructive' : 'text-primary'}`} />
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
