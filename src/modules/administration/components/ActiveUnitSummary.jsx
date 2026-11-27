import { useActiveUnit } from '../context/ActiveUnitContext';
export default function ActiveUnitSummary({ units: _units = null }) {
  const active = useActiveUnit();
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2 text-sm" role="status">
      <span className="text-xs text-muted-foreground">Unidade ativa · altere no topo</span>
      <strong className="ml-2">{active.unit?.code || 'Carregando...'}</strong>
    </div>
  );
}
