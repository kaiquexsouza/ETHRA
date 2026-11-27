import PageFinder from './PageFinder';
import SectorInboxBadge from './SectorInboxBadge';
import { useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { Menu, Bell, LogOut, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { daysUntil } from '@/lib/deadlines';
import { EthraMark } from '@/components/app/BrandLockup';
import { useAuth } from '@/lib/AuthContext';
import { loadCriticalDeadlineData } from '@/modules/governance/services/oversightService';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import ThemeToggle from '@/components/app/ThemeToggle';
import AdminExperienceSwitcher from '@/components/app/AdminExperienceSwitcher';
import DemoPersonaSwitcher from '@/components/app/DemoPersonaSwitcher';

export default function Topbar({ onMenu }) {
  const { user, effectiveIsAdmin, experiencePersona, hasPermission, logout } = useAuth();
  const {
    units,
    unitId: unit,
    preference,
    chooseUnit,
    unit: selectedUnit,
    message,
    loading: loadingUnits,
    error: unitError,
    refresh: refreshUnits,
  } = useActiveUnit();
  const navigate = useNavigate();
  const [deadlines, setDeadlines] = useState([]);
  const maySeeDeadlines = effectiveIsAdmin || hasPermission('screen.expirations');
  useEffect(() => {
    let active = true;
    setDeadlines([]);
    if (maySeeDeadlines)
      loadCriticalDeadlineData()
        .then(({ contracts: c, documents: d, supplierCertificates: sc }) => {
          if (!active) return;
          setDeadlines([
            ...c.map((x) => ({ unit_id: x.unit_id, days: daysUntil(x.end_date) })),
            ...d.map((x) => ({ unit_id: x.unit_id, days: daysUntil(x.expiry_date) })),
            ...(sc || []).map((x) => ({ unit_id: '', days: daysUntil(x.expiry_date) })),
          ]);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, maySeeDeadlines]);
  const critical = useMemo(
    () =>
      deadlines.filter(
        (x) => x.days != null && x.days <= 30 && (!unit || !x.unit_id || x.unit_id === unit),
      ).length,
    [deadlines, unit],
  );

  const changeUnit = (event) => chooseUnit(event.target.value);
  const initials = (user?.full_name || user?.email || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex min-h-16 flex-col gap-2 border-b bg-background/92 px-3 py-2 backdrop-blur-xl sm:px-4 xl:flex-row xl:items-center xl:gap-4 lg:px-7">
      <div className="flex w-full min-w-0 items-start gap-2 xl:flex-1">
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 lg:hidden"
          onClick={onMenu}
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="relative">
            <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2">
              <EthraMark size={24} />
            </div>
            <select
              value={
                unitError || loadingUnits
                  ? ''
                  : units.some((item) => item.id === preference)
                    ? preference
                    : selectedUnit?.id || ''
              }
              disabled={loadingUnits || Boolean(unitError)}
              onChange={changeUnit}
              aria-label="Selecionar unidade"
              aria-describedby={
                selectedUnit && !unitError && !loadingUnits ? 'active-unit-name' : undefined
              }
              title={
                unitError
                  ? 'Não foi possível carregar as unidades'
                  : selectedUnit
                    ? `${selectedUnit.code} — ${selectedUnit.name}`
                    : 'Selecione a unidade'
              }
              className="h-10 w-full appearance-none rounded-xl border bg-card pl-11 pr-8 text-[13px] font-semibold shadow-[0_1px_2px_rgba(15,23,42,.025)] outline-none motion-safe:transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-0 truncate xl:text-sm"
            >
              <option value="">
                {loadingUnits
                  ? 'Carregando unidades...'
                  : unitError
                    ? 'Unidades indisponíveis — tente novamente'
                    : 'Selecione a unidade'}
              </option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} — {u.name}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
          {selectedUnit && !unitError && !loadingUnits && (
            <p
              id="active-unit-name"
              className="mt-1 break-words text-[11px] leading-4 text-muted-foreground xl:sr-only"
            >
              Unidade ativa: {selectedUnit.name || selectedUnit.code}
            </p>
          )}
          {message && (
            <p role="status" className="mt-1 break-words text-xs text-destructive">
              {message}
              {unitError && (
                <button type="button" className="ml-2 underline" onClick={refreshUnits}>
                  Tentar novamente
                </button>
              )}
            </p>
          )}
        </div>
      </div>
      <div className="flex w-full shrink-0 items-center justify-between gap-2 xl:w-auto">
        <PageFinder />

        <div className="ml-auto flex items-center gap-1.5">
          <DemoPersonaSwitcher />
          <AdminExperienceSwitcher />
          <ThemeToggle />
          <SectorInboxBadge aggregate />
          {(effectiveIsAdmin || hasPermission('screen.expirations')) && (
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-xl"
              aria-label="Notificações"
              onClick={() => navigate('/vencimentos')}
            >
              <Bell className="h-[19px] w-[19px]" />
              {critical > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-white">
                  {critical > 9 ? '9+' : critical}
                </span>
              )}
            </Button>
          )}

          <div className="mx-1 hidden h-8 w-px bg-border sm:block" />

          <div className="hidden items-center gap-2.5 sm:flex">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {initials}
            </div>
            <div className="hidden max-w-44 lg:block">
              <p className="truncate text-sm font-semibold">{user?.full_name || 'Usuário'}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {experiencePersona?.label ||
                  (user?.role === 'admin' ? 'Administrador' : 'Usuário autorizado')}
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="rounded-xl"
            onClick={() => logout()}
            aria-label="Sair"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
