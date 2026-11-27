import { readAll } from './access.ts';
import {
  SECTORS,
  canSee,
  isRecipient,
  isTerminal,
  ownerOf,
  arrivalFor,
  processHref,
  visibilityQuery,
  activeQuery,
  terminalQuery,
} from './policy.ts';

const PROCESS_FIELDS = [
  'id',
  'organization_id',
  'unit_id',
  'process_type',
  'year',
  'sequence',
  'created_date',
  'protocol_number',
  'subject',
  'priority',
  'requester_user_id',
  'requester_name',
  'requester_department_id',
  'target_department_id',
  'target_department_name',
  'current_department_id',
  'current_responsible_user_id',
  'coordinator_user_id',
  'coordinator_approval_status',
  'participant_user_ids',
  'participant_department_ids',
  'status',
  'current_stage',
  'opened_at',
  'last_movement_at',
];
const MOVEMENT_FIELDS = [
  'id',
  'process_id',
  'organization_id',
  'unit_id',
  'from_stage',
  'to_stage',
  'from_department_id',
  'to_department_id',
  'movement_type',
  'occurred_at',
  'signature_id',
  'snapshot',
];
// Closed processes grow forever; the inbox shows the most recent ones and says so.
export const CLOSED_LIMIT = 200;
const ID_CHUNK = 200;

// Single-value scopes use equality (index-friendly); several units use $in.
function scopeQuery(units: any[]) {
  const organizationIds = [...new Set(units.map((unit: any) => unit.organization_id))];
  const unitIds = units.map((unit: any) => unit.id);
  return {
    organization_id: organizationIds.length === 1 ? organizationIds[0] : { $in: organizationIds },
    unit_id: unitIds.length === 1 ? unitIds[0] : { $in: unitIds },
  };
}

function visibleQuery(context: any, extra: any) {
  const visibility = visibilityQuery(context.user, context.permissions);
  return { $and: [scopeQuery(context.units), extra, ...(visibility ? [visibility] : [])] };
}

function keepVisible(rows: any[], context: any) {
  const unitById = new Map(context.units.map((unit: any) => [unit.id, unit]));
  // canSee() stays the authoritative check even though the query already narrowed.
  return rows.filter(
    (process: any) =>
      (unitById.get(process.unit_id) as any)?.organization_id === process.organization_id &&
      canSee(process, context.user, context.permissions),
  );
}

async function readInChunks(repository: any, base: any, ids: string[], fields: string[]) {
  const rows: any[] = [];
  for (let start = 0; start < ids.length; start += ID_CHUNK)
    rows.push(
      ...(await readAll(
        repository,
        { ...base, process_id: { $in: ids.slice(start, start + ID_CHUNK) } },
        'id',
        fields,
        30000,
      )),
    );
  return rows;
}

