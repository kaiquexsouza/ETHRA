import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceExtensions = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const failures = [];

function walk(relative) {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const next = path.join(relative, entry.name).split(path.sep).join('/');
    return entry.isDirectory() ? walk(next) : [next];
  });
}

const srcFiles = walk('src').filter((file) => sourceExtensions.has(path.extname(file)));
const backendFiles = walk('base44/functions').filter((file) =>
  sourceExtensions.has(path.extname(file)),
);

const frontendAdapterPrefix = 'src/platform/adapters/base44/';
const backendAdapterPattern = /^base44\/functions\/[^/]+\/runtime\.ts$/;

let ethraRuntimeImports = 0;
let legacyClientImports = 0;
let frontendSdkOutsideAdapter = 0;
let backendSdkOutsideAdapter = 0;
let moduleRuntimeEntityAccess = 0;
const backendRuntimeAdapters = [];

for (const file of srcFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  if (/from\s+['"]@\/platform\/runtime['"]/.test(source)) ethraRuntimeImports += 1;
  if (/@\/api\/base44Client/.test(source)) {
    legacyClientImports += 1;
    failures.push(file + ': import legado de @/api/base44Client.');
  }
  if (/@base44\/sdk/.test(source) && !file.startsWith(frontendAdapterPrefix)) {
    frontendSdkOutsideAdapter += 1;
    failures.push(file + ': SDK Base44 fora do adapter frontend.');
  }
  if (file.startsWith('src/modules/') && /ethraRuntime\.entities/.test(source)) {
    moduleRuntimeEntityAccess += 1;
    failures.push(file + ': módulo acessa runtime.entities; use o ETHRA Data Port.');
  }
}

for (const file of backendFiles) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  if (backendAdapterPattern.test(file)) backendRuntimeAdapters.push(file);
  if (/npm:@base44\/sdk/.test(source) && !backendAdapterPattern.test(file)) {
    backendSdkOutsideAdapter += 1;
    failures.push(file + ': SDK Base44 fora do adapter server-side.');
  }
}

const entryFiles = backendFiles.filter((file) =>
  /^base44\/functions\/[^/]+\/entry\.ts$/.test(file),
);
if (backendRuntimeAdapters.length !== entryFiles.length)
  failures.push(
    `Adapters server-side incompletos: ${backendRuntimeAdapters.length}/${entryFiles.length}.`,
  );

const adapterBodies = new Set(
  backendRuntimeAdapters.map((file) => fs.readFileSync(path.join(root, file), 'utf8')),
);
if (adapterBodies.size > 1)
  failures.push('Adapters server-side Base44 divergentes; mantenha a fronteira local idêntica.');

const serviceFiles = srcFiles.filter((file) => /^src\/modules\/[^/]+\/services\//.test(file));
const serviceRuntimeImports = serviceFiles.filter((file) =>
  /from\s+['"]@\/platform\/runtime['"]/.test(fs.readFileSync(path.join(root, file), 'utf8')),
).length;
const serviceDataPortImports = serviceFiles.filter((file) =>
  /from\s+['"]@\/platform\/data['"]/.test(fs.readFileSync(path.join(root, file), 'utf8')),
).length;

console.log(
  JSON.stringify(
    {
      product: 'ETHRA Hospital OS',
      frontend_runtime_boundary: 'src/platform/runtime.js',
      frontend_provider_adapter: frontendAdapterPrefix,
      backend_provider_adapter: 'base44/functions/<gateway>/runtime.ts',
      backend_runtime_adapters: backendRuntimeAdapters.length,
      module_services: serviceFiles.length,
      services_using_ethra_runtime: serviceRuntimeImports,
      services_using_ethra_data_port: serviceDataPortImports,
      module_runtime_entity_access: moduleRuntimeEntityAccess,
      frontend_files_using_ethra_runtime: ethraRuntimeImports,
      legacy_base44_client_imports: legacyClientImports,
      frontend_sdk_imports_outside_adapter: frontendSdkOutsideAdapter,
      backend_sdk_imports_outside_adapter: backendSdkOutsideAdapter,
      portability_errors: failures.length,
    },
    null,
    2,
  ),
);

for (const failure of failures) console.error('FAIL ' + failure);

if (failures.length) process.exitCode = 1;
else console.log('PASS portabilidade: dependências do provedor confinadas aos adapters ETHRA.');
