import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ethraRuntime, ethraRuntimeMeta } from '@/platform/runtime';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, ArrowLeft, Loader2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  if (ethraRuntimeMeta.provider === 'local')
    return (
      <AuthLayout
        title="Recuperar acesso local"
        subtitle="A recuperação por e-mail ainda não está configurada nesta instalação."
        footer={<Link to="/login">Voltar ao login</Link>}
      >
        <p className="text-sm leading-6 text-muted-foreground">
          Solicite ao responsável pela instalação a redefinição da sua conta local. Nenhum e-mail
          foi enviado.
        </p>
      </AuthLayout>
    );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await ethraRuntime.auth.resetPasswordRequest(email);
    } catch {
    } finally {
      setLoading(false);
      setSent(true);
    }
  };

  return (
    <AuthLayout
      title="Recuperar acesso"
      subtitle="Informe seu e-mail institucional para receber as instruções de redefinição."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1689b9] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar ao login
        </Link>
      }
    >
      {sent ? (
        <div className="rounded-xl border bg-muted/30 p-4 text-center text-sm leading-6 text-muted-foreground">
          Se houver uma conta vinculada a esse e-mail, você receberá em instantes as instruções para
          redefinir sua senha.
        </div>
      ) : (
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
                className="h-12 rounded-xl pl-10 shadow-none focus-visible:ring-1"
                required
              />
            </div>
          </div>
          <Button
            type="submit"
            className="h-12 w-full rounded-xl bg-[#111827] font-semibold text-white hover:bg-[#1f2937]"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Enviando...
              </>
            ) : (
              'Enviar instruções'
            )}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
