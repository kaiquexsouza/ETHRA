import CatalogPage from '@/components/admin/CatalogPage';
const fields = [
  { name: 'name', label: 'Nome curto', required: true },
  { name: 'legal_name', label: 'Razão social', required: true },
  { name: 'cnpj', label: 'CNPJ' },
];
const columns = [
  { key: 'name', label: 'Organização' },
  { key: 'legal_name', label: 'Razão social' },
  { key: 'cnpj', label: 'CNPJ' },
  { key: 'status', label: 'Situação' },
];
export default function AdminOrganizations() {
  return (
    <CatalogPage
      entity="Organization"
      title="Organizações"
      description="Clientes e instituições administradas pela ETHRA."
      fields={fields}
      columns={columns}
    />
  );
}
