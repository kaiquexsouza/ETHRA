import { cn } from '@/lib/utils';

export default function EthraSectionHeader({
  eyebrow = '',
  title,
  description = '',
  action = null,
  className = '',
}) {
  return (
    <div
      className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}
    >
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h2 className="mt-1 font-heading text-lg font-semibold tracking-[-0.02em] sm:text-xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
