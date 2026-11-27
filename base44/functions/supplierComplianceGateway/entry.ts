import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { supplierAccess, scopedActiveSuppliers } from './access.ts';

const nowIso = () => new Date().toISOString();
const digits = (value: any) => String(value || '').replace(/\D/g, '');
const daysUntil = (date: string) => {
  if (!date) return null;
  const value = Date.parse(`${date}T23:59:59Z`);
  return Number.isFinite(value) ? Math.ceil((value - Date.now()) / 86400000) : null;
};
function certificateStatus(row: any) {
  if (!row) return 'missing';
  const days = daysUntil(row.expiry_date);
  if (row.certificate_result === 'positive') return 'irregular';
  if (['unavailable', 'pending'].includes(row.certificate_result)) return 'pending';
  if (days != null && days < 0) return 'expired';
  if (days != null && days <= 30) return 'expiring';
  if (
    ['negative', 'positive_with_negative_effect', 'issued_regular'].includes(row.certificate_result)
  )
    return 'regular';
  return row.regularity_status || 'pending';
}
const requiredTypes = ['municipal_rio_verde', 'state_goias', 'federal', 'labor'];
const hasPermission = (permissions: string[], code: string) =>
  permissions.includes('*') || permissions.includes(code);

async function refreshSupplierSummary(db: any, supplier: any) {
  const certificates = (
    await db.SupplierComplianceCertificate.filter({
      supplier_id: supplier.id,
      status: 'active',
    })
  ).sort(
    (a: any, b: any) =>
      Date.parse(b.issue_date || b.last_checked_at || 0) -
      Date.parse(a.issue_date || a.last_checked_at || 0),
  );
  const latest: any = {};
  for (const row of certificates) {
    const operational = certificateStatus(row);
    if (row.regularity_status !== operational)
      await db.SupplierComplianceCertificate.update(row.id, {
        regularity_status: operational === 'missing' ? 'pending' : operational,
        last_checked_at: nowIso(),
        next_check_at: new Date(Date.now() + 86400000).toISOString(),
      });
    if (!latest[row.certificate_type])
      latest[row.certificate_type] = { ...row, regularity_status: operational };
  }
  const missing = requiredTypes.filter((type) => !latest[type]);
  const statuses = requiredTypes.map((type) => certificateStatus(latest[type]));
  let overall = 'regular';
  if (statuses.includes('irregular')) overall = 'irregular';
  else if (
    missing.length ||
    statuses.some((value) => ['missing', 'expired', 'pending'].includes(value))
  )
    overall = 'pending';
  else if (statuses.includes('expiring')) overall = 'expiring';
  await db.Supplier.update(supplier.id, {
    fiscal_regularity_status: overall,
    fiscal_regularity_checked_at: nowIso(),
    fiscal_regularity_missing: missing,
  });
  return { overall, missing, statuses };
}

