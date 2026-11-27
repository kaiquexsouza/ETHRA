import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  getPurchaseAttestationStatus,
  submitPurchaseAttestation,
} from '../services/purchaseAttestationService';

export default function PurchaseAttestationPanel({
  process,
  user,
  financeDepartmentId,
  canAttest,
  onChanged,
  onPendingChange,
}) {
  const scope = {
    userId: user.id,
    organizationId: process.organization_id,
    unitId: process.unit_id,
    processId: process.id,
  };
  const [status, setStatus] = useState({ state: 'checking', commandId: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = useRef(false),
    inFlight = useRef(false);
  const report = (value) => {
    if (!live.current) return;
    setStatus(value);
    onPendingChange?.(!['idle', 'completed'].includes(value.state));
  };
  const check = async () => {
    setBusy(true);
    setError('');
    try {
      report(await getPurchaseAttestationStatus(scope));
    } catch (err) {
      if (live.current) {
        setError(err.message);
        report({ state: 'unknown' });
      }
    } finally {
      if (live.current) setBusy(false);
    }
  };
  useEffect(() => {
    live.current = true;
    check();
    return () => {
      live.current = false;
    };
  }, []);
  const submit = async () => {
    if (inFlight.current || !canAttest) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await submitPurchaseAttestation(scope, financeDepartmentId);
      if (!live.current) return;
      report({ state: 'completed' });
      await onChanged?.();
    } catch (err) {
      if (!live.current) return;
      setError(err.message);
      try {
        report(await getPurchaseAttestationStatus(scope));
      } catch {
        report({ state: 'unknown' });
      }
    } finally {
      inFlight.current = false;
      if (live.current) setBusy(false);
    }
  };
  const state = status.state;
  if (state === 'idle' && process.current_stage !== 'awaiting_attestation') return null;
  const messages = {
    checking: 'Conferindo se existe uma tentativa anterior…',
    idle: 'Confira a entrega e registre o atesto. O sistema validará a origem e os documentos antes de encaminhar ao Financeiro.',
    retry_available:
      'A tentativa anterior foi interrompida. Você pode retomá-la com a mesma identificação; todas as validações serão repetidas.',
    not_received:
      'Esta tentativa ainda não foi localizada. Confira novamente ou reenvie a mesma identificação.',
    processing:
      'A tentativa ainda está em processamento. Confira sua situação; não inicie outro atesto.',
    completed: 'Atesto confirmado e registrado; o processo seguiu para o Financeiro.',
    needs_review:
      status.message ||
      'A tentativa precisa de conciliação pelo responsável. Os registros foram preservados.',
    unknown: 'Não foi possível conferir a tentativa. Consulte novamente antes de atestar.',
  };
  const retry = ['retry_available', 'not_received'].includes(state);
  return (
    <section
      aria-label="Conferência da tentativa de atesto"
      className="rounded-xl border bg-card p-4 sm:p-6 space-y-3"
    >
      <h3 className="font-semibold">
        {state === 'idle' ? 'Conferência e atesto' : 'Situação da tentativa de atesto'}
      </h3>
      <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
        {messages[state] || messages.unknown}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {status.commandId && (
        <p className="text-xs text-muted-foreground break-all">
          Identificação para conferência: {status.commandId}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canAttest && (state === 'idle' || retry) && (
          <Button disabled={busy} onClick={submit}>
            {retry ? 'Retomar a mesma tentativa' : 'Atestar recebimento'}
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={check}>
          Conferir situação
        </Button>
      </div>
      {['completed', 'needs_review', 'processing', 'unknown'].includes(state) && (
        <Button variant="outline" disabled={busy} onClick={() => onChanged?.()}>
          Atualizar processo
        </Button>
      )}
    </section>
  );
}
