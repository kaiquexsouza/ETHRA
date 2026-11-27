import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';
import { createActionSignature } from '@/lib/signedActions';

export function normalizeCnpj(value = '') {
  return String(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 14);
}

export function formatCnpj(value = '') {
  const cnpj = normalizeCnpj(value);
  if (cnpj.length !== 14) return value || '';
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
}

export function isValidCnpj(value = '') {
  const cnpj = normalizeCnpj(value);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const charValue = (char) => char.charCodeAt(0) - 48;
  const digit = (base, weights) => {
    const sum = base
      .split('')
      .reduce((acc, char, index) => acc + charValue(char) * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const d1 = digit(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digit(cnpj.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj.endsWith(`${d1}${d2}`);
}

const normalizeRegistryDate = (value) => {
  const text = String(value || '').trim();
  if (!text) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})T/);
  return iso?.[1] || undefined;
};

const publicAddress = ({
  street = '',
  number = '',
  complement = '',
  district = '',
  city = '',
  state = '',
  zip = '',
}) => ({
  street: String(street || ''),
  number: String(number || ''),
  complement: String(complement || ''),
  district: String(district || ''),
  city: String(city || ''),
  state: String(state || ''),
  zip_code: String(zip || '').replace(/\D/g, ''),
  address: [
    street,
    number,
    complement,
    district,
    city && state ? `${city}/${state}` : city || state,
    zip,
  ]
    .filter(Boolean)
    .join(', '),
});

const mapBrasilApiRegistry = (raw, normalized) => ({
  configured: true,
  provider: 'brasilapi',
  provider_label: 'BrasilAPI — contingência pública',
  source_kind: 'public_fallback',
  environment: 'public',
  queried_at: new Date().toISOString(),
  cnpj: normalizeCnpj(raw?.cnpj || normalized),
  legal_name: raw?.razao_social || '',
  trade_name: raw?.nome_fantasia || '',
  registration_status: raw?.descricao_situacao_cadastral || String(raw?.situacao_cadastral || ''),
  registration_status_code: String(raw?.situacao_cadastral || ''),
  registration_status_date: normalizeRegistryDate(raw?.data_situacao_cadastral),
  opening_date: normalizeRegistryDate(raw?.data_inicio_atividade),
  legal_nature_code: String(raw?.codigo_natureza_juridica || ''),
  legal_nature_description: raw?.natureza_juridica || '',
  main_cnae_code: String(raw?.cnae_fiscal || ''),
  main_cnae_description: raw?.cnae_fiscal_descricao || '',
  secondary_cnaes: Array.isArray(raw?.cnaes_secundarios) ? raw.cnaes_secundarios : [],
  establishment_type: raw?.descricao_identificador_matriz_filial || '',
  email: raw?.email || '',
  phone: raw?.ddd_telefone_1 || raw?.ddd_telefone_2 || '',
  ...publicAddress({
    street: [raw?.descricao_tipo_de_logradouro, raw?.logradouro].filter(Boolean).join(' '),
    number: raw?.numero,
    complement: raw?.complemento,
    district: raw?.bairro,
    city: raw?.municipio,
    state: raw?.uf,
    zip: raw?.cep,
  }),
  raw,
});

async function lookupBrasilApiDirect(normalized) {
  if (!/^\d{14}$/.test(normalized))
    throw new Error('A fonte pública de contingência aceita apenas CNPJ numérico de 14 dígitos.');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${normalized}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const raw = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(
        response.status === 404
          ? 'CNPJ não localizado na base pública.'
          : 'Consulta pública indisponível no momento.',
      );
    const data = mapBrasilApiRegistry(raw, normalized);
    if (!data.legal_name) throw new Error('A base pública não retornou a razão social deste CNPJ.');
    return data;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function getOfficialCnpjStatus() {
  try {
    const response = await ethraRuntime.functions.invoke('cnpjLookup', { action: 'status' });
    const data = response?.data || response;
    if (data?.configured !== false) return data;
  } catch {
    /* Em preview/deploy sem função ativa, a BrasilAPI pode ser usada diretamente no navegador. */
  }
  return {
    configured: true,
    provider: 'brasilapi',
    provider_label: 'BrasilAPI — contingência pública',
    official_configured: false,
    free_provider_available: true,
    direct_fallback: true,
    environment: 'public',
  };
}

export async function lookupOfficialCnpj(cnpj) {
  const normalized = normalizeCnpj(cnpj);
  if (!isValidCnpj(normalized)) throw new Error('Informe um CNPJ válido com 14 dígitos.');
  let backendError = null;
  try {
    const response = await ethraRuntime.functions.invoke('cnpjLookup', { cnpj: normalized });
    const data = response?.data || response;
    if (data?.legal_name) return data;
    backendError = new Error(
      data?.error || data?.message || 'A consulta pelo backend não retornou dados cadastrais.',
    );
  } catch (error) {
    backendError = error;
  }
  try {
    return await lookupBrasilApiDirect(normalized);
  } catch (publicError) {
    const message =
      publicError?.message ||
      backendError?.data?.error ||
      backendError?.message ||
      'Não foi possível consultar o CNPJ agora.';
    throw new Error(message);
  }
}

export async function loadSupplierWorkspace() {
  const [suppliers, links, units] = await Promise.all([
    ethraData.Supplier.list(),
    ethraData.SupplierLink.list(),
    ethraData.Unit.filter({ status: 'active' }),
  ]);
  return { suppliers, links, units };
}

export async function loadSupplierDetail(supplierId) {
  const [suppliers, links] = await Promise.all([
    ethraData.Supplier.filter({ id: supplierId }),
    ethraData.SupplierLink.filter({ supplier_id: supplierId }),
  ]);
  return {
    supplier: suppliers[0] || null,
    links: [...links].sort((a, b) => Date.parse(b.linked_at) - Date.parse(a.linked_at)),
  };
}

export async function findSupplierByCnpj({ organizationId, cnpj }) {
  const normalized = normalizeCnpj(cnpj);
  if (!normalized) return null;
  const suppliers = await ethraData.Supplier.filter({
    organization_id: organizationId,
    cnpj: normalized,
  });
  if (suppliers[0]) return suppliers[0];
  const all = await ethraData.Supplier.filter({ organization_id: organizationId });
  return all.find((s) => normalizeCnpj(s.cnpj) === normalized) || null;
}

export async function saveSupplierRecord({ organizationId, form, user }) {
  const cnpj = normalizeCnpj(form.cnpj);
  if (!isValidCnpj(cnpj)) throw new Error('Informe um CNPJ válido.');
  if (!organizationId)
    throw new Error('Não foi possível identificar a organização ativa para este cadastro.');
  const existing = await findSupplierByCnpj({ organizationId, cnpj });
  let sourceForm = form;
  if (form.registry_lookup_status !== 'verified') {
    try {
      const registry = await lookupOfficialCnpj(cnpj);
      sourceForm = {
        ...form,
        ...supplierPayloadFromRegistry(registry, user, organizationId, form),
        business_scopes: form.business_scopes || [],
      };
    } catch {
      /* Cadastro manual continua disponível quando a consulta externa falhar. */
    }
  }
  if (!String(sourceForm.legal_name || '').trim()) throw new Error('Informe a razão social.');
  const payload = {
    ...sourceForm,
    organization_id: organizationId,
    cnpj,
    legal_name: String(sourceForm.legal_name).trim(),
    trade_name: String(sourceForm.trade_name || '').trim(),
    business_scopes: sourceForm.business_scopes || [],
    last_updated_by_id: user.id,
    last_updated_by_name: user.full_name || user.email,
    status: 'active',
  };
  if (!existing)
    throw new Error(
      'Novos fornecedores devem nascer de uma Compra ou Contratação. Inicie pelo Protocolo e vincule o fornecedor dentro do processo.',
    );
  const mergedScopes = [
    ...new Set([...(existing.business_scopes || []), ...(payload.business_scopes || [])]),
  ];
  await ethraData.Supplier.update(existing.id, {
    ...payload,
    business_scopes: mergedScopes,
  });
  const saved = { ...existing, ...payload, business_scopes: mergedScopes };
  await createActionSignature({
    organizationId,
    entityType: 'supplier',
    entityId: saved.id,
    actionType: existing ? 'supplier_updated' : 'supplier_created',
    actionLabel: existing ? 'Atualização de fornecedor' : 'Cadastro de fornecedor',
    user,
    snapshot: {
      supplier_id: saved.id,
      cnpj: saved.cnpj,
      legal_name: saved.legal_name,
      business_scopes: saved.business_scopes,
      registry_source: saved.registry_source,
      registry_lookup_status: saved.registry_lookup_status,
    },
  });
  return { supplier: saved, updated: Boolean(existing) };
}

export async function refreshSupplierRegistry({ supplier, user }) {
  const data = await lookupOfficialCnpj(supplier.cnpj);
  const payload = supplierPayloadFromRegistry(data, user, supplier.organization_id, supplier);
  await ethraData.Supplier.update(supplier.id, payload);
  await createActionSignature({
    organizationId: supplier.organization_id,
    entityType: 'supplier',
    entityId: supplier.id,
    actionType: 'supplier_registry_refreshed',
    actionLabel: 'Atualização cadastral via fonte de CNPJ',
    user,
    snapshot: {
      cnpj: supplier.cnpj,
      legal_name: payload.legal_name,
      registration_status: payload.registration_status,
      registry_verified_at: payload.registry_verified_at,
      registry_source: payload.registry_source,
    },
  });
  return { ...supplier, ...payload };
}

export async function ensureSupplierFromWinner({
  process,
  user,
  quotation,
  moduleType,
  quotationMapId = '',
}) {
  const cnpj = normalizeCnpj(quotation?.supplier_cnpj || '');
  if (!quotation?.supplier_name?.trim())
    throw new Error('O fornecedor vencedor precisa ter razão social informada.');
  if (!isValidCnpj(cnpj)) throw new Error('O fornecedor vencedor precisa ter um CNPJ válido.');
  let supplier = quotation.supplier_id
    ? (await ethraData.Supplier.filter({ id: quotation.supplier_id }))[0] || null
    : null;
  if (!supplier)
    supplier = await findSupplierByCnpj({ organizationId: process.organization_id, cnpj });
  const scope = moduleType === 'contracting' ? 'contracting' : 'purchase';
  let registryData = null;
  try {
    registryData = await lookupOfficialCnpj(cnpj);
  } catch {
    /* A indisponibilidade da consulta cadastral não bloqueia a decisão do processo. */
  }
  if (!supplier) {
    const basePayload = {
      organization_id: process.organization_id,
      cnpj,
      legal_name: quotation.supplier_name.trim(),
      trade_name: '',
      business_scopes: [scope],
      registry_source: 'manual',
      registry_lookup_status: 'pending',
      created_from_process_id: process.id,
      created_from_module: scope,
      last_updated_by_id: user.id,
      last_updated_by_name: user.full_name || user.email,
      status: 'active',
    };
    const enriched = registryData
      ? supplierPayloadFromRegistry(registryData, user, process.organization_id, basePayload)
      : basePayload;
    supplier = await ethraData.Supplier.create({
      ...enriched,
      business_scopes: [scope],
      created_from_process_id: process.id,
      created_from_module: scope,
    });
  } else {
    const scopes = [...new Set([...(supplier.business_scopes || []), scope])];
    const update = registryData
      ? supplierPayloadFromRegistry(registryData, user, process.organization_id, {
          ...supplier,
          business_scopes: scopes,
        })
      : {
          business_scopes: scopes,
          legal_name: supplier.legal_name || quotation.supplier_name.trim(),
          cnpj,
          last_updated_by_id: user.id,
          last_updated_by_name: user.full_name || user.email,
          status: 'active',
        };
    await ethraData.Supplier.update(supplier.id, {
      ...update,
      business_scopes: scopes,
    });
    supplier = { ...supplier, ...update, business_scopes: scopes };
  }

  const relationQuery = {
    supplier_id: supplier.id,
    process_id: process.id,
    relation_type: 'winner',
  };
  const existingLinks = await ethraData.SupplierLink.filter(relationQuery);
  if (!existingLinks.length) {
    await ethraData.SupplierLink.create({
      organization_id: process.organization_id,
      unit_id: process.unit_id,
      supplier_id: supplier.id,
      process_id: process.id,
      process_type: scope,
      relation_type: 'winner',
      quotation_id: quotation.id,
      quotation_map_id: quotationMapId,
      reference_number: process.protocol_number,
      reference_subject: process.subject,
      reference_value: Number(quotation.total_value || 0),
      linked_by_id: user.id,
      linked_by_name: user.full_name || user.email,
      linked_at: new Date().toISOString(),
      status: 'active',
    });
  }

  return supplier;
}

export async function linkContractedSupplier({ contract, process, user, supplierId }) {
  const existing = await ethraData.SupplierLink.filter({
    supplier_id: supplierId,
    contract_id: contract.id,
    relation_type: 'contracted',
  });
  if (existing.length) return existing[0];
  return ethraData.SupplierLink.create({
    organization_id: contract.organization_id,
    unit_id: contract.unit_id,
    supplier_id: supplierId,
    process_id: process?.id || contract.process_id || '',
    process_type: 'contracting',
    relation_type: 'contracted',
    contract_id: contract.id,
    reference_number: contract.contract_number,
    reference_subject: contract.subject,
    reference_value: Number(contract.current_value || 0),
    linked_by_id: user.id,
    linked_by_name: user.full_name || user.email,
    linked_at: new Date().toISOString(),
    status: 'active',
  });
}

export function supplierPayloadFromRegistry(data, user, organizationId, existing = {}) {
  const scopes = existing.business_scopes || [];
  return {
    organization_id: organizationId,
    cnpj: normalizeCnpj(data.cnpj),
    legal_name: data.legal_name || existing.legal_name || '',
    trade_name: data.trade_name || '',
    email: data.email || existing.email || '',
    phone: data.phone || existing.phone || '',
    address: data.address || '',
    street: data.street || '',
    number: data.number || '',
    complement: data.complement || '',
    district: data.district || '',
    city: data.city || '',
    state: data.state || '',
    zip_code: data.zip_code || '',
    business_scopes: scopes,
    registration_status: data.registration_status || '',
    registration_status_code: data.registration_status_code || '',
    registration_status_date: data.registration_status_date || undefined,
    opening_date: data.opening_date || undefined,
    legal_nature_code: data.legal_nature_code || '',
    legal_nature_description: data.legal_nature_description || '',
    main_cnae_code: data.main_cnae_code || '',
    main_cnae_description: data.main_cnae_description || '',
    secondary_cnaes: data.secondary_cnaes || [],
    establishment_type: data.establishment_type || '',
    registry_source: ['receita_serpro', 'cnpj_ws', 'brasilapi'].includes(data.provider)
      ? data.provider
      : 'manual',
    registry_verified_at: new Date().toISOString(),
    registry_lookup_status: 'verified',
    registry_raw_snapshot: data.raw || {},
    last_updated_by_id: user?.id || '',
    last_updated_by_name: user?.full_name || user?.email || '',
    status: existing.status || 'active',
  };
}
