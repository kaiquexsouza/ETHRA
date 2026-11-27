import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const emptyItem = { description: '', specification: '', quantity: '1', unit: 'UN' };

export default function PurchaseItemsEditor({
  items = [],
  unitOptions = [],
  editable = false,
  busy = false,
  title = 'Itens da solicitação',
  description = 'Informe exatamente os itens, quantidades e unidades que serão cotados.',
  onAdd,
  onUpdate,
  onRemove,
  onAddUnit,
  onDraftChange = null,
  lockReason = '',
}) {
  const [draft, setDraft] = useState(emptyItem);
  // Lets the parent include an item that was typed but not yet added to the list.
  useEffect(() => {
    if (!onDraftChange) return;
    const complete = draft.description.trim() && Number(draft.quantity) > 0 && draft.unit;
    onDraftChange(
      complete
        ? {
            ...draft,
            description: draft.description.trim(),
            specification: draft.specification.trim(),
            quantity: Number(draft.quantity),
            unit: draft.unit,
          }
        : null,
    );
  }, [draft, onDraftChange]);
  const [editId, setEditId] = useState('');
  const [editForm, setEditForm] = useState(emptyItem);
  const [showUnitForm, setShowUnitForm] = useState(false);
  const [unitForm, setUnitForm] = useState({ code: '', label: '' });
  const sortedUnits = useMemo(
    () => [...unitOptions].sort((a, b) => (a.code || '').localeCompare(b.code || '')),
    [unitOptions],
  );

  const submitAdd = async (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (!draft.description.trim() || Number(draft.quantity) <= 0 || !draft.unit) return;
    await onAdd?.({
      ...draft,
      description: draft.description.trim(),
      specification: draft.specification.trim(),
      quantity: Number(draft.quantity),
      unit: draft.unit,
    });
    setDraft({ ...emptyItem, unit: draft.unit || 'UN' });
  };
  const startEdit = (item) => {
    setEditId(item.id);
    setEditForm({
      description: item.description || '',
      specification: item.specification || '',
      quantity: item.quantity || 1,
      unit: item.unit || 'UN',
    });
  };
  const saveEdit = async (item) => {
    if (!editForm.description.trim() || Number(editForm.quantity) <= 0 || !editForm.unit) return;
    await onUpdate?.(item, {
      ...editForm,
      description: editForm.description.trim(),
      specification: editForm.specification.trim(),
      quantity: Number(editForm.quantity),
    });
    setEditId('');
  };
  const addUnit = async (e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const code = unitForm.code.trim().toUpperCase().replace(/\s+/g, '');
    const label = unitForm.label.trim();
    if (!code || !label) return;
    const created = await onAddUnit?.({ code, label });
    const selectedCode = created?.code || code;
    setDraft((d) => ({ ...d, unit: selectedCode }));
    setEditForm((d) => ({ ...d, unit: selectedCode }));
    setUnitForm({ code: '', label: '' });
    setShowUnitForm(false);
  };

  return (
    <div className="rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          {items.length} item(ns)
        </span>
      </div>

      {!editable && lockReason && (
        <div className="mt-4 rounded-lg border border-amber-200/70 bg-amber-50/50 px-3 py-2 text-xs leading-5 text-amber-900">
          {lockReason}
        </div>
      )}

      {editable && (
        <div
          className="mt-5 grid gap-3 md:grid-cols-12"
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            const tagName = e.target instanceof HTMLElement ? e.target.tagName : '';
            if (tagName === 'TEXTAREA' || tagName === 'BUTTON') return;
            e.preventDefault();
            e.stopPropagation();
            submitAdd(e);
          }}
        >
          <input
            aria-required="true"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="Descrição do item"
            className="rounded-lg border bg-background px-3 py-2.5 text-sm md:col-span-4"
          />
          <input
            value={draft.specification}
            onChange={(e) => setDraft({ ...draft, specification: e.target.value })}
            placeholder="Especificação (cor, tamanho, modelo...)"
            className="rounded-lg border bg-background px-3 py-2.5 text-sm md:col-span-4"
          />
          <input
            min="0.001"
            step="0.001"
            type="number"
            aria-required="true"
            value={draft.quantity}
            onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
            aria-label="Quantidade"
            className="rounded-lg border bg-background px-3 py-2.5 text-sm md:col-span-2"
          />
          <select
            aria-required="true"
            value={draft.unit}
            onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
            aria-label="Unidade de medida"
            className="rounded-lg border bg-background px-3 py-2.5 text-sm md:col-span-2"
          >
            <option value="">Unidade</option>
            {sortedUnits.map((u) => (
              <option key={u.id || u.code} value={u.code}>
                {u.code} — {u.label}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-12">
            <button
              type="button"
              onClick={() => setShowUnitForm((v) => !v)}
              className="text-xs font-medium text-primary hover:underline"
            >
              <Plus className="mr-1 inline h-3.5 w-3.5" />
              Cadastrar nova unidade de medida
            </button>
            <Button disabled={busy} type="button" onClick={submitAdd}>
              Adicionar item
            </Button>
          </div>
        </div>
      )}

      {editable && showUnitForm && (
        <div
          data-uom-editor
          className="mt-3 grid gap-2 rounded-lg border bg-muted/25 p-3 sm:grid-cols-[140px_1fr_auto_auto]"
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            e.stopPropagation();
            addUnit(e);
          }}
        >
          <input
            required
            maxLength={12}
            value={unitForm.code}
            onChange={(e) => setUnitForm({ ...unitForm, code: e.target.value.toUpperCase() })}
            placeholder="Sigla: CX"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <input
            required
            value={unitForm.label}
            onChange={(e) => setUnitForm({ ...unitForm, label: e.target.value })}
            placeholder="Descrição: Caixa"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <Button size="sm" type="button" disabled={busy} onClick={addUnit}>
            Salvar
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setShowUnitForm(false)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mt-5 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhum item informado ainda.
        </div>
      ) : (
        <>
          <div className="mt-5 space-y-3 md:hidden">
            {items.map((item) => (
              <MobileItem
                key={item.id}
                item={item}
                editing={editId === item.id}
                form={editForm}
                setForm={setEditForm}
                units={sortedUnits}
                editable={editable}
                busy={busy}
                onStart={() => startEdit(item)}
                onCancel={() => setEditId('')}
                onSave={() => saveEdit(item)}
                onRemove={() => onRemove?.(item)}
              />
            ))}
          </div>
          <div className="mt-5 hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/45 text-left">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5">Qtd.</th>
                  <th className="px-3 py-2.5">Unidade</th>
                  {editable && <th className="px-3 py-2.5 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) =>
                  editId === item.id ? (
                    <tr key={item.id} className="border-t">
                      <td className="px-3 py-3">{item.sequence}</td>
                      <td className="px-3 py-3">
                        <input
                          value={editForm.description}
                          onChange={(e) =>
                            setEditForm({ ...editForm, description: e.target.value })
                          }
                          className="w-full rounded-md border px-2 py-1.5"
                        />
                        <input
                          value={editForm.specification}
                          onChange={(e) =>
                            setEditForm({ ...editForm, specification: e.target.value })
                          }
                          placeholder="Especificação"
                          className="mt-2 w-full rounded-md border px-2 py-1.5 text-xs"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          min="0.001"
                          step="0.001"
                          type="number"
                          value={editForm.quantity}
                          onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                          className="w-24 rounded-md border px-2 py-1.5"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={editForm.unit}
                          onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
                          className="rounded-md border px-2 py-1.5"
                        >
                          {sortedUnits.map((u) => (
                            <option key={u.id || u.code} value={u.code}>
                              {u.code} — {u.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button size="sm" disabled={busy} onClick={() => saveEdit(item)}>
                          Salvar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setEditId('')}
                        >
                          Cancelar
                        </Button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={item.id} className="border-t">
                      <td className="px-3 py-3">{item.sequence}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{item.description}</p>
                        {item.specification && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.specification}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">{item.quantity}</td>
                      <td className="px-3 py-3">{item.unit}</td>
                      {editable && (
                        <td className="px-3 py-3 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => startEdit(item)}
                          >
                            <Pencil className="mr-1 h-3.5 w-3.5" />
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy || items.length <= 1}
                            onClick={() => onRemove?.(item)}
                          >
                            <Trash2 className="mr-1 h-3.5 w-3.5" />
                            Remover
                          </Button>
                        </td>
                      )}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function MobileItem({
  item,
  editing,
  form,
  setForm,
  units,
  editable,
  busy,
  onStart,
  onCancel,
  onSave,
  onRemove,
}) {
  if (editing)
    return (
      <div className="rounded-lg border bg-muted/20 p-4">
        <div className="grid gap-3">
          <input
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <input
            value={form.specification}
            onChange={(e) => setForm({ ...form, specification: e.target.value })}
            placeholder="Especificação"
            className="rounded-md border bg-background px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              min="0.001"
              step="0.001"
              type="number"
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            />
            <select
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              {units.map((u) => (
                <option key={u.id || u.code} value={u.code}>
                  {u.code} — {u.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
              Cancelar
            </Button>
            <Button size="sm" disabled={busy} onClick={onSave}>
              Salvar
            </Button>
          </div>
        </div>
      </div>
    );
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">Item {item.sequence}</p>
          <p className="mt-1 font-medium">{item.description}</p>
          {item.specification && (
            <p className="mt-0.5 text-sm text-muted-foreground">{item.specification}</p>
          )}
          <p className="mt-2 text-sm">
            <strong>{item.quantity}</strong> {item.unit}
          </p>
        </div>
        {editable && (
          <div className="flex shrink-0">
            <Button size="icon" variant="ghost" disabled={busy} onClick={onStart}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" disabled={busy} onClick={onRemove}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
