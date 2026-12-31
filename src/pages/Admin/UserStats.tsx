/** Cartões de Usuários. */
import { Ban, Shield, UserCheck, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserSummary } from '@/services/moderationService';
import { StatCards, type StatCard } from './StatCards';

interface UserStatsProps {
  summary: UserSummary | null;
  failed: boolean;
}

export function UserStats({ summary, failed }: UserStatsProps) {
  const seesBanned = useAuth().can('bans.apply');
  const cards: StatCard[] = [
    { label: 'Total de usuários', value: summary?.total, Icon: Users },
    { label: 'Usuários ativos', value: summary?.active, Icon: UserCheck },
    // A API só manda `banned` para quem vê a lista de banidos.
    ...(seesBanned
      ? [
          {
            label: 'Contas suspensas',
            value: summary?.banned,
            Icon: Ban,
            danger: true,
          },
        ]
      : []),
    // Dev e Admin contam juntos; o selo na coluna Cargo diferencia.
    { label: 'Staff (Dev + Admin)', value: summary?.staff, Icon: Shield },
  ];
  return (
    <StatCards
      cards={cards}
      error={failed ? 'Erro ao carregar os números de usuários.' : ''}
    />
  );
}
