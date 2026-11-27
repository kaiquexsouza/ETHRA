import { useEffect, useState } from 'react';
import { Laptop, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { nextTheme, normalizeTheme } from '@/lib/theme';

const LABELS = {
  light: 'Claro',
  dark: 'Escuro',
  system: 'Sistema',
};

export default function ThemeToggle() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const current = normalizeTheme(theme);
  const next = nextTheme(current);
  const Icon = current === 'system' ? Laptop : resolvedTheme === 'dark' ? Moon : Sun;
  const currentLabel = LABELS[current];
  const nextLabel = LABELS[next];

  return (
    <Button
      variant="ghost"
      size="icon"
      className="rounded-xl"
      onClick={() => setTheme(next)}
      aria-label={
        mounted ? `Aparência: ${currentLabel}. Alterar para ${nextLabel}` : 'Alterar aparência'
      }
      title={
        mounted ? `Aparência: ${currentLabel} · clique para ${nextLabel}` : 'Alterar aparência'
      }
    >
      <Icon className="h-[18px] w-[18px]" />
    </Button>
  );
}
