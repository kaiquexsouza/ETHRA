import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ETHRA_CANONICAL_EVENT_TYPES,
  ETHRA_DOMAIN_NAMES,
  ETHRA_PRODUCT,
} from '../src/core/erp/productKernel.js';
import { createDomainEvent } from '../src/core/events/domainEvent.js';

test('ETHRA kernel declares all product domains present in src/modules', () => {
  const moduleDirectories = fs
    .readdirSync('src/modules', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual([...ETHRA_DOMAIN_NAMES].sort(), moduleDirectories);
  assert.equal(ETHRA_PRODUCT.name, 'ETHRA Hospital OS');
  assert.equal(ETHRA_PRODUCT.runtimeContractVersion, 1);
});

test('canonical ERP/HIS events remain provider-neutral and correlation-ready', () => {
  const event = createDomainEvent({
    eventId: 'evt-test-1',
    type: 'clinical.procedure.performed',
    sourceDomain: 'clinical',
    organizationId: 'org-test',
    unitId: 'unit-test',
    actorId: 'user-test',
    entityType: 'ClinicalRecord',
    entityId: 'record-test',
    payload: { procedure_code: 'TEST ONLY' },
  });
  assert.equal(event.event_id, 'evt-test-1');
  assert.equal(event.correlation_id, 'evt-test-1');
  assert.equal(event.organization_id, 'org-test');
  assert.equal(event.source_domain, 'clinical');
  assert.equal(event.payload.procedure_code, 'TEST ONLY');
  assert.equal('base44' in event, false);
});

test('canonical events reject missing tenant context or malformed type', () => {
  assert.throws(
    () =>
      createDomainEvent({
        type: 'invalid',
        sourceDomain: 'clinical',
        organizationId: 'org-test',
      }),
    /formato dominio\.acao/i,
  );
  assert.throws(
    () =>
      createDomainEvent({
        type: 'clinical.test',
        sourceDomain: 'clinical',
        organizationId: '',
      }),
    /Organização do evento é obrigatória/i,
  );
});

test('key hospital operating system event contracts are reserved centrally', () => {
  for (const eventType of [
    'clinical.procedure.performed',
    'medication.administered',
    'material.consumed',
    'billing.production.generated',
    'contract.formalized',
    'finance.title.settled',
  ])
    assert.ok(ETHRA_CANONICAL_EVENT_TYPES.includes(eventType));
});
