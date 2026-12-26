/**
 * Abas no padrão WAI-ARIA: Tab entra na aba atual, setas, Home e End trocam
 * de aba, e cada aba aponta para o seu painel (`aria-controls`).
 *
 * Aba com `to` é um link e tem endereço próprio. Sem `to`, é um botão que
 * avisa pelo `onSelect`.
 */
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

interface TabItem<K extends string> {
  key: K;
  label: string;
  to?: string;
  Icon?: LucideIcon;
  count?: number;
}

interface TabListProps<K extends string> {
  /** Prefixo dos ids; o `TabPanel` correspondente usa o mesmo. */
  id: string;
  label: string;
  items: TabItem<K>[];
  selected: K;
  onSelect?: (key: K) => void;
}

export function TabList<K extends string>({
  id,
  label,
  items,
  selected,
  onSelect,
}: TabListProps<K>) {
  const navigate = useNavigate();
  const listRef = useRef<HTMLDivElement>(null);

  function handleKeyDown(e: KeyboardEvent, index: number) {
    const last = items.length - 1;
    const target = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
      // O espaço não ativa um link; numa aba, tem de ativar.
      ' ': index,
    }[e.key];
    if (target === undefined || e.ctrlKey || e.altKey || e.metaKey) return;

    e.preventDefault();
    listRef.current
      ?.querySelectorAll<HTMLElement>('[role="tab"]')
      [target].focus();
    const item = items[target];
    if (item.key === selected) return;
    if (item.to) navigate(item.to);
    else onSelect?.(item.key);
  }

  return (
    <div
      ref={listRef}
      className="admin__subtabs"
      role="tablist"
      aria-label={label}
    >
      {items.map(({ key, label: text, to, Icon, count }, index) => {
        const active = key === selected;
        const tabProps = {
          id: `${id}-tab-${key}`,
          role: 'tab',
          'aria-selected': active,
          'aria-controls': `${id}-panel-${key}`,
          tabIndex: active ? 0 : -1,
          className: `admin__subtab ${active ? 'admin__subtab--active' : ''}`,
          onKeyDown: (e: KeyboardEvent) => handleKeyDown(e, index),
        };
        const content = (
          <>
            {Icon && <Icon size={16} aria-hidden="true" />}
            {text}
            {count !== undefined && (
              <span className="admin__subtab-count">{count}</span>
            )}
          </>
        );
        return to ? (
          <Link key={key} to={to} {...tabProps}>
            {content}
          </Link>
        ) : (
          <button
            key={key}
            type="button"
            onClick={() => onSelect?.(key)}
            {...tabProps}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

interface TabPanelProps {
  /** O mesmo `id` da `TabList`. */
  id: string;
  tab: string;
  active: boolean;
  children: ReactNode;
}

/** O painel fica sempre na página para o `aria-controls` ter destino. */
export function TabPanel({ id, tab, active, children }: TabPanelProps) {
  return (
    <div
      id={`${id}-panel-${tab}`}
      className="admin__tabpanel"
      role="tabpanel"
      aria-labelledby={`${id}-tab-${tab}`}
      tabIndex={0}
      hidden={!active}
    >
      {active && children}
    </div>
  );
}
