// FHIR R4 (4.0.1) clinical document of one encounter, plus a structural validator.
// Identifier systems and profiles follow SES-GO Core 1.1.0 (draft, 2025-11-26) only where the
// data meets them; nothing here is transmitted, and RNDS models are not claimed.

export const FHIR_VERSION = '4.0.1';
export const SES_GO = {
  ig: 'https://fhir.saude.go.gov.br/r4/core/ImplementationGuide/br.go.ses.core',
  version: '1.1.0',
  status: 'draft',
  cns: 'https://fhir.saude.go.gov.br/sid/cns',
  cpf: 'https://fhir.saude.go.gov.br/sid/cpf',
  cnes: 'https://fhir.saude.go.gov.br/sid/cnes',
  patient: 'https://fhir.saude.go.gov.br/r4/core/StructureDefinition/individuo',
  practitioner: 'https://fhir.saude.go.gov.br/r4/core/StructureDefinition/profissional',
  organization: 'https://fhir.saude.go.gov.br/r4/core/StructureDefinition/estabelecimento-saude',
};
const ETHRA = 'urn:ethra';

const RECORD_LABELS: Record<string, string> = {
  initial_assessment: 'Avaliação inicial',
  triage: 'Triagem assistencial',
  medical_note: 'Evolução médica',
  nursing_note: 'Registro de enfermagem',
  nursing_assessment: 'Avaliação de Enfermagem',
  nursing_diagnosis: 'Diagnóstico de Enfermagem',
  nursing_plan: 'Planejamento de Enfermagem',
  nursing_implementation: 'Implementação de Enfermagem',
  nursing_evolution: 'Evolução de Enfermagem',
  nursing_annotation: 'Anotação de Enfermagem',
  allied_health_note: 'Evolução multiprofissional',
  diagnosis: 'Diagnóstico',
  allergy: 'Alergia',
  vital_signs: 'Sinais vitais',
  procedure: 'Procedimento',
  prescription: 'Prescrição',
  medication_administration: 'Administração de medicamento',
  order: 'Solicitação',
  result: 'Resultado',
  discharge: 'Alta',
  addendum: 'Adendo',
  other: 'Outro',
};
const FIELD_LABELS: Record<string, string> = {
  text: 'Texto',
  chief_complaint: 'Queixa principal',
  history: 'História',
  assessment: 'Avaliação',
  diagnosis: 'Diagnóstico',
  goals: 'Objetivos',
  interventions: 'Intervenções',
  implementation: 'Implementação',
  outcomes: 'Resultados',
  plan: 'Plano',
  risks: 'Riscos',
  current_medications: 'Medicamentos em uso',
  devices: 'Dispositivos',
  procedure_code: 'Código do procedimento',
  procedure_name: 'Procedimento',
  quantity: 'Quantidade',
  terminology_system: 'Sistema de linguagem',
  code: 'Código',
  priority_label: 'Classificação',
  pain_score: 'Escala de dor',
};
// Internal bookkeeping, not clinical content.
const HIDDEN = new Set(['source', 'based_on_record_id', 'based_on_record_type']);

// Human-readable time for narrative titles; the data itself keeps the ISO instant.
const brasilia = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso));
const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const narrative = (lines: string[]) => ({
  status: 'generated',
  div: `<div xmlns="http://www.w3.org/1999/xhtml">${lines.map((l) => `<p>${escapeXml(l)}</p>`).join('')}</div>`,
});

/** Plain text of a record's content, in a stable order (the FHIR attachment data). */
export function recordText(content: any) {
  return Object.keys(content || {})
    .filter((key) => !HIDDEN.has(key))
    .sort()
    .map((key) => [key, content[key]])
    .filter(
      ([, value]) =>
        ['string', 'number', 'boolean'].includes(typeof value) && String(value).trim() !== '',
    )
    .map(([key, value]) => `${FIELD_LABELS[key] || key}: ${String(value).trim()}`)
    .join('\n');
}

