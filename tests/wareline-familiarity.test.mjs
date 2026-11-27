import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { APP_NAVIGATION_SECTIONS, NAVIGATION_PERMISSION } from '../src/config/navigationConfig.js';
import { INVENTORY_REQUEST_STATUS_LABELS } from '../src/modules/inventory/config/inventoryConfig.js';
import { PROCESS_STAGE_LABELS } from '../src/modules/processes/config/processConfig.js';

const navItems = APP_NAVIGATION_SECTIONS.flatMap((section) => section.items);

test('Wareline familiarity layer exposes familiar entry points without duplicating domains', () => {
  const requisition = navItems.find((item) => item.path === '/requisicoes');
  const stock = navItems.find((item) => item.path === '/almoxarifado');
  const pep = navItems.find((item) => item.path === '/prontuario');
  const queue = navItems.find((item) => item.path === '/painel-senhas');

  assert.equal(requisition, undefined, 'Requisições usam a entrada canônica do Almoxarifado');
  assert.ok(stock?.keywords?.includes('requisição'));
  assert.equal(stock?.label, 'Estoque / Almoxarifado');
  assert.ok(pep?.keywords?.includes('PEP'));
  assert.equal(queue?.label, 'Painel de Senhas');
  assert.equal(NAVIGATION_PERMISSION['/requisicoes'], 'screen.inventory');
  assert.equal(NAVIGATION_PERMISSION['/painel-senhas'], 'screen.queues');
});

test('purchase labels use familiar vocabulary while internal stage keys remain stable', () => {
  assert.match(PROCESS_STAGE_LABELS.coordinator_approval, /autorização/i);
  assert.match(PROCESS_STAGE_LABELS.pricing, /cotação/i);
  assert.match(PROCESS_STAGE_LABELS.awaiting_delivery, /Encomendado/i);
  assert.match(PROCESS_STAGE_LABELS.receiving, /Recebido parcial/i);
  assert.match(PROCESS_STAGE_LABELS.finance_payment, /Recebido total/i);
});

test('internal requisition labels are familiar without changing request status keys', () => {
  assert.equal(INVENTORY_REQUEST_STATUS_LABELS.draft, 'Em lançamento');
  assert.equal(INVENTORY_REQUEST_STATUS_LABELS.pending, 'Em autorização');
  assert.match(INVENTORY_REQUEST_STATUS_LABELS.approved, /Pronta/);
  assert.equal(INVENTORY_REQUEST_STATUS_LABELS.partially_delivered, 'Atendida parcial');
  assert.equal(INVENTORY_REQUEST_STATUS_LABELS.delivered, 'Atendida total');
});

test('shared catalogs are a navigation layer over existing owners, not duplicate forms', () => {
  const source = fs.readFileSync('src/pages/SharedCatalogs.jsx', 'utf8');
  assert.match(source, /Uma porta de entrada familiar/);
  assert.match(source, /\/admin\/unidades/);
  assert.match(source, /\/admin\/setores/);
  assert.match(source, /\/admin\/profissionais/);
  assert.match(source, /\/fornecedores/);
  assert.match(source, /\/almoxarifado\?tab=products/);
  assert.doesNotMatch(source, /ethraData\./);
});

test('stock familiar queries use existing inventory balances batches and movements', () => {
  const source = fs.readFileSync('src/modules/inventory/components/StockQueriesPanel.jsx', 'utf8');
  assert.match(source, /Quantidade \/ valor por estoque/);
  assert.match(source, /Lotes e validades/);
  assert.match(source, /Consumo por centro de custo \/ setor/);
  assert.match(source, /movement\.movement_type !== 'issue'/);
  assert.match(source, /productId \? qty\(row\.quantity\) :/);
});

test('queue module deliberately does not claim public panel or clinical risk classification', () => {
  const gateway = fs.readFileSync('base44/functions/queueGateway/entry.ts', 'utf8');
  const page = fs.readFileSync('src/pages/QueuePanel.jsx', 'utf8');
  assert.match(gateway, /public_panel:[\s\S]*enabled: false/);
  assert.match(page, /não configura classificação clínica/i);
  assert.doesNotMatch(page, /Manchester/i);
});
