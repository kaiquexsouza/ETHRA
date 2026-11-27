import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { displayAccessRole } from '@/modules/administration/config/permissionCatalog';
import {
  assignUserAccess,
  getAssignablePositions,
  loadUserAccessFormData,
  markInvitationAccepted,
} from '@/modules/administration/services/userAccessService';

export default function UserAccessForm({ user, invitation = null, onDone, onCancel }) {
  const [data, setData] = useState({
    orgs: [],
    units: [],
    deps: [],
    profiles: [],
    positions: [],
    links: [],
  });
  const [form, setForm] = useState({
    organization_id: user.organization_id || '',
    department_id: user.department_id || '',
    position_id: user.position_id || '',
    access_profile_id: user.access_profile_id || '',
    unit_ids: [],
  });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadUserAccessFormData(user.id)
      .then(({ orgs, units, deps, profiles, positions, links }) => {
        if (!active) return;
        setData({ orgs, units, deps, profiles, positions, links });
        setForm((f) => ({ ...f, unit_ids: links.map((l) => l.unit_id) }));
        setReady(true);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Não foi possível carregar os acessos atuais.');
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  const options = (items, label = 'name', organizations = false) =>
    items
      .filter(
        (x) => organizations || !form.organization_id || x.organization_id === form.organization_id,
      )
      .map((x) => (
        <option key={x.id} value={x.id}>
          {x[label]}
        </option>
      ));
  const toggle = (id) =>
    setForm((f) => ({
      ...f,
      unit_ids: f.unit_ids.includes(id) ? f.unit_ids.filter((x) => x !== id) : [...f.unit_ids, id],
    }));
  const positionOptions = useMemo(
    () =>
      getAssignablePositions(form.department_id, data.deps, data.positions).filter(
        (p) =>
          (!form.organization_id || p.organization_id === form.organization_id) &&
          (!p.holder_user_id || p.holder_user_id === user.id),
      ),
    [form.department_id, form.organization_id, data.deps, data.positions, user.id],
  );
  const selectableProfiles = data.profiles.filter(
    (p) => p.status !== 'inactive' && !['Superadmin ETHRA', 'Administrador'].includes(p.name),
  );
  const selectedProfile = data.profiles.find((p) => p.id === form.access_profile_id);
  const selectedDepartment = data.deps.find((d) => d.id === form.department_id);

  const save = async (e) => {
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
      const { actor, positions } = await loadUserAccessFormData(user.id);
      await assignUserAccess({ user, form, positions, actor });
      if (invitation) {
        try {
          await markInvitationAccepted(invitation.id);
        } catch {
          throw new Error(
            'O acesso foi salvo, mas o convite não pôde ser concluído. Atualize a lista e confira o cadastro antes de repetir.',
          );
        }
      }
      await onDone?.();
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o acesso.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="mb-6 rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-1">
        <p className="font-heading text-lg font-semibold">Configurar usuário</p>
        <p className="text-sm text-muted-foreground">
          {user.full_name || user.email} •{' '}
          {displayAccessRole(selectedProfile?.name, selectedDepartment?.name)}
        </p>
      </div>
      {invitation && (
        <div className="mt-3 rounded-lg border p-3 text-sm">
          <p className="font-medium">Revisão do convite para {invitation.email}</p>
          <p className="mt-1 text-muted-foreground">
            Os campos abaixo mostram o acesso atual. Confira setor, perfil e unidades antes de
            salvar. O convite não substitui a configuração automaticamente.
          </p>
          <p className="mt-2">
            Preparado no convite:{' '}
            {data.deps.find((item) => item.id === invitation.department_id)?.name ||
              'Setor não localizado'}{' '}
            ·{' '}
            {data.profiles.find((item) => item.id === invitation.access_profile_id)?.name ||
              'Perfil não localizado'}
            .
          </p>
          <p>
            Unidades propostas:{' '}
            {(invitation.unit_ids || [])
              .map(
                (id) => data.units.find((item) => item.id === id)?.name || 'Unidade não localizada',
              )
              .join(', ') || 'Nenhuma'}
            .
          </p>
        </div>
      )}
      {user.status === 'inactive' && (
        <p className="mt-3 text-sm text-muted-foreground">
          Esta conta está inativa. Salvar a configuração não reativa a conta.
        </p>
      )}
      {!ready && !error && (
        <p role="status" className="mt-3 text-sm">
          Carregando os acessos atuais...
        </p>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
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
            {options(data.orgs, 'name', true)}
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
            {options(data.deps)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Cargo / função
          <select
            value={form.position_id}
            onChange={(e) => setForm({ ...form, position_id: e.target.value })}
            className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
          >
            <option value="">Usuário do setor / sem chefia</option>
            {positionOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
                {p.holder_user_id === user.id ? ' • atual' : ''}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] text-muted-foreground">
            O cargo define a posição no organograma. O nome da pessoa não fica gravado na estrutura.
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
            {selectableProfiles
              .filter((x) => !form.organization_id || x.organization_id === form.organization_id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <div className="lg:col-span-4">
          <p className="mb-2 text-sm font-medium">Unidades autorizadas</p>
          <div className="flex flex-wrap gap-3">
            {data.units
              .filter((x) => x.organization_id === form.organization_id)
              .map((u) => (
                <label
                  key={u.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${form.unit_ids.includes(u.id) ? 'border-primary/30 bg-primary/5' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={form.unit_ids.includes(u.id)}
                    onChange={() => toggle(u.id)}
                  />
                  {u.code} — {u.name}
                </label>
              ))}
          </div>
        </div>
      </div>
      <div className="mt-5 flex gap-2 border-t pt-4">
        <Button disabled={busy || !ready}>
          {busy ? 'Salvando...' : invitation ? 'Salvar acesso e concluir revisão' : 'Salvar acesso'}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel || onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