function base64(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const genderOf = (sex: string) =>
  ({ female: 'female', male: 'male', other: 'other' })[String(sex || '')] || 'unknown';

const encounterStatus = (status: string) =>
  ['completed', 'closed'].includes(status)
    ? 'finished'
    : status === 'cancelled'
      ? 'cancelled'
      : status === 'scheduled' || status === 'waiting'
        ? 'planned'
        : 'in-progress';

const ENCOUNTER_CLASS: Record<string, [string, string]> = {
  outpatient: ['AMB', 'ambulatory'],
  emergency: ['EMER', 'emergency'],
  inpatient: ['IMP', 'inpatient encounter'],
  observation: ['OBSENC', 'observation encounter'],
};

/**
 * Builds a FHIR R4 `document` Bundle for one encounter: Composition, Patient, Encounter,
 * Organization, Practitioners, one DocumentReference per official record and one Provenance
 * per record (who signed and when). `uuid` is injectable for deterministic tests.
 */
export async function buildFhirDocument({
  patient,
  unit,
  visit,
  records,
  signatures = [],
  generatedAt,
  author,
  uuid = () => crypto.randomUUID(),
}: any) {
  const ref = new Map<string, string>();
  const idFor = (key: string) => {
    if (!ref.has(key)) ref.set(key, uuid());
    return ref.get(key) as string;
  };
  const entries: any[] = [];
  const add = (key: string, resource: any) => {
    const id = idFor(key);
    entries.push({ fullUrl: `urn:uuid:${id}`, resource: { ...resource, id } });
    return `urn:uuid:${id}`;
  };
  const profiles: string[] = [];
  const warnings: string[] = [];

  // Patient: the SES-GO "Indivíduo" profile requires exactly CPF + CNS.
  const patientIdentifiers = [
    patient.cpf ? { system: SES_GO.cpf, value: String(patient.cpf).replace(/\D/g, '') } : null,
    patient.cns ? { system: SES_GO.cns, value: String(patient.cns).replace(/\D/g, '') } : null,
  ].filter(Boolean);
  const patientProfiled = patientIdentifiers.length === 2;
  if (patientProfiled) profiles.push(SES_GO.patient);
  else warnings.push('Paciente sem CPF e CNS juntos: perfil SES-GO "Indivíduo" não aplicado.');
  const patientRef = add(`Patient/${patient.id}`, {
    resourceType: 'Patient',
    ...(patientProfiled ? { meta: { profile: [SES_GO.patient] } } : {}),
    identifier: [
      ...patientIdentifiers,
      ...(patientProfiled || !patient.medical_record_number
        ? []
        : [{ system: `${ETHRA}:prontuario:${unit.id}`, value: patient.medical_record_number }]),
    ],
    name: [{ text: patient.social_name || patient.full_name }],
    gender: genderOf(patient.sex),
    ...(patient.birth_date ? { birthDate: String(patient.birth_date).slice(0, 10) } : {}),
  });

  // Organization: "Estabelecimento de Saúde" requires the CNES.
  const cnes = String(unit.cnes || '').replace(/\D/g, '');
  if (cnes) profiles.push(SES_GO.organization);
  else warnings.push('Unidade sem CNES: perfil SES-GO "Estabelecimento de Saúde" não aplicado.');
  const orgRef = add(`Organization/${unit.id}`, {
    resourceType: 'Organization',
    ...(cnes ? { meta: { profile: [SES_GO.organization] } } : {}),
    identifier: cnes
      ? [{ system: SES_GO.cnes, value: cnes }]
      : [{ system: `${ETHRA}:unidade`, value: unit.code || unit.id }],
    name: unit.name || unit.code || 'Unidade',
  });

  const [classCode, classDisplay] = ENCOUNTER_CLASS[visit.visit_type] || ['AMB', 'ambulatory'];
  const encounterRef = add(`Encounter/${visit.id}`, {
    resourceType: 'Encounter',
    identifier: visit.visit_number
      ? [{ system: `${ETHRA}:atendimento:${unit.id}`, value: visit.visit_number }]
      : [],
    status: encounterStatus(String(visit.status || '')),
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: classCode,
      display: classDisplay,
    },
    subject: { reference: patientRef },
    ...(visit.started_at || visit.ended_at
      ? {
          period: {
            ...(visit.started_at ? { start: visit.started_at } : {}),
            ...(visit.ended_at ? { end: visit.ended_at } : {}),
          },
        }
      : {}),
    serviceProvider: { reference: orgRef },
  });

  // Practitioners from the professional snapshot frozen on each record.
  const practitionerRef = (record: any) => {
    const snap = record.professional_snapshot || {};
    const key = `Practitioner/${record.professional_id || record.author_user_id}`;
    if (ref.has(key)) return `urn:uuid:${ref.get(key)}`;
    const cns = String(snap.cns || '').replace(/\D/g, '');
    if (cns && !profiles.includes(SES_GO.practitioner)) profiles.push(SES_GO.practitioner);
    return add(key, {
      resourceType: 'Practitioner',
      ...(cns ? { meta: { profile: [SES_GO.practitioner] } } : {}),
      identifier: cns
        ? [{ system: SES_GO.cns, value: cns }]
        : [{ system: `${ETHRA}:usuario`, value: String(record.author_user_id || '') }],
      name: [{ text: snap.professional_name || record.author_name || 'Profissional' }],
      ...(snap.council && snap.council_number
        ? {
            qualification: [
              {
                identifier: [
                  {
                    system: `${ETHRA}:conselho:${String(snap.council).toLowerCase()}:${String(snap.council_uf || '').toLowerCase()}`,
                    value: String(snap.council_number),
                  },
                ],
                code: { text: `${snap.council}${snap.council_uf ? `-${snap.council_uf}` : ''}` },
              },
            ],
          }
        : {}),
    });
  };

  const official = records
    .filter(
      (r: any) =>
        r.visit_id === visit.id && ['signed', 'amended', 'entered_in_error'].includes(r.status),
    )
    .sort((a: any, b: any) => String(a.signed_at || '').localeCompare(String(b.signed_at || '')));
  const sections: any[] = [];
  for (const record of official) {
    const label = RECORD_LABELS[record.record_type] || record.record_type;
    const text = recordText(record.content);
    const data = new TextEncoder().encode(text);
    const sha1 = base64(new Uint8Array(await crypto.subtle.digest('SHA-1', data)));
    const author = practitionerRef(record);
    const docRef = add(`DocumentReference/${record.id}`, {
      resourceType: 'DocumentReference',
      identifier: [
        { system: `${ETHRA}:registro-clinico`, value: record.id },
        ...(record.payload_hash
          ? [{ system: `${ETHRA}:registro-clinico:sha256`, value: record.payload_hash }]
          : []),
      ],
      status: record.status === 'entered_in_error' ? 'entered-in-error' : 'current',
      docStatus: record.status === 'amended' ? 'amended' : 'final',
      type: { text: label },
      subject: { reference: patientRef },
      date: record.signed_at,
      author: [{ reference: author }],
      ...(record.amends_record_id && ref.has(`DocumentReference/${record.amends_record_id}`)
        ? {
            relatesTo: [
              {
                code: 'appends',
                target: {
                  reference: `urn:uuid:${ref.get(`DocumentReference/${record.amends_record_id}`)}`,
                },
              },
            ],
          }
        : {}),
      content: [
        {
          attachment: {
            contentType: 'text/plain; charset=utf-8',
            language: 'pt-BR',
            data: base64(data),
            hash: sha1,
            title: label,
            creation: record.event_occurred_at || record.signed_at,
          },
        },
      ],
      context: { encounter: [{ reference: encounterRef }] },
    });
    const signature =
      signatures.find(
        (s: any) =>
          s.entity_id === record.id && s.action_type !== 'clinical_record_qualified_signed',
      ) || {};
    add(`Provenance/${record.id}`, {
      resourceType: 'Provenance',
      target: [{ reference: docRef }],
      ...(record.is_retroactive && record.event_occurred_at
        ? { occurredDateTime: record.event_occurred_at }
        : {}),
      recorded: record.signed_at,
      agent: [
        {
          type: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/provenance-participant-type',
                code: 'author',
              },
            ],
          },
          who: { reference: author },
        },
      ],
      signature: [
        {
          type: [
            {
              system: 'urn:iso-astm:E1762-95:2013',
              code: '1.2.840.10065.1.12.1.1',
              display: "Author's Signature",
            },
          ],
          when: signature.signed_at || record.signed_at,
          who: { reference: author },
        },
      ],
    });
    sections.push({
      title: `${label} — ${brasilia(record.signed_at)}`,
      text: narrative([
        `${label}${record.status === 'entered_in_error' ? ' (inativado: lançado em erro)' : ''}`,
        ...text.split('\n'),
      ]),
      entry: [{ reference: docRef }],
    });
  }
  if (!official.length) warnings.push('Atendimento sem registros oficiais assinados.');

  const authorRef = official.length ? practitionerRef(official[official.length - 1]) : orgRef;
  const compositionId = uuid();
  const composition = {
    fullUrl: `urn:uuid:${compositionId}`,
    resource: {
      resourceType: 'Composition',
      id: compositionId,
      status: 'final',
      type: {
        coding: [
          { system: 'http://loinc.org', code: '34133-9', display: 'Summary of episode note' },
        ],
      },
      subject: { reference: patientRef },
      encounter: { reference: encounterRef },
      date: generatedAt,
      author: [{ reference: authorRef }],
      title: `Resumo do atendimento ${visit.visit_number || ''}`.trim(),
      custodian: { reference: orgRef },
      section: sections.length
        ? sections
        : [
            {
              title: 'Sem registros',
              text: narrative(['Nenhum registro oficial assinado.']),
              emptyReason: {
                coding: [
                  {
                    system: 'http://terminology.hl7.org/CodeSystem/list-empty-reason',
                    code: 'nilknown',
                  },
                ],
              },
            },
          ],
    },
  };
  return {
    bundle: {
      resourceType: 'Bundle',
      meta: { lastUpdated: generatedAt },
      identifier: { system: `${ETHRA}:documento-fhir`, value: uuid() },
      type: 'document',
      timestamp: generatedAt,
      entry: [composition, ...entries],
    },
    profiles,
    warnings,
    exported_by: author || '',
  };
}

