import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ETHRA_DOMAIN_NAMES } from '../src/core/erp/productKernel.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const owners = JSON.parse(
  fs.readFileSync(path.join(root, 'scripts/module-ownership.json'), 'utf8'),
);
const directories = (name) =>
  fs
    .readdirSync(path.join(root, name), { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
if (
  !same(Object.keys(owners), ETHRA_DOMAIN_NAMES) ||
  !same(Object.keys(owners), directories('src/modules'))
)
  throw new Error(
    'Registre cada domínio no kernel, em src/modules e em scripts/module-ownership.json.',
  );
const gateways = Object.values(owners).flat();
if (new Set(gateways).size !== gateways.length)
  throw new Error('Um gateway possui mais de um módulo responsável.');
if (
  !same(
    gateways,
    directories('base44/functions').filter((name) => name !== '_shared'),
  )
)
  throw new Error('Gateway sem domínio responsável ou caminho inexistente no catálogo de módulos.');
console.log(
  `PASS modularidade: ${Object.keys(owners).length} domínios e ${gateways.length} gateways com responsabilidade definida.`,
);
