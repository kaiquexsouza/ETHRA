import { Link } from 'react-router-dom';
import {
  Boxes,
  Building2,
  GitBranch,
  PackageSearch,
  Stethoscope,
  Users,
  BookOpenCheck,
  Warehouse,
} from 'lucide-react';
import PageHeader from '@/components/common/PageHeader';

const GROUPS = [
  {
    title: 'Estrutura institucional',
    description:
      'Organização, unidades e centros de custo/setores utilizados por todos os módulos.',
    items: [
      {
        label: 'Organizações',
        description: 'Cadastro institucional e contexto multiunidade.',
        path: '/admin/organizacoes',
        icon: Building2,
      },
      {
        label: 'Unidades',
        description: 'Unidades da organização e seus vínculos.',
        path: '/admin/unidades',
        icon: Warehouse,
      },
      {
        label: 'Centros de custo / Setores',
        description: 'Estrutura usada em requisição, estoque, aprovações e relatórios.',
        path: '/admin/setores',
        icon: GitBranch,
      },
    ],
  },
  {
    title: 'Pessoas e prestadores',
    description: 'Cadastros compartilhados sem duplicar profissional ou fornecedor por módulo.',
    items: [
      {
        label: 'Profissionais & prestadores',
        description: 'Profissional, conselho, CBO, PJ, contrato e vínculo.',
        path: '/admin/profissionais',
        icon: Stethoscope,
      },
      {
        label: 'Fornecedores',
        description: 'Cadastro corporativo único usado por Compras e Contratos.',
        path: '/fornecedores',
        icon: Users,
      },
      {
        label: 'Usuários e perfis',
        description: 'Acesso, papel e experiência de cada usuário.',
        path: '/admin/usuarios',
        icon: Users,
      },
    ],
  },
  {
    title: 'Catálogos assistenciais e de suprimentos',
    description: 'Uma única fonte para produtos, classificações e procedimentos.',
    items: [
      {
        label: 'Produtos',
        description: 'Itens do catálogo compartilhado de estoque e compras.',
        path: '/almoxarifado?tab=products',
        icon: PackageSearch,
      },
      {
        label: 'Tipos, grupos e subgrupos',
        description: 'Classificação do catálogo de materiais.',
        path: '/almoxarifado?tab=taxonomy',
        icon: Boxes,
      },
      {
        label: 'Estoques e subestoques',
        description: 'Locais físicos e vínculo com centro de custo/setor.',
        path: '/almoxarifado?tab=stocks',
        icon: Warehouse,
      },
      {
        label: 'Catálogo de procedimentos',
        description: 'Procedimentos e referências assistenciais/faturáveis.',
        path: '/admin/procedimentos',
        icon: BookOpenCheck,
      },
    ],
  },
];

export default function SharedCatalogs() {
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Cadastros compartilhados"
        title="Cadastros"
        description="Uma porta de entrada familiar para os cadastros centrais do ETHRA. Cada dado continua sendo mantido no domínio proprietário, sem duplicação."
      />

      <div className="space-y-7">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2 className="font-heading text-lg font-semibold">{group.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{group.description}</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {group.items.map(({ label, description, path, icon: Icon }) => (
                <Link
                  key={path}
                  to={path}
                  className="group rounded-xl border bg-card p-5 transition-[transform,border-color,box-shadow] duration-150 motion-safe:hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-sm"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border bg-muted/30">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-4 font-semibold group-hover:text-primary">{label}</h3>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
