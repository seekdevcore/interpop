/**
 * Até 768 px as listas do Painel são blocos, não tabela (P10).
 *
 * Troca a marcação, e não só o CSS: `display: block` numa `<table>` tira dela
 * o papel de tabela, e o leitor de tela perde linhas e colunas. Sem
 * `matchMedia` (jsdom) vale a tabela.
 */
import { useSyncExternalStore } from 'react';

/** Mesmo ponto de corte do Admin.css e da gaveta (useAdminMenu). */
const PHONE = '(max-width: 768px)';

function subscribe(onChange: () => void) {
  const phone = window.matchMedia?.(PHONE);
  phone?.addEventListener('change', onChange);
  return () => phone?.removeEventListener('change', onChange);
}

const isPhone = () => window.matchMedia?.(PHONE).matches ?? false;

export const usePhoneLayout = () => useSyncExternalStore(subscribe, isPhone);
