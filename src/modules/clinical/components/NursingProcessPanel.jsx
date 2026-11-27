import { CheckCircle2, Circle, Clock, Stethoscope } from 'lucide-react';
import { Button } from '@/components/ui/button';

const dt = (value) => (value ? new Date(value).toLocaleString('pt-BR') : '');

/**
 * Processo de Enfermagem of the current visit (COFEN 736/2024): the five stages, who signed the
 * last one, the next stage and whether the daily evolution is overdue. The server enforces the
 * order and the nurse-only stages; this panel only shows where the cycle stands.
 */
export default function NursingProcessPanel({ process, canWrite, onStart }) {
  if (!process) return null;
  return (
    <section className="mb-4 rounded-xl border bg-card p-5" aria-label="Processo de Enfermagem">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-lg font-semibold">
            <Stethoscope className="h-5 w-5 text-primary" />
            Processo de Enfermagem
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Cinco etapas encadeadas (Resolução COFEN 736/2024). Avaliação, diagnóstico, prescrição e
            evolução são privativos do Enfermeiro; a equipe registra a implementação.
          </p>
        </div>
        {canWrite && process.next_stage && (
          <Button size="sm" onClick={() => onStart(process.next_stage)}>
            Registrar {process.next_label}
          </Button>
        )}
        {canWrite && !process.next_stage && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => onStart('nursing_implementation')}>
              Registrar implementação
            </Button>
            <Button size="sm" onClick={() => onStart('nursing_evolution')}>
              Nova evolução
            </Button>
          </div>
        )}
      </div>
      {process.evolution_overdue && (
        <p role="alert" className="status-danger mt-3 rounded-lg border p-2 text-sm">
          <Clock className="mr-1 inline h-4 w-4" />
          Evolução de Enfermagem pendente desde {dt(process.evolution_due_at)} (intervalo de 24 h
          com prescrição vigente).
        </p>
      )}
      {!process.evolution_overdue && process.evolution_due_at && (
        <p className="mt-3 text-xs text-muted-foreground">
          Próxima evolução até {dt(process.evolution_due_at)}.
        </p>
      )}
      <ol className="mt-4 grid gap-2 sm:grid-cols-5">
        {process.stages.map((stage) => {
          const Icon = stage.done ? CheckCircle2 : Circle;
          return (
            <li
              key={stage.type}
              className={`rounded-lg border p-3 text-xs ${stage.done ? '' : 'text-muted-foreground'}`}
            >
              <p className="flex items-center gap-1 font-semibold">
                <Icon className={`h-3.5 w-3.5 ${stage.done ? 'text-emerald-600' : ''}`} />
                {stage.stage}. {stage.label}
              </p>
              {stage.done ? (
                <p className="mt-1 leading-4">
                  {stage.count > 1 ? `${stage.count} registros · ` : ''}
                  último em {dt(stage.last_signed_at)}
                  {stage.last_author ? ` · ${stage.last_author}` : ''}
                </p>
              ) : (
                <p className="mt-1 leading-4">
                  Pendente{stage.nurse_only ? ' · privativo do Enfermeiro' : ' · equipe'}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
