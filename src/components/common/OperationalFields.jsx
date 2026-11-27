import { useId } from 'react';

export default function OperationalFields({ fields, values, onChange }) {
  const prefix = useId();
  const inputClass = 'mt-2 h-10 w-full min-w-0 rounded-lg border bg-background px-3 text-sm';
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {fields.map((field) => {
        const id = `${prefix}-${field.key}`;
        const value = values[field.key] ?? '';
        if (field.type === 'checkbox')
          return (
            <label
              key={field.key}
              className="flex items-start gap-2 rounded-lg border p-3 text-sm md:col-span-2"
            >
              <input
                type="checkbox"
                required={field.required}
                checked={Boolean(value)}
                onChange={(event) => onChange(field.key, event.target.checked)}
                className="mt-0.5"
              />
              <span>{field.label}</span>
            </label>
          );
        if (field.type === 'multiple')
          return (
            <fieldset key={field.key} className="min-w-0 rounded-lg border p-3 md:col-span-2">
              <legend className="px-1 text-sm font-medium">{field.label}</legend>
              <div className="grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2">
                {field.options.map((option) => (
                  <label key={option.value} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Array.isArray(value) && value.includes(option.value)}
                      onChange={(event) =>
                        onChange(
                          field.key,
                          event.target.checked
                            ? [...(Array.isArray(value) ? value : []), option.value]
                            : (Array.isArray(value) ? value : []).filter(
                                (item) => item !== option.value,
                              ),
                        )
                      }
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
                {!field.options.length && (
                  <p className="text-xs text-muted-foreground">
                    Nenhum vínculo ou recurso cadastrado nesta unidade.
                  </p>
                )}
              </div>
            </fieldset>
          );
        return (
          <label
            key={field.key}
            htmlFor={id}
            className={`block min-w-0 text-sm font-medium ${field.type === 'textarea' ? 'md:col-span-2' : ''}`}
          >
            {field.label}
            {field.required && <span aria-hidden="true"> *</span>}
            {field.type === 'select' ? (
              <select
                id={id}
                required={field.required}
                value={value}
                onChange={(event) => onChange(field.key, event.target.value)}
                className={inputClass}
              >
                <option value="">Selecione...</option>
                {field.options.map((option) => (
                  <option key={option.value} value={option.value} disabled={option.disabled}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === 'textarea' ? (
              <textarea
                id={id}
                required={field.required}
                value={value}
                onChange={(event) => onChange(field.key, event.target.value)}
                rows={3}
                className="mt-2 w-full rounded-lg border bg-background p-3 text-sm"
              />
            ) : (
              <input
                id={id}
                required={field.required}
                type={field.type || 'text'}
                step={field.type === 'number' ? 'any' : undefined}
                min={field.type === 'number' ? '0.000001' : undefined}
                value={value}
                onChange={(event) => onChange(field.key, event.target.value)}
                className={inputClass}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
