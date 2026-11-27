import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  loadGuideBindingWorkspace,
  bindBillingCareGuide,
} from '../services/careAuthorizationService';

export default function CareGuideBindingPanel({ unitId, competence, onChanged }) {
  const [data, setData] = useState(null),
    [eventId, setEventId] = useState(''),
    [guideId, setGuideId] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    revision.current++;
    setData(null);
    setEventId('');
    setGuideId('');
    setError('');
    setNotice('');
    setBusy(false);
    return () => {
      revision.current++;
    };
  }, [unitId, competence]);
  const load = async () => {
    const token = ++revision.current;
    setBusy(true);
    setError('');
    setData(null);
    try {
      const result = await loadGuideBindingWorkspace({ unitId, competence });
      if (token === revision.current) setData(result);
    } catch (err) {
      if (token === revision.current) setError(err.message);
    } finally {
      if (token === revision.current) setBusy(false);
    }
  };
  const event = data?.events?.find((row) => row.id === eventId);
  const guides = (data?.guides || []).filter(
    (row) =>
      event &&
      row.patient_id === event.patient_id &&
      (!row.visit_id || row.visit_id === event.visit_id) &&
      row.procedure_code === event.procedure_code,
  );
  const bind = async (e) => {
    e.preventDefault();
    const token = ++revision.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await bindBillingCareGuide({ unitId, eventId, authorizationId: guideId });
      if (token !== revision.current) return;
      setNotice(
        'Guia vinculada. Revalide a produção na rotina de faturamento; isso não transmite nem confirma pagamento.',
      );
      setEventId('');
      setGuideId('');
      await onChanged?.();
      if (token === revision.current) await load();
    } catch (err) {
      if (token === revision.current) setError(err.message);
    } finally {
      if (token === revision.current) setBusy(false);
    }
  };
  return (
    <section
      className="mb-5 rounded-xl border bg-card p-4"
      aria-label="Vínculo de guias ao faturamento"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold">Guias → produção do episódio</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Vincule uma decisão documentada ao procedimento correspondente. O servidor confere
            paciente, episódio, pagador, instrumento, data e saldo da guia.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={busy || !unitId} onClick={load}>
          Consultar vínculos
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-primary">
          {notice}
        </p>
      )}
      {data && (
        <form onSubmit={bind} className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="text-sm">
            Produção existente
            <select
              required
              value={eventId}
              onChange={(e) => {
                setEventId(e.target.value);
                setGuideId('');
              }}
              className="mt-1 h-10 w-full rounded-lg border bg-background px-2"
            >
              <option value="">Selecione...</option>
              {data.events.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.procedure_code} • {row.procedure_name} • {row.quantity} un. • episódio{' '}
                  {row.visit_id}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Guia do mesmo paciente/procedimento
            <select
              required
              value={guideId}
              onChange={(e) => setGuideId(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border bg-background px-2"
            >
              <option value="">Selecione...</option>
              {guides.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.authorization_number} • {row.authorized_quantity} autorizada(s) • até{' '}
                  {row.valid_to}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <Button disabled={busy || !eventId || !guideId}>
              Vincular e encaminhar à revalidação
            </Button>
          </div>
          {!data.events.length && (
            <p className="text-xs text-muted-foreground md:col-span-3">
              Nenhuma produção editável na competência. A guia não cria um procedimento realizado.
            </p>
          )}
        </form>
      )}
    </section>
  );
}
