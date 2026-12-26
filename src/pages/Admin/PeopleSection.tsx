/** Aba Pessoas: usuários ativos, com banir (admin) ou solicitar (editor). */
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { RoleLabel } from '@/components/ui/RoleLabel';
import type { ApiUser } from '@/services/authService';
import { userHandle } from './userHandle';

interface PeopleSectionProps {
  users: ApiUser[];
  loading: boolean;
  isAdmin: boolean;
  onBan: (user: ApiUser) => void;
}

export function PeopleSection({
  users,
  loading,
  isAdmin,
  onBan,
}: PeopleSectionProps) {
  return (
    <section className="admin__section" aria-labelledby="users-heading">
      <h2 id="users-heading">
        Usuários ativos
        <span>{users.length}</span>
      </h2>

      {loading ? (
        <div className="admin__empty">Carregando…</div>
      ) : users.length === 0 ? (
        <div className="admin__empty">Nenhum usuário encontrado.</div>
      ) : (
        <div className="admin__table-wrapper">
          <table className="admin__table">
            <thead>
              <tr>
                <th>Usuário</th>
                <th>Cargo</th>
                <th>Membro desde</th>
                <th>Publicações</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div className="admin__user-cell">
                      <Avatar
                        src={user.avatar}
                        initial={user.avatar_initial}
                        className="admin__avatar admin__avatar--sm"
                      />
                      <div>
                        <p className="admin__user-cell-name">
                          {user.full_name}
                        </p>
                        <p className="admin__user-cell-email">
                          {userHandle(user)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`admin__role-badge admin__role-badge--${user.role}`}
                    >
                      <RoleLabel role={user.role} />
                    </span>
                  </td>
                  <td className="admin__cell-muted">
                    {new Date(user.date_joined).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="admin__cell-muted">—</td>
                  <td>
                    {/* Dev e Admin são imunes a ban (defense-in-depth no backend) */}
                    {user.role !== 'admin' && user.role !== 'dev' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="admin__ban-btn"
                        onClick={() => onBan(user)}
                      >
                        {isAdmin ? 'Banir' : 'Solicitar banimento'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
