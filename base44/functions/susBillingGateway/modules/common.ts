export const nowIso = () => new Date().toISOString();
export const digits = (value: any) => String(value ?? '').replace(/\D/g, '');
export const text = (value: any) => String(value ?? '').trim();
// Preserve decimal-only inputs and accept explicit pt-BR/en-US grouped values.
// Invalid values still return zero for compatibility; business validators must
// reject invalid/empty amounts where a positive amount is required.
export const numberValue = (value: any) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? '')
    .trim()
    .replace(/\s/g, '');
  if (!raw) return 0;
  let normalized = raw;
  if (raw.includes(',') && raw.includes('.')) {
    normalized =
      raw.lastIndexOf(',') > raw.lastIndexOf('.')
        ? raw.replace(/\./g, '').replace(',', '.')
        : raw.replace(/,/g, '');
  } else if (/^[+-]?\d{1,3}(?:\.\d{3}){2,}$/.test(raw)) {
    normalized = raw.replace(/\./g, '');
  } else if (/^[+-]?\d{1,3}(?:,\d{3}){2,}$/.test(raw)) {
    normalized = raw.replace(/,/g, '');
  } else {
    normalized = raw.replace(',', '.');
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
};
export const parseDate = (value: any, fallback = '') => {
  const raw = text(value);
  if (!raw) return fallback;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return new Date(raw).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T12:00:00.000Z`;
  const br = raw.match(/^(\d{2})[\/\-.](\d{2})[\/\-.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (br)
    return new Date(
      `${br[3]}-${br[2]}-${br[1]}T${String(br[4] || '12').padStart(2, '0')}:${br[5] || '00'}:00`,
    ).toISOString();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
};
export const stableJson = (value: any): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
    .join(',')}}`;
};
export const sha256 = async (value: any) => {
  const bytes = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
};

export async function permissionsFor(db: any, user: any) {
  if (user.role === 'admin') return ['*'];
  if (!user.access_profile_id) return [];
  const rows = await db.AccessProfile.filter({ id: user.access_profile_id, status: 'active' });
  return rows[0]?.permissions || [];
}
export const has = (perms: string[], code: string) => perms.includes('*') || perms.includes(code);

export async function resolveOrgId(db: any, user: any, requested = '') {
  if (user.role !== 'admin') return user.organization_id || '';
  for (const candidate of [requested, user.organization_id]) {
    const value = String(candidate || '').trim();
    if (!/^[a-f0-9]{24}$/i.test(value)) continue;
    const found = (await db.Organization.filter({ id: value, status: 'active' }))[0];
    if (found) return found.id;
  }
  const active = await db.Organization.filter({ status: 'active' });
  return active[0]?.id || '';
}

export const sortDesc = (rows: any[], field: string) =>
  [...rows].sort((a, b) =>
    String(b?.[field] || b?.created_date || '').localeCompare(
      String(a?.[field] || a?.created_date || ''),
    ),
  );

export function eventProblems(event: any, catalog: any | null) {
  const issues: any[] = [];
  const add = (
    code: string,
    title: string,
    message: string,
    severity = 'error',
    ruleSource = 'ETHRA_CORE',
  ) =>
    issues.push({
      code,
      title,
      message,
      severity,
      rule_source: ruleSource,
      reference_system: ruleSource === 'ETHRA_CORE' ? 'ETHRA' : 'SUS',
    });
  if (!event.patient_id)
    add(
      'BILL_PATIENT',
      'Paciente ausente',
      'O evento não está vinculado a um paciente.',
      'blocking',
    );
  if (!event.visit_id)
    add(
      'BILL_VISIT',
      'Atendimento ausente',
      'O evento não está vinculado a um atendimento assistencial.',
      'blocking',
    );
  if (!event.procedure_code)
    add(
      'BILL_PROCEDURE',
      'Procedimento sem código',
      'Informe o código do procedimento executado.',
      'blocking',
    );
  if (!event.performed_at)
    add(
      'BILL_DATE',
      'Data de execução ausente',
      'Informe quando o procedimento foi executado.',
      'blocking',
    );
  if (event.payer_type === 'SUS' && !event.cnes)
    add(
      'SUS_CNES',
      'CNES obrigatório',
      'Eventos SUS precisam do CNES do estabelecimento responsável pelo faturamento.',
      'blocking',
      'SUS_CORE',
    );
  if (event.payer_type === 'SUS' && !event.competence)
    add(
      'SUS_COMPETENCE',
      'Competência obrigatória',
      'Eventos SUS precisam estar vinculados à competência de processamento.',
      'blocking',
      'SUS_CORE',
    );
  if (event.payer_type === 'SUS' && !event.cbo)
    add(
      'SUS_CBO',
      'CBO não informado',
      'Informe o CBO do profissional executante para a pré-auditoria SUS.',
      'error',
      'SUS_CORE',
    );
  if (
    event.payer_type === 'SUS' &&
    ['APAC', 'AIH'].includes(event.billing_type) &&
    !event.authorization_number
  )
    add(
      'SUS_AUTH',
      'Autorização ausente',
      `${event.billing_type} exige número/autorização vinculada antes da remessa.`,
      'blocking',
      'SUS_CORE',
    );
  if (event.payer_type === 'SUS' && !catalog)
    add(
      'SUS_CATALOG',
      'Procedimento fora do catálogo versionado',
      'O procedimento não está vinculado ao catálogo SIGTAP interno/versionado. Até a sincronização oficial por competência, mantenha esta ocorrência sob revisão.',
      'warning',
      'SIGTAP',
    );
  if (catalog?.requires_authorization && !event.authorization_number)
    add(
      'SIGTAP_AUTH',
      'Autorização exigida pelo catálogo',
      'O cadastro versionado do procedimento indica necessidade de autorização.',
      'blocking',
      'SIGTAP',
    );
  const rules = catalog?.compatibility_rules || {};
  if (
    event.cbo &&
    Array.isArray(rules.allowed_cbos) &&
    rules.allowed_cbos.length &&
    !rules.allowed_cbos.includes(event.cbo)
  )
    add(
      'SIGTAP_CBO',
      'CBO incompatível',
      'O CBO informado não consta entre os CBOs permitidos na regra cadastrada para este procedimento.',
      'error',
      'SIGTAP',
    );
  if (
    event.cnes &&
    Array.isArray(rules.allowed_cnes) &&
    rules.allowed_cnes.length &&
    !rules.allowed_cnes.includes(event.cnes)
  )
    add(
      'SIGTAP_CNES',
      'CNES incompatível',
      'O CNES informado não consta entre os estabelecimentos permitidos na regra cadastrada.',
      'error',
      'SIGTAP',
    );
  return issues;
}

