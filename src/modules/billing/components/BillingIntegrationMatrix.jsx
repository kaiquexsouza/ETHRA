import StatusBadge from '@/components/common/StatusBadge';
import { useMemo, useState } from 'react';
import { Cable, CheckCircle2, CircleDashed, Plus, Save, Settings2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import {
  createBillingSourceSystem,
  updateBillingSourceSystem,
} from '@/modules/billing/services/susBillingService';
import {
  SUS_AUTHORITY_LABELS,
  SUS_SOURCE_STATUS_CLASS,
  SUS_SOURCE_STATUS_LABELS,
} from '@/modules/billing/config/susBillingConfig';

const AUTHORITY_OPTIONS = ['municipal', 'state', 'federal', 'private', 'internal'];
const ROLE_OPTIONS = [
  ['regulation', 'Regulação'],
  ['reference', 'Referência'],
  ['billing', 'Faturamento'],
  ['processing', 'Processamento'],
  ['interoperability', 'Interoperabilidade'],
  ['mixed', 'Misto'],
];
const MODE_OPTIONS = [
  ['unknown', 'Ainda não identificado'],
  ['file_exchange', 'Troca de arquivos'],
  ['api', 'API'],
  ['webservice', 'Webservice'],
  ['hybrid', 'Híbrido'],
  ['manual', 'Manual'],
];
const STATUS_OPTIONS = [
  'mapping',
  'planned',
  'homologation',
  'connected',
  'production',
  'inactive',
];
const emptyForm = {
  name: '',
  code: '',
  authority_level: 'private',
  authority_name: '',
  system_role: 'mixed',
  integration_mode: 'unknown',
  supported_flows: '',
  external_url: '',
  documentation_url: '',
  status: 'mapping',
  notes: '',
};
const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const slug = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
const flows = (value) =>
  String(value || '')
    .split(/[,;|\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);

function readiness(source) {
  const checks = [
    {
      key: 'identity',
      label: 'Sistema identificado',
      ok: Boolean(source?.name && source?.code && source?.authority_name),
    },
    {
      key: 'mode',
      label: 'Forma de integração',
      ok: Boolean(source?.integration_mode && source.integration_mode !== 'unknown'),
    },
    {
      key: 'flows',
      label: 'Fluxos mapeados',
      ok: Array.isArray(source?.supported_flows) && source.supported_flows.length > 0,
    },
    {
      key: 'technical',
      label: 'Referência técnica',
      ok: Boolean(source?.documentation_url || source?.external_url),
    },
    {
      key: 'homologation',
      label: 'Homologação iniciada',
      ok: ['homologation', 'connected', 'production'].includes(source?.status),
    },
  ];
  return { checks, percent: Math.round((checks.filter((x) => x.ok).length / checks.length) * 100) };
}

export default function BillingIntegrationMatrix({
  organizationId = '',
  unitId = '',
  sources = [],
  onChanged,
}) {
  const { effectiveIsAdmin } = useAuth();
  const isAdmin = effectiveIsAdmin;
  const [editingId, setEditingId] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const operational = useMemo(
    () =>
      sources.filter((s) =>
        ['regulation', 'billing', 'processing', 'mixed'].includes(s.system_role),
      ),
    [sources],
  );
  const mapped = operational.filter((s) => s.integration_mode !== 'unknown').length;
  const homologating = operational.filter((s) =>
    ['homologation', 'connected', 'production'].includes(s.status),
  ).length;

  const openCreate = () => {
    setCreating(true);
    setEditingId('');
    setForm(emptyForm);
    setError('');
    setNotice('');
  };
  const openEdit = (source) => {
    setCreating(false);
    setEditingId(source.id);
    setError('');
    setNotice('');
    setForm({
      name: source.name || '',
      code: source.code || '',
      authority_level: source.authority_level || 'private',
      authority_name: source.authority_name || '',
      system_role: source.system_role || 'mixed',
      integration_mode: source.integration_mode || 'unknown',
      supported_flows: (source.supported_flows || []).join(', '),
      external_url: source.external_url || '',
      documentation_url: source.documentation_url || '',
      status: source.status || 'mapping',
      notes: source.notes || '',
    });
  };
  const close = () => {
    setCreating(false);
    setEditingId('');
    setForm(emptyForm);
  };
  const set = (key, value) =>
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === 'name' && !current.code ? { code: slug(value) } : {}),
    }));

  const save = async () => {
    if (!form.name.trim() || !form.code.trim() || !form.authority_name.trim()) {
      setError('Informe nome do sistema, código interno e órgão/fornecedor responsável.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const patch = {
        ...form,
        code: slug(form.code),
        supported_flows: flows(form.supported_flows),
      };
      if (creating) await createBillingSourceSystem({ organizationId, unitId, ...patch });
      else await updateBillingSourceSystem({ sourceSystemId: editingId, patch });
      setNotice(
        creating
          ? 'Sistema cadastrado no mapa de integração.'
          : 'Configuração de integração atualizada.',
      );
      close();
      await onChanged?.();
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o sistema externo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
            <Cable className="h-4 w-4 text-primary" />
            Homologação dos sistemas atuais
          </div>
          <h3 className="mt-2 font-heading text-lg font-semibold">
            Mapa operacional de integração
          </h3>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
            Cadastre os sistemas que o faturamento realmente utiliza hoje e avance cada origem de
            mapeamento até homologação/produção sem alterar o núcleo do ETHRA.
          </p>
        </div>
        {isAdmin && (
          <Button variant="outline" onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Cadastrar sistema usado hoje
          </Button>
        )}
      </div>
      {error && (
        <div className="mt-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Summary label="Sistemas operacionais" value={operational.length} />
        <Summary
          label="Forma de integração mapeada"
          value={`${mapped}/${operational.length || 0}`}
        />
        <Summary
          label="Em homologação ou produção"
          value={`${homologating}/${operational.length || 0}`}
        />
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {operational.map((source) => {
          const ready = readiness(source);
          const editing = editingId === source.id;
          return (
            <div key={source.id} className="rounded-xl border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">{source.name}</strong>
                    <StatusBadge
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SUS_SOURCE_STATUS_CLASS[source.status] || ''}`}
                    >
                      {SUS_SOURCE_STATUS_LABELS[source.status] || source.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {SUS_AUTHORITY_LABELS[source.authority_level] || source.authority_level} •{' '}
                    {source.authority_name}
                  </p>
                </div>
                {isAdmin && !editing && (
                  <Button size="sm" variant="ghost" onClick={() => openEdit(source)}>
                    <Settings2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Prontidão para integração</span>
                  <span>{ready.percent}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${ready.percent}%` }}
                  />
                </div>
              </div>
              <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {ready.checks.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center gap-2 text-[11px] text-muted-foreground"
                  >
                    {item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <CircleDashed className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
              {(source.supported_flows || []).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {source.supported_flows.map((flow) => (
                    <span
                      key={flow}
                      className="rounded-md bg-muted/60 px-2 py-1 text-[10px] font-medium"
                    >
                      {flow}
                    </span>
                  ))}
                </div>
              )}
              {editing && (
                <Editor form={form} set={set} busy={busy} onSave={save} onCancel={close} />
              )}
            </div>
          );
        })}
      </div>

      {operational.length === 0 && (
        <div className="mt-5 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhum sistema operacional mapeado.
        </div>
      )}
      {creating && (
        <div className="mt-5 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Novo sistema do faturamento</p>
              <p className="text-xs text-muted-foreground">
                Use o nome real visto pelo usuário. Não presuma fornecedor ou tecnologia.
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={close}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <Editor form={form} set={set} busy={busy} onSave={save} onCancel={close} />
        </div>
      )}
    </section>
  );
}

