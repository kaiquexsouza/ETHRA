import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EthraReveal } from './EthraMotion';

export default function EthraEmptyState({
  icon: Icon,
  eyebrow = '',
  title,
  description,
  actionLabel = '',
  onAction = null,
  compact = false,
  className = '',
}) {
  return (
    <EthraReveal
      className={cn(
        'relative overflow-hidden rounded-2xl border border-dashed bg-gradient-to-br from-card via-card to-muted/25',
        compact ? 'p-5' : 'p-7 sm:p-8',
        className,
      )}
    >
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full brand-gradient-soft blur-2xl" />
      <div className="relative max-w-xl">
        {Icon && (
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border bg-background shadow-sm">
            <Icon className="h-5 w-5 text-muted-foreground" />
          </div>
        )}
        {eyebrow && (
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h3 className="mt-1 font-heading text-lg font-semibold">{title}</h3>
        {description && (
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
        )}
        {actionLabel && onAction && (
          <Button className="mt-5" variant="outline" onClick={onAction}>
            {actionLabel}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        )}
      </div>
    </EthraReveal>
  );
}
