import { randomBytes } from 'node:crypto';
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function initializeLocal({
  store,
  auth,
  directory,
  email = 'admin@ethra.local',
  password,
}) {
  if (auth.hasUsers()) return { created: false };
  const internal = store.entitiesFor(null, { serviceRole: true });
  const organization = await internal.Organization.create({
    name: '[DEMO] ETHRA Desenvolvimento',
    status: 'active',
  });
  const unit = await internal.Unit.create({
    organization_id: organization.id,
    name: '[DEMO] Unidade de Desenvolvimento',
    code: 'DEV',
    status: 'active',
    time_zone: 'America/Sao_Paulo',
  });
  const user = await internal.User.create({
    email,
    full_name: '[DEMO] Administrador local',
    role: 'admin',
    status: 'active',
    organization_id: organization.id,
  });
  const secret = password || randomBytes(18).toString('base64url');
  await auth.setPassword(user.id, email, secret);
  if (!password && directory) {
    await mkdir(directory, { recursive: true });
    await writeFile(
      resolve(directory, 'ACESSO-LOCAL.txt'),
      `ETHRA — ambiente local de desenvolvimento\n\nEndereço: http://127.0.0.1:4173\nE-mail: ${email}\nSenha inicial: ${secret}\n\nEsta senha é exclusiva desta instalação. Não envie esta pasta aos colegas.\nNão há dados do hospital nesta instalação.\n`,
      { flag: 'wx', mode: 0o600 },
    );
  }
  return { created: true, user, organization, unit };
}
