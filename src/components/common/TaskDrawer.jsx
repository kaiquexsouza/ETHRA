import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Single explicit task. Never autosaves or stores form content.
 * @param {{open: boolean, onOpenChange: (open: boolean) => void, title: string, description?: string, children: React.ReactNode, busy?: boolean, resetKey?: string | number, wide?: boolean}} props
 */
export default function TaskDrawer({
  open,
  onOpenChange,
  title,
  description = 'Preencha os campos e confirme para salvar.',
  children,
  busy = false,
  resetKey = '',
  wide = false,
}) {
  const [dirty, setDirty] = React.useState(false);
  const heading = React.useRef(null);
  const opener = React.useRef(null);
  React.useEffect(() => {
    setDirty(false);
  }, [open, resetKey]);
  React.useEffect(() => {
    if (!open || (!dirty && !busy)) return;
    const leave = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [open, dirty, busy]);
  const requestClose = (next) => {
    if (next) return onOpenChange(true);
    if (busy) return;
    if (dirty && !window.confirm('Há alterações não salvas nesta tarefa. Fechar sem salvar?'))
      return;
    onOpenChange(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={requestClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <Dialog.Content
          className={`task-drawer fixed inset-y-0 right-0 z-50 flex h-[100dvh] w-full flex-col border-l bg-background shadow-2xl duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right ${wide ? 'sm:max-w-5xl' : 'sm:max-w-3xl'}`}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            opener.current = document.activeElement;
            heading.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const element = opener.current;
            if (element instanceof HTMLElement && element.isConnected) element.focus();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b bg-card p-5">
            <div className="min-w-0">
              <Dialog.Title
                ref={heading}
                tabIndex={-1}
                className="font-heading text-xl font-semibold outline-none"
              >
                {title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm leading-5 text-muted-foreground">
                {description}
              </Dialog.Description>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Fechar: ${title}`}
              disabled={busy}
              onClick={() => requestClose(false)}
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
            onChangeCapture={() => setDirty(true)}
          >
            {children}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-5 py-3">
            <p className="text-xs text-muted-foreground" role="status">
              {busy
                ? 'Salvando. Aguarde a confirmação.'
                : dirty
                  ? 'Alterações ainda não salvas.'
                  : 'Nada será salvo sem sua confirmação.'}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => requestClose(false)}
            >
              Fechar
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
