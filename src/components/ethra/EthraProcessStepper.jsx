import { useEffect, useId, useRef } from 'react';
import { Check, ChevronRight, CircleDot } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function EthraProcessStepper({
  stages = [],
  currentStage = '',
  labels = {},
  className = '',
}) {
  const currentIndex = stages.indexOf(currentStage);
  const viewportRef = useRef(null);
  const currentRef = useRef(null);
  const hintId = useId();

  useEffect(() => {
    const viewport = viewportRef.current;
    const active = currentRef.current;
    if (!viewport || !active) return;
    const revealCurrent = () => {
      const container = viewport.getBoundingClientRect();
      const step = active.getBoundingClientRect();
      if (step.left >= container.left + 12 && step.right <= container.right - 12) return;
      // Scroll only this strip: do not move the page, steal focus or animate a workflow update.
      viewport.scrollTo({
        left: Math.max(
          0,
          viewport.scrollLeft + step.left - container.left - (container.width - step.width) / 2,
        ),
        behavior: 'auto',
      });
    };
    revealCurrent();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(revealCurrent);
    observer?.observe(viewport);
    return () => observer?.disconnect();
  }, [currentStage, currentIndex]);

  if (!stages.length) return null;
  return (
    <section
      className={cn('surface-card min-w-0 overflow-hidden', className)}
      aria-label="Andamento do processo"
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-3 text-xs text-muted-foreground">
        <p className="font-medium">Etapas do processo</p>
        <p>
          {currentIndex >= 0
            ? `Etapa ${currentIndex + 1} de ${stages.length}`
            : 'Etapa atual não identificada'}
        </p>
      </div>
      <p id={hintId} className="sr-only">
        Use as setas do teclado ou a rolagem horizontal para consultar as etapas. Esta lista não
        altera o processo.
      </p>
      <div
        ref={viewportRef}
        role="region"
        aria-label="Consultar etapas do processo"
        aria-describedby={hintId}
        tabIndex={0}
        className="max-w-full overflow-x-auto scroll-auto rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <ol className="flex w-max min-w-full items-stretch gap-1 px-3 py-3">
          {stages.map((stage, index) => {
            const complete = currentIndex >= 0 && index < currentIndex;
            const current = stage === currentStage;
            return (
              <li key={stage} className="flex shrink-0 items-center">
                <div
                  ref={current ? currentRef : undefined}
                  className={cn(
                    'flex h-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors motion-reduce:transition-none',
                    current && 'border border-primary/20 bg-primary/10 text-foreground shadow-sm',
                    complete && 'text-[hsl(var(--success-foreground))]',
                    !current && !complete && 'text-muted-foreground',
                  )}
                  aria-current={current ? 'step' : undefined}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-background',
                      current && 'border-primary/35',
                      complete &&
                        'border-[hsl(var(--success))]/30 bg-[hsl(var(--success-surface))]',
                    )}
                  >
                    {complete ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : current ? (
                      <CircleDot className="h-3.5 w-3.5" />
                    ) : (
                      <span className="text-[10px] tabular-nums">{index + 1}</span>
                    )}
                  </span>
                  <span className="max-w-[12rem] whitespace-normal break-words leading-5 sm:max-w-[15rem]">
                    {labels[stage] || stage}
                  </span>
                </div>
                {index < stages.length - 1 && (
                  <ChevronRight
                    aria-hidden="true"
                    className="mx-0.5 h-4 w-4 shrink-0 text-muted-foreground/45"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
