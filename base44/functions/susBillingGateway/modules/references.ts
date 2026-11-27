import { TABLE_FIELDS, parseSigtapPackage } from './sigtapParser.ts';
import JSZip from 'npm:jszip';
import { digits, nowIso, text } from './common.ts';

export const competenceDigits = (value: any) => digits(value).slice(0, 6);
export const chunked = <T>(rows: T[], size = 400): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
};
export const fixedMoney = (value: string) => Number(String(value || '').trim() || 0) / 100;
export const latin1 = (bytes: Uint8Array) => new TextDecoder('windows-1252').decode(bytes);
export async function fetchRequired(url: string) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'ETHRA-Governanca/1.0 reference-sync' },
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`Falha ao consultar referência externa (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}
export async function zipText(zip: JSZip, name: string) {
  const file = zip.file(name);
  if (!file) throw new Error(`Arquivo ${name} não localizado no pacote de referência.`);
  return latin1(await file.async('uint8array'));
}
export async function upsertReferenceStatus(
  db: any,
  orgId: string,
  type: string,
  competence: string,
  payload: any,
  user: any,
) {
  const current = (
    await db.SusReferenceVersion.filter({
      organization_id: orgId,
      reference_type: type,
      competence,
    })
  )[0];
  if (current) {
    await db.SusReferenceVersion.update(current.id, payload);
    return { ...current, ...payload };
  }
  return db.SusReferenceVersion.create({
    organization_id: orgId,
    reference_type: type,
    competence,
    created_by_id: user.id,
    created_at: nowIso(),
    ...payload,
  });
}
const SIGTAP_MAX_BYTES = 20 * 1024 * 1024;
const OFFICIAL_PACKAGE_NAME = /^TabelaUnificada_(\d{6})_v\d+\.zip$/;

async function sha256Hex(bytes: Uint8Array) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

/** Reads a SIGTAP ZIP (DATASUS "Tabela Unificada") using the layouts shipped inside it. */
export async function parseSigtapZip(
  bytes: Uint8Array,
  orgId: string,
  competence: string,
  source: { packagePath?: string; url?: string; transport: string },
) {
  if (!bytes.length) throw new Error('Pacote SIGTAP vazio.');
  if (bytes.length > SIGTAP_MAX_BYTES) throw new Error('Pacote maior que o limite de 20 MB.');
  const hash = await sha256Hex(bytes);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error('Arquivo enviado não é um ZIP válido. Nenhuma carga foi aplicada.');
  }
  const files: Record<string, string> = {};
  for (const table of Object.keys(TABLE_FIELDS)) {
    for (const name of [`${table}.txt`, `${table}_layout.txt`])
      files[name] = await zipText(zip, name);
  }
  const parsed = parseSigtapPackage(files, orgId, competence, { ...source, hash });
  if (parsed.length < 1000)
    throw new Error('Pacote SIGTAP inconsistente: quantidade de procedimentos abaixo do esperado.');
  return { parsed, hash };
}

export async function loadSigtapReferencePackage(orgId: string, competence: string) {
  const ym = competenceDigits(competence);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence))
    throw new Error('Competência inválida para sincronização SIGTAP.');
  const mirrorHome = 'https://ackernel.com.br/';
  const home = new TextDecoder().decode(await fetchRequired(mirrorHome));
  const match = home.match(new RegExp(`baixar/sigtap/TabelaUnificada_${ym}_v\\d+\\.zip`, 'i'));
  if (!match)
    throw new Error(`Pacote SIGTAP ${competence} não localizado no espelho técnico configurado.`);
  const packagePath = match[0],
    packageUrl = new URL(packagePath, mirrorHome).toString();
  const bytes = await fetchRequired(packageUrl);
  const { parsed, hash } = await parseSigtapZip(bytes, orgId, competence, {
    packagePath,
    url: packageUrl,
    transport: 'technical_mirror',
  });
  return { parsed, packagePath, packageUrl, hash, ym };
}

/** Upserts one competence of the SIGTAP catalogue and records the reference status. */
async function applySigtapCatalogue(
  db: any,
  orgId: string,
  competence: string,
  parsed: any[],
  meta: { version: string; sourceUrl: string; referenceNotes: string; sourceNotes: string },
  user: any,
) {
  const existing = [
    ...(await db.ProcedureCatalog.filter(
      { organization_id: orgId, coding_system: 'SIGTAP', version: competence },
      'code',
      5000,
      0,
    )),
    ...(await db.ProcedureCatalog.filter(
      { organization_id: orgId, coding_system: 'SIGTAP', version: competence },
      'code',
      5000,
      5000,
    )),
  ];
  const byCode = new Map(existing.map((x: any) => [x.code, x]));
  const creates: any[] = [],
    updates: any[] = [];
  for (const row of parsed) {
    const current: any = byCode.get(row.code);
    if (current) updates.push({ id: current.id, ...row });
    else creates.push(row);
  }
  const activeCodes = new Set(parsed.map((x) => x.code));
  for (const row of existing)
    if (!activeCodes.has(row.code) && row.status !== 'inactive')
      updates.push({ id: row.id, status: 'inactive' });
  for (const batch of chunked(creates, 400)) await db.ProcedureCatalog.bulkCreate(batch);
  for (const batch of chunked(updates, 400)) await db.ProcedureCatalog.bulkUpdate(batch);

  const ref = await upsertReferenceStatus(
    db,
    orgId,
    'SIGTAP',
    competence,
    {
      version: meta.version,
      source_url: meta.sourceUrl,
      status: 'synced',
      records_count: parsed.length,
      synced_at: nowIso(),
      notes: meta.referenceNotes,
    },
    user,
  );
  const source = (
    await db.BillingSourceSystem.filter({ organization_id: orgId, code: 'SIGTAP' })
  )[0];
  if (source)
    await db.BillingSourceSystem.update(source.id, {
      status: 'homologation',
      last_sync_at: nowIso(),
      notes: meta.sourceNotes,
    });
  return {
    reference: ref,
    records: parsed.length,
    created: creates.length,
    updated: updates.length,
  };
}

export async function syncSigtapReference(db: any, orgId: string, competence: string, user: any) {
  const { parsed, packagePath, packageUrl, hash, ym } = await loadSigtapReferencePackage(
    orgId,
    competence,
  );
  const result = await applySigtapCatalogue(
    db,
    orgId,
    competence,
    parsed,
    {
      version: packagePath.split('/').pop() || ym,
      sourceUrl: packageUrl,
      referenceNotes: `Carga por leiautes do próprio pacote, com CBOs, financiamento e componentes SA/SH/SP. SHA-256 ${hash}. Origem: espelho técnico; hash registra integridade do arquivo recebido, não autenticação oficial. Conferir com DATASUS antes de homologação.`,
      sourceNotes: `Carga ${competence} processada integralmente (${parsed.length} procedimentos). Transporte atual via espelho técnico; homologação final deve confrontar o pacote oficial DATASUS.`,
    },
    user,
  );
  return { ...result, package_url: packageUrl };
}

const base64Bytes = (value: string) => {
  const clean = value.replace(/\s/g, '');
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean))
    throw new Error('Conteúdo do pacote ausente ou corrompido no envio.');
  const raw = atob(clean);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

/**
 * Loads a "Tabela Unificada" ZIP that the billing team downloaded from DATASUS and sent
 * to ETHRA (no third-party mirror). The file name must be the official one and match the
 * competence; every row is still checked against the competence inside the package.
 * The declared origin is stored as declared: ETHRA cannot authenticate an uploaded file,
 * so the SHA-256 records the integrity of what was received, not official provenance.
 */
export async function importSigtapPackage(
  db: any,
  orgId: string,
  competence: string,
  body: any,
  user: any,
) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence))
    throw new Error('Competência inválida para a carga SIGTAP.');
  const packageName = text(body.packageName);
  const match = packageName.match(OFFICIAL_PACKAGE_NAME);
  if (!match)
    throw new Error(
      'Envie o ZIP oficial com o nome original do DATASUS (TabelaUnificada_AAAAMM_vNNNNNNNNNN.zip).',
    );
  if (match[1] !== competenceDigits(competence))
    throw new Error(
      `O pacote ${packageName} é de outra competência. Selecione ${competence} ou o pacote correto.`,
    );
  const declaredUrl = text(body.sourceUrl);
  if (declaredUrl && !/^(ftp|https):\/\/([a-z0-9-]+\.)*datasus\.gov\.br\//i.test(declaredUrl))
    throw new Error('A origem declarada deve ser um endereço do DATASUS.');
  const { parsed, hash } = await parseSigtapZip(
    base64Bytes(String(body.packageBase64 || '')),
    orgId,
    competence,
    { packagePath: packageName, url: declaredUrl, transport: 'uploaded_package' },
  );
  const origin = declaredUrl ? `origem declarada ${declaredUrl}` : 'origem não declarada';
  const result = await applySigtapCatalogue(
    db,
    orgId,
    competence,
    parsed,
    {
      version: packageName,
      sourceUrl: declaredUrl,
      referenceNotes: `Pacote ${packageName} enviado por ${text(user.full_name || user.email || user.id)} (${origin}). Carga por leiautes do próprio pacote, com CBOs, financiamento e componentes SA/SH/SP. SHA-256 ${hash}: registra a integridade do arquivo recebido, não autentica a origem.`,
      sourceNotes: `Carga ${competence} processada integralmente (${parsed.length} procedimentos) a partir do pacote ${packageName} enviado ao ETHRA.`,
    },
    user,
  );
  return { ...result, package_name: packageName, sha256: hash };
}
export async function syncCnesReference(db: any, orgId: string, competence: string, user: any) {
  const ym = competenceDigits(competence);
  if (ym.length !== 6) throw new Error('Competência inválida para sincronização CNES.');
  const sourceUrl = `https://cnes.datasus.gov.br/EstatisticasServlet?path=S_UPSVAL_3_${ym}.ZIP`;
  const zip = await JSZip.loadAsync(await fetchRequired(sourceUrl));
  const validText = await zipText(zip, 'S_UPSVAL.TXT');
  const valid = new Map<string, string>();
  for (const line of validText.split(/\r?\n/)) {
    const [cnes, municipality] = line.split('\t').map((x) => x?.trim());
    if (cnes) valid.set(digits(cnes).padStart(7, '0'), digits(municipality));
  }
  const units = await db.Unit.filter({ organization_id: orgId, status: 'active' });
  const configured = units.filter((u: any) => digits(u.cnes));
  if (!configured.length)
    throw new Error(
      'Nenhuma unidade possui CNES configurado. Informe o CNES no cadastro da unidade.',
    );
  const source =
    (await db.BillingSourceSystem.filter({ organization_id: orgId, code: 'CNES' }))[0] || null;
  const invalid: any[] = [];
  let synced = 0;
  for (const unit of configured) {
    const cnes = digits(unit.cnes).padStart(7, '0');
    const municipalityIbge = valid.get(cnes) || '';
    if (!municipalityIbge) {
      invalid.push({ unit_id: unit.id, unit: unit.name, cnes });
      continue;
    }
    const payload: any = {
      organization_id: orgId,
      competence,
      cnes,
      establishment_name: unit.name,
      municipality: '',
      state: '',
      municipality_ibge: municipalityIbge,
      status: 'active',
      service_codes: [],
      cbo_codes: [],
      source_system_id: source?.id || '',
      source_version_id: '',
      updated_at: nowIso(),
    };
    const current = (
      await db.CnesEstablishmentReference.filter({ organization_id: orgId, competence, cnes })
    )[0];
    if (current) await db.CnesEstablishmentReference.update(current.id, payload);
    else await db.CnesEstablishmentReference.create({ ...payload, created_at: nowIso() });
    await db.Unit.update(unit.id, { municipality_ibge: municipalityIbge, sus_enabled: true });
    synced++;
  }
  if (invalid.length)
    throw new Error(
      `CNES não localizado na competência para: ${invalid.map((x) => `${x.unit} (${x.cnes})`).join(', ')}.`,
    );
  const ref = await upsertReferenceStatus(
    db,
    orgId,
    'CNES',
    competence,
    {
      version: `S_UPSVAL_3_${ym}`,
      source_url: sourceUrl,
      status: 'synced',
      records_count: synced,
      synced_at: nowIso(),
      notes: `Recorte institucional validado contra o arquivo oficial CNES S_UPSVAL_3_${ym}. O ETHRA mantém somente os estabelecimentos vinculados às unidades cadastradas, sem replicar a base nacional completa.`,
    },
    user,
  );
  if (source)
    await db.BillingSourceSystem.update(source.id, {
      status: 'homologation',
      last_sync_at: nowIso(),
      notes: `Unidades institucionais validadas contra a referência oficial CNES ${competence}.`,
    });
  return { reference: ref, records: synced, invalid };
}

