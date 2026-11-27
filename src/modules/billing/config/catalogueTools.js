// Presentation helpers. Specialty mappings organize the institution's work;
// they do not grant professional scope or replace official SIGTAP/CNES rules.
export const fold = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const amount = (value) =>
  value === null ||
  value === undefined ||
  value === '' ||
  !Number.isFinite(Number(value)) ||
  Number(value) < 0
    ? null
    : Number(value);
export function procedureCosts(row) {
  const rules = row?.compatibility_rules || {};
  const sa = amount(rules.value_sa),
    sh = amount(rules.value_sh),
    sp = amount(rules.value_sp);
  const hospital = sh === null || sp === null ? null : Math.round((sh + sp) * 100) / 100;
  const legacy = amount(row?.value);
  const incomplete = row?.coding_system === 'SIGTAP' && [sa, sh, sp].some((v) => v === null);
  const allZero = !incomplete && sa === 0 && hospital === 0;
  const hospitalOnly = sa === 0 && hospital > 0;
  const summaryMismatch = legacy !== null && !incomplete && legacy !== (sa > 0 ? sa : hospital);
  const status = incomplete
    ? 'incomplete'
    : allZero
      ? 'zero'
      : hospitalOnly
        ? 'hospital_only'
        : 'priced';
  const explanation = incomplete
    ? 'Componentes ausentes. Não interpretar ausência como preço zero; recarregue a referência.'
    : allZero
      ? 'SA, SH e SP zerados na carga. Verificar financiamento, instrumento e atributos; zero não significa trabalho gratuito.'
      : hospitalOnly
        ? 'Ambulatorial zerado; há referência hospitalar em SH/SP. Não somar SH/SP ao preço ambulatorial.'
        : 'Componentes separados por modalidade; não representam pagamento ou honorário médico garantido.';
  return {
    sa,
    sh,
    sp,
    hospital,
    legacy,
    incomplete,
    allZero,
    hospitalOnly,
    summaryMismatch,
    status,
    explanation,
  };
}
export function instrumentFits(row, instrument) {
  if (!instrument) return true;
  const names = row?.compatibility_rules?.registration_names;
  if (!Array.isArray(names) || !names.length) return null;
  const patterns = {
    BPA_C: /bpa.*consolid/,
    BPA_I: /bpa.*(individual|consolid)/,
    APAC: /apac/,
    AIH: /aih/,
  };
  return patterns[instrument]
    ? names.some((n) => patterns[instrument].test(fold(n)))
    : row.coding_system !== 'SIGTAP';
}
export function specialtyFits(row, specialty) {
  if (
    !specialty ||
    specialty.status !== 'active' ||
    specialty.organization_id !== row.organization_id ||
    specialty.coding_system !== row.coding_system
  )
    return false;
  if ((specialty.procedure_codes || []).includes(row.code)) return true;
  const cbos = row.compatibility_rules?.allowed_cbos || [];
  return (specialty.cbo_codes || []).some((c) => cbos.includes(c));
}
export function filterCatalogue(rows, filters = {}, specialties = []) {
  const f = /** @type {any} */ (filters);
  return rows.filter((row) => {
    if (f.organizationId && row.organization_id !== f.organizationId) return false;
    if (f.version && row.version !== f.version) return false;
    if (f.codingSystem && row.coding_system !== f.codingSystem) return false;
    if (f.status && row.status !== f.status) return false;
    if (
      f.query &&
      !fold(`${row.code} ${row.name} ${row.description || ''}`).includes(fold(f.query))
    )
      return false;
    if (f.group && !String(row.code).startsWith(f.group)) return false;
    if (f.subgroup && !String(row.code).startsWith(f.subgroup)) return false;
    if (f.instrument && instrumentFits(row, f.instrument) !== true) return false;
    if (f.cbo && !(row.compatibility_rules?.allowed_cbos || []).includes(f.cbo)) return false;
    if (
      f.specialtyId &&
      !specialtyFits(
        row,
        specialties.find((s) => s.id === f.specialtyId),
      )
    )
      return false;
    const c = procedureCosts(row);
    if (f.valueStatus === 'sa_zero' && c.sa !== 0) return false;
    if (f.valueStatus === 'all_zero' && !c.allZero) return false;
    if (f.valueStatus === 'hospital_only' && !c.hospitalOnly) return false;
    if (f.valueStatus === 'incomplete' && !c.incomplete) return false;
    if (f.valueStatus === 'summary_mismatch' && !c.summaryMismatch) return false;
    if (f.valueStatus === 'no_cbo' && !Array.isArray(row.compatibility_rules?.allowed_cbos))
      return false;
    return true;
  });
}
export function cboOptions(rows) {
  const cbos = new Map();
  for (const row of rows) {
    const rules = row.compatibility_rules || {};
    for (const code of rules.allowed_cbos || [])
      cbos.set(code, rules.cbo_names?.[code] || cbos.get(code) || 'Descrição não carregada');
  }
  return [...cbos.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, name]) => ({ code, name }));
}
export function catalogueFacets(rows, prefixLength, fieldName) {
  const result = new Map();
  for (const row of rows.filter((r) => r.coding_system === 'SIGTAP')) {
    const code = String(row.code).slice(0, prefixLength);
    result.set(code, row.compatibility_rules?.[fieldName] || result.get(code) || `Código ${code}`);
  }
  return [...result.entries()].sort(([a], [b]) => a.localeCompare(b));
}
export const currency = (value) =>
  value === null || value === undefined
    ? 'Não carregado'
    : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
