import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogIssues,
  isReferenceColumn,
  loadSchemaCatalogs,
  resolveRelation,
} from '../scripts/lib/schema-catalogs.mjs';

const model = loadSchemaCatalogs();

test('Toda coluna *_id tem alvo ou exceção, e as restrições citam colunas que existem', () => {
  assert.deepEqual(catalogIssues(model), []);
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

test('Catálogo acusa coluna sem decisão, alvo inexistente e ON DELETE fora de chave', () => {
  const broken = {
    ...model,
    relations: {
      ...model.relations,
      targets: { ...model.relations.targets, unit_id: 'NaoExiste' },
      exceptions: { ...model.relations.exceptions, command_id: undefined },
      on_delete: { set_null: ['Process.creation_command_id'] },
    },
  };
  const issues = catalogIssues(broken).join('\n');
  assert.match(issues, /alvo NaoExiste não é entidade ativa/);
  assert.match(issues, /command_id: sem alvo nem exceção/);
  assert.match(issues, /on_delete "Process.creation_command_id" não é coluna com chave/);
});
