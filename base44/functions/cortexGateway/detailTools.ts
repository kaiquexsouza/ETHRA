import { CortexError, normalize, requirePermission, SAFE_UNAVAILABLE, has } from './policy.ts';
import {
  answer,
  unknown,
  fact,
  table,
  addSources,
  datasetEvidence,
  routeAction,
} from './answer.ts';
import { day, money } from './analytics.ts';

const bounded = (value, max = 520) => {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
};

const labelRecordType = (type) =>
  ({
    triage: 'Triagem',
    initial_assessment: 'Avaliação inicial',
    medical_note: 'Evolução médica',
    nursing_note: 'Registro de Enfermagem',
    nursing_assessment: 'Avaliação de Enfermagem',
    nursing_diagnosis: 'Diagnóstico de Enfermagem',
    nursing_plan: 'Planejamento de Enfermagem',
    nursing_implementation: 'Implementação de Enfermagem',
    nursing_evolution: 'Evolução de Enfermagem',
    nursing_annotation: 'Anotação de Enfermagem',
    allied_health_note: 'Registro multiprofissional',
    diagnosis: 'Diagnóstico registrado',
    allergy: 'Alergia',
    vital_signs: 'Sinais vitais',
    procedure: 'Procedimento',
    prescription: 'Prescrição registrada',
    medication_administration: 'Administração de medicamento',
    order: 'Ordem clínica',
    result: 'Resultado',
    discharge: 'Alta / encerramento',
    addendum: 'Adendo',
    other: 'Outro registro',
  })[type] ||
  type ||
  'Registro clínico';

function clinicalSummaryText(record) {
  const c = record?.content || {};
  switch (record.record_type) {
    case 'triage': {
      const vitals = [
        c.systolic || c.diastolic ? `PA ${c.systolic || '—'}/${c.diastolic || '—'}` : '',
        c.heart_rate ? `FC ${c.heart_rate}` : '',
        c.respiratory_rate ? `FR ${c.respiratory_rate}` : '',
        c.spo2 ? `SpO₂ ${c.spo2}%` : '',
        c.temperature ? `Temp. ${c.temperature}°C` : '',
      ].filter(Boolean);
      return bounded(
        [
          c.chief_complaint ? `Queixa: ${c.chief_complaint}` : '',
          c.priority_label ? `Classificação registrada: ${c.priority_label}` : '',
          vitals.length ? vitals.join(' · ') : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' — '),
      );
    }
    case 'initial_assessment':
      return bounded(
        [
          c.chief_complaint ? `Queixa: ${c.chief_complaint}` : '',
          c.history ? `História: ${c.history}` : '',
          c.active_problems ? `Problemas ativos: ${c.active_problems}` : '',
          c.plan ? `Plano registrado: ${c.plan}` : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' — '),
      );
    case 'vital_signs':
      return bounded(
        [
          c.systolic || c.diastolic ? `PA ${c.systolic || '—'}/${c.diastolic || '—'} mmHg` : '',
          c.heart_rate ? `FC ${c.heart_rate} bpm` : '',
          c.respiratory_rate ? `FR ${c.respiratory_rate} irpm` : '',
          c.spo2 ? `SpO₂ ${c.spo2}%` : '',
          c.temperature ? `Temperatura ${c.temperature}°C` : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' · '),
      );
    case 'diagnosis':
      return bounded(
        [[c.code_system, c.code].filter(Boolean).join(' '), c.diagnosis_status, c.text]
          .filter(Boolean)
          .join(' · '),
      );
    case 'allergy':
      return bounded(
        [
          c.substance,
          c.reaction ? `Reação: ${c.reaction}` : '',
          c.severity ? `Gravidade: ${c.severity}` : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' · '),
      );
    case 'procedure':
      return bounded(
        [
          [c.procedure_code, c.procedure_name].filter(Boolean).join(' · '),
          c.quantity ? `Quantidade ${c.quantity}` : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' — '),
      );
    case 'prescription':
      return bounded(
        [
          c.medication,
          [c.dose, c.route, c.frequency, c.duration].filter(Boolean).join(' · '),
          c.instructions || c.text,
        ]
          .filter(Boolean)
          .join(' — '),
      );
    case 'nursing_diagnosis':
      return bounded(c.diagnosis || c.text);
    case 'nursing_plan':
      return bounded(
        [
          c.goals ? `Objetivos: ${c.goals}` : '',
          c.interventions ? `Intervenções: ${c.interventions}` : '',
          c.text,
        ]
          .filter(Boolean)
          .join(' — '),
      );
    case 'nursing_assessment':
      return bounded(c.assessment || c.text);
    case 'nursing_implementation':
      return bounded(c.implementation || c.text);
    case 'nursing_evolution':
      return bounded(c.outcomes || c.text);
    case 'result':
      return bounded(c.summary || c.result || c.text);
    case 'discharge':
      return bounded(c.summary || c.text);
    default:
      return bounded(c.text || c.summary || c.note || '');
  }
}

