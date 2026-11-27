import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, FileText, Upload, ExternalLink, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { daysUntil } from '@/lib/deadlines';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  CONTRACT_REQUIRED_DOCUMENTS,
  requiredContractDocumentCodes,
} from '@/modules/contracts/config/contractConfig';
import {
  loadContractRequirementDocuments,
  uploadContractRequirement,
} from '@/modules/contracts/services/contractRequirementService';

export default function ProcessDocumentManager({
  process,
  user,
  onChanged,
  serviceKind = 'general',
}) {
  const [docs, setDocs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({
    issuer: '',
    issue_date: '',
    expiry_date: '',
    notes: '',
    file: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () => loadContractRequirementDocuments(process.id).then(setDocs);
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar os documentos deste processo.'));
  }, [process.id]);

  const latestByType = useMemo(() => {
    const map = {};
    [...docs]
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
      .forEach((d) => {
        if (!map[d.document_type]) map[d.document_type] = d;
      });
    return map;
  }, [docs]);

  const finalStage = [
    'formalization',
    'signatures',
    'active_contract',
    'contract_monitoring',
    'renewal',
    'closed',
  ].includes(process.current_stage);
  const requiredCodes = new Set(requiredContractDocumentCodes(serviceKind));
  const uploadedCount = CONTRACT_REQUIRED_DOCUMENTS.filter((d) => latestByType[d.code]).length;
  const requiredUploadedCount = [...requiredCodes].filter((code) => latestByType[code]).length;

  const startUpload = (doc) => {
    setSelected(doc);
    setForm({ issuer: '', issue_date: '', expiry_date: '', notes: '', file: null });
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!selected || !form.file || !user) return;
    setBusy(true);
    setError('');
    try {
      await uploadContractRequirement({ process, user, requirement: selected, form });
      setSelected(null);
      setForm({ issuer: '', issue_date: '', expiry_date: '', notes: '', file: null });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível anexar o documento.');
    } finally {
      setBusy(false);
    }
  };

  const view = async (doc) => {
    try {
      setError('');
      await openPrivateFile(doc.file_uri || doc.file_url);
    } catch (err) {
      setError(err.message || 'Não foi possível abrir o arquivo.');
    }
  };

  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Documentação obrigatória
          </p>
          <h2 className="mt-1 font-heading text-lg font-semibold">Checklist da contratação</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
            Os PDFs ficam em armazenamento privado e cada inclusão gera movimentação e assinatura
            eletrônica no histórico do processo.
          </p>
        </div>
        <div className="rounded-xl border bg-muted/25 px-4 py-3 text-right">
          <p className="text-xs text-muted-foreground">Obrigatórios nesta natureza</p>
          <p className="mt-1 text-xl font-semibold">
            {requiredUploadedCount}/{requiredCodes.size}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {uploadedCount} documento(s) cadastrado(s) no total
          </p>
        </div>
      </div>
      {error && (
        <div className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="mt-5 divide-y rounded-xl border">
        {CONTRACT_REQUIRED_DOCUMENTS.map((item) => {
          const doc = latestByType[item.code];
          const blocked = item.finalOnly && !finalStage && !doc;
          const expired = doc?.expiry_date && daysUntil(doc.expiry_date) < 0;
          return (
            <div key={item.code} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${doc ? (expired ? 'bg-destructive/8 text-destructive' : 'bg-emerald-50 text-emerald-700') : 'bg-muted text-muted-foreground'}`}
              >
                {doc ? (
                  expired ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )
                ) : (
                  <FileText className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {item.label}
                  {!requiredCodes.has(item.code) && !item.finalOnly && (
                    <span className="rounded-full border bg-muted/35 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Quando aplicável
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {doc
                    ? `${doc.file_name || 'PDF anexado'}${doc.expiry_date ? ` • vence em ${new Date(`${doc.expiry_date}T00:00:00`).toLocaleDateString('pt-BR')}` : ''}`
                    : blocked
                      ? 'Disponível a partir da etapa de formalização/assinaturas'
                      : item.helper || 'Documento obrigatório'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {doc && (
                  <Button size="sm" variant="outline" onClick={() => view(doc)}>
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Visualizar
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={doc ? 'outline' : 'default'}
                  disabled={blocked}
                  onClick={() => startUpload(item)}
                >
                  <Upload className="mr-1.5 h-3.5 w-3.5" />
                  {doc ? 'Substituir / nova versão' : 'Anexar PDF'}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {selected && (
        <form
          onSubmit={submit}
          className="mt-5 rounded-xl border border-[#189bd2]/20 bg-[#189bd2]/[0.025] p-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#1689b9]">
                Novo documento
              </p>
              <h3 className="mt-1 font-semibold">{selected.label}</h3>
            </div>
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setSelected(null)}
            >
              Fechar
            </button>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium md:col-span-2">
              Arquivo PDF
              <input
                required
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5"
              />
            </label>
            <label className="text-sm font-medium">
              Órgão / emissor
              <input
                value={form.issuer}
                onChange={(e) => setForm({ ...form, issuer: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: Receita Federal"
              />
            </label>
            <label className="text-sm font-medium">
              Data de emissão
              <input
                type="date"
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Data de validade
              <input
                type="date"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Deixe em branco quando o documento não possuir validade.
              </span>
            </label>
            <label className="text-sm font-medium">
              Observação
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <Button disabled={busy || !form.file}>
              {busy ? (
                <>
                  <Clock3 className="mr-2 h-4 w-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                'Salvar documento'
              )}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
