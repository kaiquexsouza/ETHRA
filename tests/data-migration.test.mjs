import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDataStore } from '../server/local/data.mjs';
import {
  isReferenceColumn,
  loadMigrationModel,
  modelIssues,
  resolveRelation,
} from '../scripts/lib/data-migration/model.mjs';
import {
  canonicalJson,
  normalizeDocument,
  normalizeValue,
} from '../scripts/lib/data-migration/normalize.mjs';
import { exportData, verifyExport } from '../scripts/lib/data-migration/export.mjs';
import { buildConstraintReport, reportMarkdown } from '../scripts/lib/data-migration/report.mjs';
import { gatewaySource, localStoreSource } from '../scripts/lib/data-migration/sources.mjs';
import { arraySource, tempDir, validData } from './data-migration-fixture.mjs';

const model = loadMigrationModel();
const find = (report, kind, entity, column) =>
  report.findings.find((f) => f.kind === kind && f.entity === entity && f.column === column);

test('Toda coluna *_id tem alvo ou exceção, e as restrições citam colunas que existem', () => {
  assert.deepEqual(modelIssues(model), []);
  let targets = 0;
  let exceptions = 0;
  for (const [entity, schema] of model.schemas)
    for (const [name, property] of Object.entries(schema.properties))
      if (isReferenceColumn(name, property))
        resolveRelation(model.relations, entity, name).exception ? exceptions++ : targets++;
  // Números do desenho (docs/DESENHO_MODELO_POSTGRES.md, item 3).
  assert.equal(targets, 646);
  assert.equal(exceptions, 50);
});

test('Catálogo acusa coluna sem decisão e alvo inexistente', () => {
  const broken = {
    ...model,
    relations: {
      ...model.relations,
      targets: { ...model.relations.targets, unit_id: 'NaoExiste' },
      exceptions: { ...model.relations.exceptions, command_id: undefined },
    },
  };
  const issues = modelIssues(broken).join('\n');
  assert.match(issues, /alvo NaoExiste não é entidade ativa/);
  assert.match(issues, /command_id: sem alvo nem exceção/);
});

test('Normalização segue a coluna PostgreSQL e aponta o que ela recusaria', () => {
  assert.deepEqual(normalizeValue('d', { type: 'string', format: 'date' }, ''), {
    value: null,
    emptied: true,
  });
  assert.deepEqual(
    normalizeValue('t', { type: 'string', format: 'date-time' }, '2026-01-02T03:04:05'),
    { value: '2026-01-02T03:04:05.000Z' },
  );
  assert.deepEqual(normalizeValue('n', { type: 'number' }, '12.5'), { value: 12.5 });
  assert.equal(normalizeValue('n', { type: 'number' }, 'abc').invalid, true);
  assert.equal(normalizeValue('i', { type: 'integer' }, 1.5).invalid, true);
  assert.equal(normalizeValue('s', { type: 'string', enum: ['a'] }, 'b').invalid, true);
  assert.equal(normalizeValue('s', { type: 'string' }, 'a\u0000b').invalid, true);
  assert.deepEqual(normalizeValue('x_id', { type: 'string' }, ''), { value: null, emptied: true });
  assert.deepEqual(normalizeValue('nome', { type: 'string' }, ''), { value: '' });

  const { row, notes } = normalizeDocument(model.schemas.get('Unit'), {
    id: 'u',
    created_date: '2026-01-01T00:00:00Z',
    updated_date: '2026-01-01T00:00:00Z',
    organization_id: 'o',
    code: 'C',
    name: 'N',
    campo_antigo: 1,
  });
  assert.equal(row.sus_enabled, false);
  assert.equal(row.status, 'active');
  assert.deepEqual(notes.dropped, ['campo_antigo']);
  assert.ok(notes.defaulted.includes('status'));
});

test('JSON canônico não depende da ordem das chaves', () => {
  assert.equal(
    canonicalJson({ b: 1, a: { d: 2, c: [3] } }),
    canonicalJson({ a: { c: [3], d: 2 }, b: 1 }),
  );
});

test('Exportação grava manifesto versionado com contagem e checksum, e a verificação acusa adulteração', async (t) => {
  const dir = tempDir(t);
  const manifest = await exportData({ source: arraySource(validData()), model, dir });
  assert.equal(manifest.format, 'ethra-export-v1');
  assert.equal(manifest.entities.InventoryBalance.count, 2);
  assert.equal(manifest.entities.Patient.count, 0);
  assert.match(manifest.entities.Unit.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual((await verifyExport(dir, model)).problems, []);

  const file = path.join(dir, 'entities', 'Unit.ndjson');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('U1', 'U2'));
  const { problems } = await verifyExport(dir, model);
  assert.ok(problems.some((p) => /^Unit: sha256 difere/.test(p)));
});

