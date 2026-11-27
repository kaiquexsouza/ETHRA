import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';

const normalizeCnpj = (value = '') =>
  String(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 14);
const onlyDigits = (value = '') => String(value).replace(/\D/g, '');
const normalizeDate = (value: any) => {
  const text = String(value || '').trim();
  if (!text) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})T/);
  return iso?.[1] || undefined;
};
const registryStatusLabel = (value: any) => {
  if (typeof value === 'string') {
    const map: Record<string, string> = {
      '1': 'NULA',
      '2': 'ATIVA',
      '3': 'SUSPENSA',
      '4': 'INAPTA',
      '8': 'BAIXADA',
    };
    return map[value] || value;
  }
  const code = String(value?.codigo || '');
  const labels: Record<string, string> = {
    '1': 'NULA',
    '2': 'ATIVA',
    '3': 'SUSPENSA',
    '4': 'INAPTA',
    '8': 'BAIXADA',
  };
  return value?.descricao || value?.texto || labels[code] || code;
};
const fetchJson = async (url: string, init: RequestInit = {}, timeout = 15000) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  const text = await response.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  return { response, data, text };
};

function addressResult({
  street = '',
  number = '',
  complement = '',
  district = '',
  city = '',
  state = '',
  zip = '',
}: any) {
  return {
    street: String(street || ''),
    number: String(number || ''),
    complement: String(complement || ''),
    district: String(district || ''),
    city: String(city || ''),
    state: String(state || ''),
    zip_code: onlyDigits(zip),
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
  };
}

function joinSerproAddress(raw: any) {
  const address = raw?.endereco || raw?.enderecoEstabelecimento || {};
  return addressResult({
    street: address?.logradouro || address?.nomeLogradouro || raw?.logradouro || '',
    number: address?.numero || raw?.numero || '',
    complement: address?.complemento || raw?.complemento || '',
    district: address?.bairro || raw?.bairro || '',
    city:
      address?.municipio?.descricao ||
      address?.municipio ||
      raw?.municipio?.descricao ||
      raw?.municipio ||
      '',
    state: address?.uf || raw?.uf || '',
    zip: address?.cep || raw?.cep || '',
  });
}

function firstSerproPhone(raw: any) {
  const phones = raw?.telefones || raw?.telefone || [];
  if (Array.isArray(phones)) {
    const p = phones[0];
    if (!p) return '';
    return [p.ddd || p.codigoDdd || '', p.numero || p.telefone || p]
      .filter(Boolean)
      .join(' ')
      .trim();
  }
  return String(phones || '');
}

async function lookupSerpro(
  ni: string,
  consumerKey: string,
  consumerSecret: string,
  environment: string,
) {
  const tokenUrl =
    Deno.env.get('SERPRO_CNPJ_TOKEN_URL') || 'https://gateway.apiserpro.serpro.gov.br/token';
  const {
    response: tokenResponse,
    data: tokenData,
    text: tokenText,
  } = await fetchJson(
    tokenUrl,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${consumerKey}:${consumerSecret}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    },
    12000,
  );
  if (!tokenResponse.ok || !tokenData?.access_token) {
    console.error('SERPRO token error', tokenResponse.status, tokenText.slice(0, 500));
    throw new Error('Não foi possível autenticar na API oficial Consulta CNPJ do SERPRO.');
  }
  const defaultBase =
    environment === 'trial'
      ? 'https://gateway.apiserpro.serpro.gov.br/consulta-cnpj-df-trial/v2'
      : 'https://gateway.apiserpro.serpro.gov.br/consulta-cnpj-df/v2';
  const baseUrl = (Deno.env.get('SERPRO_CNPJ_BASE_URL') || defaultBase).replace(/\/$/, '');
  const {
    response,
    data: raw,
    text,
  } = await fetchJson(`${baseUrl}/basica/${ni}`, {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/json',
      'x-request-tag': 'ETHRA-CNPJ',
    },
  });
  if (!response.ok && response.status !== 206) {
    console.error('SERPRO CNPJ error', response.status, text.slice(0, 1000));
    const err: any = new Error(
      response.status === 404
        ? 'CNPJ não localizado na base oficial.'
        : 'Falha ao consultar CNPJ no SERPRO.',
    );
    err.status = response.status;
    throw err;
  }
  const payload = raw?.empresa || raw?.estabelecimento || raw;
  const status = payload?.situacaoCadastral || raw?.situacaoCadastral || {};
  const legalNature = payload?.naturezaJuridica || raw?.naturezaJuridica || {};
  const mainCnae =
    payload?.cnaePrincipal || payload?.atividadePrincipal || raw?.cnaePrincipal || {};
  const secondary =
    payload?.cnaeSecundarias || payload?.atividadesSecundarias || raw?.cnaeSecundarias || [];
  return {
    configured: true,
    provider: 'receita_serpro',
    provider_label: 'Receita Federal / SERPRO',
    source_kind: 'official',
    environment,
    queried_at: new Date().toISOString(),
    cnpj: normalizeCnpj(payload?.ni || raw?.ni || ni),
    legal_name: payload?.nomeEmpresarial || payload?.razaoSocial || raw?.nomeEmpresarial || '',
    trade_name: payload?.nomeFantasia || raw?.nomeFantasia || '',
    registration_status: registryStatusLabel(status),
    registration_status_code: String(status?.codigo || ''),
    registration_status_date: normalizeDate(status?.data),
    opening_date: normalizeDate(
      payload?.dataAbertura || payload?.dataInicioAtividade || raw?.dataAbertura,
    ),
    legal_nature_code: String(legalNature?.codigo || ''),
    legal_nature_description: legalNature?.descricao || '',
    main_cnae_code: String(mainCnae?.codigo || ''),
    main_cnae_description: mainCnae?.descricao || '',
    secondary_cnaes: Array.isArray(secondary) ? secondary : [],
    establishment_type: payload?.tipoEstabelecimento || raw?.tipoEstabelecimento || '',
    email: payload?.correioEletronico || payload?.email || raw?.correioEletronico || '',
    phone: firstSerproPhone(payload),
    ...joinSerproAddress(payload),
    raw,
  };
}

