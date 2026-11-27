import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { exportBpaFile } from './modules/bpaExport.ts';
import { billingWorkspace } from './modules/workspace.ts';
import { accessFor, allowedUnits, readAll, unitFor } from './modules/access.ts';
import { BillingError, text, validCompetence } from './modules/policy.ts';
import {
  captureEvent,
  listCatalogue,
  listContractRates,
  revalidateEvent,
} from './modules/production.ts';
import { createBatch, resumeBatch, validateBatch } from './modules/batches.ts';
import { preflight } from './modules/preflight.ts';
import { forwardContractCompetence } from './modules/contractFlow.ts';
import {
  cancelContractEntry,
  contractEntryWorkspace,
  createContractEntry,
} from './modules/contractEntries.ts';
import {
  professionalWorkspace,
  professionalChoices,
  saveProfessional,
  saveProfessionalDocument,
  saveEngagement,
  saveSpecialty,
} from './modules/professionals.ts';
import { captureClinicalCandidate, listClinicalCandidates } from './modules/clinicalCandidates.ts';

import { careAuthorizationWorkspace, bindCareAuthorization } from './modules/careAuthorizations.ts';

const writes = new Set([
  'export_bpa_file',
  'bind_care_authorization',
  'capture',
  'validate',
  'create_batch',
  'resume_batch',
  'batch_status',
  'save_professional',
  'save_professional_document',
  'save_engagement',
  'save_specialty',
  'forward_contract_competence',
  'create_contract_entry',
  'cancel_contract_entry',
  'capture_clinical_candidate',
]);
// Workspace reads intentionally do not require a billing competence.
const reads = new Set([
  'workspace',
  'care_authorization_workspace',
  'list_units',
  'list_events',
  'list_batches',
  'list_catalogue',
  'preflight',
  'professional_workspace',
  'professional_choices',
  'list_contract_rates',
  'contract_entry_workspace',
  'clinical_candidates',
  'cortex_projection',
]);
Deno.serve(async (req) => {
  try {
    const client = createClientFromRequest(req);
    const user = await client.auth.me();
    if (!user?.id) return Response.json({ error: 'Sessão necessária.' }, { status: 401 });
    if (user.status === 'inactive')
      return Response.json({ error: 'Usuário inativo.' }, { status: 403 });
    if (req.method !== 'POST') return Response.json({ error: 'Utilize POST.' }, { status: 405 });
    let body: any;
    try {
      body = await req.json();
    } catch {
      throw new BillingError('JSON inválido.');
    }
    if (!body || Array.isArray(body) || typeof body !== 'object')
      throw new BillingError('Objeto de requisição inválido.');
    const action = text(body.action);
    if (!writes.has(action) && !reads.has(action))
      throw new BillingError('Ação de faturamento não suportada.');
    const db = client.asServiceRole.entities;
    const access = await accessFor(db, user, writes.has(action));
    if (action === 'cortex_projection') {
      const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
      const fields = [
        'id',
        'organization_id',
        'unit_id',
        'visit_id',
        'procedure_code',
        'procedure_name',
        'status',
        'competence',
        'quantity',
        'billing_type',
        'validation_errors',
        'contract_finance_status',
      ];
      const rows: any[] = [];
      for (let skip = 0; skip <= 2000; skip += 250) {
        const page = await db.BillingEvent.filter(
          { organization_id: unit.organization_id, unit_id: unit.id },
          'id',
          250,
          skip,
          fields,
        );
        if (!Array.isArray(page) || rows.length + page.length > 2000)
          throw new BillingError('Recorte amplo; refine a consulta.', 413);
        rows.push(...page);
        if (page.length < 250) return Response.json({ rows, complete: true });
      }
      throw new BillingError('Recorte incompleto.', 413);
    }
    if (action === 'workspace') return Response.json(await billingWorkspace(db, access, body));
    if (action === 'care_authorization_workspace')
      return Response.json(await careAuthorizationWorkspace(db, access, body));
    if (action === 'bind_care_authorization')
      return Response.json(await bindCareAuthorization(db, access, body));
    if (action === 'professional_workspace')
      return Response.json(await professionalWorkspace(db, access, body));
    if (action === 'professional_choices')
      return Response.json(await professionalChoices(db, access, body));
    if (action === 'save_professional')
      return Response.json(await saveProfessional(db, access, body));
    if (action === 'save_professional_document')
      return Response.json(await saveProfessionalDocument(db, access, body));
    if (action === 'save_engagement') return Response.json(await saveEngagement(db, access, body));
    if (action === 'save_specialty') return Response.json(await saveSpecialty(db, access, body));
    if (action === 'list_units') return Response.json({ units: await allowedUnits(db, access) });
    if (action === 'list_catalogue') return Response.json(await listCatalogue(db, access, body));
    if (action === 'list_contract_rates')
      return Response.json(await listContractRates(db, access, body));
    if (action === 'contract_entry_workspace')
      return Response.json(await contractEntryWorkspace(db, access, body));
    if (action === 'clinical_candidates')
      return Response.json(await listClinicalCandidates(db, access, body));
    if (action === 'capture_clinical_candidate')
      return Response.json(await captureClinicalCandidate(db, access, body));
    if (action === 'create_contract_entry')
      return Response.json(await createContractEntry(db, access, body));
    if (action === 'cancel_contract_entry')
      return Response.json(await cancelContractEntry(db, access, body));
    if (action === 'preflight') return Response.json(await preflight(db, access, body));
    if (action === 'capture') return Response.json(await captureEvent(db, access, body));
    if (action === 'validate') return Response.json(await revalidateEvent(db, access, body));
    if (action === 'create_batch') return Response.json(await createBatch(db, access, body));
    if (action === 'resume_batch') return Response.json(await resumeBatch(db, access, body));
    if (action === 'batch_status') return Response.json(await validateBatch(db, access, body));
    if (action === 'export_bpa_file') return Response.json(await exportBpaFile(db, access, body));
    if (action === 'forward_contract_competence')
      return Response.json(await forwardContractCompetence(db, access, body));
    const unit = await unitFor(db, access, text(body.unitId), text(body.organizationId));
    if (!validCompetence(body.competence))
      throw new BillingError('Selecione a competência de apresentação.');
    const query: any = {
      organization_id: unit.organization_id,
      unit_id: unit.id,
      competence: body.competence,
    };
    if (action === 'list_events' && body.status) query.status = body.status;
    const rows = await readAll(
      action === 'list_events' ? db.BillingEvent : db.BillingBatch,
      query,
      '-created_at',
    );
    return Response.json(
      action === 'list_events'
        ? { events: rows, complete: true }
        : { batches: rows, complete: true },
    );
  } catch (error) {
    const known = error instanceof BillingError;
    return Response.json(
      {
        error: known
          ? error.message
          : 'Falha no faturamento. Confira o estado salvo antes de repetir uma gravação.',
      },
      { status: known ? error.status : 500 },
    );
  }
});
