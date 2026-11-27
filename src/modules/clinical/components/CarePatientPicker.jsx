import { useEffect, useId, useState } from 'react';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { searchCarePatients } from '@/modules/clinical/services/careOperationsService';

export default function CarePatientPicker({ unitId, area = 'scheduling', value = '', onChange }) {
  const scopeKey = useActiveUnit()?.scopeKey || '';
  return (
    <ScopedPatientPicker
      key={JSON.stringify([scopeKey, unitId, area])}
      scopeKey={scopeKey}
      unitId={unitId}
      area={area}
      value={value}
      onChange={onChange}
    />
  );
}

// Remount before paint on context changes, including the previously selected name in the input.
function ScopedPatientPicker({ scopeKey, unitId, area, value, onChange }) {
  const inputId = useId();
  const resultId = `${inputId}-results`;
  const statusId = `${inputId}-status`;
  const errorId = `${inputId}-error`;
  const [query, setQuery] = useState('');
  const [result, setResult] = useState({
    key: '',
    rows: [],
    error: '',
    searched: false,
    more: false,
  });
  const key = JSON.stringify([scopeKey, unitId, area, query.trim()]);
  const current = result.key === key && !value ? result : null;
  const rows = current?.rows || [];
  const error = current?.error || '';
  const searched = current?.searched || false;
  const loading = Boolean(!value && unitId && query.trim().length >= 2 && !searched && !error);
  useEffect(() => {
    setQuery('');
    setResult({ key: '', rows: [], error: '', searched: false, more: false });
  }, [unitId, area, scopeKey]);
  useEffect(() => {
    let active = true;
    if (!unitId || value || query.trim().length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const response = await searchCarePatients({ area, unitId, query });
        if (active)
          setResult({
            key,
            rows: response.patients || [],
            error: '',
            searched: true,
            more: response.more === true,
          });
      } catch (err) {
        if (active) {
          setResult({
            key,
            rows: [],
            error: err.message || 'Busca indisponível.',
            searched: false,
            more: false,
          });
        }
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [area, query, unitId, value, scopeKey, key]);
  return (
    <div className="grid gap-2">
      <label htmlFor={inputId} className="text-sm font-medium">
        Paciente cadastrado
      </label>
      <input
        id={inputId}
        aria-describedby={statusId}
        aria-controls={rows.length ? resultId : undefined}
        aria-invalid={Boolean(error)}
        aria-errormessage={error ? errorId : undefined}
        aria-busy={loading}
        maxLength={128}
        autoComplete="off"
        className="h-10 w-full rounded-lg border bg-background px-3 text-sm"
        placeholder="Nome ou número de prontuário"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          onChange('');
        }}
      />
      <p id={statusId} role="status" className="text-xs text-muted-foreground">
        {loading
          ? 'Buscando cadastros nesta unidade...'
          : current?.more
            ? 'Exibindo os primeiros 30 resultados. Refine com nome completo ou número de prontuário.'
            : !value && query.trim().length < 2
              ? 'Digite ao menos dois caracteres.'
              : ''}
      </p>
      {value && (
        <p className="text-xs text-primary">
          Paciente selecionado. Confirme nome, nascimento e prontuário antes de continuar.
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!value && rows.length > 0 && (
        <div id={resultId} className="max-h-48 overflow-auto rounded-lg border bg-background">
          {rows.map((patient) => (
            <button
              key={patient.id}
              type="button"
              className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              onClick={() => {
                setQuery(
                  `${patient.full_name} • ${patient.birth_date} • ${patient.medical_record_number}`,
                );
                onChange(patient.id);
              }}
            >
              <span className="font-semibold">{patient.social_name || patient.full_name}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {patient.birth_date} • {patient.medical_record_number || 'sem número de prontuário'}
              </span>
            </button>
          ))}
        </div>
      )}
      {!value && searched && !rows.length && !error && (
        <p className="text-xs text-muted-foreground">
          Nenhum cadastro corresponde à busca nesta unidade. Não crie outro paciente sem conferir o
          cadastro mestre.
        </p>
      )}
    </div>
  );
}
