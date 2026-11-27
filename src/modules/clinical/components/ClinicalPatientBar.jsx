import { AlertTriangle, ArrowLeftRight, FilePenLine, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Patient context that stays visible while the physician works: identity, allergies,
 * the active episode and whether there is unsaved/unsigned documentation.
 * Presentation only — patient/episode selection rules live in Clinical.jsx.
 */
export default function ClinicalPatientBar({
  patient,
  ageLabel,
  birthLabel,
  allergies = [],
  visits = [],
  visitId = '',
  visitLabel,
  visitStatusLabel,
  draftState = 'none',
  busy = false,
  onChooseVisit,
  onChangePatient,
  onEditPatient,
}) {
  const allergyText = allergies.length
    ? allergies.map((record) => record.content?.substance || 'Ver registro').join(' · ')
    : '';
  return (
    <div className="sticky top-[4.5rem] z-20 mb-4 rounded-2xl border bg-card/95 p-4 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/85">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[16rem] flex-[2_1_18rem]">
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-muted-foreground">
            Paciente em atendimento • {patient.medical_record_number}
          </p>
          <h2 className="mt-0.5 break-words font-heading text-xl font-semibold">
            {patient.social_name || patient.full_name}
          </h2>
          <p className="text-xs text-muted-foreground">
            {ageLabel} • nasc. {birthLabel} • CNS {patient.cns || 'não informado'}
          </p>
        </div>
        <div
          className={`flex min-w-[14rem] flex-[1_1_14rem] items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            allergies.length ? 'status-danger' : 'status-neutral'
          }`}
          role={allergies.length ? 'alert' : undefined}
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">
            <strong>Alergias: </strong>
            {allergyText || 'sem registro — não confirma ausência'}
          </span>
        </div>
        <div className="flex min-w-[14rem] flex-[1_1_16rem] flex-col gap-1">
          <label
            className="text-[11px] font-semibold text-muted-foreground"
            htmlFor="clinical-visit"
          >
            Atendimento em consulta
          </label>
          <select
            id="clinical-visit"
            className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
            value={visitId}
            disabled={busy}
            onChange={(event) => onChooseVisit(event.target.value)}
          >
            <option value="">Selecione um atendimento</option>
            {visits.map((visit) => (
              <option value={visit.id} key={visit.id}>
                {visitLabel(visit)}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-muted-foreground">{visitStatusLabel}</span>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
        {draftState !== 'none' && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              draftState === 'dirty' ? 'status-warning' : 'status-info'
            }`}
          >
            <FilePenLine className="h-3 w-3" aria-hidden="true" />
            {draftState === 'dirty'
              ? 'Alterações não salvas no registro'
              : 'Rascunho salvo, ainda não assinado'}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onEditPatient}>
            <Pencil aria-hidden="true" />
            Editar cadastro
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onChangePatient}>
            <ArrowLeftRight aria-hidden="true" />
            Trocar paciente
          </Button>
        </div>
      </div>
    </div>
  );
}
