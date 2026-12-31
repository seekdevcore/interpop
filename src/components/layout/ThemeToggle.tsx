import { Moon, Sun } from 'lucide-react';
import { setTheme } from '@/theme/theme';
import { useTheme } from '@/theme/useTheme';
import './ThemeToggle.css';

interface ThemeToggleProps {
  /** No menu do celular: largura toda, com o texto à vista. */
  full?: boolean;
}

/**
 * Botão de tema (F1, ADR-057): lua no claro, sol no escuro. O nome diz o que
 * o clique faz; no menu do celular ele é o próprio texto (WCAG 2.5.3).
 */
export function ThemeToggle({ full = false }: ThemeToggleProps) {
  const dark = useTheme() === 'dark';
  const label = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
  const Icon = dark ? Sun : Moon;

  return (
    <button
      type="button"
      className={full ? 'theme-toggle theme-toggle--full' : 'theme-toggle'}
      aria-label={full ? undefined : label}
      title={full ? undefined : label}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {full && <span>{label}</span>}
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
