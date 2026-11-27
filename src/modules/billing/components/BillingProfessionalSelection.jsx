import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listProfessionalChoices } from '@/modules/billing/services/professionalService';
import { useAuth } from '@/lib/AuthContext';
const input = 'mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal';
export default function BillingProfessionalSelection({
  unit,
  performedAt,
  value,
  requestingValue,
  onSelect,
  onRequester,
  onSpecialties,
  onLoading,
  disabled = false,
}) {
  const { effectiveIsAdmin } = useAuth();
  const [choices, setChoices] = useState([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [unavailable, setUnavailable] = useState(0);
  const date = performedAt ? new Date(performedAt) : null;
  const dateKey = date && Number.isFinite(date.getTime()) ? date.toISOString() : '';
  useEffect(() => {
    let active = true;
    setChoices([]);
    setError('');
    setLoading(true);
    onLoading(true);
    if (!dateKey) {
      onSpecialties([]);
      setLoading(false);
      onLoading(false);
      onSelect(null);
      onRequester(null);
      return;
    }
    listProfessionalChoices({
      unitId: unit.id,
      organizationId: unit.organization_id,
      performedAt: dateKey,
    })
      .then((result) => {
        if (!active) return;
        setChoices(result.choices || []);
        setUnavailable(result.unavailable || 0);
        onSpecialties(result.specialties || []);
        onSelect(
          (result.choices || []).find(
            (p) => p.engagement_id === value && p.roles.includes('executor'),
          ) || null,
        );
        onRequester(
          (result.choices || []).find(
            (p) => p.engagement_id === requestingValue && p.roles.includes('requester'),
          ) || null,
        );
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          onSelect(null);
          onRequester(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          onLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [unit.id, unit.organization_id, dateKey]);
  const selected = choices.find((p) => p.engagement_id === value);
  const label = (p) =>
    `${p.professional_name} · ${p.specialty_name} · ${p.supplier_name} · CBO ${p.cbo}`;
  return (
    <section className="rounded-xl border bg-muted/20 p-4 space-y-3">
      <div>
        <h3 className="font-semibold text-sm">Profissional e prestador</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Vínculos válidos na unidade e data do serviço. Cadastro não comprova habilitação no CNES.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <label className="block text-xs font-medium">
        Executante · vínculo com PJ
        <select
          required
          className={input}
          value={value}
          disabled={disabled || loading}
          onChange={(e) =>
            onSelect(choices.find((p) => p.engagement_id === e.target.value) || null)
          }
        >
          <option value="">
            {loading ? 'Carregando vínculos...' : 'Selecione o profissional / atuação'}
          </option>
          {choices
            .filter((p) => p.roles.includes('executor'))
            .map((p) => (
              <option key={p.engagement_id} value={p.engagement_id}>
                {label(p)}
              </option>
            ))}
        </select>
      </label>
      {selected && (
        <dl className="grid grid-cols-2 gap-2 text-xs">
          <Info label="CNS executante" value={selected.cns} />
          <Info
            label="Conselho"
            value={`${selected.council} ${selected.council_number}/${selected.council_uf}`}
          />
          <Info label="CBO da atuação" value={selected.cbo} />
          <Info label="CNES da unidade" value={selected.cnes || 'Não informado'} />
          <Info label="PJ" value={selected.supplier_name} />
          <Info label="Contrato" value={selected.contract_number || 'Sem vínculo contratual'} />
        </dl>
      )}
      <label className="block text-xs font-medium">
        Solicitante cadastrado · opcional, não presumido
        <select
          className={input}
          value={requestingValue}
          disabled={disabled || loading}
          onChange={(e) =>
            onRequester(choices.find((p) => p.engagement_id === e.target.value) || null)
          }
        >
          <option value="">Não informado / preencher na etapa de guia</option>
          {choices
            .filter((p) => p.roles.includes('requester'))
            .map((p) => (
              <option key={p.engagement_id} value={p.engagement_id}>
                {label(p)}
              </option>
            ))}
        </select>
      </label>
      {!loading && unavailable > 0 && (
        <p className="text-xs text-muted-foreground">
          {unavailable} vínculo(s) sem disponibilidade: conferir vigência, PJ, cadastro e contrato.
        </p>
      )}
      {effectiveIsAdmin && (
        <Link
          className="inline-block text-xs font-semibold underline"
          to="/admin/profissionais"
          target="_blank"
          rel="noopener noreferrer"
        >
          Cadastrar profissional, PJ/unidade e especialidade
        </Link>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        Nome, CNS, conselho, CBO, PJ, contrato e CNES são reaproveitados. Diagnóstico, indicação,
        justificativa, datas clínicas e número de autorização não são inventados.
      </p>
    </section>
  );
}
function Info({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}
