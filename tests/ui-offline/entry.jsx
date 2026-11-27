import Dashboard from '@/pages/Dashboard.jsx';
import StatusBadgeFixture from './StatusBadgeFixture';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import AppLayout from '@/components/app/AppLayout.jsx';
import Billing from '@/pages/Billing.jsx';
import Clinical from '@/pages/Clinical.jsx';
import Regulation from '@/pages/Regulation.jsx';
import ContractDetail from '@/pages/ContractDetail.jsx';
import ContractFinanceDashboard from '@/pages/ContractFinanceDashboard.jsx';
import ProcessDetail from '@/pages/ProcessDetail.jsx';
import ProcessModule from '@/pages/ProcessModule.jsx';
import Protocols from '@/pages/Protocols.jsx';
import Suppliers from '@/pages/Suppliers.jsx';
import ContractsRegistry from '@/pages/ContractsRegistry.jsx';
import Warehouse from '@/pages/Warehouse.jsx';
import Governance from '@/pages/Governance.jsx';
import Privacy from '@/pages/Privacy.jsx';
import Catalog from '@/pages/AdminProcedureCatalog.jsx';
import Admin from '@/pages/Admin.jsx';
import PageHeader from '@/components/common/PageHeader.jsx';
localStorage.setItem('ethra_unit', 'ux-unit');
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/status-visual-fixture" element={<StatusBadgeFixture />} />
          <Route path="/faturamento" element={<Billing />} />
          <Route path="/prontuario" element={<Clinical />} />
          <Route path="/regulacao" element={<Regulation />} />
          <Route path="/contratos/vigentes/:id" element={<ContractDetail />} />
          <Route path="/contratos/financeiro" element={<ContractFinanceDashboard />} />
          <Route path="/protocolos/:id" element={<ProcessDetail />} />
          <Route path="/compras" element={<ProcessModule type="purchase" />} />
          <Route path="/protocolos" element={<Protocols />} />
          <Route path="/fornecedores" element={<Suppliers />} />
          <Route path="/contratos/vigentes" element={<ContractsRegistry />} />
          <Route path="/almoxarifado" element={<Warehouse />} />
          <Route path="/governanca" element={<Governance />} />
          <Route path="/lgpd" element={<Privacy />} />
          <Route path="/admin/procedimentos" element={<Catalog />} />
          <Route path="/admin" element={<Admin />} />
          <Route
            path="*"
            element={
              <PageHeader
                title="Cenário isolado de revisão UX"
                description="Somente componentes de interface. Dados inteiramente fictícios."
              />
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  </QueryClientProvider>,
);
