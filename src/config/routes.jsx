import Scheduling from '@/pages/Scheduling';
import ProcessRouteResolver from '@/components/app/ProcessRouteResolver';
import Attendance from '@/pages/Attendance';
import Guides from '@/pages/Guides';
import SurgeryCenter from '@/pages/SurgeryCenter';
import Beds from '@/pages/Beds';
import Assets from '@/pages/Assets';
import Maintenance from '@/pages/Maintenance';
import Admin from '@/pages/Admin';
import AdminProfessionals from '@/pages/AdminProfessionals';
import AdminOrganizations from '@/pages/AdminOrganizations';
import AdminUnits from '@/pages/AdminUnits';
import AdminDepartments from '@/pages/AdminDepartments';
import AdminProfiles from '@/pages/AdminProfiles';
import AdminUsers from '@/pages/AdminUsers';
import AdminOrgStructure from '@/pages/AdminOrgStructure';
import AdminClinicalAccess from '@/pages/AdminClinicalAccess';
import AdminProcedureCatalog from '@/pages/AdminProcedureCatalog';
import SharedCatalogs from '@/pages/SharedCatalogs';
import Dashboard from '@/pages/Dashboard';
import Protocols from '@/pages/Protocols';
import NewProcess from '@/pages/NewProcess';
import ProcessDetail from '@/pages/ProcessDetail';
import ProcessModule from '@/pages/ProcessModule';
import Expirations from '@/pages/Expirations';
import ContractsRegistry from '@/pages/ContractsRegistry';
import ContractDetail from '@/pages/ContractDetail';
import ContractFinanceDashboard from '@/pages/ContractFinanceDashboard';
import PurchaseFinanceDashboard from '@/pages/PurchaseFinanceDashboard';
import FinanceHub from '@/pages/FinanceHub';
import Suppliers from '@/pages/Suppliers';
import SupplierDetail from '@/pages/SupplierDetail';
import SupplierRegularity from '@/pages/SupplierRegularity';
import Warehouse from '@/pages/Warehouse';
import Governance from '@/pages/Governance';
import Amendments from '@/pages/Amendments';
import Privacy from '@/pages/Privacy';
import Reports from '@/pages/Reports';
import Transparency from '@/pages/Transparency';
import Compliance from '@/pages/Compliance';
import Clinical from '@/pages/Clinical';
import Regulation from '@/pages/Regulation';
import Billing from '@/pages/Billing';
import BillingProcedureCatalog from '@/pages/BillingProcedureCatalog';
import QueuePanel from '@/pages/QueuePanel';
import Integrations from '@/pages/Integrations';
import Cortex from '@/pages/Cortex';
import WorkTasks from '@/pages/WorkTasks';
import { Navigate } from 'react-router-dom';

export const ADMIN_ROUTES = [
  { path: '/admin', element: <Admin /> },
  { path: '/admin/profissionais', element: <AdminProfessionals /> },
  { path: '/admin/organizacoes', element: <AdminOrganizations /> },
  { path: '/admin/unidades', element: <AdminUnits /> },
  { path: '/admin/setores', element: <AdminDepartments /> },
  { path: '/admin/perfis', element: <AdminProfiles /> },
  { path: '/admin/usuarios', element: <AdminUsers /> },
  { path: '/admin/estrutura-organizacional', element: <AdminOrgStructure /> },
  { path: '/admin/acessos-clinicos', element: <AdminClinicalAccess /> },
  { path: '/admin/procedimentos', element: <AdminProcedureCatalog /> },
  { path: '/admin/integracoes', element: <Integrations /> },
  { path: '/admin/cadastros', element: <SharedCatalogs /> },
];

