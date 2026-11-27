import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['base44/functions/clinicalGateway/clinicalSummary.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  logLevel: 'silent',
});
const moduleUrl =
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64');
const { buildClinicalSummary, buildClinicalTimeline } = await import(moduleUrl);

const visits = [
  {
    id: 'visit-new',
    visit_number: 'ATD-NEW',
    status: 'in_progress',
    started_at: '2026-09-21T10:00:00.000Z',
  },
  {
    id: 'visit-old',
    visit_number: 'ATD-OLD',
    status: 'completed',
    started_at: '2026-08-01T10:00:00.000Z',
  },
];

test('clinical timeline combines signed records across visits and preserves visit context', () => {
  const records = [
    {
      id: 'old-note',
      visit_id: 'visit-old',
      record_type: 'medical_note',
      content: { text: 'TEST ONLY historical note' },
      signed_at: '2026-08-01T12:00:00.000Z',
      status: 'signed',
    },
    {
      id: 'new-vitals',
      visit_id: 'visit-new',
      record_type: 'vital_signs',
      content: { heart_rate: 80 },
      signed_at: '2026-09-21T11:00:00.000Z',
      status: 'signed',
    },
  ];
  const timeline = buildClinicalTimeline(records, visits);
  assert.deepEqual(
    timeline.map((row) => row.id),
    ['new-vitals', 'old-note'],
  );
  assert.equal(timeline[0].visit.visit_number, 'ATD-NEW');
  assert.equal(timeline[1].visit.visit_number, 'ATD-OLD');
});

test('entered-in-error record is excluded from longitudinal summary and timeline', () => {
  const records = [
    {
      id: 'bad-allergy',
      visit_id: 'visit-new',
      record_type: 'allergy',
      content: { substance: 'TEST ONLY Wrong Allergy' },
      signed_at: '2026-09-21T12:00:00.000Z',
      status: 'entered_in_error',
    },
  ];
  const summary = buildClinicalSummary({ records, visits, currentVisit: visits[0] });
  assert.equal(summary.allergies.length, 0);
  assert.equal(buildClinicalTimeline(records, visits).length, 0);
});

test('resolved diagnosis does not remain in active problem summary', () => {
  const records = [
    {
      id: 'diagnosis-old',
      visit_id: 'visit-old',
      record_type: 'diagnosis',
      content: {
        code: 'Z000',
        text: 'TEST ONLY Condition',
        diagnosis_status: 'confirmed',
      },
      signed_at: '2026-08-01T12:00:00.000Z',
      status: 'signed',
    },
    {
      id: 'diagnosis-resolved',
      visit_id: 'visit-new',
      record_type: 'diagnosis',
      content: {
        code: 'Z000',
        text: 'TEST ONLY Condition',
        diagnosis_status: 'resolved',
      },
      signed_at: '2026-09-21T12:00:00.000Z',
      status: 'signed',
    },
  ];
  const summary = buildClinicalSummary({ records, visits, currentVisit: visits[0] });
  assert.equal(summary.active_diagnoses.length, 0);
});

test('latest allergy per substance is longitudinal and not limited to current visit', () => {
  const records = [
    {
      id: 'allergy-old',
      visit_id: 'visit-old',
      record_type: 'allergy',
      content: { substance: 'TEST ONLY Agent', severity: 'mild' },
      signed_at: '2026-08-01T12:00:00.000Z',
      status: 'signed',
    },
    {
      id: 'allergy-new',
      visit_id: 'visit-new',
      record_type: 'allergy',
      content: { substance: 'TEST ONLY Agent', severity: 'severe' },
      signed_at: '2026-09-21T12:00:00.000Z',
      status: 'signed',
    },
  ];
  const summary = buildClinicalSummary({ records, visits, currentVisit: visits[0] });
  assert.equal(summary.allergies.length, 1);
  assert.equal(summary.allergies[0].id, 'allergy-new');
  assert.equal(summary.allergies[0].content.severity, 'severe');
});

test('summary selects latest vital sign independently from current episode', () => {
  const records = [
    {
      id: 'vitals-old',
      visit_id: 'visit-old',
      record_type: 'vital_signs',
      content: { heart_rate: 70 },
      signed_at: '2026-08-01T12:00:00.000Z',
      status: 'signed',
    },
    {
      id: 'vitals-new',
      visit_id: 'visit-new',
      record_type: 'vital_signs',
      content: { heart_rate: 82 },
      signed_at: '2026-09-21T12:00:00.000Z',
      status: 'signed',
    },
  ];
  const summary = buildClinicalSummary({ records, visits, currentVisit: visits[0] });
  assert.equal(summary.latest_vitals.id, 'vitals-new');
  assert.equal(summary.visits_count, 2);
  assert.equal(summary.open_visits_count, 1);
});
