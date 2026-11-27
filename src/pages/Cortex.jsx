import CortexConversation from '@/cortex/assistant/CortexConversation';
import { lazy, Suspense, useMemo, useState } from 'react';
import {
  Activity,
  BrainCircuit,
  CircleDot,
  Database,
  LoaderCircle,
  LockKeyhole,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCortexAssistant } from '@/cortex/assistant';
import CortexAnswer from '@/cortex/assistant/CortexAnswer';
import { CORTEX_DOMAINS, DOMAIN_MAP } from '@/cortex/config/domains';
import '@/cortex/visual/cortexPage.css';
import '@/cortex/visual/neuralResponsive.css';

const CortexBrain = lazy(() => import('@/cortex/visual/CortexBrain'));

const QUICK_QUESTIONS = [
  'O que precisa da minha atenção agora?',
  'Quais contratos vencem nos próximos 60 dias?',
  'Quais itens estão em risco de estoque?',
  'Quais pendências financeiras existem?',
  'Como está o faturamento desta unidade?',
];

const traceLabels = {
  'request.received': 'Pergunta recebida',
  'context.loaded': 'Contexto autorizado',
  'query.planned': 'Consulta planejada',
  'agent.activated': 'Domínio ativado',
  'domain.connected': 'Evidências conectadas',
  'tool.result': 'Consulta concluída',
  'tool.started': 'Consulta iniciada',
  'tool.denied': 'Consulta restrita',
  'response.completed': 'Resposta concluída',
};

