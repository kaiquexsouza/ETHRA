import { createRuntimeFromRequest as createClientFromRequest } from './runtime.ts';
import { ENTITIES, ORGANIZATIONS, PROTECTED, RELATIONS, RUNS } from './retiredScopes.ts';
import { allRows, digest, mayDelete, retiredQuery } from './retirementPolicy.ts';

// Authenticated one-off retirement, not a simulation runner. No unauthenticated access, no
// caller-supplied tenant/entity allowlist, no credentials in source code.
const TYPE = 'retired_data_cleanup';
const CONFIRM = 'REMOVER SOMENTE DADOS DO LAB';
const now = () => new Date().toISOString();
const view = (job: any) =>
  job
    ? {
        id: job.id,
        status: job.status,
        total: job.result?.plan?.length || 0,
        processed: job.result?.cursor || 0,
        counts: job.result?.counts || {},
        backup_uri: job.result?.backup_uri || '',
        verified: job.result?.verified === true,
        error: job.error_message || '',
      }
    : null;

async function mapLimited<T, R>(items: T[], fn: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += 4)
    results.push(...(await Promise.all(items.slice(i, i + 4).map(fn))));
  return results;
}
async function protectedState(db: any) {
  const rows = await Promise.all(
    PROTECTED.map(async (key) => {
      const row = (await db[key.entity].filter({ id: key.id }))[0];
      if (!row || ORGANIZATIONS.includes(row.organization_id))
        throw new Error(
          'Demonstração protegida ausente ou com vínculo divergente. Exclusão bloqueada.',
        );
      return { ...key, hash: await digest(row), organization_id: row.organization_id };
    }),
  );
  return rows;
}
async function checkProtected(db: any, before: any[]) {
  if ((await digest(await protectedState(db))) !== (await digest(before)))
    throw new Error(
      'As demonstrações mudaram desde a preparação; limpeza interrompida para revisão.',
    );
}
async function catalogState(db: any) {
  const names = ['ProcedureCatalog', 'SusReferenceVersion', 'CnesEstablishmentReference'];
  return Promise.all(
    names.map(async (entity) => {
      const rows = await allRows(db[entity], {});
      return {
        entity,
        count: rows.length,
        hash: await digest(rows.sort((a: any, b: any) => a.id.localeCompare(b.id))),
      };
    }),
  );
}
async function jobById(db: any, id: string, actorId: string) {
  const job = (
    await db.CommandExecution.filter({ id, command_type: TYPE, actor_user_id: actorId })
  )[0];
  if (!job) throw new Error('Limpeza não localizada para esta sessão administrativa.');
  return job;
}

