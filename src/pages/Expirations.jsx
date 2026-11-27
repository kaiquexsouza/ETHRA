import { useEffect, useMemo, useState } from 'react';
import { FileUp, ExternalLink, Plus, X, ShieldCheck, FileText } from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import { daysUntil, deadlineLabel, deadlineLevel } from '@/lib/deadlines';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  createInstitutionalDocument,
  loadDeadlineWorkspace,
} from '@/modules/governance/services/oversightService';

const tone = {
  expired: 'border-destructive/30 bg-destructive/5 text-destructive',
  critical: 'border-red-200 bg-red-50 text-red-700',
  attention: 'border-orange-200 bg-orange-50 text-orange-700',
  preventive: 'border-yellow-200 bg-yellow-50 text-yellow-700',
  regular: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  unknown: 'border-border bg-muted text-muted-foreground',
};
const levelLabel = {
  expired: 'Vencido',
  critical: '0–30 dias',
  attention: '31–60 dias',
  preventive: '61–90 dias',
  regular: 'Regular',
  unknown: 'Sem data',
};
const categories = {
  certificate: 'Certidão / Certificado',
  permit: 'Alvará / Uso do Solo',
  license: 'Licença',
  accreditation: 'Credenciamento',
  registration: 'Registro',
  other: 'Outro',
};

