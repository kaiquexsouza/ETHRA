import TaskDrawer from '@/components/common/TaskDrawer';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  loadProcedureCatalogAdministration,
  createProcedureCatalogEntry,
  toggleProcedureCatalogEntry,
} from '@/modules/billing/services/procedureCatalogService';
import {
  diagnoseSigtapCatalogue,
  syncBillingReferenceData,
} from '@/modules/billing/services/susBillingService';
import {
  filterCatalogue,
  procedureCosts,
  cboOptions,
  catalogueFacets,
  specialtyFits,
  currency,
} from '@/modules/billing/config/catalogueTools';
import { appConfirm } from '@/components/common/AppDialog';

const field = 'mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal';
const month = new Date().toISOString().slice(0, 7);
const initial = {
  organizationId: '',
  version: month,
  codingSystem: 'SIGTAP',
  status: 'active',
  query: '',
  specialtyId: '',
  cbo: '',
  group: '',
  subgroup: '',
  instrument: '',
  valueStatus: '',
};
const newForm = {
  code: '',
  name: '',
  description: '',
  value: '',
  value_sa: '',
  value_sh: '',
  value_sp: '',
  requires_authorization: false,
};
export default function AdminProcedureCatalog({ readOnly = false }) {
  const [orgs, setOrgs] = useState([]),
    [rows, setRows] = useState([]),
    [specialties, setSpecialties] = useState([]),
    [filters, setFilters] = useState(initial),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [diagnosis, setDiagnosis] = useState(null),
    [show, setShow] = useState(false),
    [form, setForm] = useState(newForm),
    // Until the first load ends, "0 registros" would be a false statement about the catalogue.
    [loaded, setLoaded] = useState(false);
  const load = async () => {
    const result = await loadProcedureCatalogAdministration();
    setOrgs(result.organizations);
    setRows(result.rows);
    setSpecialties(result.specialties);
    setFilters((f) => ({
      ...f,
      organizationId: f.organizationId || result.organizations[0]?.id || '',
    }));
    setLoaded(true);
  };
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  const change = (key, value) => {
    if (busy) return;
    setFilters((f) => ({
      ...f,
      [key]: value,
      ...(['organizationId', 'codingSystem'].includes(key)
        ? { specialtyId: '', cbo: '', group: '', subgroup: '' }
        : {}),
      ...(key === 'group' ? { subgroup: '' } : {}),
    }));
    setPage(0);
    if (['organizationId', 'version'].includes(key)) setDiagnosis(null);
  };
  const base = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.organization_id === filters.organizationId &&
          (!filters.version || r.version === filters.version) &&
          (!filters.codingSystem || r.coding_system === filters.codingSystem),
      ),
    [rows, filters.organizationId, filters.version, filters.codingSystem],
  );
  const visible = useMemo(
    () => filterCatalogue(rows, filters, specialties),
    [rows, filters, specialties],
  );
  const cbos = useMemo(() => cboOptions(base), [base]);
  const groups = useMemo(() => catalogueFacets(base, 2, 'group_name'), [base]);
  const subgroups = useMemo(
    () =>
      catalogueFacets(base, 4, 'subgroup_name').filter(
        ([code]) => !filters.group || code.startsWith(filters.group),
      ),
    [base, filters.group],
  );
  const pages = Math.max(1, Math.ceil(visible.length / 15)),
    safePage = Math.min(page, pages - 1);
  const operate = async (fn) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const diagnose = () =>
    operate(async () => {
      setDiagnosis(
        await diagnoseSigtapCatalogue({
          organizationId: filters.organizationId,
          competence: filters.version,
        }),
      );
      setNotice('Diagnóstico concluído sem alterar procedimentos ou lançamentos.');
    });
  const sync = async () => {
    if (
      !(await appConfirm(
        `Recarregar a referência SIGTAP ${filters.version}? Atualiza o catálogo desta competência, não altera eventos já lançados. A fonte configurada é um espelho técnico, ainda sujeito à conferência com o DATASUS.`,
      ))
    )
      return;
    operate(async () => {
      const r = await syncBillingReferenceData({
        organizationId: filters.organizationId,
        competence: filters.version,
        referenceType: 'SIGTAP',
      });
      await load();
      setDiagnosis(null);
      setNotice(
        `${r.records || 0} registros processados com componentes e relações CBO. Origem em espelho técnico; não considerar homologação oficial.`,
      );
    });
  };
  const save = (e) => {
    e.preventDefault();
    operate(async () => {
      await createProcedureCatalogEntry({
        form: {
          ...form,
          organization_id: filters.organizationId,
          coding_system: filters.codingSystem,
          version: filters.version,
        },
        existingRows: rows,
      });
      setShow(false);
      setForm(newForm);
      await load();
      setNotice('Cadastro manual salvo para conferência.');
    });
  };
  const eligibleSpecialties = specialties.filter(
    (s) => s.organization_id === filters.organizationId && s.coding_system === filters.codingSystem,
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        eyebrow="Referências · faturamento"
        title="Catálogo de Procedimentos"
        description="Localize por especialidade, ocupação, grupo e instrumento. Valores ambulatoriais e hospitalares são exibidos separadamente."
        action={
          <Button asChild variant="outline">
            <Link to={readOnly ? '/faturamento/profissionais' : '/admin/profissionais'}>
              Profissionais e especialidades
            </Link>
          </Button>
        }
      />
      {readOnly && (
        <div className="rounded-xl border bg-muted/20 p-4 text-sm leading-6 text-muted-foreground">
          <strong>Consulta de faturamento.</strong> A criação, sincronização e inativação do
          catálogo permanecem administrativas até que essas mutações estejam em gateway server-side
          próprio.
        </div>
      )}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        <strong>Valor zero não é sinônimo de serviço gratuito.</strong> SA corresponde ao componente
        ambulatorial; SH e SP são componentes hospitalares. Especialidade é uma organização interna;
        o vínculo profissional/CBO/CNES deve ser conferido. Fonte de carga não autenticada permanece
        em homologação.
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {notice}
        </p>
      )}
      <section className="rounded-2xl border bg-card p-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Organização">
            <select
              className={field}
              value={filters.organizationId}
              onChange={(e) => change('organizationId', e.target.value)}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Competência / versão">
            <input
              className={field}
              type={filters.codingSystem === 'SIGTAP' ? 'month' : 'text'}
              value={filters.version}
              onChange={(e) => change('version', e.target.value)}
            />
          </Field>
          <Field label="Tabela">
            <select
              className={field}
              value={filters.codingSystem}
              onChange={(e) => change('codingSystem', e.target.value)}
            >
              <option value="SIGTAP">SIGTAP</option>
              <option value="TUSS">TUSS</option>
              <option value="internal">Interna</option>
            </select>
          </Field>
          <Field label="Nome ou código">
            <input
              className={field}
              value={filters.query}
              onChange={(e) => change('query', e.target.value)}
              placeholder="Busca sem diferenciar acentos"
            />
          </Field>
          <Field label="Especialidade interna">
            <select
              className={field}
              value={filters.specialtyId}
              onChange={(e) => change('specialtyId', e.target.value)}
            >
              <option value="">Todas</option>
              {eligibleSpecialties.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <details className="rounded-lg border p-3 sm:col-span-2 xl:col-span-4">
            <summary className="cursor-pointer text-sm font-medium">
              Mais filtros · CBO, grupo, instrumento e valores
              {(filters.cbo ||
                filters.group ||
                filters.subgroup ||
                filters.instrument ||
                filters.valueStatus ||
                filters.status !== 'active') && (
                <span className="ml-2 font-semibold text-amber-800">Filtros adicionais ativos</span>
              )}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {' '}
              <Field label="CBO permitido na carga">
                <select
                  className={field}
                  value={filters.cbo}
                  onChange={(e) => change('cbo', e.target.value)}
                >
                  <option value="">Todos</option>
                  {cbos.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Grupo SIGTAP">
                <select
                  className={field}
                  value={filters.group}
                  onChange={(e) => change('group', e.target.value)}
                >
                  <option value="">Todos</option>
                  {groups.map(([code, name]) => (
                    <option key={code} value={code}>
                      {code} · {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subgrupo SIGTAP">
                <select
                  className={field}
                  value={filters.subgroup}
                  onChange={(e) => change('subgroup', e.target.value)}
                >
                  <option value="">Todos</option>
                  {subgroups.map(([code, name]) => (
                    <option key={code} value={code}>
                      {code} · {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Instrumento de registro">
                <select
                  className={field}
                  value={filters.instrument}
                  onChange={(e) => change('instrument', e.target.value)}
                >
                  <option value="">Todos</option>
                  {['BPA_C', 'BPA_I', 'APAC', 'AIH'].map((v) => (
                    <option key={v} value={v}>
                      {v.replace('_', '-')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Conferência dos valores">
                <select
                  className={field}
                  value={filters.valueStatus}
                  onChange={(e) => change('valueStatus', e.target.value)}
                >
                  <option value="">Todos</option>
                  <option value="sa_zero">Ambulatorial zerado</option>
                  <option value="hospital_only">SA zero, com valor hospitalar</option>
                  <option value="all_zero">Todos os componentes zerados</option>
                  <option value="incomplete">Componentes não carregados</option>
                  <option value="summary_mismatch">Valor-resumo legado divergente</option>
                  <option value="no_cbo">Relações CBO não carregadas</option>
                </select>
              </Field>
              <Field label="Situação">
                <select
                  className={field}
                  value={filters.status}
                  onChange={(e) => change('status', e.target.value)}
                >
                  <option value="active">Ativos</option>
                  <option value="inactive">Inativos</option>
                  <option value="">Todos</option>
                </select>
              </Field>
            </div>
          </details>
          <div className="flex items-end">
            <Button
              variant="outline"
              onClick={() => {
                setFilters({
                  ...initial,
                  organizationId: filters.organizationId,
                  version: filters.version,
                  codingSystem: filters.codingSystem,
                });
                setPage(0);
              }}
            >
              Limpar filtros
            </Button>
          </div>
        </div>
        {!readOnly && (
          <details className="mt-3 rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Manutenção da referência · diagnóstico e recarga
            </summary>{' '}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={
                  busy ||
                  !filters.organizationId ||
                  filters.codingSystem !== 'SIGTAP' ||
                  !filters.version
                }
                onClick={diagnose}
              >
                {busy ? 'Processando...' : 'Diagnosticar carga e valores'}
              </Button>
              <Button
                variant="outline"
                disabled={
                  busy ||
                  !filters.organizationId ||
                  filters.codingSystem !== 'SIGTAP' ||
                  !filters.version
                }
                onClick={sync}
              >
                Recarregar SIGTAP da competência
              </Button>
              <Button
                variant="outline"
                disabled={busy || !filters.organizationId}
                onClick={() => setShow(!show)}
              >
                {show ? 'Fechar cadastro manual' : 'Cadastro manual para conferência'}
              </Button>
            </div>
          </details>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {loaded
            ? `${base.length} registro(s) na referência · ${cbos.length} CBO(s) carregado(s).`
            : 'Carregando a referência…'}{' '}
          Filtros de especialidade usam mapeamento cadastrado e relações CBO do pacote; sem relação,
          não há classificação automática por nome.
        </p>
      </section>
      {!readOnly && (
        <TaskDrawer
          open={show}
          onOpenChange={setShow}
          title="Cadastro manual de procedimento"
          busy={busy}
        >
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <form
            onSubmit={save}
            className="rounded-2xl border bg-card p-5 grid gap-3 md:grid-cols-3"
          >
            <h2 className="md:col-span-3 font-semibold">
              Cadastro manual · {filters.codingSystem} {filters.version}
            </h2>
            {[
              ['code', 'Código'],
              ['name', 'Procedimento'],
              ['value', 'Valor-resumo / tabela interna'],
              ...(filters.codingSystem === 'SIGTAP'
                ? [
                    ['value_sa', 'SA informado'],
                    ['value_sh', 'SH informado'],
                    ['value_sp', 'SP informado'],
                  ]
                : []),
            ].map(([key, label]) => (
              <Field key={key} label={label}>
                <input
                  className={field}
                  required={['code', 'name'].includes(key)}
                  type={key.startsWith('value') ? 'number' : 'text'}
                  min={key.startsWith('value') ? 0 : undefined}
                  step={key.startsWith('value') ? '0.01' : undefined}
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                />
              </Field>
            ))}
            <Field label="Descrição / origem para conferência">
              <input
                className={field}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.requires_authorization}
                onChange={(e) =>
                  setForm((f) => ({ ...f, requires_authorization: e.target.checked }))
                }
              />
              Exige autorização
            </label>
            <div className="flex items-end justify-end">
              <Button disabled={busy || !filters.version}>Salvar cadastro</Button>
            </div>
            <p className="text-xs text-muted-foreground md:col-span-3">
              Campos de componentes em branco permanecem ausentes; não viram zero. Cadastro manual
              não comprova a referência oficial.
            </p>
          </form>
        </TaskDrawer>
      )}
      {diagnosis && (
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-heading font-semibold">Diagnóstico da carga · somente leitura</h2>
          <p className="mt-2 text-sm">
            {diagnosis.current_records} cadastrados · {diagnosis.compared_records} no pacote
            consultado · <strong>{diagnosis.divergent_records} com diferenças</strong> ·{' '}
            {diagnosis.missing_cbo_relationships} sem relações CBO.
          </p>
          <p className="mt-2 text-xs leading-5 text-amber-800">{diagnosis.warning}</p>
          <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
            {diagnosis.source_package}
            <br />
            SHA-256: {diagnosis.source_hash}
          </p>
          <div className="mt-3 space-y-2">
            {diagnosis.examples.map((row) => (
              <details key={row.code} className="rounded-lg border p-3 text-xs">
                <summary className="cursor-pointer font-semibold">
                  {row.code} · {row.reasons.join(' / ')}
                </summary>
                <p className="mt-2">
                  Carga atual: {row.current_name} · resumo {currency(row.current_value)}
                </p>
                <p className="mt-1">
                  Pacote comparado: {row.compared_name}
                  {row.compared_components &&
                    ` · SA ${currency(row.compared_components.sa)} / SH ${currency(row.compared_components.sh)} / SP ${currency(row.compared_components.sp)}`}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border bg-card">
        <div className="flex flex-wrap justify-between gap-3 p-4">
          <strong>{loaded ? `${visible.length} resultado(s)` : 'Carregando…'}</strong>
          <span className="text-xs text-muted-foreground">
            Página {safePage + 1}/{pages} · 15 por página
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1120px] w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                {[
                  'Procedimento / especialidades',
                  'SA · ambulatorial',
                  'SH · hospitalar',
                  'SP · profissional',
                  'SH + SP',
                  'Conferência',
                ].map((label) => (
                  <th key={label} className="p-3 text-xs">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!loaded ? (
                <tr>
                  <td colSpan={6} role="status" className="p-8 text-center text-muted-foreground">
                    {error ? 'Catálogo não carregado.' : 'Carregando o catálogo de procedimentos…'}
                  </td>
                </tr>
              ) : !visible.length ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    Nenhum procedimento neste recorte. Revise filtros, mapeamento e competência.
                  </td>
                </tr>
              ) : (
                visible.slice(safePage * 15, safePage * 15 + 15).map((row) => {
                  const c = procedureCosts(row),
                    r = row.compatibility_rules || {};
                  return (
                    <tr key={row.id} className="border-t align-top">
                      <td className="p-3 max-w-sm">
                        <p className="font-mono text-xs">
                          {row.code} · {row.version}
                        </p>
                        <strong className="block mt-1 leading-5">{row.name}</strong>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {eligibleSpecialties
                            .filter((s) => specialtyFits(row, s))
                            .map((s) => s.name)
                            .join(' · ') || 'Sem classificação interna'}
                        </p>
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer underline">
                            CBOs, instrumentos e origem
                          </summary>
                          <p className="mt-2 leading-5">
                            {(r.registration_names || []).join(' · ') ||
                              'Instrumentos não carregados'}
                          </p>
                          <p className="mt-1 leading-5">
                            {(r.allowed_cbos || [])
                              .map(
                                (code) =>
                                  `${code}${r.cbo_names?.[code] ? ' — ' + r.cbo_names[code] : ''}`,
                              )
                              .join('; ') || 'Sem relações CBO disponíveis'}
                          </p>
                          <p className="mt-1">
                            Financiamento: {r.financing_name || r.financing_code || 'Não carregado'}
                          </p>
                          <p className="mt-1 break-all">
                            Fonte: {r.source_package || 'Não informada'} ·{' '}
                            {r.parser_version || 'Carga legada/manual'}
                          </p>
                          <p className="mt-1">
                            Autenticação oficial da origem:{' '}
                            {r.official_provenance_verified === true ? 'Registrada' : 'Pendente'}
                          </p>
                        </details>
                      </td>
                      {[c.sa, c.sh, c.sp, c.hospital].map((value, index) => (
                        <td key={index} className="p-3 whitespace-nowrap font-medium">
                          {row.coding_system === 'SIGTAP'
                            ? currency(value)
                            : index === 0
                              ? currency(c.legacy)
                              : '—'}
                        </td>
                      ))}
                      <td className="p-3 max-w-xs">
                        <details className="text-xs leading-5">
                          <summary
                            className={`cursor-pointer font-medium ${c.status === 'priced' ? 'text-muted-foreground' : 'text-amber-800'}`}
                          >
                            {row.coding_system !== 'SIGTAP'
                              ? 'Tabela interna/convênio'
                              : c.incomplete
                                ? 'Componentes não carregados'
                                : c.allZero
                                  ? 'Valores zerados na carga'
                                  : c.hospitalOnly
                                    ? 'Somente valor hospitalar'
                                    : 'Entender os valores'}
                          </summary>
                          <p className="mt-2">
                            {row.coding_system === 'SIGTAP'
                              ? c.explanation
                              : 'Valor da tabela interna/convênio; não é SIGTAP.'}
                          </p>
                        </details>
                        {c.summaryMismatch && (
                          <p className="mt-2 text-xs font-semibold text-amber-800">
                            Resumo legado {currency(c.legacy)} diverge dos componentes.
                          </p>
                        )}
                        {!readOnly && (
                          <Button
                            className="mt-3"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              operate(async () => {
                                await toggleProcedureCatalogEntry(row);
                                await load();
                              })
                            }
                          >
                            {row.status === 'active' ? 'Inativar' : 'Reativar'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 border-t p-4">
          <Button variant="outline" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
            Anterior
          </Button>
          <p className="text-xs text-muted-foreground">
            SP não é honorário automático do médico/PJ.
          </p>
          <Button
            variant="outline"
            disabled={safePage >= pages - 1}
            onClick={() => setPage(safePage + 1)}
          >
            Próxima
          </Button>
        </div>
      </section>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="text-xs font-medium">
      {label}
      {children}
    </label>
  );
}