function selectByReferenceOrQuery(adapter, entity, reference, args, codeField) {
  if (reference?.entity === entity) {
    const row = adapter.get(entity, reference.id);
    return row ? { row } : { error: SAFE_UNAVAILABLE };
  }
  const query = normalize(args?.query || '');
  if (!query) return { error: 'Abra o registro no ETHRA ou informe seu identificador.' };
  const matches = adapter
    .read(entity)
    .filter((row) =>
      normalize(
        [row[codeField], row.subject, row.supplier_name, row.id].filter(Boolean).join(' '),
      ).includes(query),
    );
  if (matches.length === 1) return { row: matches[0] };
  if (!matches.length) return { error: SAFE_UNAVAILABLE };
  return { matches };
}

export function inspectContract(adapter, args = {}, reference = null) {
  requirePermission(adapter.context, 'contracts.read');
  const selected = selectByReferenceOrQuery(
    adapter,
    'Contract',
    reference,
    args,
    'contract_number',
  );
  if (selected.error) return unknown('Identificar contrato', 'contracts', selected.error);
  if (selected.matches) {
    const result = answer('Selecione o contrato', 'contracts');
    result.status = 'clarification';
    for (const row of selected.matches.slice(0, 12)) {
      const refs = addSources(
        result,
        adapter,
        'Contract',
        [row],
        ['contract_number', 'subject', 'status'],
      );
      fact(result, `${row.contract_number} · ${row.subject || 'objeto não informado'}`, refs);
      result.actions.push(routeAction(`Abrir ${row.contract_number}`, 'Contract', row.id));
    }
    return result;
  }

  const contract = selected.row;
  const result = answer(`Contrato ${contract.contract_number}`, 'contracts', {
    entity: 'Contract',
    id: contract.id,
  });
  const refs = addSources(
    result,
    adapter,
    'Contract',
    [contract],
    [
      'contract_number',
      'subject',
      'status',
      'start_date',
      'end_date',
      'current_value',
      'monthly_value',
      'supplier_id',
      'process_id',
    ],
  );
  fact(
    result,
    `${contract.subject || 'Objeto não informado'}. Situação: ${contract.status || 'não informada'}. Vigência cadastrada: ${day(contract.start_date)} a ${day(contract.end_date)}.`,
    refs,
  );
  if (Number.isFinite(contract.current_value))
    fact(
      result,
      `Valor contratual atual cadastrado: ${money(contract.current_value)}${Number.isFinite(contract.monthly_value) && contract.monthly_value > 0 ? `; referência mensal ${money(contract.monthly_value)}` : ''}.`,
      refs,
      'fact',
    );

  if (has(adapter.context, 'supplier.read') && contract.supplier_id) {
    const supplier = adapter.read('Supplier').find((row) => row.id === contract.supplier_id);
    if (supplier) {
      const srefs = addSources(
        result,
        adapter,
        'Supplier',
        [supplier],
        ['legal_name', 'trade_name', 'status', 'fiscal_regularity_status'],
      );
      fact(
        result,
        `Fornecedor vinculado: ${supplier.trade_name || supplier.legal_name || supplier.id}. Regularidade armazenada: ${supplier.fiscal_regularity_status || 'não informada'}.`,
        srefs,
      );
      result.actions.push(routeAction('Abrir fornecedor', 'Supplier', supplier.id));
    }
  }

  if (has(adapter.context, 'finance.read')) {
    const titles = adapter.read('FinancialTitle').filter((row) => row.contract_id === contract.id);
    const trefs = titles.length
      ? addSources(result, adapter, 'FinancialTitle', titles, [
          'title_number',
          'status',
          'due_date',
          'open_value',
          'net_value',
        ])
      : datasetEvidence(result, adapter);
    const open = titles.filter((row) => !['paid', 'received', 'cancelled'].includes(row.status));
    fact(
      result,
      `Financeiro vinculado: ${titles.length} título(s), sendo ${open.length} ainda não liquidado(s).`,
      trefs,
      'calculation',
    );
    if (open.every((row) => Number.isFinite(row.open_value)) && open.length)
      fact(
        result,
        `Saldo financeiro em aberto nos títulos visíveis: ${money(open.reduce((sum, row) => sum + row.open_value, 0))}.`,
        trefs,
        'calculation',
      );
    if (titles.length)
      table(
        result,
        'Títulos vinculados',
        [
          { key: 'title', label: 'Título' },
          { key: 'due', label: 'Vencimento' },
          { key: 'status', label: 'Situação' },
          { key: 'open', label: 'Em aberto' },
        ],
        titles.slice(0, 30).map((row) => ({
          title: row.title_number,
          due: row.due_date || '—',
          status: row.status,
          open: Number.isFinite(row.open_value) ? money(row.open_value) : 'não informado',
          evidenceKeys: [`FinancialTitle:${row.id}`],
        })),
      );
  }

  if (has(adapter.context, 'process.route') && contract.process_id) {
    const process = adapter.read('Process').find((row) => row.id === contract.process_id);
    if (process) {
      const prefs = addSources(
        result,
        adapter,
        'Process',
        [process],
        ['protocol_number', 'current_stage', 'status'],
      );
      fact(
        result,
        `Origem rastreável: protocolo ${process.protocol_number}, etapa ${process.current_stage}, situação ${process.status}.`,
        prefs,
      );
      result.actions.push(routeAction('Abrir processo de origem', 'Process', process.id));
    }
  }

  result.actions.unshift(routeAction('Abrir contrato', 'Contract', contract.id));
  result.limitations.push(
    'O Cortex consulta metadados e vínculos estruturados. Não interpreta cláusulas ou anexos contratuais integrais sem um fluxo documental autorizado específico.',
  );
  return result;
}

