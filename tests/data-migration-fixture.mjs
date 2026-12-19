import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareIds } from '../scripts/lib/data-migration/normalize.mjs';

// Origem sintética: devolve o que recebe, em páginas de 2, ordenado por id.
export function arraySource(data, { pageSize = 2 } = {}) {
  return {
    describe: () => ({ kind: 'teste' }),
    count: async (entity) => (data[entity] || []).length,
    async *pages(entity) {
      const rows = [...(data[entity] || [])].sort((a, b) => compareIds(a.id, b.id));
      for (let index = 0; index < rows.length; index += pageSize)
        yield rows.slice(index, index + pageSize);
    },
  };
}

export function tempDir(t, prefix = 'ethra-migracao-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'exportacao');
}

const meta = (id) => ({
  id,
  created_date: '2026-01-02T03:04:05.000Z',
  updated_date: '2026-01-02T03:04:05.000Z',
  created_by: 'teste@example.invalid',
});

// Dados que importam e reconciliam sem diferença. bal-2 é órfão de propósito: o SQL atual
// ainda não tem chave estrangeira, só o relatório acusa.
export function validData() {
  return {
    Organization: [{ ...meta('org-1'), name: '[DEMO] Organização', status: 'active' }],
    Unit: [
      {
        ...meta('unit-1'),
        organization_id: 'org-1',
        code: 'U1',
        name: '[DEMO] Unidade',
        status: 'active',
      },
    ],
    Supplier: [
      {
        ...meta('sup-1'),
        organization_id: 'org-1',
        cnpj: '00000000000100',
        legal_name: '[DEMO] Fornecedor',
        status: 'active',
        // Data vazia vira nulo.
        registration_status_date: '',
      },
    ],
    InventoryLocation: [
      {
        ...meta('loc-1'),
        organization_id: 'org-1',
        unit_id: 'unit-1',
        code: 'CENTRAL',
        name: '[DEMO] Central',
        location_type: 'central',
        status: 'active',
      },
    ],
    InventoryProduct: [
      {
        ...meta('prod-1'),
        organization_id: 'org-1',
        code: 'P1',
        description: '[DEMO] Luva',
        unit: 'UN',
        status: 'active',
      },
    ],
    InventoryBalance: [
      {
        ...meta('bal-1'),
        organization_id: 'org-1',
        unit_id: 'unit-1',
        location_id: 'loc-1',
        product_id: 'prod-1',
        quantity: '12.5',
        average_cost: 0.1,
      },
      {
        ...meta('bal-2'),
        // Sem fuso: tratado como UTC.
        created_date: '2026-01-02T03:04:05',
        organization_id: 'org-1',
        unit_id: 'unit-1',
        location_id: 'loc-1',
        product_id: 'prod-2-ausente-de-proposito',
        quantity: 3,
      },
    ],
  };
}
