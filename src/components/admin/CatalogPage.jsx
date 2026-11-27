import { useState } from 'react';
import PageHeader from '@/components/common/PageHeader';
import CatalogForm from '@/components/admin/CatalogForm';
import CatalogTable from '@/components/admin/CatalogTable';
import useAdminCatalog from '@/hooks/useAdminCatalog';

export default function CatalogPage({ entity, title, description, fields, columns }) {
  const { items, loading, save, toggle } = useAdminCatalog(entity);
  const [editing, setEditing] = useState(null);
  const persist = async (data) => {
    await save(data, editing?.id);
    setEditing(null);
  };
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader eyebrow="Administração" title={title} description={description} />
      <div className="grid gap-6">
        <CatalogForm
          fields={fields}
          initial={editing}
          onSave={persist}
          onCancel={() => setEditing(null)}
        />
        <CatalogTable
          items={items}
          columns={columns}
          loading={loading}
          onEdit={setEditing}
          onToggle={toggle}
        />
      </div>
    </div>
  );
}
