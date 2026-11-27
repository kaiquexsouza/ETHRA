import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useActiveUnit } from '@/modules/administration/context/ActiveUnitContext';
import {
  loadCareUnits,
  loadCareWorkspace,
} from '@/modules/clinical/services/careOperationsService';

export default function useCareOperations(area = 'scheduling') {
  const { user } = useAuth();
  const activeUnit = useActiveUnit();
  const unitId = activeUnit?.unitId || '';
  const [units, setUnits] = useState([]);
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current++;
    };
  }, []);
  const unitCache = useRef([]);
  const currentLoad = useRef(null);
  const load = async (preferred = unitId) => {
    if (!alive.current) return;
    const request = ++sequence.current;
    setLoading(true);
    setError('');
    setWorkspace(null);
    try {
      const rows = unitCache.current.length ? unitCache.current : await loadCareUnits(area);
      if (request !== sequence.current) return;
      unitCache.current = rows;
      setUnits(rows);
      const next = rows.some((row) => row.id === preferred) ? preferred : '';
      if (!next) {
        setError(
          'Nenhuma unidade com vínculo e concessão vigentes para esta área. Solicite a configuração ao administrador.',
        );
        return;
      }
      const data = await loadCareWorkspace({ area, unitId: next });
      if (request === sequence.current) setWorkspace(data);
    } catch (err) {
      if (request === sequence.current)
        setError(err.message || 'Não foi possível carregar esta área.');
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  };
  currentLoad.current = load;
  const setUnitId = (value) => {
    setWorkspace(null);
    activeUnit.chooseUnit(value);
  };
  useEffect(() => {
    unitCache.current = [];
    setUnits([]);
    if (activeUnit.hasScope) void currentLoad.current(unitId);
    else {
      setWorkspace(null);
      setLoading(Boolean(activeUnit.loading));
    }
    return () => {
      sequence.current++;
    };
  }, [area, user?.id, unitId, activeUnit.scopeKey, activeUnit.hasScope]);
  return { units, unitId, setUnitId, workspace, loading, error, setError, load };
}
