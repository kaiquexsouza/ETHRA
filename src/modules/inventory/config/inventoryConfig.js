export const INVENTORY_LOCATION_TYPE_LABELS = {
  central: 'Estoque central',
  sector: 'Estoque setorial',
  substock: 'Subestoque',
};

export const INVENTORY_MOVEMENT_LABELS = {
  opening: 'Saldo inicial',
  receipt: 'Entrada / recebimento',
  transfer_out: 'Transferência - saída',
  transfer_in: 'Transferência - entrada',
  issue: 'Consumo / baixa',
  return: 'Devolução',
  adjustment_plus: 'Ajuste positivo',
  adjustment_minus: 'Ajuste negativo',
};

export const INVENTORY_REQUEST_STATUS_LABELS = {
  draft: 'Em lançamento',
  pending: 'Em autorização',
  approved: 'Pronta / autorizada',
  partially_delivered: 'Atendida parcial',
  delivered: 'Atendida total',
  rejected: 'Rejeitada',
  cancelled: 'Cancelada',
};

export const INVENTORY_COUNT_STATUS_LABELS = {
  open: 'Aberto',
  counted: 'Contado',
  posted: 'Ajustado',
  cancelled: 'Cancelado',
};

export const INVENTORY_DEFAULT_CATEGORIES = [
  'Material hospitalar',
  'Material administrativo',
  'Higienização',
  'EPI',
  'Manutenção',
  'Nutrição',
  'Medicamentos',
  'Outros',
];

export function inventoryDaysUntil(date) {
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${date}T00:00:00`);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}
