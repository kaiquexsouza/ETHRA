import { useEffect, useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import {
  loadDemoPersonas,
  switchDemoPersona,
} from '@/modules/administration/services/demoPersonaService';

/**
 * [DEMO] persona switch for presentations. Renders nothing outside demo mode.
 * Each choice opens a REAL session of that fictitious account; permissions are the
 * account's own, exactly as in production behaviour.
 */
export default function DemoPersonaSwitcher({ variant = 'topbar' }) {
  const { user } = useAuth();
  const [state, setState] = useState({ enabled: false, personas: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    loadDemoPersonas()
      .then((value) => alive && setState(value))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const groups = useMemo(() => {
    const map = new Map();
    for (const persona of state.personas) {
      if (!map.has(persona.group)) map.set(persona.group, []);
      map.get(persona.group).push(persona);
    }
    return [...map.entries()];
  }, [state.personas]);

  if (!state.enabled || !state.personas.length) return null;
  const current = state.personas.find((p) => p.email === String(user?.email || '').toLowerCase());

  const choose = async (email) => {
    if (!email || email === current?.email) return;
    setBusy(true);
    setError('');
    try {
      await switchDemoPersona(email);
    } catch (err) {
      setError(err.message || 'Não foi possível trocar a persona.');
      setBusy(false);
    }
  };

  if (variant === 'login')
    return (
      <div className="mt-6 rounded-2xl border border-dashed bg-muted/20 p-4">
        <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
          Demonstração • entrar como persona fictícia
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Cada botão abre uma sessão real da conta [DEMO], com as permissões verdadeiras do perfil.
        </p>
        {groups.map(([group, personas]) => (
          <div key={group} className="mt-3">
            <p className="text-[11px] font-semibold text-foreground/80">{group}</p>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
              {personas.map((persona) => (
                <button
                  key={persona.email}
                  type="button"
                  disabled={busy}
                  onClick={() => switchDemoPersona(persona.email, { returnTo: '/' })}
                  title={persona.description}
                  className="rounded-lg border bg-card px-3 py-2 text-left text-xs font-medium text-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {persona.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      </div>
    );

  return (
    <div className="relative flex items-center">
      <span className="sr-only" id="demo-persona-label">
        Persona de demonstração
      </span>
      <Users
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 h-4 w-4 text-amber-700 dark:text-amber-300"
      />
      <select
        aria-labelledby="demo-persona-label"
        value={current?.email || ''}
        disabled={busy}
        onChange={(e) => choose(e.target.value)}
        title="Trocar persona [DEMO] mantendo a tela atual"
        className="h-9 max-w-[8.5rem] appearance-none truncate rounded-xl sm:max-w-[13rem] border border-amber-300/70 bg-amber-50 pl-8 pr-3 text-xs font-semibold text-amber-950 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100"
      >
        {!current && <option value="">[DEMO] Trocar persona…</option>}
        {groups.map(([group, personas]) => (
          <optgroup key={group} label={group}>
            {personas.map((persona) => (
              <option key={persona.email} value={persona.email}>
                [DEMO] {persona.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {error && (
        <span role="alert" className="absolute right-0 top-10 w-56 text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
