import { useState } from 'react';
import { BookOpen, ChevronRight, Download, FileText, ShieldCheck } from 'lucide-react';
import { useCortexAssistant } from './CortexAssistantProvider';
import { downloadReport } from './reportExport';

const kindLabels = {
  fact: 'Fato do sistema',
  guidance: 'Orientação documentada',
  calculation: 'Cálculo',
  estimate: 'Estimativa',
  inference: 'Insight / inferência',
};
const stateLabels = {
  answered: 'Respondido com fontes',
  partial: 'Resposta parcial',
  insufficient: 'Dados insuficientes',
  clarification: 'Precisamos identificar melhor',
  restricted: 'Acesso restrito',
  blocked: 'Operação não disponível',
};
const textValue = (value) =>
  value == null ? 'não informado' : Array.isArray(value) ? value.join(' · ') : String(value);
export default function CortexAnswer({ response, showExport = true }) {
  const assistant = useCortexAssistant();
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState('');
  const [feedback, setFeedback] = useState('');
  if (!response) return null;
  const sourceNumbers = new Map(response.sources.map((row, index) => [row.key, index + 1]));
  const follow = (action) => {
    if (action.kind === 'open_route') {
      assistant.navigateToRoute(action.route);
      return;
    }
    if (action.kind === 'clarify') {
      void assistant.runQuestion(action.prompt, { reference: action.reference });
      return;
    }
    void assistant.navigateToRecord(action.reference);
  };
  const exportFile = async (format) => {
    setExporting(true);
    setExportError('');
    try {
      const report = await assistant.createReport();
      downloadReport(report, format);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="cxa-answer">
      <div className="cxa-answer-meta">
        <span>
          <ShieldCheck size={12} />
          {stateLabels[response.status] || response.status}
        </span>
        <span>{response.sources.length} fonte(s)</span>
      </div>
      <p className="cxa-base-date">
        Dados consultados em {response.asOf.slice(0, 10)} · {response.unitLabel || response.unitId}{' '}
        · perfil {response.personaLabel || response.personaId}
      </p>
      {response.results.map((result, index) => (
        <section className="cxa-result" key={index}>
          <h3>{result.title}</h3>
          {result.facts.map((fact) => (
            <div key={fact.id} className={`cxa-fact cxa-fact-${fact.kind}`}>
              <span className="cxa-fact-kind">{kindLabels[fact.kind] || fact.kind}</span>
              <p>{fact.text}</p>
              <details className="cxa-fact-sources">
                <summary>Fontes verificáveis · {fact.evidenceKeys.length}</summary>
                <div>
                  {fact.evidenceKeys.map((key) => (
                    <span key={key}>
                      [{String(sourceNumbers.get(key) || '—')}]{' '}
                      {response.sources.find((row) => row.key === key)?.label || key}
                    </span>
                  ))}
                </div>
              </details>
            </div>
          ))}
          {result.tables
            .filter((table) => table.rows.length > 0)
            .map((table, i) => (
              <details className="cxa-table" key={i} open={table.rows.length <= 5}>
                <summary>
                  <FileText size={13} />
                  {table.title} <small>{table.rows.length} linhas</small>
                </summary>
                <div className="cxa-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {table.columns.map((column) => (
                          <th key={column.key}>{column.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, j) => (
                        <tr key={j}>
                          {table.columns.map((column) => (
                            <td key={column.key}>{textValue(row[column.key])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          {result.limitations.length > 0 && (
            <details
              className="cxa-limits"
              open={['restricted', 'blocked', 'insufficient', 'clarification'].includes(
                result.status,
              )}
            >
              <summary>Limites, metodologia e cuidados</summary>
              {result.limitations.map((limit, i) => (
                <p key={i}>{limit}</p>
              ))}
            </details>
          )}
          {result.actions.length > 0 && (
            <div className="cxa-actions">
              {result.actions.map((action, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => follow(action)}
                  disabled={assistant.busy}
                >
                  <ChevronRight size={12} />
                  {action.label}
                </button>
              ))}
            </div>
          )}
        </section>
      ))}
      {response.suggestions?.length > 0 && (
        <div className="cxa-actions" aria-label="Continuar a consulta">
          {response.suggestions.map((suggestion) => (
            <button
              key={suggestion.question}
              type="button"
              disabled={assistant.busy}
              onClick={() => void assistant.runQuestion(suggestion.question)}
            >
              {suggestion.label}
            </button>
          ))}
        </div>
      )}
      {response.limitedPlan && (
        <p className="cxa-warning">
          A consulta ampla foi limitada a quatro frentes. Detalhe um domínio para continuar.
        </p>
      )}
      {response.resolver && (
        <section className="cxa-result" aria-label="Resultado do suporte">
          <h3>Próximo passo</h3>
          <p>
            {response.resolver.outcome === 'requires_human'
              ? 'Este caso precisa da pessoa responsável indicada no diagnóstico.'
              : 'Siga a orientação e confirme se conseguiu continuar.'}
          </p>
          {assistant.bootstrap?.features?.safeRemediation &&
            response.resolver.safeActions?.length > 0 && (
              <div className="cxa-actions">
                {response.resolver.safeActions.map((action) => (
                  <button
                    type="button"
                    key={action}
                    disabled={assistant.busy}
                    onClick={() => assistant.resolveSafely(action)}
                  >
                    {
                      {
                        clear_context: 'Limpar contexto desta conversa',
                        refresh_workspace: 'Atualizar contexto',
                        retry_read: 'Repetir leitura',
                      }[action]
                    }
                  </button>
                ))}
              </div>
            )}
          <div className="cxa-actions">
            {['resolved', 'unresolved'].map((value) => (
              <button
                type="button"
                key={value}
                disabled={Boolean(feedback) || assistant.busy}
                onClick={async () => {
                  try {
                    await assistant.reportResolution(response.requestId, value);
                    setFeedback(value);
                  } catch (err) {
                    setExportError(err.message);
                  }
                }}
              >
                {value === 'resolved' ? 'Consegui resolver' : 'Ainda preciso de ajuda'}
              </button>
            ))}
          </div>
          {feedback && (
            <p role="status">
              {feedback === 'resolved'
                ? 'Resolução confirmada por você.'
                : 'Registrado como não resolvido. O problema permanece aberto.'}
            </p>
          )}
          {response.supportPackage && (
            <details className="cxa-evidence">
              <summary>Pacote mínimo para o suporte</summary>
              <p>
                Contém unidade, rota, horário, motivo e consultas realizadas. Revise antes de
                compartilhar.
              </p>
              <pre className="max-w-full overflow-auto whitespace-pre-wrap break-words">
                {JSON.stringify(response.supportPackage, null, 2)}
              </pre>
              <button
                type="button"
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(response.supportPackage, null, 2)], {
                      type: 'application/json',
                    }),
                  );
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'ethra-suporte-' + response.requestId + '.json';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Baixar pacote de suporte
              </button>
            </details>
          )}
        </section>
      )}
      <details className="cxa-evidence">
        <summary>
          Consultas realizadas ·{' '}
          {
            (response.trace || []).filter(
              (row) => row.type === 'tool.result' || row.type === 'tool.denied',
            ).length
          }
        </summary>
        {(response.trace || [])
          .filter((row) => row.type === 'tool.result' || row.type === 'tool.denied')
          .map((row) => (
            <p key={row.id}>
              {row.domain} · {row.toolId} · {row.status} · {row.durationMs || 0} ms
              {row.regions?.length ? ' · ' + row.regions.map((region) => region.id).join(', ') : ''}
            </p>
          ))}
      </details>
      <p className="cxa-provider-state">{response.providerNotice}</p>
      {response.audit?.notice && <p className="cxa-warning">{response.audit.notice}</p>}
      <details className="cxa-evidence">
        <summary>
          <BookOpen size={13} />
          Origem dos registros · {response.sources.length}
        </summary>
        <div className="cxa-evidence-list">
          {response.sources.map((source, index) => (
            <div key={source.key}>
              <strong>
                [{index + 1}] {source.label}
              </strong>
              <small>
                {source.entity} · {source.id}
              </small>
              <small>Campos: {(source.fields || []).join(', ') || 'projeção autorizada'}</small>
              <small>
                {source.asOf} · {source.origin}
              </small>
            </div>
          ))}
        </div>
      </details>
      {showExport && assistant.bootstrap?.canExport && (
        <div className="cxa-export">
          <button
            type="button"
            onClick={() => exportFile('csv')}
            disabled={exporting || assistant.busy}
          >
            <Download size={13} />
            {exporting ? 'Revalidando…' : 'CSV com fontes'}
          </button>
          <button
            type="button"
            onClick={() => exportFile('html')}
            disabled={exporting || assistant.busy}
          >
            <FileText size={13} />
            Relatório para impressão
          </button>
          <small>
            Refaz a consulta, revalida unidade e permissões e registra a exportação antes de gerar o
            arquivo.
          </small>
        </div>
      )}
      {exportError && (
        <p role="alert" className="cxa-warning">
          {exportError}
        </p>
      )}
    </div>
  );
}
