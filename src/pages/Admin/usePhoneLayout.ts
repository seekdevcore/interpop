/**
 * Até 768 px as listas do Painel são blocos, não tabela (P10).
 *
 * Troca a marcação, e não só o CSS: `display: block` numa `<table>` tira dela
 * o papel de tabela, e o leitor de tela perde linhas e colunas. Sem
 * `matchMedia` (jsdom) vale a tabela.
 */
import { useMediaQuery } from '@/hooks/useMediaQuery';

/** Mesmo ponto de corte do Admin.css e da gaveta (useAdminMenu). */
const PHONE = '(max-width: 768px)';

export const usePhoneLayout = () => useMediaQuery(PHONE);
