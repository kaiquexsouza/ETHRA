// Generates small, valid, clearly fictitious PDFs for the commercial demonstration.
// They are synthetic: no institution, supplier, invoice or signature is real.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'docs/demo-assets');

const latin1 = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[()\\]/g, (c) => `\\${c}`);

function pdf(lines) {
  const content = [
    'BT',
    '/F1 11 Tf',
    '50 790 Td',
    '14 TL',
    ...lines.map((line) => `(${latin1(line)}) Tj T*`),
    'ET',
  ].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const banner = [
  '[DEMO] DOCUMENTO FICTICIO - SEM VALIDADE',
  'Material de apresentacao do ETHRA. Nenhuma transacao, autorizacao ou assinatura real.',
  '',
];

const files = {
  'DEMO-especificacao-luvas.pdf': [
    ...banner,
    'Especificacao tecnica - Luva nitrilica de procedimento',
    'Setor solicitante: [DEMO] Farmacia',
    'Quantidade estimada: 200 caixas com 100 unidades',
    'Tamanho M, sem po, ambidestra, nao esteril.',
    'Justificativa: estoque abaixo do minimo apos abertura de nova ala.',
  ],
  'DEMO-certidao-fornecedor.pdf': [
    ...banner,
    'Certidao ilustrativa do fornecedor vencedor',
    'Fornecedor: [DEMO] Suprimentos Nuvem',
    'CNPJ sintetico, nao consultado em fonte oficial.',
  ],
  'DEMO-danfe-nf-1001.pdf': [
    ...banner,
    'DANFE ilustrativo - NF 1001',
    'Emitente: [DEMO] Suprimentos Nuvem',
    'Itens: Luva nitrilica de procedimento - 200 CX',
    'Nao possui chave de acesso valida nem foi consultado na SEFAZ.',
  ],
  'DEMO-danfe-nf-1002.pdf': [
    ...banner,
    'DANFE ilustrativo - NF 1002 (segunda entrega)',
    'Emitente: [DEMO] Suprimentos Nuvem',
    'Nao possui chave de acesso valida nem foi consultado na SEFAZ.',
  ],
  'DEMO-comprovante-pagamento.pdf': [
    ...banner,
    'Comprovante ilustrativo de pagamento',
    'Nenhuma transferencia bancaria foi realizada.',
  ],
};

await mkdir(output, { recursive: true });
for (const [name, lines] of Object.entries(files))
  await writeFile(resolve(output, name), pdf(lines));
console.log(`PDFs ficticios gerados em ${output}`);
