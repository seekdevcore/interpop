/**
 * Menu "…" de uma linha do Painel: botão de menu do WAI-ARIA. Setas, Home e
 * End andam pelos itens; Esc fecha e devolve o foco; Tab fecha e segue.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { Ellipsis, type LucideIcon } from 'lucide-react';

/** Um item leva a um endereço (`to`) ou faz uma ação (`onSelect`). */
export type RowMenuItem = { label: string; Icon: LucideIcon } & (
  | { to: string }
  | { onSelect: () => void; danger?: boolean }
);

interface RowMenuProps {
  /** id do botão, para levar o foco até ele depois de uma ação. */
  id: string;
  /** Nome do botão: diz de que linha é o menu. */
  label: string;
  items: RowMenuItem[];
}

/** Distância do botão e da borda da tela. */
const GAP = 4;
const EDGE = 8;

/**
 * Fixo na tela, porque a tabela corta o que passa dela. Abre para baixo,
 * alinhado à direita do botão; sem espaço, abre para cima.
 */
function place(menu: HTMLElement, trigger: HTMLElement) {
  const at = trigger.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = menu;
  const below = at.bottom + GAP;
  const fits = below + height + EDGE <= window.innerHeight;
  const top = fits ? below : Math.max(EDGE, at.top - GAP - height);
  menu.style.top = `${top}px`;
  menu.style.left = `${Math.max(EDGE, at.right - width)}px`;
}

export function RowMenu({ id, label, items }: RowMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current!;
    const follow = () => place(menu, triggerRef.current!);
    follow();
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus({
      preventScroll: true,
    });
    // `capture`: a rolagem da tabela não borbulha até a janela.
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Clique fora, ou foco que foi para fora (Tab).
    const onOutside = (e: Event) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
    };
  }, [open]);

  /** O foco volta ao botão: o Modal, se abrir, o devolve ao mesmo lugar. */
  function close() {
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const all = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    const at = all.indexOf(e.target as HTMLElement);
    const target = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[e.key];

    if (target !== undefined) all[target].focus();
    else if (e.key === 'Escape') close();
    // O item pode ser um link, que sozinho não responde ao espaço.
    else if (e.key === ' ') all[at]?.click();
    else {
      // Sem `preventDefault`: o Tab sai do botão para o próximo da página.
      if (e.key === 'Tab') triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    e.preventDefault();
  }

  return (
    <div className="admin__row-menu" ref={wrapperRef}>
      <button
        type="button"
        id={id}
        ref={triggerRef}
        className="admin__row-menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown') return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        <Ellipsis size={20} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={id}
          className="admin__row-menu-list"
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item) => {
            const content = (
              <>
                <item.Icon size={16} aria-hidden="true" />
                {item.label}
              </>
            );
            return 'to' in item ? (
              <Link
                key={item.label}
                role="menuitem"
                tabIndex={-1}
                className="admin__row-menu-item"
                to={item.to}
                onClick={close}
              >
                {content}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={`admin__row-menu-item ${item.danger ? 'admin__row-menu-item--danger' : ''}`.trim()}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
