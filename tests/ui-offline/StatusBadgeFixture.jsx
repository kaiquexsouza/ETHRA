import StatusBadge from '@/components/common/StatusBadge';
import { PROCESS_STATUS_LABELS } from '@/modules/processes/config/processConfig';
import { CONTRACT_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '@/modules/contracts/config/contractConfig';
import { BILLING_EVENT_STATUS_LABELS } from '@/modules/billing/config/susBillingConfig';

// Browser-only fixture. It never imports services or writes data.
export default function StatusBadgeFixture() {
  const labels = [...new Set([...Object.values(PROCESS_STATUS_LABELS), ...Object.values(CONTRACT_STATUS_LABELS), ...Object.values(PAYMENT_STATUS_LABELS), ...Object.values(BILLING_EVENT_STATUS_LABELS)])];
  return <section><h1>Status · cenário visual isolado</h1>
    <div className="min-w-0 overflow-x-auto rounded-xl border" data-status-scroll="true">
      <table className="w-full min-w-[720px] text-sm"><thead><tr><th>Assunto</th><th>Status</th><th>Data</th></tr></thead><tbody>
        {labels.map(label => <tr key={label} className="border-t"><td className="w-full p-3">Descrição fictícia para comprimir a coluna de status sem cortar seu conteúdo.</td><td className="p-3"><StatusBadge>{label}</StatusBadge></td><td className="whitespace-nowrap p-3">08/09/2026</td></tr>)}
      </tbody></table>
    </div>
  </section>;
}
