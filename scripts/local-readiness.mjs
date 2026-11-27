import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseJsonc } from '../server/local/data/jsonc.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const textExtensions = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx', '.css', '.html']);

const dependencyRules = [
  { id: 'base44_sdk', pattern: /(?:from\s*['"](?:npm:)?@base44\/|import\s*\(['"]@base44\/)/ },
  { id: 'private_storage', pattern: /\b(?:UploadPrivateFile|CreateFileSignedUrl)\b/ },
  { id: 'native_llm', pattern: /\bInvokeLLM\b/ },
  { id: 'nested_gateway_dispatch', pattern: /\bclient\.functions\.invoke\(/ },
  { id: 'http_fetch', pattern: /\bfetch\s*\(/ },
  { id: 'external_fonts', pattern: /fonts\.googleapis\.com|fonts\.gstatic\.com/ },
  { id: 'external_visual_asset', pattern: /(?:src|href)=['"]https?:\/\// },
  { id: 'npm_protocol_import', pattern: /(?:from|import)\s*['"]npm:/ },
  { id: 'server_environment', pattern: /(?:Deno(?:\?\.)?\.?env|Deno\?\.env)/ },
];

const acceptanceDefinitions = [
  {
    id: 'administration',
    checks: [
      'local_login_logout',
      'session_replacement',
      'roles_and_unit_isolation',
      'invite_and_reset',
    ],
  },
  {
    id: 'processes',
    checks: ['create_and_route', 'signed_movement', 'department_inbox', 'private_documents'],
  },
  {
    id: 'purchases',
    checks: ['quotation_to_order', 'partial_receipt_and_invoice', 'receipt_stock_finance_links'],
  },
  {
    id: 'suppliers',
    checks: ['registration_and_documents', 'cnpj_lookup', 'certificate_integrations'],
  },
  {
    id: 'contracts',
    checks: [
      'process_to_formalization',
      'addenda_and_expiry',
      'competence_to_finance',
      'document_access',
    ],
  },
  {
    id: 'inventory',
    checks: [
      'receipt_and_balance',
      'requisition_and_transfer',
      'physical_count',
      'idempotent_stock_command',
    ],
  },
  {
    id: 'finance',
    checks: [
      'origin_reconciliation',
      'partial_and_full_settlement',
      'funding_constraints',
      'retry_no_duplicate',
    ],
  },
  {
    id: 'governance',
    checks: [
      'partnership_execution',
      'accountability_evidence',
      'institutional_expirations',
      'transparency',
    ],
  },
  {
    id: 'assets_maintenance',
    checks: ['asset_lifecycle', 'maintenance_order', 'availability_links'],
  },
  {
    id: 'privacy',
    checks: ['permission_enforcement', 'case_and_incident_flow', 'audit_minimization'],
  },
  {
    id: 'clinical',
    checks: [
      'authorized_worklist',
      'purpose_and_read_audit',
      'signed_record_and_addendum',
      'explicit_break_glass',
    ],
  },
  {
    id: 'care_regulation_queues',
    checks: [
      'schedule_to_visit',
      'queue_and_regulation',
      'authorization',
      'beds_and_surgical_case',
    ],
  },
  {
    id: 'billing',
    checks: [
      'production_and_professional_links',
      'reference_import',
      'competence_and_batch',
      'official_transmission',
    ],
  },
  {
    id: 'cortex',
    checks: [
      'context_and_scope_switch',
      'read_only_tool_execution',
      'facts_evidence_and_links',
      'deterministic_fallback',
      'configured_ai_provider',
    ],
  },
  {
    id: 'operations',
    checks: [
      'independent_network_trace',
      'restart_persistence',
      'backup_and_restore',
      'second_pc_install',
      'concurrency_and_load',
    ],
  },
];

function filesUnder(root, relative) {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) return [];
  const entries = fs
    .readdirSync(absolute, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const files = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink())
      throw new Error(`Inventário recusou link simbólico: ${relative}/${entry.name}`);
    if (entry.name.startsWith('.')) continue;
    const name = `${relative}/${entry.name}`;
    if (entry.isDirectory()) files.push(...filesUnder(root, name));
    else if (entry.isFile()) files.push(name);
  }
  return files;
}

function readJson(root, relative) {
  const absolute = path.join(root, relative);
  return fs.existsSync(absolute) ? JSON.parse(fs.readFileSync(absolute, 'utf8')) : null;
}

export function createReadinessReport(root = projectRoot) {
  const directories = ['src', 'base44/functions', 'base44/entities', 'server'];
  const sourceFiles = directories.flatMap((directory) => filesUnder(root, directory)).sort();
  if (fs.existsSync(path.join(root, 'index.html'))) sourceFiles.push('index.html');
  sourceFiles.sort();
  const retired = new Set(readJson(root, 'scripts/retired-artifacts.json') || []);
  const activeFiles = sourceFiles.filter((name) => !retired.has(name));
  const screens = activeFiles.filter((name) => /^src\/pages\/[^/]+\.(?:jsx|tsx)$/.test(name));
  const gateways = activeFiles.filter((name) => /^base44\/functions\/[^/]+\/entry\.ts$/.test(name));
  const schemas = activeFiles.filter((name) => /^base44\/entities\/[^/]+\.jsonc$/.test(name));
  const automations = gateways.flatMap((entry) => {
    const configPath = entry.replace(/entry\.ts$/, 'function.jsonc');
    const configFile = path.join(root, configPath);
    if (!fs.existsSync(configFile)) return [];
    const config = parseJsonc(fs.readFileSync(configFile, 'utf8'));
    return (config.automations || []).map((automation) => ({
      gateway: entry.split('/')[2],
      config_path: configPath,
      name: automation.name,
      type: automation.type,
      cron_expression: automation.cron_expression || null,
      active_in_source: automation.is_active !== false,
      arguments: automation.function_args || {},
      local_schedule_status: 'not_implemented',
      remote_execution_status: 'not_verified',
    }));
  });
  const reviewedFiles = [
    ...new Set([
      ...activeFiles,
      ...['scripts', 'tests', 'docs', 'migration', 'public'].flatMap((directory) =>
        filesUnder(root, directory),
      ),
      ...[
        'package.json',
        'package-lock.json',
        'vite.config.js',
        'jsconfig.json',
        'README.md',
        'AGENTS.md',
        '.env.example',
      ].filter((name) => fs.existsSync(path.join(root, name))),
    ]),
  ]
    .filter((name) => !retired.has(name))
    .sort();
  const hashes = reviewedFiles.map((name) => ({
    path: name,
    sha256: crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(root, name)))
      .digest('hex'),
  }));
  const sourceFingerprint = crypto
    .createHash('sha256')
    .update(hashes.map((row) => `${row.path}\0${row.sha256}\n`).join(''))
    .digest('hex');
  const dependencies = new Map(dependencyRules.map((rule) => [rule.id, []]));
  const environmentNames = new Set();
  for (const name of activeFiles) {
    if (!textExtensions.has(path.extname(name))) continue;
    const content = fs.readFileSync(path.join(root, name), 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of dependencyRules) {
        if (rule.pattern.test(line))
          dependencies.get(rule.id).push({ path: name, line: index + 1 });
      }
    });
    for (const match of content.matchAll(
      /(?:env(?:\?\.)?\.?get|read|flag)\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
    )) {
      environmentNames.add(match[1]);
    }
  }
  const original = readJson(root, 'ORIGIN-MANIFEST.json') || readJson(root, 'MANIFEST.json');
  return {
    format_version: 1,
    product: 'ETHRA Hospital OS',
    report_kind: 'static_source_inventory',
    status: 'not_verified',
    meaning: 'Presença de código não comprova funcionamento, paridade, segurança ou homologação.',
    source_fingerprint_sha256: sourceFingerprint,
    original_snapshot: original
      ? {
          generated_at: original.generated_at || null,
          source_sha256: original.source_sha256 || null,
          note: 'Metadados do export original; alterações locais exigem manifesto próprio.',
        }
      : null,
    inventory: {
      screens: { count: screens.length, paths: screens },
      gateways: { count: gateways.length, paths: gateways },
      schemas: { count: schemas.length, paths: schemas },
      runtime_adapters: activeFiles.filter((name) => /^src\/platform\/adapters\//.test(name)),
      local_server: activeFiles.filter((name) => name.startsWith('server/')),
      automations,
    },
    dependency_scan: {
      method:
        'Correspondências estáticas por caminho/linha; revisar alcançabilidade no runtime selecionado.',
      categories: [...dependencies].map(([id, references]) => ({
        id,
        count: references.length,
        references,
      })),
      environment_names: [...environmentNames].sort(),
      limitations: [
        'URLs montadas dinamicamente e chamadas indiretas podem não ser detectadas.',
        'Strings documentais não provam chamada de rede.',
        'Nenhum segredo ou valor do ambiente é lido ou emitido.',
      ],
    },
    acceptance: acceptanceDefinitions.map(({ id, checks }) => ({
      domain: id,
      status: 'not_verified',
      checks: checks.map((check) => ({ id: check, status: 'not_verified', evidence: [] })),
    })),
    excluded: [
      'dados institucionais',
      'documentos privados',
      'credenciais',
      'certificação de produção',
    ],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) {
    console.error('Uso: node scripts/local-readiness.mjs (JSON em stdout; não altera arquivos).');
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(createReadinessReport(), null, 2));
  }
}