// --- Structural validation of what this module emits (base FHIR R4 rules) -------------------

const UUID = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ID = /^[A-Za-z0-9\-.]{1,64}$/;
const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const DATETIME =
  /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?(Z|[+-]((0\d|1[0-3]):[0-5]\d|14:00)))?)?)?$/;
const INSTANT =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?(Z|[+-]((0\d|1[0-3]):[0-5]\d|14:00))$/;
const URI = /^(urn:[a-z0-9][a-z0-9-]{0,31}:\S+|https?:\/\/\S+)$/i;

// Top-level elements allowed per resource (R4), limited to the resources this module emits.
const ELEMENTS: Record<string, string[]> = {
  Bundle: [
    'resourceType',
    'id',
    'meta',
    'identifier',
    'type',
    'timestamp',
    'total',
    'link',
    'entry',
    'signature',
  ],
  Composition: [
    'resourceType',
    'id',
    'meta',
    'text',
    'identifier',
    'status',
    'type',
    'category',
    'subject',
    'encounter',
    'date',
    'author',
    'title',
    'confidentiality',
    'attester',
    'custodian',
    'relatesTo',
    'event',
    'section',
  ],
  Patient: [
    'resourceType',
    'id',
    'meta',
    'text',
    'extension',
    'identifier',
    'active',
    'name',
    'telecom',
    'gender',
    'birthDate',
    'deceasedBoolean',
    'deceasedDateTime',
    'address',
    'maritalStatus',
    'contact',
    'communication',
    'managingOrganization',
  ],
  Encounter: [
    'resourceType',
    'id',
    'meta',
    'text',
    'identifier',
    'status',
    'statusHistory',
    'class',
    'type',
    'serviceType',
    'priority',
    'subject',
    'participant',
    'period',
    'reasonCode',
    'diagnosis',
    'hospitalization',
    'location',
    'serviceProvider',
    'partOf',
  ],
  Organization: [
    'resourceType',
    'id',
    'meta',
    'text',
    'identifier',
    'active',
    'type',
    'name',
    'alias',
    'telecom',
    'address',
    'partOf',
  ],
  Practitioner: [
    'resourceType',
    'id',
    'meta',
    'text',
    'identifier',
    'active',
    'name',
    'telecom',
    'address',
    'gender',
    'birthDate',
    'qualification',
  ],
  DocumentReference: [
    'resourceType',
    'id',
    'meta',
    'text',
    'masterIdentifier',
    'identifier',
    'status',
    'docStatus',
    'type',
    'category',
    'subject',
    'date',
    'author',
    'authenticator',
    'custodian',
    'relatesTo',
    'description',
    'securityLabel',
    'content',
    'context',
  ],
  Provenance: [
    'resourceType',
    'id',
    'meta',
    'text',
    'target',
    'occurredPeriod',
    'occurredDateTime',
    'recorded',
    'policy',
    'location',
    'reason',
    'activity',
    'agent',
    'entity',
    'signature',
  ],
};
const VALUES: Record<string, string[]> = {
  'Composition.status': ['preliminary', 'final', 'amended', 'entered-in-error'],
  'Encounter.status': [
    'planned',
    'arrived',
    'triaged',
    'in-progress',
    'onleave',
    'finished',
    'cancelled',
    'entered-in-error',
    'unknown',
  ],
  'Patient.gender': ['male', 'female', 'other', 'unknown'],
  'DocumentReference.status': ['current', 'superseded', 'entered-in-error'],
  'DocumentReference.docStatus': ['preliminary', 'final', 'amended', 'entered-in-error'],
};

