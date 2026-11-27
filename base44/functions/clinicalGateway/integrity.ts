// Integrity verification of signed clinical records. A paperless record must prove that what is
// shown today is exactly what was signed: content hash, signature snapshot and audit ledger link.
// This is tamper evidence over the session signature; it is not an ICP-Brasil qualified signature
// (the payload hash verified here is the value a qualified signature will later cover).
import { ledgerEventHash, ledgerEventIsValid } from './auditLedger.generated.ts';
import { SIGNATURE_PROVIDERS } from './signatureProviders.ts';

export function stableJson(value: any) {
  const seen = new WeakSet();
  const n = (v: any): any => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return '[circular]';
    seen.add(v);
    if (Array.isArray(v)) return v.map(n);
    return Object.keys(v)
      .sort()
      .reduce((a: any, k) => {
        if (v[k] !== undefined) a[k] = n(v[k]);
        return a;
      }, {});
  };
  return JSON.stringify(n(value));
}

export async function sha256(value: any) {
  const b = new TextEncoder().encode(typeof value === 'string' ? value : stableJson(value));
  const d = await crypto.subtle.digest('SHA-256', b);
  return Array.from(new Uint8Array(d))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

/** Same fields, same order-independent serialization as sign_record / close_visit. */
export function recordPayload(record: any) {
  return {
    patient_id: record.patient_id,
    visit_id: record.visit_id,
    record_type: record.record_type,
    content: record.content,
    author_user_id: record.author_user_id,
    event_occurred_at: record.event_occurred_at,
    recorded_at: record.recorded_at,
    is_retroactive: Boolean(record.is_retroactive),
    retroactive_reason: record.retroactive_reason || '',
    signed_at: record.signed_at,
  };
}

type Check = { id: string; label: string; ok: boolean; detail: string };

const SIGNATURE_METHODS: Record<string, string> = {
  authenticated_session: 'sessão autenticada',
  icp_brasil_cades: 'certificado ICP-Brasil (CAdES)',
  simulated_certificate: 'certificado simulado',
};

async function snapshotIntact(signature: any) {
  return Boolean(signature) && (await sha256(signature.snapshot || {})) === signature.payload_hash;
}

/** The signature's audit ledger event: own hash and link to a valid predecessor. */
async function ledgerLink(db: any, organizationId: string, entityId: string, signature: any) {
  if (!signature) return { ok: false, detail: 'Evento de auditoria da assinatura não encontrado.' };
  const events = await db.AuditLedgerEvent.filter(
    {
      organization_id: organizationId,
      entity_id: entityId,
      chain_status: { $in: ['valid', null] },
    },
    'sequence',
    50,
  );
  // Only a valid event counts (a void one is a discarded concurrent attempt).
  const event = events.find(
    (row: any) => row.payload_hash === signature.payload_hash && ledgerEventIsValid(row),
  );
  if (!event) return { ok: false, detail: 'Evento de auditoria da assinatura não encontrado.' };
  const selfOk = (await ledgerEventHash(event)) === event.event_hash;
  let linkOk = event.previous_hash === 'GENESIS' && Number(event.sequence) === 1;
  if (!linkOk) {
    // The link must be a valid event at the previous position with exactly that hash.
    const previous = await db.AuditLedgerEvent.filter(
      {
        organization_id: organizationId,
        sequence: Number(event.sequence) - 1,
        chain_status: { $in: ['valid', null] },
      },
      'id',
      50,
    );
    linkOk = previous.some(
      (row: any) => ledgerEventIsValid(row) && row.event_hash === event.previous_hash,
    );
  }
  return {
    ok: selfOk && linkOk,
    detail: !selfOk
      ? `Evento nº ${event.sequence} do livro de auditoria foi alterado após o registro.`
      : !linkOk
        ? `Elo do evento nº ${event.sequence} com o anterior está rompido.`
        : `Evento nº ${event.sequence} íntegro e encadeado ao anterior.`,
  };
}

const INACTIVATION = 'clinical_record_entered_in_error';
export const QUALIFIED_SIGNATURE = 'clinical_record_qualified_signed';

/**
 * Verifies one signed record against everything signed about it.
 * - `signatures`: every clinical ActionSignature whose entity is this record (original
 *   signature and, when present, the inactivation signature).
 * - `patientRecordIds`: ids of this patient's records, to validate an amendment's target.
 * Ledger events are read with the service role because the chain spans the organization.
 */
export async function verifyRecordIntegrity(
  db: any,
  record: any,
  signatures: any[] = [],
  patientRecordIds: Set<string> = new Set(),
) {
  const checks: Check[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) =>
    checks.push({ id, label, ok, detail });
  const signature = signatures.find((row: any) => row.id === record.signature_id) || null;

  const contentHash = await sha256(recordPayload(record));
  add(
    'content',
    'Conteúdo igual ao assinado',
    Boolean(record.payload_hash) && contentHash === record.payload_hash,
    record.payload_hash
      ? contentHash === record.payload_hash
        ? 'SHA-256 recalculado confere com o registrado na assinatura.'
        : 'O conteúdo atual não corresponde ao SHA-256 gravado na assinatura.'
      : 'Registro sem SHA-256 de assinatura.',
  );

  const signatureOk =
    Boolean(signature) &&
    signature.entity_id === record.id &&
    signature.snapshot?.data?.payload_hash === record.payload_hash &&
    (await snapshotIntact(signature));
  add(
    'signature',
    'Assinatura íntegra e vinculada ao registro',
    signatureOk,
    !signature
      ? 'Assinatura referenciada pelo registro não encontrada.'
      : signatureOk
        ? `Assinatura de ${signature.user_name || 'autor'} em ${signature.signed_at}; método: ${SIGNATURE_METHODS[signature.signature_method] || signature.signature_method || 'não informado'}.`
        : 'A assinatura não corresponde a este registro ou foi alterada.',
  );

  const ledger = await ledgerLink(db, record.organization_id, record.id, signature);
  add('ledger', 'Livro de auditoria encadeado', ledger.ok, ledger.detail);

  // Amendment: the target is part of what was signed (snapshot) though outside the content hash.
  const signedTarget = String(signature?.snapshot?.data?.amends_record_id || '');
  const target = String(record.amends_record_id || '');
  if (target || signedTarget) {
    const sameTarget = target === signedTarget;
    const exists = patientRecordIds.has(target);
    add(
      'amendment',
      'Adendo vinculado ao registro original assinado',
      sameTarget && exists,
      !sameTarget
        ? 'O registro original apontado pelo adendo difere do que foi assinado.'
        : !exists
          ? 'O registro original deste adendo não está no prontuário do paciente.'
          : 'O adendo aponta para o mesmo registro original que consta na assinatura.',
    );
  }

  // Inactivation ("lançado em erro"): status, reason and time must come from a signed act.
  const inactivation =
    signatures.find((row: any) => row.id === record.inactivation_signature_id) ||
    signatures.find((row: any) => row.action_type === INACTIVATION) ||
    null;
  if (record.status === 'entered_in_error' || inactivation) {
    const data = inactivation?.snapshot?.data || {};
    const signedOk =
      Boolean(inactivation) &&
      record.status === 'entered_in_error' &&
      inactivation.id === record.inactivation_signature_id &&
      inactivation.action_type === INACTIVATION &&
      inactivation.entity_id === record.id &&
      data.original_payload_hash === record.payload_hash &&
      data.original_signature_id === record.signature_id &&
      data.reason === record.entered_in_error_reason &&
      data.entered_in_error_at === record.entered_in_error_at &&
      (await snapshotIntact(inactivation));
    const inactivationLedger = signedOk
      ? await ledgerLink(db, record.organization_id, record.id, inactivation)
      : null;
    add(
      'inactivation',
      'Inativação assinada e coerente',
      signedOk && Boolean(inactivationLedger?.ok),
      record.status !== 'entered_in_error'
        ? 'Existe inativação assinada, mas o registro aparece ativo: situação revertida fora do sistema.'
        : !inactivation
          ? 'Registro marcado como lançado em erro sem assinatura de inativação.'
          : !signedOk
            ? 'Motivo, data ou vínculo da inativação diferem do que foi assinado.'
            : inactivationLedger?.ok
              ? `Inativado por ${inactivation.user_name || 'autor'} em ${inactivation.signed_at}. ${inactivationLedger.detail}`
              : inactivationLedger?.detail || 'Evento da inativação não encontrado.',
    );
  }

  // Signature with a certificate over the same payload SHA-256 (qualified or simulated).
  const certified = signatures.filter((row: any) => row.action_type === QUALIFIED_SIGNATURE);
  let certificate: any = null;
  for (const row of certified) {
    const data = row.snapshot?.data || {};
    const provider = SIGNATURE_PROVIDERS[String(data.provider || '')];
    const coversRecord = data.payload_hash === record.payload_hash && row.entity_id === record.id;
    const intactSnapshot = await snapshotIntact(row);
    const crypto =
      provider && coversRecord && intactSnapshot
        ? await provider.verify(data, record.payload_hash)
        : { ok: false, detail: '' };
    const link = crypto.ok ? await ledgerLink(db, record.organization_id, record.id, row) : null;
    const ok =
      Boolean(provider) && coversRecord && intactSnapshot && crypto.ok && Boolean(link?.ok);
    add(
      'certificate',
      'Assinatura com certificado',
      ok,
      !provider
        ? 'Provedor da assinatura com certificado desconhecido.'
        : !coversRecord
          ? 'A assinatura com certificado cobre outro conteúdo que não este registro.'
          : !intactSnapshot
            ? 'Os dados da assinatura com certificado foram alterados.'
            : !crypto.ok
              ? crypto.detail
              : !link?.ok
                ? link?.detail || 'Evento da assinatura com certificado não encontrado.'
                : `${crypto.detail} Titular: ${row.certificate_subject}. ${link.detail}`,
    );
    certificate = {
      provider: provider?.id || data.provider || '',
      assurance:
        data.assurance || (row.assurance_level === 'simulated' ? 'simulated' : 'qualified'),
      subject: row.certificate_subject,
      issuer: row.certificate_issuer,
      signed_at: row.signed_at,
      ok,
    };
  }

  return {
    record_id: record.id,
    status: checks.every((check) => check.ok) ? 'intact' : 'divergent',
    payload_hash: record.payload_hash || '',
    signature_method: signature?.signature_method || '',
    certificate,
    // Qualified only with ICP-Brasil assurance AND validated chain/revocation/timestamp.
    qualified_signature: certified.some(
      (row: any) => row.assurance_level === 'ngs2' && row.validation_status === 'valid',
    ),
    checks,
  };
}