test('Exportação recusa pasta usada, origem fora de ordem e contagem que não bate', async (t) => {
  const dir = tempDir(t);
  await exportData({ source: arraySource({}), model, dir, entities: ['Unit'] });
  await assert.rejects(
    exportData({ source: arraySource({}), model, dir, entities: ['Unit'] }),
    /não está vazia/,
  );

  const unordered = {
    ...arraySource({}),
    async *pages() {
      yield [{ id: 'b' }, { id: 'a' }];
    },
  };
  await assert.rejects(
    exportData({ source: unordered, model, dir: tempDir(t), entities: ['Unit'] }),
    /fora de ordem/,
  );

  const lossy = { ...arraySource(validData()), count: async () => 99 };
  await assert.rejects(
    exportData({ source: lossy, model, dir: tempDir(t), entities: ['Unit'] }),
    /origem contou 99, exportação gravou 1/,
  );
});

test('Modo contagem não grava nenhum registro', async (t) => {
  const dir = tempDir(t);
  const manifest = await exportData({
    source: arraySource(validData()),
    model,
    dir,
    mode: 'count',
  });
  assert.equal(manifest.entities.InventoryBalance.count, 2);
  assert.equal(manifest.total, 7);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'entities')), []);
});

test('Relatório aponta órfãos, duplicados, inválidos e campos perdidos sem expor valores', async (t) => {
  const data = validData();
  data.Contract = ['c-1', 'c-2', 'c-3'].map((id, index) => ({
    id,
    created_date: '2026-01-01T00:00:00Z',
    updated_date: '2026-01-01T00:00:00Z',
    organization_id: index === 2 ? 'org-outra' : 'org-1',
    unit_id: 'unit-1',
    process_id: 'proc-inexistente',
    supplier_id: index === 0 ? 'sup-1' : '',
    supplier_name: 'F',
    contract_number: 'CT-777',
    subject: 'S',
    start_date: '2026-01-01',
    original_value: 1,
    current_value: 1,
    status: index === 1 ? 'em_revisao' : 'active',
    payment_frequency: null,
  }));
  data.ContractMonthlyLimit = ['l-1', 'l-2'].map((id) => ({
    id,
    created_date: '2026-01-01T00:00:00Z',
    updated_date: '2026-01-01T00:00:00Z',
    organization_id: 'org-1',
    unit_id: 'unit-1',
    contract_id: 'c-1',
    competence: '2026-01',
    status: 'cancelled',
  }));
  data.Patient = [
    {
      id: 'pat-1',
      created_date: '2026-01-01T00:00:00Z',
      updated_date: '2026-01-01T00:00:00Z',
      organization_id: 'org-1',
      cpf: '52998224725',
      campo_da_plataforma: 'x',
    },
  ];
  const dir = tempDir(t);
  await exportData({ source: arraySource(data), model, dir });
  const report = await buildConstraintReport({ dir, model });

  assert.equal(find(report, 'orfao', 'InventoryBalance', 'product_id').count, 1);
  assert.deepEqual(find(report, 'orfao', 'Contract', 'process_id').sample_ids, [
    'c-1',
    'c-2',
    'c-3',
  ]);
  assert.equal(find(report, 'orfao', 'Contract', 'supplier_id'), undefined);
  assert.equal(find(report, 'vazio_vira_nulo', 'Contract', 'supplier_id').count, 2);
  // Mesmo número em outra organização não conta; cancelado libera o teto.
  const dup = find(report, 'duplicado', 'Contract', 'organization_id+contract_number');
  assert.deepEqual(dup.sample_groups, [['c-1', 'c-2']]);
  assert.equal(
    find(report, 'duplicado', 'ContractMonthlyLimit', 'contract_id+competence'),
    undefined,
  );
  assert.equal(find(report, 'valor_invalido', 'Contract', 'status').severity, 'importacao');
  assert.equal(
    find(report, 'nulo_com_padrao', 'Contract', 'payment_frequency').severity,
    'restricao',
  );
  assert.equal(find(report, 'obrigatorio_ausente', 'Patient', 'full_name')?.severity, 'importacao');
  assert.equal(find(report, 'campo_fora_do_schema', 'Patient', 'campo_da_plataforma').count, 1);
  assert.equal(report.importable, false);
  // Só ids e nomes de coluna: nenhum valor sai no relatório.
  const text = JSON.stringify(report) + reportMarkdown(report);
  for (const value of ['52998224725', 'CT-777', '[DEMO]']) assert.ok(!text.includes(value), value);
});

