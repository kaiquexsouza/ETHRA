import { useEffect, useState } from 'react';
import { Download, RefreshCcw, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  checkBillingPreparation,
  downloadPreparationSummary,
} from '@/modules/billing/services/billingService';
import {
  INSTRUMENT_LABELS,
  formatBillingMoney,
} from '@/modules/billing/config/billingWorkflowConfig';

export default function BillingReadinessPanel({ unit, competence, workflow, revision }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    setReport(null);
    setError('');
    setBusy(true);
    checkBillingPreparation({
      organizationId: unit.organization_id,
      unitId: unit.id,
      competence,
      workflow,
    })
      .then((result) => {
        if (current) setReport(result);
      })
      .catch((err) => {
        if (current) setError(err.message);
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [unit.id, unit.organization_id, competence, workflow, revision, refresh]);
  return (
    <section className="mb-5 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Conferência de preparação
          </p>
          <h2 className="mt-1 font-heading text-lg font-semibold">O que falta para o piloto?</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
            <RefreshCcw className="mr-2 h-4 w-4" />
            {busy ? 'Conferindo...' : 'Conferir agora'}
          </Button>
          <Button
            variant="outline"
            disabled={!report || busy}
            onClick={() => downloadPreparationSummary(report)}
          >
            <Download className="mr-2 h-4 w-4" />
            Resumo interno
          </Button>
        </div>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Somente leitura. Não altera status, não cria pacientes e não gera remessa oficial. O resumo
        contém contagens e valores, sem identificadores de pacientes.
      </p>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {report && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Lançamentos no fluxo" value={report.events} />
            <Stat label="Aptos à montagem interna" value={report.eligible} />
            <Stat label="Pendências estruturais" value={report.errors} />
            <Stat
              label="Valor estimado da produção"
              value={formatBillingMoney(report.estimated_value)}
            />
          </div>
          <div className="mt-4 overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="p-3">Instrumento</th>
                  <th className="p-3">Lançamentos</th>
                  <th className="p-3">Com pendência</th>
                  <th className="p-3">Em lote</th>
                  <th className="p-3">Estimativa</th>
                </tr>
              </thead>
              <tbody>
                {report.instruments.map((row) => (
                  <tr className="border-t" key={row.instrument}>
                    <td className="p-3 font-medium">{INSTRUMENT_LABELS[row.instrument]}</td>
                    <td className="p-3">{row.events}</td>
                    <td className="p-3">{row.with_issues}</td>
                    <td className="p-3">{row.in_batches}</td>
                    <td className="p-3">{formatBillingMoney(row.estimated_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border p-4">
              <h3 className="text-sm font-semibold">Referências por mês utilizado</h3>
              <div className="mt-3 space-y-2">
                {report.references.map((ref) => (
                  <div
                    key={`${ref.type}-${ref.competence}`}
                    className="flex justify-between gap-3 text-xs"
                  >
                    <span>
                      {ref.type} · {ref.competence}
                    </span>
                    <span className={ref.loaded ? 'text-primary' : 'text-amber-700'}>
                      {ref.loaded ? 'Carga interna disponível' : 'Carga pendente'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                Carga disponível não significa homologação. CNES do estabelecimento não comprova,
                sozinho, serviços, habilitações e vínculos profissionais.
              </p>
            </div>
            <div className="rounded-xl border p-4">
              <h3 className="text-sm font-semibold">Produção, aprovação e recebimento</h3>
              <p className="mt-3 text-sm">
                Aprovação informada: {formatBillingMoney(report.reported_accepted_value)}
              </p>
              <p className="mt-1 text-sm">
                Negado/glosado informado: {formatBillingMoney(report.reported_denied_value)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Recebimento financeiro: não conciliado. Aprovação não equivale a dinheiro recebido.
              </p>
              {workflow === 'SIH' && (
                <p className="mt-2 text-xs">
                  {report.hospital_visits} atendimento(s) vinculado(s) às linhas AIH. Não são contas
                  completas validadas.
                </p>
              )}
            </div>
          </div>
          {!!report.issues.length && (
            <div className="mt-4 space-y-2">
              <h3 className="text-sm font-semibold">Pendências agrupadas por motivo</h3>
              {report.issues.map((issue) => (
                <div className="rounded-lg border p-3" key={issue.code}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm">{issue.message}</p>
                    <span className="shrink-0 text-xs font-semibold">{issue.occurrences}×</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {issue.severity === 'error' ? 'Impede montagem interna' : 'Exige conferência'} ·{' '}
                    {issue.code}
                  </p>
                </div>
              ))}
            </div>
          )}
          {!report.events && (
            <p className="mt-4 text-sm text-muted-foreground">
              Nenhuma produção neste fluxo e nesta competência. O ETHRA não criou dados fictícios
              para preencher o painel.
            </p>
          )}
        </>
      )}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Envio oficial bloqueado. Ainda precisamos conferir os aplicativos, versões e arquivos do
          faturamento e homologar os adaptadores BPA/APAC/AIH.
        </p>
      </div>
    </section>
  );
}
function Stat({ label, value }) {
  return (
    <div className="rounded-xl border p-4">
      <p className="text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