function Editor({ form, set, busy, onSave, onCancel }) {
  return (
    <div className="mt-4 border-t pt-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Label text="Nome do sistema">
          <input
            className={field}
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Ex.: nome exibido ao faturamento"
          />
        </Label>
        <Label text="Código interno">
          <input
            className={field}
            value={form.code}
            onChange={(e) => set('code', e.target.value)}
            placeholder="SISTEMA_X"
          />
        </Label>
        <Label text="Órgão / fornecedor">
          <input
            className={field}
            value={form.authority_name}
            onChange={(e) => set('authority_name', e.target.value)}
            placeholder="Responsável pelo sistema"
          />
        </Label>
        <Label text="Esfera">
          <select
            className={field}
            value={form.authority_level}
            onChange={(e) => set('authority_level', e.target.value)}
          >
            {AUTHORITY_OPTIONS.map((x) => (
              <option key={x} value={x}>
                {SUS_AUTHORITY_LABELS[x] || x}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Papel">
          <select
            className={field}
            value={form.system_role}
            onChange={(e) => set('system_role', e.target.value)}
          >
            {ROLE_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Integração">
          <select
            className={field}
            value={form.integration_mode}
            onChange={(e) => set('integration_mode', e.target.value)}
          >
            {MODE_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Status">
          <select
            className={field}
            value={form.status}
            onChange={(e) => set('status', e.target.value)}
          >
            {STATUS_OPTIONS.map((x) => (
              <option key={x} value={x}>
                {SUS_SOURCE_STATUS_LABELS[x] || x}
              </option>
            ))}
          </select>
        </Label>
        <Label text="Fluxos">
          <input
            className={field}
            value={form.supported_flows}
            onChange={(e) => set('supported_flows', e.target.value)}
            placeholder="regulação, produção, retorno"
          />
        </Label>
        <Label text="URL do sistema">
          <input
            className={field}
            value={form.external_url}
            onChange={(e) => set('external_url', e.target.value)}
            placeholder="https://..."
          />
        </Label>
        <Label text="Documentação técnica">
          <input
            className={field}
            value={form.documentation_url}
            onChange={(e) => set('documentation_url', e.target.value)}
            placeholder="https://..."
          />
        </Label>
        <label className="md:col-span-2 xl:col-span-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Observações
          <textarea
            className="mt-1 min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm font-normal normal-case tracking-normal"
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Arquivo trocado, ordem operacional, credencial necessária, contato técnico, limitações..."
          />
        </label>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button disabled={busy} onClick={onSave}>
          <Save className="mr-2 h-4 w-4" />
          {busy ? 'Salvando...' : 'Salvar integração'}
        </Button>
      </div>
    </div>
  );
}
function Label({ text, children }) {
  return (
    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {text}
      <div className="mt-1 font-normal normal-case tracking-normal">{children}</div>
    </label>
  );
}
function Summary({ label, value }) {
  return (
    <div className="rounded-xl border bg-background/60 p-4">
      <p className="text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
