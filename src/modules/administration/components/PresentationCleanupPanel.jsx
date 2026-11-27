import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, Pause, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { openPrivateFile } from '@/lib/privateFiles';
import {
  executePresentationCleanupBatch,
  getPresentationCleanupStatus,
  preparePresentationCleanup,
} from '@/modules/administration/services/presentationCleanupService';
import { appConfirm } from '@/components/common/AppDialog';

export default function PresentationCleanupPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [job, setJob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const pause = useRef(false);
  const running = useRef(false);

  useEffect(() => {
    mounted.current = true;
    if (user?.role === 'admin')
      getPresentationCleanupStatus()
        .then((result) => {
          if (mounted.current) setJob(result.job);
        })
        .catch((err) => {
          if (mounted.current) setError(err.message);
        });
    return () => {
      mounted.current = false;
      pause.current = true;
    };
  }, [user?.role]);

  const clean = async () => {
    if (running.current || user?.role !== 'admin') return;
    if (
      !job?.id &&
      !(await appConfirm(
        'Remover definitivamente somente os dados dos três ambientes de teste aposentados? Os exemplos anteriores e o catálogo SUS serão preservados. Uma cópia privada será exigida antes da exclusão.',
      ))
    )
      return;
    running.current = true;
    pause.current = false;
    setBusy(true);
    setError('');
    try {
      setPhase('Conferindo vínculos e preparando cópia privada...');
      let current =
        job?.id && job.status !== 'completed' ? job : (await preparePresentationCleanup()).job;
      if (mounted.current) setJob(current);
      while (current?.id && current.status !== 'completed' && !pause.current) {
        if (mounted.current) setPhase('Removendo um lote pequeno de registros conferidos...');
        current = (await executePresentationCleanupBatch(current.id)).job;
        if (mounted.current) setJob(current);
      }
      if (current?.status === 'completed' && current.verified) {
        await queryClient.invalidateQueries();
        if (mounted.current) setPhase('Remoção concluída e preservação dos exemplos conferida.');
      } else if (mounted.current)
        setPhase('Pausado com progresso salvo. Use Continuar para retomar.');
    } catch (err) {
      if (mounted.current) {
        setError(err.message);
        setPhase('Interrompido. Nenhuma exclusão fora do plano é permitida.');
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  if (user?.role !== 'admin') return null;
  const done = job?.status === 'completed' && job?.verified;
  const percent = job?.total ? Math.min(100, Math.round((100 * job.processed) / job.total)) : 0;
  return (
    <section className="mt-8 rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-muted p-2">
          <Archive className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-heading text-lg font-semibold">Limpeza de dados antigos de teste</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Os ambientes aposentados estão fora dos históricos e indicadores de apresentação. A ação
            abaixo faz a exclusão definitiva do banco, com cópia privada e conferência dos exemplos.
          </p>
        </div>
      </div>
      <div className="mt-4 rounded-lg border bg-muted/20 p-3 text-sm">
        <ShieldCheck className="mr-2 inline h-4 w-4 text-primary" />
        <strong>Preservados:</strong> demonstração de Compras, demonstração de Contratação, contrato
        DEMO-001/2026, cadastros institucionais e referências SUS. Não são apagados arquivos
        originais nem usuários.
      </div>
      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </div>
      )}
      {done ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mr-2 inline h-4 w-4" />
          Limpeza verificada: {job.processed} registros do plano processados. Exemplos e referências
          preservados.
        </div>
      ) : (
        <>
          {job?.total > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex justify-between text-xs">
                <span>
                  {job.processed} de {job.total} registros
                </span>
                <strong>{percent}%</strong>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )}
          {phase && (
            <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">
              {phase}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button disabled={busy} onClick={clean}>
              <Trash2 className="mr-2 h-4 w-4" />
              {busy
                ? 'Limpando...'
                : job?.id
                  ? 'Continuar limpeza definitiva'
                  : 'Excluir dados antigos de teste'}
            </Button>
            {busy && (
              <Button
                variant="outline"
                onClick={() => {
                  pause.current = true;
                  setPhase('Pausa solicitada; aguardando concluir o lote atual.');
                }}
              >
                <Pause className="mr-2 h-4 w-4" />
                Pausar
              </Button>
            )}
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Mantenha esta página aberta até terminar. Cada lote salva o progresso; fechar a página
            não apaga o plano e permite retomar. Não há simulação nem execução contínua em segundo
            plano.
          </p>
        </>
      )}
      {job?.backup_uri && (
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={() => openPrivateFile(job.backup_uri).catch((err) => setError(err.message))}
        >
          Abrir cópia privada dos dados removidos
        </Button>
      )}
    </section>
  );
}
