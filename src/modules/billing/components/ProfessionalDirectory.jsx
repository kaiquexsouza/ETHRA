import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import PageHeader from '@/components/common/PageHeader';
import BackButton from '@/components/common/BackButton';
import {
  loadProfessionalOrganizations,
  professionalWorkspace,
  saveHealthProfessional,
  saveProfessionalDocument,
  saveProfessionalEngagement,
  saveBillingSpecialty,
} from '@/modules/billing/services/professionalService';
import { openPrivateFile, uploadPrivatePdf } from '@/lib/privateFiles';

const input = 'mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal';
const labels = {
  professionals: 'Profissionais',
  engagements: 'Vínculos com PJ/unidade',
  specialties: 'Especialidades e filtros',
  documents: 'Documentos profissionais',
};
const empty = {
  professionals: [],
  engagements: [],
  specialties: [],
  units: [],
  suppliers: [],
  contracts: [],
  users: [],
  documents: [],
};
const fresh = () => ({
  full_name: '',
  display_name: '',
  salutation: '',
  cns: '',
  council: 'CRM',
  council_number: '',
  council_uf: '',
  rqe: '',
  user_id: '',
  status: 'active',
  professional_id: '',
  supplier_id: '',
  unit_id: '',
  contract_id: '',
  specialty_id: '',
  cbo: '',
  cbo_name: '',
  starts_on: '',
  ends_on: '',
  roles: ['executor'],
  cnes_review_note: '',
  code: '',
  name: '',
  coding_system: 'SIGTAP',
  cbo_codes: '',
  procedure_codes: '',
  mapping_notes: '',
  health_professional_id: '',
  professional_document_type: 'professional_council_card',
  professional_document_name: '',
  document_issue_date: '',
  document_expiry_date: '',
  document_notes: '',
  professional_document_file: null,
});
const split = (value) => [
  ...new Set(
    String(value || '')
      .split(/[,;\s]+/)
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean),
  ),
];
export default function ProfessionalDirectory() {
  const [orgs, setOrgs] = useState([]),
    [orgId, setOrgId] = useState(''),
    [data, setData] = useState(empty),
    [tab, setTab] = useState('professionals'),
    [form, setForm] = useState(fresh()),
    [editing, setEditing] = useState(''),
    [query, setQuery] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    let active = true;
    loadProfessionalOrganizations()
      .then((rows) => {
        if (active) {
          setOrgs(rows);
          setOrgId(rows[0]?.id || '');
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setData(empty);
    setEditing('');
    setForm(fresh());
    if (!orgId) return;
    setLoading(true);
    professionalWorkspace(orgId)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orgId]);
  const changeTab = (next) => {
    setTab(next);
    setForm(fresh());
    setEditing('');
    setQuery('');
    setError('');
    setNotice('');
  };
  const edit = (row) => {
    if (tab === 'documents') return;
    setEditing(row.id);
    setForm(
      tab === 'specialties'
        ? {
            ...row,
            cbo_codes: (row.cbo_codes || []).join(', '),
            procedure_codes: (row.procedure_codes || []).join(', '),
          }
        : { ...row },
    );
    setNotice('Editando cadastro. Alterações não reescrevem lançamentos anteriores.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (tab === 'documents') {
        const uploaded = await uploadPrivatePdf(form.professional_document_file);
        await saveProfessionalDocument({
          organizationId: orgId,
          record: {
            health_professional_id: form.health_professional_id,
            document_type: form.professional_document_type,
            document_name: form.professional_document_name,
            issue_date: form.document_issue_date,
            expiry_date: form.document_expiry_date,
            notes: form.document_notes,
            file_uri: uploaded.file_uri,
            file_name: uploaded.file_name,
          },
        });
      } else {
        const record =
          tab === 'specialties'
            ? {
                ...form,
                cbo_codes: split(form.cbo_codes),
                procedure_codes: split(form.procedure_codes),
              }
            : form;
        const fn =
          tab === 'professionals'
            ? saveHealthProfessional
            : tab === 'engagements'
              ? saveProfessionalEngagement
              : saveBillingSpecialty;
        await fn({ organizationId: orgId, id: editing, record });
      }
      setEditing('');
      setForm(fresh());
      setData(await professionalWorkspace(orgId));
      setNotice(
        tab === 'documents'
          ? 'Documento profissional armazenado de forma privada e vinculado ao cadastro existente.'
          : 'Cadastro salvo. Nenhum acesso de usuário ou prontuário foi concedido por esta ação.',
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const person = (id) =>
    data.professionals.find((p) => p.id === id)?.full_name || 'Profissional não localizado';
  const supplier = (id) =>
    data.suppliers.find((s) => s.id === id)?.legal_name || 'PJ inativa/não localizada';
  const unit = (id) => data.units.find((u) => u.id === id)?.code || 'Unidade inativa';
  const specialty = (id) =>
    data.specialties.find((s) => s.id === id)?.name || 'Especialidade não localizada';
  const options = (rows, label) =>
    rows.map((row) => (
      <option key={row.id} value={row.id}>
        {label(row)}
      </option>
    ));
  const rows = data[tab].filter((row) =>
    `${row.full_name || row.name || row.document_name || ''} ${row.cns || ''} ${row.cbo || ''} ${
      tab === 'engagements'
        ? person(row.professional_id) +
          ' ' +
          supplier(row.supplier_id) +
          ' ' +
          specialty(row.specialty_id)
        : tab === 'documents'
          ? person(row.health_professional_id) +
            ' ' +
            (row.document_type || '') +
            ' ' +
            (row.council || '')
          : ''
    }`
      .toLocaleLowerCase('pt-BR')
      .includes(query.toLocaleLowerCase('pt-BR')),
  );
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        eyebrow="Cadastro assistencial · faturamento"
        title="Profissionais & prestadores"
        description="Uma pessoa, vários vínculos por PJ/unidade e CBO. Identificação preenchida pelo cadastro, sem inventar informações clínicas do paciente."
        action={<BackButton fallback="/faturamento" label="Voltar" />}
      />
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
        <strong>Cadastro interno não é habilitação oficial.</strong> Confira conselho, CNS, CBO e
        vínculo no CNES. Cadastrar o médico não cria login, não concede acesso clínico e não emite
        APAC/AIH.
      </div>
      <label className="block max-w-xl text-xs font-semibold">
        Organização
        <select
          className={input}
          value={orgId}
          disabled={busy}
          onChange={(e) => setOrgId(e.target.value)}
        >
          <option value="">Selecione</option>
          {options(orgs, (o) => o.name)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {Object.entries(labels).map(([key, label]) => (
          <Button
            key={key}
            variant={tab === key ? 'default' : 'outline'}
            disabled={busy}
            onClick={() => changeTab(key)}
          >
            {label}
            <span className="ml-2 opacity-70">{data[key].length}</span>
          </Button>
        ))}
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
        <h2 className="font-heading font-semibold">
          {editing ? 'Editar cadastro' : 'Novo cadastro'} · {labels[tab]}
        </h2>
        <form onSubmit={save} className="mt-4">
          <fieldset
            disabled={!orgId || busy || loading}
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 disabled:opacity-60"
          >
            {tab === 'professionals' && (
              <>
                <Field label="Nome completo">
                  <input
                    required
                    className={input}
                    value={form.full_name}
                    onChange={(e) => set('full_name', e.target.value)}
                  />
                </Field>
                <Field label="Nome de exibição na jornada clínica">
                  <input
                    className={input}
                    maxLength={120}
                    value={form.display_name || ''}
                    onChange={(e) => set('display_name', e.target.value)}
                    placeholder="Opcional: nome profissional preferido"
                  />
                </Field>
                <Field label="Tratamento na saudação">
                  <select
                    className={input}
                    value={form.salutation || ''}
                    onChange={(e) => set('salutation', e.target.value)}
                  >
                    <option value="">Sem tratamento (neutro)</option>
                    <option value="Dr.">Dr.</option>
                    <option value="Dra.">Dra.</option>
                  </select>
                </Field>
                <Field label="CNS profissional">
                  <input
                    required
                    className={input}
                    inputMode="numeric"
                    minLength={15}
                    maxLength={15}
                    value={form.cns}
                    onChange={(e) => set('cns', e.target.value)}
                  />
                </Field>
                <Field label="Conselho">
                  <select
                    className={input}
                    value={form.council}
                    onChange={(e) => set('council', e.target.value)}
                  >
                    {['CRM', 'CRO', 'COREN', 'CRP', 'CREFITO', 'CRF', 'CRN', 'OUTRO'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Número do registro">
                  <input
                    required
                    className={input}
                    value={form.council_number}
                    onChange={(e) => set('council_number', e.target.value)}
                  />
                </Field>
                <Field label="UF do conselho">
                  <input
                    required
                    className={input}
                    minLength={2}
                    maxLength={2}
                    value={form.council_uf}
                    onChange={(e) => set('council_uf', e.target.value.toUpperCase())}
                    placeholder="GO"
                  />
                </Field>
                <Field label="RQE / registro de especialidade, quando aplicável">
                  <input
                    className={input}
                    value={form.rqe}
                    onChange={(e) => set('rqe', e.target.value)}
                  />
                </Field>
                <Field label="Usuário já existente (opcional)">
                  <select
                    className={input}
                    value={form.user_id}
                    onChange={(e) => set('user_id', e.target.value)}
                  >
                    <option value="">Sem vínculo de login</option>
                    {options(data.users, (u) => u.full_name || u.email)}
                  </select>
                </Field>
                <p className="self-center text-xs leading-5 text-muted-foreground md:col-span-2">
                  O CBO e a PJ pertencem ao vínculo abaixo, não a um campo único no médico. Assim o
                  mesmo profissional pode atuar em unidades e contratos diferentes sem duplicar a
                  pessoa.
                </p>
              </>
            )}
            {tab === 'engagements' && (
              <>
                <Field label="Profissional">
                  <select
                    required
                    className={input}
                    value={form.professional_id}
                    onChange={(e) => set('professional_id', e.target.value)}
                  >
                    <option value="">Selecione o cadastro</option>
                    {options(
                      data.professionals,
                      (p) => p.full_name + (p.status !== 'active' ? ' • inativo' : ''),
                    )}
                  </select>
                </Field>
                <Field label="PJ prestadora">
                  <select
                    required
                    className={input}
                    value={form.supplier_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, supplier_id: e.target.value, contract_id: '' }))
                    }
                  >
                    <option value="">Selecione fornecedor existente</option>
                    {options(
                      data.suppliers,
                      (s) => `${s.legal_name} · ${s.cnpj || 'CNPJ não informado'}`,
                    )}
                  </select>
                </Field>
                <Field label="Unidade">
                  <select
                    required
                    className={input}
                    value={form.unit_id}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, unit_id: e.target.value, contract_id: '' }))
                    }
                  >
                    <option value="">Selecione</option>
                    {options(data.units, (u) => `${u.code} · CNES ${u.cnes || 'não informado'}`)}
                  </select>
                </Field>
                <Field label="Contrato da PJ/unidade (opcional)">
                  <select
                    className={input}
                    value={form.contract_id}
                    onChange={(e) => set('contract_id', e.target.value)}
                  >
                    <option value="">Sem contrato vinculado</option>
                    {options(
                      data.contracts.filter(
                        (c) => c.supplier_id === form.supplier_id && c.unit_id === form.unit_id,
                      ),
                      (c) => c.contract_number,
                    )}
                  </select>
                </Field>
                <Field label="Especialidade interna">
                  <select
                    required
                    className={input}
                    value={form.specialty_id}
                    onChange={(e) => set('specialty_id', e.target.value)}
                  >
                    <option value="">Cadastre na aba Especialidades</option>
                    {options(
                      data.specialties,
                      (s) => s.name + (s.status !== 'active' ? ' • inativa' : ''),
                    )}
                  </select>
                </Field>
                <Field label="CBO desta atuação">
                  <input
                    required
                    className={input}
                    maxLength={6}
                    minLength={6}
                    value={form.cbo}
                    onChange={(e) => set('cbo', e.target.value.toUpperCase())}
                  />
                </Field>
                <Field label="Descrição do CBO (opcional)">
                  <input
                    className={input}
                    value={form.cbo_name}
                    onChange={(e) => set('cbo_name', e.target.value)}
                  />
                </Field>
                <Field label="Início da vigência">
                  <input
                    required
                    type="date"
                    className={input}
                    value={form.starts_on}
                    onChange={(e) => set('starts_on', e.target.value)}
                  />
                </Field>
                <Field label="Fim da vigência (opcional)">
                  <input
                    type="date"
                    className={input}
                    value={form.ends_on}
                    onChange={(e) => set('ends_on', e.target.value)}
                  />
                </Field>
                <div className="space-y-2 text-sm">
                  <strong className="block text-xs">Papel no faturamento</strong>
                  {[
                    ['executor', 'Executante'],
                    ['requester', 'Solicitante'],
                  ].map(([value, label]) => (
                    <label className="mr-4 inline-flex items-center gap-2" key={value}>
                      <input
                        type="checkbox"
                        checked={form.roles.includes(value)}
                        onChange={() =>
                          set(
                            'roles',
                            form.roles.includes(value)
                              ? form.roles.filter((x) => x !== value)
                              : [...form.roles, value],
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <Field label="Referência da conferência CNES / observações">
                  <input
                    className={input}
                    value={form.cnes_review_note}
                    onChange={(e) => set('cnes_review_note', e.target.value)}
                    placeholder="Anotação interna; não marca vínculo como homologado"
                  />
                </Field>
              </>
            )}
            {tab === 'documents' && (
              <>
                <Field label="Profissional">
                  <select
                    required
                    className={input}
                    value={form.health_professional_id}
                    onChange={(e) => set('health_professional_id', e.target.value)}
                  >
                    <option value="">Selecione o profissional</option>
                    {options(
                      data.professionals.filter((p) => p.status === 'active'),
                      (p) => `${p.full_name} · ${p.council} ${p.council_number}/${p.council_uf}`,
                    )}
                  </select>
                </Field>
                <Field label="Tipo de documento">
                  <select
                    required
                    className={input}
                    value={form.professional_document_type}
                    onChange={(e) => set('professional_document_type', e.target.value)}
                  >
                    <option value="professional_council_card">
                      Carteira profissional do conselho
                    </option>
                    <option value="council_clearance">Certidão de Quitação / Regularidade</option>
                    <option value="rqe">RQE</option>
                  </select>
                </Field>
                <Field label="Nome / referência do documento">
                  <input
                    className={input}
                    value={form.professional_document_name}
                    onChange={(e) => set('professional_document_name', e.target.value)}
                    placeholder="Opcional"
                  />
                </Field>
                <Field label="Emissão">
                  <input
                    type="date"
                    className={input}
                    value={form.document_issue_date}
                    onChange={(e) => set('document_issue_date', e.target.value)}
                  />
                </Field>
                <Field label="Validade">
                  <input
                    type="date"
                    required={form.professional_document_type === 'council_clearance'}
                    className={input}
                    value={form.document_expiry_date}
                    onChange={(e) => set('document_expiry_date', e.target.value)}
                  />
                </Field>
                <Field label="Arquivo privado PDF">
                  <input
                    required
                    type="file"
                    accept="application/pdf,.pdf"
                    className={input}
                    onChange={(e) => set('professional_document_file', e.target.files?.[0] || null)}
                  />
                </Field>
                <label className="block text-xs font-medium md:col-span-2 xl:col-span-3">
                  Observações
                  <textarea
                    rows={2}
                    className={`${input} min-h-20 py-2`}
                    value={form.document_notes}
                    onChange={(e) => set('document_notes', e.target.value)}
                  />
                </label>
                <p className="text-xs leading-5 text-muted-foreground md:col-span-2 xl:col-span-3">
                  O documento fica vinculado ao profissional já existente. Isso não concede acesso
                  clínico nem substitui validação oficial do conselho.
                </p>
              </>
            )}
            {tab === 'specialties' && (
              <>
                <Field label="Nome da especialidade">
                  <input
                    required
                    className={input}
                    value={form.name}
                    onChange={(e) => set('name', e.target.value)}
                    placeholder="Ex.: Cardiologia"
                  />
                </Field>
                <Field label="Código interno">
                  <input
                    required
                    className={input}
                    value={form.code}
                    onChange={(e) => set('code', e.target.value.toUpperCase())}
                    placeholder="Ex.: CARDIOLOGIA"
                  />
                </Field>
                <Field label="Tabela do mapeamento">
                  <select
                    className={input}
                    value={form.coding_system}
                    onChange={(e) => set('coding_system', e.target.value)}
                  >
                    {['SIGTAP', 'TUSS', 'internal'].map((v) => (
                      <option key={v} value={v}>
                        {v === 'internal' ? 'Interna' : v}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="CBOs relacionados (separados por vírgula)">
                  <input
                    className={input}
                    value={form.cbo_codes}
                    onChange={(e) => set('cbo_codes', e.target.value)}
                  />
                </Field>
                <Field label="Códigos de procedimentos incluídos explicitamente">
                  <textarea
                    className={`${input} min-h-24 py-2`}
                    value={form.procedure_codes}
                    onChange={(e) => set('procedure_codes', e.target.value)}
                  />
                </Field>
                <Field label="Critério do mapeamento / responsável pela conferência">
                  <textarea
                    className={`${input} min-h-24 py-2`}
                    value={form.mapping_notes}
                    onChange={(e) => set('mapping_notes', e.target.value)}
                  />
                </Field>
                <p className="text-xs leading-5 text-muted-foreground md:col-span-2 xl:col-span-3">
                  O filtro usa códigos expressamente incluídos OU relações CBO→procedimento
                  carregadas do SIGTAP. Não classifica por palavras no nome nem presume que uma
                  especialidade equivale a uma autorização de execução. Sem relação carregada, os
                  procedimentos não serão inventados no filtro.
                </p>
              </>
            )}
            {tab !== 'documents' && (
              <Field label="Situação">
                <select
                  className={input}
                  value={form.status}
                  onChange={(e) => set('status', e.target.value)}
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </Field>
            )}
            <div className="flex items-end justify-end gap-2 md:col-span-2 xl:col-span-3">
              {editing && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditing('');
                    setForm(fresh());
                  }}
                >
                  Cancelar edição
                </Button>
              )}
              <Button disabled={busy || loading}>
                {busy
                  ? 'Salvando...'
                  : tab === 'documents'
                    ? 'Anexar documento'
                    : 'Salvar cadastro'}
              </Button>
            </div>
          </fieldset>
        </form>
      </section>
      <section className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading font-semibold">
            {labels[tab]} · {rows.length}
          </h2>
          <input
            className={`${input} max-w-sm`}
            placeholder="Filtrar por nome, PJ, especialidade ou CBO"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {loading ? (
          <p className="p-6 text-sm">Carregando cadastros...</p>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 mt-4 text-sm text-muted-foreground">
            Nenhum cadastro neste recorte. Não foram criados médicos ou vínculos fictícios.
          </p>
        ) : (
          <div className="mt-4 divide-y">
            {rows.map((row) => (
              <div className="flex flex-col gap-3 py-4 md:flex-row md:items-center" key={row.id}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {tab === 'engagements'
                      ? person(row.professional_id)
                      : tab === 'documents'
                        ? person(row.health_professional_id)
                        : row.full_name || row.name}
                  </p>
                  <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">
                    {tab === 'professionals'
                      ? `${row.council} ${row.council_number}/${row.council_uf} · CNS ${row.cns}`
                      : tab === 'engagements'
                        ? `${supplier(row.supplier_id)} · ${unit(row.unit_id)} · ${specialty(row.specialty_id)} · CBO ${row.cbo} · ${row.starts_on} até ${row.ends_on || 'sem fim definido'}`
                        : tab === 'documents'
                          ? `${row.document_name} · ${row.council || 'conselho'} · validade ${row.expiry_date || 'não aplicável'} · ${row.file_name || 'arquivo privado'}`
                          : `${row.code} · ${(row.cbo_codes || []).length} CBO(s) · ${(row.procedure_codes || []).length} procedimento(s) explícito(s)`}
                  </p>
                </div>
                <StatusBadge className="rounded-full border px-2 py-1 text-xs">
                  {tab === 'documents'
                    ? row.verification_status === 'expired'
                      ? 'Vencido'
                      : row.status === 'superseded'
                        ? 'Substituído'
                        : row.verification_status === 'valid'
                          ? 'Validado'
                          : 'Pendente de conferência'
                    : row.status === 'active'
                      ? 'Ativo'
                      : 'Inativo'}
                </StatusBadge>
                {tab === 'documents' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => openPrivateFile(row.file_uri)}
                  >
                    Abrir
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => edit(row)}>
                    Editar
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="block text-xs font-medium">
      {label}
      {children}
    </label>
  );
}