test('Origem local lê o armazenamento em páginas ordenadas por id', async (t) => {
  const store = createDataStore({ filename: ':memory:' });
  t.after(() => store.close());
  const db = store.entitiesFor(null, { serviceRole: true });
  for (const id of ['o-3', 'o-1', 'o-2'])
    await db.Organization.create({ id, name: '[DEMO] ' + id, status: 'active' });
  const source = localStoreSource(store, { pageSize: 2 });
  assert.equal(await source.count('Organization'), 3);
  const dir = tempDir(t);
  const manifest = await exportData({ source, model, dir, entities: ['Organization'] });
  assert.equal(manifest.entities.Organization.count, 3);
  const lines = fs
    .readFileSync(path.join(dir, 'entities', 'Organization.ndjson'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).id);
  assert.deepEqual(lines, ['o-1', 'o-2', 'o-3']);
});

test('Origem gateway pagina, soma a contagem e repassa o erro do servidor', async () => {
  const records = Array.from({ length: 5 }, (_, index) => ({ id: 'r' + index }));
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    assert.equal(init.headers.authorization, 'Bearer tok');
    if (body.entity === 'Falha')
      return { ok: false, status: 403, json: async () => ({ error: 'negado' }) };
    if (body.action === 'count')
      return {
        ok: true,
        json: async () =>
          body.skip === 0 ? { counted: 3, done: false, next_skip: 3 } : { counted: 2, done: true },
      };
    return {
      ok: true,
      json: async () => ({ records: records.slice(body.skip, body.skip + body.limit) }),
    };
  };
  const source = gatewaySource({
    url: 'https://exemplo.invalid/x',
    token: 'tok',
    fetchImpl,
    pageSize: 2,
  });
  assert.equal(await source.count('Unit'), 5);
  const pages = [];
  for await (const page of source.pages('Unit')) pages.push(page.length);
  assert.deepEqual(pages, [2, 2, 1]);
  await assert.rejects(source.count('Falha'), /respondeu 403: negado/);
  assert.deepEqual(source.describe(), { kind: 'base44-export-gateway', host: 'exemplo.invalid' });
});

test('Data, hora e número só passam em formato estrito; o que é cortado fica anotado', () => {
  const dateTime = { type: 'string', format: 'date-time' };
  const date = { type: 'string', format: 'date' };
  for (const value of ['1', '01/02/2024', '2024/01/15 10:00', '2024-02-30T00:00:00Z'])
    assert.equal(normalizeValue('t', dateTime, value).invalid, true, value);
  assert.deepEqual(normalizeValue('t', dateTime, '2026-01-02T03:04:05-03'), {
    value: '2026-01-02T06:04:05.000Z',
  });
  assert.deepEqual(normalizeValue('t', dateTime, '2026-01-02T03:04:05.123456Z'), {
    value: '2026-01-02T03:04:05.123Z',
    truncated: true,
  });
  for (const value of ['2024-02-30', '2024-01-15lixo', '15/01/2024'])
    assert.equal(normalizeValue('d', date, value).invalid, true, value);
  assert.deepEqual(normalizeValue('d', date, '2024-01-16T02:00:00Z'), {
    value: '2024-01-16',
    truncated: true,
  });
  for (const value of ['0x10', '0b11', '1_000', 'Infinity'])
    assert.equal(normalizeValue('n', { type: 'number' }, value).invalid, true, value);
  assert.deepEqual(normalizeValue('n', { type: 'number' }, '-1.5e2'), { value: -150 });
});

test('Origem não para em página curta: o provedor pode devolver menos que o pedido', async () => {
  const records = Array.from({ length: 7 }, (_, index) => ({ id: 'r' + index }));
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    // Provedor que limita a 3 por chamada, abaixo do pedido de 5.
    return {
      ok: true,
      json: async () => ({
        records: records.slice(body.skip, body.skip + Math.min(body.limit, 3)),
      }),
    };
  };
  const source = gatewaySource({
    url: 'https://exemplo.invalid/x',
    token: 't',
    fetchImpl,
    pageSize: 5,
  });
  const ids = [];
  for await (const page of source.pages('Unit')) ids.push(...page.map((row) => row.id));
  assert.deepEqual(
    ids,
    records.map((row) => row.id),
  );
});

test('Ensaio exige ao menos uma rodada', async () => {
  const { rehearse } = await import('../scripts/lib/data-migration/postgres.mjs');
  for (const runs of [0, NaN, 1.5])
    await assert.rejects(rehearse({ pool: null, dir: '.', model, runs }), /ao menos 1 rodada/);
});

test('Linha ilegível na exportação não expõe o conteúdo no erro', async (t) => {
  const dir = tempDir(t);
  await exportData({ source: arraySource(validData()), model, dir, entities: ['Unit'] });
  fs.writeFileSync(path.join(dir, 'entities', 'Unit.ndjson'), '{"cpf":"52998224725",\n');
  const { problems } = await verifyExport(dir, model);
  assert.deepEqual(problems, ['Unit: Unit: linha 1 ilegível.']);
});
