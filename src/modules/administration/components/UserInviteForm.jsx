import { useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getAssignablePositions,
  inviteConfiguredUser,
} from '@/modules/administration/services/userAccessService';

const initial = {
  full_name: '',
  email: '',
  organization_id: '',
  department_id: '',
  position_id: '',
  access_profile_id: '',
  unit_ids: [],
};

export default function UserInviteForm({ data, actor, onDone }) {
  const [form, setForm] = useState({ ...initial, organization_id: data.orgs[0]?.id || '' });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const departments = useMemo(
    () =>
      data.deps.filter((d) => !form.organization_id || d.organization_id === form.organization_id),
    [data.deps, form.organization_id],
  );
  const reservedPositionIds = useMemo(
    () =>
      new Set(
        data.invitations
          .filter((i) => i.status === 'pending' && i.position_id)
          .map((i) => i.position_id),
      ),
    [data.invitations],
  );
  const positions = useMemo(
    () =>
      getAssignablePositions(form.department_id, data.deps, data.positions).filter(
        (p) =>
          (!form.organization_id || p.organization_id === form.organization_id) &&
          !p.holder_user_id &&
          !reservedPositionIds.has(p.id),
      ),
    [form.department_id, form.organization_id, data.deps, data.positions, reservedPositionIds],
  );
  const profiles = useMemo(
    () =>
      data.profiles.filter(
        (p) =>
          p.status !== 'inactive' &&
          (!form.organization_id || p.organization_id === form.organization_id) &&
          !['Superadmin ETHRA', 'Administrador'].includes(p.name),
      ),
    [data.profiles, form.organization_id],
  );
  const units = useMemo(
    () =>
      data.units.filter((u) => !form.organization_id || u.organization_id === form.organization_id),
    [data.units, form.organization_id],
  );
  const toggleUnit = (id) =>
    setForm((f) => ({
      ...f,
      unit_ids: f.unit_ids.includes(id) ? f.unit_ids.filter((x) => x !== id) : [...f.unit_ids, id],
    }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (
        !form.organization_id ||
        !form.department_id ||
        !form.access_profile_id ||
        !form.unit_ids.length
      )
        throw new Error('Informe organização, setor, perfil e ao menos uma unidade autorizada.');
      await inviteConfiguredUser({ form, actor });
      setForm({ ...initial, organization_id: data.orgs[0]?.id || '' });
      await onDone?.();
    } catch (err) {
      setError(err.message || 'Não foi possível enviar o convite.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="rounded-xl border bg-card p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-lg brand-gradient-soft p-2">
          <UserPlus className="h-5 w-5 text-[#1689b9]" />
        </div>
        <div>
          <h2 className="font-heading text-lg font-semibold">Criar acesso de usuário</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            O Superadmin define setor, função e permissões antes do convite. O colaborador entra com
            sua própria conta após o aceite. Em seguida, revise e salve o acesso em Convites
            pendentes.
          </p>
        </div>
      </div>
      {error && (
        <div className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">
          Nome
          <input
            required
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            placeholder="Nome do colaborador"
          />
        </label>
        <label className="text-sm font-medium">
          E-mail
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          />
        </label>
        <label className="text-sm font-medium">
          Organização
          <select
            required
            value={form.organization_id}
            onChange={(e) =>
              setForm({
                ...form,
                organization_id: e.target.value,
                department_id: '',
                position_id: '',
                access_profile_id: '',
                unit_ids: [],
              })
            }
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Selecione</option>
            {data.orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Setor principal
          <select
            required
            value={form.department_id}
            onChange={(e) => setForm({ ...form, department_id: e.target.value, position_id: '' })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Selecione</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Cargo / função hierárquica
          <select
            value={form.position_id}
            onChange={(e) => setForm({ ...form, position_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Usuário do setor / sem chefia</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] text-muted-foreground">
            Funções do setor ou de sua cadeia hierárquica. Cargos ocupados não aparecem.
          </span>
        </label>
        <label className="text-sm font-medium">
          Perfil de acesso
          <select
            required
            value={form.access_profile_id}
            onChange={(e) => setForm({ ...form, access_profile_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Selecione</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <div className="lg:col-span-3">
          <p className="mb-2 text-sm font-medium">Unidades autorizadas</p>
          <div className="flex flex-wrap gap-3">
            {units.map((u) => (
              <label
                key={u.id}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${form.unit_ids.includes(u.id) ? 'border-primary/30 bg-primary/5' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={form.unit_ids.includes(u.id)}
                  onChange={() => toggleUnit(u.id)}
                />
                {u.code} — {u.name}
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-5 flex justify-end border-t pt-4">
        <Button disabled={busy}>
          {busy ? 'Enviando convite...' : 'Criar acesso e enviar convite'}
        </Button>
      </div>
    </form>
  );
}
