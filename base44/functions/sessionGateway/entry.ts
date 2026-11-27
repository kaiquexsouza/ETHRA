import {
  createRuntimeFromRequest as createClientFromRequest,
  requestSessionFingerprint,
} from './runtime.ts';

const nowIso = () => new Date().toISOString();
const SESSION_LIMIT = 50;
const FRESH_LOGIN_MAX_AGE_SECONDS = 180;

function jsonError(code: string, message: string, status = 401) {
  return Response.json({ error: message, code }, { status });
}

function tokenIssuedAt(req: Request) {
  try {
    const authorization = String(req.headers.get('authorization') || '').trim();
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1] || '';
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const parsed = JSON.parse(atob(padded));
    const seconds = Number(parsed?.iat);
    return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
  } catch {
    return null;
  }
}

function summarizeDevice(req: Request) {
  const ua = String(req.headers.get('user-agent') || '').toLowerCase();
  const os = ua.includes('windows')
    ? 'Windows'
    : ua.includes('iphone') || ua.includes('ipad')
      ? 'iOS/iPadOS'
      : ua.includes('android')
        ? 'Android'
        : ua.includes('mac os')
          ? 'macOS'
          : ua.includes('linux')
            ? 'Linux'
            : 'Dispositivo desconhecido';
  const browser = ua.includes('edg/')
    ? 'Edge'
    : ua.includes('chrome/')
      ? 'Chrome'
      : ua.includes('firefox/')
        ? 'Firefox'
        : ua.includes('safari/')
          ? 'Safari'
          : 'Navegador desconhecido';
  return `${os} · ${browser}`;
}

