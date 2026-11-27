import { ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

export default function AccessSetupRequired({ error }) {
  const { logout } = useAuth();
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg rounded-lg border bg-card p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-primary" />
        <h1 className="mt-4 font-heading text-2xl font-semibold">Acesso aguardando configuração</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {error ||
            'Seu usuário está autenticado, mas ainda não possui organização, perfil e unidade autorizada. Solicite a configuração ao administrador da ETHRA.'}
        </p>
        <Button variant="outline" className="mt-6" onClick={() => logout()}>
          Sair
        </Button>
      </div>
    </main>
  );
}
