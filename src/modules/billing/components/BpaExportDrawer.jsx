import { useState } from 'react';
import { Download, FileWarning, ShieldCheck } from 'lucide-react';
import TaskDrawer from '@/components/common/TaskDrawer';
import { Button } from '@/components/ui/button';
import { exportBpaFile } from '@/modules/billing/services/billingService';

/**
 * Generates the BPA-I file of a checked internal batch, following the DATASUS text
 * layout. Either every line is complete and the file is offered for download, or
 * the missing data is listed per entry — never a partial file. Nothing is sent to
 * any external system.
 */
export default function BpaExportDrawer({ batch, open, onOpenChange }) {
  const [destinationName, setDestinationName] = useState('');
  const [destinationType, setDestinationType] = useState('M');
  const [ine, setIne] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const generate = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await exportBpaFile({ batchId: batch.id, destinationName, destinationType, ine }));
    } catch (err) {
      setError(err.message || 'Não foi possível gerar o arquivo BPA.');
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const blob = new Blob([result.file.content], { type: 'text/plain;charset=us-ascii' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = result.file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(href);
  };

  return (
    <TaskDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={`Arquivo BPA-I — lote ${batch?.batch_number || ''}`}
      description="Leiaute da interface texto do BPA (DATASUS, 09/07/2026). O arquivo é para conferência e importação no aplicativo BPA/SIA pelo responsável; o ETHRA não transmite."
      busy={busy}
      // A completed check/generation leaves nothing unsaved in this drawer.
      resetKey={result ? `${result.ready}-${result.file?.control || result.pending?.length}` : ''}
    >
      <div className="grid gap-3">
        <label className="text-sm font-medium">
          Órgão de saúde de destino
          <input
            value={destinationName}
            onChange={(e) => setDestinationName(e.target.value)}
            maxLength={40}
            placeholder="Ex.: Secretaria Municipal de Saúde"
            className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
        </label>
        <fieldset className="text-sm">
          <legend className="font-medium">Gestão de destino</legend>
          <div className="mt-1 flex gap-4">
            {[
              ['M', 'Municipal'],
              ['E', 'Estadual'],
            ].map(([value, label]) => (
              <label key={value} className="inline-flex items-center gap-2">
                <input
                  type="radio"
                  name="bpa-destination-type"
                  value={value}
                  checked={destinationType === value}
                  onChange={() => setDestinationType(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="text-sm font-medium">
          INE da equipe (quando aplicável)
          <input
            value={ine}
            onChange={(e) => setIne(e.target.value.replace(/\D/g, '').slice(0, 10))}
            inputMode="numeric"
            placeholder="Identificação Nacional de Equipes"
            className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            Campo marcado como obrigatório no leiaute a partir de 08/2015. Confirme com o gestor se
            se aplica a esta produção.
          </span>
        </label>
        <Button disabled={busy || !destinationName.trim()} onClick={generate}>
          {busy ? 'Verificando…' : 'Verificar dados e gerar arquivo'}
        </Button>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        {result && !result.ready && (
          <div className="status-warning rounded-xl border p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <FileWarning className="h-4 w-4" aria-hidden="true" />
              Arquivo não gerado: {result.pending.length} de {result.total_lines} lançamento(s) com
              dados obrigatórios pendentes.
            </p>
            <ul className="mt-2 space-y-1 text-xs">
              {result.pending.slice(0, 20).map((item) => (
                <li key={item.event_id}>
                  <strong>{item.procedure_code}</strong> •{' '}
                  {new Date(item.performed_at).toLocaleDateString('pt-BR')}:{' '}
                  {item.missing.join('; ')}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs">
              Nenhum arquivo parcial é produzido: um BPA com campos obrigatórios em branco seria
              rejeitado ou mal interpretado.
            </p>
          </div>
        )}

        {result?.ready && (
          <div className="status-success rounded-xl border p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Arquivo pronto: {result.file.lines} linha(s), {result.file.sheets} folha(s), controle{' '}
              {result.file.control}.
            </p>
            <p className="mt-1 text-xs">{result.notice}</p>
            <Button className="mt-3" variant="outline" onClick={download}>
              <Download aria-hidden="true" />
              Baixar {result.file.name}
            </Button>
          </div>
        )}
      </div>
    </TaskDrawer>
  );
}
