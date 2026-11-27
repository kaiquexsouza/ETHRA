import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { localError } from './errors.mjs';

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = 'ethra_local_session';
export const tokenHash = (value) => createHash('sha256').update(value).digest('hex');
const normalizeEmail = (value) =>
  String(value || '')
    .trim()
    .toLowerCase();

export function createAuthStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS credentials (
      user_id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, digest TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS local_sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, issued_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
    );`);
  const attempts = new Map();
  const dummySalt = randomBytes(16).toString('hex');

  async function setPassword(userId, email, password) {
    email = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || !userId)
      throw localError('Informe um usuário e e-mail válidos.');
    if (typeof password !== 'string' || password.length < 12 || password.length > 256)
      throw localError('A senha local deve conter entre 12 e 256 caracteres.');
    const salt = randomBytes(16).toString('hex');
    const digest = Buffer.from(await scrypt(password, salt, 64)).toString('hex');
    db.prepare(
      `INSERT INTO credentials VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,salt=excluded.salt,digest=excluded.digest`,
    ).run(userId, email, salt, digest);
    db.prepare('UPDATE local_sessions SET revoked=1 WHERE user_id=?').run(userId);
  }

  async function login(email, password) {
    email = normalizeEmail(email);
    if (email.length > 254 || typeof password !== 'string' || password.length > 256)
      throw localError('Credenciais inválidas.', 401);
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until < now) attempts.delete(key);
    const attempt = attempts.get(email);
    if (attempt?.count >= 10 && attempt.until > now)
      throw localError('Muitas tentativas. Aguarde 15 minutos.', 429, 'LOCAL_LOGIN_RATE_LIMIT');
    const credential = db.prepare('SELECT * FROM credentials WHERE email=?').get(email);
    const digest = Buffer.from(await scrypt(password, credential?.salt || dummySalt, 64));
    const valid = credential && timingSafeEqual(digest, Buffer.from(credential.digest, 'hex'));
    if (!valid) {
      attempts.set(email, { count: (attempt?.count || 0) + 1, until: now + 900000 });
      throw localError('E-mail ou senha inválidos.', 401, 'LOCAL_INVALID_CREDENTIALS');
    }
    attempts.delete(email);
    const token = randomBytes(32).toString('base64url');
    const hash = tokenHash(token);
    db.prepare('UPDATE local_sessions SET revoked=1 WHERE user_id=?').run(credential.user_id);
    db.prepare('DELETE FROM local_sessions WHERE expires_at < ?').run(now - 86400000);
    db.prepare('INSERT INTO local_sessions VALUES (?, ?, ?, ?, 0)').run(
      hash,
      credential.user_id,
      now,
      now + 8 * 3600000,
    );
    return { token, session: findSession(hash) };
  }

  // Used only by the local demonstration persona switch (server/local/demoMode.mjs),
  // after the server has verified demo mode and the fictitious account.
  function issueSession(userId) {
    const credential = db.prepare('SELECT user_id FROM credentials WHERE user_id=?').get(userId);
    if (!credential) throw localError('Conta de demonstração sem credencial local.', 403);
    const now = Date.now();
    const token = randomBytes(32).toString('base64url');
    const hash = tokenHash(token);
    db.prepare('UPDATE local_sessions SET revoked=1 WHERE user_id=?').run(userId);
    db.prepare('INSERT INTO local_sessions VALUES (?, ?, ?, ?, 0)').run(
      hash,
      userId,
      now,
      now + 8 * 3600000,
    );
    return { token, session: findSession(hash) };
  }

  function findSession(hash) {
    const session = db
      .prepare('SELECT * FROM local_sessions WHERE token_hash=? AND revoked=0 AND expires_at>?')
      .get(hash, Date.now());
    if (!session)
      throw localError('Entre novamente para continuar.', 401, 'ETHRA_SESSION_INACTIVE');
    return session;
  }

  function authenticate(headers) {
    const cookies = String(headers.get('cookie') || '')
      .split(';')
      .map((part) => part.trim());
    const token =
      cookies
        .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
        ?.slice(SESSION_COOKIE.length + 1) || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      throw localError('Autenticação necessária.', 401, 'ETHRA_SESSION_REQUIRED');
    const session = findSession(tokenHash(token));
    // Internal bearer only: the gateway's existing fresh-login and fingerprint
    // checks consume server-owned iat. Nothing supplied by the browser is trusted.
    const payload = Buffer.from(
      JSON.stringify({ iat: Math.floor(session.issued_at / 1000) }),
    ).toString('base64url');
    return { ...session, bearer: `local.${payload}.${token}` };
  }

  return {
    setPassword,
    login,
    issueSession,
    authenticate,
    findSession,
    hasUsers: () => Boolean(db.prepare('SELECT 1 FROM credentials LIMIT 1').get()),
    revoke: (hash) =>
      db.prepare('UPDATE local_sessions SET revoked=1 WHERE token_hash=?').run(hash),
    close: () => db.close(),
  };
}

export function sessionCookie(token = '') {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 28800 : 0}`;
}
