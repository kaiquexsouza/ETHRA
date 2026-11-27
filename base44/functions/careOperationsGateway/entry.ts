import { createRuntimeFromRequest } from './runtime.ts';
import { CareError, text, accessFor, unitFor, execute } from './common.ts';
import { cortexProjection, operationalHistory } from './readViews.ts';
import { receptionResult } from './receptionResult.ts';
import { receptionContext } from './receptionAccess.ts';
import { operationalContext } from './operationalAccess.ts';
import { operationalCensus } from './census.ts';
import { workspace } from './workspace.ts';
import { searchPatients } from './references.ts';
import { handleScheduling } from './scheduling.ts';
import { handleGuides } from './guides.ts';
import { handleBeds, handleSurgery } from './hospital.ts';

const routes: any = {
  create_resource: ['scheduling', 'surgery'],
  set_resource_status: ['scheduling', 'surgery'],
  create_slot: ['scheduling'],
  set_slot_status: ['scheduling'],
  create_appointment: ['scheduling'],
  set_appointment_status: ['scheduling', 'attendance'],
  check_in: ['attendance'],
  create_authorization: ['guides'],
  set_authorization_status: ['guides'],
  create_bed: ['beds'],
  reserve_bed: ['beds'],
  occupy_bed: ['beds'],
  release_bed: ['beds'],
  transfer_bed: ['beds'],
  set_bed_availability: ['beds'],
  create_surgical_case: ['surgery'],
  set_surgical_status: ['surgery'],
};
Deno.serve(async (req) => {
  let readRequest = false;
  try {
    if (req.method !== 'POST') throw new CareError('Utilize POST.', 405);
    const runtime = createRuntimeFromRequest(req);
    const user = await runtime.auth.me();
    const body = await req.json();
    if (!body || Array.isArray(body) || typeof body !== 'object')
      throw new CareError('Requisição inválida.');
    const action = text(body.action),
      area = text(body.area);
    const write = Boolean(routes[action]);
    readRequest = !write;
    if (
      !write &&
      ![
        'list_units',
        'workspace',
        'search_patients',
        'history',
        'cortex_projection',
        'cortex_census',
      ].includes(action)
    )
      throw new CareError('Ação não suportada.');
    if (write && !routes[action].includes(area))
      throw new CareError('Ação fora da área operacional.', 403);
    const db = runtime.asServiceRole.entities;
    const context =
      action === 'check_in'
        ? await receptionContext(db, user, body)
        : action === 'cortex_census'
          ? null
          : await operationalContext(db, user, body, write);
    const access = context?.access || (await accessFor(db, user, area, false));
    if (action === 'list_units')
      return Response.json({
        units: access.units.map((unit) => ({
          id: unit.id,
          organization_id: unit.organization_id,
          code: unit.code,
          name: unit.name,
        })),
      });
    const unit = context?.unit || (await unitFor(db, access, text(body.unitId)));
    if (action === 'cortex_census')
      return Response.json(await operationalCensus(db, access, unit, body));
    if (action === 'cortex_projection')
      return Response.json(await cortexProjection(db, access, unit));
    if (action === 'workspace') return Response.json(await workspace(db, access, unit, body));
    if (action === 'search_patients')
      return Response.json(await searchPatients(db, access, unit, body));
    if (action === 'history')
      return Response.json(await operationalHistory(db, access, unit, body));
    const result = await execute(db, access, unit, body, () => {
      if (area === 'guides') return handleGuides(db, access, unit, body);
      if (area === 'beds') return handleBeds(db, access, unit, body);
      if (['create_surgical_case', 'set_surgical_status'].includes(action))
        return handleSurgery(db, access, unit, body);
      return handleScheduling(db, access, unit, body);
    });
    return Response.json(action === 'check_in' ? receptionResult(result) : result);
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof CareError
            ? error.message
            : readRequest
              ? 'Não foi possível concluir a consulta. Nenhum resultado foi apresentado. Tente atualizar.'
              : 'A operação não foi concluída integralmente. Confira o estado e repita com o mesmo comando; nenhuma etapa clínica foi presumida.',
      },
      { status: error instanceof CareError ? error.status : 500 },
    );
  }
});