export function inspectFinancialTitle(adapter, args = {}, reference = null) {
  requirePermission(adapter.context, 'finance.read');
  const selected = selectByReferenceOrQuery(
    adapter,
    'FinancialTitle',
    reference,
    args,
    'title_number',
  );
  if (selected.error) return unknown('Identificar título financeiro', 'finance', selected.error);
  if (selected.matches) {
    const result = answer('Selecione o título financeiro', 'finance');
    result.status = 'clarification';
    selected.matches.slice(0, 12).forEach((row) => {
      const refs = addSources(
        result,
        adapter,
        'FinancialTitle',
        [row],
        ['title_number', 'status', 'due_date', 'open_value'],
      );
      fact(
        result,
        `${row.title_number} · ${row.supplier_name || 'contraparte não informada'} · ${row.status}`,
        refs,
      );
      result.actions.push(routeAction(`Abrir ${row.title_number}`, 'FinancialTitle', row.id));
    });
    return result;
  }

  const title = selected.row;
  const result = answer(`Título ${title.title_number}`, 'finance', {
    entity: 'FinancialTitle',
    id: title.id,
  });
  const refs = addSources(
    result,
    adapter,
    'FinancialTitle',
    [title],
    [
      'title_number',
      'status',
      'title_type',
      'due_date',
      'net_value',
      'open_value',
      'origin_type',
      'process_id',
      'contract_id',
      'supplier_name',
    ],
  );
  fact(
    result,
    `${title.title_type === 'receivable' ? 'Recebimento' : 'Pagamento'} · ${title.supplier_name || 'contraparte não informada'} · situação ${title.status}. Vencimento: ${day(title.due_date)}.`,
    refs,
  );
  if (Number.isFinite(title.net_value) || Number.isFinite(title.open_value))
    fact(
      result,
      `Valor líquido cadastrado: ${Number.isFinite(title.net_value) ? money(title.net_value) : 'não informado'}; saldo em aberto: ${Number.isFinite(title.open_value) ? money(title.open_value) : 'não informado'}.`,
      refs,
      'fact',
    );

  if (title.contract_id && has(adapter.context, 'contracts.read')) {
    const contract = adapter.read('Contract').find((row) => row.id === title.contract_id);
    if (contract) {
      const crefs = addSources(
        result,
        adapter,
        'Contract',
        [contract],
        ['contract_number', 'subject', 'status'],
      );
      fact(
        result,
        `Origem contratual: ${contract.contract_number} · ${contract.subject || 'objeto não informado'}.`,
        crefs,
      );
      result.actions.push(routeAction('Abrir contrato de origem', 'Contract', contract.id));
    }
  }
  if (title.process_id && has(adapter.context, 'process.route')) {
    const process = adapter.read('Process').find((row) => row.id === title.process_id);
    if (process) {
      const prefs = addSources(
        result,
        adapter,
        'Process',
        [process],
        ['protocol_number', 'current_stage', 'status'],
      );
      fact(
        result,
        `Processo de origem: ${process.protocol_number}, etapa ${process.current_stage}.`,
        prefs,
      );
      result.actions.push(routeAction('Abrir processo de origem', 'Process', process.id));
    }
  }
  result.actions.unshift(routeAction('Abrir no Financeiro', 'FinancialTitle', title.id));
  result.limitations.push(
    'Situação financeira representa o registro do ETHRA no momento da consulta; não presume liquidação bancária quando a baixa correspondente não está registrada.',
  );
  return result;
}

