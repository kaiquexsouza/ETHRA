import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ethraRuntime } from '@/platform/runtime';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Loader2, AlertTriangle } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get('token');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      await ethraRuntime.auth.resetPassword({ resetToken, newPassword });
      window.location.assign('/login');
    } catch (err) {
      setError(err.message || 'Não foi possível redefinir sua senha.');
    } finally {
      setLoading(false);
    }
  };

  if (!resetToken) {
    return (
      <AuthLayout
        title="Link inválido"
        subtitle="O link de redefinição está incompleto ou não é mais válido."
        footer={
          <Link
            to="/forgot-password"
            className="text-xs font-medium text-[#1689b9] hover:underline"
          >
            Solicitar um novo link
          </Link>
        }
      >
        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Solicite uma nova recuperação de senha para continuar.</p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Nova senha" subtitle="Defina sua nova senha de acesso à plataforma.">
      {error && (
        <div className="mb-4 rounded-xl border border-destructive/20 bg-destructive/[0.045] p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password" className="text-sm font-semibold">
            Nova senha
          </Label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              autoFocus
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-12 rounded-xl pl-10 shadow-none focus-visible:ring-1"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm" className="text-sm font-semibold">
            Confirmar senha
          </Label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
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
              Salvando...
            </>
          ) : (
            'Salvar nova senha'
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}
