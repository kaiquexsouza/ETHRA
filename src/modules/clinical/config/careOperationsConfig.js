export const CARE_AREAS = {
  scheduling: {
    title: 'Agendamento',
    path: '/agendamento',
    permission: 'scheduling.manage',
    description:
      'Oferta de horários, cotas, bloqueios e marcações vinculadas ao cadastro existente do paciente.',
  },
  attendance: {
    title: 'Recepção e atendimentos',
    path: '/atendimentos',
    permission: 'attendance.manage',
    description:
      'Confirme a identidade, registre a chegada e reutilize o episódio e a senha da mesma marcação.',
  },
  guides: {
    title: 'Guias e autorizações',
    path: '/guias',
    permission: 'guides.manage',
    description:
      'Cada guia controla um procedimento, quantidade, vigência e evidência da decisão recebida.',
  },
  surgery: {
    title: 'Centro Cirúrgico',
    path: '/centro-cirurgico',
    permission: 'surgery.manage',
    description:
      'Programação por episódio, sala, equipe e equipamento; recuperação não é alta clínica.',
  },
  beds: {
    title: 'Leitos e higienização',
    path: '/leitos',
    permission: 'beds.manage',
    description:
      'Reserva, ocupação, transferência, saída e liberação após limpeza permanecem etapas distintas.',
  },
};
export const CARE_STATUS = {
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  arrived: 'Recepcionado',
  in_service: 'Em atendimento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Não compareceu',
  pending: 'Pendente',
  authorized: 'Decisão favorável registrada',
  denied: 'Negativa registrada',
  expired: 'Vencida',
  used: 'Utilizada',
  planned: 'Planejado',
  in_room: 'Em sala',
  recovery: 'Em recuperação',
  active: 'Ativo',
  inactive: 'Inativo',
  available: 'Disponível',
  occupied: 'Ocupado',
  reserved: 'Reservado',
  blocked: 'Bloqueado',
  maintenance: 'Manutenção',
  cleaning: 'Em higienização',
  open: 'Aberto',
  transferred: 'Transferido',
};
export const CARE_TYPES = {
  consultation: 'Consulta',
  exam: 'Exame',
  procedure: 'Procedimento',
  surgery: 'Cirurgia',
  admission: 'Internação',
  other: 'Outro',
  consultation_room: 'Consultório',
  operating_room: 'Sala cirúrgica',
  exam_room: 'Sala de exame',
  equipment: 'Equipamento',
};
export const careDateTime = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : '—';
export const carePatientLabel = (row) =>
  `${row.patient?.social_name || row.patient?.full_name || 'Paciente não localizado'} • ${row.patient?.birth_date || 'nascimento não informado'} • ${row.patient?.medical_record_number || 'sem prontuário'}`;
export const careLink = (row) =>
  `/prontuario?patientId=${encodeURIComponent(row.patient_id)}&visitId=${encodeURIComponent(row.visit_id || row.id)}&unitId=${encodeURIComponent(row.unit_id)}`;