/** Returns { valid, errors, warnings } for a document Bundle produced by buildFhirDocument. */
export function validateFhirDocument(bundle: any) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (path: string, message: string) => errors.push(`${path}: ${message}`);
  if (bundle?.resourceType !== 'Bundle')
    return { valid: false, errors: ['Bundle: resourceType deve ser Bundle'], warnings };
  for (const key of Object.keys(bundle))
    if (!ELEMENTS.Bundle.includes(key)) err('Bundle', `elemento desconhecido "${key}"`);
  if (bundle.type !== 'document') err('Bundle.type', 'deve ser "document"');
  if (!bundle.identifier?.system || !bundle.identifier?.value)
    err('Bundle.identifier', 'obrigatório em documento (bdl-9)');
  if (!INSTANT.test(String(bundle.timestamp || '')))
    err('Bundle.timestamp', 'obrigatório, formato instant (bdl-10)');
  const entries = Array.isArray(bundle.entry) ? bundle.entry : [];
  if (!entries.length) err('Bundle.entry', 'vazio');
  if (entries[0]?.resource?.resourceType !== 'Composition')
    err('Bundle.entry[0]', 'deve ser Composition (bdl-11)');

  const fullUrls = new Set<string>();
  entries.forEach((entry: any, i: number) => {
    const path = `Bundle.entry[${i}]`;
    if (!UUID.test(String(entry.fullUrl || '')))
      err(`${path}.fullUrl`, 'deve ser urn:uuid com UUID válido');
    if (fullUrls.has(entry.fullUrl)) err(`${path}.fullUrl`, 'duplicado (bdl-7)');
    fullUrls.add(entry.fullUrl);
    const r = entry.resource;
    if (!r?.resourceType) return err(`${path}.resource`, 'ausente');
    if (!ID.test(String(r.id || ''))) err(`${path}.resource.id`, 'id FHIR inválido');
    if (entry.fullUrl !== `urn:uuid:${r.id}`)
      err(`${path}.fullUrl`, 'não corresponde ao id do recurso');
    const allowed = ELEMENTS[r.resourceType];
    if (!allowed) return err(path, `tipo ${r.resourceType} não suportado pelo validador`);
    for (const key of Object.keys(r))
      if (!allowed.includes(key)) err(`${r.resourceType}`, `elemento desconhecido "${key}"`);
    for (const [field, values] of Object.entries(VALUES)) {
      const [type, element] = field.split('.');
      if (type === r.resourceType && r[element] !== undefined && !values.includes(r[element]))
        err(field, `valor "${r[element]}" fora do conjunto obrigatório`);
    }
    for (const id of r.identifier
      ? Array.isArray(r.identifier)
        ? r.identifier
        : [r.identifier]
      : [])
      if (!URI.test(String(id.system || '')) || !String(id.value || '').trim())
        err(`${r.resourceType}.identifier`, 'system (URI) e value obrigatórios');
    const need = (cond: boolean, element: string, message = 'obrigatório') => {
      if (!cond) err(`${r.resourceType}.${element}`, message);
    };
    if (r.resourceType === 'Composition') {
      need(Boolean(r.status), 'status');
      need(Boolean(r.type?.coding?.length || r.type?.text), 'type');
      need(Boolean(r.subject?.reference), 'subject');
      need(DATETIME.test(String(r.date || '')), 'date', 'obrigatório, formato dateTime');
      need(Array.isArray(r.author) && r.author.length > 0, 'author');
      need(Boolean(String(r.title || '').trim()), 'title');
      for (const [s, section] of (r.section || []).entries()) {
        need(
          String(section.text?.div || '').startsWith('<div xmlns="http://www.w3.org/1999/xhtml">'),
          `section[${s}].text.div`,
          'narrativa XHTML obrigatória',
        );
        need(
          Boolean(section.entry?.length || section.emptyReason),
          `section[${s}]`,
          'entry ou emptyReason (cmp-2)',
        );
      }
    }
    if (r.resourceType === 'Patient' && r.birthDate !== undefined)
      need(DATE.test(r.birthDate), 'birthDate', 'formato date');
    if (r.resourceType === 'Encounter') {
      need(Boolean(r.status), 'status');
      need(Boolean(r.class?.system && r.class?.code), 'class', 'Coding obrigatório');
      for (const k of ['start', 'end'])
        if (r.period?.[k] !== undefined)
          need(DATETIME.test(r.period[k]), `period.${k}`, 'formato dateTime');
    }
    if (r.resourceType === 'DocumentReference') {
      need(Boolean(r.status), 'status');
      need(Array.isArray(r.content) && r.content.length > 0, 'content');
      for (const c of r.content || []) {
        need(Boolean(c.attachment?.contentType), 'content.attachment.contentType');
        if (c.attachment?.hash !== undefined)
          need(
            /^[A-Za-z0-9+/]{27}=$/.test(c.attachment.hash),
            'content.attachment.hash',
            'SHA-1 em base64',
          );
      }
      if (r.date !== undefined) need(INSTANT.test(r.date), 'date', 'formato instant');
    }
    if (r.resourceType === 'Provenance') {
      need(Array.isArray(r.target) && r.target.length > 0, 'target');
      need(INSTANT.test(String(r.recorded || '')), 'recorded', 'obrigatório, formato instant');
      need(Array.isArray(r.agent) && r.agent.every((a: any) => a.who?.reference), 'agent.who');
      for (const s of r.signature || [])
        need(
          Boolean(s.type?.length && INSTANT.test(String(s.when || '')) && s.who?.reference),
          'signature',
          'type, when e who obrigatórios',
        );
    }
    // SES-GO profile constraints claimed in meta.profile.
    const profiled = (url: string) => (r.meta?.profile || []).includes(url);
    if (profiled(SES_GO.patient)) {
      const systems = (r.identifier || []).map((i: any) => i.system).sort();
      need(
        r.identifier?.length === 2 && systems[0] === SES_GO.cns && systems[1] === SES_GO.cpf,
        'identifier',
        'perfil Indivíduo exige exatamente CPF e CNS',
      );
    }
    if (profiled(SES_GO.organization))
      need(
        (r.identifier || []).filter((i: any) => i.system === SES_GO.cnes).length === 1,
        'identifier',
        'perfil Estabelecimento exige 1 CNES',
      );
  });

  // Every reference must resolve inside a document Bundle.
  const walk = (node: any, path: string) => {
    if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${path}[${i}]`));
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'reference' && typeof value === 'string' && !fullUrls.has(value))
        err(path, `referência não resolvida no Bundle: ${value}`);
      else walk(value, `${path}.${key}`);
    }
  };
  walk(entries, 'Bundle.entry');
  return { valid: errors.length === 0, errors, warnings };
}
