import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { cortexEventBus } from '../core/eventBus';
import { runSafeRemediation } from './supportActions';

const Context = createContext(/** @type {any} */ (null));
const initial = {
  personaId: 'host',
  unitId: '',
  scenario: 'live',
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function CortexAssistantProvider({
  transport,
  children,
  hostSessionKey = '',
  onNavigate = null,
  onNavigateRoute = null,
}) {
  const [selection, setSelection] = useState(initial);
  const [bootstrap, setBootstrap] = useState(/** @type {any} */ (null));
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [useAI, setUseAI] = useState(true);
  const [pageContext, setPageContext] = useState(/** @type {any} */ (null));
  const [preview, setPreview] = useState(/** @type {any} */ (null));
  const [messages, setMessages] = useState(/** @type {any[]} */ ([]));
  const [response, setResponse] = useState(/** @type {any} */ (null));
  const [dockOpen, setDockOpen] = useState(false),
    [expanded, setExpanded] = useState(false),
    [view, setView] = useState('brain');
  const [activeDomains, setActiveDomains] = useState([]),
    [speakingDomain, setSpeakingDomain] = useState(null),
    [activeConnection, setActiveConnection] = useState(null);
  const generation = useRef(0),
    queryRun = useRef(0),
    contextLoad = useRef(0),
    inFlight = useRef(false),
    lastReference = useRef(null),
    lastPlan = useRef(null);
  const currentScope = useRef('');
  const sessionAllowed = useRef(false);
  const selectionKey =
    transport.mode === 'host'
      ? `host:${hostSessionKey}`
      : `${selection.personaId}:${selection.unitId}:${selection.scenario}`;
  const callScope = transport.mode === 'host' ? selectionKey : `${selectionKey}:${hostSessionKey}`;
  currentScope.current = callScope;
  const reload = async () => {
    if (callScope !== currentScope.current) return;
    sessionAllowed.current = false;
    window.speechSynthesis?.cancel();
    const token = ++generation.current;
    queryRun.current++;
    contextLoad.current++;
    inFlight.current = false;
    lastReference.current = null;
    lastPlan.current = null;
    setLoading(true);
    setBusy(false);
    setError('');
    setBootstrap(null);
    setMessages([]);
    setResponse(null);
    setPageContext(null);
    setPreview(null);
    setActiveDomains([]);
    setSpeakingDomain(null);
    setActiveConnection(null);
    cortexEventBus.emit({
      type: 'scope.changed',
      domain: 'core',
      message: 'Contexto alterado; conversa e evidências anteriores removidas.',
    });
    try {
      const data = await transport.request('bootstrap', selection);
      if (token !== generation.current) return;
      sessionAllowed.current = true;
      setBootstrap(data);
    } catch (err) {
      if (token === generation.current)
        setError(err.message || 'Não foi possível preparar o ETHRA Cortex.');
    } finally {
      if (token === generation.current) setLoading(false);
    }
  };
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    void reloadRef.current();
    return () => {
      generation.current++;
      queryRun.current++;
      contextLoad.current++;
      inFlight.current = false;
    };
  }, [selectionKey, transport, hostSessionKey]);
  useEffect(() => {
    const clear = () => {
      sessionAllowed.current = false;
      window.speechSynthesis?.cancel();
      generation.current++;
      queryRun.current++;
      contextLoad.current++;
      lastReference.current = null;
      lastPlan.current = null;
      setResponse(null);
      setMessages([]);
      setPreview(null);
      setPageContext(null);
      setActiveDomains([]);
      setSpeakingDomain(null);
      setActiveConnection(null);
      inFlight.current = false;
      setBusy(false);
      setError('Sessão encerrada. Recarregue o ETHRA para iniciar outra sessão.');
      setBootstrap(null);
    };
    window.addEventListener('ethra:logout', clear);
    window.addEventListener('cortex:session-ended', clear);
    return () => {
      window.removeEventListener('ethra:logout', clear);
      window.removeEventListener('cortex:session-ended', clear);
    };
  }, []);
  const changeSelection = (key, value) => {
    if (transport.mode === 'host') return;
    sessionAllowed.current = false;
    window.speechSynthesis?.cancel();
    queryRun.current++;
    contextLoad.current++;
    inFlight.current = false;
    lastReference.current = null;
    lastPlan.current = null;
    setBusy(false);
    setResponse(null);
    setMessages([]);
    setPreview(null);
    setPageContext(null);
    setBootstrap(null);
    setLoading(true);
    setSelection((previous) => ({
      ...previous,
      [key]: value,
      ...(key === 'personaId'
        ? {
            unitId: bootstrap?.personas.find((row) => row.id === value)?.units[0] || '',
          }
        : {}),
    }));
  };
  const openRecord = async (reference, module = '', route = '', filters = {}) => {
    if (!reference || !bootstrap || !sessionAllowed.current || callScope !== currentScope.current)
      return;
    const token = ++contextLoad.current,
      scope = currentScope.current;
    setError('');
    setPreview(null);
    setPageContext(null);
    try {
      const data = await transport.request('preview', {
        ...selection,
        reference: { entity: reference.entity, id: reference.id },
      });
      if (token !== contextLoad.current || scope !== currentScope.current) return;
      if (
        data.scopeKey !== bootstrap.scopeKey ||
        data.reference?.id !== reference.id ||
        data.reference?.entity !== reference.entity
      )
        throw new Error('Referência ou escopo divergente; contexto descartado.');
      setPreview(data);
      setPageContext({
        version: 'cortex-context-v1',
        module,
        route,
        filters,
        record: data.reference,
      });
      lastReference.current = data.reference;
      return data;
    } catch (err) {
      if (token === contextLoad.current && scope === currentScope.current) setError(err.message);
    }
  };
  const navigateToRecord = async (reference) => {
    const data = await openRecord(reference);
    if (!data) return;
    if (transport.mode === 'host') {
      if (typeof onNavigate === 'function') onNavigate(data.reference, data.fields);
      else setError('O host ainda não configurou a navegação autorizada para este registro.');
    } else setView('workbench');
  };
  const clearContext = () => {
    lastReference.current = null;
    lastPlan.current = null;
    contextLoad.current++;
    setPreview(null);
    setPageContext(null);
  };
  const runQuestion = async (question, options = {}) => {
    const text = String(question || '').trim();
    if (
      !text ||
      !bootstrap ||
      inFlight.current ||
      !sessionAllowed.current ||
      callScope !== currentScope.current
    )
      return null;
    const token = ++queryRun.current,
      scope = currentScope.current,
      generationToken = generation.current;
    inFlight.current = true;
    setBusy(true);
    setResponse(null);
    setError('');
    setActiveDomains([]);
    setSpeakingDomain(null);
    setActiveConnection(null);
    const followUp = /^(e\b|agora\b|tamb[ée]m\b)/i.test(text);
    const reference =
      options.reference ||
      (followUp
        ? lastReference.current || pageContext?.record
        : pageContext?.record || lastReference.current);
    const payload = {
      ...selection,
      question: text,
      conversation: lastPlan.current,
      useAI,
      context: {
        version: 'cortex-context-v1',
        module: pageContext?.module || '',
        route: pageContext?.route || '',
        filters: pageContext?.filters || {},
        record: reference ? { entity: reference.entity, id: reference.id } : null,
      },
    };
    const userMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev.slice(-18), userMessage]);
    cortexEventBus.emit({
      type: 'request.received',
      domain: 'core',
      message: 'Consultando o recorte autorizado do ETHRA…',
    });
    try {
      const result = await transport.request('ask', payload);
      if (
        token !== queryRun.current ||
        scope !== currentScope.current ||
        generationToken !== generation.current
      )
        return null;
      if (result.scopeKey !== bootstrap.scopeKey)
        throw new Error('A resposta pertence a outro contexto. Ela foi descartada.');
      const conversationResult = {
        ...result,
        question: text,
        conversation: lastPlan.current,
        contextUsed: payload.context || null,
        selectionUsed: { ...selection },
        useAIUsed: useAI,
      };
      setResponse(conversationResult);
      lastPlan.current = { scopeKey: result.scopeKey, requests: result.executedPlan };
      lastReference.current = result.target || reference || null;
      setMessages((prev) => [
        ...prev,
        { id: result.requestId, role: 'assistant', result: conversationResult },
      ]);
      // Playback of the confirmed execution trace, NOT a claim of token streaming or hidden reasoning.
      for (const event of result.trace || []) {
        if (token !== queryRun.current || scope !== currentScope.current) return null;
        cortexEventBus.emit(event);
        if (event.type === 'domain.connected')
          setActiveConnection({ from: event.from, to: event.to, id: event.id });
        if (event.type === 'tool.result') {
          setActiveDomains((previous) => [...new Set([...previous, event.domain])]);
          setSpeakingDomain(event.domain);
        }
        await pause(35);
      }
      return conversationResult;
    } catch (err) {
      if (token === queryRun.current && scope === currentScope.current) {
        setError(err.message || 'Consulta indisponível.');
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'error',
            text: err.message || 'Falha ao consultar. Nenhuma resposta foi presumida.',
          },
        ]);
      }
      return null;
    } finally {
      if (token === queryRun.current) {
        inFlight.current = false;
        setBusy(false);
        setSpeakingDomain(null);
      }
    }
  };
  const createReport = async () => {
    if (
      !response ||
      !bootstrap?.canExport ||
      busy ||
      !sessionAllowed.current ||
      callScope !== currentScope.current
    )
      throw new Error('Faça uma consulta autorizada antes de exportar.');
    const scope = currentScope.current,
      prior = response,
      epoch = generation.current,
      run = queryRun.current;
    const report = await transport.request('report', {
      ...selection,
      question: prior.question,
      context: prior.contextUsed,
      plan: prior.executedPlan,
      useAI: false,
    });
    if (
      !sessionAllowed.current ||
      epoch !== generation.current ||
      run !== queryRun.current ||
      scope !== currentScope.current ||
      report.scopeKey !== bootstrap.scopeKey
    )
      throw new Error('O contexto mudou durante a exportação. O arquivo não foi gerado.');
    return report;
  };
  const clearConversation = () => {
    window.speechSynthesis?.cancel();
    queryRun.current++;
    inFlight.current = false;
    setBusy(false);
    setMessages([]);
    setResponse(null);
    setError('');
    lastReference.current = null;
    lastPlan.current = null;
    setActiveDomains([]);
    setSpeakingDomain(null);
    setActiveConnection(null);
  };
  const navigateToRoute = (route) => {
    if (!sessionAllowed.current || !bootstrap?.supportRoutes?.includes(route)) {
      setError('Rota indisponível para esta sessão.');
      return;
    }
    onNavigateRoute?.(route);
  };
  const resolveSafely = async (action) => {
    try {
      return await runSafeRemediation(action, {
        enabled: bootstrap?.features?.safeRemediation === true,
        scopeKey: callScope,
        currentScope: () => currentScope.current,
        handlers: {
          clear_context: () => {
            clearConversation();
            clearContext();
          },
          refresh_workspace: reload,
          retry_read: () => (response?.question ? runQuestion(response.question) : reload()),
        },
      });
    } catch (err) {
      setError(err.message);
    }
  };
  const reportResolution = async (requestId, resolution) => {
    if (!sessionAllowed.current || callScope !== currentScope.current)
      throw new Error('Contexto expirado.');
    return transport.request('feedback', { requestId, resolution });
  };
  return (
    <Context.Provider
      value={{
        transport,
        selection,
        selectionKey,
        bootstrap,
        loading,
        busy,
        error,
        setError,
        useAI,
        setUseAI,
        changeSelection,
        reload,
        pageContext,
        preview,
        openRecord,
        navigateToRecord,
        navigateToRoute,
        resolveSafely,
        reportResolution,
        clearContext,
        setPageContext,
        messages,
        response,
        runQuestion,
        createReport,
        clearConversation,
        dockOpen,
        setDockOpen,
        expanded,
        setExpanded,
        view,
        setView,
        activeDomains,
        speakingDomain,
        activeConnection,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useCortexAssistant() {
  const value = useContext(Context);
  if (!value) throw new Error('CortexAssistantProvider obrigatório.');
  return value;
}

// Integration boundary: references only, no arbitrary DOM scraping or clinical narrative in page context.
export function CortexContextBridge({ record, module = '', route = '', filters = {} }) {
  const { openRecord, clearContext, setPageContext, bootstrap } = useCortexAssistant();
  const current = useRef({ openRecord, clearContext, setPageContext });
  current.current = { openRecord, clearContext, setPageContext };
  const filterKey = JSON.stringify(filters);
  useEffect(() => {
    current.current.clearContext();
    current.current.setPageContext({
      version: 'cortex-context-v1',
      module,
      route,
      filters: JSON.parse(filterKey),
      record: null,
    });
    if (bootstrap && record?.id && record?.entity)
      void current.current.openRecord(record, module, route, JSON.parse(filterKey));
    return () => current.current.clearContext();
  }, [record?.id, record?.entity, module, route, filterKey, bootstrap?.scopeKey]);
  return null;
}