function federalConfig() {
  const apiUrl =
    Deno.env.get('SERPRO_CND_API_URL') ||
    'https://apigateway.conectagov.estaleiro.serpro.gov.br/api-cnd/v1/ConsultaCnd/certidao';
  const tokenUrl =
    Deno.env.get('SERPRO_CND_TOKEN_URL') ||
    'https://apigateway.conectagov.estaleiro.serpro.gov.br/oauth2/jwt-token';
  const key = Deno.env.get('SERPRO_CND_CONSUMER_KEY') || '';
  const secret = Deno.env.get('SERPRO_CND_CONSUMER_SECRET') || '';
  const basic = Deno.env.get('SERPRO_CND_BASIC_AUTH') || '';
  const autoRefresh =
    String(Deno.env.get('SERPRO_CND_AUTO_REFRESH') || '').toLowerCase() === 'true';
  return {
    configured: Boolean(apiUrl && tokenUrl && (basic || (key && secret))),
    apiUrl,
    tokenUrl,
    keyConfigured: Boolean(key || basic),
    secretConfigured: Boolean(secret || basic),
    autoRefresh,
  };
}
async function getAccessToken(config: ReturnType<typeof federalConfig>) {
  const authorization =
    Deno.env.get('SERPRO_CND_BASIC_AUTH') ||
    btoa(
      `${Deno.env.get('SERPRO_CND_CONSUMER_KEY') || ''}:${Deno.env.get('SERPRO_CND_CONSUMER_SECRET') || ''}`,
    );
  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
  });
  const raw = await response.json().catch(() => ({}));
  if (!response.ok || !raw?.access_token)
    throw new Error(
      raw?.error_description || raw?.message || 'Não foi possível autenticar na API CND Federal.',
    );
  return raw.access_token;
}
async function queryFederal(
  config: ReturnType<typeof federalConfig>,
  cnpj: string,
  delayedKey = '',
) {
  const token = await getAccessToken(config);
  const body: any = {
    TipoContribuinte: 1,
    ContribuinteConsulta: digits(cnpj),
    CodigoIdentificacao: '9201',
    GerarCertidaoPdf: true,
  };
  if (delayedKey) body.Chave = delayedKey;
  const response = await fetch(config.apiUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const raw = await response.json().catch(() => ({}));
  if (!response.ok && !raw?.Status)
    throw new Error(raw?.Mensagem || raw?.message || 'Falha na consulta da CND Federal.');
  return raw;
}
async function uploadPdf(base44: any, base64: string, cnpj: string, issueDate: string) {
  if (!base64) return { file_uri: '', file_name: '' };
  const bytes = Uint8Array.from(atob(base64.replace(/^data:application\/pdf;base64,/, '')), (c) =>
    c.charCodeAt(0),
  );
  const fileName = `CND-Federal-${digits(cnpj)}-${issueDate || 'certidao'}.pdf`;
  const file = new File([bytes], fileName, { type: 'application/pdf' });
  const result = await base44.integrations.Core.UploadPrivateFile({ file });
  return { file_uri: result.file_uri || '', file_name: fileName };
}
async function persistFederal(base44: any, db: any, supplier: any, raw: any) {
  const status = Number(raw?.Status || 0);
  if (status === 7)
    return { pending: true, delayed_key: raw?.Chave || '', message: raw?.Mensagem || '' };
  if (![1, 2].includes(status) || !raw?.Certidao) {
    const existing = await db.SupplierComplianceCertificate.filter({
      supplier_id: supplier.id,
      certificate_type: 'federal',
      status: 'active',
    });
    const message = raw?.Mensagem || 'Certidão Federal não emitida.';
    const result = status === 4 ? 'positive' : 'unavailable';
    const regularity = status === 4 ? 'irregular' : 'pending';
    const stillValid = existing.find((row: any) =>
      ['regular', 'expiring'].includes(certificateStatus(row)),
    );
    if (result === 'unavailable' && stillValid) {
      await db.SupplierComplianceCertificate.update(stillValid.id, {
        last_checked_at: nowIso(),
        next_check_at: new Date(Date.now() + 86400000).toISOString(),
        notes: [String(stillValid.notes || '').trim(), `Última tentativa de API: ${message}`]
          .filter(Boolean)
          .join(' '),
      });
      await refreshSupplierSummary(db, supplier);
      return {
        regular: true,
        pending_refresh: true,
        status,
        message,
        certificate: { ...stillValid, last_checked_at: nowIso() },
      };
    }
    for (const row of existing)
      await db.SupplierComplianceCertificate.update(row.id, { status: 'superseded' });
    const failure = await db.SupplierComplianceCertificate.create({
      organization_id: supplier.organization_id,
      supplier_id: supplier.id,
      supplier_name: supplier.legal_name,
      cnpj: supplier.cnpj,
      certificate_type: 'federal',
      issuer: 'Receita Federal do Brasil / PGFN',
      jurisdiction: 'Brasil',
      certificate_number: '',
      control_code: '',
      certificate_result: result,
      regularity_status: regularity,
      source_url: 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal',
      verification_method: 'official_api',
      automatic_issue: true,
      last_checked_at: nowIso(),
      next_check_at: new Date(Date.now() + 86400000).toISOString(),
      supersedes_id: existing[0]?.id || '',
      status: 'active',
      raw_snapshot: raw,
      notes: message,
    });
    await refreshSupplierSummary(db, supplier);
    return { regular: false, status, message, certificate: failure };
  }
  const cert = raw.Certidao;
  const issueDate = String(cert.DataEmissao || '').slice(0, 10);
  const expiryDate = String(cert.DataValidade || '').slice(0, 10);
  const uploaded = await uploadPdf(base44, cert.DocumentoPdf || '', supplier.cnpj, issueDate);
  const previous = await db.SupplierComplianceCertificate.filter({
    supplier_id: supplier.id,
    certificate_type: 'federal',
    status: 'active',
  });
  const same = previous.find(
    (row: any) => row.control_code && row.control_code === String(cert.CodigoControle || ''),
  );
  const payload = {
    organization_id: supplier.organization_id,
    supplier_id: supplier.id,
    supplier_name: supplier.legal_name,
    cnpj: supplier.cnpj,
    certificate_type: 'federal',
    issuer: 'Receita Federal do Brasil / PGFN',
    jurisdiction: 'Brasil',
    certificate_number: '',
    control_code: String(cert.CodigoControle || ''),
    certificate_result: 'issued_regular',
    regularity_status:
      daysUntil(expiryDate) != null && Number(daysUntil(expiryDate)) <= 30 ? 'expiring' : 'regular',
    issue_date: issueDate || undefined,
    expiry_date: expiryDate || undefined,
    file_uri: uploaded.file_uri || same?.file_uri || '',
    file_name: uploaded.file_name || same?.file_name || '',
    source_url: 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal',
    verification_method: 'official_api',
    automatic_issue: true,
    last_checked_at: nowIso(),
    next_check_at: new Date(Date.now() + 86400000).toISOString(),
    supersedes_id: same ? same.supersedes_id || '' : previous[0]?.id || '',
    status: 'active',
    raw_snapshot: {
      ...raw,
      Certidao: { ...cert, DocumentoPdf: cert.DocumentoPdf ? '[PDF_BASE64]' : '' },
    },
    notes: `API Federal retornou certidão válida. TipoCertidao oficial: ${String(cert.TipoCertidao ?? 'não informado')}.`,
  };
  let saved;
  if (same) {
    await db.SupplierComplianceCertificate.update(same.id, payload);
    saved = { ...same, ...payload };
  } else {
    for (const row of previous)
      await db.SupplierComplianceCertificate.update(row.id, { status: 'superseded' });
    saved = await db.SupplierComplianceCertificate.create(payload);
  }
  await refreshSupplierSummary(db, supplier);
  return { regular: true, certificate: saved, api_status: status };
}

const certificateMeta: Record<string, any> = {
  municipal_rio_verde: {
    issuer: 'Prefeitura Municipal de Rio Verde',
    jurisdiction: 'Rio Verde/GO',
    source_url: 'https://www.rioverde.go.gov.br/servico/certidoes-cnd/',
    infosimples_slug: 'pref-go/rio-verde/cnd',
  },
  state_goias: {
    issuer: 'Secretaria da Economia do Estado de Goiás',
    jurisdiction: 'Goiás',
    source_url:
      'https://www.go.gov.br/servicos/servico/emitir-certidao-negativa-de-debitos--fazenda-estadual',
    infosimples_slug: 'sefaz/certidao-debitos',
  },
  federal: {
    issuer: 'Receita Federal do Brasil / PGFN',
    jurisdiction: 'Brasil',
    source_url: 'https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal',
    infosimples_slug: 'receita-federal/pgfn',
  },
  labor: {
    issuer: 'Tribunal Superior do Trabalho',
    jurisdiction: 'Brasil',
    source_url: 'https://www.tst.jus.br/certidao1',
    infosimples_slug: 'tribunal/tst/cndt',
  },
};

function infoSimplesConfig() {
  const token = Deno.env.get('INFOSIMPLES_TOKEN') || '';
  const baseUrl =
    Deno.env.get('INFOSIMPLES_API_BASE_URL') || 'https://api.infosimples.com/api/v2/consultas';
  const autoRefresh =
    String(Deno.env.get('INFOSIMPLES_CND_AUTO_REFRESH') || '').toLowerCase() === 'true';
  return {
    configured: Boolean(token && baseUrl),
    token,
    baseUrl: baseUrl.replace(/\/$/, ''),
    autoRefresh,
  };
}

function isoDate(value: any) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : '';
}