export function referenceTypeFromSource(source: any) {
  const code = text(source?.code).toUpperCase();
  if (code.includes('SIGTAP')) return 'SIGTAP';
  if (code === 'CNES' || code.includes('CNES')) return 'CNES';
  return 'other';
}
export async function upsertReferenceVersion(
  db: any,
  orgId: string,
  source: any,
  competence: string,
  recordsCount: number,
  user: any,
) {
  const referenceType = referenceTypeFromSource(source);
  if (!competence || referenceType === 'other') return null;
  const existing = (
    await db.SusReferenceVersion.filter({
      organization_id: orgId,
      reference_type: referenceType,
      competence,
    })
  )[0];
  const payload = {
    version: competence,
    source_url: source.external_url || source.documentation_url || '',
    status: 'synced',
    records_count: recordsCount,
    synced_at: nowIso(),
    notes: `Referência ${referenceType} carregada pelo Centralizador de Arquivos do Faturamento SUS.`,
    created_by_id: user.id,
  };
  if (existing) {
    await db.SusReferenceVersion.update(existing.id, payload);
    return { ...existing, ...payload };
  }
  return db.SusReferenceVersion.create({
    organization_id: orgId,
    reference_type: referenceType,
    competence,
    ...payload,
    created_at: nowIso(),
  });
}

