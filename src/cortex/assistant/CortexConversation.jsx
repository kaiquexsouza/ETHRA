import { useEffect, useRef, useState } from 'react';
import { useCortexAssistant } from './CortexAssistantProvider';
import CortexAnswer from './CortexAnswer';
export default function CortexConversation({ onPresentation }) {
  const a = useCortexAssistant();
  const [text, setText] = useState('');
  const end = useRef(null);
  useEffect(() => {
    end.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [a.messages.length, a.busy]);
  const ask = async (question) => {
    if (a.busy || a.loading) return;
    setText('');
    await a.runQuestion(question);
  };
  return (
    <section className="cxa-conversation mx-auto flex max-w-5xl flex-col gap-4 rounded-2xl border bg-card p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Converse com o ETHRA Cortex</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {a.bootstrap?.unit?.name || 'Conectando…'} ·{' '}
            {a.bootstrap?.persona?.label || 'Perfil da sessão'}
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <button onClick={a.clearConversation}>Nova conversa</button>
          <button onClick={onPresentation}>Modo apresentação</button>
        </div>
      </header>
      <div className="min-h-[40vh] max-h-[65vh] space-y-5 overflow-y-auto" aria-live="polite">
        {!a.messages.length && (
          <div className="space-y-4 py-8">
            <h2 className="text-lg">Como posso ajudar?</h2>
            <p>
              Consulte informações do hospital, acompanhe pendências e descubra quais consultas
              estão disponíveis no seu perfil.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                'Temos compras paradas?',
                'Temos pacientes no hospital neste momento?',
                'O que precisa da minha atenção agora?',
                'O que você pode consultar?',
              ].map((q) => (
                <button
                  className="rounded-xl border p-3 text-left text-sm hover:bg-muted"
                  disabled={a.loading || a.busy}
                  key={q}
                  onClick={() => void ask(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {a.messages.map((message) => (
          <article
            key={message.id}
            className={
              message.role === 'user'
                ? 'ml-auto max-w-[85%] rounded-xl bg-muted p-4'
                : 'rounded-xl border p-4'
            }
          >
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              {message.role === 'user' ? 'Você' : 'Cortex'}
            </p>
            {message.result ? (
              <>
                <CortexAnswer response={message.result} showExport={false} />
                <details className="mt-3 text-xs text-muted-foreground">
                  <summary>Consultas e fontes</summary>
                  {message.result.trace.map((event) => (
                    <p key={event.id}>{event.message}</p>
                  ))}
                </details>
              </>
            ) : (
              <p className="whitespace-pre-wrap">{message.text}</p>
            )}
          </article>
        ))}
        {a.busy && (
          <p role="status" className="animate-pulse">
            Consultando as fontes autorizadas do ETHRA…
          </p>
        )}
        <div ref={end} />
      </div>
      {a.error && (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          <p>{a.error}</p>
          <button
            type="button"
            className="rounded-lg border px-3 py-2"
            disabled={a.loading || a.busy}
            onClick={() => void a.reload()}
          >
            Atualizar contexto
          </button>
        </div>
      )}
      <form
        className="flex gap-2 rounded-xl border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void ask(text);
        }}
      >
        <textarea
          aria-label="Mensagem para o Cortex"
          className="min-h-12 flex-1 resize-none bg-transparent outline-none"
          value={text}
          maxLength={2000}
          placeholder="Pergunte sobre o hospital…"
          disabled={a.loading || a.busy}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (text.trim()) void ask(text);
            }
          }}
        />
        <button
          className="rounded-lg bg-primary px-4 text-primary-foreground disabled:opacity-40"
          disabled={!text.trim() || a.loading || a.busy}
        >
          Enviar
        </button>
      </form>
      <p className="text-xs text-muted-foreground">
        Somente consulta · respostas com fontes · trocar unidade ou perfil inicia outra conversa.
      </p>
    </section>
  );
}
