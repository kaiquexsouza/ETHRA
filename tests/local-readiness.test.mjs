import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReadinessReport } from '../scripts/local-readiness.mjs';

function project(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ethra-readiness-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  };
  write('src/pages/Cortex.jsx', 'export default function Cortex() {}');
  write('base44/functions/cortexGateway/entry.ts', 'client.functions.invoke(name, payload);');
  write(
    'base44/functions/cortexGateway/semanticProvider.ts',
    'client.integrations.Core.InvokeLLM({});',
  );
  write('base44/entities/CortexQueryAudit.jsonc', '{}');
  write('scripts/retired-artifacts.json', '[]');
  return { root, write };
}

test('inventário é determinístico e existência de código nunca aprova funcionalidade', (t) => {
  const { root } = project(t);
  const first = createReadinessReport(root);
  assert.deepEqual(createReadinessReport(root), first);
  assert.equal(first.inventory.screens.count, 1);
  assert.equal(first.inventory.gateways.count, 1);
  assert.equal(first.inventory.schemas.count, 1);
  assert.equal(first.status, 'not_verified');
  for (const domain of first.acceptance) {
    assert.equal(domain.status, 'not_verified');
    for (const check of domain.checks) {
      assert.equal(check.status, 'not_verified');
      assert.deepEqual(check.evidence, []);
    }
  }
});

test('scan expõe referências e nomes de configuração, sem conteúdo ou segredo', (t) => {
  const { root, write } = project(t);
  write(
    'src/platform/adapters/local/config.js',
    "const key = Deno.env.get('OPENAI_API_KEY');\nconst secret = 'must-never-be-in-report';",
  );
  write('.env.local', 'OPENAI_API_KEY=other-secret-never-read');
  const result = createReadinessReport(root);
  assert.ok(result.dependency_scan.environment_names.includes('OPENAI_API_KEY'));
  assert.ok(
    result.dependency_scan.categories.some((row) => row.id === 'native_llm' && row.count === 1),
  );
  const json = JSON.stringify(result);
  assert.ok(!json.includes('must-never-be-in-report'));
  assert.ok(!json.includes('other-secret-never-read'));
});

test('schema aposentado não é contado e alteração de fonte muda fingerprint', (t) => {
  const { root, write } = project(t);
  const previous = createReadinessReport(root).source_fingerprint_sha256;
  write('src/pages/Cortex.jsx', 'export default function Cortex() { return null; }');
  write('base44/entities/Retired.jsonc', '{}');
  write('scripts/retired-artifacts.json', '["base44/entities/Retired.jsonc"]');
  const result = createReadinessReport(root);
  assert.equal(result.inventory.schemas.count, 1);
  assert.notEqual(result.source_fingerprint_sha256, previous);
});

test('manifesto anterior é marcado como proveniência sem certificar alterações locais', (t) => {
  const { root, write } = project(t);
  write(
    'MANIFEST.json',
    JSON.stringify({ generated_at: '2026-09-28T19:28:25.054Z', source_sha256: 'original-hash' }),
  );
  const result = createReadinessReport(root);
  assert.equal(result.original_snapshot.source_sha256, 'original-hash');
  assert.match(result.original_snapshot.note, /original/);
  assert.notEqual(result.source_fingerprint_sha256, 'original-hash');
});

test('pacote redistribuído preserva origem e declara automações ainda não migradas', (t) => {
  const { root, write } = project(t);
  write('ORIGIN-MANIFEST.json', JSON.stringify({ source_sha256: 'preserved' }));
  write(
    'base44/functions/cortexGateway/function.jsonc',
    '{"automations":[{"name":"Daily","type":"scheduled","cron_expression":"0 11 * * *","is_active":true,},],}',
  );
  const result = createReadinessReport(root);
  assert.equal(result.original_snapshot.source_sha256, 'preserved');
  assert.equal(result.inventory.automations.length, 1);
  assert.equal(result.inventory.automations[0].local_schedule_status, 'not_implemented');
  assert.equal(result.inventory.automations[0].remote_execution_status, 'not_verified');
});
