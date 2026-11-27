export const ASSET_STATUS = {
  active: 'Ativo',
  inactive: 'Inativo',
  maintenance: 'Em manutenção',
  disposed: 'Baixado',
  open: 'Aberta',
  assigned: 'Atribuída',
  in_progress: 'Em execução',
  waiting_parts: 'Aguardando peças',
  completed: 'Concluída',
  cancelled: 'Cancelada',
};
export const MAINTENANCE_TYPES = {
  corrective: 'Corretiva',
  preventive: 'Preventiva',
  calibration: 'Calibração',
  inspection: 'Inspeção',
  other: 'Outra',
};
export function assetFields(action, workspace, form = {}) {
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
  const list = (values) => Object.entries(values).map(([value, label]) => ({ value, label }));
  const people = options(w.people, (row) => row.name);
  const assets = options(w.assets, (row) => `${row.asset_code} • ${row.name}`);
  const reason = field('reason', 'Justificativa / evidência da operação', 'textarea');
  if (action === 'create_asset')
    return [
      field('assetCode', 'Código patrimonial'),
      field('name', 'Nome do equipamento / bem'),
      field('category', 'Categoria', 'text', false),
      field('manufacturer', 'Fabricante', 'text', false),
      field('model', 'Modelo', 'text', false),
      field('serialNumber', 'Número de série', 'text', false),
      field('location', 'Localização física'),
      field('responsibleUserId', 'Responsável vinculado', 'select', false, people),
      field(
        'receiptLineId',
        'Origem: item de recebimento conferido',
        'select',
        false,
        options(w.receipt_lines, (row) => row.label),
      ),
      field(
        'sourceItemIndex',
        'Número da unidade física dentro da quantidade recebida',
        'number',
        Boolean(form.receiptLineId),
      ),
    ];
  if (action === 'transfer_asset')
    return [
      field('location', 'Nova localização'),
      field('responsibleUserId', 'Novo responsável', 'select', false, people),
      reason,
    ];
  if (action === 'release_asset') return [reason];
  if (action === 'create_order')
    return [
      field('assetId', 'Ativo', 'select', true, assets),
      field('maintenanceType', 'Tipo de manutenção', 'select', true, list(MAINTENANCE_TYPES)),
      field(
        'priority',
        'Prioridade administrativa',
        'select',
        true,
        list({ low: 'Baixa', normal: 'Normal', high: 'Alta', urgent: 'Urgente' }),
      ),
      field('assignedTo', 'Responsável pela execução', 'select', false, people),
      field('problemDescription', 'Necessidade / problema informado', 'textarea'),
      field('blocksUse', 'Esta OS torna o equipamento indisponível para uso', 'checkbox', false),
    ];
  if (action === 'set_order_status')
    return [
      field(
        'assignedTo',
        'Responsável pela execução',
        'select',
        ['assigned', 'in_progress'].includes(form.status),
        people,
      ),
      field(
        'resolution',
        'Registro da execução / justificativa / peças necessárias',
        'textarea',
        ['completed', 'cancelled', 'waiting_parts'].includes(form.status),
      ),
    ];
  if (action === 'create_plan')
    return [
      field('assetId', 'Ativo', 'select', true, assets),
      field('name', 'Nome do plano preventivo'),
      field(
        'maintenanceType',
        'Tipo',
        'select',
        true,
        list({ preventive: 'Preventiva', calibration: 'Calibração', inspection: 'Inspeção' }),
      ),
      field('intervalDays', 'Periodicidade definida pela unidade (dias)', 'number'),
      field('nextDueOn', 'Próxima data programada', 'date'),
      field('referenceNote', 'Referência do fabricante / plano aprovado', 'textarea'),
      field('blocksUse', 'A OS deste plano deve impedir o uso até liberação', 'checkbox', false),
    ];
  if (action === 'generate_plan_order')
    return [field('assignedTo', 'Responsável pela OS', 'select', false, people)];
  return [];
}
