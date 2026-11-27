import { useEffect, useState } from 'react';
import { loadAdminCatalogReferences } from '@/modules/administration/services/userAccessService';
import CatalogPage from '@/components/admin/CatalogPage';
export default function AdminUnits() {
  const [orgs, setOrgs] = useState([]);
  useEffect(() => {
    loadAdminCatalogReferences().then(({ organizations }) => setOrgs(organizations));
  }, []);
  const fields = [
    {
      name: 'organization_id',
      label: 'Organização',
      type: 'select',
      required: true,
      options: orgs.map((o) => ({ value: o.id, label: o.name })),
    },
    { name: 'code', label: 'Sigla', required: true },
    { name: 'name', label: 'Nome completo', required: true, wide: true },
    { name: 'cnes', label: 'CNES da unidade' },
    { name: 'municipality_ibge', label: 'Código IBGE do município' },
    {
      name: 'time_zone',
      label: 'Fuso da jornada clínica',
      type: 'select',
      options: [
        { value: '', label: 'Padrão institucional: America/Sao_Paulo' },
        ...['America/Sao_Paulo', 'America/Manaus', 'America/Rio_Branco', 'America/Noronha'].map(
          (zone) => ({ value: zone, label: zone }),
        ),
      ],
    },
  ];
  const columns = [
    { key: 'code', label: 'Sigla' },
    { key: 'name', label: 'Unidade' },
    { key: 'cnes', label: 'CNES' },
    { key: 'status', label: 'Situação' },
  ];
  return (
    <CatalogPage
      entity="Unit"
      title="Unidades"
      description="Hospitais, centros, policlínicas e demais unidades. Informe o CNES para reaproveitamento automático no Faturamento SUS."
      fields={fields}
      columns={columns}
    />
  );
}
