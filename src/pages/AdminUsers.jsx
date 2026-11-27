import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import StatusBadge from '@/components/common/StatusBadge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyRound, MailPlus, Settings2, UserCog, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PageHeader from '@/components/common/PageHeader';
import UserAccessForm from '@/components/admin/UserAccessForm';
import UserInviteForm from '@/modules/administration/components/UserInviteForm';
import { displayAccessRole } from '@/modules/administration/config/permissionCatalog';
import {
  deactivateUserAccess,
  loadAdministrationUsersData,
  loadAdministrationUsersPage,
  loadAdministrationInvitationsPage,
  findPendingInvitationAccount,
  reactivateUserAccess,
  revokeInvitation,
} from '@/modules/administration/services/userAccessService';

export default function AdminUsers() {
  const { scopeKey } = useActiveUnit();
  return <AdminUsersWorkspace key={scopeKey} />;
}

function AdminUsersWorkspace() {
  const [data, setData] = useState({
    users: [],
    invitations: [],
    orgs: [],
    units: [],
    deps: [],
    profiles: [],
    positions: [],
    actor: null,
  });
  const [selected, setSelected] = useState(null),
    [tab, setTab] = useState('users'),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');

  const [filters, setFilters] = useState({ organizationId: '', status: '', email: '' });
  const [emailDraft, setEmailDraft] = useState('');
  const [usersPage, setUsersPage] = useState(0);
  const [invitationsPage, setInvitationsPage] = useState(0);
  const [pages, setPages] = useState({ users: null, invitations: null });
  const [reviewInvitation, setReviewInvitation] = useState(null);
  const [referencesReady, setReferencesReady] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const generation = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const [users, invitations] = await Promise.all([
        loadAdministrationUsersPage({ ...filters, page: usersPage }),
        loadAdministrationInvitationsPage({ page: invitationsPage }),
      ]);
      if (!mounted.current || request !== generation.current) return;
      setData((previous) => ({ ...previous, users: users.rows, invitations: invitations.rows }));
      setPages({ users, invitations });
    } catch (err) {
      if (!mounted.current || request !== generation.current) return;
      setData((previous) => ({ ...previous, users: [], invitations: [] }));
      setPages({ users: null, invitations: null });
      setError(err.message || 'Não foi possível carregar os usuários.');
    } finally {
      if (mounted.current && request === generation.current) setLoading(false);
    }
  }, [filters, usersPage, invitationsPage]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    loadAdministrationUsersData()
      .then((references) => {
        if (!active) return;
        setData((previous) => ({ ...previous, ...references }));
        setReferencesReady(true);
      })
      .catch((err) => {
        if (active)
          setCatalogError(err.message || 'Não foi possível carregar os catálogos de acesso.');
      });
    return () => {
      active = false;
      mounted.current = false;
      generation.current += 1;
    };
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const review = async (invitation) => {
    try {
      setError('');
      const user = await findPendingInvitationAccount(invitation);
      if (!mounted.current) return;
      setReviewInvitation(invitation);
      setSelected(user);
      setTab('users');
    } catch (err) {
      if (mounted.current) setError(err.message || 'Não foi possível localizar a conta.');
    }
  };

  const profileFor = (id) => data.profiles.find((p) => p.id === id);
  const departmentFor = (id) => data.deps.find((d) => d.id === id);
  const positionFor = (id) => data.positions.find((p) => p.id === id);
  const pendingInvitations = useMemo(
    () =>
      data.invitations
        .filter((i) => i.status === 'pending')
        .sort((a, b) => Date.parse(b.invited_at) - Date.parse(a.invited_at)),
    [data.invitations],
  );

  const toggle = async (user) => {
    try {
      setError('');
      if (user.id === data.actor?.id && user.role === 'admin')
        throw new Error(
          'O Superadmin autenticado não pode desativar a própria conta por esta tela.',
        );
      if (user.status === 'inactive') await reactivateUserAccess(user, data.actor);
      else await deactivateUserAccess(user, data.actor);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível alterar o usuário.');
    }
  };
  const revokePendingInvitation = async (invitation) => {
    try {
      setError('');
      await revokeInvitation(invitation.id);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível revogar o convite.');
    }
  };

  const shared = {
    users: data.users,
    invitations: data.invitations,
    orgs: data.orgs,
    units: data.units,
    deps: data.deps,
    profiles: data.profiles,
    positions: data.positions,
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Superadmin"
        title="Usuários e acessos"
        description="Crie acessos, vincule setor e função do organograma, escolha as unidades autorizadas e aplique permissões por perfil."
      />
      {(error || catalogError) && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error || catalogError}
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2 rounded-xl border bg-card p-2">
        <Tab active={tab === 'users'} icon={UsersRound} onClick={() => setTab('users')}>
          Usuários
        </Tab>
        <Tab active={tab === 'invite'} icon={MailPlus} onClick={() => setTab('invite')}>
          Criar usuário
        </Tab>
        <Tab active={tab === 'invitations'} icon={KeyRound} onClick={() => setTab('invitations')}>
          Convites pendentes
        </Tab>
      </div>

      {tab === 'invite' && !referencesReady && (
        <p role="status" className="text-sm text-muted-foreground">
          {catalogError || 'Carregando catálogos de acesso...'}
        </p>
      )}
      {tab === 'invite' && data.actor && referencesReady && (
        <UserInviteForm
          data={shared}
          actor={data.actor}
          onDone={async () => {
            await load();
            setTab('invitations');
          }}
        />
      )}

      {tab === 'users' && (
        <>
          {selected && (
            <UserAccessForm
              key={selected.id + (reviewInvitation?.id || '')}
              user={selected}
              invitation={reviewInvitation}
              onCancel={() => {
                setSelected(null);
                setReviewInvitation(null);
              }}
              onDone={async () => {
                setSelected(null);
                setReviewInvitation(null);
                await load();
              }}
            />
          )}
          <form
            className="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_auto_minmax(220px,2fr)_auto_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              setUsersPage(0);
              setFilters((previous) => ({ ...previous, email: emailDraft }));
            }}
          >
            <label className="text-sm">
              Organização
              <select
                aria-label="Filtrar organização"
                className="mt-1 block w-full max-w-full rounded-lg border bg-background p-2"
                value={filters.organizationId}
                onChange={(event) => {
                  setUsersPage(0);
                  setFilters((previous) => ({ ...previous, organizationId: event.target.value }));
                }}
              >
                <option value="">Todas autorizadas</option>
                {data.orgs.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Situação
              <select
                aria-label="Filtrar situação"
                className="mt-1 block w-full max-w-full rounded-lg border bg-background p-2"
                value={filters.status}
                onChange={(event) => {
                  setUsersPage(0);
                  setFilters((previous) => ({ ...previous, status: event.target.value }));
                }}
              >
                <option value="">Todas</option>
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </label>
            <label className="min-w-0 flex-1 text-sm">
              E-mail completo
              <input
                type="search"
                aria-label="Buscar usuário por e-mail completo"
                className="mt-1 block w-full rounded-lg border bg-background p-2"
                value={emailDraft}
                onChange={(event) => setEmailDraft(event.target.value)}
                placeholder="nome@instituicao.org"
              />
            </label>
            <Button variant="outline" type="submit" disabled={loading}>
              Buscar
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                setEmailDraft('');
                setUsersPage(0);
                setFilters({ organizationId: '', status: '', email: '' });
              }}
            >
              Limpar filtros
            </Button>
          </form>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="px-4 py-3">Usuário</th>
                    <th className="px-4 py-3">Setor</th>
                    <th className="px-4 py-3">Função no sistema</th>
                    <th className="px-4 py-3">Cargo hierárquico</th>
                    <th className="px-4 py-3">Situação</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        Carregando...
                      </td>
                    </tr>
                  ) : data.users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        {error
                          ? 'Consulta indisponível. Tente atualizar a lista.'
                          : 'Nenhum usuário encontrado neste recorte.'}
                      </td>
                    </tr>
                  ) : (
                    data.users.map((user) => {
                      const profile = profileFor(user.access_profile_id);
                      const department = departmentFor(user.department_id);
                      const position = positionFor(user.position_id);
                      const isSuper = user.role === 'admin';
                      return (
                        <tr key={user.id} className="border-t">
                          <td className="px-4 py-3">
                            <p className="font-semibold">{user.full_name || 'Usuário'}</p>
                            <p className="mt-0.5 break-all text-xs leading-4 text-muted-foreground">
                              {user.email}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            {isSuper
                              ? 'Administração global'
                              : department?.name || 'Não configurado'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex max-w-[260px] whitespace-normal rounded-full border bg-muted/25 px-2.5 py-1 text-xs font-semibold leading-4">
                              {isSuper
                                ? 'Superadmin ETHRA'
                                : displayAccessRole(profile?.name, department?.name)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {isSuper ? 'Superadmin' : position?.title || 'Usuário do setor'}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.status === 'inactive' ? 'bg-muted text-muted-foreground' : 'bg-emerald-50 text-emerald-700'}`}
                            >
                              {user.status === 'inactive' ? 'Inativo' : 'Ativo'}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!isSuper && (
                              <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={!referencesReady}
                                  onClick={() => {
                                    setReviewInvitation(null);
                                    setSelected(user);
                                  }}
                                >
                                  <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                                  Configurar
                                </Button>
                                <Button variant="outline" size="sm" onClick={() => toggle(user)}>
                                  {user.status === 'inactive' ? 'Ativar' : 'Desativar'}
                                </Button>
                              </div>
                            )}
                            {isSuper && (
                              <span className="text-xs text-muted-foreground">
                                <UserCog className="mr-1 inline h-3.5 w-3.5" />
                                Conta mestre
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <DirectoryPagination
            label="usuários"
            page={pages.users}
            loading={loading}
            onPage={setUsersPage}
            onRefresh={load}
          />
        </>
      )}

      {tab === 'invitations' && (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            Após o aceite, use Revisar acesso. Abrir esta lista não concede permissões; a
            configuração atual será exibida para conferência antes de salvar.
          </p>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="px-4 py-3">Convite</th>
                    <th className="px-4 py-3">Setor</th>
                    <th className="px-4 py-3">Perfil preparado</th>
                    <th className="px-4 py-3">Cargo</th>
                    <th className="px-4 py-3">Enviado em</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        Carregando convites...
                      </td>
                    </tr>
                  ) : pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                        {error
                          ? 'Consulta indisponível.'
                          : 'Nenhum convite pendente neste recorte.'}
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv) => {
                      const department = departmentFor(inv.department_id);
                      const profile = profileFor(inv.access_profile_id);
                      const position = positionFor(inv.position_id);
                      return (
                        <tr key={inv.id} className="border-t">
                          <td className="px-4 py-3">
                            <p className="font-semibold">{inv.full_name}</p>
                            <p className="text-xs text-muted-foreground">{inv.email}</p>
                          </td>
                          <td className="px-4 py-3">{department?.name || '—'}</td>
                          <td className="px-4 py-3">
                            {displayAccessRole(profile?.name, department?.name)}
                          </td>
                          <td className="px-4 py-3">{position?.title || 'Usuário do setor'}</td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {new Date(inv.invited_at).toLocaleString('pt-BR')}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              className="mr-2"
                              size="sm"
                              variant="ghost"
                              disabled={!referencesReady}
                              onClick={() => review(inv)}
                            >
                              Revisar acesso
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => revokePendingInvitation(inv)}
                            >
                              Revogar
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <DirectoryPagination
            label="convites"
            page={pages.invitations}
            loading={loading}
            onPage={setInvitationsPage}
            onRefresh={load}
          />
        </>
      )}
    </div>
  );
}

function Tab({ active, icon: Icon, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition ${active ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
  );
}
function DirectoryPagination({ label, page, loading, onPage, onRefresh }) {
  return (
    <nav
      aria-label={'Páginas de ' + label}
      className="mt-3 flex flex-wrap items-center gap-3 text-sm"
    >
      <p className="mr-auto text-muted-foreground" aria-live="polite">
        {page
          ? 'Página ' +
            (page.page + 1) +
            ' · ' +
            page.rows.length +
            ' nesta página · até ' +
            page.pageSize +
            ' exibidos por página'
          : loading
            ? 'Carregando lista...'
            : 'Lista indisponível'}
      </p>
      <Button variant="ghost" size="sm" onClick={onRefresh} disabled={loading}>
        Atualizar lista
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => onPage(page.page - 1)}
        disabled={loading || !page || page.page === 0}
      >
        Anterior
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => onPage(page.page + 1)}
        disabled={loading || !page?.hasNext}
      >
        Próxima
      </Button>
    </nav>
  );
}
