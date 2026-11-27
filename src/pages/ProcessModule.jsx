import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import PageHeader from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import SectorInboxPanel from '@/modules/processes/components/SectorInboxPanel';

export default function ProcessModule({ type }) {
  const isPurchase = type === 'purchase';
  const { hasPermission } = useAuth();
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        eyebrow="Fluxo processual"
        title={isPurchase ? 'Compras' : 'Contratações'}
        description={
          isPurchase
            ? 'Solicitações, cotações, documentação, recebimento, ateste e pagamento.'
            : 'Solicitação, pesquisa de mercado, documentação, minuta, jurídico e formalização.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            {!isPurchase && (
              <Button variant="outline" asChild>
                <Link to="/contratos/vigentes">Contratos vigentes</Link>
              </Button>
            )}
            {hasPermission('process.create') && (
              <Button asChild>
                <Link to={`/protocolos/novo?type=${type}`}>
                  {isPurchase ? 'Nova solicitação de compra' : 'Nova solicitação de contratação'}
                </Link>
              </Button>
            )}
          </div>
        }
      />
      <SectorInboxPanel
        sectorKeys={isPurchase ? ['purchases'] : ['contracts', 'legal']}
        title={isPurchase ? 'Caixa de entrada — Compras' : 'Caixa de entrada — Contratações'}
        followType={type}
      />
    </div>
  );
}
