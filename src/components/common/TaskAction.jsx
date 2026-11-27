import { useEffect, useRef, useState } from 'react';
import TaskDrawer from './TaskDrawer';
import { Button } from '@/components/ui/button';

// Reuse existing controlled forms; do not invent a second saving path.
export default function TaskAction({
  title,
  children,
  busy = false,
  error = '',
  notice = '',
  allowed = true,
}) {
  const [open, setOpen] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    if (!open) {
      pending.current = false;
      return;
    }
    if (busy) pending.current = true;
    if (!busy && pending.current) {
      pending.current = false;
      if (notice && !error) setOpen(false);
    }
  }, [open, busy, notice, error]);
  if (!allowed) return null;
  return (
    <div className="flex justify-end">
      <Button disabled={busy} onClick={() => setOpen(true)}>
        {title}
      </Button>
      <TaskDrawer open={open} onOpenChange={setOpen} title={title} busy={busy}>
        {error && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            {error}
          </p>
        )}
        {children}
      </TaskDrawer>
    </div>
  );
}
