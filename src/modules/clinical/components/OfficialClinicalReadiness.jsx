import { ClipboardList, LockKeyhole, ShieldCheck, WalletCards } from 'lucide-react';
import { clinicalOfficialReadiness } from '../config/officialClinicalReadiness';

const STATUS_LABELS = {
  local_partial: 'Testes locais parciais',
  internal_review: 'Validação interna pendente',
  external_paid: 'Certificado ou avaliação externa',
  external_credentialing: 'Credenciamento pendente',
  institutional: 'Aceite institucional pendente',
};

export default function OfficialClinicalReadiness({ compact = false }) {
  const readiness = clinicalOfficialReadiness();
  return (
    <section
      className="min-w-0 rounded-xl border bg-card"
      aria-label="Prontidão do prontuário oficial"
    >
      <div className={compact ? 'p-4' : 'p-5'}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              ETHRA Clinical
            </div>
            <h2 className="mt-2 font-heading text-lg font-semibold">
              Preparação do prontuário eletrônico
            </h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Existem recursos e testes locais. Ainda faltam validações internas, certificados,
              credenciamento e aceite institucional. O sistema não está homologado nem autorizado
              para operação sem papel.
            </p>
          </div>
          <span className="flex items-center gap-2 rounded-full border border-amber-300/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
            PAPERLESS BLOQUEADO
          </span>
        </div>
        {!compact && (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Metric
                icon={ClipboardList}
                label="Validações internas pendentes"
                value={readiness.internalBlockers.length}
              />
              <Metric
                icon={WalletCards}
                label="Dependências externas obrigatórias"
                value={readiness.externalBlockers.length}
              />
              <Metric icon={LockKeyhole} label="Etapa atual" value={readiness.review.stageLabel} />
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              O documento FHIR é conferido no servidor, mas não foi homologado com SES-GO ou RNDS. A
              assinatura atual identifica a sessão; não equivale a assinatura digital qualificada.
              Comprar um certificado não conclui a implantação.
            </p>
            <div className="mt-4 space-y-2">
              <GateGroup label="Ver pendências internas" items={readiness.internalBlockers} />
              <GateGroup
                label="Ver dependências externas e institucionais"
                items={readiness.externalBlockers}
              />
              <GateGroup
                label="Ver avaliações de escopo a definir"
                items={readiness.optionalReviews}
              />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Revisão técnica: 24/09/2026. A homologação e a autorização de produção exigem
              comprovação própria.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function GateGroup({ label, items }) {
  return (
    <details className="rounded-lg border bg-muted/10">
      <summary className="cursor-pointer rounded-lg p-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {label} ({items.length})
      </summary>
      <ul className="grid min-w-0 gap-3 border-t p-3 md:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="min-w-0 rounded-lg border bg-card p-3">
            <p className="text-sm font-semibold">{item.label}</p>
            <p className="mt-1 text-xs font-medium text-primary">{STATUS_LABELS[item.status]}</p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.evidence}</p>
            <p className="mt-2 text-xs leading-5">
              <span className="font-semibold">Próximo passo: </span>
              {item.nextStep}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="min-w-0 rounded-lg border bg-muted/10 p-3">
      <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
      <p className="mt-2 text-lg font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
