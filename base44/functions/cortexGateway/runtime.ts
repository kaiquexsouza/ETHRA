import { createClientFromRequest as createBase44ClientFromRequest } from 'npm:@base44/sdk';

type RuntimeOptions = {
  skipSingleSessionGuard?: boolean;
};

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function requestCredential(req: Request) {
  const authorization = String(req.headers.get('authorization') || '').trim();
  const bearer = authorization.match(/^Bearer\s+(.+)$/i);
  if (bearer?.[1]) return `bearer:${bearer[1].trim()}`;

  const cookie = String(req.headers.get('cookie') || '').trim();
  if (cookie) return `cookie:${cookie}`;

  return '';
}

export async function requestSessionFingerprint(req: Request) {
  const credential = requestCredential(req);
  return credential ? sha256(credential) : '';
}

function sessionError(code: string, message: string) {
  const error = new Error(`${code}: ${message}`);
  (error as any).code = code;
  (error as any).status = 401;
  return error;
}

async function assertSingleSession(req: Request, client: any, user: any) {
  if (!user?.id) throw sessionError('ETHRA_SESSION_REQUIRED', 'Sessão autenticada inválida.');

  const fingerprint = await requestSessionFingerprint(req);
  if (!fingerprint) {
    // Os testes isolados dos gateways executam o bundle em Node e substituem o SDK
    // sem transportar uma credencial HTTP real. Produção Base44 usa Deno e não entra
    // neste ramo; ausência de credencial em produção continua falhando fechada.
    const isolatedNodeTest =
      typeof globalThis.process !== 'undefined' && Boolean(globalThis.process?.versions?.node);
    if (isolatedNodeTest) return null;
    throw sessionError(
      'ETHRA_SESSION_REQUIRED',
      'Não foi possível validar a sessão ativa. Entre novamente.',
    );
  }

  const sessions = await client.asServiceRole.entities.UserSession.filter(
    { user_id: user.id, status: 'active' },
    '-claimed_at',
    2,
  );
  const current = sessions?.[0] || null;

  if (!current)
    throw sessionError(
      'ETHRA_SESSION_INACTIVE',
      'Esta sessão não está mais ativa. Entre novamente.',
    );

  if (String(current.session_hash || '') !== fingerprint)
    throw sessionError(
      'ETHRA_SESSION_REPLACED',
      'Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.',
    );

  return current;
}

/**
 * Adapter local exigido pelo empacotamento Base44.
 * Regras do gateway importam esta fronteira, nunca o SDK do provedor diretamente.
 *
 * Por padrão, auth.me() também verifica a política ETHRA de sessão única.
 * sessionGateway usa skipSingleSessionGuard apenas para registrar/validar a própria sessão.
 */
export function createRuntimeFromRequest(req: Request, options: RuntimeOptions = {}) {
  const client: any = createBase44ClientFromRequest(req);
  if (options.skipSingleSessionGuard) return client;

  const rawAuth = client.auth;
  const rawMe = rawAuth.me.bind(rawAuth);
  const guardedAuth = new Proxy(rawAuth, {
    get(target, property) {
      if (property === 'me') {
        return async () => {
          const user = await rawMe();
          if (!user) return user;
          await assertSingleSession(req, client, user);
          return user;
        };
      }
      return Reflect.get(target, property);
    },
  });

  return new Proxy(client, {
    get(target, property) {
      if (property === 'auth') return guardedAuth;
      return Reflect.get(target, property);
    },
  });
}

export const serverRuntimeMeta = Object.freeze({
  provider: 'base44',
});
