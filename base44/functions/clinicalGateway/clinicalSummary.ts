export const CLINICAL_LONGITUDINAL_TYPES = new Set([
  'initial_assessment',
  'medical_note',
  'nursing_note',
  'nursing_assessment',
  'nursing_diagnosis',
  'nursing_plan',
  'nursing_implementation',
  'nursing_evolution',
  'nursing_annotation',
  'allied_health_note',
  'diagnosis',
  'allergy',
  'vital_signs',
  'procedure',
  'prescription',
  'medication_administration',
  'order',
  'result',
  'discharge',
  'addendum',
  'other',
]);

const stamp = (record) =>
  Date.parse(record?.signed_at || record?.draft_saved_at || record?.authored_at || 0) || 0;
const isOfficial = (record) => ['signed', 'amended'].includes(String(record?.status || ''));

const latest = (records, type) =>
  [...records]
    .filter((record) => record.record_type === type && isOfficial(record))
    .sort((a, b) => stamp(b) - stamp(a))[0] || null;

const activeDiagnoses = (records) => {
  const latestByKey = new Map();
  for (const record of [...records].sort((a, b) => stamp(b) - stamp(a))) {
    if (record.record_type !== 'diagnosis' || !isOfficial(record)) continue;
    const content = record.content || {};
    const key = String(content.code || content.text || record.id || '')
      .trim()
      .toLowerCase();
    if (!key || latestByKey.has(key)) continue;
    latestByKey.set(key, record);
  }
  return [...latestByKey.values()].filter(
    (record) => record.content?.diagnosis_status !== 'resolved',
  );
};

const currentAllergies = (records) => {
  const latestBySubstance = new Map();
  for (const record of [...records].sort((a, b) => stamp(b) - stamp(a))) {
    if (record.record_type !== 'allergy' || !isOfficial(record)) continue;
    const substance = String(record.content?.substance || '')
      .trim()
      .toLowerCase();
    if (!substance || latestBySubstance.has(substance)) continue;
    latestBySubstance.set(substance, record);
  }
  return [...latestBySubstance.values()];
};

export function buildClinicalTimeline(records = [], visits = []) {
  const visitMap = new Map(visits.map((visit) => [visit.id, visit]));
  return records
    .filter((record) => isOfficial(record) && CLINICAL_LONGITUDINAL_TYPES.has(record.record_type))
    .map((record) => ({
      ...record,
      visit: visitMap.get(record.visit_id) || null,
    }))
    .sort((a, b) => stamp(b) - stamp(a));
}

export function buildClinicalSummary({ records = [], visits = [], currentVisit = null } = {}) {
  const validRecords = records.filter(isOfficial);
  const diagnoses = activeDiagnoses(validRecords);
  const allergies = currentAllergies(validRecords);
  const prescriptions = validRecords
    .filter((record) => record.record_type === 'prescription')
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, 8);
  const procedures = validRecords
    .filter((record) => record.record_type === 'procedure')
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, 8);
  const results = validRecords
    .filter((record) => record.record_type === 'result')
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, 8);
  const latestNotes = validRecords
    .filter((record) =>
      [
        'medical_note',
        'nursing_note',
        'nursing_evolution',
        'nursing_annotation',
        'allied_health_note',
      ].includes(record.record_type),
    )
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, 8);

  return {
    current_visit: currentVisit,
    latest_vitals: latest(validRecords, 'vital_signs'),
    active_diagnoses: diagnoses,
    allergies,
    prescriptions,
    procedures,
    results,
    latest_notes: latestNotes,
    last_discharge: latest(validRecords, 'discharge'),
    visits_count: visits.length,
    open_visits_count: visits.filter((visit) => visit.status === 'in_progress').length,
    signed_records_count: validRecords.length,
  };
}