async function lookupCnpjWs(ni: string) {
  if (!/^\d{14}$/.test(ni))
    throw new Error('A consulta pública CNPJ.ws ainda exige CNPJ numérico de 14 dígitos.');
  const {
    response,
    data: raw,
    text,
  } = await fetchJson(`https://publica.cnpj.ws/cnpj/${ni}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'ETHRA-Governanca/1.0' },
  });
  if (!response.ok) {
    const err: any = new Error(
      response.status === 404
        ? 'CNPJ não localizado na base pública CNPJ.ws.'
        : response.status === 429
          ? 'Limite temporário da consulta pública atingido.'
          : 'Falha na consulta pública CNPJ.ws.',
    );
    err.status = response.status;
    err.details = text.slice(0, 500);
    throw err;
  }
  const est = raw?.estabelecimento || {};
  const main = est?.atividade_principal || {};
  const secondary = Array.isArray(est?.atividades_secundarias) ? est.atividades_secundarias : [];
  const state = est?.estado?.sigla || '';
  const city = est?.cidade?.nome || '';
  const phone = [est?.ddd1, est?.telefone1].filter(Boolean).join(' ').trim();
  return {
    configured: true,
    provider: 'cnpj_ws',
    provider_label: 'CNPJ.ws — base pública',
    source_kind: 'public',
    environment: 'public',
    queried_at: new Date().toISOString(),
    cnpj: normalizeCnpj(est?.cnpj || ni),
    legal_name: raw?.razao_social || '',
    trade_name: est?.nome_fantasia || '',
    registration_status: registryStatusLabel(est?.situacao_cadastral),
    registration_status_code: String(est?.situacao_cadastral || ''),
    registration_status_date: normalizeDate(est?.data_situacao_cadastral),
    opening_date: normalizeDate(est?.data_inicio_atividade),
    legal_nature_code: String(raw?.natureza_juridica?.id || ''),
    legal_nature_description: raw?.natureza_juridica?.descricao || '',
    main_cnae_code: String(main?.id || ''),
    main_cnae_description: main?.descricao || '',
    secondary_cnaes: secondary,
    establishment_type: est?.tipo || '',
    email: est?.email || '',
    phone,
    ...addressResult({
      street: [est?.tipo_logradouro, est?.logradouro].filter(Boolean).join(' '),
      number: est?.numero,
      complement: est?.complemento,
      district: est?.bairro,
      city,
      state,
      zip: est?.cep,
    }),
    source_updated_at: est?.atualizado_em || raw?.atualizado_em || undefined,
    raw,
  };
}

async function lookupBrasilApi(ni: string) {
  if (!/^\d{14}$/.test(ni))
    throw new Error('A consulta pública BrasilAPI ainda exige CNPJ numérico de 14 dígitos.');
  const { response, data: raw } = await fetchJson(`https://brasilapi.com.br/api/cnpj/v1/${ni}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'ETHRA-Governanca/1.0' },
  });
  if (!response.ok) {
    const err: any = new Error(
      response.status === 404
        ? 'CNPJ não localizado na BrasilAPI.'
        : 'Falha na consulta de contingência BrasilAPI.',
    );
    err.status = response.status;
    throw err;
  }
  const secondary = Array.isArray(raw?.cnaes_secundarios) ? raw.cnaes_secundarios : [];
  return {
    configured: true,
    provider: 'brasilapi',
    provider_label: 'BrasilAPI — contingência pública',
    source_kind: 'public_fallback',
    environment: 'public',
    queried_at: new Date().toISOString(),
    cnpj: normalizeCnpj(raw?.cnpj || ni),
    legal_name: raw?.razao_social || '',
    trade_name: raw?.nome_fantasia || '',
    registration_status: raw?.descricao_situacao_cadastral || String(raw?.situacao_cadastral || ''),
    registration_status_code: String(raw?.situacao_cadastral || ''),
    registration_status_date: normalizeDate(raw?.data_situacao_cadastral),
    opening_date: normalizeDate(raw?.data_inicio_atividade),
    legal_nature_code: String(raw?.codigo_natureza_juridica || ''),
    legal_nature_description: raw?.natureza_juridica || '',
    main_cnae_code: String(raw?.cnae_fiscal || ''),
    main_cnae_description: raw?.cnae_fiscal_descricao || '',
    secondary_cnaes: secondary,
    establishment_type: raw?.descricao_identificador_matriz_filial || '',
    email: raw?.email || '',
    phone: raw?.ddd_telefone_1 || raw?.ddd_telefone_2 || '',
    ...addressResult({
      street: [raw?.descricao_tipo_de_logradouro, raw?.logradouro].filter(Boolean).join(' '),
      number: raw?.numero,
      complement: raw?.complemento,
      district: raw?.bairro,
      city: raw?.municipio,
      state: raw?.uf,
      zip: raw?.cep,
    }),
    raw,
  };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const consumerKey =
      Deno.env.get('SERPRO_CNPJ_CONSUMER_KEY') || Deno.env.get('SERPRO_CONSUMER_KEY') || '';
    const consumerSecret =
      Deno.env.get('SERPRO_CNPJ_CONSUMER_SECRET') || Deno.env.get('SERPRO_CONSUMER_SECRET') || '';
    const environment = (Deno.env.get('SERPRO_CNPJ_ENV') || 'production').toLowerCase();
    const officialConfigured = Boolean(consumerKey && consumerSecret);

    if (body?.action === 'status') {
      return Response.json({
        configured: true,
        provider: officialConfigured ? 'receita_serpro' : 'cnpj_ws',
        provider_label: officialConfigured ? 'Receita Federal / SERPRO' : 'CNPJ.ws — base pública',
        official_configured: officialConfigured,
        free_provider_available: true,
        fallback_provider: 'brasilapi',
        environment: officialConfigured ? environment : 'public',
      });
    }

    const ni = normalizeCnpj(body?.cnpj);
    if (!/^[A-Z0-9]{12}\d{2}$/.test(ni))
      return Response.json({ error: 'CNPJ inválido.' }, { status: 400 });

    if (officialConfigured) {
      try {
        return Response.json(await lookupSerpro(ni, consumerKey, consumerSecret, environment));
      } catch (error) {
        console.warn('SERPRO unavailable, using public fallback', error?.message || error);
      }
    }

    if (!/^\d{14}$/.test(ni)) {
      return Response.json(
        {
          error:
            'Este CNPJ alfanumérico exige uma fonte compatível. A consulta pública gratuita atual aceita apenas CNPJ numérico; o cadastro manual permanece disponível.',
        },
        { status: 422 },
      );
    }

    try {
      return Response.json(await lookupCnpjWs(ni));
    } catch (error) {
      console.warn('CNPJ.ws unavailable, trying BrasilAPI', error?.message || error);
      try {
        return Response.json(await lookupBrasilApi(ni));
      } catch (fallbackError) {
        console.error('Public CNPJ lookup failed', fallbackError);
        return Response.json(
          {
            error:
              'Não foi possível consultar o CNPJ agora. Tente novamente em alguns instantes ou continue com o cadastro manual.',
          },
          { status: 502 },
        );
      }
    }
  } catch (error) {
    console.error('cnpjLookup unexpected error', error);
    return Response.json(
      { error: error?.message || 'Erro inesperado ao consultar CNPJ.' },
      { status: 500 },
    );
  }
});