export const careFields = (action, workspace, form = {}) => {
  const w = workspace || {};
  const field = (key, label, type = 'text', required = true, options = []) => ({
    key,
    label,
    type,
    required,
    options,
  });
  const options = (rows, label) =>
    (rows || []).map((row) => ({ value: row.id, label: label(row) }));
  const visits = options(
    (w.visits || []).filter(
      (row) => row.status === 'open' && (!form.patientId || row.patient_id === form.patientId),
    ),
    (row) => `${row.visit_number} • ${carePatientLabel(row)}`,
  );
  const resources = options(
    (w.resources || []).filter((row) => row.status === 'active'),
    (row) => `${row.code} • ${row.name}${row.operationally_available ? '' : ' — indisponível'}`,
  );
  const teams = options(
    w.professionals,
    (row) => `${row.name} • ${row.cbo || 'CBO não informado'}`,
  );
  const list = (items) => Object.entries(items).map(([value, label]) => ({ value, label }));
  const reason = field('reason', 'Motivo / registro da operação', 'textarea');
  if (action === 'create_resource')
    return [
      field('code', 'Código do recurso'),
      field('name', 'Nome do recurso'),
      field(
        'resourceType',
        'Tipo',
        'select',
        true,
        list({
          consultation_room: 'Consultório',
          operating_room: 'Sala cirúrgica',
          exam_room: 'Sala de exame',
          equipment: 'Equipamento',
          other: 'Outro',
        }),
      ),
      field(
        'assetId',
        'Equipamento patrimonial vinculado',
        'select',
        false,
        options(w.equipment, (row) => `${row.asset_code} • ${row.name}`),
      ),
    ];
  if (action === 'create_slot')
    return [
      field('resourceId', 'Recurso', 'select', true, resources),
      field('engagementId', 'Profissional / vínculo', 'select', false, teams),
      field('startsAt', 'Início', 'datetime-local'),
      field('endsAt', 'Término', 'datetime-local'),
      field('capacity', 'Cota de pacientes', 'number'),
      field(
        'status',
        'Situação da oferta',
        'select',
        true,
        list({ open: 'Aberta', blocked: 'Bloqueada' }),
      ),
      field(
        'reason',
        'Motivo do bloqueio / observação da oferta',
        'textarea',
        form.status === 'blocked',
      ),
    ];
  if (action === 'create_appointment')
    return [
      field(
        'slotId',
        'Oferta de horário',
        'select',
        true,
        options(
          (w.slots || []).filter((row) => row.status === 'open'),
          (row) =>
            `${careDateTime(row.starts_at)} • ${(w.resources || []).find((r) => r.id === row.resource_id)?.name || row.resource_id} • ${row.remaining} vaga(s)`,
        ),
      ),
      field(
        'appointmentType',
        'Tipo de atendimento',
        'select',
        true,
        list({
          consultation: 'Consulta',
          exam: 'Exame',
          procedure: 'Procedimento',
          surgery: 'Cirurgia',
          other: 'Outro',
        }),
      ),
      field('procedureCode', 'Código do procedimento', 'text', false),
      field('procedureName', 'Serviço / procedimento'),
      field(
        'regulationRequestId',
        'Origem regulatória autorizada',
        'select',
        false,
        options(
          (w.regulations || []).filter(
            (row) => !form.patientId || row.patient_id === form.patientId,
          ),
          (row) => `${row.request_number} • ${row.procedure_code || row.specialty}`,
        ),
      ),
      field('fitIn', 'Encaixe autorizado (exige permissão específica)', 'checkbox', false),
      field('fitInReason', 'Justificativa do encaixe', 'textarea', Boolean(form.fitIn)),
    ];
  if (action === 'set_slot_status')
    return [
      field(
        'status',
        'Situação da oferta',
        'select',
        true,
        list({ open: 'Aberta', blocked: 'Bloqueada', cancelled: 'Encerrada' }),
      ),
      reason,
    ];
  if (action === 'set_resource_status')
    return [
      field(
        'status',
        'Situação do recurso',
        'select',
        true,
        list({ active: 'Ativo', blocked: 'Bloqueado', inactive: 'Inativo' }),
      ),
      reason,
    ];
  if (action === 'check_in')
    return [
      field(
        'queueId',
        'Fila para emissão da senha (opcional)',
        'select',
        false,
        options(w.queues, (row) => `${row.code} • ${row.name}`),
      ),
      field('identityConfirmed', 'Conferi o paciente e os identificadores da marcação', 'checkbox'),
    ];
  if (action === 'create_authorization')
    return [
      field('visitId', 'Episódio vinculado', 'select', false, visits),
      field(
        'authorizationType',
        'Tipo de solicitação',
        'select',
        true,
        list({
          consultation: 'Consulta',
          exam: 'Exame',
          procedure: 'Procedimento',
          surgery: 'Cirurgia',
          admission: 'Internação',
          other: 'Outro',
        }),
      ),
      field('procedureCode', 'Código do procedimento'),
      field('procedureName', 'Procedimento'),
      field('requestedQuantity', 'Quantidade solicitada', 'number'),
      field(
        'payerType',
        'Pagador',
        'select',
        true,
        list({ SUS: 'SUS', private_insurance: 'Convênio', self_pay: 'Particular', other: 'Outro' }),
      ),
      field('payerName', 'Identificação do pagador', 'text', false),
      field(
        'instrument',
        'Instrumento',
        'select',
        true,
        list({
          BPA: 'BPA',
          APAC: 'APAC',
          AIH: 'AIH',
          TISS: 'TISS (registro interno)',
          other: 'Outro / não definido',
        }),
      ),
    ];
  if (action === 'set_authorization_status')
    return [
      field(
        'status',
        'Decisão documentada',
        'select',
        true,
        list({ authorized: 'Favorável', denied: 'Negada', cancelled: 'Cancelada' }),
      ),
      field(
        'authorizationNumber',
        'Número da autorização recebida',
        'text',
        form.status === 'authorized',
      ),
      field('authorizedQuantity', 'Quantidade autorizada', 'number', form.status === 'authorized'),
      field('validFrom', 'Vigência inicial', 'date', form.status === 'authorized'),
      field('validTo', 'Vigência final', 'date', form.status === 'authorized'),
      field('evidenceReference', 'Referência da evidência / documento recebido'),
      field('decisionNote', 'Registro da decisão recebida', 'textarea'),
    ];
  if (action === 'create_bed')
    return [
      field('code', 'Código do leito'),
      field('name', 'Identificação do leito'),
      field('bedType', 'Tipo / localização', 'text', false),
    ];
  if (action === 'occupy_bed')
    return [field('visitId', 'Episódio a vincular', 'select', true, visits), reason];
  if (action === 'reserve_bed')
    return [
      field('visitId', 'Episódio da reserva', 'select', true, visits),
      field('reservedUntil', 'Reserva até', 'datetime-local'),
      reason,
    ];
  if (action === 'transfer_bed')
    return [
      field(
        'bedId',
        'Leito de destino',
        'select',
        true,
        options(
          (w.beds || []).filter((row) => row.availability_status === 'available'),
          (row) => `${row.code} • ${row.name}`,
        ),
      ),
      reason,
    ];
  if (action === 'set_bed_availability')
    return [
      field(
        'status',
        'Nova disponibilidade',
        'select',
        true,
        list({ available: 'Disponível', blocked: 'Bloqueado', maintenance: 'Manutenção' }),
      ),
      field(
        'cleaningConfirmed',
        'Higienização concluída e conferida (obrigatório para liberar após saída)',
        'checkbox',
        false,
      ),
      reason,
    ];
  if (action === 'create_surgical_case')
    return [
      field('visitId', 'Episódio cirúrgico', 'select', true, visits),
      field('procedureCode', 'Código do procedimento', 'text', false),
      field('procedureName', 'Procedimento programado'),
      field('scheduledAt', 'Início programado', 'datetime-local'),
      field('scheduledEnd', 'Término programado', 'datetime-local'),
      field(
        'roomResourceId',
        'Sala cirúrgica',
        'select',
        true,
        options(
          (w.resources || []).filter((row) => row.resource_type === 'operating_room'),
          (row) => `${row.code} • ${row.name}`,
        ),
      ),
      field(
        'authorizationId',
        'Guia vinculada ao caso (opcional)',
        'select',
        false,
        options(
          (w.authorization_choices || []).filter(
            (row) =>
              row.patient_id === form.patientId && (!row.visit_id || row.visit_id === form.visitId),
          ),
          (row) => `${row.authorization_number} • ${row.procedure_code}`,
        ),
      ),
      field(
        'surgeonEngagementId',
        'Cirurgião indicado (seleção explícita)',
        'select',
        false,
        teams,
      ),
      field('teamEngagementIds', 'Equipe / vínculos profissionais', 'multiple', false, teams),
      field(
        'equipmentAssetIds',
        'Equipamentos necessários',
        'multiple',
        false,
        options(
          w.equipment,
          (row) => `${row.asset_code} • ${row.name}${row.available ? '' : ' — indisponível'}`,
        ),
      ),
    ];
  return [reason];
};
