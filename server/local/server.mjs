import http from 'node:http';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { resolve, relative, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDataStore } from './data.mjs';
import { createAuthStore, sessionCookie } from './auth.mjs';
import { createFileStore } from './files.mjs';
import { loadGateways } from './gateways.mjs';
import { localError, unavailable } from './errors.mjs';
import { demoModeStatus, listDemoPersonas, resolveDemoPersona } from './demoMode.mjs';

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const methods = new Set(['list', 'filter', 'get', 'create', 'update', 'bulkCreate', 'delete']);
const contentTypes = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.html': 'text/html',
};

export async function createLocalServer({
  directory = resolve(projectRoot, '.ethra-local'),
  env = process.env,
  development = false,
} = {}) {
  await mkdir(directory, { recursive: true });
  const store = createDataStore({
    filename: resolve(directory, 'data.sqlite'),
    schemasDirectory: resolve(projectRoot, 'base44/entities'),
  });
  const auth = createAuthStore(resolve(directory, 'auth.sqlite'));
  const files = await createFileStore({ directory: resolve(directory, 'files'), store, auth });
  const gateways = await loadGateways({ env });
  let origin;
  let vite;
  const internal = store.entitiesFor(null, { serviceRole: true });

  async function contextFor(session) {
    const user = await internal.User.get(session.user_id);
    if (!user || user.status === 'inactive')
      throw localError('Usuário inativo.', 403, 'LOCAL_USER_INACTIVE');
    return { user, session, store, files, origin, depth: 0 };
  }

  async function dispatch(request) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') throw localError('Acesso entre origens não permitido.', 403);
    const requestOrigin = request.headers.get('origin');
    if (requestOrigin && requestOrigin !== origin)
      throw localError('Origem não autorizada.', 403, 'LOCAL_ORIGIN_REJECTED');
    if (
      !['GET', 'HEAD'].includes(request.method) &&
      request.headers.get('x-ethra-client') !== 'local-runtime'
    )
      throw localError('Requisição local inválida.', 403, 'LOCAL_CSRF_REJECTED');
    const route = url.pathname.replace(/^\/api\/local\/?/, '');
    const json = async () => {
      if (!request.headers.get('content-type')?.startsWith('application/json'))
        throw localError('Envie JSON.', 415);
      try {
        return await request.json();
      } catch {
        throw localError('JSON inválido.');
      }
    };
    if (route === 'health' && request.method === 'GET')
      return Response.json({
        status: 'ok',
        runtime: 'local',
        mode: 'development',
        gateways: gateways.names.length,
      });
    if (route === 'app/public' && request.method === 'GET')
      return Response.json({
        id: 'ethra-local',
        name: 'ETHRA — Desenvolvimento local',
        requires_auth: true,
      });
    if (route === 'auth/login' && request.method === 'POST') {
      const body = await json();
      const { token } = await auth.login(body.email, body.password);
      const session = auth.authenticate(new Headers({ cookie: sessionCookie(token) }));
      const context = await contextFor(session);
      const claim = await gateways.invoke('sessionGateway', { action: 'claim' }, context);
      if (!claim.ok) {
        auth.revoke(session.token_hash);
        return claim;
      }
      return Response.json(
        { user: context.user },
        { headers: { 'set-cookie': sessionCookie(token) } },
      );
    }
    if (route === 'auth/demo/personas' && request.method === 'GET') {
      const status = await demoModeStatus({ env, internal });
      return Response.json({
        enabled: status.enabled,
        reason: status.reason,
        personas: status.enabled ? await listDemoPersonas(internal) : [],
      });
    }
    if (route === 'auth/demo/login' && request.method === 'POST') {
      const status = await demoModeStatus({ env, internal });
      if (!status.enabled) throw localError(status.reason, 403, 'LOCAL_DEMO_DISABLED');
      const body = await json();
      const target = await resolveDemoPersona(internal, body.email);
      if (!target) throw localError('Persona de demonstração indisponível.', 403);
      // End the current browser session (if any) before issuing the new one.
      try {
        const previous = auth.authenticate(request.headers);
        try {
          await gateways.invoke('sessionGateway', { action: 'revoke' }, await contextFor(previous));
        } catch {
          /* The previous account may be inactive; the session is revoked below anyway. */
        }
        auth.revoke(previous.token_hash);
      } catch (error) {
        if (![401, 403].includes(error.status)) throw error;
      }
      const { token } = auth.issueSession(target.id);
      const session = auth.authenticate(new Headers({ cookie: sessionCookie(token) }));
      const context = await contextFor(session);
      const claim = await gateways.invoke('sessionGateway', { action: 'claim' }, context);
      if (!claim.ok) {
        auth.revoke(session.token_hash);
        return claim;
      }
      return Response.json(
        { user: context.user, demo: true },
        { headers: { 'set-cookie': sessionCookie(token) } },
      );
    }
    if (route.startsWith('files/') && request.method === 'GET')
      return files.download(route.slice(6), url.searchParams.get('ticket'), contextFor);
    if (route === 'auth/logout' && request.method === 'POST') {
      try {
        const active = auth.authenticate(request.headers);
        const actor = await contextFor(active);
        await gateways.invoke('sessionGateway', { action: 'revoke' }, actor);
        auth.revoke(active.token_hash);
      } catch (error) {
        if (![401, 403].includes(error.status)) throw error;
      }
      return Response.json({ ok: true }, { headers: { 'set-cookie': sessionCookie() } });
    }
    const session = auth.authenticate(request.headers);
    const context = await contextFor(session);
    if (route === 'auth/me' && request.method === 'GET') return Response.json(context.user);
    const valid = await gateways.invoke('sessionGateway', { action: 'validate' }, context);
    if (!valid.ok) return valid;
    if (route === 'auth/update' && request.method === 'POST') {
      const body = await json();
      const allowed = ['full_name', 'phone'];
      if (Object.keys(body).some((key) => !allowed.includes(key)))
        throw localError('Campo de perfil não permitido.', 403);
      return Response.json(await internal.User.update(context.user.id, body));
    }
    if (/^auth\/(invite|reset-password|reset-password-request)$/.test(route))
      unavailable('Convite/recuperação por e-mail; use a administração local de contas');
    if (route.startsWith('functions/') && request.method === 'POST')
      return gateways.invoke(route.slice(10), await json(), context);
    if (route.startsWith('entities/') && request.method === 'POST') {
      const [, entity, method, extra] = route.split('/');
      if (extra || !methods.has(method) || !store.schemaNames.includes(entity))
        throw localError('Operação de dados desconhecida.', 404);
      const { args } = await json();
      if (!Array.isArray(args) || args.length > 5)
        throw localError('Argumentos de consulta inválidos.');
      return Response.json(await store.entitiesFor(context.user)[entity][method](...args));
    }
    if (route === 'integrations/UploadPrivateFile' && request.method === 'POST') {
      const form = await request.formData();
      return Response.json(await files.upload(form.get('file'), context));
    }
    if (route === 'integrations/CreateFileSignedUrl' && request.method === 'POST')
      return Response.json(await files.sign(await json(), context));
    if (route.startsWith('integrations/')) unavailable('Esta integração');
    throw localError('Endpoint local não encontrado.', 404);
  }

  async function staticResponse(pathname) {
    const dist = resolve(projectRoot, 'dist-local');
    let path = resolve(dist, `.${decodeURIComponent(pathname)}`);
    const rel = relative(dist, path);
    if (rel.startsWith(`..${sep}`) || rel === '..' || rel.includes(':'))
      throw localError('Caminho inválido.', 403);
    if (rel.split(sep).some((part) => part.startsWith('.')))
      throw localError('Arquivo indisponível.', 404);
    try {
      if (!(await stat(path)).isFile()) path = resolve(dist, 'index.html');
    } catch {
      if (extname(path)) throw localError('Arquivo não encontrado.', 404);
      path = resolve(dist, 'index.html');
    }
    try {
      return new Response(await readFile(path), {
        headers: { 'content-type': contentTypes[extname(path)] || 'application/octet-stream' },
      });
    } catch {
      throw localError(
        'Execute npm run local:setup para preparar a interface local.',
        503,
        'LOCAL_BUILD_REQUIRED',
      );
    }
  }

  // One local process serializes domain requests. This avoids interleaving the
  // gateways' multi-write/idempotency routines in the development SQLite adapter.
  let queue = Promise.resolve();
  const server = http.createServer(async (incoming, outgoing) => {
    try {
      if (incoming.headers.host !== new URL(origin).host)
        throw localError('Host local inválido.', 403);
      // Vite and the API share the same loopback origin and session cookie.
      // Production/local:start never exposes Vite's source-file middleware.
      if (vite && !incoming.url.startsWith('/api/local/')) {
        return vite.middlewares(incoming, outgoing, () => {
          outgoing.writeHead(404);
          outgoing.end('Arquivo não encontrado.');
        });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > 22 * 1024 * 1024) throw localError('Requisição muito grande.', 413);
        chunks.push(chunk);
      }
      const request = new Request(new URL(incoming.url, origin), {
        method: incoming.method,
        headers: incoming.headers,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const task = () =>
        incoming.url.startsWith('/api/local/')
          ? dispatch(request)
          : staticResponse(new URL(request.url).pathname);
      const isDomainRequest =
        incoming.url.startsWith('/api/local/') && !incoming.url.startsWith('/api/local/health');
      const result = isDomainRequest ? queue.then(task) : task();
      if (isDomainRequest) queue = result.catch(() => undefined);
      const response = await result;
      outgoing.writeHead(response.status, {
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        ...Object.fromEntries(response.headers),
      });
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      const status = Number(error.status || 500);
      outgoing.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      outgoing.end(
        JSON.stringify({
          error:
            status === 500
              ? 'Falha no ambiente local. Consulte a validação do módulo.'
              : error.message,
          code: error.code || 'LOCAL_ERROR',
        }),
      );
    }
  });
  server.requestTimeout = 60000;
  server.headersTimeout = 15000;
  if (development) {
    process.env.VITE_ETHRA_RUNTIME = 'local';
    const { createServer } = await import('vite');
    vite = await createServer({
      root: projectRoot,
      configLoader: 'native',
      mode: 'selfhost',
      server: { middlewareMode: true, ws: { server }, proxy: {} },
    });
  }
  return {
    store,
    auth,
    files,
    gateways,
    async listen(port = 4173) {
      await new Promise((ok, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', ok);
      });
      origin = `http://127.0.0.1:${server.address().port}`;
      return origin;
    },
    async close() {
      await vite?.close();
      if (server.listening) await new Promise((ok) => server.close(ok));
      gateways.close();
      files.close();
      auth.close();
      store.close();
    },
  };
}