function DomainRail({ tools, activeDomains, selectedDomain, onSelect }) {
  const counts = useMemo(() => {
    const result = {};
    for (const tool of tools || []) result[tool.domain] = (result[tool.domain] || 0) + 1;
    return result;
  }, [tools]);

  return (
    <aside className="cortex-domain-rail cortex-glass p-2.5" aria-label="Domínios do Cortex">
      <div className="px-2 pb-2 pt-1">
        <p className="text-[8px] font-bold uppercase tracking-[.18em] text-[#638595]">
          Domínios autorizados
        </p>
        <p className="mt-1 text-[10px] leading-4 text-[#7896a2]">
          O cérebro acende somente o que a sessão pode consultar.
        </p>
      </div>
      <div className="space-y-1">
        {CORTEX_DOMAINS.map((domain) => {
          const count = counts[domain.id] || 0;
          const active = activeDomains.includes(domain.id);
          const selected = selectedDomain === domain.id;
          return (
            <button
              type="button"
              key={domain.id}
              onClick={() => onSelect(domain.id)}
              disabled={!count}
              className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                selected
                  ? 'border-white/15 bg-white/[.07]'
                  : 'border-transparent hover:bg-white/[.04]'
              } ${!count ? 'opacity-35' : ''}`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  background: domain.color,
                  boxShadow: active ? `0 0 11px ${domain.color}` : 'none',
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-semibold text-[#bad0d7]">
                  {domain.label}
                </span>
                <span className="block text-[8px] uppercase tracking-[.1em] text-[#587684]">
                  {domain.macro}
                </span>
              </span>
              <span className="rounded border border-white/[.08] px-1.5 py-0.5 font-mono text-[8px] text-[#6e919e]">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function TraceRail({ response, busy }) {
  const events = response?.trace || [];
  return (
    <aside className="cortex-trace-rail cortex-glass flex flex-col" aria-label="Cortex Trace">
      <div className="border-b border-white/[.07] px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity
            className={`h-3.5 w-3.5 ${busy ? 'animate-pulse text-emerald-300' : 'text-[#5a8c9d]'}`}
          />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#86a6b2]">
              Cortex Trace
            </p>
            <p className="mt-0.5 text-[9px] text-[#587684]">
              Execução operacional · sem cadeia de raciocínio
            </p>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {!events.length ? (
          <div className="p-3 text-[10px] leading-5 text-[#607f8b]">
            Faça uma pergunta. Aqui aparecerão apenas as consultas realmente executadas no ETHRA.
          </div>
        ) : (
          <div className="space-y-1">
            {events.map((event, index) => {
              const domain = DOMAIN_MAP[event.domain];
              return (
                <div
                  key={event.id || index}
                  className="rounded-lg border border-white/[.055] bg-white/[.025] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: domain?.color || '#77a7b7' }}
                    />
                    <span className="flex-1 text-[9px] font-semibold uppercase tracking-[.08em] text-[#86a6b2]">
                      {traceLabels[event.type] || event.type}
                    </span>
                    <span className="font-mono text-[8px] text-[#496875]">
                      {event.timestamp
                        ? new Date(event.timestamp).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[10px] leading-4 text-[#6d909d]">{event.message}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

function EmptyAnswer({ onAsk, busy }) {
  return (
    <div className="flex h-full flex-col justify-center px-5 py-3">
      <div className="flex items-center gap-2 text-[#9fc4cd]">
        <Sparkles className="h-4 w-4 text-emerald-300" />
        <p className="text-xs font-semibold">Pergunte ao hospital.</p>
      </div>
      <p className="mt-1 max-w-3xl text-[10px] leading-5 text-[#668996]">
        O Cortex consulta dados reais do ETHRA Governança, cruza somente os domínios permitidos pelo
        seu perfil e devolve fatos, cálculos, fontes e links internos.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK_QUESTIONS.slice(0, 4).map((question) => (
          <button
            key={question}
            type="button"
            disabled={busy}
            onClick={() => onAsk(question)}
            className="rounded-lg border border-white/[.09] bg-white/[.035] px-3 py-2 text-[9px] font-medium text-[#8fb3bd] transition hover:bg-white/[.065]"
          >
            {question}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Cortex() {
  const assistant = useCortexAssistant();
  const [question, setQuestion] = useState('');
  const [presentation, setPresentation] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState(null);

  const submit = async (event) => {
    event?.preventDefault?.();
    const text = question.trim();
    if (!text || assistant.busy) return;
    setQuestion('');
    await assistant.runQuestion(text);
  };

  const ask = async (text) => {
    if (!text || assistant.busy) return;
    setQuestion('');
    await assistant.runQuestion(text);
  };

  const statusText = assistant.loading
    ? 'Conectando ao ETHRA…'
    : assistant.bootstrap?.hostConnected
      ? 'Conectado ao ETHRA Governança'
      : 'Indisponível';

  if (!presentation) return <CortexConversation onPresentation={() => setPresentation(true)} />;
  return (
    <div className="space-y-4">
      <button
        className="rounded-lg border px-4 py-2 text-sm"
        onClick={() => setPresentation(false)}
      >
        Voltar à conversa
      </button>
      <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl brand-gradient-soft">
            <BrainCircuit className="h-5 w-5 text-[#189bd2]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-xl font-semibold">ETHRA Cortex</h1>
              <span className="rounded-full border border-emerald-300/35 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200">
                READ-ONLY
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Camada cognitiva do Hospital Operating System · respostas fundamentadas no ETHRA
            </p>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-muted-foreground">
            <Database className="h-3.5 w-3.5" />
            {assistant.bootstrap?.unit?.code || '—'} ·{' '}
            {assistant.bootstrap?.unit?.name || 'Unidade'}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" />
            {assistant.bootstrap?.persona?.label || 'Perfil da sessão'}
          </span>
        </div>
      </div>

      <div className="cortex-command-center">
        <form
          onSubmit={submit}
          className="cortex-command-topbar cortex-glass flex items-center gap-3 px-3"
        >
          <div className="flex shrink-0 items-center gap-2 border-r border-white/[.08] pr-3">
            <CircleDot
              className={`h-3.5 w-3.5 ${assistant.busy ? 'animate-pulse text-emerald-300' : 'text-[#61a0b3]'}`}
            />
            <div className="hidden sm:block">
              <p className="text-[9px] font-semibold text-[#a1bec6]">{statusText}</p>
              <p className="text-[8px] text-[#587684]">
                {assistant.bootstrap?.tools?.length || 0} consultas autorizadas
              </p>
            </div>
          </div>
          <Search className="h-4 w-4 shrink-0 text-[#527888]" />
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={assistant.loading || assistant.busy}
            placeholder="Pergunte sobre processos, contratos, estoque, financeiro, faturamento, assistência…"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#d6e9ed] outline-none placeholder:text-[#4e6c78]"
          />
          <label className="hidden items-center gap-2 rounded-lg border border-white/[.07] px-2.5 py-1.5 text-[9px] text-[#6e919e] md:flex">
            <Sparkles className="h-3 w-3" />
            IA semântica
            <input
              type="checkbox"
              checked={assistant.useAI}
              onChange={(event) => assistant.setUseAI(event.target.checked)}
              disabled={assistant.busy || !assistant.bootstrap?.semantic?.available}
            />
          </label>
          <button
            type="submit"
            disabled={!question.trim() || assistant.busy || assistant.loading}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#72bace]/20 bg-[#1b5261]/25 text-[#a9e3da] transition hover:bg-[#246579]/30 disabled:opacity-35"
            aria-label="Consultar Cortex"
          >
            {assistant.busy ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </form>

        <DomainRail
          tools={assistant.bootstrap?.tools || []}
          activeDomains={assistant.activeDomains}
          selectedDomain={selectedDomain}
          onSelect={setSelectedDomain}
        />

        {assistant.bootstrap?.features?.immersive3d !== false && (
          <Suspense
            fallback={
              <div className="absolute inset-x-[190px] bottom-[218px] top-[86px] grid place-items-center text-[#688896]">
                <LoaderCircle className="h-5 w-5 animate-spin" />
              </div>
            }
          >
            <CortexBrain
              activeDomains={assistant.activeDomains}
              activeConnection={assistant.activeConnection}
              speakingDomain={assistant.speakingDomain}
              selectedDomain={selectedDomain}
              autoFocus
              processing={assistant.busy}
              onDomainSelect={setSelectedDomain}
            />
          </Suspense>
        )}

        <TraceRail response={assistant.response} busy={assistant.busy} />

        <section
          className="cortex-answer-dock cortex-glass overflow-hidden"
          aria-label="Resposta do Cortex"
        >
          {assistant.error ? (
            <div className="flex h-full items-center gap-3 px-5 text-sm text-rose-200">
              <LockKeyhole className="h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Consulta não concluída</p>
                <p className="mt-1 text-xs text-rose-200/70">{assistant.error}</p>
              </div>
              <button
                type="button"
                onClick={() => assistant.reload()}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/[.08] px-3 py-2 text-[10px] text-[#9fc4cd]"
              >
                <RotateCcw className="h-3 w-3" /> Recarregar
              </button>
            </div>
          ) : assistant.response ? (
            <div className="h-full overflow-y-auto p-3">
              <CortexAnswer response={assistant.response} />
            </div>
          ) : (
            <EmptyAnswer onAsk={ask} busy={assistant.busy} />
          )}
        </section>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <span>
          O Cortex não possui acesso irrestrito ao banco. Cada consulta passa pelas permissões,
          unidade ativa, concessões clínicas e ferramentas autorizadas do ETHRA.
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-medium">
          <ShieldCheck className="h-3.5 w-3.5" /> Nenhuma ação de escrita nesta fase
        </span>
      </div>
    </div>
  );
}
