import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EthraReveal } from './EthraMotion';

export default function EthraNextAction({
  eyebrow = 'Próxima ação',
  title,
  description,
  actionLabel,
  onAction,
  icon: Icon = CheckCircle2,
  tone = 'info',
  className = '',
}) {
  const toneClass =
    tone === 'warning'
      ? 'border-[hsl(var(--warning))]/30 bg-[hsl(var(--warning-surface))]/55'
      : tone === 'success'
        ? 'border-[hsl(var(--success))]/25 bg-[hsl(var(--success-surface))]/50'
        : 'border-[hsl(var(--info))]/25 bg-[hsl(var(--info-surface))]/45';

  return (
    <EthraReveal
      className={cn('relative overflow-hidden rounded-2xl border p-5 sm:p-6', toneClass, className)}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-background/80 shadow-sm">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
              {eyebrow}
            </p>
            <h3 className="mt-1 font-heading text-lg font-semibold">{title}</h3>
            {description && (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
            )}
          </div>
        </div>
        {actionLabel && onAction && (
          <Button className="shrink-0" onClick={onAction}>
            {actionLabel}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        )}
      </div>
    </EthraReveal>
  );
}