async function ipHash(req: Request) {
  const raw = String(req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '')
    .split(',')[0]
    .trim();
  if (!raw) return '';
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

async function listActive(db: any, userId: string) {
  return db.UserSession.filter({ user_id: userId, status: 'active' }, '-claimed_at', SESSION_LIMIT);
}

async function latestAny(db: any, userId: string) {
  return (await db.UserSession.filter({ user_id: userId }, '-claimed_at', 1))[0] || null;
}

async function endSession(db: any, session: any, patch: any) {
  if (!session?.id) return null;
  return db.UserSession.update(session.id, {
    ...patch,
    ended_at: patch.ended_at || nowIso(),
  });
}

async function createSession({
  db,
  user,
  fingerprint,
  source,
  req,
  freshLoginVerified,
  issuedAt,
}: any) {
  const claimedAt = nowIso();
  const row = await db.UserSession.create({
    user_id: user.id,
    organization_id: user.organization_id || '',
    session_hash: fingerprint,
    session_ref: fingerprint.slice(0, 16),
    status: 'active',
    claim_source: source,
    claimed_at: claimedAt,
    last_seen_at: claimedAt,
    device_summary: summarizeDevice(req),
    ip_hash: await ipHash(req),
    credential_issued_at: issuedAt?.toISOString?.() || '',
    fresh_login_verified: Boolean(freshLoginVerified),
  });
  return row;
}

async function resolveCurrent(db: any, userId: string) {
  const active = await listActive(db, userId);
  return { current: active[0] || null, active };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req, { skipSingleSessionGuard: true });
  try {
    const user = await base44.auth.me();
    if (!user) return jsonError('ETHRA_SESSION_REQUIRED', 'Sessão autenticada inválida.', 401);

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'validate');
    const fingerprint = await requestSessionFingerprint(req);
    if (!fingerprint)
      return jsonError(
        'ETHRA_SESSION_REQUIRED',
        'Não foi possível identificar a credencial da sessão.',
        401,
      );

    const db = base44.asServiceRole.entities;

    if (action === 'claim') {
      const issuedAt = tokenIssuedAt(req);
      const ageSeconds = issuedAt ? (Date.now() - issuedAt.getTime()) / 1000 : null;
      const freshLoginVerified =
        ageSeconds == null ? false : ageSeconds >= -60 && ageSeconds <= FRESH_LOGIN_MAX_AGE_SECONDS;

      if (!freshLoginVerified)
        return jsonError(
          'ETHRA_SESSION_FRESH_LOGIN_REQUIRED',
          'Por segurança, entre novamente para ativar esta sessão.',
          403,
        );

      const { active } = await resolveCurrent(db, user.id);
      for (const prior of active) {
        if (String(prior.session_hash || '') === fingerprint) continue;
        await endSession(db, prior, {
          status: 'replaced',
          replaced_by_ref: fingerprint.slice(0, 16),
          reason: 'Novo login autenticado em outro navegador ou dispositivo.',
        });
      }

      const same = active.find((row: any) => String(row.session_hash || '') === fingerprint);
      const created =
        same ||
        (await createSession({
          db,
          user,
          fingerprint,
          source: 'login',
          req,
          freshLoginVerified,
          issuedAt,
        }));

      const after = await resolveCurrent(db, user.id);
      const winner = after.current;
      for (const row of after.active.slice(1)) {
        await endSession(db, row, {
          status: 'superseded',
          replaced_by_ref: winner?.session_ref || '',
          reason: 'Conflito de logins simultâneos; a sessão mais recente prevaleceu.',
        });
      }

      if (!winner || String(winner.session_hash || '') !== fingerprint) {
        if (created?.id)
          await endSession(db, created, {
            status: 'superseded',
            replaced_by_ref: winner?.session_ref || '',
            reason: 'Outro login autenticado tornou-se a sessão ativa.',
          });
        return jsonError(
          'ETHRA_SESSION_REPLACED',
          'Outro login foi concluído ao mesmo tempo. Entre novamente.',
          409,
        );
      }

      return Response.json({
        active: true,
        session_ref: winner.session_ref,
        replaced_previous: active.some(
          (row: any) => String(row.session_hash || '') !== fingerprint,
        ),
        fresh_login_verified: freshLoginVerified,
      });
    }

    if (action === 'bootstrap') {
      const { current } = await resolveCurrent(db, user.id);
      if (current) {
        if (String(current.session_hash || '') !== fingerprint)
          return jsonError(
            'ETHRA_SESSION_REPLACED',
            'Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.',
            409,
          );
        return Response.json({ active: true, session_ref: current.session_ref, bootstrap: false });
      }

      const history = await latestAny(db, user.id);
      if (history)
        return jsonError(
          'ETHRA_SESSION_INACTIVE',
          'Esta credencial já não possui uma sessão ativa. Entre novamente.',
          401,
        );

      const created = await createSession({
        db,
        user,
        fingerprint,
        source: 'bootstrap',
        req,
        freshLoginVerified: false,
        issuedAt: tokenIssuedAt(req),
      });
      return Response.json({
        active: true,
        session_ref: created.session_ref,
        bootstrap: true,
        migration_bootstrap: true,
      });
    }

    if (action === 'validate') {
      const { current } = await resolveCurrent(db, user.id);
      if (!current)
        return jsonError(
          'ETHRA_SESSION_INACTIVE',
          'Esta sessão não está mais ativa. Entre novamente.',
          401,
        );
      if (String(current.session_hash || '') !== fingerprint)
        return jsonError(
          'ETHRA_SESSION_REPLACED',
          'Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.',
          409,
        );

      const lastSeen = Date.parse(current.last_seen_at || current.claimed_at || 0);
      if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 60000)
        await db.UserSession.update(current.id, { last_seen_at: nowIso() });

      return Response.json({ active: true, session_ref: current.session_ref });
    }

    if (action === 'revoke') {
      const { current } = await resolveCurrent(db, user.id);
      if (!current || String(current.session_hash || '') !== fingerprint)
        return Response.json({ active: false, already_inactive: true });

      await endSession(db, current, {
        status: 'logged_out',
        reason: 'Logout solicitado pelo próprio usuário.',
      });
      return Response.json({ active: false, revoked: true });
    }

    return Response.json({ error: 'Ação de sessão não reconhecida.' }, { status: 400 });
  } catch (error) {
    console.error('sessionGateway', error);
    return Response.json(
      { error: error?.message || 'Falha ao validar a sessão.', code: error?.code || '' },
      { status: Number(error?.status || 500) },
    );
  }
});
