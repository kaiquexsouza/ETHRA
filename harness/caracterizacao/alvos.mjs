// Alvos da caracterização: nome usado em casos.mjs -> função pública de src/.
// Estas assinaturas estão congeladas (ver harness/mapa/plano.md, "Assinaturas que não mudam").
import { daysUntil, deadlineLabel, deadlineLevel } from '@/lib/deadlines';
import { calculateContractFinancialSummary } from '@/modules/contracts/services/contractFinancials';

export default {
  daysUntil,
  deadlineLevel,
  deadlineLabel,
  resumoContrato: calculateContractFinancialSummary,
};