export async function diagnoseSigtapReference(db: any, orgId: string, competence: string) {
  const { parsed, packagePath, packageUrl, hash } = await loadSigtapReferencePackage(
    orgId,
    competence,
  );
  const current: any[] = [];
  for (let skip = 0; skip < 20000; skip += 500) {
    const page = await db.ProcedureCatalog.filter(
      { organization_id: orgId, coding_system: 'SIGTAP', version: competence, status: 'active' },
      'id',
      500,
      skip,
    );
    current.push(...page);
    if (page.length < 500) break;
    if (skip === 19500)
      throw new Error('Limite de leitura; diagnóstico incompleto não será exibido.');
  }
  const byCode = new Map(parsed.map((row) => [row.code, row]));
  const normalize = (v: any) =>
    String(v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
  const differences: any[] = [];
  let missingComponents = 0,
    missingCbos = 0,
    zeroComponents = 0;
  for (const row of current) {
    const expected: any = byCode.get(row.code);
    const rules = row.compatibility_rules || {};
    if (!Array.isArray(rules.allowed_cbos)) missingCbos++;
    if (
      ['value_sa', 'value_sh', 'value_sp'].some((k) => rules[k] === undefined || rules[k] === null)
    )
      missingComponents++;
    if (
      ['value_sa', 'value_sh', 'value_sp'].every(
        (k) => rules[k] !== null && rules[k] !== undefined && Number(rules[k]) === 0,
      )
    )
      zeroComponents++;
    const reasons = [];
    if (!expected) reasons.push('Código não encontrado no pacote consultado');
    else {
      if (normalize(row.name) !== normalize(expected.name)) reasons.push('Descrição divergente');
      if (
        ['value_sa', 'value_sh', 'value_sp'].some(
          (k) =>
            rules[k] === undefined ||
            rules[k] === null ||
            Number(rules[k]) !== expected.compatibility_rules[k],
        )
      )
        reasons.push('Componentes de valor divergentes/ausentes');
      if (Number(row.value) !== expected.value) reasons.push('Valor-resumo divergente');
    }
    if (reasons.length)
      differences.push({
        code: row.code,
        current_name: row.name,
        compared_name: expected?.name || '',
        current_value: row.value,
        compared_components: expected
          ? {
              sa: expected.compatibility_rules.value_sa,
              sh: expected.compatibility_rules.value_sh,
              sp: expected.compatibility_rules.value_sp,
            }
          : null,
        reasons,
      });
  }
  return {
    read_only: true,
    competence,
    current_records: current.length,
    compared_records: parsed.length,
    divergent_records: differences.length,
    missing_components: missingComponents,
    missing_cbo_relationships: missingCbos,
    all_components_zero: zeroComponents,
    examples: differences.slice(0, 30),
    source_package: packagePath,
    source_url: packageUrl,
    source_hash: hash,
    official_provenance_verified: false,
    warning:
      'Comparação com pacote disponível em espelho técnico da mesma competência, possivelmente revisão distinta. Não altera valores e não prova autenticação oficial do pacote.',
  };
}
