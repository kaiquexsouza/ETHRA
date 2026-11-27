import { useState } from 'react';
import { ChevronDown, ShieldAlert } from 'lucide-react';
import OfficialClinicalReadiness from '@/modules/clinical/components/OfficialClinicalReadiness';

/**
 * One-line regulatory notice for the clinical workspace. The full readiness matrix
 * stays one click away, so the physician reaches the patient first without losing
 * any of the limitations the product must disclose.
 */
export default function ClinicalComplianceNotice() {
  const [open, setOpen] = useState(false);
  return (
    <div className="status-warning mb-4 rounded-xl border text-sm">
      <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
        <ShieldAlert className="hidden h-4 w-4 shrink-0 sm:block" aria-hidden="true" />
        <p className="flex-1 leading-5">
          <strong>Preparação local.</strong> Não substitui o prontuário oficial. Assinatura de
          sessão autenticada (não ICP-Brasil); operação sem papel bloqueada até homologação.
        </p>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="inline-flex items-center gap-1 self-start rounded-md px-2 py-1 text-xs font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-auto"
        >
          {open ? 'Ocultar detalhes' : 'Ver requisitos e pendências'}
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
      {open && (
        <div className="border-t border-current/15 bg-background/60 p-3">
          <OfficialClinicalReadiness />
        </div>
      )}
    </div>
  );
}
