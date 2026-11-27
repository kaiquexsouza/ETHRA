import { ethraRuntime } from '@/platform/runtime';

const unwrap = (response) => response?.data || response || {};
const commandId = (prefix) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;

async function invoke(action, payload = {}) {
  const response = await ethraRuntime.functions.invoke('privacyGateway', { action, ...payload });
  const data = unwrap(response);
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function loadPrivacyData({ organizationId = '' } = {}) {
  const data = await invoke('list', { organizationId });
  return {
    activities: data.activities || [],
    cases: data.cases || [],
    policies: data.policies || [],
    incidents: data.incidents || [],
  };
}

export async function createProcessingActivity({ organizationId, payload }) {
  const data = await invoke('create_activity', {
    organizationId,
    commandId: commandId('PRIV-ACT'),
    payload,
  });
  return data.row;
}

export async function createDataProtectionCase({ organizationId, payload }) {
  const data = await invoke('create_case', {
    organizationId,
    commandId: commandId('PRIV-CASE'),
    payload,
  });
  return data.row;
}

export async function createRetentionPolicy({ organizationId, payload }) {
  const data = await invoke('create_retention_policy', {
    organizationId,
    commandId: commandId('PRIV-RET'),
    payload,
  });
  return data.row;
}

export async function createSecurityIncident({ organizationId, payload }) {
  const data = await invoke('create_incident', {
    organizationId,
    commandId: commandId('PRIV-INC'),
    payload,
  });
  return data.row;
}

/**
 * One step of the incident response: contain, assess, notify (anpd | data_subjects) or close.
 * The server validates the order, computes the ANPD deadline and signs each step.
 */
export async function advanceSecurityIncident({ organizationId, id, step, ...fields }) {
  return invoke('advance_incident', {
    organizationId,
    commandId: commandId('PRIV-INC-STEP'),
    payload: { id, step, ...fields },
  });
}

/** Clinical record retention metadata (counts, due-for-review, legal hold); no clinical content. */
export async function loadClinicalRetention({ organizationId = '' } = {}) {
  return invoke('clinical_retention_overview', { organizationId });
}

/** Places or releases the legal hold on every official record of one patient (signed, audited). */
export async function setClinicalLegalHold({ organizationId, medicalRecordNumber, hold, reason }) {
  return invoke('set_clinical_legal_hold', {
    organizationId,
    commandId: commandId('PRIV-HOLD'),
    payload: { medical_record_number: medicalRecordNumber, hold, reason },
  });
}

/** Who accessed one patient's record (metadata only); the query itself is logged. */
export async function loadClinicalAccessReport({ organizationId = '', medicalRecordNumber, days }) {
  return invoke('clinical_access_report', {
    organizationId,
    payload: { medical_record_number: medicalRecordNumber, days },
  });
}

/** Emergency (break-glass) accesses pending review, plus the latest reviewed ones. */
export async function loadBreakGlassQueue({ organizationId = '' } = {}) {
  return invoke('break_glass_queue', { organizationId });
}

/** Validates or questions an emergency access, with mandatory notes (signed, audited). */
export async function reviewBreakGlass({ organizationId, id, decision, notes }) {
  return invoke('review_break_glass', {
    organizationId,
    commandId: commandId('PRIV-BG'),
    payload: { id, decision, notes },
  });
}
