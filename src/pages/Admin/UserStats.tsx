/** Cartões de Usuários, com as contagens do banco inteiro. */
import { Ban, Shield, UserCheck, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserSummary } from '@/services/moderationService';

interface UserStatsProps {
  summary: UserSummary | null;
  failed: boolean;
}

export function UserStats({ summary, failed }: UserStatsProps) {
  const seesBanned = useAuth().can('bans.apply');
  const cards = [
    { key: 'total', label: 'Total de usuários', Icon: Users },
    { key: 'active', label: 'Usuários ativos', Icon: UserCheck },
    // A API só manda `banned` para quem vê a lista de banidos.
    ...(seesBanned
      ? [{ key: 'banned', label: 'Contas suspensas', Icon: Ban } as const]
      : []),
    // Dev e Admin contam juntos; o selo na coluna Cargo diferencia.
    { key: 'staff', label: 'Staff (Dev + Admin)', Icon: Shield },
  ] as const;

  return (
    <>
      {failed && (
        <p className="admin__api-error" role="alert">
          Erro ao carregar os números de usuários.
        </p>
      )}
      <div
        className={`admin__stats ${seesBanned ? '' : 'admin__stats--three'}`.trim()}
      >
        {cards.map(({ key, label, Icon }) => (
          <div
            key={key}
            className={`admin__stat-card ${key === 'banned' ? 'admin__stat-card--danger' : ''}`}
          >
            <span className="admin__stat-icon">
              <Icon size={20} aria-hidden="true" />
            </span>
            {/* dl/dt/dd: par rótulo→valor é semanticamente uma definição, e o
                WAVE não marca dt/dd como "possible heading". column-reverse
                mantém o valor no topo. */}
            <dl className="admin__stat-text">
              <dt className="admin__stat-label">{label}</dt>
              <dd className="admin__stat-value">
                {summary?.[key]?.toLocaleString('pt-BR') ?? '—'}
              </dd>
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}
