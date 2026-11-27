import { useState } from 'react';
import { Activity, ArrowRight, ShieldCheck } from 'lucide-react';
import StatusBadge from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { captureClinicalBillingCandidate } from '@/modules/billing/services/billingService';

const dt = (value) => (value ? new Date(value).toLocaleString('pt-BR') : '—');

export default function ClinicalBillingCandidatesPanel({
  unit,
  competence,
  instrument,
  payerType,
  candidates = [],
  canWrite,
  onChanged,
}) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const capture = async (candidate) => {
    if (!unit || !canWrite || candidate.candidate_status !== 'ready_for_billing_validation') return;
    setBusyId(candidate.clinical_record_id);
    setError('');
    setNotice('');
    try {
      const result = await captureClinicalBillingCandidate({
        organizationId: unit.organization_id,
        unitId: unit.id,
        clinicalRecordId: candidate.clinical_record_id,
        competence,
        referenceCompetence: competence,
        billingType: instrument,
        payerType,
      });
      setNotice(
        result.idempotent
          ? 'Este procedimento já havia sido capturado pelo Faturamento.'
          : result.event?.status === 'validation'
            ? 'Produção capturada com pendências. Revise-a na aba Produção.'
            : 'Produção capturada para validação interna. Nenhum envio oficial foi realizado.',
      );
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível capturar a produção clínica.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            Clinical → Billing
          </p>
          <h3 className="mt-1 font-heading text-lg font-semibold">
            Produção candidata da assistência
          </h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
            Procedimentos assinados no ETHRA Clinical chegam aqui com identificação mínima,
            atendimento e vínculo profissional. Evoluções, hipóteses e textos clínicos não são
            copiados para esta fila. Capturar inicia a validação do Faturamento; não transmite nem
            reconhece receita.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border bg-muted/15 px-3 py-2 text-xs">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Minimização de dados ativa
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="status-success mt-4 rounded-lg border p-3 text-sm">
          {notice}
        </p>
      )}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-4 py-3">Paciente / atendimento</th>
              <th className="px-4 py-3">Execução</th>
              <th className="px-4 py-3">Procedimento</th>
              <th className="px-4 py-3">Executante</th>
              <th className="px-4 py-3">Situação</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {candidates.length ? (
              candidates.map((candidate) => (
                <tr key={candidate.clinical_record_id} className="border-t align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold">{candidate.patient?.display_name || 'Paciente'}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {(candidate.patient?.medical_record_number || 'Prontuário não informado') +
                        ' • ' +
                        (candidate.visit_number || candidate.visit_id)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{dt(candidate.performed_at)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {candidate.regulation_request_id
                        ? 'Regulação vinculada'
                        : 'Sem regulação vinculada'}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">
                      {(candidate.procedure_code || 'Sem código') +
                        ' • ' +
                        (candidate.procedure_name || 'Procedimento sem descrição')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {(candidate.coding_system || 'internal') +
                        ' • quantidade ' +
                        Number(candidate.quantity || 0).toLocaleString('pt-BR')}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{candidate.professional_name || 'Sem vínculo'}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {(candidate.specialty_name || 'Especialidade não informada') +
                        ' • CBO ' +
                        (candidate.cbo || '—')}
                    </p>
                    {candidate.supplier_name && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {candidate.supplier_name}
                        {candidate.contract_number
                          ? ' • contrato ' + candidate.contract_number
                          : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {candidate.candidate_status === 'ready_for_billing_validation' ? (
                      <StatusBadge className="status-info">Pronta para validação</StatusBadge>
                    ) : candidate.candidate_status === 'needs_billing_mapping' ? (
                      <StatusBadge className="status-info">Mapear contrato</StatusBadge>
                    ) : (
                      <StatusBadge className="status-warning">Corrigir no Clinical</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canWrite && candidate.candidate_status === 'ready_for_billing_validation' ? (
                      <Button
                        size="sm"
                        disabled={Boolean(busyId)}
                        onClick={() => capture(candidate)}
                      >
                        {busyId === candidate.clinical_record_id
                          ? 'Capturando...'
                          : 'Validar no Faturamento'}
                        {busyId !== candidate.clinical_record_id && (
                          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        )}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {canWrite
                          ? candidate.candidate_status === 'needs_billing_mapping'
                            ? 'Regularizar contrato/tabela'
                            : 'Aguardando correção clínica'
                          : 'Somente leitura'}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                  <Activity className="mx-auto mb-2 h-5 w-5" />
                  Nenhum procedimento clínico assinado aguarda captura nesta unidade.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
