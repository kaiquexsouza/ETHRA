// resumo: relator do `node --test` usado por `npm run testar:resumo` e pelo hook `testar`.
// Contagem, nome de cada falha e o erro, em até ~60 linhas; corta linhas gigantes (pilhas com gateway em base64).
import path from 'node:path';

const LARGURA = 200;
const LINHAS_POR_FALHA = 7;
const MAX_FALHAS = 6;
const MAX_NOMES = 10;

const cortar = (linha) =>
  linha.length > LARGURA ? `${linha.slice(0, LARGURA)}… [cortada]` : linha;

function detalhe(erro, stderr) {
  const causa = erro?.cause ?? erro;
  // Arquivo que nem carrega falha só com "test failed": o motivo está no stderr dele.
  const texto =
    causa === 'test failed' && stderr
      ? stderr
      : String(causa?.stack || causa?.message || causa || 'sem detalhe');
  const linhas = texto
    .split('\n')
    .filter((l) => l.trim() && !/node:(internal|async_hooks)/.test(l));
  return linhas.slice(0, LINHAS_POR_FALHA).map((l) => `    ${cortar(l.trim())}`);
}

export default async function* resumo(eventos) {
  const falhas = [];
  const stderr = new Map();
  let contagem = null;
  for await (const { type, data } of eventos) {
    if (type === 'test:stderr')
      stderr.set(data.file, `${stderr.get(data.file) ?? ''}${data.message}`.slice(0, 20000));
    // `subtestsFailed` é só o pai repetindo a falha do filho.
    if (
      type === 'test:fail' &&
      data.todo === undefined &&
      data.skip === undefined &&
      data.details?.error?.failureType !== 'subtestsFailed'
    )
      falhas.push(data);
    if (type === 'test:summary' && !data.file) contagem = data;
  }
  const c = contagem?.counts ?? {};
  const segundos = contagem ? (contagem.duration_ms / 1000).toFixed(0) : '?';
  const linhas = [
    `testes: ${c.tests ?? '?'} | passam: ${c.passed ?? '?'} | falham: ${falhas.length} | pulados: ${c.skipped ?? '?'} | ${segundos} s`,
  ];
  for (const f of falhas.slice(0, MAX_FALHAS)) {
    const onde = f.file
      ? ` (${path.relative(process.cwd(), f.file).replaceAll('\\', '/')}:${f.line ?? 1})`
      : '';
    linhas.push(cortar(`FALHA ${f.name}${onde}`), ...detalhe(f.details?.error, stderr.get(f.file)));
  }
  const resto = falhas.slice(MAX_FALHAS);
  for (const f of resto.slice(0, MAX_NOMES)) linhas.push(cortar(`FALHA ${f.name}`));
  if (resto.length > MAX_NOMES) linhas.push(`... e mais ${resto.length - MAX_NOMES} falhas`);
  yield linhas.join('\n') + '\n';
}
