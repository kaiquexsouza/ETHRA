import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BPA_I_FIELDS,
  HEADER_FIELDS,
  controlField,
  renderBpaFile,
} from '../base44/functions/billingGateway/modules/bpaLayout.ts';
import { mapBpaILine } from '../base44/functions/billingGateway/modules/bpaExport.ts';

// TEST ONLY synthetic values. Procedure codes, CNES, CNS and CPF below are fictitious
// and are used only to check positions; they are not SIGTAP or registry data.
const at = (line, start, end) => line.slice(start - 1, end); // 1-based, inclusive (as the PDF)

const header = {
  cbc_mvm: '202611',
  cbc_rsp: 'TEST ONLY Organização Ção',
  cbc_sgl: 'DEV',
  cbc_cgccpf: '12345678000199',
  cbc_dst: 'TEST ONLY Secretaria Municipal',
  cbc_dst_in: 'M',
  cbc_versao: 'ETHRA 1.0',
};
const line = {
  prd_cnes: '1234567',
  prd_cmp: '202611',
  prd_cnsmed: '700000000000005',
  prd_cbo: '225125',
  prd_dtaten: '20261112',
  prd_pa: '0301010072',
  prd_cnspac: '898000000000009',
  prd_sexo: 'F',
  prd_idade: '63',
  prd_qt: '1',
  prd_naut: '',
  prd_nmpac: 'TEST ONLY PACIENTE',
  prd_dtnasc: '19630515',
  prd_raca: '03',
  prd_ine: '0000012345',
};

test('field table is contiguous and matches the official record sizes', () => {
  for (const [fields, length] of [
    [HEADER_FIELDS, 130],
    [BPA_I_FIELDS, 351],
  ]) {
    let next = 1;
    for (const field of fields) {
      assert.equal(field.start, next, field.name);
      next = field.end + 1;
    }
    assert.equal(next - 1, length);
  }
});

test('header and BPA-I record place every value at the official positions', () => {
  const file = renderBpaFile({ header, lines: [line] });
  const [headerLine, record, rest] = file.content.split('\r\n');
  assert.equal(rest, '');
  assert.equal(headerLine.length, 130);
  assert.equal(record.length, 351);
  assert.ok(file.content.endsWith('\r\n'));
  // Header (Layout_Exportacao_BPA.pdf, cabeçalho).
  assert.equal(at(headerLine, 1, 2), '01');
  assert.equal(at(headerLine, 3, 7), '#BPA#');
  assert.equal(at(headerLine, 8, 13), '202611');
  assert.equal(at(headerLine, 14, 19), '000001');
  assert.equal(at(headerLine, 20, 25), '000001');
  assert.equal(at(headerLine, 26, 29), String(controlField([line])));
  assert.equal(at(headerLine, 30, 59), 'TEST ONLY ORGANIZACAO CAO'.padEnd(30));
  assert.equal(at(headerLine, 66, 79), '12345678000199');
  assert.equal(at(headerLine, 120, 120), 'M');
  // BPA-I record.
  assert.equal(at(record, 1, 2), '03');
  assert.equal(at(record, 3, 9), '1234567');
  assert.equal(at(record, 10, 15), '202611');
  assert.equal(at(record, 16, 30), '700000000000005');
  assert.equal(at(record, 31, 36), '225125');
  assert.equal(at(record, 37, 44), '20261112');
  assert.equal(at(record, 45, 47), '001');
  assert.equal(at(record, 48, 49), '01');
  assert.equal(at(record, 50, 59), '0301010072');
  assert.equal(at(record, 60, 74), '898000000000009');
  assert.equal(at(record, 75, 75), 'F');
  assert.equal(at(record, 76, 81), '      ');
  assert.equal(at(record, 86, 88), '063');
  assert.equal(at(record, 89, 94), '000001');
  assert.equal(at(record, 110, 112), 'BPA');
  assert.equal(at(record, 113, 142), 'TEST ONLY PACIENTE'.padEnd(30));
  assert.equal(at(record, 143, 150), '19630515');
  assert.equal(at(record, 151, 152), '03');
  // Optional contact fields stay blank (data minimisation).
  assert.equal(at(record, 192, 328).trim(), '');
  assert.equal(at(record, 329, 338), '0000012345');
  assert.equal(at(record, 339, 349), '           ');
  assert.equal(file.content.length, 132 + 353);
});

test('control field follows the documented rule and sheets hold 99 lines', () => {
  const lines = Array.from({ length: 100 }, () => ({ ...line, prd_qt: '2' }));
  const expected = Number((BigInt('0301010072') * 100n + 200n) % 1111n) + 1111;
  assert.equal(controlField(lines), expected);
  assert.ok(expected >= 1111 && expected <= 2221);
  const file = renderBpaFile({ header, lines });
  const rows = file.content.split('\r\n');
  assert.equal(file.sheets, 2);
  assert.equal(at(rows[0], 20, 25), '000002');
  assert.equal(at(rows[99], 45, 49), '00199');
  assert.equal(at(rows[100], 45, 49), '00201');
});

test('values that do not fit are refused instead of silently cut', () => {
  assert.throws(() => renderBpaFile({ header, lines: [{ ...line, prd_cnes: '12345678' }] }));
  assert.throws(() => renderBpaFile({ header, lines: [{ ...line, prd_qt: 'abc' }] }));
});

const event = {
  cnes: '1234567',
  competence: '2026-11',
  billing_type: 'BPA_I',
  performed_at: '2026-11-12T13:00:00Z',
  professional_cns: '700000000000005',
  cbo: '225125',
  procedure_code: '0301010072',
  quantity: 1,
  authorization_number: '',
};

