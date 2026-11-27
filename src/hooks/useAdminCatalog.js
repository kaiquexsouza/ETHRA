import { useCallback, useEffect, useState } from 'react';
import {
  listAdminCatalog,
  saveAdminCatalog,
  toggleAdminCatalogStatus,
} from '@/modules/administration/services/userAccessService';

export default function useAdminCatalog(entityName) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    setLoading(true);
    return listAdminCatalog(entityName)
      .then(setItems)
      .finally(() => setLoading(false));
  }, [entityName]);
  useEffect(() => {
    load();
  }, [load]);
  const save = async (data, id) => {
    await saveAdminCatalog(entityName, data, id || '');
    await load();
  };
  const toggle = async (item) => {
    await toggleAdminCatalogStatus(entityName, item);
    await load();
  };
  return { items, loading, save, toggle };
}
