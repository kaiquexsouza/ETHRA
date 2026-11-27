import { Button } from '@/components/ui/button';
import { Pencil, Power } from 'lucide-react';

export default function CatalogTable({ items, columns, loading, onEdit, onToggle }) {
  if (loading)
    return (
      <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
        Carregando registros...
      </div>
    );
  if (!items.length)
    return (
      <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
        Nenhum registro cadastrado.
      </div>
    );
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="px-4 py-3 text-left font-medium">
                {c.label}
              </th>
            ))}
            <th className="px-4 py-3 text-right">Ações</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-t">
              {columns.map((c) => (
                <td key={c.key} className="px-4 py-3">
                  {c.render
                    ? c.render(item[c.key], item)
                    : c.key === 'status'
                      ? item.status === 'active'
                        ? 'Ativo'
                        : 'Inativo'
                      : item[c.key] || '—'}
                </td>
              ))}
              <td className="whitespace-nowrap px-4 py-2 text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onEdit(item)}
                  aria-label="Editar"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onToggle(item)}
                  aria-label="Alterar situação"
                >
                  <Power className="h-4 w-4" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
