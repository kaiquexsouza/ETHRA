import { createRuntimeFromRequest } from './runtime.ts';

// Exportação para a migração ao PostgreSQL (docs/PLANO_MIGRACAO_DADOS.md).
// Desligada por padrão: só responde com ETHRA_EXPORT_ENABLED=true e para administrador.
const ENTITY_NAME = /^[A-Z][A-Za-z0-9]{1,63}$/;
const PAGE_MAX = 500;
const COUNT_PAGES_PER_CALL = 20;

function fail(message: string, status: number) {
  const error = new Error(message) as any;
  error.status = status;
  return error;
}

function bounded(value: unknown, fallback: number, min: number, max: number) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max)
    throw fail('Paginação inválida.', 400);
  return number;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') throw fail('Use POST.', 405);
    if (Deno.env.get('ETHRA_EXPORT_ENABLED') !== 'true')
      throw fail('Exportação desligada neste ambiente.', 403);
    const runtime = createRuntimeFromRequest(req);
    const user = await runtime.auth.me();
    if (!user) throw fail('Sessão não autenticada.', 401);
    if (user.role !== 'admin' || user.status === 'inactive')
      throw fail('Exportação restrita a administrador ativo.', 403);
    const body = await req.json();
    if (!['page', 'count'].includes(body.action))
      throw fail('Ação de exportação não reconhecida.', 400);
    if (!ENTITY_NAME.test(String(body.entity || ''))) throw fail('Entidade inválida.', 400);
    const skip = bounded(body.skip, 0, 0, 10_000_000);
    const table = runtime.asServiceRole.entities[body.entity];
    // Registro de quem exportou o quê, sem dado de registro.
    console.log(
      JSON.stringify({
        event: 'ethra_export',
        action: body.action,
        entity: body.entity,
        skip,
        user_id: user.id,
      }),
    );
    if (body.action === 'page') {
      const limit = bounded(body.limit, PAGE_MAX, 1, PAGE_MAX);
      return Response.json({ records: await table.filter({}, 'id', limit, skip) });
    }
    // Contagem: os registros não saem do Base44. Só a página vazia encerra, porque o
    // provedor pode devolver menos que o pedido sem ter acabado.
    let counted = 0;
    for (let page = 0; page < COUNT_PAGES_PER_CALL; page += 1) {
      const rows = await table.filter({}, 'id', PAGE_MAX, skip + counted);
      if (!rows.length) return Response.json({ counted, done: true });
      counted += rows.length;
    }
    return Response.json({ counted, done: false, next_skip: skip + counted });
  } catch (error) {
    const status = Number(error?.status || 500);
    return Response.json(
      { error: status >= 500 ? 'Não foi possível exportar esta página.' : error.message },
      { status },
    );
  }
});
