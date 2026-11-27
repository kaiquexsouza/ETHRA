import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Network, ShieldCheck, UserRoundCheck, UserRoundX } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { loadOrgStructure } from '@/modules/administration/services/userAccessService';

export default function AdminOrgStructure() {
  const [deps, setDeps] = useState([]);
  const [positions, setPositions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [includeSupport, setIncludeSupport] = useState(true);
  useEffect(() => {
    loadOrgStructure()
      .then(({ departments, positions }) => {
        setDeps(departments);
        setPositions(positions);
      })
      .finally(() => setLoading(false));
  }, []);
  const visibleDepartments = useMemo(
    () => (includeSupport ? deps : deps.filter((department) => department.org_chart_2026)),
    [deps, includeSupport],
  );
  const roots = useMemo(
    () =>
      visibleDepartments.filter(
        (d) =>
          !d.parent_department_id ||
          !visibleDepartments.some((x) => x.id === d.parent_department_id),
      ),
    [visibleDepartments],
  );
  const children = (id) => visibleDepartments.filter((d) => d.parent_department_id === id);
  const staffFor = (dep) => positions.filter((position) => position.department_id === dep.id);
  const positionFor = (dep) =>
    positions.find((p) => p.id === dep.responsible_position_id) ||
    positions.find((p) => p.department_id === dep.id && p.can_approve_requests) ||
    positions.find((p) => p.department_id === dep.id);
  const approvalFor = (dep) => {
    if (dep.approval_required === false || dep.approval_mode === 'none')
      return { required: false, label: 'Não exigida', linked: true };
    const parent = deps.find((x) => x.id === dep.parent_department_id);
    const ownPos = positionFor(dep);
    const parentPos = parent ? positionFor(parent) : null;
    const pos = dep.approval_mode === 'parent_head' ? parentPos || ownPos : ownPos;
    return {
      required: true,
      label: pos?.title || 'Função hierárquica não definida',
      linked: Boolean(pos?.holder_user_id),
      position: pos,
    };
  };
  if (loading)
    return (
      <div className="p-8 text-sm text-muted-foreground">
        Carregando estrutura organizacional...
      </div>
    );
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Estrutura institucional"
        title="Estrutura organizacional e travas"
        description="Veja os setores, suas chefias e os ocupantes atuais de cada função. A aprovação acompanha o cargo e o vínculo do funcionário."
      />
      <div className="mb-6 grid gap-3 md:grid-cols-3">
        <InfoCard icon={Network} label="Setores exibidos" value={visibleDepartments.length} />
        <InfoCard
          icon={ShieldCheck}
          label="Setores com liberação"
          value={
            deps.filter((d) => d.approval_required !== false && d.approval_mode !== 'none').length
          }
        />
        <InfoCard
          icon={UserRoundCheck}
          label="Cargos com usuário vinculado"
          value={positions.filter((p) => p.holder_user_id).length}
        />
      </div>
      <div className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="mb-5">
          <h2 className="font-heading text-lg font-semibold">Organograma operacional no sistema</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            A função hierárquica define a trava. Enquanto não houver usuário ocupando o cargo,
            usuários comuns não conseguem substituir aquela aprovação.
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeSupport}
              onChange={(event) => setIncludeSupport(event.target.checked)}
            />
            Incluir setores de apoio
          </label>
        </div>
        <div className="space-y-3">
          {roots.map((r) => (
            <Node
              key={r.id}
              dep={r}
              depth={0}
              children={children}
              positionFor={positionFor}
              approvalFor={approvalFor}
              staffFor={staffFor}
            />
          ))}
        </div>
      </div>
      <div className="mt-6 rounded-xl border bg-card p-5">
        <h2 className="font-heading font-semibold">Regra processual aplicada</h2>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          <Rule
            n="1"
            title="Origem"
            text="O usuário abre a solicitação no próprio setor. O sistema identifica a função hierárquica responsável — nunca um nome fixo."
          />
          <Rule
            n="2"
            title="Liberação hierárquica"
            text="O usuário que estiver ocupando aquela função pode aprovar, devolver ou reprovar. A ação fica registrada em nome da pessoa que efetivamente agiu."
          />
          <Rule
            n="3"
            title="Destino"
            text="Após a liberação, o processo chega a Compras ou Contratos e somente perfis autorizados daquele módulo podem operar a etapa seguinte."
          />
        </div>
      </div>
    </div>
  );
}

function Node({ dep, depth, children, positionFor, approvalFor, staffFor }) {
  const kids = children(dep.id);
  const pos = positionFor(dep);
  const approval = approvalFor(dep);
  const team = staffFor(dep).filter((position) => position.id !== pos?.id);
  return (
    <div className={depth ? 'ml-4 border-l pl-4 sm:ml-7 sm:pl-6' : ''}>
      <div className="rounded-xl border bg-background p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{dep.name}</h3>
              {dep.code && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {dep.code}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {pos?.title || 'Setor operacional'} •{' '}
              <span className="text-foreground/70">
                {pos?.holder_name ||
                  (pos?.holder_user_id ? 'usuário vinculado' : 'cargo disponível')}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {approval.required ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${approval.linked ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
              >
                {approval.linked ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <UserRoundX className="h-3.5 w-3.5" />
                )}
                {approval.label}
                {!approval.linked ? ' • sem usuário' : ''}
              </span>
            ) : (
              <span className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                Sem aprovação superior
              </span>
            )}
          </div>
        </div>
        {team.length > 0 && (
          <ul
            className="mt-3 space-y-1 border-t pt-3 text-sm text-muted-foreground"
            aria-label={`Equipe de ${dep.name}`}
          >
            {team.map((position) => (
              <li key={position.id}>
                <span className="font-medium text-foreground">
                  {position.holder_name || 'Cargo disponível'}
                </span>{' '}
                · {position.title}
              </li>
            ))}
          </ul>
        )}
      </div>
      {kids.length > 0 && (
        <div className="mt-3 space-y-3">
          {kids.map((k) => (
            <Node
              key={k.id}
              dep={k}
              depth={depth + 1}
              children={children}
              positionFor={positionFor}
              approvalFor={approvalFor}
              staffFor={staffFor}
            />
          ))}
        </div>
      )}
    </div>
  );
}
function InfoCard({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <Icon className="h-5 w-5 text-[#318763]" />
      <p className="mt-4 text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
function Rule({ n, title, text }) {
  return (
    <div className="rounded-xl border bg-muted/20 p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full brand-gradient text-xs font-bold text-white">
          {n}
        </span>
        <h3 className="font-semibold">{title}</h3>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}
