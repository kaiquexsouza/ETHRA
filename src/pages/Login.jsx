import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ethraRuntime, ethraRuntimeMeta } from '@/platform/runtime';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, Lock, Loader2, ShieldCheck } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';
import DemoPersonaSwitcher from '@/components/app/DemoPersonaSwitcher';
import { safeReturnTo } from '@/lib/authReturnTo';
import { claimSingleSession } from '@/modules/administration/services/sessionService';

export default function Login() {
  const isLocal = ethraRuntimeMeta.provider === 'local';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const returnTo = safeReturnTo();
  const reason = new URLSearchParams(window.location.search).get('reason') || '';
  const sessionNotice =
    reason === 'session_replaced'
      ? 'Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.'
      : reason === 'session_inactive'
        ? 'Sua sessão anterior não está mais ativa. Entre novamente.'
        : reason === 'session_activation_failed'
          ? 'Não foi possível ativar a sessão com segurança. Entre novamente.'
          : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await ethraRuntime.auth.loginViaEmailPassword(email.trim(), password);
      try {
        await claimSingleSession();
      } catch {
        const target = new URL('/login', window.location.origin);
        target.searchParams.set('reason', 'session_activation_failed');
        ethraRuntime.auth.logout(target.toString());
        return;
      }
      window.location.href = returnTo;
    } catch (err) {
      setError(err.message || 'E-mail ou senha inválidos.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Bem-vindo."
      subtitle={
        isLocal ? 'Acesse sua instalação local do ETHRA.' : 'Acesse o ambiente de gestão do CEMAB.'
      }
      footer={
        <span className="inline-flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          Acesso exclusivo a usuários autorizados.
        </span>
      }
    >
      {(error || sessionNotice) && (
        <div className="mb-5 rounded-xl border border-destructive/20 bg-destructive/[0.045] p-3 text-sm text-destructive">
          {error || sessionNotice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email" className="text-sm font-semibold">
            E-mail
          </Label>
          <div className="relative">
            <Mail
              className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="seu.email@instituicao.org.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12 rounded-xl border-border bg-background pl-10 shadow-none focus-visible:ring-1"
              required
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="password" className="text-sm font-semibold">
              Senha
            </Label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-[#1689b9] transition hover:text-[#1078a4] hover:underline"
            >
              Esqueci minha senha
            </Link>
          </div>
          <div className="relative">
            <Lock
              className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 rounded-xl border-border bg-background pl-10 shadow-none focus-visible:ring-1"
              required
            />
          </div>
        </div>

        <Button
          type="submit"
          className="h-12 w-full rounded-xl font-semibold shadow-sm"
          disabled={loading}
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Entrando...
            </>
          ) : (
            'Entrar'
          )}
        </Button>

        <p className="text-center text-[11px] leading-5 text-muted-foreground">
          {isLocal
            ? 'Ambiente local de desenvolvimento. Use a conta criada na preparação desta instalação.'
            : 'Contas e permissões são administradas internamente pela instituição.'}
        </p>
      </form>
      {isLocal && <DemoPersonaSwitcher variant="login" />}
    </AuthLayout>
  );
}
