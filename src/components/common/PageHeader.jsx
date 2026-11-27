import * as React from 'react';

/**
 * Cabeçalho padrão das páginas ETHRA.
 * @param {{eyebrow?: string, title: React.ReactNode, description?: React.ReactNode, action?: React.ReactNode}} props
 */
export default function PageHeader({ eyebrow = '', title, description = null, action = null }) {
  return (
    <div className="mb-5 flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <div className="mb-2 flex min-w-0 items-center gap-2.5">
            <span className="h-[3px] w-6 shrink-0 rounded-full brand-gradient" />
            <p className="min-w-0 break-words text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {eyebrow}
            </p>
          </div>
        )}
        <h1 className="break-words font-heading text-[25px] font-semibold leading-tight tracking-[-0.03em] sm:text-[28px]">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-3xl break-words text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
          {action}
        </div>
      )}
    </div>
  );
}
