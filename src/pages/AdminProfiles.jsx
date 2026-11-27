import { useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, ShieldCheck } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { PERMISSION_GROUPS } from '@/modules/administration/config/permissionCatalog';
import {
  loadAccessProfiles,
  saveAccessProfile,
  toggleAccessProfileStatus,
} from '@/modules/administration/services/userAccessService';

const emptyForm = { organization_id: '', name: '', description: '', permissions: [] };

export default function AdminProfiles() {
  const [orgs, setOrgs] = useState([]),
    [profiles, setProfiles] = useState([]),
    [form, setForm] = useState(emptyForm),
    [editing, setEditing] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const load = () =>
    loadAccessProfiles().then(({ organizations, profiles }) => {
      setOrgs(organizations);
      setProfiles(profiles);
      setForm((f) => ({ ...f, organization_id: f.organization_id || organizations[0]?.id || '' }));
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar os perfis de acesso.'));
  }, []);

  const selectedOrg = useMemo(
    () => orgs.find((o) => o.id === form.organization_id),
    [orgs, form.organization_id],
  );
  const togglePermission = (code) =>
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(code)
        ? f.permissions.filter((p) => p !== code)
        : [...f.permissions, code],
    }));
  const edit = (profile) => {
    setEditing(profile);
    setForm({
      organization_id: profile.organization_id || orgs[0]?.id || '',
      name: profile.name || '',
      description: profile.description || '',
      permissions: Array.isArray(profile.permissions) ? profile.permissions : [],
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cancel = () => {
    setEditing(null);
    setForm({ ...emptyForm, organization_id: orgs[0]?.id || '' });
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        description: form.description.trim(),
        permissions: [...new Set(form.permissions)],
        status: 'active',
      };
      await saveAccessProfile({ profileId: editing?.id || '', payload });
      cancel();
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível salvar o perfil.');
    } finally {
      setBusy(false);
    }
  };
  const toggleStatus = async (profile) => {
    await toggleAccessProfileStatus(profile);
    await load();
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Superadmin"
        title="Perfis e experiências"
        description="Defina permissões reais e audite as personas operacionais usadas pelo Experience Switcher. A simulação do Admin não substitui autorização backend."
      />
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <form onSubmit={save} className="mb-7 rounded-xl border bg-card p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-lg brand-gradient-soft p-2">
            <KeyRound className="h-5 w-5 text-[#1689b9]" />
          </div>
          <div>
            <h2 className="font-heading text-lg font-semibold">
              {editing ? 'Editar perfil' : 'Novo perfil de acesso'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Perfis são reutilizáveis. Ex.: “Usuário Setorial” + setor Almoxarifado aparece
              operacionalmente como “Usuário Almoxarifado”.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label className="text-sm font-medium">
            Organização
            <select
              required
              value={form.organization_id}
              onChange={(e) => setForm({ ...form, organization_id: e.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            >
              <option value="">Selecione</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Nome do perfil
            <input
              required
              value={form.name}
              disabled={editing?.name === 'Superadmin ETHRA'}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal disabled:opacity-60"
              placeholder="Ex.: Coordenador Setorial"
            />
          </label>
          <label className="text-sm font-medium">
            Descrição
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
            />
          </label>
        </div>
        {editing?.name === 'Superadmin ETHRA' ? (
          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
            <ShieldCheck className="mr-1 inline h-4 w-4" />O Superadmin possui acesso total e não
            deve ser limitado por permissões individuais.
          </div>
        ) : (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {PERMISSION_GROUPS.map((group) => (
              <div key={group.label} className="rounded-xl border p-4">
                <h3 className="font-semibold">{group.label}</h3>
                <div className="mt-3 space-y-2">
                  {group.permissions.map(([code, label]) => (
                    <label
                      key={code}
                      className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/35"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={form.permissions.includes(code)}
                        onChange={() => togglePermission(code)}
                      />
                      <span>
                        <span className="block text-sm font-medium">{label}</span>
                        <span className="block text-[11px] text-muted-foreground">{code}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 flex gap-2 border-t pt-4">
          <Button disabled={busy}>{busy ? 'Salvando...' : 'Salvar perfil'}</Button>
          {editing && (
            <Button type="button" variant="outline" onClick={cancel}>
              Cancelar
            </Button>
          )}
          <span className="ml-auto self-center text-xs text-muted-foreground">
            {selectedOrg?.name || ''}
          </span>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Descrição</th>
                <th className="px-4 py-3">Permissões</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((profile) => (
                <tr key={profile.id} className="border-t">
                  <td className="px-4 py-3 font-semibold">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{profile.name}</span>
                      {profile.is_test_persona && (
                        <span className="rounded-full border border-sky-300/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                          Persona de teste
                        </span>
                      )}
                    </div>
                    {profile.persona_code && (
                      <p className="mt-1 font-mono text-[10px] font-normal text-muted-foreground">
                        {profile.persona_code}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{profile.description || '—'}</td>
                  <td className="px-4 py-3">
                    {profile.permissions?.includes('*')
                      ? 'Acesso total'
                      : `${profile.permissions?.length || 0} permissão(ões)`}
                  </td>
                  <td className="px-4 py-3">
                    {profile.status === 'inactive' ? 'Inativo' : 'Ativo'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="ghost" onClick={() => edit(profile)}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" />
                      Editar
                    </Button>
                    {profile.name !== 'Superadmin ETHRA' && (
                      <Button size="sm" variant="outline" onClick={() => toggleStatus(profile)}>
                        {profile.status === 'inactive' ? 'Ativar' : 'Desativar'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
