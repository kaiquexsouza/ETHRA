import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A status is a single, non-fragmenting label, not a paragraph.
 * Tables must scroll inside their own container rather than clip or split it.
 * Domain labels and colours remain owned by each module.
 * @param {React.HTMLAttributes<HTMLSpanElement> & { children: React.ReactNode }} props
 */
export default function StatusBadge({ children, className = '', ...props }) {
  return (
    <span
      {...props}
      data-status-badge="true"
      className={cn(
        'ethra-chip rounded-full border bg-muted/20 px-2.5 py-1 text-xs font-medium',
        className,
        'inline-flex w-max max-w-none shrink-0 flex-nowrap items-center gap-1 whitespace-nowrap break-normal align-middle leading-5',
      )}
    >
      {children}
    </span>
  );
}
