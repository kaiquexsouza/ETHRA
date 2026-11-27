import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '@/components/common/PageHeader';
import { ADMIN_NAVIGATION_LINKS } from '@/config/navigationConfig';
import PresentationCleanupPanel from '@/modules/administration/components/PresentationCleanupPanel';

export default function Admin() {
  const [maintenance, setMaintenance] = useState(false);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Configurações"
        title="Administração"
        description="Estrutura institucional, colaboradores, permissões, catálogo assistencial e integrações do ETHRA."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ADMIN_NAVIGATION_LINKS.map(({ label, path, icon: Icon }) => (
          <Link
            key={path}
            to={path}
            className="group flex min-w-0 items-start gap-4 rounded-xl border bg-card p-5 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_10px_28px_rgba(15,23,42,.05)]"
          >
            <span className="shrink-0 rounded-lg brand-gradient-soft p-3 text-primary">
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 break-words pt-1 font-medium leading-5">{label}</span>
          </Link>
        ))}
      </div>
      <details
        className="mt-6 rounded-xl border p-4"
        onToggle={(event) => setMaintenance(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium">
          Manutenção · dados antigos de teste
        </summary>
        <p className="mt-2 text-xs text-muted-foreground">
          Área administrativa restrita. As confirmações e a cópia de segurança continuam
          obrigatórias.
        </p>
        {maintenance && <PresentationCleanupPanel />}
      </details>
    </div>
  );
}
