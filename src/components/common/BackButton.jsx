import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { isSafeInternalPath, rememberedPreviousLocation } from '@/lib/internalNavigation';

export default function BackButton({ fallback = '/', label = 'Voltar', className = '' }) {
  const navigate = useNavigate();
  const location = useLocation();

  const goBack = () => {
    const explicit =
      location.state?.returnTo ||
      (typeof location.state?.from === 'string'
        ? location.state.from
        : location.state?.from?.pathname
          ? `${location.state.from.pathname}${location.state.from.search || ''}${location.state.from.hash || ''}`
          : '');
    if (isSafeInternalPath(explicit)) {
      navigate(explicit);
      return;
    }

    const historyIndex = Number(window.history.state?.idx);
    if (
      location.key &&
      location.key !== 'default' &&
      Number.isFinite(historyIndex) &&
      historyIndex > 0
    ) {
      navigate(-1);
      return;
    }

    const current = `${location.pathname}${location.search}${location.hash}`;
    const remembered = rememberedPreviousLocation(current);
    navigate(remembered || fallback, { replace: true });
  };

  return (
    <Button type="button" variant="outline" className={className} onClick={goBack}>
      <ArrowLeft className="mr-2 h-4 w-4" />
      {label}
    </Button>
  );
}