test('patient is identified by CNS or CPF, never both, and nothing is invented', () => {
  const both = mapBpaILine(event, {
    full_name: 'Pessoa',
    birth_date: '1963-05-15',
    cns: '898000000000009',
    cpf: '12345678909',
    sex: 'F',
  });
  assert.equal(both.values.prd_cnspac, '898000000000009');
  assert.equal(both.values.prd_cpf_pcnte, '');
  const cpfOnly = mapBpaILine(event, { full_name: 'Pessoa', cpf: '12345678909' });
  assert.equal(cpfOnly.values.prd_cnspac, '');
  assert.equal(cpfOnly.values.prd_cpf_pcnte, '12345678909');
  // Race/colour and INE are required by the layout but not held by ETHRA: pending.
  assert.equal(both.values.prd_raca, '');
  assert.ok(both.pending.some((item) => /raça\/cor/.test(item)));
  assert.ok(both.pending.some((item) => /INE/.test(item)));
  const none = mapBpaILine(event, { full_name: 'Pessoa' }, { ine: '12345' });
  assert.ok(none.pending.some((item) => /CNS ou CPF/.test(item)));
  assert.ok(!none.pending.some((item) => /INE/.test(item)));
});

import { exportBpaFile } from '../base44/functions/billingGateway/modules/bpaExport.ts';
import { storage } from './hospital-operations-fixture.mjs';

function billingStore({ batch = {}, patient = {}, eventPatch = {} } = {}) {
  return storage({
    Organization: [
      { id: 'TEST-ORG', status: 'active', name: 'TEST ONLY Org', cnpj: '12345678000199' },
    ],
    Unit: [
      {
        id: 'TEST-UNIT',
        organization_id: 'TEST-ORG',
        code: 'DEV',
        status: 'active',
        cnes: '1234567',
      },
    ],
    Patient: [
      {
        id: 'PAT',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        medical_record_number: 'TEST-1',
        full_name: 'TEST ONLY Paciente',
        birth_date: '1963-05-15',
        status: 'active',
        cns: '898000000000009',
        sex: 'F',
        ...patient,
      },
    ],
    BillingBatch: [
      {
        id: 'BATCH',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        batch_number: 'L-001',
        competence: '2026-11',
        payer_type: 'SUS',
        billing_type: 'BPA_I',
        status: 'ready',
        assembly_status: 'complete',
        total_events: 1,
        created_by_id: 'u',
        created_at: '2026-11-13T10:00:00Z',
        ...batch,
      },
    ],
    BillingEvent: [
      {
        id: 'EV',
        organization_id: 'TEST-ORG',
        unit_id: 'TEST-UNIT',
        patient_id: 'PAT',
        visit_id: 'V',
        batch_id: 'BATCH',
        payer_type: 'SUS',
        status: 'submitted',
        procedure_name: 'TEST ONLY',
        created_at: '2026-11-13T10:00:00Z',
        created_by_id: 'u',
        ...event,
        ...eventPatch,
      },
    ],
  });
}
const admin = { admin: true, user: { id: 'adm', full_name: 'TEST ONLY Admin' } };
const destination = { batchId: 'BATCH', destinationName: 'TEST ONLY SMS', destinationType: 'M' };

test('export refuses unchecked batches and other instruments', async () => {
  await assert.rejects(
    exportBpaFile(billingStore({ batch: { status: 'validation' } }).db, admin, destination),
    { status: 409 },
  );
  await assert.rejects(
    exportBpaFile(billingStore({ batch: { billing_type: 'APAC' } }).db, admin, destination),
    { status: 409 },
  );
  await assert.rejects(
    exportBpaFile(billingStore().db, admin, { batchId: 'BATCH', destinationName: 'X' }),
    /municipal \(M\) ou estadual \(E\)/,
  );
});

test('pending required data produces a checklist and no file at all', async () => {
  const store = billingStore();
  const result = await exportBpaFile(store.db, admin, destination);
  assert.equal(result.ready, false);
  assert.equal(result.file, null);
  assert.equal(result.official_submission, false);
  assert.equal(result.pending[0].event_id, 'EV');
  assert.ok(result.pending[0].missing.some((item) => /raça\/cor/.test(item)));
  assert.equal(store.state.AuditLedgerEvent?.length || 0, 0);
  assert.equal(result.layout.published_at, '2026-07-09');
});

test('complete data generates the audited file without any transmission', async () => {
  const store = billingStore({ patient: { race_color: '03' } });
  const result = await exportBpaFile(store.db, admin, { ...destination, ine: '12345' });
  assert.equal(result.ready, true, JSON.stringify(result.pending));
  assert.equal(result.official_submission, false);
  assert.match(result.file.name, /^BPA-I_DEV_202611_L-001\.txt$/);
  const [headerLine, record] = result.file.content.split('\r\n');
  assert.equal(headerLine.length, 130);
  assert.equal(record.length, 351);
  assert.equal(headerLine.slice(119, 120), 'M');
  assert.equal(record.slice(150, 152), '03');
  assert.equal(record.slice(328, 338), '0000012345');
  assert.equal(store.state.AuditLedgerEvent.length, 1);
  assert.equal(store.state.AuditLedgerEvent[0].event_type, 'billing_bpa_file_generated');
  assert.equal(store.state.AuditLedgerEvent[0].chain_status, 'valid');
  assert.equal(store.state.AuditLedgerEvent[0].snapshot.new_data.official_submission, false);
  // The batch is not marked as submitted: generating a file is not a transmission.
  assert.equal(store.state.BillingBatch[0].status, 'ready');
  assert.equal(store.state.BillingBatch[0].submitted_at, undefined);
});
