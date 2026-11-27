import { useId } from 'react';

export function EthraMark({ size = 38, inverse = false, className = '' }) {
  const rawId = useId();
  const gradientId = `ethra-gradient-${rawId.replace(/:/g, '')}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 57 62"
      role="img"
      aria-label="ETHRA"
      className={`shrink-0 ${inverse ? 'drop-shadow-[0_6px_16px_rgba(24,155,210,.10)]' : ''} ${className}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#69B84D" />
          <stop offset="48%" stopColor="#45AD7D" />
          <stop offset="100%" stopColor="#189BD2" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradientId})`}
        fillRule="evenodd"
        d="M27 7 21 12 7 20 7 42 15 48 28 55 42 45 44 45 48 42 48 41 42 37 42 32 26 42 23 40 21 40 17 37 17 25 26 19 29 19 31 21 29 24 22 28 22 38 23 38 29 33 49 21 49 20 47 18 45 18 40 15 37 12Z"
      />
    </svg>
  );
}

export default function BrandLockup({ compact = false, inverse = false, showLabel = true }) {
  const markSize = compact ? 33 : 39;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <EthraMark size={markSize} inverse={inverse} />
      {showLabel && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-baseline gap-2">
            <p
              className={`text-[12px] font-bold uppercase tracking-[0.18em] ${inverse ? 'text-white/88' : 'text-foreground/88'}`}
            >
              ETHRA
            </p>
            <span className="brand-gradient-text text-[9px] font-bold uppercase tracking-[0.16em]">
              Control
            </span>
          </div>
          <p
            className={`mt-1 break-words text-[10px] leading-4 ${inverse ? 'text-white/34' : 'text-muted-foreground'}`}
          >
            Governança hospitalar
          </p>
        </div>
      )}
    </div>
  );
}