function infoData(raw: any) {
  if (Array.isArray(raw?.data)) return raw.data[0] || {};
  if (raw?.data && typeof raw.data === 'object') return raw.data;
  return raw || {};
}

function infoCertificateResult(data: any) {
  const combined = [data?.tipo, data?.situacao, data?.titulo, data?.descricao, data?.mensagem]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (data?.consta === true || /certid[aã]o positiva(?! com efeito)/i.test(combined))
    return 'positive';
  if (/positiva.*efeito.*negativa/i.test(combined)) return 'positive_with_negative_effect';
  if (
    data?.conseguiu_emitir_certidao_negativa === true ||
    data?.consta === false ||
    /certid[aã]o negativa|regularidade|negativa de d[eé]bitos/i.test(combined)
  )
    return 'issued_regular';
  return 'unavailable';
}

async function queryInfoSimples(
  config: ReturnType<typeof infoSimplesConfig>,
  type: string,
  cnpj: string,
) {
  const meta = certificateMeta[type];
  if (!meta?.infosimples_slug) throw new Error('Tipo de certidão sem provedor configurado.');
  const overrideName =
    {
      municipal_rio_verde: 'INFOSIMPLES_RIO_VERDE_CND_PATH',
      state_goias: 'INFOSIMPLES_GOIAS_CND_PATH',
      federal: 'INFOSIMPLES_FEDERAL_CND_PATH',
      labor: 'INFOSIMPLES_CNDT_PATH',
    }[type] || '';
  const endpointPath = (overrideName && Deno.env.get(overrideName)) || meta.infosimples_slug;
  const form = new URLSearchParams({
    token: config.token,
    cnpj: digits(cnpj),
  });
  if (type === 'state_goias') form.set('uf', 'GO');
  if (type === 'federal') form.set('preferencia_emissao', '2via');
  const response = await fetch(`${config.baseUrl}/${endpointPath.replace(/^\//, '')}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: form.toString(),
  });
  const raw = await response.json().catch(() => ({}));
  const code = Number(raw?.code || response.status || 0);
  if (!response.ok || (code && code >= 400))
    throw new Error(
      raw?.code_message ||
        raw?.message ||
        raw?.mensagem ||
        `Falha na consulta automática de ${meta.issuer}.`,
    );
  return raw;
}

async function uploadPdfValue(base44: any, value: any, fileName: string) {
  const raw = String(value || '').trim();
  if (!raw) return { file_uri: '', file_name: '' };
  let bytes: Uint8Array | null = null;
  if (/^https?:\/\//i.test(raw)) {
    const response = await fetch(raw);
    if (response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('pdf') || raw.toLowerCase().includes('.pdf'))
        bytes = new Uint8Array(await response.arrayBuffer());
    }
  } else {
    const base64 = raw.replace(/^data:application\/pdf;base64,/i, '').replace(/\s/g, '');
    if (base64.startsWith('JVBER') || raw.startsWith('data:application/pdf;base64,')) {
      try {
        bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      } catch {
        bytes = null;
      }
    }
  }
  if (!bytes?.length) return { file_uri: '', file_name: '' };
  const file = new File([bytes], fileName, { type: 'application/pdf' });
  const uploaded = await base44.integrations.Core.UploadPrivateFile({ file });
  return { file_uri: uploaded.file_uri || '', file_name: fileName };
}

async function infoPdf(
  base44: any,
  raw: any,
  data: any,
  type: string,
  cnpj: string,
  issueDate: string,
) {
  const candidates = [
    data?.certidao,
    data?.documento,
    data?.pdf,
    data?.arquivo,
    data?.url_pdf,
    ...(Array.isArray(raw?.site_receipts)
      ? raw.site_receipts.flatMap((item: any) => [
          item?.url,
          item?.link,
          item?.content,
          item?.base64,
        ])
      : []),
  ].filter(Boolean);
  const fileName = `CND-${type}-${digits(cnpj)}-${issueDate || 'atual'}.pdf`;
  for (const candidate of candidates) {
    const uploaded = await uploadPdfValue(base44, candidate, fileName);
    if (uploaded.file_uri) return uploaded;
  }
  return { file_uri: '', file_name: '' };
}

async function persistInfoSimples(base44: any, db: any, supplier: any, type: string, raw: any) {
  const meta = certificateMeta[type];
  const data = infoData(raw);
  const result = infoCertificateResult(data);
  const issueDate = isoDate(
    data?.data_emissao || data?.emissao_data || data?.expedicao || data?.consulta_datahora,
  );
  const expiryDate = isoDate(
    data?.data_validade ||
      data?.validade_data ||
      data?.validade ||
      data?.normalizado_validade ||
      data?.validade_prorrogada,
  );
  const number = String(
    data?.numero_certidao || data?.certidao_codigo || data?.numero || '',
  ).trim();
  const control = String(
    data?.chave_identificacao ||
      data?.codigo_verificador ||
      data?.codigo_autenticidade ||
      data?.certidao_codigo ||
      '',
  ).trim();
  const previous = await db.SupplierComplianceCertificate.filter({
    supplier_id: supplier.id,
    certificate_type: type,
    status: 'active',
  });
  const same = previous.find(
    (row: any) =>
      (control && row.control_code === control) ||
      (number && row.certificate_number === number && row.issue_date === issueDate),
  );
  const uploaded = await infoPdf(base44, raw, data, type, supplier.cnpj, issueDate);
  if (result === 'unavailable') {
    const stillValid = previous.find((row: any) =>
      ['regular', 'expiring'].includes(certificateStatus(row)),
    );
    if (stillValid) {
      const message = String(data?.mensagem || raw?.code_message || 'Consulta sem nova certidão.');
      await db.SupplierComplianceCertificate.update(stillValid.id, {
        last_checked_at: nowIso(),
        next_check_at: new Date(Date.now() + 86400000).toISOString(),
        notes: [String(stillValid.notes || '').trim(), `Última tentativa de API: ${message}`]
          .filter(Boolean)
          .join(' '),
      });
      await refreshSupplierSummary(db, supplier);
      return {
        regular: true,
        pending_refresh: true,
        certificate: { ...stillValid, last_checked_at: nowIso() },
        provider: 'infosimples',
        pdf_stored: Boolean(stillValid.file_uri),
      };
    }
  }
  const days = expiryDate ? daysUntil(expiryDate) : null;
  const regularity =
    result === 'positive'
      ? 'irregular'
      : result === 'unavailable'
        ? 'pending'
        : days != null && days < 0
          ? 'expired'
          : days != null && days <= 30
            ? 'expiring'
            : 'regular';
  const payload = {
    organization_id: supplier.organization_id,
    supplier_id: supplier.id,
    supplier_name: supplier.legal_name,
    cnpj: supplier.cnpj,
    certificate_type: type,
    issuer: meta.issuer,
    jurisdiction: meta.jurisdiction,
    certificate_number: number,
    control_code: control,
    certificate_result: result,
    regularity_status: regularity,
    issue_date: issueDate || undefined,
    expiry_date: expiryDate || undefined,
    file_uri: uploaded.file_uri || same?.file_uri || '',
    file_name: uploaded.file_name || same?.file_name || '',
    source_url: meta.source_url,
    verification_method: 'third_party_api',
    automatic_issue: true,
    last_checked_at: nowIso(),
    next_check_at: new Date(Date.now() + 86400000).toISOString(),
    supersedes_id: same ? same.supersedes_id || '' : previous[0]?.id || '',
    status: 'active',
    raw_snapshot: raw,
    notes: [
      'Consulta automatizada via Infosimples sobre fonte pública.',
      String(data?.mensagem || raw?.code_message || '').trim(),
      uploaded.file_uri
        ? 'PDF armazenado automaticamente.'
        : 'A fonte não retornou PDF utilizável nesta consulta.',
    ]
      .filter(Boolean)
      .join(' '),
  };
  let saved;
  if (same) {
    await db.SupplierComplianceCertificate.update(same.id, payload);
    saved = { ...same, ...payload };
  } else {
    for (const row of previous)
      await db.SupplierComplianceCertificate.update(row.id, { status: 'superseded' });
    saved = await db.SupplierComplianceCertificate.create(payload);
  }
  await refreshSupplierSummary(db, supplier);
  return {
    regular: ['negative', 'positive_with_negative_effect', 'issued_regular'].includes(result),
    certificate: saved,
    provider: 'infosimples',
    pdf_stored: Boolean(saved.file_uri),
  };
}

async function refreshCertificateByType(
  base44: any,
  db: any,
  supplier: any,
  type: string,
  federal: ReturnType<typeof federalConfig>,
  info: ReturnType<typeof infoSimplesConfig>,
) {
  if (!requiredTypes.includes(type)) throw new Error('Tipo de certidão inválido.');
  if (!/^\d{14}$/.test(digits(supplier.cnpj)))
    throw new Error('Fornecedor sem CNPJ numérico válido para consulta de certidão.');
  if (type === 'federal' && federal.configured) {
    const raw = await queryFederal(federal, supplier.cnpj);
    return { ...(await persistFederal(base44, db, supplier, raw)), provider: 'serpro_oficial' };
  }
  if (!info.configured)
    throw new Error(
      type === 'federal'
        ? 'API Federal oficial sem credenciais e integração alternativa sem token configurado.'
        : 'Integração automática preparada, mas o token da Infosimples ainda não foi configurado.',
    );
  const raw = await queryInfoSimples(info, type, supplier.cnpj);
  return persistInfoSimples(base44, db, supplier, type, raw);
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  try {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const action = body?.action || '';
    const db = base44.asServiceRole.entities;
    const { permissions, scope } = await supplierAccess(db, user);
    const config = federalConfig();
    const infoConfig = infoSimplesConfig();

    if (action === 'status')
      return Response.json({
        federal: {
          configured: config.configured,
          automatic_refresh: config.autoRefresh,
          api_url_configured: Boolean(config.apiUrl),
          token_url_configured: Boolean(config.tokenUrl),
          credentials_configured: config.keyConfigured && config.secretConfigured,
          required_secrets: ['SERPRO_CND_CONSUMER_KEY', 'SERPRO_CND_CONSUMER_SECRET'],
          optional_overrides: ['SERPRO_CND_API_URL', 'SERPRO_CND_TOKEN_URL'],
        },
        infosimples: {
          configured: infoConfig.configured,
          automatic_refresh: infoConfig.autoRefresh,
          base_url_configured: Boolean(infoConfig.baseUrl),
          token_configured: Boolean(infoConfig.token),
          required_secrets: ['INFOSIMPLES_TOKEN'],
          optional_overrides: [
            'INFOSIMPLES_API_BASE_URL',
            'INFOSIMPLES_RIO_VERDE_CND_PATH',
            'INFOSIMPLES_GOIAS_CND_PATH',
            'INFOSIMPLES_FEDERAL_CND_PATH',
            'INFOSIMPLES_CNDT_PATH',
          ],
        },
        providers: {
          municipal_rio_verde: {
            automatic: infoConfig.configured,
            provider: 'infosimples',
            official_api: false,
            fallback: 'official_portal',
          },
          state_goias: {
            automatic: infoConfig.configured,
            provider: 'infosimples',
            official_api: false,
            fallback: 'official_portal',
          },
          federal: {
            automatic: config.configured || infoConfig.configured,
            provider: config.configured ? 'serpro_oficial' : 'infosimples',
            official_api: config.configured,
            fallback: 'official_portal',
          },
          labor: {
            automatic: infoConfig.configured,
            provider: 'infosimples',
            official_api: false,
            fallback: 'official_portal',
          },
        },
        assisted: {
          municipal_rio_verde: true,
          state_goias: true,
          federal: true,
          labor: true,
        },
      });

    if (action === 'refresh_federal') {
      if (!hasPermission(permissions, 'supplier.manage'))
        return Response.json({ error: 'Sem permissão para atualizar certidões.' }, { status: 403 });
      const supplier = (
        await db.Supplier.filter({ id: body.supplierId, status: 'active', ...scope })
      )[0];
      if (!supplier) return Response.json({ error: 'Fornecedor não localizado.' }, { status: 404 });
      const result = await refreshCertificateByType(
        base44,
        db,
        supplier,
        'federal',
        config,
        infoConfig,
      );
      return Response.json({ ok: true, ...result });
    }

    if (action === 'refresh_certificate') {
      if (!hasPermission(permissions, 'supplier.manage'))
        return Response.json({ error: 'Sem permissão para atualizar certidões.' }, { status: 403 });
      const type = String(body.certificateType || '');
      if (!requiredTypes.includes(type))
        return Response.json({ error: 'Tipo de certidão inválido.' }, { status: 400 });
      const supplier = (
        await db.Supplier.filter({ id: body.supplierId, status: 'active', ...scope })
      )[0];
      if (!supplier) return Response.json({ error: 'Fornecedor não localizado.' }, { status: 404 });
      const result = await refreshCertificateByType(base44, db, supplier, type, config, infoConfig);
      return Response.json({ ok: true, type, ...result });
    }

    if (action === 'daily_status') {
      if (!hasPermission(permissions, 'supplier.manage'))
        return Response.json({ error: 'Sem permissão para atualizar certidões.' }, { status: 403 });
      const suppliers = await scopedActiveSuppliers(db, scope);
      const report = {
        suppliers: suppliers.length,
        summaries: 0,
        federal_refreshed: 0,
        automatic_refreshed: 0,
        refreshed_by_type: Object.fromEntries(requiredTypes.map((type) => [type, 0])),
        errors: [] as any[],
      };
      for (const supplier of suppliers) {
        try {
          let summary = await refreshSupplierSummary(db, supplier);
          report.summaries += 1;
          const federal = (
            await db.SupplierComplianceCertificate.filter({
              supplier_id: supplier.id,
              certificate_type: 'federal',
              status: 'active',
            })
          )[0];
          const federalDays = federal?.expiry_date ? daysUntil(federal.expiry_date) : null;
          if (
            config.configured &&
            config.autoRefresh &&
            /^\d{14}$/.test(digits(supplier.cnpj)) &&
            (!federal || federalDays == null || federalDays <= 30)
          ) {
            const raw = await queryFederal(config, supplier.cnpj);
            await persistFederal(base44, db, supplier, raw);
            report.federal_refreshed += 1;
            report.automatic_refreshed += 1;
            report.refreshed_by_type.federal += 1;
          }
          if (
            infoConfig.configured &&
            infoConfig.autoRefresh &&
            /^\d{14}$/.test(digits(supplier.cnpj))
          ) {
            for (const type of requiredTypes) {
              if (type === 'federal' && config.configured && config.autoRefresh) continue;
              const latest = (
                await db.SupplierComplianceCertificate.filter({
                  supplier_id: supplier.id,
                  certificate_type: type,
                  status: 'active',
                })
              )[0];
              const remaining = latest?.expiry_date ? daysUntil(latest.expiry_date) : null;
              if (latest && remaining != null && remaining > 30) continue;
              try {
                await refreshCertificateByType(base44, db, supplier, type, config, infoConfig);
                report.automatic_refreshed += 1;
                report.refreshed_by_type[type] += 1;
              } catch (error) {
                report.errors.push({
                  supplier_id: supplier.id,
                  type,
                  error: error?.message || 'Falha na atualização automática da certidão.',
                });
              }
            }
          }
          summary = await refreshSupplierSummary(db, supplier);
          if (summary.overall === 'pending' && summary.missing.length)
            report.errors.push({
              supplier_id: supplier.id,
              type: 'missing_certificates',
              missing: summary.missing,
            });
        } catch (error) {
          report.errors.push({
            supplier_id: supplier.id,
            error: error?.message || 'Falha ao atualizar regularidade.',
          });
        }
      }
      return Response.json({ ok: true, report, checked_at: nowIso() });
    }

    return Response.json({ error: 'Ação de regularidade fiscal inválida.' }, { status: 400 });
  } catch (error) {
    console.error('supplierComplianceGateway', error);
    return Response.json(
      { error: error?.message || 'Falha na regularidade fiscal de fornecedores.' },
      { status: Number(error?.status || 500) },
    );
  }
});
