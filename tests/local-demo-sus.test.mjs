import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';
import { seedDemo } from '../server/local/demo/seed.mjs';
import { findSigtapPackage } from '../server/local/demo/susProduction.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sigtapPackage = findSigtapPackage(root);

test(
  'demo SUS: official SIGTAP package, BPA-I batch through the gateways and a complete BPA file',
  { skip: !sigtapPackage && 'Pacote SIGTAP oficial ausente em referencias/sigtap/.' },
  async (t) => {
    const directory = await fs.mkdtemp(resolve(tmpdir(), 'ethra-demo-sus-test-'));
    const app = await createLocalServer({
      directory,
      env: { CORTEX_AI_PROVIDER: 'deterministic' },
    });
    t.after(() => app.close());
    await initializeLocal({
      store: app.store,
      auth: app.auth,
      directory,
      password: 'test-only-initial-password',
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('Demo must not call external services');
    };
    t.after(() => {
      globalThis.fetch = originalFetch;
    });
    const { context: c, report } = await seedDemo(app, directory, { sigtapPackage });
    const sus = report.sus_reference;
    const org = c.organizationId;
    const catalogue = [];
    for (let skip = 0; ; skip += 1000) {
      const page = await c.db.ProcedureCatalog.filter(
        { organization_id: org, coding_system: 'SIGTAP', version: sus.competence },
        'id',
        1000,
        skip,
      );
      catalogue.push(...page);
      if (page.length < 1000) break;
    }
    assert.equal(catalogue.length, sus.procedures);
    assert.ok(sus.procedures > 4000, 'official package loads the full catalogue');
    assert.match(sus.sha256, /^[0-9a-f]{64}$/);
    const [reference] = await c.db.SusReferenceVersion.filter({
      organization_id: org,
      reference_type: 'SIGTAP',
      competence: sus.competence,
    });
    assert.equal(reference.version, sus.package);
    assert.match(reference.source_url, /^ftp:\/\/ftp2\.datasus\.gov\.br\//);
    assert.match(reference.notes, /não autentica a origem/);
    assert.equal(catalogue[0].compatibility_rules.source_transport, 'uploaded_package');
    assert.equal(catalogue[0].compatibility_rules.official_provenance_verified, false);

    await t.test('import rejects a renamed, mismatched or foreign-origin package', async () => {
      const packageBase64 = (await fs.readFile(sigtapPackage)).toString('base64');
      const call = (patch) =>
        c.call(
          'susBillingGateway',
          {
            action: 'import_sigtap_package',
            organizationId: org,
            competence: sus.competence,
            packageName: sus.package,
            packageBase64,
            ...patch,
          },
          c.operators.faturamento,
        );
      await assert.rejects(call({ packageName: 'sigtap.zip' }), /nome original do DATASUS/);
      await assert.rejects(call({ competence: '2020-01' }), /outra competência/);
      await assert.rejects(
        call({ sourceUrl: 'https://espelho.example.com/x.zip' }),
        /endereço do DATASUS/,
      );
      await assert.rejects(call({ packageBase64: 'bm90IGEgemlw' }), /ZIP válido/);
      await assert.rejects(
        c.call(
          'susBillingGateway',
          {
            action: 'import_sigtap_package',
            organizationId: org,
            competence: sus.competence,
            packageName: sus.package,
            packageBase64,
          },
          c.operators.medica,
        ),
        /403|Faturamento SUS/,
      );
    });

    if (sus.status !== 'batch_ready') {
      assert.equal(sus.status, 'catalogue_only');
      t.diagnostic(sus.reason);
      return;
    }

    await t.test(
      'BPA-I batch is ready and exports a complete file without submission',
      async () => {
        const batch = await c.db.BillingBatch.get(c.state.records['BillingBatch:sus-bpa-i']);
        assert.equal(batch.status, 'ready');
        assert.equal(batch.assembly_status, 'complete');
        assert.equal(batch.total_events, 4);
        const events = await c.db.BillingEvent.filter({ batch_id: batch.id }, 'id', 10);
        assert.equal(events.length, 4);
        const official = catalogue.find((row) => row.code === '0301010072');
        for (const event of events) {
          assert.equal(event.procedure_code, '0301010072');
          assert.equal(event.unit_value, official.compatibility_rules.value_sa);
          assert.deepEqual(event.validation_errors, []);
        }
        const exportFile = (extra = {}) =>
          c.call(
            'billingGateway',
            {
              action: 'export_bpa_file',
              unitId: c.scope.unit_id,
              batchId: batch.id,
              destinationName: '[DEMO] Secretaria Municipal de Saude',
              destinationType: 'M',
              ...extra,
            },
            c.operators.faturamento,
          );
        // The layout marks INE as "Obr": without it no partial file is produced, and the
        // only pending item is the team identifier (everything else comes complete).
        const blocked = await exportFile();
        assert.equal(blocked.ready, false);
        assert.equal(blocked.file, null);
        assert.equal(blocked.pending.length, 4);
        for (const item of blocked.pending) assert.deepEqual(item.missing.length, 1);
        assert.match(blocked.pending[0].missing[0], /INE/);
        const result = await exportFile({ ine: '0000000000' });
        assert.equal(result.ready, true, JSON.stringify(result.pending));
        assert.equal(result.official_submission, false);
        assert.equal(result.file.lines, 4);
        const rows = result.file.content.split(/\r?\n/).filter(Boolean);
        assert.equal(rows.length, 5);
        assert.ok(rows[0].startsWith('01#BPA#'));
        assert.ok(rows.slice(1).every((row) => row.startsWith('03') && row.includes('0301010072')));
        const after = await c.db.BillingBatch.get(batch.id);
        assert.equal(after.status, 'ready', 'generating the file never marks the batch as sent');
      },
    );

    await t.test('re-running the seed reuses the catalogue and the batch', async () => {
      const rerun = await seedDemo(app, directory, { sigtapPackage });
      assert.equal(rerun.report.sus_reference.batch_number, sus.batch_number);
      const batches = await c.db.BillingBatch.filter(
        { organization_id: org, payer_type: 'SUS', billing_type: 'BPA_I' },
        'id',
        10,
      );
      assert.equal(batches.length, 1);
    });
  },
);
