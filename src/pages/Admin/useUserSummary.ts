/** Números dos cartões de Usuários (`/auth/users/summary/`). */
import { useEffect, useState } from 'react';
import moderationService, {
  type UserSummary,
} from '@/services/moderationService';
import { useRefusal } from './useRefusal';

/** `version` muda depois de uma ação e busca os números de novo. */
export function useUserSummary(enabled: boolean, version: number) {
  const [summary, setSummary] = useState<UserSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const noteRefusal = useRefusal();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    moderationService
      .getUserSummary()
      .then(({ data }) => {
        if (cancelled) return;
        setSummary(data);
        setFailed(false);
      })
      .catch((err: unknown) => {
        // Número velho depois de uma ação engana mais que um traço.
        if (cancelled) return;
        setSummary(null);
        setFailed(true);
        noteRefusal(err);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, version, noteRefusal]);

  return { summary, failed };
}
