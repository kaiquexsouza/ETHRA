import { answer, fact, table } from './answer.ts';
import { availableTools } from './catalog.ts';
import { normalize } from './policy.ts';
import { CORTEX_RELATIONS } from './knowledge.ts';
export function systemGuide(adapter, args) {
  const result = answer('Como posso ajudar no ETHRA', 'governance');
  const key = 'documentation:cortex-v2';
  result.sources.push({
    key,
    entity: 'SystemDocumentation',
    id: 'cortex-v2',
    label: 'Catálogo autorizado e arquitetura ETHRA Cortex',
    origin: 'system_documentation',
    fields: ['tools', 'relations'],
    unitId: adapter.context.unitId,
    asOf: adapter.context.asOf,
    route: null,
  });
  fact(
    result,
    'Sou o Cortex, assistente de consulta do ETHRA. Posso acompanhar pendências, localizar registros e explicar quais informações estão disponíveis no seu perfil. Para números e situações do hospital, consulto as fontes autorizadas da unidade atual.',
    [key],
  );
  const q = normalize(args.query || '');
  const terms = q.split(/\s+/).filter((word) => word.length > 4);
  const tools = availableTools(adapter.context).filter(
    (t) => !['system.guide', 'catalog.help'].includes(t.id),
  );
  const matches = tools.filter((t) =>
    terms.some((word) => normalize(t.label + ' ' + t.description).includes(word)),
  );
  table(
    result,
    'O que posso consultar no seu perfil',
    [
      { key: 'name', label: 'Consulta' },
      { key: 'description', label: 'Informação disponível' },
    ],
    (matches.length ? matches : tools).map((t) => ({
      name: t.label,
      description: t.description,
      evidenceKeys: [key],
    })),
  );
  fact(
    result,
    'Relaciono processos, compras, recebimentos, contratos, títulos e prestação de contas pelos vínculos registrados no sistema. Um vínculo ausente não é substituído por uma suposição. As relações assistenciais só são consultadas pelo gateway responsável, quando seu acesso permite.',
    [key],
  );
  result.limitations.push(
    'Esta explicação descreve o funcionamento do sistema; não comprova que uma operação aconteceu no hospital. Não executo aprovações, pagamentos ou decisões clínicas.',
  );
  // The knowledge source is versioned with the executable relation catalog, not a parallel truth store.
  if (!CORTEX_RELATIONS.length) throw new Error('Catálogo de relações indisponível.');
  return result;
}
