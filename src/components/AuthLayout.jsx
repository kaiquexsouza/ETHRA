import React from 'react';
import { ShieldCheck, Workflow, BellRing } from 'lucide-react';
import BrandLockup, { EthraMark } from '@/components/app/BrandLockup';
import { ethraRuntimeMeta } from '@/platform/runtime';

export default function AuthLayout({
  title,
  subtitle = '',
  footer = null,
  children = null,
  icon: Icon = null,
}) {
  const isLocal = ethraRuntimeMeta.provider === 'local';
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[0.9fr_1.1fr]">
      <section className="relative hidden overflow-hidden bg-[#0c1117] p-12 text-white lg:flex lg:flex-col xl:p-14">
        <div className="absolute inset-x-0 top-0 h-[3px] brand-gradient" />
        <div className="absolute -right-28 top-24 h-64 w-64 rounded-full bg-[#189bd2]/10 blur-3xl" />
        <div className="absolute -left-24 bottom-14 h-64 w-64 rounded-full bg-[#69b84d]/10 blur-3xl" />

        <BrandLockup inverse />

        <div className="relative my-auto max-w-[540px]">
          <div className="mb-8 flex items-center gap-4">
            <EthraMark size={58} inverse />
            <div className="h-10 w-px bg-white/12" />
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/38">
              {isLocal ? 'Ambiente de demonstração' : 'Ambiente institucional'}
            </p>
          </div>
          <h2 className="font-heading text-[42px] font-semibold leading-[1.08] tracking-[-0.035em] xl:text-[50px]">
            Controle que acompanha a operação, sem complicar a rotina.
          </h2>
          <p className="mt-6 max-w-lg text-[15px] leading-7 text-white/52">
            Processos, compras, contratos, vencimentos e governança em um único ambiente de
            trabalho.
          </p>

          <div className="mt-10 grid max-w-lg gap-2.5 sm:grid-cols-3">
            <Feature icon={Workflow} label="Fluxos rastreáveis" />
            <Feature icon={BellRing} label="Alertas objetivos" />
            <Feature icon={ShieldCheck} label="Acesso controlado" />
          </div>
        </div>

        <p className="text-[11px] tracking-wide text-white/28">
          {isLocal
            ? 'ETHRA Control • Demonstração e desenvolvimento'
            : 'ETHRA Control • Gestão administrativa CEMAB'}
        </p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-8 sm:px-8 lg:px-12 xl:px-16">
        <div className="w-full max-w-[440px]">
          <div className="mb-10 lg:hidden">
            <BrandLockup />
          </div>

          <div className="mb-7">
            <div className="mb-4 flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#69b84d]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#45ad7d]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#189bd2]" />
            </div>
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                {isLocal ? 'Acesso local' : 'Acesso institucional'}
              </p>
              {Icon && <Icon className="h-4 w-4 text-primary" />}
            </div>
            <h1 className="mt-2 font-heading text-[30px] font-semibold tracking-[-0.03em] text-foreground sm:text-[34px]">
              {title}
            </h1>
            {subtitle && <p className="mt-2 text-sm leading-6 text-muted-foreground">{subtitle}</p>}
          </div>

          <div className="rounded-2xl border bg-card p-5 shadow-[0_18px_45px_rgba(15,23,42,.045)] sm:p-7">
            {children}
          </div>

          {footer && <div className="mt-5 text-center text-sm text-muted-foreground">{footer}</div>}
        </div>
      </section>
    </div>
  );
}

function Feature({ icon: Icon, label }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-4">
      <Icon className="h-4 w-4 text-white/58" />
      <p className="mt-3 text-xs font-medium text-white/68">{label}</p>
    </div>
  );
}
