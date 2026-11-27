// Parse the layout shipped with the selected package; never assume old monetary offsets.
export const PARSER_VERSION = 'sigtap-layout-aware-1';
export const TABLE_FIELDS: Record<string, string[]> = {
  tb_procedimento: [
    'CO_PROCEDIMENTO',
    'NO_PROCEDIMENTO',
    'VL_SH',
    'VL_SA',
    'VL_SP',
    'CO_FINANCIAMENTO',
    'DT_COMPETENCIA',
  ],
  tb_registro: ['CO_REGISTRO', 'NO_REGISTRO'],
  rl_procedimento_registro: ['CO_PROCEDIMENTO', 'CO_REGISTRO', 'DT_COMPETENCIA'],
  rl_procedimento_detalhe: ['CO_PROCEDIMENTO', 'CO_DETALHE', 'DT_COMPETENCIA'],
  tb_ocupacao: ['CO_OCUPACAO', 'NO_OCUPACAO'],
  rl_procedimento_ocupacao: ['CO_PROCEDIMENTO', 'CO_OCUPACAO', 'DT_COMPETENCIA'],
  tb_financiamento: ['CO_FINANCIAMENTO', 'NO_FINANCIAMENTO'],
  tb_grupo: ['CO_GRUPO', 'NO_GRUPO'],
  tb_sub_grupo: ['CO_GRUPO', 'CO_SUB_GRUPO', 'NO_SUB_GRUPO'],
};
const text = (v: any) => String(v ?? '').trim();
export function parseFixedTable(
  layoutText: string,
  dataText: string,
  required: string[],
  competence = '',
) {
  const layout = layoutText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(1)
    .map((line) => {
      const [name, width, start, end] = line.split(',').map((x) => x.trim());
      const a = Number(start),
        b = Number(end),
        size = Number(width);
      if (
        !name ||
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a < 1 ||
        b < a ||
        b - a + 1 !== size
      )
        throw new Error('Leiaute SIGTAP inválido. Nenhuma carga foi aplicada.');
      return { name, start: a - 1, end: b };
    });
  const names = new Set<string>();
  const occupied = new Set<number>();
  for (const column of layout) {
    if (names.has(column.name)) throw new Error('Coluna duplicada no leiaute SIGTAP.');
    names.add(column.name);
    if (column.end > 10000) throw new Error('Leiaute excede o limite de largura.');
    for (let position = column.start; position < column.end; position++) {
      if (occupied.has(position)) throw new Error('Colunas sobrepostas no leiaute SIGTAP.');
      occupied.add(position);
    }
  }
  if (required.some((field) => !layout.some((c) => c.name === field)))
    throw new Error('Leiaute SIGTAP não contém todos os campos obrigatórios.');
  const rowLength = Math.max(...layout.map((c) => c.end));
  return dataText
    .split(/\r?\n/)
    .filter((l) => l.length > 0)
    .map((line, index) => {
      if (line.length < rowLength)
        throw new Error(`Linha ${index + 1} menor que o leiaute declarado.`);
      const row: Record<string, string> = {};
      for (const c of layout) row[c.name] = line.slice(c.start, c.end).trim();
      if (competence && row.DT_COMPETENCIA && row.DT_COMPETENCIA !== competence)
        throw new Error('Pacote mistura competências. Carga recusada.');
      return row;
    });
}
export function cents(value: any) {
  const raw = text(value);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw new Error('Valor monetário ausente/inválido no arquivo SIGTAP. Não substituir por zero.');
  return Number(raw) / 100;
}
export function parseSigtapPackage(
  files: Record<string, string>,
  orgId: string,
  competence: string,
  source: any = {},
) {
  const ym = competence.replace('-', '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) throw new Error('Competência inválida.');
  const tables: Record<string, any[]> = {};
  for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
    if (files[`${table}.txt`] === undefined || !files[`${table}_layout.txt`])
      throw new Error(`Pacote incompleto: ${table} e seu leiaute são obrigatórios.`);
    tables[table] = parseFixedTable(
      files[`${table}_layout.txt`],
      files[`${table}.txt`],
      fields,
      ym,
    );
  }
  const dictionaries = (rows: any[], key: string, label: string) =>
    new Map(rows.map((r) => [r[key], r[label]]));
  const occupations = dictionaries(tables.tb_ocupacao, 'CO_OCUPACAO', 'NO_OCUPACAO');
  const registrations = dictionaries(tables.tb_registro, 'CO_REGISTRO', 'NO_REGISTRO');
  const financing = dictionaries(tables.tb_financiamento, 'CO_FINANCIAMENTO', 'NO_FINANCIAMENTO');
  const groups = dictionaries(tables.tb_grupo, 'CO_GRUPO', 'NO_GRUPO');
  const subgroups = new Map(
    tables.tb_sub_grupo.map((r) => [r.CO_GRUPO + r.CO_SUB_GRUPO, r.NO_SUB_GRUPO]),
  );
  const related = (rows: any[], key: string) => {
    const map = new Map<string, string[]>();
    for (const r of rows)
      map.set(r.CO_PROCEDIMENTO, [...(map.get(r.CO_PROCEDIMENTO) || []), r[key]]);
    return map;
  };
  const cbos = related(tables.rl_procedimento_ocupacao, 'CO_OCUPACAO');
  const reg = related(tables.rl_procedimento_registro, 'CO_REGISTRO');
  const detail = related(tables.rl_procedimento_detalhe, 'CO_DETALHE');
  const seen = new Set<string>();
  return tables.tb_procedimento.map((r) => {
    const code = r.CO_PROCEDIMENTO;
    if (!/^\d{10}$/.test(code) || seen.has(code))
      throw new Error('Código SIGTAP inválido ou duplicado no pacote.');
    seen.add(code);
    const sh = cents(r.VL_SH),
      sa = cents(r.VL_SA),
      sp = cents(r.VL_SP);
    const occupationCodes = [...new Set(cbos.get(code) || [])];
    if (occupationCodes.some((c) => !/^[A-Z0-9]{6}$/.test(c) || !occupations.has(c)))
      throw new Error('Relação CBO sem descrição/código reconhecido no próprio pacote.');
    const registrationCodes = [...new Set(reg.get(code) || [])];
    if (registrationCodes.some((c) => !registrations.has(c)))
      throw new Error('Instrumento sem descrição no pacote.');
    const details = [...new Set(detail.get(code) || [])];
    return {
      organization_id: orgId,
      coding_system: 'SIGTAP',
      version: competence,
      code,
      name: r.NO_PROCEDIMENTO,
      description: '',
      value: sa > 0 ? sa : Math.round((sh + sp) * 100) / 100,
      requires_authorization: details.includes('036'),
      status: 'active',
      compatibility_rules: {
        complexity: r.TP_COMPLEXIDADE,
        sex: r.TP_SEXO,
        max_execution: Number(r.QT_MAXIMA_EXECUCAO || 0),
        min_age: Number(r.VL_IDADE_MINIMA || 0),
        max_age: Number(r.VL_IDADE_MAXIMA || 0),
        value_sa: sa,
        value_sh: sh,
        value_sp: sp,
        financing_code: r.CO_FINANCIAMENTO,
        financing_name: financing.get(r.CO_FINANCIAMENTO) || '',
        group_code: code.slice(0, 2),
        group_name: groups.get(code.slice(0, 2)) || '',
        subgroup_code: code.slice(0, 4),
        subgroup_name: subgroups.get(code.slice(0, 4)) || '',
        allowed_cbos: occupationCodes,
        cbo_names: Object.fromEntries(occupationCodes.map((c) => [c, occupations.get(c)])),
        cbo_relationship_status: 'loaded',
        registration_codes: registrationCodes,
        registration_names: registrationCodes.map((c) => registrations.get(c)),
        detail_codes: details,
        source_package: source.packagePath || '',
        source_url: source.url || '',
        source_hash: source.hash || '',
        source_transport: source.transport || 'unverified',
        official_provenance_verified: false,
        parser_version: PARSER_VERSION,
        parsed_competence: competence,
      },
    };
  });
}
