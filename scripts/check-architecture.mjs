import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const warnings = [];
const sourceExtensions = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
const fail = (message) => failures.push(message);
const walk = (directory) =>
  fs
    .readdirSync(path.join(root, directory), { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? walk(`${directory}/${entry.name}`) : [`${directory}/${entry.name}`],
    );
const sourceFiles = [...walk('src'), ...walk('base44/functions'), ...walk('server')].filter(
  (file) => sourceExtensions.has(path.extname(file)),
);
const sourceTrees = new Map();
const localImports = new Map();
const entityInfrastructure = new Set([
  'src/lib/AuthContext.jsx',
  'src/lib/processDeletion.js',
  'src/platform/data/adapters/base44DataPort.js',
]);
const runtimeEntityIdentifiers = new Set(['base44', 'ethraRuntime']);
const entityUsages = [];
const providerCouplingViolations = [];

function resolveImport(file, specifier) {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return null;
  const base = specifier.startsWith('@/')
    ? path.join(root, 'src', specifier.slice(2))
    : path.resolve(root, path.dirname(file), specifier);
  const candidates = [
    base,
    ...['.js', '.jsx', '.ts', '.tsx', '.mjs', '.json'].map((ext) => base + ext),
    ...['index.js', 'index.jsx', 'index.ts', 'index.tsx'].map((name) => path.join(base, name)),
  ];
  const match = candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
  );
  if (!match) fail(`${file}: import local ausente: ${specifier}`);
  return match ? path.relative(root, match).split(path.sep).join('/') : null;
}

for (const file of sourceFiles) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  sourceTrees.set(file, tree);
  localImports.set(file, []);
  for (const diagnostic of tree.parseDiagnostics)
    fail(`${file}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`);
  const inspect = (node) => {
    let specifier;
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      specifier = node.moduleSpecifier.text;
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    )
      specifier = node.arguments[0].text;
    if (specifier) {
      const target = resolveImport(file, specifier);
      if (target && sourceExtensions.has(path.extname(target))) localImports.get(file).push(target);
    }
    if (
      file.startsWith('src/') &&
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      runtimeEntityIdentifiers.has(node.expression.text) &&
      node.name.text === 'entities'
    ) {
      entityUsages.push(file);
      if (!/^src\/modules\/[^/]+\/services\//.test(file) && !entityInfrastructure.has(file))
        fail(`${file}: persistência fora de service/infraestrutura autorizada.`);
    }
    ts.forEachChild(node, inspect);
  };
  inspect(tree);

  if (
    file.startsWith('src/') &&
    /\bethraData\b/.test(text) &&
    !/^src\/modules\/[^/]+\/services\//.test(file) &&
    !file.startsWith('src/platform/data/')
  ) {
    fail(`${file}: Data Port fora de module service/platform autorizado.`);
  }

  if (
    file.startsWith('src/') &&
    /@base44\/sdk/.test(text) &&
    !file.startsWith('src/platform/adapters/base44/')
  ) {
    providerCouplingViolations.push(file);
    fail(`${file}: SDK Base44 fora do adapter frontend.`);
  }
  if (file.startsWith('src/') && /@\/api\/base44Client/.test(text)) {
    providerCouplingViolations.push(file);
    fail(`${file}: import legado de @/api/base44Client; use @/platform/runtime.`);
  }
  if (
    file.startsWith('base44/functions/') &&
    /npm:@base44\/sdk/.test(text) &&
    !/^base44\/functions\/[^/]+\/runtime\.ts$/.test(file)
  ) {
    providerCouplingViolations.push(file);
    fail(`${file}: SDK Base44 fora do adapter server-side.`);
  }
}

// Evaluate only static literals in configuration. Never execute application code.
function literal(node) {
  if (!node) return undefined;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node)
  )
    return literal(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node))
    return Object.fromEntries(
      node.properties
        .filter(ts.isPropertyAssignment)
        .map((property) => [property.name.text, literal(property.initializer)]),
    );
  return undefined;
}
function configuration(file, variable) {
  let value;
  const inspect = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === variable)
      value = literal(node.initializer);
    ts.forEachChild(node, inspect);
  };
  const tree = sourceTrees.get(file);
  if (!tree) {
    fail(`Configuração ausente: ${file}`);
    return undefined;
  }
  inspect(tree);
  if (value === undefined) fail(`Configuração não estática/ausente: ${variable}`);
  return value;
}
const navigationFile = 'src/config/navigationConfig.js';
const routeFile = 'src/config/routes.jsx';
const navigation = configuration(navigationFile, 'APP_NAVIGATION_SECTIONS') || [];
const navigationPermissions = configuration(navigationFile, 'NAVIGATION_PERMISSION') || {};
const adminLinks = configuration(navigationFile, 'ADMIN_NAVIGATION_LINKS') || [];
const adminRoutes = configuration(routeFile, 'ADMIN_ROUTES') || [];
const groups = configuration(routeFile, 'PERMISSION_ROUTE_GROUPS') || [];
const permissionGroups =
  configuration('src/modules/administration/config/permissionCatalog.js', 'PERMISSION_GROUPS') ||
  [];
