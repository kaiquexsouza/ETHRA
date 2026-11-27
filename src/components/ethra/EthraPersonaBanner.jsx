import { Eye, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

export default function EthraPersonaBanner() {
  const { experiencePersona, isExperienceSimulation, clearExperiencePersona } = useAuth();
  if (!isExperienceSimulation || !experiencePersona) return null;

  return (
    <div className="sticky top-16 z-20 border-b border-amber-300/30 bg-amber-100/95 text-amber-950 shadow-sm backdrop-blur dark:border-amber-500/20 dark:bg-amber-950/90 dark:text-amber-100 print:hidden">
      <div className="mx-auto flex min-h-11 max-w-[1800px] items-center gap-3 px-4 py-2 lg:px-7">
        <Eye className="h-4 w-4 shrink-0" />
        <p className="min-w-0 flex-1 text-xs leading-5">
          <strong>MODO DE SIMULAÇÃO</strong>
          <span className="mx-2">•</span>
          Visualizando como: <strong>{experiencePersona.label}</strong>
          <span className="hidden sm:inline"> — você continua autenticado como Administrador.</span>
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 shrink-0 hover:bg-amber-200/60 dark:hover:bg-amber-900/60"
          onClick={clearExperiencePersona}
        >
          <X className="mr-1.5 h-3.5 w-3.5" />
          Sair
        </Button>
      </div>
    </div>
  );
}
