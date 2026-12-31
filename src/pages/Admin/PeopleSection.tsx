/** Aba Pessoas: usuários ativos, com banir ou solicitar, conforme a permissão. */
import type { RefObject } from 'react';
import { Clock } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { RoleLabel } from '@/components/ui/RoleLabel';
import { ROLE_META, type Role } from '@/components/ui/roleMeta';
import { useAuth } from '@/contexts/AuthContext';
import type { ApiUser } from '@/services/authService';
import moderationService from '@/services/moderationService';
import { UserSearch } from './ListSearch';
import { PagedList } from './PagedList';
import { searchParam, useListQuery } from './useListQuery';
import { usePagedList } from './usePagedList';
import { usePhoneLayout } from './usePhoneLayout';
import { userHandle } from './userHandle';

interface PeopleSectionProps {
  /** Muda depois de uma ação, para a lista carregar de novo. */
  version: number;
  /** Título da lista: recebe o foco depois de uma ação. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  onBan: (user: ApiUser) => void;
}

export function PeopleSection({
  version,
  headingRef,
  onBan,
}: PeopleSectionProps) {
  const { currentUser, can } = useAuth();
  const canBan = can('bans.apply');
  const canAct = canBan || can('bans.request');
  const query = useListQuery();
  const phone = usePhoneLayout();
  const list = usePagedList(
    moderationService.listUsers,
    {
      is_banned: 'false',
      ...searchParam(query.search),
      ...(query.role && { role: query.role }),
    },
    query,
    version,
  );

  function banAction(user: ApiUser) {
    if (!canAct) return null;
    // Dev e Admin são imunes a ban (defense-in-depth no backend), e ninguém
    // pede o próprio banimento.
    if (user.role === 'admin' || user.role === 'dev') return null;
    if (user.id === currentUser?.id) return null;
    if (!canBan && user.ban_requested)
      return (
        <span className="admin__ban-requested">
          <Clock size={14} aria-hidden="true" />
          Banimento solicitado
        </span>
      );
    return (
      <Button
        variant="outline"
        size="sm"
        className="admin__ban-btn"
        onClick={() => onBan(user)}
      >
        {canBan ? 'Banir' : 'Solicitar banimento'}
      </Button>
    );
  }

  const avatar = (user: ApiUser) => (
    <Avatar
      src={user.avatar}
      initial={user.avatar_initial}
      className="admin__avatar admin__avatar--sm"
    />
  );

  const roleBadge = (role: Role) => (
    <span className={`admin__role-badge admin__role-badge--${role}`}>
      <RoleLabel role={role} />
    </span>
  );

  // `role="list"`: sem marcador, o VoiceOver não anuncia a lista.
  const blocks = (users: ApiUser[]) => (
    <ul className="admin__blocks" role="list">
      {users.map((user) => (
        <li key={user.id} className="admin__block">
          {avatar(user)}
          <div className="admin__block-text">
            <p className="admin__user-cell-name">{user.full_name}</p>
            <div className="admin__block-support">
              {roleBadge(user.role)}
              <span>@{user.username}</span>
            </div>
          </div>
          {banAction(user)}
        </li>
      ))}
    </ul>
  );

  const table = (users: ApiUser[]) => (
    <div className="admin__table-wrapper">
      <table className="admin__table">
        <thead>
          <tr>
            <th>Usuário</th>
            <th>Cargo</th>
            <th>Membro desde</th>
            <th>Publicações</th>
            {canAct && <th className="admin__cell-actions">Ações</th>}
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>
                <div className="admin__user-cell">
                  {avatar(user)}
                  <div>
                    <p className="admin__user-cell-name">{user.full_name}</p>
                    <p className="admin__user-cell-email">{userHandle(user)}</p>
                  </div>
                </div>
              </td>
              <td>{roleBadge(user.role)}</td>
              <td className="admin__cell-muted">
                {new Date(user.date_joined).toLocaleDateString('pt-BR')}
              </td>
              <td className="admin__cell-muted">—</td>
              {canAct && (
                <td className="admin__cell-actions">{banAction(user)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="admin__list-controls">
        <UserSearch
          value={query.search}
          onSearch={query.setSearch}
          byEmail={can('users.view_email')}
        />
        <div className="admin__filter">
          <label htmlFor="users-role">Cargo</label>
          <select
            id="users-role"
            value={query.role}
            onChange={(e) => query.setRole(e.target.value)}
          >
            <option value="">Todos</option>
            {(Object.keys(ROLE_META) as Role[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_META[role].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="admin__section" aria-labelledby="users-heading">
        <h2 id="users-heading" ref={headingRef} tabIndex={-1}>
          Usuários ativos
          {list.loaded && (
            <span>{list.loaded.count.toLocaleString('pt-BR')}</span>
          )}
        </h2>

        <PagedList
          list={list}
          onPageChange={query.setPage}
          headingRef={headingRef}
          errorText="Erro ao carregar usuários."
          empty="Nenhum usuário encontrado."
        >
          {phone ? blocks : table}
        </PagedList>
      </section>
    </>
  );
}
