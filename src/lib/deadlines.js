export const daysUntil = (dateString) => {
  if (!dateString) return null;
  const target = new Date(`${dateString}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
};

export const deadlineLevel = (days) => {
  if (days == null) return 'unknown';
  if (days < 0) return 'expired';
  if (days <= 30) return 'critical';
  if (days <= 60) return 'attention';
  if (days <= 90) return 'preventive';
  return 'regular';
};

export const deadlineLabel = (days) => {
  if (days == null) return 'Sem vencimento';
  if (days < 0) return `Vencido há ${Math.abs(days)} dia${Math.abs(days) === 1 ? '' : 's'}`;
  if (days === 0) return 'Vence hoje';
  return `Vence em ${days} dia${days === 1 ? '' : 's'}`;
};
