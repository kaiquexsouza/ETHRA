import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function CatalogForm({ fields, initial, onSave, onCancel }) {
  const empty = Object.fromEntries(fields.map((f) => [f.name, f.default || '']));
  const editable = (value) =>
    Object.fromEntries(fields.map((f) => [f.name, value?.[f.name] ?? f.default ?? '']));
  const [form, setForm] = useState(empty);
  useEffect(() => setForm(editable(initial)), [initial, fields]);
  const submit = async (e) => {
    e.preventDefault();
    await onSave({ ...form, status: form.status || 'active' });
    setForm(empty);
  };
  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border bg-card p-5 md:grid-cols-2">
      {fields.map((f) => (
        <div key={f.name} className={f.wide ? 'md:col-span-2' : ''}>
          <Label htmlFor={f.name}>{f.label}</Label>
          {f.type === 'select' ? (
            <select
              id={f.name}
              required={f.required}
              value={form[f.name] || ''}
              onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
              className="mt-1.5 w-full rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="">Selecione</option>
              {(f.options || []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <Input
              id={f.name}
              required={f.required}
              value={form[f.name] || ''}
              onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
              className="mt-1.5"
            />
          )}
        </div>
      ))}
      <div className="flex gap-2 md:col-span-2">
        <Button type="submit">Salvar</Button>
        {initial && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
