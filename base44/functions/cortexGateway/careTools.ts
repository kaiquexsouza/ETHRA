import { has, requirePermission, CortexError } from './policy.ts';
import { answer, fact, table, addSources, datasetEvidence, routeAction } from './answer.ts';
import { day } from './analytics.ts';
export function careTool(adapter, tool, args = {}) {
  const context = adapter.context;
  const maps = {
    'clinical.my_work': {
      entity: 'ClinicalVisit',
      permission: 'clinical.own',
      domain: 'clinical',
      title: 'Meus episódios autorizados',
    },
    'care.agenda': {
      entity: 'CareAppointment',
      permission: has(context, 'care.agenda') ? 'care.agenda' : 'care.own',
      domain: 'clinical',
      title: 'Agenda e comparecimento',
    },
    'care.beds': {
      entity: 'BedResource',
      permission: 'care.beds',
      domain: 'clinical',
      title: 'Leitos e higienização',
    },
    'care.surgery': {
      entity: 'SurgicalCase',
      permission: 'care.surgery',
      domain: 'clinical',
      title: 'Programação cirúrgica',
    },
    'care.regulation': {
      entity: 'RegulationRequest',
      permission: 'care.regulation',
      domain: 'regulation',
      title: 'Regulação e vínculo do atendimento',
    },
    'care.guides': {
      entity: 'CareAuthorization',
      permission: has(context, 'billing.read') ? 'billing.read' : 'care.guides',
      domain: 'billing',
      title: 'Guias e autorizações',
    },
    'care.queues': {
      entity: 'QueueTicket',
      permission: 'care.queues',
      domain: 'clinical',
      title: 'Filas e senhas',
    },
  };
  const config = maps[tool];
  if (!config) throw new CortexError('Consulta assistencial não suportada.');
  requirePermission(context, config.permission);
  let rows = adapter.read(config.entity);
  if (tool === 'clinical.my_work')
    rows = rows.filter((row) => ['open', 'in_progress'].includes(row.status));
  if (tool === 'care.agenda')
    rows = rows.filter((row) => day(row.scheduled_start) === day(context.asOf));
  const result = answer(config.title, config.domain),
    refs = [
      ...addSources(result, adapter, config.entity, rows),
      ...datasetEvidence(result, adapter),
    ];
  fact(
    result,
    `${rows.length} registro(s) autorizado(s) na unidade selecionada${tool === 'care.agenda' ? ' para a data do recorte' : ''}.`,
    refs,
  );
  const fields =
    tool === 'clinical.my_work'
      ? ['visit_number', 'status', 'started_at']
      : tool === 'care.agenda'
        ? ['appointment_number', 'scheduled_start', 'status']
        : tool === 'care.beds'
          ? ['code', 'name', 'availability_status']
          : tool === 'care.surgery'
            ? ['case_number', 'status', 'room_name', 'scheduled_at']
            : tool === 'care.guides'
              ? [
                  'authorization_number',
                  'procedure_code',
                  'status',
                  'requested_quantity',
                  'authorized_quantity',
                ]
              : tool === 'care.queues'
                ? ['ticket_code', 'status', 'issued_at']
                : ['request_number', 'status', 'mira_status'];
  const labels = {
    visit_number: 'Episódio',
    status: 'Situação',
    started_at: 'Abertura',
    appointment_number: 'Agendamento',
    scheduled_start: 'Horário',
    code: 'Código',
    name: 'Identificação',
    availability_status: 'Disponibilidade',
    case_number: 'Caso',
    room_name: 'Sala',
    scheduled_at: 'Data',
    authorization_number: 'Autorização',
    procedure_code: 'Procedimento',
    requested_quantity: 'Solicitada',
    authorized_quantity: 'Autorizada',
    ticket_code: 'Senha',
    issued_at: 'Emissão',
    request_number: 'Regulação',
    mira_status: 'Integração',
  };
  const clinical = ['ClinicalVisit', 'CareAppointment'].includes(config.entity);
  const output = rows.map((row) => {
    const data = Object.fromEntries(fields.map((key) => [key, row[key] ?? 'não informado']));
    const evidenceKeys = [`${config.entity}:${row.id}`];
    if (clinical) {
      const identity = adapter.patientIdentity(row);
      if (identity) {
        data.patient = identity.full_name;
        data.record = identity.medical_record_number;
        addSources(result, adapter, 'Patient', [identity], ['full_name', 'medical_record_number']);
        evidenceKeys.push(`Patient:${identity.id}`);
      }
    }
    return { ...data, evidenceKeys };
  });
  table(
    result,
    config.title,
    [
      ...(clinical
        ? [
            { key: 'patient', label: 'Paciente' },
            { key: 'record', label: 'Prontuário' },
          ]
        : []),
      ...fields.map((key) => ({ key, label: labels[key] })),
    ],
    output,
  );
  rows.forEach((row) =>
    result.actions.push(routeAction('Abrir contexto autorizado', config.entity, row.id)),
  );
  result.limitations.push(
    'Resumo administrativo mínimo. Não expõe narrativa clínica, diagnóstico, prescrição, alergias, CPF/CNS nem dados da equipe de outro médico. Acesso executivo não implica acesso a prontuário.',
  );
  if (tool === 'care.beds')
    result.limitations.push(
      'Leito em higienização não está disponível. Encerramento do episódio não comprova limpeza concluída.',
    );
  if (tool === 'care.regulation')
    result.limitations.push(
      'Comparecimento/agendamento não confirma transmissão nem retorno de sistema externo.',
    );
  return result;
}
