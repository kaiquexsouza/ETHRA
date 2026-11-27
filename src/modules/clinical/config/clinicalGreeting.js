export const DEFAULT_CLINICAL_TIME_ZONE = 'America/Sao_Paulo';
export function validTimeZone(value) {
  try {
    if (value) {
      new Intl.DateTimeFormat('pt-BR', { timeZone: value }).format();
      return value;
    }
  } catch {}
  return DEFAULT_CLINICAL_TIME_ZONE;
}
export function clinicalGreeting(date = new Date(), timeZone = DEFAULT_CLINICAL_TIME_ZONE) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: validTimeZone(timeZone),
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(date),
  );
  return hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
}
export function clinicianDisplayName(identity) {
  const name = String(identity?.display_name || '').trim();
  if (!name) return '';
  const salutation =
    identity?.status === 'linked' && ['Dr.', 'Dra.'].includes(identity?.salutation)
      ? identity.salutation
      : '';
  return salutation ? `${salutation} ${name.replace(/^(?:Dr\.?|Dra\.?)\s+/i, '')}` : name;
}