const knownPermissions = new Set(
  permissionGroups.flatMap((group) => group.permissions.map(([code]) => code)),
);
const permissionsByRoute = new Map();
const routePaths = new Set();
const normalizeRoute = (route) => (route.endsWith('/*') ? route.slice(0, -2) : route);
for (const group of groups) {
  if (!knownPermissions.has(group.permission))
    fail(`Permissão de rota não cadastrada: ${group.permission}`);
  for (const route of group.routes) {
    if (routePaths.has(route.path)) fail(`Rota duplicada: ${route.path}`);
    routePaths.add(route.path);
    permissionsByRoute.set(normalizeRoute(route.path), group.permission);
  }
}
for (const route of adminRoutes) {
  if (routePaths.has(route.path)) fail(`Rota administrativa duplicada: ${route.path}`);
  routePaths.add(route.path);
}
const adminPaths = new Set(adminRoutes.map((route) => route.path));
for (const section of navigation)
  for (const item of section.items) {
    if (section.adminOnly) {
      if (!adminPaths.has(item.path)) fail(`Menu administrativo sem rota: ${item.path}`);
    } else if (
      !navigationPermissions[item.path] ||
      navigationPermissions[item.path] !== permissionsByRoute.get(item.path)
    ) {
      fail(`Menu/rota com permissão divergente: ${item.path}`);
    }
  }
for (const item of adminLinks)
  if (!adminPaths.has(item.path)) fail(`Card administrativo sem rota: ${item.path}`);
for (const route of routePaths)
  if (route === '/lab' || route.startsWith('/lab/')) fail('Rota ETHRA LAB reintroduzida.');

// Cycles make service ownership ambiguous even when the bundler accepts them.
const active = new Set();
const visited = new Set();
function visit(file, chain = []) {
  if (active.has(file)) {
    fail(`Dependência circular: ${[...chain, file].join(' -> ')}`);
    return;
  }
  if (visited.has(file)) return;
  active.add(file);
  for (const target of localImports.get(file) || []) visit(target, [...chain, file]);
  active.delete(file);
  visited.add(file);
}
for (const file of sourceFiles) visit(file);

const retiredPath = path.join(root, 'scripts/retired-artifacts.json');
const retired = new Set(
  fs.existsSync(retiredPath) ? JSON.parse(fs.readFileSync(retiredPath, 'utf8')) : [],
);
// Retired auth templates can be recreated by the platform. They are excluded
// from product lint/type checks only while no active source imports them.
for (const [source, dependencies] of localImports) {
  if (retired.has(source)) continue;
  for (const target of dependencies) {
    if (retired.has(target)) fail(`${source}: import de artefato aposentado: ${target}`);
  }
}
const schemaNames = new Set();
let schemaCount = 0;
for (const file of walk('base44/entities').filter((item) => item.endsWith('.jsonc'))) {
  if (retired.has(file)) {
    warnings.push(`Schema legado rematerializado pela plataforma (fora do produto): ${file}`);
    continue;
  }
  const parsed = ts.parseConfigFileTextToJson(file, fs.readFileSync(path.join(root, file), 'utf8'));
  if (parsed.error) {
    fail(`${file}: JSONC inválido.`);
    continue;
  }
  const schema = parsed.config;
  if (!schema?.name || schema.type !== 'object') fail(`${file}: schema sem nome/tipo object.`);
  if (schemaNames.has(schema.name)) fail(`Nome de schema duplicado: ${schema.name}`);
  schemaNames.add(schema.name);
  schemaCount += 1;
}
for (const file of sourceFiles) {
  // Retirement utility may read old ownership schemas, but cannot simulate anything.
  if (file.startsWith('base44/functions/presentationCleanupGateway/')) continue;
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  if (
    /\b(?:LabSimulationRun|LabSimulationEvent|LabGeneratedObject|LabFinding|labGateway|LAB_DRIVERS)\b/.test(
      text,
    )
  )
    fail(`${file}: implementação do LAB reintroduzida.`);
}

const serviceFiles = sourceFiles.filter((file) => /^src\/modules\/[^/]+\/services\//.test(file));
console.log(
  JSON.stringify(
    {
      source_files: sourceFiles.length,
      module_services: serviceFiles.length,
      backend_entrypoints: sourceFiles.filter((file) =>
        /^base44\/functions\/[^/]+\/entry\.ts$/.test(file),
      ).length,
      product_schemas: schemaCount,
      protected_routes: routePaths.size,
      direct_entity_access_in_business_ui: entityUsages.filter(
        (file) => !file.includes('/services/') && !entityInfrastructure.has(file),
      ).length,
      infrastructure_files_with_entity_access: [
        ...new Set(entityUsages.filter((file) => entityInfrastructure.has(file))),
      ],
      provider_coupling_outside_adapters: new Set(providerCouplingViolations).size,
      warnings: warnings.length,
      errors: failures.length,
    },
    null,
    2,
  ),
);
for (const warning of warnings) console.warn(`WARN ${warning}`);
for (const failure of failures) console.error(`FAIL ${failure}`);
if (failures.length) process.exitCode = 1;
else
  console.log(
    'PASS arquitetura: imports locais, camadas, rotas/permissões, ciclos, schemas e ausência de LAB no runtime.',
  );
