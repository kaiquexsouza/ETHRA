// BPA text interface — header (01) and BPA-I (03) records.
//
// Source: DATASUS, "Layout da interface texto do BPA e do SIA - Layout INTERNO",
// file Layout_Exportacao_BPA.pdf, published 09/07/2026 at
// ftp://arpoador.datasus.gov.br/siasus/Documentos/BPA/ (consulted 13/11/2026).
// Positions are 1-based and inclusive, exactly as in that document. This module only
// formats text; it does not validate SUS business rules (SIGTAP compatibility,
// CID/CBO requirements per procedure), which remain the SIA/BPA application's job.

export const BPA_LAYOUT_SOURCE = {
  document: 'Layout_Exportacao_BPA.pdf',
  publisher: 'DATASUS / Ministério da Saúde',
  published_at: '2026-07-09',
  consulted_at: '2026-11-13',
};

type Field = {
  name: string;
  start: number;
  end: number;
  kind: 'NUM' | 'ALFA';
  // "Zeros" = numeric left-padded with zeros; "Brancos" = blank when empty.
  pad: 'zeros' | 'blank';
  required?: boolean;
};

export const HEADER_FIELDS: Field[] = [
  { name: 'cbc_hdr', start: 1, end: 2, kind: 'NUM', pad: 'zeros' },
  { name: 'cbc_hdr_tag', start: 3, end: 7, kind: 'ALFA', pad: 'blank' },
  { name: 'cbc_mvm', start: 8, end: 13, kind: 'NUM', pad: 'blank' },
  { name: 'cbc_lin', start: 14, end: 19, kind: 'NUM', pad: 'zeros' },
  { name: 'cbc_flh', start: 20, end: 25, kind: 'NUM', pad: 'zeros' },
  { name: 'cbc_smt_vrf', start: 26, end: 29, kind: 'NUM', pad: 'zeros' },
  { name: 'cbc_rsp', start: 30, end: 59, kind: 'ALFA', pad: 'blank' },
  { name: 'cbc_sgl', start: 60, end: 65, kind: 'ALFA', pad: 'blank' },
  { name: 'cbc_cgccpf', start: 66, end: 79, kind: 'NUM', pad: 'zeros' },
  { name: 'cbc_dst', start: 80, end: 119, kind: 'ALFA', pad: 'blank' },
  { name: 'cbc_dst_in', start: 120, end: 120, kind: 'ALFA', pad: 'blank' },
  { name: 'cbc_versao', start: 121, end: 130, kind: 'ALFA', pad: 'blank' },
];

