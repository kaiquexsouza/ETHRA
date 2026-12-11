// Administrative projection only. Never copies the discharge narrative or releases a bed.
export async function syncClosedAppointment(db: any, user: any, visit: any) {
  if (!visit.appointment_id || !['completed', 'closed'].includes(visit.status))
    return { status: 'not_applicable' };
  const appointment = (
    await db.CareAppointment.filter({
      id: visit.appointment_id,
      organization_id: visit.organization_id,
      unit_id: visit.unit_id,
      patient_id: visit.patient_id,
    })
  )[0];
  if (!appointment || appointment.visit_id !== visit.id)
    return {
      status: 'review_required',
      message: 'Encaminhamento da agenda divergente; nenhuma marcação foi alterada.',
    };
  if (['cancelled', 'no_show'].includes(appointment.status))
    return {
      status: 'review_required',
      message:
        'Marcação cancelada ou sem comparecimento exige conciliação com o episódio encerrado.',
    };
  await db.CareAppointment.update(appointment.id, {
    status: 'completed',
    updated_at: new Date().toISOString(),
  });
  const command = `clinical-close:${visit.id}`;
  const prior = (
    await db.CareOperationEvent.filter({
      organization_id: visit.organization_id,
      unit_id: visit.unit_id,
      command_id: command,
    })
  )[0];
  if (!prior)
    await db.CareOperationEvent.create({
      organization_id: visit.organization_id,
      unit_id: visit.unit_id,
      command_id: command,
      entity_type: 'care_appointment',
      entity_id: appointment.id,
      action: 'appointment_completed_from_signed_encounter',
      from_status: appointment.status,
      to_status: 'completed',
      actor_user_id: user.id,
      actor_name: user.full_name || '',
      occurred_at: new Date().toISOString(),
      references: { patient_id: visit.patient_id, visit_id: visit.id },
      summary: 'Episódio concluído no PEP; leito e higienização mantêm controle próprio.',
    });
  return { status: 'completed', appointment_id: appointment.id };
}
