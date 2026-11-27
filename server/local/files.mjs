import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { localError } from './errors.mjs';

const safeId = /^[a-f0-9]{48}$/;
const maxSize = 20 * 1024 * 1024;

export async function createFileStore({ directory, store, auth }) {
  await mkdir(directory, { recursive: true });
  const db = new DatabaseSync(resolve(directory, 'metadata.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, organization_id TEXT NOT NULL,
    name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL
  )`);
  const key = randomBytes(32);
  const signed = (payload) => createHmac('sha256', key).update(payload).digest('base64url');

  async function upload(file, context) {
    if (!file || typeof file.arrayBuffer !== 'function' || file.size < 1 || file.size > maxSize)
      throw localError('Arquivo inválido ou maior que 20 MB.');
    const id = randomBytes(24).toString('hex');
    const name = String(file.name || 'documento')
      .replace(/[\r\n"\\/]/g, '_')
      .slice(0, 200);
    const allowedMime =
      /^(application\/(pdf|json|xml|zip|octet-stream|vnd\.[a-z0-9.+-]+)|text\/(plain|csv|xml)|image\/(png|jpeg|webp))$/i;
    const mime = allowedMime.test(file.type) ? file.type : 'application/octet-stream';
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length > maxSize) throw localError('Arquivo maior que 20 MB.', 413);
    // Declared type/extension is not trusted: a "PDF" must carry the PDF signature.
    const claimsPdf = mime === 'application/pdf' || /\.pdf$/i.test(name);
    if (claimsPdf && bytes.subarray(0, 5).toString('latin1') !== '%PDF-')
      throw localError('O arquivo não é um PDF válido.', 415, 'LOCAL_INVALID_PDF');
    await writeFile(resolve(directory, id), bytes, { flag: 'wx', mode: 0o600 });
    db.prepare('INSERT INTO files VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      context.user.id,
      context.user.organization_id || '',
      name,
      mime,
      bytes.length,
    );
    return { file_uri: `local-private://${id}` };
  }

  async function authorized(file, context) {
    const user = context.user;
    if (
      file.owner_id === user.id &&
      (user.role === 'admin' || file.organization_id === user.organization_id)
    )
      return true;
    // An opaque URI alone is not authority. Recheck a persisted document reference
    // with the caller's normal data policies, never with service-role access.
    const entities = store.entitiesFor(user);
    for (const entityName of store.schemaNames) {
      const fields = Object.keys(store.getSchema(entityName).properties || {}).filter((field) =>
        /(?:file|document|backup)_uri$/.test(field),
      );
      if (!fields.length) continue;
      try {
        const rows = await entities[entityName].filter(
          {
            $or: fields.map((field) => ({ [field]: `local-private://${file.id}` })),
          },
          'id',
          1,
        );
        if (rows.length) return true;
      } catch (error) {
        if (![401, 403].includes(error.status)) throw error;
      }
    }
    return false;
  }

  async function sign({ file_uri, expires_in = 300 }, context) {
    const id = String(file_uri || '').replace(/^local-private:\/\//, '');
    if (!String(file_uri).startsWith('local-private://') || !safeId.test(id))
      throw localError('Arquivo não pertence ao armazenamento local.', 400);
    const row = db.prepare('SELECT * FROM files WHERE id=?').get(id);
    if (!row || !(await authorized(row, context))) throw localError('Arquivo indisponível.', 403);
    const ttl = Math.min(300, Math.max(1, Number(expires_in) || 300));
    const payload = Buffer.from(
      JSON.stringify({ id, session: context.session.token_hash, exp: Date.now() + ttl * 1000 }),
    ).toString('base64url');
    return {
      signed_url: `${context.origin}/api/local/files/${id}?ticket=${payload}.${signed(payload)}`,
    };
  }

  async function download(id, ticket, contextFactory) {
    if (!safeId.test(id)) throw localError('Arquivo indisponível.', 404);
    const [payload, signature, extra] = String(ticket || '').split('.');
    if (!payload || !signature || extra || payload.length > 2048)
      throw localError('Acesso ao arquivo expirado.', 403);
    const expected = Buffer.from(signed(payload));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
      throw localError('Acesso ao arquivo inválido.', 403);
    let claims;
    try {
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    } catch {
      throw localError('Acesso inválido.', 403);
    }
    if (claims.id !== id || !(claims.exp > Date.now()))
      throw localError('Acesso ao arquivo expirado.', 403);
    const session = auth.findSession(claims.session);
    const context = await contextFactory(session);
    const file = db.prepare('SELECT * FROM files WHERE id=?').get(id);
    if (!file || !(await authorized(file, context))) throw localError('Arquivo indisponível.', 403);
    return new Response(await readFile(resolve(directory, id)), {
      headers: {
        'content-type': file.mime,
        'content-disposition': `${file.mime === 'application/pdf' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "sandbox; default-src 'none'",
      },
    });
  }
  return { upload, sign, download, close: () => db.close() };
}
