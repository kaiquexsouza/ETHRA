const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
export const protocolCreatedAt = (row) => row.opened_at || row.created_date || '';
export function protocolDay(row, timeZone = 'America/Sao_Paulo') {
  const value = protocolCreatedAt(row);
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}
export function compareProtocols(a, b, order = 'created_desc') {
  const number = (row) =>
    Number(row.sequence) || Number(String(row.protocol_number || '').match(/-(\d+)$/)?.[1]) || 0;
  const date = (row) => Date.parse(protocolCreatedAt(row)) || 0;
  const tie =
    String(a.protocol_number || '').localeCompare(String(b.protocol_number || ''), 'pt-BR', {
      numeric: true,
    }) || String(a.id).localeCompare(String(b.id));
  if (order === 'number_asc' || order === 'number_desc')
    return (
      (order === 'number_asc' ? 1 : -1) *
      (Number(a.year || 0) - Number(b.year || 0) || number(a) - number(b) || tie)
    );
  return (order === 'created_asc' ? 1 : -1) * (date(a) - date(b) || tie);
}
export function filterProtocols(rows, filters = {}, timeZone = 'America/Sao_Paulo') {
  const {
    q = '',
    year = '',
    type = '',
    status = '',
    unitId = '',
    from = '',
    to = '',
    requester = '',
    protocol = '',
    order = 'created_desc',
  } = filters;
  return rows
    .filter((row) => {
      const day = protocolDay(row, timeZone);
      return (
        (!unitId || row.unit_id === unitId) &&
        (!year || String(row.year) === String(year)) &&
        (!type || row.process_type === type) &&
        (!status || row.status === status) &&
        (!from || (day && day >= from)) &&
        (!to || (day && day <= to)) &&
        (!requester || normalize(row.requester_name).includes(normalize(requester))) &&
        (!protocol || normalize(row.protocol_number).includes(normalize(protocol))) &&
        (!q ||
          normalize(
            [row.protocol_number, row.subject, row.requester_name, row.target_department_name].join(
              ' ',
            ),
          ).includes(normalize(q.trim())))
      );
    })
    .sort((a, b) => compareProtocols(a, b, order));
}
