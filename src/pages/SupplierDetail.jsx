import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  FileSignature,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import BackButton from '@/components/common/BackButton';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import {
  formatCnpj,
  loadSupplierDetail,
  refreshSupplierRegistry,
} from '@/modules/suppliers/services/supplierService';
import {
  SUPPLIER_REGISTRY_STATUS_LABELS,
  SUPPLIER_RELATION_LABELS,
  SUPPLIER_SCOPE_LABELS,
} from '@/modules/suppliers/config/supplierConfig';

const money = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function SupplierDetail() {
  const { id } = useParams();
  const { user, effectiveIsAdmin, hasPermission } = useAuth();
  const canManage = Boolean(effectiveIsAdmin || hasPermission('supplier.manage'));
  const [supplier, setSupplier] = useState(null),
    [links, setLinks] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const load = () =>
    loadSupplierDetail(id).then(({ supplier, links }) => {
      setSupplier(supplier);
      setLinks(links);
    });
  useEffect(() => {
    load().catch(() => setError('Não foi possível carregar o fornecedor.'));
  }, [id]);
  const purchaseLinks = useMemo(() => links.filter((l) => l.process_type === 'purchase'), [links]);
  const contractLinks = useMemo(
    () => links.filter((l) => l.process_type === 'contracting'),
    [links],
  );

  const refreshRegistry = async () => {
    if (!supplier || !canManage) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await refreshSupplierRegistry({ supplier, user });
      setNotice('Dados cadastrais atualizados pela consulta de CNPJ.');
      await load();
    } catch (err) {
      setError(err.message || 'Não foi possível atualizar os dados cadastrais.');
    } finally {
      setBusy(false);
    }
  };

  if (!supplier)
    return <div className="p-8 text-sm text-muted-foreground">Carregando fornecedor...</div>;
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Cadastro único de fornecedores"
        title={supplier.legal_name}
        description={`${formatCnpj(supplier.cnpj)}${supplier.trade_name ? ` • ${supplier.trade_name}` : ''}`}
        action={
          <div className="flex flex-wrap gap-2">
            <BackButton fallback="/fornecedores" />
            <Button variant="outline" asChild>
              <Link to={`/regularidade?fornecedor=${supplier.id}`}>
                <ShieldCheck className="mr-2 h-4 w-4" />
                Regularidade fiscal
              </Link>
            </Button>
            {canManage && (
              <Button variant="outline" disabled={busy} onClick={refreshRegistry}>
                <RefreshCw className={`mr-2 h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                Atualizar Receita
              </Button>
            )}
          </div>
        }
      />
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
          {notice}
        </div>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Metric icon={ShoppingCart} label="Compras vinculadas" value={purchaseLinks.length} />
        <Metric
          icon={FileSignature}
          label="Contratações / contratos"
          value={contractLinks.length}
        />
        <Metric
          icon={Database}
          label="Situação cadastral"
          value={supplier.registration_status || 'Não consultada'}
        />
        <Metric
          icon={Building2}
          label="Abrangência"
          value={
            (supplier.business_scopes || []).map((s) => SUPPLIER_SCOPE_LABELS[s]).join(' + ') ||
            'Não definida'
          }
        />
        <Metric
          icon={ShieldCheck}
          label="Regularidade fiscal"
          value={
            {
              regular: 'Regular',
              expiring: 'A vencer',
              irregular: 'Irregular',
              pending: 'Pendente',
            }[supplier.fiscal_regularity_status] || 'Pendente'
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[.85fr_1.15fr]">
        <section className="space-y-6">
          <div className="rounded-xl border bg-card p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
                  Receita Federal / SERPRO
                </p>
                <h2 className="mt-1 font-heading text-lg font-semibold">Dados cadastrais</h2>
              </div>
              <StatusBadge
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${supplier.registry_lookup_status === 'verified' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}
              >
                {supplier.registry_lookup_status === 'verified' ? (
                  <>
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                    Verificado
                  </>
                ) : (
                  SUPPLIER_REGISTRY_STATUS_LABELS[supplier.registry_lookup_status] || 'Pendente'
                )}
              </StatusBadge>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Info label="Razão social" value={supplier.legal_name} />
              <Info label="Nome fantasia" value={supplier.trade_name} />
              <Info label="CNPJ" value={formatCnpj(supplier.cnpj)} />
              <Info label="Situação cadastral" value={supplier.registration_status} />
              <Info label="Data de abertura" value={formatDate(supplier.opening_date)} />
              <Info
                label="Natureza jurídica"
                value={[supplier.legal_nature_code, supplier.legal_nature_description]
                  .filter(Boolean)
                  .join(' — ')}
              />
              <Info
                label="CNAE principal"
                value={[supplier.main_cnae_code, supplier.main_cnae_description]
                  .filter(Boolean)
                  .join(' — ')}
              />
              <Info label="Tipo de estabelecimento" value={supplier.establishment_type} />
              <Info label="Telefone" value={supplier.phone} />
              <Info label="E-mail" value={supplier.email} />
              <div className="sm:col-span-2">
                <Info label="Endereço" value={supplier.address} />
              </div>
            </div>
            {supplier.registry_verified_at && (
              <p className="mt-5 border-t pt-3 text-xs text-muted-foreground">
                Última consulta oficial:{' '}
                {new Date(supplier.registry_verified_at).toLocaleString('pt-BR')}.
              </p>
            )}
          </div>

          <div className="rounded-xl border bg-card p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
              Informações internas
            </p>
            <h2 className="mt-1 font-heading text-lg font-semibold">Classificação ETHRA</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Info label="Categoria" value={supplier.category} />
              <Info label="Serviço / fornecimento" value={supplier.service_type} />
              <Info label="Representante / contato" value={supplier.representative_name} />
              <Info label="Conselho profissional" value={supplier.professional_council} />
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Módulos
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(supplier.business_scopes || []).map((s) => (
                    <span
                      key={s}
                      className="rounded-full border bg-muted/30 px-2.5 py-1 text-xs font-semibold"
                    >
                      {SUPPLIER_SCOPE_LABELS[s] || s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-muted-foreground">
            Rastreabilidade comercial
          </p>
          <h2 className="mt-1 font-heading text-lg font-semibold">Histórico de vínculos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Compras vencidas, processos de contratação e contratos firmados permanecem ligados ao
            mesmo cadastro de fornecedor.
          </p>
          <div className="mt-5 space-y-3">
            {links.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Nenhum processo vinculado ainda.
              </div>
            ) : (
              links.map((link) => <LinkCard key={link.id} link={link} />)
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <Icon className="h-4 w-4 text-primary" />
      <p className="mt-3 text-xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
function Info({ label, value }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium">{value || '—'}</p>
    </div>
  );
}
function LinkCard({ link }) {
  const isPurchase = link.process_type === 'purchase';
  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isPurchase ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'}`}
            >
              {isPurchase ? 'COMPRA' : 'CONTRATO'}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">
              {SUPPLIER_RELATION_LABELS[link.relation_type] || link.relation_type}
            </span>
          </div>
          <p className="mt-2 font-semibold">{link.reference_number || 'Processo vinculado'}</p>
          <p className="mt-1 text-sm text-muted-foreground">{link.reference_subject || '—'}</p>
          <p className="mt-2 text-sm">
            Valor de referência: <strong>{money(link.reference_value)}</strong>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Vinculado por {link.linked_by_name || 'sistema'} em{' '}
            {link.linked_at ? new Date(link.linked_at).toLocaleString('pt-BR') : '—'}
          </p>
        </div>
        {link.process_id && (
          <Button size="sm" variant="outline" asChild>
            <Link to={`/protocolos/${link.process_id}`}>Abrir processo</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
function formatDate(v) {
  return v ? new Date(`${v}T00:00:00`).toLocaleDateString('pt-BR') : '—';
}
