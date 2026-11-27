import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Stethoscope, UserCog } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  CLINICAL_ROLE_LABELS as ROLE_LABELS,
  CLINICAL_SCOPE_LABELS as SCOPE_LABELS,
} from '@/modules/clinical/config/clinicalConfig';
import {
  grantClinicalAccess,
  loadClinicalAccessAdministration,
  revokeClinicalAccess,
} from '@/modules/clinical/services/clinicalAccessService';
const field = 'h-10 w-full rounded-md border bg-background px-3 text-sm';

export default function AdminClinicalAccess() {
  const [users, setUsers] = useState([]),
    [units, setUnits] = useState([]),
    [grants, setGrants] = useState([]),
    [actor, setActor] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    user_id: '',
    unit_id: '',
    clinical_role: 'physician',
    access_scope: 'care_team',
    starts_at: new Date().toISOString().slice(0, 16),
    ends_at: '',
    notes: '',
  });
  const active = useMemo(
    () =>
      grants
        .filter((g) => g.status === 'active')
        .sort((a, b) => String(b.granted_at).localeCompare(String(a.granted_at))),
    [grants],
  );
  const userName = (id) => {
    const u = users.find((x) => x.id === id);
    return u?.full_name || u?.email || id;
  };
  const unitName = (id) => {
    const u = units.find((x) => x.id === id);
    return u ? `${u.code} — ${u.name}` : id;
  };
  const load = () =>
    loadClinicalAccessAdministration().then(({ users, units, grants, actor }) => {
      setUsers(users);
      setUnits(units);
      setGrants(grants);
      setActor(actor);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar as concessões clínicas.'));
  }, []);

  const save = async (e) => {
    e.preventDefault();
    if (!actor) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await grantClinicalAccess({ form, actor, users, units, activeGrants: active });
      setNotice('Concessão clínica aplicada.');
      setForm({
        user_id: '',
        unit_id: '',
        clinical_role: 'physician',
        access_scope: 'care_team',
        starts_at: new Date().toISOString().slice(0, 16),
        ends_at: '',
        notes: '',
      });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível aplicar a concessão clínica.');
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (grant) => {
    if (!actor) return;
    setBusy(true);
    setError('');
    try {
      await revokeClinicalAccess({ grant, actor });
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível revogar a concessão.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Superadmin • Segurança clínica"
        title="Acessos clínicos"
        description="Concessões adicionais e contextuais para prontuário, Regulação e Faturamento. O perfil administrativo comum não substitui esta autorização clínica."
      />
      <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Separação obrigatória de acesso.</strong> Permissão de tela define onde o usuário
        navega; a concessão clínica abaixo define se o backend pode liberar dados pessoais de saúde
        e qual escopo ele pode acessar.
      </div>
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[420px_1fr]">
        <form onSubmit={save} className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-primary" />
            <h2 className="font-heading text-lg font-semibold">Nova concessão</h2>
          </div>
          <div className="mt-4 grid gap-3">
            <select
              required
              className={field}
              value={form.user_id}
              onChange={(e) => setForm({ ...form, user_id: e.target.value })}
            >
              <option value="">Usuário</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </select>
            <select
              required
              className={field}
              value={form.unit_id}
              onChange={(e) => setForm({ ...form, unit_id: e.target.value })}
            >
              <option value="">Unidade</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} — {u.name}
                </option>
              ))}
            </select>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Papel clínico
              <select
                className={`${field} mt-1`}
                value={form.clinical_role}
                onChange={(e) => setForm({ ...form, clinical_role: e.target.value })}
              >
                {Object.entries(ROLE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Escopo
              <select
                className={`${field} mt-1`}
                value={form.access_scope}
                onChange={(e) => setForm({ ...form, access_scope: e.target.value })}
              >
                {Object.entries(SCOPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              Início
              <input
                type="datetime-local"
                className={`${field} mt-1`}
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              />
            </label>
            <label className="text-xs font-medium">
              Fim opcional
              <input
                type="datetime-local"
                className={`${field} mt-1`}
                value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
              />
            </label>
            <textarea
              rows={3}
              className="rounded-md border bg-background p-3 text-sm"
              placeholder="Observações / fundamento da concessão"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
            <Button disabled={busy}>
              <ShieldCheck className="mr-2 h-4 w-4" />
              Aplicar concessão
            </Button>
          </div>
        </form>
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                Ativas
              </p>
              <h2 className="mt-1 font-heading text-lg font-semibold">Concessões clínicas</h2>
            </div>
            <span className="rounded-full border bg-muted/30 px-3 py-1 text-xs font-semibold">
              {active.length}
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {active.length === 0 ? (
              <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                Nenhuma concessão clínica ativa.
              </div>
            ) : (
              active.map((g) => (
                <div key={g.id} className="rounded-xl border p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="rounded-lg bg-primary/10 p-2 text-primary">
                      <Stethoscope className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{userName(g.user_id)}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {ROLE_LABELS[g.clinical_role] || g.clinical_role} •{' '}
                        {SCOPE_LABELS[g.access_scope] || g.access_scope}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {unitName(g.unit_id)} • concedido em{' '}
                        {new Date(g.granted_at).toLocaleString('pt-BR')}
                        {g.ends_at
                          ? ` • expira ${new Date(g.ends_at).toLocaleString('pt-BR')}`
                          : ''}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => revoke(g)}>
                      Revogar
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
