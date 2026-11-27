import { useId, useRef } from 'react';
import { FileUp, FileText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Accessible file picker for private PDFs. Replaces the browser's native file button,
 * whose colours ignore the ETHRA theme (white-on-white in some themes/browsers).
 */
export default function PdfFileInput({
  label = 'Arquivo PDF',
  file,
  onChange,
  disabled = false,
  accept = 'application/pdf,.pdf',
  hint = 'Somente PDF, até 20 MB.',
  buttonLabel = 'Escolher PDF',
}) {
  const id = useId();
  const input = useRef(null);
  return (
    <div className="min-w-0">
      <span id={`${id}-label`} className="block text-sm font-medium">
        {label}
      </span>
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-dashed bg-muted/20 p-2">
        <input
          ref={input}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled}
          className="sr-only"
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            onChange?.(e.target.files?.[0] || null);
            e.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="bg-card text-foreground"
        >
          <FileUp aria-hidden="true" />
          {file ? 'Trocar arquivo' : buttonLabel}
        </Button>
        {file ? (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-foreground">
            <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate" title={file.name}>
              {file.name}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {file.size < 1024 * 1024
                ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                : `${(file.size / 1024 / 1024).toFixed(1)} MB`}
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange?.(null)}
              className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Remover arquivo selecionado"
            >
              <X className="h-4 w-4" />
            </button>
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Nenhum arquivo selecionado</span>
        )}
      </div>
      <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
