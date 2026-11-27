import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/components/app/ActiveUnitProvider';
import { getClinicalHome } from '../services/clinicalService';
import PersonalClinicalHome from './PersonalClinicalHome';

export default function PhysicianDashboard() {
  const { user, isExperienceSimulation } = useAuth();
  const active = useActiveUnit();
  const [period, setPeriod] = useState({ from: '', to: '' });
  useEffect(() => {
    setPeriod({ from: '', to: '' });
  }, [active?.scopeKey]);
  const enabled = Boolean(active?.hasScope && active?.unitId && user?.id);
  const query = useQuery({
    queryKey: ['physician-home', active?.scopeKey, period.from, period.to],
    queryFn: () =>
      getClinicalHome({
        unitId: active.unitId,
        preview: Boolean(isExperienceSimulation),
        dateFrom: period.from,
        dateTo: period.to,
      }),
    enabled,
    retry: false,
    staleTime: 15000,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  return (
    <PersonalClinicalHome
      data={enabled && !query.isError ? query.data : null}
      loading={Boolean(active?.loading || (enabled && query.isPending))}
      error={
        active?.error ||
        (!enabled
          ? active?.message || 'Selecione uma unidade concreta no topo para abrir a jornada médica.'
          : query.error?.message || '')
      }
      onRefresh={() => (enabled ? query.refetch() : active?.refresh())}
      period={period}
      onPeriodChange={setPeriod}
    />
  );
}
