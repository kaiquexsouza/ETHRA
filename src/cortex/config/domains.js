export const CORTEX_DOMAINS = [
  {
    id: 'clinical',
    label: 'Clinical',
    macro: 'ASSISTÊNCIA',
    color: '#70f1d2',
    position: [-2.0, 0.7, 0.8],
  },
  {
    id: 'regulation',
    label: 'Regulação',
    macro: 'ASSISTÊNCIA',
    color: '#57d9e8',
    position: [-1.65, -0.45, 1.1],
  },
  {
    id: 'billing',
    label: 'Faturamento',
    macro: 'RECEITA',
    color: '#f2cf66',
    position: [1.85, 0.55, 0.9],
  },
  {
    id: 'inventory',
    label: 'Almoxarifado',
    macro: 'SUPRIMENTOS',
    color: '#72e6a6',
    position: [0.95, 1.25, 0.55],
  },
  {
    id: 'purchasing',
    label: 'Compras',
    macro: 'SUPRIMENTOS',
    color: '#a7ef86',
    position: [1.35, 0.15, 1.25],
  },
  {
    id: 'suppliers',
    label: 'Fornecedores',
    macro: 'SUPRIMENTOS',
    color: '#8cd897',
    position: [0.65, -1.0, 0.65],
  },
  {
    id: 'contracts',
    label: 'Contratos',
    macro: 'RECURSOS',
    color: '#f1aa6b',
    position: [-0.85, 1.25, 0.7],
  },
  {
    id: 'finance',
    label: 'Financeiro',
    macro: 'RECURSOS',
    color: '#ffbf73',
    position: [-0.35, -1.15, 0.95],
  },
  {
    id: 'governance',
    label: 'Governança',
    macro: 'GOVERNANÇA',
    color: '#b4a1ff',
    position: [-1.35, 0.15, -0.85],
  },
  {
    id: 'privacy',
    label: 'Privacidade',
    macro: 'GOVERNANÇA',
    color: '#d09cff',
    position: [0.35, 0.95, -0.95],
  },
  {
    id: 'integrations',
    label: 'Integrações',
    macro: 'INTEGRAÇÕES',
    color: '#82b9ff',
    position: [1.35, -0.45, -0.8],
  },
];

export const DOMAIN_MAP = Object.fromEntries(CORTEX_DOMAINS.map((domain) => [domain.id, domain]));

export const CORTEX_CORE = {
  id: 'core',
  label: 'ETHRA CORTEX CORE',
  color: '#d5fff4',
  position: [0, 0, 0],
};