// "Obr X" in the document → required.
export const BPA_I_FIELDS: Field[] = [
  { name: 'prd_ident', start: 1, end: 2, kind: 'NUM', pad: 'zeros' },
  { name: 'prd_cnes', start: 3, end: 9, kind: 'NUM', pad: 'zeros', required: true },
  { name: 'prd_cmp', start: 10, end: 15, kind: 'NUM', pad: 'blank', required: true },
  { name: 'prd_cnsmed', start: 16, end: 30, kind: 'NUM', pad: 'blank', required: true },
  { name: 'prd_cbo', start: 31, end: 36, kind: 'ALFA', pad: 'blank', required: true },
  { name: 'prd_dtaten', start: 37, end: 44, kind: 'NUM', pad: 'blank' },
  { name: 'prd_flh', start: 45, end: 47, kind: 'NUM', pad: 'zeros', required: true },
  { name: 'prd_seq', start: 48, end: 49, kind: 'NUM', pad: 'zeros' },
  { name: 'prd_pa', start: 50, end: 59, kind: 'NUM', pad: 'zeros' },
  { name: 'prd_cnspac', start: 60, end: 74, kind: 'NUM', pad: 'blank' },
  { name: 'prd_sexo', start: 75, end: 75, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_ibge', start: 76, end: 81, kind: 'NUM', pad: 'blank' },
  { name: 'prd_cid', start: 82, end: 85, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_idade', start: 86, end: 88, kind: 'NUM', pad: 'zeros' },
  { name: 'prd_qt', start: 89, end: 94, kind: 'NUM', pad: 'zeros' },
  { name: 'prd_caten', start: 95, end: 96, kind: 'NUM', pad: 'blank' },
  { name: 'prd_naut', start: 97, end: 109, kind: 'NUM', pad: 'blank' },
  { name: 'prd_org', start: 110, end: 112, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_nmpac', start: 113, end: 142, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_dtnasc', start: 143, end: 150, kind: 'NUM', pad: 'blank' },
  { name: 'prd_raca', start: 151, end: 152, kind: 'NUM', pad: 'blank', required: true },
  { name: 'prd_etnia', start: 153, end: 156, kind: 'NUM', pad: 'blank' },
  { name: 'prd_nac', start: 157, end: 159, kind: 'NUM', pad: 'blank' },
  { name: 'prd_srv', start: 160, end: 162, kind: 'NUM', pad: 'blank' },
  { name: 'prd_clf', start: 163, end: 165, kind: 'NUM', pad: 'blank' },
  { name: 'prd_equipe_seq', start: 166, end: 173, kind: 'NUM', pad: 'blank' },
  { name: 'prd_equipe_area', start: 174, end: 177, kind: 'NUM', pad: 'blank' },
  { name: 'prd_cnpj', start: 178, end: 191, kind: 'NUM', pad: 'blank' },
  { name: 'prd_cep_pcnte', start: 192, end: 199, kind: 'NUM', pad: 'blank' },
  { name: 'prd_lograd_pcnte', start: 200, end: 202, kind: 'NUM', pad: 'blank' },
  { name: 'prd_end_pcnte', start: 203, end: 232, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_compl_pcnte', start: 233, end: 242, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_num_pcnte', start: 243, end: 247, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_bairro_pcnte', start: 248, end: 277, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_ddtel_pcnte', start: 278, end: 288, kind: 'NUM', pad: 'blank' },
  { name: 'prd_email_pcnte', start: 289, end: 328, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_ine', start: 329, end: 338, kind: 'NUM', pad: 'zeros', required: true },
  { name: 'prd_cpf_pcnte', start: 339, end: 349, kind: 'NUM', pad: 'blank' },
  { name: 'prd_situacao_rua', start: 350, end: 350, kind: 'ALFA', pad: 'blank' },
  { name: 'prd_sem_cpf', start: 351, end: 351, kind: 'ALFA', pad: 'blank' },
];

export const HEADER_LENGTH = 130; // + CR LF = 132
export const BPA_I_LENGTH = 351; // + CR LF = 353
export const BPA_I_LINES_PER_SHEET = 99; // prd-seq domain [01..99]
export const CRLF = '\r\n';

const NUMERIC = /^\d*$/;

// Plain ASCII uppercase for ALFA fields (the interface is a .TXT ASCII file).
export function asciiText(value: any) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .toUpperCase();
}

function formatField(field: Field, raw: any) {
  const size = field.end - field.start + 1;
  const value = raw === undefined || raw === null ? '' : String(raw);
  if (field.kind === 'NUM') {
    if (!NUMERIC.test(value)) throw new Error(`Campo ${field.name}: somente números.`);
    if (value.length > size) throw new Error(`Campo ${field.name}: excede ${size} posições.`);
    if (!value) return field.pad === 'zeros' ? '0'.repeat(size) : ' '.repeat(size);
    return field.pad === 'zeros' ? value.padStart(size, '0') : value.padEnd(size, ' ');
  }
  const text = asciiText(value);
  if (text.length > size) throw new Error(`Campo ${field.name}: excede ${size} posições.`);
  return text.padEnd(size, ' ');
}

export function renderRecord(fields: Field[], values: Record<string, any>, length: number) {
  let line = '';
  for (const field of fields) {
    if (line.length !== field.start - 1)
      throw new Error(`Leiaute inconsistente antes de ${field.name}.`);
    line += formatField(field, values[field.name]);
  }
  if (line.length !== length)
    throw new Error(`Registro com ${line.length} posições (esperado ${length}).`);
  return line;
}

export function missingRequired(fields: Field[], values: Record<string, any>) {
  return fields
    .filter((field) => field.required && !String(values[field.name] ?? '').trim())
    .map((field) => field.name);
}

// Control field: (sum of procedure codes + quantities) mod 1111, plus 1111.
export function controlField(lines: Array<{ prd_pa: string; prd_qt: number | string }>) {
  let sum = 0n;
  for (const line of lines) sum += BigInt(line.prd_pa || '0') + BigInt(line.prd_qt || 0);
  return Number((sum % 1111n) + 1111n);
}

export function renderBpaFile({ header, lines }: { header: Record<string, any>; lines: any[] }) {
  const sheets = Math.max(1, Math.ceil(lines.length / BPA_I_LINES_PER_SHEET));
  const numbered = lines.map((line, index) => ({
    ...line,
    prd_ident: '03',
    prd_flh: String(Math.floor(index / BPA_I_LINES_PER_SHEET) + 1),
    prd_seq: String((index % BPA_I_LINES_PER_SHEET) + 1),
    prd_org: 'BPA',
  }));
  if (sheets > 999) throw new Error('O BPA admite no máximo 999 folhas por arquivo.');
  const headerLine = renderRecord(
    HEADER_FIELDS,
    {
      ...header,
      cbc_hdr: '01',
      cbc_hdr_tag: '#BPA#',
      cbc_lin: String(numbered.length),
      cbc_flh: String(sheets),
      cbc_smt_vrf: String(controlField(numbered)),
    },
    HEADER_LENGTH,
  );
  const body = numbered.map((line) => renderRecord(BPA_I_FIELDS, line, BPA_I_LENGTH));
  return {
    content: [headerLine, ...body].map((line) => line + CRLF).join(''),
    lines: numbered.length,
    sheets,
    control: controlField(numbered),
  };
}