export function canonicalRow(raw: any, mapping: Record<string, string>) {
  const result: any = {};
  for (const [target, source] of Object.entries(mapping || {}))
    if (source) result[target] = raw?.[source];
  return result;
}

export async function findPatient(db: any, orgId: string, row: any) {
  const cns = digits(row.patient_cns);
  const cpf = digits(row.patient_cpf);
  if (cns) {
    const found = (await db.Patient.filter({ organization_id: orgId, cns }))[0];
    if (found) return found;
  }
  if (cpf) {
    const found = (await db.Patient.filter({ organization_id: orgId, cpf }))[0];
    if (found) return found;
  }
  return null;
}

export async function findVisit(db: any, patientId: string, visitNumber: string) {
  const number = text(visitNumber);
  if (!number) return null;
  return (
    (await db.ClinicalVisit.filter({ patient_id: patientId, visit_number: number }))[0] || null
  );
}

export function inferRegulationStatus(value: any) {
  const v = text(value).toLowerCase();
  if (!v) return 'requested';
  if (/atendid|executad|realizad/.test(v)) return 'attended';
  if (/agend/.test(v)) return 'scheduled';
  if (/autoriz|liberad/.test(v)) return 'authorized';
  if (/fila|aguard|esper/.test(v)) return 'waiting';
  if (/triag|analis/.test(v)) return 'triage';
  if (/devolv|retorn/.test(v)) return 'returned';
  if (/cancel/.test(v)) return 'cancelled';
  return 'requested';
}

export function inferBillingType(value: any) {
  const v = text(value).toUpperCase().replace(/[-\s]/g, '_');
  if (['BPA_C', 'BPA_I', 'APAC', 'AIH', 'TISS'].includes(v)) return v;
  return 'BPA_I';
}

export const listValue = (value: any) =>
  text(value)
    .split(/[;,|\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
export const boolValue = (value: any) => /^(1|s|sim|true|yes|y)$/i.test(text(value));

export async function validateImportRow(
  db: any,
  orgId: string,
  importType: string,
  raw: any,
  mapping: any,
  fallbackCompetence = '',
) {
  const row = canonicalRow(raw, mapping);
  const issues: string[] = [];
  const patient = await findPatient(db, orgId, row);
  if (['regulation', 'production', 'authorization'].includes(importType) && !patient)
    issues.push('PATIENT_NOT_FOUND');
  if (importType === 'regulation') {
    if (!text(row.procedure_code) && !text(row.specialty))
      issues.push('REGULATION_SERVICE_MISSING');
  } else if (importType === 'production') {
    if (!text(row.procedure_code)) issues.push('PROCEDURE_CODE_MISSING');
    if (!text(row.performed_at)) issues.push('PERFORMED_AT_MISSING');
    if (patient && !(await findVisit(db, patient.id, row.visit_number)))
      issues.push('VISIT_NOT_FOUND');
  } else if (importType === 'billing_return') {
    if (!text(row.batch_number)) issues.push('BATCH_NUMBER_MISSING');
  } else if (importType === 'authorization') {
    if (!text(row.authorization_number)) issues.push('AUTHORIZATION_MISSING');
    if (!text(row.procedure_code)) issues.push('PROCEDURE_CODE_MISSING');
  } else if (importType === 'reference') {
    if (!text(row.code)) issues.push('REFERENCE_CODE_MISSING');
    if (!text(row.competence) && !text(fallbackCompetence))
      issues.push('REFERENCE_COMPETENCE_MISSING');
  }
  return { row, patient, issues };
}
