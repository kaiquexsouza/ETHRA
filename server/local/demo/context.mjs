import fs from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { sessionCookie } from '../auth.mjs';

export function demoContext(app, directory, now = new Date()) {
  const filename = resolve(directory, 'demo-seed-state.json');
  const state = fs.existsSync(filename)
    ? JSON.parse(fs.readFileSync(filename, 'utf8'))
    : { version: 1, started_at: now.toISOString(), records: {}, commands: {}, credentials: {} };
  if (state.version !== 1) throw new Error('Versão de demonstração incompatível.');
  const db = app.store.entitiesFor(null, { serviceRole: true });
  const save = () => fs.writeFileSync(filename, JSON.stringify(state, null, 2), { mode: 0o600 });
  const date = (offset = 0) =>
    new Date(new Date(state.started_at).getTime() + offset * 86400000).toISOString().slice(0, 10);
  const instant = (offset = 0, hour = 12) =>
    `${date(offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
  async function ensure(entity, key, payload) {
    const token = `${entity}:${key}`;
    if (state.records[token]) {
      const row = await db[entity].get(state.records[token]);
      if (!row)
        throw new Error(
          `Registro da demonstração removido: ${token}. Restaure uma cópia do cenário.`,
        );
      return row;
    }
    try {
      const row = await db[entity].create(payload);
      state.records[token] = row.id;
      save();
      return row;
    } catch (error) {
      throw new Error(`${token}: ${error.message}`, { cause: error });
    }
  }
  async function remember(entity, key, row) {
    state.records[`${entity}:${key}`] = row.id;
    save();
    return row;
  }
  const credentialFile = resolve(directory, 'ACESSOS-DEMO.txt');
  const writeCredentials = () => {
    const entries = Object.values(state.credentials);
    fs.writeFileSync(
      credentialFile,
      'ETHRA — ACESSOS FICTÍCIOS DESTA INSTALAÇÃO\nSomente demonstração local. Não inclua este arquivo no ZIP.\n\n' +
        entries
          .map((entry) => `${entry.name}\nE-mail: ${entry.email}\nSenha: ${entry.password}\n`)
          .join('\n'),
      { mode: 0o600 },
    );
  };
  async function account(user) {
    if (!state.credentials[user.id]) {
      state.credentials[user.id] = {
        name: user.full_name,
        email: user.email,
        password: randomBytes(18).toString('base64url'),
      };
      save();
      await app.auth.setPassword(user.id, user.email, state.credentials[user.id].password);
      writeCredentials();
    }
    return user;
  }
  const contexts = new Map();
  async function actor(user) {
    if (!contexts.has(user.id)) {
      const { token } = await app.auth.login(user.email, state.credentials[user.id].password);
      const session = app.auth.authenticate(new Headers({ cookie: sessionCookie(token) }));
      const context = {
        user: await db.User.get(user.id),
        session,
        store: app.store,
        files: app.files,
        origin: 'http://127.0.0.1:4173',
        depth: 0,
      };
      const claim = await app.gateways.invoke('sessionGateway', { action: 'claim' }, context);
      if (!claim.ok) throw new Error('Não foi possível ativar o ator fictício.');
      contexts.set(user.id, context);
    }
    return contexts.get(user.id);
  }
  async function call(gateway, payload, user) {
    const response = await app.gateways.invoke(gateway, payload, await actor(user));
    const data = await response.json();
    if (!response.ok || data.error)
      throw new Error(
        `${gateway}/${payload.action || payload.movementType}: ${JSON.stringify(data)}`,
      );
    return data;
  }
  async function once(key, callback) {
    if (state.commands[key]) return state.commands[key];
    const value = await callback();
    state.commands[key] = value || { completed: true };
    save();
    return value;
  }
  async function document(key, text, user) {
    return once(`document:${key}`, async () => {
      const file_name = `DEMO-${key}.txt`;
      const result = await app.files.upload(
        new File(
          [
            `[DEMO] DOCUMENTO FICTÍCIO — SEM VALIDADE\n\n${text}\n\nMaterial de apresentação do ETHRA. Nenhuma transação, autorização ou assinatura real.\n`,
          ],
          file_name,
          { type: 'text/plain' },
        ),
        await actor(user),
      );
      return { ...result, file_name };
    });
  }
  return {
    app,
    directory,
    db,
    state,
    save,
    ensure,
    remember,
    date,
    instant,
    actor,
    call,
    once,
    account,
    document,
  };
}
