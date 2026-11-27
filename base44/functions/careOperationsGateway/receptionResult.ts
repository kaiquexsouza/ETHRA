const pick = (row: any, fields: string[]) =>
  row ? Object.fromEntries(fields.filter((key) => key in row).map((key) => [key, row[key]])) : null;

// Apply to fresh results and persisted legacy command replies. No narrative in reception output.
export function receptionResult(result: any) {
  return {
    appointment: pick(result.appointment, [
      'id',
      'organization_id',
      'unit_id',
      'patient_id',
      'appointment_number',
      'appointment_type',
      'scheduled_start',
      'scheduled_end',
      'status',
      'visit_id',
      'queue_ticket_id',
      'checked_in_at',
      'updated_at',
    ]),
    visit: pick(result.visit, ['id', 'visit_number', 'patient_id', 'unit_id', 'status']),
    ticket: pick(result.ticket, ['id', 'ticket_code', 'status']),
    idempotent: result.idempotent === true,
  };
}
