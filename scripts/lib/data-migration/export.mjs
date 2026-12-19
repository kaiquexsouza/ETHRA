import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { canonicalJson, compareIds, normalizeDocument } from './normalize.mjs';

export const EXPORT_FORMAT = 'ethra-export-v1';
const MANIFEST = 'manifest.json';
const entityFile = (dir, entity) => path.join(dir, 'entities', entity + '.ndjson');

function prepareDirectory(dir) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length)
    throw new Error(`Pasta de exportação não está vazia: ${dir}`);
  fs.mkdirSync(path.join(dir, 'entities'), { recursive: true });
}

// Hash da exportação bruta e da projeção nas colunas, calculados registro a registro.
function entityDigest(schema) {
  const raw = crypto.createHash('sha256');
  const normalized = crypto.createHash('sha256');
  let count = 0;
  let lastId = null;
  return {
    add(document) {
      const id = document?.id;
      if (typeof id !== 'string' || id === '') throw new Error('Registro sem id.');
      if (lastId !== null && compareIds(lastId, id) >= 0)
        throw new Error(`Origem fora de ordem ou com id repetido: ${lastId} antes de ${id}.`);
      lastId = id;
      const line = canonicalJson(document);
      raw.update(line + '\n');
      normalized.update(canonicalJson(normalizeDocument(schema, document).row) + '\n');
      count += 1;
      return line;
    },
    result: () => ({
      count,
      sha256: raw.digest('hex'),
      normalized_sha256: normalized.digest('hex'),
    }),
  };
}

/**
 * Exporta da origem para uma pasta versionada. Modo "count" só conta, sem gravar registros
 * (é o que responde D0 sem trazer dado pessoal para fora do Base44).
 */
export async function exportData({
  source,
  model,
  dir,
  entities,
  mode = 'full',
  now = new Date(),
}) {
  if (!['count', 'full'].includes(mode)) throw new Error(`Modo de exportação inválido: ${mode}`);
  prepareDirectory(dir);
  const names = entities || [...model.schemas.keys()].sort();
  const manifest = {
    format: EXPORT_FORMAT,
    mode,
    source: source.describe(),
    started_at: now.toISOString(),
    entities: {},
  };
  for (const entity of names) {
    const schema = model.schemas.get(entity);
    if (!schema) throw new Error(`Entidade inexistente: ${entity}`);
    if (mode === 'count') {
      manifest.entities[entity] = { count: await source.count(entity) };
      continue;
    }
    const digest = entityDigest(schema);
    const stream = fs.createWriteStream(entityFile(dir, entity), { encoding: 'utf8' });
    try {
      for await (const page of source.pages(entity))
        for (const document of page)
          if (!stream.write(digest.add(document) + '\n'))
            await new Promise((resolve) => stream.once('drain', resolve));
    } finally {
      await new Promise((resolve, reject) =>
        stream.end((error) => (error ? reject(error) : resolve())),
      );
    }
    manifest.entities[entity] = digest.result();
    // Confere com a contagem da origem: página perdida ou repetida aparece aqui.
    if (source.count) {
      const expected = await source.count(entity);
      if (expected !== manifest.entities[entity].count)
        throw new Error(
          `${entity}: origem contou ${expected}, exportação gravou ${manifest.entities[entity].count}.`,
        );
    }
  }
  manifest.finished_at = new Date().toISOString();
  manifest.total = Object.values(manifest.entities).reduce((sum, item) => sum + item.count, 0);
  fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export function readManifest(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
  if (manifest.format !== EXPORT_FORMAT)
    throw new Error(`Formato de exportação não suportado: ${manifest.format}`);
  return manifest;
}

export async function* readEntity(dir, entity) {
  const file = entityFile(dir, entity);
  const lines = readline.createInterface({
    input: fs.createReadStream(file, 'utf8'),
    crlfDelay: Infinity,
  });
  let number = 0;
  for await (const line of lines) {
    number += 1;
    if (!line) continue;
    let document;
    try {
      document = JSON.parse(line);
    } catch {
      // A mensagem do JSON.parse cita um trecho da linha, que tem dado pessoal.
      throw new Error(`${entity}: linha ${number} ilegível.`);
    }
    yield document;
  }
}

// Recalcula contagem e hashes de cada entidade e compara com o manifesto.
export async function verifyExport(dir, model) {
  const manifest = readManifest(dir);
  if (manifest.mode !== 'full') throw new Error('Exportação só de contagem não tem registros.');
  const problems = [];
  for (const [entity, expected] of Object.entries(manifest.entities)) {
    const schema = model.schemas.get(entity);
    if (!schema) {
      problems.push(`${entity}: entidade não existe no modelo atual`);
      continue;
    }
    const digest = entityDigest(schema);
    try {
      for await (const document of readEntity(dir, entity)) digest.add(document);
    } catch (error) {
      problems.push(`${entity}: ${error.message}`);
      continue;
    }
    const actual = digest.result();
    for (const key of ['count', 'sha256', 'normalized_sha256'])
      if (actual[key] !== expected[key])
        problems.push(
          `${entity}: ${key} difere (manifesto ${expected[key]}, arquivo ${actual[key]})`,
        );
  }
  return { manifest, problems };
}
