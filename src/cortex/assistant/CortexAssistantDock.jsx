import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowUpRight, Bot, Maximize2, Minimize2, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { useCortexAssistant } from './CortexAssistantProvider';
import CortexAnswer from './CortexAnswer';
import { EthraMark } from '@/components/app/BrandLockup';

export default function CortexAssistantDock() {
  const a = useCortexAssistant();
  const { pathname } = useLocation();
  const [question, setQuestion] = useState('');
  const input = useRef(null),
    panel = useRef(null),
    trigger = useRef(null);
  useEffect(() => {
    setQuestion('');
  }, [a.selectionKey]);
  useEffect(() => {
    if (a.dockOpen) input.current?.focus();
    const close = (event) => {
      if (event.key === 'Escape' && a.dockOpen) {
        a.setDockOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [a.dockOpen]);
  useEffect(() => {
    if (a.dockOpen && panel.current)
      panel.current.scrollTo({
        top: panel.current.scrollHeight,
        behavior: 'auto',
      });
  }, [a.messages.length, a.dockOpen]);
  const submit = async (event) => {
    event.preventDefault();
    const value = question;
    if (!value.trim()) return;
    setQuestion('');
    await a.runQuestion(value);
  };
  const suggestions =
    a.pageContext?.record?.entity === 'Process'
      ? ['Qual o protocolo deste processo?', 'A que setor foi encaminhado?']
      : a.pageContext?.record?.entity === 'InventoryProduct'
        ? ['Qual o saldo e consumo deste produto?', 'Qual a cobertura e necessidade de reposição?']
        : ['O que precisa da minha atenção agora?', 'Quais consultas posso fazer?'];
  if (pathname === '/cortex') return null;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`cxa-launcher ${a.busy ? 'working' : ''}`}
        aria-label={a.dockOpen ? 'Recolher assistente Cortex' : 'Abrir assistente Cortex'}
        aria-expanded={a.dockOpen}
        onClick={() => a.setDockOpen(!a.dockOpen)}
      >
        <EthraMark size={25} />
        <span>Cortex</span>
        <i />
      </button>
      {a.dockOpen && (
        <aside
          className={`cxa-dock ${a.expanded ? 'expanded' : ''}`}
          role="dialog"
          aria-label="Assistente contextual ETHRA Cortex"
          aria-modal="false"
        >
          <header className="cxa-dock-head">
            <div>
              <EthraMark size={27} />
              <span>
                ETHRA <b>CORTEX</b>
                <small>Inteligência contextual · ETHRA Governança</small>
              </span>
            </div>
            <div className="cxa-icon-actions">
              <button
                type="button"
                aria-label="Limpar conversa"
                title="Limpar conversa"
                onClick={a.clearConversation}
              >
                <Trash2 size={15} />
              </button>
              <button
                type="button"
                aria-label={a.expanded ? 'Reduzir pesquisa' : 'Ampliar pesquisa'}
                onClick={() => a.setExpanded(!a.expanded)}
              >
                {a.expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                type="button"
                aria-label="Fechar assistente"
                onClick={() => a.setDockOpen(false)}
              >
                <X size={17} />
              </button>
            </div>
          </header>
          <div className="cxa-context">
            <span>
              {a.bootstrap?.persona?.label || 'Preparando perfil'} ·{' '}
              {a.bootstrap?.unit?.code || a.bootstrap?.unit?.name || 'unidade ativa'}
            </span>
            <strong>
              {a.pageContext?.record
                ? a.bootstrap?.records.find((row) => row.id === a.pageContext.record.id)?.label ||
                  `${a.pageContext.record.entity} · ${a.pageContext.record.id}`
                : 'Sem registro selecionado — consulta geral'}
            </strong>
            <small>O contexto fornece referências; não copia o conteúdo privado da página.</small>
          </div>
          <div className="cxa-messages" ref={panel}>
            {a.loading && (
              <p role="status" className="cxa-empty">
                <RefreshCw size={18} />
                Carregando consultas disponíveis…
              </p>
            )}
            {!a.loading && !a.messages.length && (
              <div className="cxa-welcome">
                <Bot size={25} />
                <h2>O que você precisa entender?</h2>
                <p>
                  Consulte o registro aberto, compare histórico ou peça um relatório. Cada conclusão
                  mostra fonte e limite.
                </p>
                <div className="cxa-suggestions">
                  {suggestions.map((value) => (
                    <button
                      type="button"
                      key={value}
                      onClick={() => a.runQuestion(value)}
                      disabled={!a.bootstrap}
                    >
                      {value}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                </div>
                <p className="cxa-warning">
                  O Cortex respeita seu perfil, sua unidade e as concessões assistenciais.
                  Informações clínicas só são consultadas quando seu acesso clínico autoriza.
                </p>
              </div>
            )}
            {a.messages.map((message, index) => (
              <article key={message.id} className={`cxa-message ${message.role}`}>
                {message.role === 'user' ? (
                  <p>{message.text}</p>
                ) : message.role === 'error' ? (
                  <p role="alert">{message.text}</p>
                ) : index === a.messages.length - 1 ? (
                  <CortexAnswer response={message.result} />
                ) : (
                  <details>
                    <summary>
                      {message.result.results[0]?.title || 'Consulta anterior'} ·{' '}
                      {message.result.status}
                    </summary>
                    <CortexAnswer response={message.result} showExport={false} />
                  </details>
                )}
              </article>
            ))}
            {a.busy && (
              <div className="cxa-thinking" role="status">
                <span />
                <span />
                <span />
                <p>Conectando dados, referências e cálculos autorizados…</p>
              </div>
            )}
          </div>
          {a.error && (
            <div className="cxa-error" role="alert">
              {a.error}
              {!a.bootstrap && (
                <button type="button" onClick={a.reload}>
                  Tentar novamente
                </button>
              )}
            </div>
          )}
          <form className="cxa-compose" onSubmit={submit}>
            <label htmlFor="cortex-dock-question" className="sr-only">
              Pergunta ao assistente contextual
            </label>
            <textarea
              ref={input}
              id="cortex-dock-question"
              rows={2}
              maxLength={2000}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (!a.busy && question.trim()) {
                    const value = question;
                    setQuestion('');
                    void a.runQuestion(value);
                  }
                }
              }}
              disabled={a.busy || !a.bootstrap}
              placeholder="Pergunte sobre este contexto…"
            />
            <button
              type="submit"
              aria-label="Consultar com Cortex"
              disabled={a.busy || !a.bootstrap || !question.trim()}
            >
              <Send size={17} />
            </button>
          </form>
          <footer className="cxa-dock-foot">
            <span>
              {a.useAI && a.bootstrap?.semantic.authenticated
                ? 'Interpretação por IA solicitada'
                : 'Interpretação local limitada'}
            </span>
            <span>Somente leitura</span>
          </footer>
        </aside>
      )}
    </>
  );
}
