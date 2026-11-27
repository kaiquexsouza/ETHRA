import { useState } from 'react';
import { Button } from '@/components/ui/button';
import BillingProfessionalSelection from './BillingProfessionalSelection';

// Persisted snapshots are never rebuilt merely because a registry was edited.
export default function BillingEventCorrection({ event, unit, disabled, onCorrect }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [executor, setExecutor] = useState(event.professional_engagement_id || '');
  const [requester, setRequester] = useState(event.requesting_engagement_id || '');
  const [fields, setFields] = useState({
    cbo: event.cbo || '',
    professional_cns: event.professional_cns || '',
    authorization_number: event.authorization_number || '',
  });
  const linked = Boolean(event.professional_engagement_id);
  return (
    <details className="mt-3 rounded-lg border p-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-xs font-semibold">
        Corrigir dados do lançamento
      </summary>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const replacing = Boolean(executor && executor !== event.professional_engagement_id);
          const patch = {
            authorization_number: fields.authorization_number,
            ...(!linked && !replacing
              ? { cbo: fields.cbo, professional_cns: fields.professional_cns }
              : {}),
            ...(replacing ? { professional_engagement_id: executor } : {}),
            ...(requester && requester !== event.requesting_engagement_id
              ? { requesting_engagement_id: requester }
              : {}),
          };
          onCorrect(patch);
        }}
      >
        <p className="text-xs leading-5 text-muted-foreground">
          Registros vinculados ao cadastro não permitem digitar outro CNS/CBO por cima. A troca
          explícita de vínculo é validada na data do serviço e auditada. Paciente, procedimento,
          período e valores não são alterados.
        </p>
        {open && unit && (
          <BillingProfessionalSelection
            unit={unit}
            performedAt={event.performed_at}
            value={executor}
            requestingValue={requester}
            onSelect={(row) => setExecutor(row?.engagement_id || '')}
            onRequester={(row) => setRequester(row?.engagement_id || '')}
            onSpecialties={() => {}}
            onLoading={setLoading}
            disabled={disabled}
          />
        )}
        {(linked
          ? [['authorization_number', 'Autorização / APAC / AIH']]
          : [
              ['cbo', 'CBO legado'],
              ['professional_cns', 'CNS legado'],
              ['authorization_number', 'Autorização / APAC / AIH'],
            ]
        ).map(([key, label]) => (
          <label key={key} className="text-xs font-medium">
            {label}
            <input
              disabled={disabled}
              className="mt-1 h-9 w-full rounded-lg border bg-background px-3 text-sm font-normal"
              value={fields[key]}
              onChange={(e) => setFields((current) => ({ ...current, [key]: e.target.value }))}
            />
          </label>
        ))}
        <p className="text-xs text-muted-foreground">
          Vínculo indisponível hoje não apaga a identificação já salva. Sem nova seleção explícita,
          ela é preservada.
        </p>
        <Button size="sm" variant="outline" disabled={disabled || loading}>
          Salvar correções e revalidar
        </Button>
      </form>
    </details>
  );
}
