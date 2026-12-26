/**
 * Gaveta do menu do Painel até 768 px. No desktop o botão some por CSS e a
 * barra lateral fica fixa, então `open` nunca vira `true`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Mesmo ponto de corte do Admin.css. */
const DESKTOP = '(min-width: 769px)';

export function useAdminMenu(locationKey: string) {
  const [open, setOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Qualquer navegação fecha a gaveta (link da barra ou Voltar do navegador).
  const [lastKey, setLastKey] = useState(locationKey);
  if (lastKey !== locationKey) {
    setLastKey(locationKey);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const opener = openButtonRef.current;
    closeButtonRef.current?.focus();
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);

    // Girar o tablet ou alargar a janela com a gaveta aberta (sem
    // `matchMedia`, como no jsdom, não há largura para acompanhar).
    const desktop = window.matchMedia?.(DESKTOP);
    const onResize = () => {
      if (desktop?.matches) setOpen(false);
    };
    desktop?.addEventListener('change', onResize);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      desktop?.removeEventListener('change', onResize);
      document.body.style.overflow = '';
      opener?.focus();
    };
  }, [open]);

  return {
    open,
    openMenu: useCallback(() => setOpen(true), []),
    closeMenu: useCallback(() => setOpen(false), []),
    openButtonRef,
    closeButtonRef,
  };
}
