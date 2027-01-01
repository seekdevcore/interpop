import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';

/**
 * Pergunta antes de sair com alteração não salva. Trocar só o endereço do que
 * já está aberto (`sameScreen`, ao salvar) não é sair. `useBlocker` não cobre
 * fechar a aba nem recarregar: para isso há o `beforeunload`.
 */
export function useLeaveGuard(dirty: boolean, onAsk: () => void) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) => {
      const sameScreen =
        currentLocation.pathname === nextLocation.pathname ||
        (historyAction === 'REPLACE' && nextLocation.state?.sameScreen);
      if (!dirty || sameScreen) return false;
      onAsk();
      return true;
    },
  );

  // A gravação terminou com a pergunta aberta: não há mais o que perder.
  useEffect(() => {
    if (!dirty && blocker.state === 'blocked') blocker.reset();
  }, [dirty, blocker]);

  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  return blocker;
}
