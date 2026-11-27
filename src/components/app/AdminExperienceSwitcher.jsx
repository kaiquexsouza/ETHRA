import { Eye } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { PERSONAS } from '@/modules/administration/config/personaConfig';

export default function AdminExperienceSwitcher() {
  const { user, experiencePersona, setExperiencePersona } = useAuth();
  if (user?.role !== 'admin') return null;

  return (
    <label className="relative hidden items-center md:flex">
      <Eye className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" />
      <select
        aria-label="Simular experiência de um perfil"
        value={experiencePersona?.code || ''}
        onChange={(event) => setExperiencePersona(event.target.value)}
        className="h-9 max-w-[230px] rounded-xl border bg-background py-1 pl-9 pr-8 text-xs font-semibold shadow-sm transition-colors hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">Visualizar como...</option>
        {Object.values(PERSONAS).map((persona) => (
          <option key={persona.code} value={persona.code}>
            {persona.label}
          </option>
        ))}
      </select>
    </label>
  );
}
