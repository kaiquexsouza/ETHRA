import { readAll, scopedRecord } from './access.ts';
import { auditBilling } from './production.ts';
import { BillingError, digits, referenceCompetence, text } from './policy.ts';
import {
  BPA_I_FIELDS,
  BPA_LAYOUT_SOURCE,
  asciiText,
  missingRequired,
  renderBpaFile,
} from './bpaLayout.ts';

// Human labels for the layout fields that can be missing in ETHRA data.
const FIELD_LABELS: Record<string, string> = {
  prd_cnes: 'CNES do estabelecimento',
  prd_cmp: 'competência de realização',
  prd_cnsmed: 'CNS do profissional',
  prd_cbo: 'CBO do profissional',
  prd_flh: 'folha',
  prd_raca: 'raça/cor do paciente (preencha no cadastro do paciente)',
  prd_ine: 'INE da equipe (informe na geração quando aplicável)',
};

const ymd = (value: any) => {
  const date = new Date(text(value));
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${pick('year')}${pick('month')}${pick('day')}`;
};

function ageAt(birth: string, at: string) {
  if (!/^\d{8}$/.test(birth) || !/^\d{8}$/.test(at)) return '';
  let age = Number(at.slice(0, 4)) - Number(birth.slice(0, 4));
  if (at.slice(4) < birth.slice(4)) age -= 1;
  return age >= 0 && age <= 130 ? String(age) : '';
}

/**
 * Maps one ETHRA billing event to the BPA-I record. Only data ETHRA really holds is
 * used; nothing is inferred or fabricated. Optional patient contact fields (address,
 * phone, e-mail) are left blank on purpose (data minimisation).
 */
export function mapBpaILine(event: any, patient: any, options: { ine?: string } = {}) {
  const attended = ymd(event.performed_at);
  const birth = digits(patient?.birth_date || '').slice(0, 8);
  const cns = digits(patient?.cns || '');
  const cpf = digits(patient?.cpf || '');
  // Layout note 2: identify the patient by ONE document — CPF or CNS, never both.
  const useCns = /^\d{15}$/.test(cns);
  const sex = String(patient?.sex || '').toUpperCase();
  const values: Record<string, any> = {
    prd_cnes: digits(event.cnes),
    prd_cmp: referenceCompetence(event).replace('-', ''),
    prd_cnsmed: digits(event.professional_cns),
    prd_cbo: text(event.cbo).toUpperCase(),
    prd_dtaten: attended,
    prd_pa: digits(event.procedure_code),
    prd_cnspac: useCns ? cns : '',
    prd_cpf_pcnte: !useCns && /^\d{11}$/.test(cpf) ? cpf : '',
    prd_sexo: ['M', 'F'].includes(sex[0]) ? sex[0] : '',
    prd_idade: ageAt(birth, attended),
    prd_qt: String(Math.trunc(Number(event.quantity || 0))),
    prd_naut: digits(event.authorization_number).slice(0, 13),
    prd_nmpac: asciiText(patient?.social_name || patient?.full_name || '').slice(0, 30),
    prd_dtnasc: birth,
    // Self-declared race/colour from the patient record; blank → pending, never guessed.
    prd_raca: /^0[1-5]$/.test(String(patient?.race_color || '')) ? patient.race_color : '',
    prd_ine: digits(options.ine || ''),
  };
  const pending = missingRequired(BPA_I_FIELDS, { ...values, prd_flh: '1' }).map(
    (name) => FIELD_LABELS[name] || name,
  );
  if (!/^\d{10}$/.test(values.prd_pa)) pending.push('código do procedimento (10 dígitos)');
  if (!/^\d{15}$/.test(values.prd_cnsmed)) pending.push('CNS do profissional (15 dígitos)');
  if (!values.prd_cnspac && !values.prd_cpf_pcnte) pending.push('CNS ou CPF do paciente');
  if (!(Number(values.prd_qt) > 0)) pending.push('quantidade');
  return { values, pending: [...new Set(pending)] };
}

export async function exportBpaFile(db: any, access: any, body: any) {
  const { record: batch, unit } = await scopedRecord(
    db,
    'BillingBatch',
    text(body.batchId),
    access,
  );
  if (batch.payer_type !== 'SUS' || batch.billing_type !== 'BPA_I')
    throw new BillingError('A exportação desta etapa cobre somente lotes SUS de BPA-I.', 409);
  if (batch.status !== 'ready' || batch.assembly_status !== 'complete')
    throw new BillingError('Confira o lote (status "pronto") antes de gerar o arquivo BPA.', 409);
  const destination = text(body.destinationName);
  const destinationType = text(body.destinationType).toUpperCase();
  if (!destination || !['M', 'E'].includes(destinationType))
    throw new BillingError('Informe o órgão de destino e se é municipal (M) ou estadual (E).');

  const events = await readAll(db.BillingEvent, {
    batch_id: batch.id,
    organization_id: unit.organization_id,
    unit_id: unit.id,
  });
  if (!events.length || events.length !== batch.total_events)
    throw new BillingError('Lote inconsistente: contagem de lançamentos divergente.', 409);
  const patientIds = [...new Set(events.map((event: any) => event.patient_id))];
  const patients = new Map(
    (
      await readAll(db.Patient, { organization_id: unit.organization_id, id: { $in: patientIds } })
    ).map((patient: any) => [patient.id, patient]),
  );
  const organization = (await db.Organization.filter({ id: unit.organization_id }, 'id', 1))[0];

  const mapped = events
    .sort((a: any, b: any) => String(a.performed_at).localeCompare(String(b.performed_at)))
    .map((event: any) => ({
      event,
      ...mapBpaILine(event, patients.get(event.patient_id), { ine: body.ine }),
    }));
  const pending = mapped
    .filter((row: any) => row.pending.length)
    .map((row: any) => ({
      event_id: row.event.id,
      procedure_code: row.event.procedure_code,
      performed_at: row.event.performed_at,
      missing: row.pending,
    }));
  const summary = {
    layout: BPA_LAYOUT_SOURCE,
    batch_id: batch.id,
    batch_number: batch.batch_number,
    competence: batch.competence,
    total_lines: mapped.length,
    ready_lines: mapped.length - pending.length,
    pending,
    official_submission: false,
  };
  // No partial file: a BPA with blank required fields would be rejected or misread.
  if (pending.length) return { ...summary, ready: false, file: null };

  const file = renderBpaFile({
    header: {
      cbc_mvm: batch.competence.replace('-', ''),
      cbc_rsp: asciiText(organization?.legal_name || organization?.name || '').slice(0, 30),
      cbc_sgl: asciiText(unit.code || '').slice(0, 6),
      cbc_cgccpf: digits(organization?.cnpj || '').slice(0, 14),
      cbc_dst: asciiText(destination).slice(0, 40),
      cbc_dst_in: destinationType,
      cbc_versao: 'ETHRA 1.0',
    },
    lines: mapped.map((row: any) => row.values),
  });
  await auditBilling(db, access.user, batch, 'billing_batch', 'billing_bpa_file_generated', {
    lines: file.lines,
    sheets: file.sheets,
    control: file.control,
    layout: BPA_LAYOUT_SOURCE.document,
    layout_published_at: BPA_LAYOUT_SOURCE.published_at,
    official_submission: false,
  });
  return {
    ...summary,
    ready: true,
    file: {
      name: `BPA-I_${unit.code || 'UNIDADE'}_${batch.competence.replace('-', '')}_${batch.batch_number}.txt`,
      content: file.content,
      lines: file.lines,
      sheets: file.sheets,
      control: file.control,
    },
    notice:
      'Arquivo gerado para conferência e importação no aplicativo BPA/SIA pelo responsável. O ETHRA não transmitiu nada.',
  };
}
