import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import PurchaseItemsEditor from '@/components/purchases/PurchaseItemsEditor';
import {
  addPurchaseItem,
  cancelPurchaseItem,
  createPurchaseUom,
  loadPurchaseItemsContext,
  updatePurchaseItem,
} from '@/modules/purchases/services/purchaseService';

export default function PurchaseRequestItemsPanel({
  process,
  user,
  onChanged,
  title = 'Itens enviados pelo solicitante',
  description = 'Estes são os itens oficiais da solicitação. O setor de Compras usa esta lista apenas como base para registrar as cotações.',
}) {
  const { effectiveIsAdmin } = useAuth();
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [maps, setMaps] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const data = await loadPurchaseItemsContext(process.id);
    setItems(data.items);
    setUnits(data.units);
    setQuotes(data.quotes);
    setMaps(data.maps);
  };
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar os itens da solicitação.'));
  }, [process.id]);

  const isOwner = user?.id === process.requester_user_id;
  const isAdmin = effectiveIsAdmin;
  const quotationStarted = quotes.length > 0 || maps.length > 0;
  const editable = Boolean(
    (isOwner || isAdmin) &&
      !quotationStarted &&
      !['completed', 'cancelled', 'rejected'].includes(process.status),
  );
  const lockReason = quotationStarted
    ? 'Os itens ficam bloqueados após o início das cotações para preservar a integridade dos valores já registrados. Se houver erro depois disso, o processo deve ser devolvido para correção antes de uma nova rodada de cotações.'
    : !(isOwner || isAdmin)
      ? 'A lista é definida pelo setor solicitante. O Compras registra apenas os valores recebidos dos fornecedores.'
      : '';

  const finishFast = () => {
    setBusy(false);
    Promise.resolve(onChanged?.()).catch(() => {});
  };

  const add = async (payload) => {
    setBusy(true);
    setError('');
    try {
      const item = await addPurchaseItem({ process, user, items, payload });
      setItems((current) =>
        [...current, item].sort((a, b) => (a.sequence || 0) - (b.sequence || 0)),
      );
      finishFast();
    } catch (err) {
      setError(err.message || 'Não foi possível adicionar o item.');
      setBusy(false);
    }
  };

  const update = async (item, payload) => {
    setBusy(true);
    setError('');
    try {
      const updated = await updatePurchaseItem({ process, user, item, payload });
      setItems((current) => current.map((x) => (x.id === item.id ? updated : x)));
      finishFast();
    } catch (err) {
      setError(err.message || 'Não foi possível editar o item.');
      setBusy(false);
    }
  };

  const remove = async (item) => {
    setBusy(true);
    setError('');
    try {
      await cancelPurchaseItem({ process, user, item });
      setItems((current) => current.filter((x) => x.id !== item.id));
      finishFast();
    } catch (err) {
      setError(err.message || 'Não foi possível remover o item.');
      setBusy(false);
    }
  };

  const addUnit = async (payload) => {
    setBusy(true);
    setError('');
    try {
      const created = await createPurchaseUom({ process, user, ...payload });
      if (!units.some((u) => u.id === created.id)) setUnits((current) => [...current, created]);
      setBusy(false);
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar a unidade de medida.');
      setBusy(false);
    }
  };

  const normalized = useMemo(
    () => items.map((i, index) => ({ ...i, sequence: index + 1 })),
    [items],
  );

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <PurchaseItemsEditor
        items={normalized}
        unitOptions={units}
        editable={editable}
        busy={busy}
        title={title}
        description={description}
        onAdd={add}
        onUpdate={update}
        onRemove={remove}
        onAddUnit={addUnit}
        lockReason={lockReason}
      />
    </div>
  );
}
