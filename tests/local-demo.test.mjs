import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createLocalServer } from '../server/local/server.mjs';
import { initializeLocal } from '../server/local/bootstrap.mjs';
import { seedDemo } from '../server/local/demo/seed.mjs';

test('local demonstration is coherent, operates with real permissions and is repeatable offline', async (t) => {
  const directory = await fs.mkdtemp(resolve(tmpdir(), 'ethra-demo-test-'));
  const app = await createLocalServer({ directory, env: { CORTEX_AI_PROVIDER: 'deterministic' } });
  t.after(() => app.close());
  await initializeLocal({
    store: app.store,
    auth: app.auth,
    directory,
    password: 'test-only-initial-password',
  });
  const originalFetch = globalThis.fetch;
  let remoteCalls = 0;
  globalThis.fetch = async () => {
    remoteCalls++;
    throw new Error('Demo must not call external services');
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const { context: c, report } = await seedDemo(app, directory);

  await t.test(
    'hierarchy has no cycles or orphan occupants, and approvers are real local accounts',
    async () => {
      const depts = await c.db.Department.list('id', 5000),
        positions = await c.db.OrganizationalPosition.list('id', 5000);
      assert.equal(depts.length, 37);
      assert.equal(depts.filter((row) => row.org_chart_2026).length, 33);
      assert.equal(positions.length, 50);
      const byId = new Map(depts.map((row) => [row.id, row]));
      for (const row of depts) {
        const visited = new Set();
        let next = row;
        while (next) {
          assert(!visited.has(next.id), 'Cyclic department hierarchy');
          visited.add(next.id);
          if (!next.parent_department_id) break;
          next = byId.get(next.parent_department_id);
          assert(next, 'Missing parent department');
        }
      }
      for (const position of positions) {
        const occupant = await c.db.User.get(position.holder_user_id);
        assert.equal(occupant.position_id, position.id);
        assert.equal(occupant.department_id, position.department_id);
        assert(occupant.email.endsWith('@demo.ethra.local'));
        assert(occupant.full_name.startsWith('[DEMO]'));
      }
      for (const policy of await c.db.ApprovalPolicy.list('id', 5000)) {
        assert(await c.db.User.get(policy.approver_user_id));
        assert(await c.db.OrganizationalPosition.get(policy.approver_position_id));
      }
    },
  );
  await t.test(
    'process history and clinical signatures were generated through the authenticated gateways',
    async () => {
      const movements = await c.db.ProcessMovement.list('id', 5000);
      assert(movements.length >= 24);
      for (const movement of movements) {
        const signature = await c.db.ActionSignature.get(movement.signature_id);
        assert(signature);
        assert.equal(signature.user_id, movement.user_id);
        assert.equal(signature.process_id, movement.process_id);
      }
      const approval = movements.find((row) => row.movement_type === 'coordinator_approved');
      assert.equal(approval.user_id, c.people['Farmácia'].id);
      const signed = await c.db.ClinicalRecord.get(c.state.records['ClinicalRecord:signed']);
      assert.equal(signed.status, 'signed');
      assert.equal(signed.author_user_id, c.operators.medica.id);
      assert(await c.db.ActionSignature.get(signed.signature_id));
      assert.equal((await c.db.Process.get(c.processes.devolvida.id)).status, 'returned');
      // Transparency items wait for review; nobody has approved them yet.
      for (const row of await c.db.PublicationQueue.filter({})) {
        assert.equal(row.status, 'pending_review');
        assert.equal(row.approved_by_id, '');
      }
      // Incident contained and assessed through the gateway, waiting for the ANPD protocol.
      const incident = (await c.db.SecurityIncident.filter({ incident_number: 'DEMO-INC-002' }))[0];
      assert.equal(incident.status, 'notification');
      assert(incident.anpd_due_at > incident.detected_at);
      assert(!incident.anpd_notified_at);
    },
  );
  await t.test(
    'stock movements reconcile with balances and the partial payment reconciles with the source invoice',
    async () => {
      const balances = await c.db.InventoryBalance.list('id', 5000),
        movements = await c.db.InventoryMovement.list('id', 5000);
      for (const balance of balances) {
        let calculated = 0;
        for (const movement of movements.filter((row) => row.product_id === balance.product_id)) {
          if (
            movement.destination_location_id === balance.location_id &&
            ['receipt', 'transfer_in', 'return', 'opening', 'adjustment_plus'].includes(
              movement.movement_type,
            )
          )
            calculated += movement.quantity;
          if (
            movement.source_location_id === balance.location_id &&
            ['issue', 'transfer_out', 'adjustment_minus'].includes(movement.movement_type)
          )
            calculated -= movement.quantity;
        }
        assert.equal(balance.quantity, calculated);
        assert(calculated >= 0);
      }
      const payment = await c.db.ContractPayment.get(c.state.records['ContractPayment:medico']);
      const title = (await c.db.FinancialTitle.filter({ origin_entity_id: payment.id }))[0];
      assert.equal(payment.paid_value, 5000);
      assert.equal(payment.status, 'partial');
      assert.equal(title.settled_value, 5000);
      assert.equal(title.open_value, 15000);
      assert.equal(title.net_value, title.open_value + title.settled_value);
    },
  );
  await t.test(
    'clinical privacy and financial permissions remain enforced for ordinary staff',
    async () => {
      await assert.rejects(
        c.call(
          'financialCoreGateway',
          { action: 'dashboard', unitId: c.scope.unit_id },
          c.operators.solicitante,
        ),
        /Sem permissão financeira/,
      );
      await assert.rejects(
        c.call(
          'clinicalGateway',
          { action: 'patient_summary', unitId: c.scope.unit_id, patientId: c.patients[0].id },
          c.operators.solicitante,
        ),
        /clinical|clínic|acesso|permiss|concess/i,
      );
      const summary = await c.call(
        'clinicalGateway',
        { action: 'patient_summary', unitId: c.scope.unit_id, patientId: c.patients[0].id },
        c.presenter,
      );
      assert(summary.patient);
      const inbox = await c.call(
        'processInboxGateway',
        { action: 'workspace', unitId: c.scope.unit_id },
        c.people['Farmácia'],
      );
      assert(inbox);
    },
  );
  await t.test(
    'repeating the seed preserves edited fixtures, passwords, ledger entries and balances',
    async () => {
      const originalCredentials = JSON.stringify(c.state.credentials);
      await c.db.Patient.update(c.patients[0].id, { city: '[DEMO] Edição feita na apresentação' });
      const before = {};
      for (const name of [
        'User',
        'Process',
        'ProcessMovement',
        'ActionSignature',
        'InventoryMovement',
        'FinancialSettlement',
        'QueueTicket',
        'ClinicalRecord',
      ])
        before[name] = (await c.db[name].list('id', 5000)).length;
      const rerun = await seedDemo(app, directory);
      assert.equal(JSON.stringify(rerun.context.state.credentials), originalCredentials);
      assert.equal(
        (await c.db.Patient.get(c.patients[0].id)).city,
        '[DEMO] Edição feita na apresentação',
      );
      for (const [name, count] of Object.entries(before))
        assert.equal((await c.db[name].list('id', 5000)).length, count, name);
    },
  );
  await t.test(
    'seed refuses organizations that are not explicitly marked as demonstration',
    async () => {
      await c.db.Organization.update(c.organizationId, { name: 'Organização de produção' });
      await assert.rejects(seedDemo(app, directory), /organização local marcada/);
      assert.equal((await c.db.Department.list('id', 5000)).length, 37);
    },
  );
  assert.equal(remoteCalls, 0);
  assert.equal(report.counts.Patient, 12);
});
