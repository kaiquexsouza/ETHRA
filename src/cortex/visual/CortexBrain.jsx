import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CircleDot,
  Eye,
  EyeOff,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scan,
  TriangleAlert,
} from 'lucide-react';
import { DOMAIN_MAP } from '../config/domains';
import { createNeuralScene } from './createNeuralScene';
import { resolveNeuralQuality } from './neuralGeometry';

const QUALITY_LABELS = {
  eco: 'Econômico',
  balanced: 'Equilibrado',
  high: 'Alta definição',
};
export default function CortexBrain({
  activeDomains = [],
  activeConnection = null,
  speakingDomain = null,
  selectedDomain = null,
  autoFocus = true,
  presentation = false,
  processing = false,
  onDomainSelect,
}) {
  const mountRef = useRef(null),
    apiRef = useRef(null),
    savedCamera = useRef(null);
  const [requestedQuality, setRequestedQuality] = useState('auto');
  const [environment, setEnvironment] = useState(() => ({
    width: window.innerWidth,
    memory: navigator.deviceMemory || 0,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  }));
  const [paused, setPaused] = useState(false),
    [autoRotate, setAutoRotate] = useState(true),
    [labels, setLabels] = useState(true);
  const [mode, setMode] = useState('brain'),
    [sceneStatus, setSceneStatus] = useState('loading'),
    [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState(null);
  const quality = resolveNeuralQuality(requestedQuality, environment);
  const stateRef = useRef({}),
    selectionCallback = useRef(onDomainSelect);
  stateRef.current = {
    activeDomains,
    activeConnection,
    speakingDomain,
    selectedDomain,
    autoFocus,
    presentation,
    processing,
    paused,
    autoRotate,
    labels,
    reducedMotion: environment.reducedMotion,
  };
  selectionCallback.current = onDomainSelect;

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          setEnvironment({
            width: window.innerWidth,
            memory: navigator.deviceMemory || 0,
            reducedMotion: motion.matches,
          }),
        240,
      );
    };
    window.addEventListener('resize', update);
    motion.addEventListener('change', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', update);
      motion.removeEventListener('change', update);
    };
  }, []);
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    setSceneStatus('loading');
    try {
      const api = createNeuralScene({
        mount,
        quality,
        getState: () => stateRef.current,
        onSelect: (id) => selectionCallback.current?.(id),
        onStatus: setSceneStatus,
        onStats: setStats,
        initialCamera: savedCamera.current,
      });
      apiRef.current = api;
      return () => {
        savedCamera.current = api.getCamera();
        api.dispose();
        apiRef.current = null;
      };
    } catch (error) {
      console.warn('Cortex: visualização WebGL indisponível.', error?.message);
      setSceneStatus('unavailable');
      mount.replaceChildren();
    }
    return undefined;
  }, [quality, attempt]);
  useEffect(() => {
    apiRef.current?.invalidate();
  }, [
    activeDomains,
    activeConnection,
    speakingDomain,
    selectedDomain,
    autoFocus,
    presentation,
    processing,
    paused,
    autoRotate,
    labels,
    environment.reducedMotion,
  ]);
  useEffect(() => {
    if (selectedDomain) apiRef.current?.focus(selectedDomain);
  }, [selectedDomain]);
  const reset = () => {
    setMode('brain');
    apiRef.current?.reset();
  };
  const detail = () => {
    setMode('synapses');
    apiRef.current?.focus(selectedDomain || speakingDomain || 'purchasing');
  };
  useEffect(() => {
    const resetHandler = () => reset();
    window.addEventListener('cortex:reset-camera', resetHandler);
    return () => window.removeEventListener('cortex:reset-camera', resetHandler);
  }, []);
  const focused = DOMAIN_MAP[selectedDomain || speakingDomain];
  const unavailable = sceneStatus === 'unavailable' || sceneStatus === 'lost';
  return (
    <section
      className={`neural-stage ${mode === 'synapses' ? 'detail-view' : ''}`}
      aria-label="Explorador neural interativo"
    >
      <div className="neural-stage-heading">
        <div>
          <span className="neural-kicker">
            <span /> ARQUITETURA NEURAL
          </span>
          <h2>{focused ? focused.label : 'Inteligência conectada.'}</h2>
        </div>
        <span className="neural-lab-tag">3D EM TEMPO REAL</span>
      </div>
      <div className="neural-stage-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="neural-stage-grid" aria-hidden="true" />
      <div ref={mountRef} className="cortex-canvas" data-scene-status={sceneStatus} />
      {sceneStatus === 'loading' && (
        <div className="neural-fallback" role="status">
          <CircleDot size={30} />
          <strong>Construindo a rede neural…</strong>
        </div>
      )}
      {unavailable && (
        <div className="neural-fallback" role="status">
          <TriangleAlert size={26} />
          <strong>
            {sceneStatus === 'lost'
              ? 'A visualização 3D foi pausada pela GPU.'
              : 'Visualização 3D indisponível neste navegador.'}
          </strong>
          <p>O chat, os domínios e as consultas operacionais continuam disponíveis.</p>
          <button
            type="button"
            onClick={() => {
              savedCamera.current = null;
              setAttempt((value) => value + 1);
            }}
          >
            Reiniciar visualização
          </button>
        </div>
      )}
      <div className="neural-scene-caption" aria-live="polite">
        <Activity size={12} />
        <span>
          {processing && focused
            ? `Sinal operacional • ${focused.label}`
            : environment.reducedMotion
              ? 'Movimento reduzido • interação manual disponível'
              : paused
                ? 'Animação pausada • interação manual disponível'
                : 'Rede conectada • explore os domínios'}
        </span>
      </div>
      <div className="neural-tools" aria-label="Controles da visualização">
        <div className="neural-view-switch">
          <button type="button" aria-pressed={mode === 'brain'} onClick={reset}>
            <Scan size={14} />
            Cérebro
          </button>
          <button type="button" aria-pressed={mode === 'synapses'} onClick={detail}>
            <CircleDot size={14} />
            Sinapses
          </button>
        </div>
        <span className="neural-tool-divider" />
        <button
          type="button"
          aria-label="Aproximar cérebro"
          title="Aproximar (+)"
          onClick={() => apiRef.current?.zoomIn()}
          disabled={unavailable}
        >
          <Plus size={17} />
        </button>
        <button
          type="button"
          aria-label="Afastar cérebro"
          title="Afastar (−)"
          onClick={() => apiRef.current?.zoomOut()}
          disabled={unavailable}
        >
          <Minus size={17} />
        </button>
        <button
          type="button"
          aria-label="Centralizar cérebro"
          title="Visão inicial"
          onClick={reset}
        >
          <RotateCcw size={15} />
        </button>
        <button
          type="button"
          aria-label={paused ? 'Retomar animação' : 'Pausar animação'}
          aria-pressed={paused}
          title={paused ? 'Retomar animação' : 'Pausar animação'}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
        <button
          type="button"
          className="neural-secondary-tool"
          aria-label="Rotação automática"
          aria-pressed={autoRotate}
          title="Rotação automática"
          onClick={() => setAutoRotate((value) => !value)}
        >
          <Orbit size={16} />
        </button>
        <button
          type="button"
          className="neural-secondary-tool"
          aria-label="Rótulos dos domínios"
          aria-pressed={labels}
          title="Rótulos dos domínios"
          onClick={() => setLabels((value) => !value)}
        >
          {labels ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>
      </div>
      <div className="neural-scene-footer">
        <span>
          {stats
            ? `${stats.neurons} neurônios visuais · ${stats.branches.toLocaleString('pt-BR')} ramificações`
            : 'Estrutura procedural'}{' '}
          <small>• representação gráfica</small>
        </span>
        <label>
          <span className="sr-only">Qualidade da visualização neural</span>
          <select
            aria-label="Qualidade da visualização neural"
            value={requestedQuality}
            onChange={(event) => setRequestedQuality(event.target.value)}
          >
            <option value="auto">Auto · {QUALITY_LABELS[quality]}</option>
            <option value="eco">Econômico</option>
            <option value="balanced">Equilibrado</option>
            <option value="high">Alta definição</option>
          </select>
        </label>
      </div>
    </section>
  );
}
