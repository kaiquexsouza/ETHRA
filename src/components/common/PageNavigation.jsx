import { Button } from '@/components/ui/button';
/** @param {{page: number, pages: number, total: number, from: number, to: number, onPageChange: (page:number) => void, label?: string}} props */
export default function PageNavigation({
  page,
  pages,
  total,
  from,
  to,
  onPageChange,
  label = 'registros carregados',
}) {
  if (!total) return null;
  return (
    <nav
      aria-label={`Paginação de ${label}`}
      className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3"
    >
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {from}–{to} de {total} {label}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page === 1}
            onClick={() => onPageChange(page - 1)}
          >
            Anterior
          </Button>
          <span className="text-xs tabular-nums">
            Página {page} de {pages}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page === pages}
            onClick={() => onPageChange(page + 1)}
          >
            Próxima
          </Button>
        </div>
      )}
    </nav>
  );
}
