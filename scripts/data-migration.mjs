// Migração dos dados do Base44 para o PostgreSQL (docs/PLANO_MIGRACAO_DADOS.md).
// Uso: node scripts/data-migration.mjs <contar|exportar|verificar|relatorio|ensaiar> [opções]
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { createDataStore } from '../server/local/data.mjs';
import { exportData, verifyExport } from './lib/data-migration/export.mjs';
import { loadMigrationModel } from './lib/data-migration/model.mjs';
import { assertTestDatabaseUrl, rehearse } from './lib/data-migration/postgres.mjs';
import { buildConstraintReport, reportMarkdown } from './lib/data-migration/report.mjs';
import { gatewaySource, localStoreSource } from './lib/data-migration/sources.mjs';

const USAGE = `Uso:
  contar   --origem gateway --dados-reais           conta registros por entidade, sem exportá-los
  exportar --origem gateway --dados-reais [--saida PASTA]
  exportar --origem local --arquivo data.sqlite [--saida PASTA]
  verificar PASTA                                  confere contagem e sha256 com o manifesto
  relatorio PASTA                                  órfãos, duplicados e inválidos (só ids)
  ensaiar PASTA [--vezes 2]                        importa e reconcilia em ETHRA_TEST_DATABASE_URL

Gateway: ETHRA_EXPORT_GATEWAY_URL e ETHRA_EXPORT_TOKEN no ambiente.`;

function parse(argv) {
  const [command, ...rest] = argv;
  const options = { _: [] };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (!arg.startsWith('--')) options._.push(arg);
    else if (['--dados-reais'].includes(arg)) options[arg.slice(2)] = true;
    else options[arg.slice(2)] = rest[++index];
  }
  return { command, options };
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const defaultDir = (mode) => path.join('.ethra-local-migracao', `${stamp()}-${mode}`);

function openSource(options) {
  if (options.origem === 'gateway') {
    // Leitura de dado real: só com pedido explícito de quem roda.
    if (!options['dados-reais'])
      throw new Error('Origem gateway lê dados reais: repita com --dados-reais se autorizado.');
    return {
      source: gatewaySource({
        url: process.env.ETHRA_EXPORT_GATEWAY_URL,
        token: process.env.ETHRA_EXPORT_TOKEN,
      }),
      close() {},
    };
  }
  if (options.origem === 'local') {
    if (!options.arquivo) throw new Error('Origem local exige --arquivo com o data.sqlite.');
    const store = createDataStore({ filename: options.arquivo });
    return { source: localStoreSource(store), close: () => store.close() };
  }
  throw new Error('Informe --origem gateway ou --origem local.');
}

const requireDir = (options) => {
  const dir = options._[0];
  if (!dir || !fs.existsSync(path.join(dir, 'manifest.json')))
    throw new Error('Informe a pasta de uma exportação (com manifest.json).');
  return dir;
};

async function main() {
  const { command, options } = parse(process.argv.slice(2));
  const model = loadMigrationModel();
  switch (command) {
    case 'contar':
    case 'exportar': {
      const mode = command === 'contar' ? 'count' : 'full';
      const dir = options.saida || defaultDir(command === 'contar' ? 'contagem' : 'exportacao');
      const { source, close } = openSource(options);
      try {
        const manifest = await exportData({ source, model, dir, mode });
        for (const [entity, item] of Object.entries(manifest.entities))
          if (item.count) console.log(`${entity.padEnd(36)} ${item.count}`);
        console.log(`Total: ${manifest.total} registros. Manifesto em ${dir}`);
      } finally {
        close();
      }
      return;
    }
    case 'verificar': {
      const { problems } = await verifyExport(requireDir(options), model);
      if (problems.length) throw new Error('Exportação não confere:\n' + problems.join('\n'));
      console.log('Exportação confere com o manifesto.');
      return;
    }
    case 'relatorio': {
      const dir = requireDir(options);
      const report = await buildConstraintReport({ dir, model });
      fs.writeFileSync(
        path.join(dir, 'relatorio-restricoes.json'),
        JSON.stringify(report, null, 2) + '\n',
      );
      fs.writeFileSync(path.join(dir, 'relatorio-restricoes.md'), reportMarkdown(report));
      console.log(
        `Impede importar: ${report.summary.importacao} · Restrições novas: ${report.summary.restricao} · Avisos: ${report.summary.aviso}`,
      );
      console.log(`Relatório em ${path.join(dir, 'relatorio-restricoes.md')}`);
      if (!report.importable) process.exitCode = 2;
      return;
    }
    case 'ensaiar': {
      const dir = requireDir(options);
      const url = process.env.ETHRA_TEST_DATABASE_URL;
      if (!url) throw new Error('ETHRA_TEST_DATABASE_URL ausente.');
      assertTestDatabaseUrl(url);
      const pool = new pg.Pool({ connectionString: url });
      try {
        const runs = options.vezes === undefined ? 2 : Number(options.vezes);
        const result = await rehearse({ pool, dir, model, runs });
        fs.writeFileSync(
          path.join(dir, `ensaio-${stamp()}.json`),
          JSON.stringify(result, null, 2) + '\n',
        );
        for (const run of result.runs) {
          const failed = Object.entries(run.entities).filter(([, item]) => !item.ok);
          console.log(
            `Rodada ${run.run}: ${failed.length ? 'DIFERENÇA em ' + failed.map(([e]) => e).join(', ') : 'diferença zero'}`,
          );
        }
        if (!result.ok) process.exitCode = 2;
      } finally {
        await pool.end();
      }
      return;
    }
    default:
      console.log(USAGE);
      process.exitCode = command ? 1 : 0;
  }
}

main().catch((error) => {
  console.error('FALHA ' + error.message);
  process.exitCode = 1;
});
