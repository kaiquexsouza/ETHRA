import {
  BadgeAlert,
  CircleDollarSign,
  ClipboardCheck,
  FileWarning,
  Link2Off,
  ListChecks,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import {
  BILLING_EXCEPTION_FILTERS,
  buildBillingWorklistSummary,
} from '@/modules/billing/config/billingWorklist';

const icons = {
  all: ListChecks,
  clinical: Stethoscope,
  identity: Link2Off,
  contract: CircleDollarSign,
  authorization: ShieldAlert,
  reference: FileWarning,
  ready: ClipboardCheck,
  rejected: BadgeAlert,
};

export default function BillingExceptionCockpit({
  events,
  clinicalCandidates,
  activeFilter,
  onFilter,
}) {
  const summary = buildBillingWorklistSummary(events, clinicalCandidates);
  const visible = BILLING_EXCEPTION_FILTERS.filter((item) => item.key !== 'batched');

  return (
    <section className="surface-card mb-5 p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
          Worklist por exceção
        </p>
        <h2 className="mt-1 font-heading text-xl font-semibold">
          O que impede esta produção de avançar?
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Os filtros abaixo organizam pendências já detectadas pelo Faturamento. Eles não criam
          novas regras SUS e não substituem a validação do gateway.
        </p>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {visible.map((item) => {
          const Icon = icons[item.key] || FileWarning;
          const count = summary[item.key] || 0;
          const active = activeFilter === item.key;
          const attention = [
            'identity',
            'contract',
            'authorization',
            'reference',
            'rejected',
          ].includes(item.key);
          return (
            <button
              type="button"
              key={item.key}
              aria-pressed={active}
              onClick={() => onFilter(item.key)}
              className={`rounded-xl border p-4 text-left transition hover:-translate-y-px hover:border-primary/30 focus-visible:border-primary/40 ${
                active
                  ? 'border-primary/40 bg-primary/5'
                  : attention && count > 0
                    ? 'status-warning'
                    : 'bg-card'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold">{item.label}</p>
                <Icon className="h-4 w-4 opacity-70" />
              </div>
              <p className="mt-2 text-2xl font-semibold">{count}</p>
              <p className="mt-1 text-xs opacity-75">
                {item.key === 'clinical'
                  ? 'Procedimentos assinados aguardando Billing'
                  : item.key === 'ready'
                    ? 'Sem erro de validação'
                    : item.key === 'all'
                      ? 'Produção do recorte atual'
                      : 'Abrir worklist para tratar'}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
