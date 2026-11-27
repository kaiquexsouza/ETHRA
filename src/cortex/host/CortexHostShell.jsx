import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { queryCortex } from '@/modules/cortex/services/cortexService';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  CortexAssistantProvider,
  CortexAssistantDock,
  CortexContextBridge,
  createHostCortexTransport,
} from '@/cortex/assistant';
import '@/cortex/assistant/assistant.css';

function routeReference(pathname) {
  let match = pathname.match(/^\/protocolos\/([^/]+)$/);
  if (match && match[1] !== 'novo')
    return { record: { entity: 'Process', id: match[1] }, module: 'protocols' };

  match = pathname.match(/^\/(?:compras|contratos|financeiro|almoxarifado)\/processos\/([^/]+)$/);
  if (match) return { record: { entity: 'Process', id: match[1] }, module: 'process' };

  match = pathname.match(/^\/contratos\/vigentes\/([^/]+)$/);
  if (match) return { record: { entity: 'Contract', id: match[1] }, module: 'contracts' };

  match = pathname.match(/^\/fornecedores\/([^/]+)$/);
  if (match) return { record: { entity: 'Supplier', id: match[1] }, module: 'suppliers' };

  return { record: null, module: pathname.split('/').filter(Boolean)[0] || 'dashboard' };
}

function referencePath(reference) {
  if (!reference?.id || !reference?.entity) return '';
  const id = encodeURIComponent(reference.id);
  return (
    {
      Process: `/protocolos/${id}`,
      Contract: `/contratos/vigentes/${id}`,
      Supplier: `/fornecedores/${id}`,
      InventoryProduct: '/almoxarifado',
      FinancialTitle: '/financeiro',
      BillingEvent: '/faturamento',
      ClinicalVisit: '/prontuario?visitId=' + id,
      CareAppointment: '/agendamento',
      HospitalAsset: '/patrimonio',
      MaintenanceWorkOrder: '/manutencao',
      RegulationRequest: '/regulacao',
      CareAuthorization: '/guias',
      AccountabilityCycle: '/governanca',
      Partnership: '/governanca',
      GovernanceAllocation: '/governanca',
      InstitutionalDocument: '/vencimentos',
      ProcessingActivity: '/lgpd',
      IntegrationJob: '/admin/integracoes',
    }[reference.entity] || ''
  );
}

function CortexRouteContext() {
  const location = useLocation();
  const context = useMemo(() => routeReference(location.pathname), [location.pathname]);
  // O prontuário gerencia o episódio selecionado internamente; evita um bridge global
  // limpar o contexto clínico enquanto o usuário troca de paciente/atendimento na mesma rota.
  if (location.pathname.startsWith('/prontuario') || location.pathname === '/financeiro')
    return null;
  return (
    <CortexContextBridge
      record={context.record}
      module={context.module}
      route={location.pathname}
      filters={Object.fromEntries(new URLSearchParams(location.search))}
    />
  );
}

export default function CortexHostShell({ children }) {
  const activeUnit = useActiveUnit();
  const { effectivePermissions, isExperienceSimulation } = useAuth();
  const navigate = useNavigate();
  const previewPermissions = isExperienceSimulation ? effectivePermissions : undefined;

  const transport = useMemo(
    () =>
      createHostCortexTransport({
        getHostContext: () => ({
          unitId: activeUnit.unitId,
          sessionRevision: activeUnit.scopeKey,
          previewPermissions,
        }),
        invoke: async (request) => {
          try {
            const data = await queryCortex(request);
            if (data?.error) throw new Error(data.error);
            return data;
          } catch (error) {
            throw new Error(
              error?.response?.data?.error ||
                error?.data?.error ||
                error?.message ||
                'Não foi possível consultar o ETHRA Cortex.',
            );
          }
        },
      }),
    [activeUnit.unitId, activeUnit.scopeKey, previewPermissions],
  );

  if (!activeUnit.hasScope || !activeUnit.unitId) return children;

  return (
    <CortexAssistantProvider
      key={activeUnit.scopeKey}
      transport={transport}
      hostSessionKey={activeUnit.scopeKey}
      onNavigateRoute={(route) => navigate(route)}
      onNavigate={(reference, fields = {}) => {
        const path =
          reference.entity === 'ClinicalVisit' && fields.patient_id
            ? '/prontuario?patientId=' +
              encodeURIComponent(fields.patient_id) +
              '&visitId=' +
              encodeURIComponent(reference.id) +
              '&unitId=' +
              encodeURIComponent(activeUnit.unitId)
            : referencePath(reference);
        if (path) navigate(path);
      }}
    >
      {children}
      <CortexRouteContext />
      <CortexAssistantDock />
    </CortexAssistantProvider>
  );
}
