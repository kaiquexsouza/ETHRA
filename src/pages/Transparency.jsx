import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, UploadCloud } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  loadTransparencyWorkspace,
  queuePublication,
  updatePublicationStatus,
} from '@/modules/governance/services/governanceService';
import { appPrompt } from '@/components/common/AppDialog';

const fmt = (v) => (v ? new Date(v).toLocaleString('pt-BR') : '—');
const dateOnly = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR') : '—');
const statusLabel = {
  pending_review: 'Aguardando revisão',
  approved: 'Aprovado para publicar',
  published: 'Publicado',
  failed: 'Falha',
  not_applicable: 'Não aplicável',
};
const extLabel = {
  not_applicable: 'N/A',
  pending: 'Pendente',
  submitted: 'Enviado',
  confirmed: 'Confirmado',
  failed: 'Falha',
};

export default function Transparency() {
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const canManage = effectiveIsAdmin || hasPermission('transparency.manage');
  const [rows, setRows] = useState([]),
    [contracts, setContracts] = useState([]),
    [docs, setDocs] = useState([]),
    [partnerships, setPartnerships] = useState([]);
  const [source, setSource] = useState({
    type: 'contract',
    id: '',
    partnership_id: '',
    due_date: '',
    notes: '',
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const load = async () => {
    setBusy(true);
    setError('');
    try {
      const { queue, contracts, documents, partnerships } = await loadTransparencyWorkspace();
      setRows(queue);
      setContracts(contracts);
      setDocs(documents);
      setPartnerships(partnerships);
    } catch (e) {
      setError(e.message || 'Não foi possível carregar a fila de transparência.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const candidates = useMemo(
    () => (source.type === 'contract' ? contracts : docs),
    [source.type, contracts, docs],
  );
  const selected = candidates.find((x) => x.id === source.id);
  const existingIds = useMemo(
    () => new Set(rows.map((r) => `${r.source_entity_type}:${r.source_entity_id}`)),
    [rows],
  );
  const pending = rows.filter((r) => !['published', 'not_applicable'].includes(r.status));

  const enqueue = async (e) => {
    e.preventDefault();
    if (!canManage || !selected) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const isContract = source.type === 'contract';
      const title = isContract
        ? `Contrato ${selected.contract_number} — ${selected.supplier_name}`
        : `${selected.name || selected.document_type}`;
      await queuePublication({
        organizationId: selected.organization_id || user.organization_id,
        unitId: selected.unit_id || '',
        partnershipId: source.partnership_id,
        sourceEntityType: source.type,
        sourceEntityId: selected.id,
        title,
        category: isContract ? 'contrato' : 'documento_institucional',
        factDate: (
          selected.signature_date ||
          selected.issue_date ||
          selected.start_date ||
          ''
        ).slice(0, 10),
        dueDate: source.due_date,
        fileUri: isContract ? '' : selected.file_uri || '',
        fileName: isContract ? '' : selected.file_name || '',
        tceStatus: 'pending',
        sghStatus:
          source.partnership_id &&
          partnerships.find((p) => p.id === source.partnership_id)?.legal_regime === 'OSS'
            ? 'pending'
            : 'not_applicable',
        user,
        notes: source.notes,
      });
      setNotice('Item incluído na fila de publicação com rastreabilidade.');
      setSource({ type: 'contract', id: '', partnership_id: '', due_date: '', notes: '' });
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível incluir na fila.');
    } finally {
      setBusy(false);
    }
  };
  const change = async (row, status) => {
    if (!canManage) return;
    setBusy(true);
    setError('');
    try {
      let portalReference = '';
      if (status === 'published')
        portalReference =
          (await appPrompt(
            'Referência/URL ou identificador da publicação (opcional):',
            row.portal_reference || '',
          )) || '';
      await updatePublicationStatus({ row, status, portalReference, user });
      await load();
    } catch (e) {
      setError(e.message || 'Não foi possível atualizar a publicação.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Transparência e publicidade"
        title="Fila de publicação"
        description="Camada de controle entre documentos oficiais e os canais externos. A publicação automática no site, TCE/GO ou SGH só deve ser ativada após integração e homologação; até lá o ETHRA controla revisão, aprovação, envio e evidências."
        action={
          <Button variant="outline" onClick={load} disabled={busy}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        }
      />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {!canManage && (
        <div className="mb-4 rounded-xl border bg-muted/25 p-3 text-sm text-muted-foreground">
          Modo consulta. Aprovação e publicação exigem permissão de transparência.
        </div>
      )}
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Metric label="Na fila" value={rows.length} />
        <Metric label="Pendentes" value={pending.length} />
        <Metric label="Publicados" value={rows.filter((r) => r.status === 'published').length} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4 text-primary" />
            <h2 className="font-heading text-lg font-semibold">Incluir na fila</h2>
          </div>
          <form onSubmit={enqueue} className="mt-4 grid gap-3">
            <label className="text-sm font-medium">
              Origem
              <select
                value={source.type}
                onChange={(e) => setSource({ ...source, type: e.target.value, id: '' })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              >
                <option value="contract">Contrato vigente</option>
                <option value="institutional_document">Alvará / documento institucional</option>
              </select>
            </label>
            <label className="text-sm font-medium">
              Documento
              <select
                required
                value={source.id}
                onChange={(e) => setSource({ ...source, id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              >
                <option value="">Selecione</option>
                {candidates.map((x) => (
                  <option
                    key={x.id}
                    value={x.id}
                    disabled={existingIds.has(`${source.type}:${x.id}`)}
                  >
                    {source.type === 'contract'
                      ? `${x.contract_number} — ${x.supplier_name}`
                      : `${x.name || x.document_type}${existingIds.has(`${source.type}:${x.id}`) ? ' • já na fila' : ''}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Parceria relacionada
              <select
                value={source.partnership_id}
                onChange={(e) => setSource({ ...source, partnership_id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              >
                <option value="">Sem vínculo definido</option>
                {partnerships.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legal_regime} • {p.instrument_number}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Prazo interno para publicação
              <input
                type="date"
                value={source.due_date}
                onChange={(e) => setSource({ ...source, due_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Observações
              <textarea
                rows={3}
                value={source.notes}
                onChange={(e) => setSource({ ...source, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background p-3 font-normal"
              />
            </label>
            <Button disabled={busy || !canManage || !source.id}>Adicionar à fila</Button>
          </form>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                Controle de evidências
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">Itens para transparência</h2>
            </div>
            <span className="rounded-full border bg-muted/25 px-3 py-1 text-xs font-semibold">
              {rows.length}
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                Fila vazia.
              </div>
            ) : (
              rows.map((r) => (
                <div key={r.id} className="rounded-xl border p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{r.title}</p>
                        <StatusBadge className="rounded-full border bg-muted/20 px-2 py-0.5 text-[10px] font-semibold">
                          {statusLabel[r.status] || r.status}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {r.category || r.source_entity_type} • fato {dateOnly(r.fact_date)}
                        {r.due_date ? ` • prazo ${dateOnly(r.due_date)}` : ''}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-full border px-2 py-1">
                          TCE: {extLabel[r.tce_status] || r.tce_status}
                        </span>
                        <span className="rounded-full border px-2 py-1">
                          SGH: {extLabel[r.sgh_status] || r.sgh_status}
                        </span>
                        {r.portal_published_at && (
                          <span className="rounded-full border px-2 py-1">
                            Portal: {fmt(r.portal_published_at)}
                          </span>
                        )}
                      </div>
                      {r.portal_reference && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          <ExternalLink className="mr-1 inline h-3 w-3" />
                          Referência: {r.portal_reference}
                        </p>
                      )}
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {r.status === 'pending_review' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => change(r, 'approved')}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Aprovar
                          </Button>
                        )}
                        {r.status === 'approved' && (
                          <Button size="sm" disabled={busy} onClick={() => change(r, 'published')}>
                            Registrar publicação
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
function Metric({ label, value }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
