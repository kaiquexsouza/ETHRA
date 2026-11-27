import { useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { appConfirm } from '@/components/common/AppDialog';
import {
  loadClinicalRetention,
  setClinicalLegalHold,
} from '@/modules/privacy/services/privacyService';

const date = (value) =>
  value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—';

function Metric({ label, value, tone = '' }) {
  return (
    <div className={`rounded-lg border p-3 ${tone}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

/**
 * Retention of the electronic health record (minimum 20 years) and legal hold, for the privacy
 * officer. Only metadata is shown; disposal is never automatic.
 */
export default function ClinicalRetentionPanel({ organizationId, canManage }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ number: '', reason: '' });

  const load = async () => {
    setError('');
    try {
      setData(await loadClinicalRetention({ organizationId }));
    } catch (e) {
      setError(e.message || 'Não foi possível carregar os prazos de guarda do prontuário.');
    }
  };
  useEffect(() => {
    load();
  }, [organizationId]);

  const apply = async (hold, number = form.number, reason = form.reason) => {
    if (!number.trim() || reason.trim().length < 10) {
      setError('Informe o número do prontuário e uma justificativa com pelo menos 10 caracteres.');
      return;
    }
    if (
      !(await appConfirm(
        hold
          ? `Aplicar guarda legal a todos os registros oficiais do prontuário ${number}? Eles ficam fora de qualquer avaliação de descarte até a retirada.`
          : `Retirar a guarda legal do prontuário ${number}? Os registros voltam a seguir o prazo normal de guarda.`,
        {
          title: hold ? 'Aplicar guarda legal' : 'Retirar guarda legal',
          confirmLabel: 'Confirmar',
        },
      ))
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await setClinicalLegalHold({
        organizationId,
        medicalRecordNumber: number.trim(),
        hold,
        reason: reason.trim(),
      });
      setNotice(
        `${hold ? 'Guarda legal aplicada' : 'Guarda legal retirada'}: ${result.changed} de ${result.records} registro(s) atualizados, com assinatura e livro de auditoria.`,
      );
      setForm({ number: '', reason: '' });
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível alterar a guarda legal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-heading text-lg font-semibold">
        Prontuário eletrônico — prazos de guarda e guarda legal
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Guarda mínima de 20 anos (CFM e Lei 13.787/2018). Esta visão mostra somente metadados; o
        conteúdo clínico não é exibido.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="status-success mt-3 rounded-lg border p-2 text-sm">
          {notice}
        </p>
      )}
      {!data ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          Carregando prazos de guarda…
        </p>
      ) : (
        <>
          {data.policy.warning && (
            <p className="status-warning mt-3 rounded-lg border p-2 text-sm">
              {data.policy.warning}
            </p>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Registros oficiais" value={data.total_records} />
            <Metric
              label="Prazo de guarda mais próximo"
              value={date(data.earliest_retention_until)}
            />
            <Metric
              label="Vencidos para avaliação de descarte"
              value={data.due_for_disposal_review}
              tone={data.due_for_disposal_review ? 'status-warning' : ''}
            />
            <Metric label="Registros sob guarda legal" value={data.on_legal_hold} />
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">{data.disposal}</p>

          <h3 className="mt-5 text-sm font-semibold">Prontuários sob guarda legal</h3>
          {data.patients_on_hold.length ? (
            <ul className="mt-2 space-y-2">
              {data.patients_on_hold.map((p) => (
                <li
                  key={p.patient_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <span>
                    <strong>{p.medical_record_number}</strong> · {p.full_name} · {p.records}{' '}
                    registro(s)
                    <span className="block text-xs text-muted-foreground">Motivo: {p.reason}</span>
                  </span>
                  {canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        const reason = form.reason.trim();
                        if (reason.length < 10) {
                          setError(
                            'Escreva no campo de justificativa abaixo o motivo da retirada (mínimo 10 caracteres).',
                          );
                          return;
                        }
                        await apply(false, p.medical_record_number, reason);
                      }}
                    >
                      <Unlock className="mr-1 h-3.5 w-3.5" />
                      Retirar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhum prontuário sob guarda legal.
            </p>
          )}

          {canManage && (
            <form
              className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                apply(true);
              }}
            >
              <label className="text-sm font-medium">
                Número do prontuário
                <Input
                  className="mt-1"
                  value={form.number}
                  onChange={(e) => setForm({ ...form, number: e.target.value })}
                  placeholder="Ex.: DEMO-PR-002"
                />
              </label>
              <label className="text-sm font-medium">
                Justificativa (ação judicial, auditoria, investigação…)
                <Input
                  className="mt-1"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </label>
              <Button type="submit" disabled={busy}>
                <Lock className="mr-1 h-4 w-4" />
                Aplicar guarda legal
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
