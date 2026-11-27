import { Check } from 'lucide-react';

/**
 * Where the physician is in the care journey. Each step only navigates between
 * existing areas; it never changes the episode or the record by itself.
 */
export default function ClinicalJourneySteps({ steps, current, onSelect }) {
  return (
    <nav aria-label="Jornada do atendimento" className="mb-4 overflow-x-auto">
      <ol className="flex min-w-max items-center gap-1 rounded-xl border bg-card p-1.5">
        {steps.map((step, index) => {
          const active = step.key === current;
          return (
            <li key={step.key} className="flex items-center">
              <button
                type="button"
                disabled={!step.target}
                onClick={() => step.target && onSelect(step.target)}
                aria-current={active ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : step.done
                      ? 'text-foreground hover:bg-accent'
                      : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${
                    active
                      ? 'border-primary-foreground/40'
                      : step.done
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : ''
                  }`}
                  aria-hidden="true"
                >
                  {step.done && !active ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                {step.label}
              </button>
              {index < steps.length - 1 && (
                <span className="mx-0.5 h-px w-4 bg-border" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