export function clinicalVisitSummary(adapter, args = {}, reference = null) {
  requirePermission(adapter.context, 'clinical.own');
  let visit = null;
  if (reference?.entity === 'ClinicalVisit') visit = adapter.get('ClinicalVisit', reference.id);
  if (!visit && args.query) {
    const q = normalize(args.query);
    const matches = adapter
      .read('ClinicalVisit')
      .filter(
        (row) => normalize(row.visit_number) === q || normalize(row.visit_number).includes(q),
      );
    if (matches.length === 1) visit = matches[0];
    else if (matches.length > 1) {
      const result = answer('Selecione o atendimento', 'clinical');
      result.status = 'clarification';
      matches.slice(0, 12).forEach((row) => {
        const refs = addSources(
          result,
          adapter,
          'ClinicalVisit',
          [row],
          ['visit_number', 'status', 'started_at'],
        );
        fact(result, `${row.visit_number} · ${row.status} · ${day(row.started_at)}`, refs);
        result.actions.push(routeAction(`Abrir ${row.visit_number}`, 'ClinicalVisit', row.id));
      });
      return result;
    }
  }
  if (!visit)
    return unknown(
      'Atendimento clínico',
      'clinical',
      'Abra um episódio clínico autorizado ou informe o número do atendimento.',
    );

  const patient = adapter.patientIdentity(visit);
  const records = adapter
    .read('ClinicalRecord')
    .filter((row) => row.visit_id === visit.id)
    .sort((a, b) =>
      String(a.event_occurred_at || a.signed_at || '').localeCompare(
        String(b.event_occurred_at || b.signed_at || ''),
      ),
    );
  const visible = records.filter((row) => row.status !== 'entered_in_error');
  const invalidated = records.filter((row) => row.status === 'entered_in_error');
  const result = answer(`Atendimento ${visit.visit_number}`, 'clinical', {
    entity: 'ClinicalVisit',
    id: visit.id,
  });
  const vrefs = addSources(
    result,
    adapter,
    'ClinicalVisit',
    [visit],
    ['visit_number', 'status', 'visit_type', 'started_at', 'ended_at'],
  );
  const prefs = patient
    ? addSources(
        result,
        adapter,
        'Patient',
        [patient],
        ['full_name', 'medical_record_number', 'birth_date'],
      )
    : [];
  fact(
    result,
    `${patient?.full_name || 'Paciente autorizado'} · prontuário ${patient?.medical_record_number || 'não informado'} · episódio ${visit.visit_number} · situação ${visit.status}. Início: ${day(visit.started_at)}${visit.ended_at ? `; término: ${day(visit.ended_at)}` : ''}.`,
    [...vrefs, ...prefs],
  );

  const rrefs = visible.length
    ? addSources(result, adapter, 'ClinicalRecord', visible, [
        'record_type',
        'event_occurred_at',
        'recorded_at',
        'signed_at',
        'author_name',
        'status',
      ])
    : datasetEvidence(result, adapter);
  fact(
    result,
    `O episódio possui ${visible.length} registro(s) clínico(s) assinado(s)/vigente(s) no recorte autorizado${invalidated.length ? ` e ${invalidated.length} registro(s) marcado(s) como lançado(s) em erro` : ''}.`,
    rrefs,
    'calculation',
  );

  if (visible.length)
    table(
      result,
      'Linha do tempo documentada',
      [
        { key: 'when', label: 'Momento do evento' },
        { key: 'type', label: 'Registro' },
        { key: 'author', label: 'Profissional' },
        { key: 'summary', label: 'Conteúdo registrado' },
      ],
      visible.slice(-40).map((row) => ({
        when: row.event_occurred_at || row.signed_at || row.recorded_at || '—',
        type: labelRecordType(row.record_type),
        author: row.author_name || 'Profissional registrado',
        summary: clinicalSummaryText(row) || 'Registro estruturado sem resumo textual',
        evidenceKeys: [`ClinicalRecord:${row.id}`],
      })),
    );

  result.actions.push(routeAction('Abrir atendimento no prontuário', 'ClinicalVisit', visit.id));
  result.limitations.push(
    'O Cortex apenas resume fatos já registrados e assinados no prontuário dentro da concessão clínica vigente. Não cria diagnóstico, prescrição, classificação de risco ou conduta clínica.',
  );
  if (invalidated.length)
    result.limitations.push(
      'Registros marcados como lançados em erro foram excluídos do resumo clínico corrente, mas permanecem preservados na trilha oficial.',
    );
  return result;
}