export const PERMISSION_ROUTE_GROUPS = [
  { permission: 'screen.scheduling', routes: [{ path: '/agendamento', element: <Scheduling /> }] },
  { permission: 'screen.attendance', routes: [{ path: '/atendimentos', element: <Attendance /> }] },
  { permission: 'screen.guides', routes: [{ path: '/guias', element: <Guides /> }] },
  {
    permission: 'screen.surgery',
    routes: [{ path: '/centro-cirurgico', element: <SurgeryCenter /> }],
  },
  { permission: 'screen.beds', routes: [{ path: '/leitos', element: <Beds /> }] },
  { permission: 'screen.assets', routes: [{ path: '/patrimonio', element: <Assets /> }] },
  { permission: 'screen.maintenance', routes: [{ path: '/manutencao', element: <Maintenance /> }] },

  {
    permission: 'screen.dashboard',
    routes: [
      { path: '/', element: <Dashboard /> },
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/cortex', element: <Cortex /> },
      { path: '/tarefas', element: <WorkTasks /> },
    ],
  },
  {
    permission: 'screen.protocols',
    routes: [
      { path: '/protocolos', element: <Protocols /> },
      { path: '/protocolos/:id', element: <ProcessDetail /> },
    ],
  },
  { permission: 'process.create', routes: [{ path: '/protocolos/novo', element: <NewProcess /> }] },
  {
    permission: 'process.view',
    routes: [{ path: '/processo/:id', element: <ProcessRouteResolver /> }],
  },
  {
    permission: 'screen.purchases',
    routes: [
      { path: '/compras/processos/:id', element: <ProcessDetail /> },
      { path: '/compras/*', element: <ProcessModule type="purchase" /> },
    ],
  },
  {
    permission: 'screen.contracts',
    routes: [
      { path: '/contratos', element: <Navigate to="/contratos/vigentes" replace /> },
      { path: '/contratos/vigentes', element: <ContractsRegistry /> },
      { path: '/contratos/financeiro', element: <ContractFinanceDashboard /> },
      { path: '/contratos/vigentes/:id', element: <ContractDetail /> },
      { path: '/contratos/processos/:id', element: <ProcessDetail /> },
      { path: '/contratos/*', element: <ProcessModule type="contracting" /> },
    ],
  },
  {
    permission: 'screen.finance',
    routes: [
      { path: '/financeiro', element: <FinanceHub /> },
      { path: '/financeiro/processos/:id', element: <ProcessDetail /> },
      { path: '/financeiro/contratos', element: <ContractFinanceDashboard /> },
      { path: '/financeiro/compras', element: <PurchaseFinanceDashboard /> },
    ],
  },
  {
    permission: 'screen.suppliers',
    routes: [
      { path: '/fornecedores', element: <Suppliers /> },
      { path: '/fornecedores/:id', element: <SupplierDetail /> },
    ],
  },
  {
    permission: 'screen.inventory',
    routes: [
      { path: '/almoxarifado/processos/:id', element: <ProcessDetail /> },
      { path: '/almoxarifado/*', element: <Warehouse /> },
      { path: '/requisicoes', element: <Navigate to="/almoxarifado?tab=requests" replace /> },
    ],
  },
  {
    permission: 'screen.queues',
    routes: [{ path: '/painel-senhas', element: <QueuePanel /> }],
  },
  {
    permission: 'screen.expirations',
    routes: [{ path: '/vencimentos/*', element: <Expirations /> }],
  },
  {
    permission: 'screen.governance',
    routes: [
      { path: '/governanca/*', element: <Governance /> },
      { path: '/emendas', element: <Amendments /> },
      { path: '/conformidade/*', element: <Compliance /> },
      { path: '/regularidade', element: <SupplierRegularity /> },
    ],
  },
  {
    permission: 'screen.transparency',
    routes: [{ path: '/transparencia/*', element: <Transparency /> }],
  },
  { permission: 'screen.reports', routes: [{ path: '/relatorios/*', element: <Reports /> }] },
  { permission: 'screen.lgpd', routes: [{ path: '/lgpd/*', element: <Privacy /> }] },
  { permission: 'screen.clinical', routes: [{ path: '/prontuario/*', element: <Clinical /> }] },
  { permission: 'screen.regulation', routes: [{ path: '/regulacao/*', element: <Regulation /> }] },
  {
    permission: 'screen.billing',
    routes: [
      { path: '/faturamento', element: <Billing /> },
      { path: '/faturamento/profissionais', element: <AdminProfessionals /> },
      { path: '/faturamento/catalogo', element: <BillingProcedureCatalog /> },
    ],
  },
];
