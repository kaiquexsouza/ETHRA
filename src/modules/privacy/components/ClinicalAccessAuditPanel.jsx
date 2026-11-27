import { useEffect, useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { appPrompt } from '@/components/common/AppDialog';
import {
  loadBreakGlassQueue,
  loadClinicalAccessReport,
  reviewBreakGlass,
} from '@/modules/privacy/services/privacyService';

const dt = (value) => (value ? new Date(value).toLocaleString('pt-BR') : '—');
const REVIEW_LABELS = { pending: 'Pendente', validated: 'Validado', questioned: 'Questionado' };

/**
 * Privacy officer view of clinical record accesses: emergency (break-glass) accesses to review
 * and the access trail of one patient. Metadata only; clinical content is never shown.
 */
export default function ClinicalAccessAuditPanel({ organizationId }) {
  const [queue, setQueue] = useState(null);
  const [report, setReport] = useState(null);
  const [query, setQuery] = useState({ number: '', days: '90' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQueue = async () => {
    try {
      setQueue(await loadBreakGlassQueue({ organizationId }));
    } catch (e) {
      setError(e.message || 'Não foi possível carregar os acessos excepcionais.');
    }
  };
  useEffect(() => {
    loadQueue();
  }, [organizationId]);

  const decide = async (item, decision) => {
    const notes = await appPrompt(
      decision === 'validated'
        ? `Registre por que o acesso excepcional de ${item.user_name} ao prontuário ${item.medical_record_number} está justificado:`
        : `Registre por que o acesso excepcional de ${item.user_name} ao prontuário ${item.medical_record_number} deve ser questionado:`,
      '',
      {
        title:
          decision === 'validated' ? 'Validar acesso excepcional' : 'Questionar acesso excepcional',
        confirmLabel: decision === 'validated' ? 'Validar' : 'Questionar',
        destructive: decision === 'questioned',
      },
    );
    if (notes === null) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await reviewBreakGlass({ organizationId, id: item.id, decision, notes });
      setNotice(
        decision === 'validated'
          ? 'Acesso excepcional validado; revisão assinada e registrada no livro de auditoria.'
          : 'Acesso excepcional questionado; revisão assinada e registrada no livro de auditoria.',
      );
      await loadQueue();
    } catch (e) {
      setError(e.message || 'Não foi possível registrar a revisão.');
    } finally {
      setBusy(false);
    }
  };

  const search = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setReport(
        await loadClinicalAccessReport({
          organizationId,
          medicalRecordNumber: query.number.trim(),
          days: Number(query.days || 90),
        }),
      );
    } catch (e) {
      setReport(null);
      setError(e.message || 'Não foi possível consultar os acessos.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="status-success rounded-lg border p-2 text-sm">
          {notice}
        </p>
      )}
      <section className="rounded-2xl border bg-card p-5">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
          <ShieldAlert className="h-5 w-5 text-amber-600" />
          Acessos excepcionais a revisar
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Todo acesso de emergência (“quebra de vidro”) precisa de revisão posterior. Quem usou o
          acesso não pode revisá-lo.
        </p>
        {!queue ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            Carregando…
          </p>
        ) : queue.pending.length ? (
          <ul className="mt-3 space-y-2">
            {queue.pending.map((item) => (
              <li key={item.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {item.user_name} · prontuário {item.medical_record_number} ·{' '}
                      {item.patient_name}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Solicitado em {dt(item.requested_at)} · válido até {dt(item.expires_at)} ·{' '}
                      {item.accesses_in_window} acesso(s) na janela
                    </p>
                    <p className="mt-2">Justificativa: {item.justification}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => decide(item, 'validated')}>
                      Validar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => decide(item, 'questioned')}
                    >
                      Questionar
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum acesso excepcional pendente.</p>
        )}
        {queue?.reviewed?.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted-foreground">
              Revisados recentemente ({queue.reviewed.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {queue.reviewed.map((item) => (
                <li key={item.id} className="text-xs">
                  {REVIEW_LABELS[item.review_status] || item.review_status} · {item.user_name} ·
                  prontuário {item.medical_record_number} · revisado em {dt(item.reviewed_at)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-5">
        <h2 className="font-heading text-lg font-semibold">Quem acessou o prontuário</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Leituras, registros, exportações e acessos excepcionais de um paciente. Esta consulta
          também fica registrada.
        </p>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end"
          onSubmit={search}
        >
          <label className="text-sm font-medium">
            Número do prontuário
            <Input
              className="mt-1"
              required
              value={query.number}
              onChange={(e) => setQuery({ ...query, number: e.target.value })}
              placeholder="Ex.: DEMO-PR-001"
            />
          </label>
          <label className="text-sm font-medium">
            Período (dias)
            <Input
              className="mt-1"
              type="number"
              min="1"
              max="3650"
              value={query.days}
              onChange={(e) => setQuery({ ...query, days: e.target.value })}
            />
          </label>
          <Button type="submit" disabled={busy}>
            <Search className="mr-1 h-4 w-4" />
            Consultar
          </Button>
        </form>
        {report && (
          <div className="mt-4 space-y-3">
            <p className="text-sm">
              <strong>{report.patient.medical_record_number}</strong> · {report.patient.full_name} ·{' '}
              {report.total} acesso(s) nos últimos {report.days} dias
              {report.truncated ? ' (limite de exibição atingido)' : ''}
            </p>
            {report.by_user.length > 0 && (
              <ul className="grid gap-2 sm:grid-cols-2">
                {report.by_user.map((u) => (
                  <li key={u.user_id} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">{u.user_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {u.accesses} acesso(s) · último em {dt(u.last_access)}
                      {u.exceptional ? ` · ${u.exceptional} excepcional(is)` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2">Quando</th>
                    <th className="p-2">Quem</th>
                    <th className="p-2">Tipo</th>
                    <th className="p-2">Finalidade</th>
                  </tr>
                </thead>
                <tbody>
                  {report.accesses.map((a) => (
                    <tr key={a.id} className="border-t">
                      <td className="p-2">{dt(a.occurred_at)}</td>
                      <td className="p-2">{a.user_name}</td>
                      <td className="p-2">
                        {a.access_label}
                        {a.exceptional && (
                          <span className="status-warning ml-2 rounded-full border px-2 py-0.5 text-xs">
                            excepcional
                          </span>
                        )}
                      </td>
                      <td className="p-2">{a.purpose || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
