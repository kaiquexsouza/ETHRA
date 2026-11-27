import fs from 'node:fs';
import { resolve } from 'node:path';
import { demoContext } from './context.mjs';
import { seedOrganization } from './organization.mjs';
import { seedGovernance } from './governance.mjs';
import { seedSupply } from './supply.mjs';
import { seedCare } from './care.mjs';
import { seedSusProduction } from './susProduction.mjs';
import { seedTasks } from './tasks.mjs';

export async function seedDemo(
  app,
  directory,
  { now, progress = () => {}, sigtapPackage = '' } = {},
) {
  const c = demoContext(app, directory, now);
  for (const [name, seed] of [
    ['Estrutura organizacional', seedOrganization],
    ['Governança e privacidade', seedGovernance],
    ['Compras, contratos, financeiro e estoque', seedSupply],
    ['Assistência, faturamento e patrimônio', seedCare],
    ['Demandas e tarefas', seedTasks],
  ]) {
    progress(name);
    await seed(c);
  }
  progress('Faturamento SUS com a tabela SIGTAP oficial');
  const susReference = await seedSusProduction(c, sigtapPackage);
  const counts = {};
  for (const entity of app.store.schemaNames) {
    if (!app.store.getSchema(entity).properties.organization_id) continue;
    const rows = await c.db[entity].filter({ organization_id: c.organizationId }, 'id', 5000);
    if (rows.length) counts[entity] = rows.length;
  }
  const report = {
    version: 1,
    generated_at: new Date().toISOString(),
    scenario_date: c.date(),
    reference: {
      source: 'Base44: somente nomes e hierarquia dos setores',
      department_count: 37,
      org_chart_count: 33,
      positions:
        'Cargos e ocupantes fictícios; cadastro remoto de cargos indisponível na consulta.',
    },
    organization_id: c.organizationId,
    units: c.units.map(({ id, name }) => ({ id, name })),
    counts,
    sus_reference: susReference,
    external_integrations:
      'Não acionadas pela carga. Regulação, publicações, faturamento oficial e e-mail permanecem sem transmissão.',
    credentials_file: 'ACESSOS-DEMO.txt',
  };
  fs.writeFileSync(resolve(directory, 'RESUMO-DEMONSTRACAO.json'), JSON.stringify(report, null, 2));
  c.state.completed_at = new Date().toISOString();
  c.save();
  return { context: c, report };
}