export default function Expirations() {
  const { unitId: activeUnitId } = useActiveUnit();
  const [contracts, setContracts] = useState([]);
  const [docs, setDocs] = useState([]);
  const [supplierCertificates, setSupplierCertificates] = useState([]);
  const [units, setUnits] = useState([]);
  const [user, setUser] = useState(null);
  const [unit, setUnit] = useState(activeUnitId || '');
  const [kind, setKind] = useState('');
  const [level, setLevel] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    unit_id: activeUnitId || '',
    category: 'permit',
    document_type: '',
    name: '',
    number: '',
    issuer: '',
    issue_date: '',
    expiry_date: '',
    periodicity: '',
    notes: '',
    file: null,
  });

  const load = () =>
    loadDeadlineWorkspace().then(({ contracts, documents, supplierCertificates, units, user }) => {
      setContracts(contracts);
      setDocs(documents);
      setSupplierCertificates(supplierCertificates || []);
      setUnits(units);
      setUser(user);
      setForm((f) => ({
        ...f,
        unit_id: f.unit_id || activeUnitId || units[0]?.id || '',
      }));
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar o radar de vencimentos.'));
  }, []);
  useEffect(() => {
    if (!activeUnitId) return;
    setUnit(activeUnitId);
    setForm((current) => ({ ...current, unit_id: activeUnitId }));
  }, [activeUnitId]);

  const items = useMemo(
    () =>
      [
        ...contracts.map((c) => ({
          id: c.id,
          kind: 'contract',
          name: `Contrato ${c.contract_number}`,
          detail: c.supplier_name,
          unit_id: c.unit_id,
          date: c.end_date,
          days: daysUntil(c.end_date),
          raw: c,
        })),
        ...docs.map((d) => ({
          id: d.id,
          kind: 'document',
          name: d.name,
          detail: d.document_type,
          unit_id: d.unit_id,
          date: d.expiry_date,
          days: daysUntil(d.expiry_date),
          raw: d,
        })),
        ...supplierCertificates.map((certificate) => ({
          id: certificate.id,
          kind: 'supplier_certificate',
          name: certificate.supplier_name || 'Fornecedor',
          detail:
            {
              municipal_rio_verde: 'CND Municipal — Rio Verde',
              state_goias: 'CND Estadual — Goiás',
              federal: 'CND Federal — RFB/PGFN',
              labor: 'CNDT — Trabalhista',
            }[certificate.certificate_type] || 'Certidão de fornecedor',
          unit_id: '',
          date: certificate.expiry_date,
          days: daysUntil(certificate.expiry_date),
          raw: certificate,
        })),
      ]
        .map((x) => ({ ...x, level: deadlineLevel(x.days) }))
        .filter(
          (x) =>
            (!unit || !x.unit_id || x.unit_id === unit) &&
            (!kind || x.kind === kind) &&
            (!level || x.level === level),
        )
        .sort((a, b) => (a.days ?? 99999) - (b.days ?? 99999)),
    [contracts, docs, supplierCertificates, unit, kind, level],
  );
  const unitCode = (id) => (id ? units.find((u) => u.id === id)?.code || '—' : 'Geral');
  const counts = useMemo(
    () => ({
      expired: items.filter((x) => x.level === 'expired').length,
      critical: items.filter((x) => x.level === 'critical').length,
      attention: items.filter((x) => x.level === 'attention').length,
      preventive: items.filter((x) => x.level === 'preventive').length,
    }),
    [items],
  );

  const saveDocument = async (e) => {
    e.preventDefault();
    if (!user || !form.file) return;
    setBusy(true);
    setError('');
    try {
      await createInstitutionalDocument({ form, units, user });
      setForm({
        unit_id: unit || form.unit_id,
        category: 'permit',
        document_type: '',
        name: '',
        number: '',
        issuer: '',
        issue_date: '',
        expiry_date: '',
        periodicity: '',
        notes: '',
        file: null,
      });
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível cadastrar o documento.');
    } finally {
      setBusy(false);
    }
  };

  const view = async (item) => {
    try {
      setError('');
      await openPrivateFile(item.raw.file_uri || item.raw.file_url);
    } catch (err) {
      setError(err.message || 'Arquivo não disponível para visualização.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Radar institucional"
        title="Vencimentos & Obrigações"
        description="Contratos, certidões, alvarás, licenças, uso do solo e demais obrigações com validade."
        action={
          <Button onClick={() => setShowForm((v) => !v)}>
            {showForm ? (
              <>
                <X className="mr-2 h-4 w-4" />
                Fechar cadastro
              </>
            ) : (
              <>
                <Plus className="mr-2 h-4 w-4" />
                Cadastrar documento
              </>
            )}
          </Button>
        }
      />
      {error && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={saveDocument} className="mb-6 rounded-xl border bg-card p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-lg brand-gradient-soft p-2">
              <FileUp className="h-5 w-5 text-[#1689b9]" />
            </div>
            <div>
              <h2 className="font-heading text-lg font-semibold">Novo documento institucional</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Cadastre o vencimento e anexe o PDF. O arquivo é armazenado de forma privada e o
                radar passa a acompanhá-lo automaticamente.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium">
              Unidade
              <select
                required
                value={form.unit_id}
                onChange={(e) => setForm({ ...form, unit_id: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              >
                <option value="">Selecione</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Categoria
              <select
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              >
                {Object.entries(categories).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Tipo do documento
              <input
                required
                value={form.document_type}
                onChange={(e) => setForm({ ...form, document_type: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: Licença Sanitária"
              />
            </label>
            <label className="text-sm font-medium lg:col-span-2">
              Nome / identificação
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: Licença Sanitária — Hospital"
              />
            </label>
            <label className="text-sm font-medium">
              Número
              <input
                value={form.number}
                onChange={(e) => setForm({ ...form, number: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: 3427-2026"
              />
            </label>
            <label className="text-sm font-medium">
              Órgão emissor
              <input
                value={form.issuer}
                onChange={(e) => setForm({ ...form, issuer: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Emissão
              <input
                type="date"
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Vencimento
              <input
                required
                type="date"
                value={form.expiry_date}
                onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
              />
            </label>
            <label className="text-sm font-medium">
              Periodicidade
              <input
                value={form.periodicity}
                onChange={(e) => setForm({ ...form, periodicity: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: anual"
              />
            </label>
            <label className="text-sm font-medium lg:col-span-2">
              Arquivo PDF
              <input
                required
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setForm({ ...form, file: e.target.files?.[0] || null })}
                className="mt-2 block w-full rounded-lg border bg-background px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5"
              />
            </label>
            <label className="text-sm font-medium lg:col-span-3">
              Observações
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-2 w-full rounded-lg border bg-background px-3 py-2.5 font-normal"
                placeholder="Ex.: processo de renovação protocolado / uso do solo provisório"
              />
            </label>
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />O cadastro recebe identificação do
              usuário, data/hora e assinatura eletrônica interna.
            </p>
            <Button disabled={busy || !form.file}>
              {busy ? 'Enviando...' : 'Salvar documento'}
            </Button>
          </div>
        </form>
      )}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Vencidos" value={counts.expired} />
        <Stat label="Até 30 dias" value={counts.critical} />
        <Stat label="31–60 dias" value={counts.attention} />
        <Stat label="61–90 dias" value={counts.preventive} />
      </div>
      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="rounded-md border bg-background px-3 py-2.5 text-sm"
        >
          <option value="">Todos os tipos</option>
          <option value="contract">Contratos</option>
          <option value="document">Documentos institucionais</option>
          <option value="supplier_certificate">Certidões de fornecedores</option>
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-md border bg-background px-3 py-2.5 text-sm"
        >
          <option value="">Todas as situações</option>
          {Object.entries(levelLabel).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <div className="rounded-md border bg-muted/30 px-3 py-2.5 text-sm text-muted-foreground">
          {items.length} item(ns)
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Unidade</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Vencimento</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Documento</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum vencimento encontrado.
                  </td>
                </tr>
              ) : (
                items.map((i) => (
                  <tr key={`${i.kind}-${i.id}`} className="border-t">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 rounded-lg bg-muted p-2">
                          <FileText className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0">
                          <p className="break-words font-medium leading-5">{i.name}</p>
                          <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
                            {i.detail}
                            {i.raw.number ? ` • nº ${i.raw.number}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{unitCode(i.unit_id)}</td>
                    <td className="px-4 py-3">
                      {i.kind === 'contract'
                        ? 'Contrato'
                        : i.kind === 'supplier_certificate'
                          ? 'Certidão fornecedor'
                          : 'Institucional'}
                    </td>
                    <td className="px-4 py-3">
                      {i.date ? new Date(`${i.date}T00:00:00`).toLocaleDateString('pt-BR') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone[i.level]}`}
                      >
                        {deadlineLabel(i.days)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {i.kind === 'document' && (i.raw.file_uri || i.raw.file_url) ? (
                        <Button size="sm" variant="outline" onClick={() => view(i)}>
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                          Abrir PDF
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold">{value}</p>
    </div>
  );
}