Deno.serve(async (req) => {
  let db: any;
  let job: any;
  try {
    const client = createClientFromRequest(req);
    const user = await client.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Autenticação necessária.' }, { status: 401 });
    if (user.role !== 'admin' || user.status === 'inactive')
      return Response.json({ error: 'Operação restrita ao Superadmin ativo.' }, { status: 403 });
    if (req.method !== 'POST')
      return Response.json({ error: 'Método não permitido.' }, { status: 405 });
    const body = await req.json();
    db = client.asServiceRole.entities;

    if (body.action === 'status') {
      const jobs = await db.CommandExecution.filter(
        { command_type: TYPE, actor_user_id: user.id },
        '-created_at',
        1,
      );
      return Response.json({ job: view(jobs[0]) });
    }
    if (body.confirmation !== CONFIRM)
      return Response.json({ error: 'Confirmação da limpeza restrita ausente.' }, { status: 400 });

    if (body.action === 'prepare') {
      const pending = (
        await db.CommandExecution.filter(
          { command_type: TYPE, actor_user_id: user.id, status: { $in: ['processing', 'failed'] } },
          '-created_at',
          1,
        )
      )[0];
      if (pending) return Response.json({ job: view(pending) });
      const before = await protectedState(db);
      const organizations = await db.Organization.filter({ id: { $in: ORGANIZATIONS } });
      for (const row of organizations)
        if (!mayDelete('Organization', row))
          throw new Error('Organização fora do inventário sintético inativo; bloqueado.');
      const runs = await db.LabSimulationRun.filter({ id: { $in: RUNS } });
      for (const row of runs)
        if (!mayDelete('LabSimulationRun', row))
          throw new Error('Uma simulação não está cancelada ou diverge do inventário.');
      const tables = await mapLimited(ENTITIES, async (entity) => ({
        entity,
        rows: await allRows(db[entity], retiredQuery(entity)),
      }));
      for (const { entity, rows } of tables)
        for (const row of rows) {
          if (!mayDelete(entity, row))
            throw new Error(`Origem de ${entity}/${row.id} não confirmada; bloqueado.`);
        }
      const candidateIds = tables.flatMap((t) => t.rows.map((r: any) => r.id));
      // A real operational record pointing into the retired tenant needs manual review.
      // Historical audit references may remain; their records are never rewritten.
      const historical = new Set([
        'AuditLedgerEvent',
        'AuditLog',
        'ActionSignature',
        'ProcessDeletionLog',
        'CommandExecution',
      ]);
      if (candidateIds.length) {
        const backlinks = await mapLimited(
          Object.keys(RELATIONS).filter((n) => !historical.has(n)),
          async (entity) => {
            const fields = RELATIONS[entity];
            if (!fields.length) return [];
            const linked = await db[entity].filter(
              {
                organization_id: { $nin: ORGANIZATIONS },
                $or: fields.map((f) => ({ [f]: { $in: candidateIds } })),
              },
              'id',
              1,
            );
            return linked.map((r: any) => `${entity}/${r.id}`);
          },
        );
        if (backlinks.flat().length)
          throw new Error(
            'Registro institucional referencia dados de teste. Revisão necessária: ' +
              backlinks.flat().join(', '),
          );
        const hashes =
          tables
            .find((t) => t.entity === 'AuditLedgerEvent')
            ?.rows.map((r: any) => r.event_hash)
            .filter(Boolean) || [];
        if (
          hashes.length &&
          (
            await db.AuditLedgerEvent.filter(
              { organization_id: { $nin: ORGANIZATIONS }, previous_hash: { $in: hashes } },
              'id',
              1,
            )
          ).length
        )
          throw new Error('Auditoria possui encadeamento entre ambientes; exclusão bloqueada.');
      }
      const catalogs = await catalogState(db);
      const counts = Object.fromEntries(
        tables.filter((t) => t.rows.length).map((t) => [t.entity, t.rows.length]),
      );
      const plan: any[] = [];
      for (const table of tables)
        for (const row of table.rows)
          plan.push({ entity: table.entity, id: row.id, hash: await digest(row) });
      if (!plan.length)
        return Response.json({
          job: { status: 'completed', total: 0, processed: 0, counts: {}, verified: true },
        });
      const serialized = JSON.stringify({
        purpose: TYPE,
        created_at: now(),
        requested_by: user.id,
        scopes: ORGANIZATIONS,
        tables,
        protected_fingerprints: before,
        catalogs,
      });
      if (new TextEncoder().encode(serialized).length > 18 * 1024 * 1024)
        throw new Error('Cópia excede o limite seguro; nenhuma exclusão iniciada.');
      const backup = await client.asServiceRole.integrations.Core.UploadPrivateFile({
        file: new File([serialized], `retired-data-backup-${Date.now()}.json`, {
          type: 'application/json',
        }),
      });
      if (!backup?.file_uri)
        throw new Error('Cópia privada não confirmada; nenhuma exclusão iniciada.');
      job = await db.CommandExecution.create({
        organization_id: before[0].organization_id,
        command_id: `CLEANUP-${crypto.randomUUID()}`,
        command_type: TYPE,
        actor_user_id: user.id,
        actor_name: user.full_name || user.email,
        entity_type: 'retired_data_cleanup',
        entity_id: 'presentation',
        status: 'processing',
        created_at: now(),
        result: {
          plan,
          cursor: 0,
          counts,
          backup_uri: backup.file_uri,
          before,
          catalogs,
          verified: false,
        },
      });
      return Response.json({ job: view(job) });
    }

    if (body.action === 'next') {
      job = await jobById(db, String(body.jobId || ''), user.id);
      if (job.status === 'completed') return Response.json({ job: view(job) });
      const result = job.result;
      if (!result?.backup_uri || !Array.isArray(result.plan))
        throw new Error('Plano ou cópia de segurança ausentes; bloqueado.');
      await checkProtected(db, result.before);
      const start = Date.now();
      let cursor = Number(result.cursor || 0);
      const stop = Math.min(result.plan.length, cursor + 20);
      while (cursor < stop && Date.now() - start < 18000) {
        const item = result.plan[cursor];
        if (!ENTITIES.includes(item.entity)) throw new Error('Entidade fora da lista autorizada.');
        const current = (await db[item.entity].filter({ id: item.id }))[0];
        if (current) {
          if (!mayDelete(item.entity, current) || (await digest(current)) !== item.hash)
            throw new Error(
              `Registro alterado desde a cópia ou protegido: ${item.entity}/${item.id}.`,
            );
          await db[item.entity].delete(item.id);
        }
        // On a lost response, an already absent ID is safe to acknowledge on retry.
        cursor++;
      }
      job.result = { ...result, cursor };
      await db.CommandExecution.update(job.id, {
        status: 'processing',
        result: job.result,
        error_message: '',
      });
      job.status = 'processing';
      if (cursor === result.plan.length) {
        await checkProtected(db, result.before);
        if ((await digest(await catalogState(db))) !== (await digest(result.catalogs)))
          throw new Error(
            'Catálogos de referência mudaram durante a limpeza. Conferência final necessária.',
          );
        const remaining = await mapLimited(ENTITIES, async (entity) =>
          (await db[entity].filter(retiredQuery(entity), 'id', 1)).length ? entity : '',
        );
        if (remaining.some(Boolean))
          throw new Error(
            'Resíduos fora do plano inicial encontrados: ' + remaining.filter(Boolean).join(', '),
          );
        job.result.verified = true;
        job.status = 'completed';
        await db.CommandExecution.update(job.id, {
          status: 'completed',
          result: job.result,
          completed_at: now(),
          error_message: '',
        });
      }
      return Response.json({ job: view(job) });
    }
    return Response.json({ error: 'Ação de manutenção inválida.' }, { status: 400 });
  } catch (error) {
    const message = String(error?.message || 'Limpeza interrompida.');
    if (db && job?.id)
      await db.CommandExecution.update(job.id, { status: 'failed', error_message: message }).catch(
        () => {},
      );
    return Response.json({ error: message }, { status: 409 });
  }
});
