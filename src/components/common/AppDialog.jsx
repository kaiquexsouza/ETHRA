import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '@/components/ui/button';

/**
 * In-app replacement for window.prompt / window.confirm: same promise contract
 * (prompt → string | null, confirm → boolean), ETHRA look, works inside embedded browsers
 * that suppress native dialogs. <AppDialogHost /> must be mounted once at the app root.
 */
let enqueue = null;
const request = (options) =>
  new Promise((resolve) => {
    if (!enqueue) {
      // Host not mounted (tests/SSR): fall back to the native behaviour.
      resolve(
        options.kind === 'prompt'
          ? window.prompt(options.message, options.defaultValue || '')
          : window.confirm(options.message),
      );
      return;
    }
    enqueue({ ...options, resolve });
  });

/** @returns {Promise<string|null>} */
export const appPrompt = (message, defaultValue = '', options = {}) =>
  request({ kind: 'prompt', message, defaultValue, ...options });

/** @returns {Promise<boolean>} */
export const appConfirm = (message, options = {}) =>
  request({ kind: 'confirm', message, ...options });

export function AppDialogHost() {
  const [current, setCurrent] = useState(null);
  const [value, setValue] = useState('');
  const queue = useRef([]);
  const sequence = useRef(0);
  // Each request gets its own id and starting value, so consecutive prompts never inherit
  // the text typed in the previous one.
  const activate = (item) => {
    if (item) setValue(item.defaultValue || '');
    return item || null;
  };
  useEffect(() => {
    enqueue = (item) => {
      queue.current.push({ ...item, id: ++sequence.current });
      setCurrent((active) => active || activate(queue.current.shift()));
    };
    return () => {
      enqueue = null;
    };
  }, []);
  const finish = (result) => {
    const done = current;
    setCurrent(activate(queue.current.shift()));
    done?.resolve(result);
  };
  const cancelled = () => finish(current?.kind === 'prompt' ? null : false);
  const isPrompt = current?.kind === 'prompt';
  return (
    <Dialog.Root open={Boolean(current)} onOpenChange={(open) => !open && cancelled()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/50" />
        {current && (
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-2xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                finish(isPrompt ? value : true);
              }}
            >
              <Dialog.Title className="font-heading text-lg font-semibold">
                {current.title || (isPrompt ? 'Informação necessária' : 'Confirmar ação')}
              </Dialog.Title>
              <Dialog.Description className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                {current.message}
              </Dialog.Description>
              {isPrompt && (
                <textarea
                  key={current.id}
                  className="mt-4 min-h-20 w-full rounded-md border bg-background p-2 text-sm"
                  autoFocus
                  rows={3}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      finish(value);
                    }
                  }}
                />
              )}
              <div className="mt-5 flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={cancelled}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant={current.destructive ? 'destructive' : 'default'}
                  autoFocus={!isPrompt}
                >
                  {current.confirmLabel || (isPrompt ? 'Continuar' : 'Confirmar')}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        )}
      </Dialog.Portal>
    </Dialog.Root>
  );
}
