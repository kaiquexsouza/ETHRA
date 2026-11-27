import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PdfFileInput from '@/components/common/PdfFileInput';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  addRequestDocument,
  loadRequestDocuments,
} from '@/modules/processes/services/processRequestDocumentService';

/**
 * Attachments of the requesting sector. Every authorized participant of the process
 * reads them along the flow; only the requester (or an administrator) adds versions
 * while the process is open. The server revalidates the movement.
 */
/** @param {{ process: any, user: any, isAdmin?: boolean, onChanged?: () => any, compact?: boolean }} props */
export default function ProcessRequestDocuments({
  process,
  user,
  isAdmin = false,
  onChanged = undefined,
  compact = false,
}) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Justificativa / especificação técnica');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const closed =
    ['rejected', 'cancelled', 'completed'].includes(process.status) ||
    ['paid', 'closed'].includes(process.current_stage);
  const canUpload = !closed && (isAdmin || user?.id === process.requester_user_id);

  const load = () =>
    loadRequestDocuments(process.id)
      .then(setDocs)
      .catch(() => setError('Não foi possível carregar os anexos da solicitação.'))
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, [process.id]);

  const submit = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await addRequestDocument({ process, user, file, documentName: name });
      setFile(null);
      setOpen(false);
      setNotice('PDF anexado e registrado na linha do tempo.');
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível anexar o PDF.');
    } finally {
      setBusy(false);
    }
  };

  const view = async (doc) => {
    try {
      setError('');
      await openPrivateFile(doc.file_uri);
    } catch (err) {
      setError(err.message || 'Não foi possível abrir o arquivo.');
    }
  };

  return (
    <section className={`rounded-xl border bg-card ${compact ? 'p-4' : 'p-6'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
            <Paperclip className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Documentos da solicitação
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Anexos do setor solicitante, visíveis aos setores que atuam neste protocolo. Novas
            versões não apagam as anteriores.
          </p>
        </div>
        {canUpload && !open && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            <Paperclip aria-hidden="true" />
            Anexar PDF
          </Button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="status-success mt-3 rounded-lg border px-3 py-2 text-sm">
          {notice}
        </p>
      )}

      {open && canUpload && (
        <div className="mt-4 grid gap-3 rounded-xl border bg-muted/15 p-4 md:grid-cols-2">
          <label className="text-sm font-medium">
            Nome do documento
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm"
            />
          </label>
          <PdfFileInput label="Arquivo" file={file} onChange={setFile} disabled={busy} />
          <div className="flex flex-wrap justify-end gap-2 md:col-span-2">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setFile(null);
              }}
            >
              Cancelar
            </Button>
            <Button disabled={busy || !file || !name.trim()} onClick={submit}>
              {busy ? 'Enviando…' : 'Salvar anexo'}
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando anexos…</p>
        ) : docs.length === 0 ? (
          <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
            Nenhum PDF anexado à solicitação.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {docs.map((doc) => (
              <li key={doc.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                <FileText className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{doc.document_name}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {doc.file_name} • {doc.notes || 'Versão 1'} • {doc.uploaded_by_name} •{' '}
                    {new Date(doc.uploaded_at).toLocaleString('pt-BR')}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => view(doc)}>
                  <ExternalLink aria-hidden="true" />
                  Abrir
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
