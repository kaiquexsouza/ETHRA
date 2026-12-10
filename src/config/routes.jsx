import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

const Scheduling = lazy(() => import('@/pages/Scheduling'));
const ProcessRouteResolver = lazy(() => import('@/components/app/ProcessRouteResolver'));
const Attendance = lazy(() => import('@/pages/Attendance'));
const Guides = lazy(() => import('@/pages/Guides'));
const SurgeryCenter = lazy(() => import('@/pages/SurgeryCenter'));
const Beds = lazy(() => import('@/pages/Beds'));
const Assets = lazy(() => import('@/pages/Assets'));
const Maintenance = lazy(() => import('@/pages/Maintenance'));
const Admin = lazy(() => import('@/pages/Admin'));
const AdminProfessionals = lazy(() => import('@/pages/AdminProfessionals'));
const AdminOrganizations = lazy(() => import('@/pages/AdminOrganizations'));
const AdminUnits = lazy(() => import('@/pages/AdminUnits'));
const AdminDepartments = lazy(() => import('@/pages/AdminDepartments'));
const AdminProfiles = lazy(() => import('@/pages/AdminProfiles'));
const AdminUsers = lazy(() => import('@/pages/AdminUsers'));
const AdminOrgStructure = lazy(() => import('@/pages/AdminOrgStructure'));
const AdminClinicalAccess = lazy(() => import('@/pages/AdminClinicalAccess'));
const AdminProcedureCatalog = lazy(() => import('@/pages/AdminProcedureCatalog'));
const SharedCatalogs = lazy(() => import('@/pages/SharedCatalogs'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Protocols = lazy(() => import('@/pages/Protocols'));
const NewProcess = lazy(() => import('@/pages/NewProcess'));
const ProcessDetail = lazy(() => import('@/pages/ProcessDetail'));
const ProcessModule = lazy(() => import('@/pages/ProcessModule'));
const Expirations = lazy(() => import('@/pages/Expirations'));
const ContractsRegistry = lazy(() => import('@/pages/ContractsRegistry'));
const ContractDetail = lazy(() => import('@/pages/ContractDetail'));
const ContractFinanceDashboard = lazy(() => import('@/pages/ContractFinanceDashboard'));
const PurchaseFinanceDashboard = lazy(() => import('@/pages/PurchaseFinanceDashboard'));
const FinanceHub = lazy(() => import('@/pages/FinanceHub'));
const Suppliers = lazy(() => import('@/pages/Suppliers'));
const SupplierDetail = lazy(() => import('@/pages/SupplierDetail'));
const SupplierRegularity = lazy(() => import('@/pages/SupplierRegularity'));
const Warehouse = lazy(() => import('@/pages/Warehouse'));
const Governance = lazy(() => import('@/pages/Governance'));
const Amendments = lazy(() => import('@/pages/Amendments'));
const Privacy = lazy(() => import('@/pages/Privacy'));
const Reports = lazy(() => import('@/pages/Reports'));
const Transparency = lazy(() => import('@/pages/Transparency'));
const Compliance = lazy(() => import('@/pages/Compliance'));
const Clinical = lazy(() => import('@/pages/Clinical'));
const Regulation = lazy(() => import('@/pages/Regulation'));
const Billing = lazy(() => import('@/pages/Billing'));
const BillingProcedureCatalog = lazy(() => import('@/pages/BillingProcedureCatalog'));
const QueuePanel = lazy(() => import('@/pages/QueuePanel'));
const Integrations = lazy(() => import('@/pages/Integrations'));
const Cortex = lazy(() => import('@/pages/Cortex'));
const WorkTasks = lazy(() => import('@/pages/WorkTasks'));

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