export async function workspace(db: any, context: any) {
  const { user, permissions, units, sectors } = context;
  const empty = {
    ok: true,
    sectors: sectors.map((sector: any) => ({
      key: sector.key,
      label: sector.label,
      path: sector.path,
      total: 0,
      unread: 0,
    })),
    processes: [],
    closed_limit: CLOSED_LIMIT,
    closed_has_more: false,
    refreshed_at: new Date().toISOString(),
  };
  if (!units.length || !sectors.length) return empty;
  const scope = scopeQuery(units);
  const organizationIds = [...new Set(units.map((unit: any) => unit.organization_id))];
  const unitById = new Map(units.map((unit: any) => [unit.id, unit]));

  const active = keepVisible(
    await readAll(
      db.Process,
      visibleQuery(context, activeQuery),
      '-last_movement_at',
      PROCESS_FIELDS,
    ),
    context,
  );
  // Closed history is only needed by sectors that follow their requests ("Encerradas").
  const followsClosed = sectors.some((sector: any) =>
    ['purchases', 'contracts', 'origin'].includes(sector.key),
  );
  const closedPage = followsClosed
    ? await db.Process.filter(
        visibleQuery(context, terminalQuery),
        '-last_movement_at',
        CLOSED_LIMIT + 1,
        0,
        PROCESS_FIELDS,
      )
    : [];
  const closed = keepVisible(closedPage.slice(0, CLOSED_LIMIT), context);
  const processes = [...active, ...closed];

  const recipientIds = active
    .filter((process) => isRecipient(process, user, permissions))
    .map((process) => process.id);
  const movements = recipientIds.length
    ? await readInChunks(db.ProcessMovement, scope, recipientIds, MOVEMENT_FIELDS)
    : [];
  const receipts =
    recipientIds.length && !context.preview
      ? await readInChunks(db.ProcessInboxReceipt, { ...scope, user_id: user.id }, recipientIds, [
          'process_id',
          'sector_key',
          'delivery_key',
        ])
      : [];
  const departments = await readAll(
    db.Department,
    {
      organization_id: organizationIds.length === 1 ? organizationIds[0] : { $in: organizationIds },
    },
    'id',
    ['id', 'name', 'organization_id'],
  );
  const departmentNames = new Map(
    departments.map((department: any) => [
      `${department.organization_id}:${department.id}`,
      department.name,
    ]),
  );
  const departmentName = (id: string, organizationId: string) =>
    departmentNames.get(`${organizationId}:${id}`) || 'Setor não informado';
  const historyByProcess = new Map();
  for (const movement of movements) {
    if (!historyByProcess.has(movement.process_id)) historyByProcess.set(movement.process_id, []);
    historyByProcess.get(movement.process_id).push(movement);
  }
  const readKeys = new Set(
    receipts.map(
      (receipt: any) => `${receipt.process_id}:${receipt.sector_key}:${receipt.delivery_key}`,
    ),
  );
  const rows = processes.map((process) => {
    const owner = ownerOf(process);
    const recipient = isRecipient(process, user, permissions);
    const arrival = recipient
      ? arrivalFor(
          process,
          (historyByProcess.get(process.id) || []).filter(
            (movement: any) =>
              movement.organization_id === process.organization_id &&
              movement.unit_id === process.unit_id,
          ),
        )
      : null;
    // Minimized notification data: never descriptions, documents, amounts or clinical content.
    return {
      id: process.id,
      unit_id: process.unit_id,
      unit_label: (unitById.get(process.unit_id) as any)?.code || '',
      process_type: process.process_type,
      year: process.year,
      protocol_number: process.protocol_number,
      subject: process.subject,
      priority: process.priority,
      requester_name: process.requester_name,
      origin_label: departmentName(process.requester_department_id, process.organization_id),
      current_department_label: departmentName(
        process.current_department_id,
        process.organization_id,
      ),
      current_stage: process.current_stage,
      status: process.status,
      sector_key: owner,
      sector_label:
        SECTORS.find((sector) => sector.key === owner)?.label ||
        (isTerminal(process) ? 'Encerrado' : 'Roteamento a revisar'),
      recipient,
      terminal: isTerminal(process),
      delivery_key: arrival?.delivery_key || '',
      arrived_at: arrival?.arrived_at || '',
      from_label: arrival
        ? departmentName(arrival.from_department_id, process.organization_id)
        : '',
      unread: Boolean(arrival && !readKeys.has(`${process.id}:${owner}:${arrival.delivery_key}`)),
      last_movement_at: process.last_movement_at,
      href: processHref(process, permissions),
    };
  });
  return {
    ok: true,
    preview: context.preview,
    sectors: sectors.map((sector: any) => {
      const entries = rows.filter((row) => row.recipient && row.sector_key === sector.key);
      return {
        key: sector.key,
        label: sector.label,
        path: sector.path,
        total: entries.length,
        unread: entries.filter((row) => row.unread).length,
      };
    }),
    processes: rows,
    closed_limit: CLOSED_LIMIT,
    closed_has_more: closedPage.length > CLOSED_LIMIT,
    refreshed_at: new Date().toISOString(),
  };
}

// Protocol directory: filters and order run in the query; at most PROTOCOL_LIMIT rows
// are returned and `truncated` says when more exist (never a silent partial list).
export const PROTOCOL_LIMIT = 2000;
const PROTOCOL_SORT: Record<string, string> = {
  created_desc: '-opened_at',
  created_asc: 'opened_at',
  number_desc: '-sequence',
  number_asc: 'sequence',
};

export async function protocolDirectory(db: any, context: any, filters: any = {}) {
  if (!context.units.length)
    return { processes: [], complete: true, truncated: false, limit: PROTOCOL_LIMIT };
  const extra: any = {};
  if (/^\d{4}$/.test(String(filters.year || ''))) extra.year = Number(filters.year);
  if (['purchase', 'contracting'].includes(filters.type)) extra.process_type = filters.type;
  if (typeof filters.status === 'string' && /^[a-z_]{1,40}$/.test(filters.status))
    extra.status = filters.status;
  const query = visibleQuery(context, extra);
  const sort = PROTOCOL_SORT[filters.order] || '-opened_at';
  const rows: any[] = [];
  for (let skip = 0; rows.length <= PROTOCOL_LIMIT; skip += 1000) {
    const page = await db.Process.filter(query, sort, 1000, skip, PROCESS_FIELDS);
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const truncated = rows.length > PROTOCOL_LIMIT;
  return {
    processes: keepVisible(rows.slice(0, PROTOCOL_LIMIT), context),
    complete: !truncated,
    truncated,
    limit: PROTOCOL_LIMIT,
  };
}
