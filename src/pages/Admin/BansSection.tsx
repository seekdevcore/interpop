/**
 * Aba Banimentos: contas banidas (`bans.apply`) e pedidos a decidir
 * (`bans.review`). Quem tem só uma das duas vê só a parte dela, sem abas.
 */
import type { RefObject } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import moderationService, {
  type ApiBan,
  type ApiBanRequest,
} from '@/services/moderationService';
import { ListSearch } from './ListSearch';
import { PagedList } from './PagedList';
import { TabList, TabPanel } from './Tabs';
import { searchParam, useListQuery, type ListQuery } from './useListQuery';
import { usePagedList } from './usePagedList';
import { userHandle } from './userHandle';

interface BansSectionProps {
  /** Totais na API, sem a busca; `undefined` até chegarem. */
  bannedCount?: number;
  pendingCount?: number;
  /** Muda depois de uma ação, para a lista carregar de novo. */
  version: number;
  /** Título da lista: recebe o foco depois de uma ação. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  onUnban: (ban: ApiBan) => void;
  onDecide: (request: ApiBanRequest, action: 'approve' | 'reject') => void;
  submitting: boolean;
}

export function BansSection({
  bannedCount,
  pendingCount,
  version,
  headingRef,
  onUnban,
  onDecide,
  submitting,
}: BansSectionProps) {
  const { can } = useAuth();
  const query = useListQuery();
  const view = query.showRequests ? 'solicitacoes' : 'ativos';
  const shared = { query, version, headingRef };

  const banned = <BannedList {...shared} onUnban={onUnban} />;
  const requests = (
    <RequestList {...shared} onDecide={onDecide} submitting={submitting} />
  );
  const both = can('bans.apply') && can('bans.review');

  return (
    <>
      <ListSearch
        value={query.search}
        onSearch={query.setSearch}
        byEmail={can('users.view_email')}
      />

      <section className="admin__section" aria-labelledby="bans-heading">
        <h2 id="bans-heading" ref={headingRef} tabIndex={-1}>
          Banimentos
        </h2>

        {both ? (
          <>
            <TabList
              id="bans"
              label="Visão de banimentos"
              selected={view}
              onSelect={(key) => query.setShowRequests(key === 'solicitacoes')}
              items={[
                {
                  key: 'ativos',
                  label: 'Usuários banidos',
                  count: bannedCount,
                },
                {
                  key: 'solicitacoes',
                  label: 'Solicitações de banimento',
                  count: pendingCount,
                },
              ]}
            />
            <TabPanel id="bans" tab="ativos" active={view === 'ativos'}>
              {banned}
            </TabPanel>
            <TabPanel
              id="bans"
              tab="solicitacoes"
              active={view === 'solicitacoes'}
            >
              {requests}
            </TabPanel>
          </>
        ) : can('bans.apply') ? (
          banned
        ) : (
          requests
        )}
      </section>
    </>
  );
}

interface ListProps extends Pick<BansSectionProps, 'version' | 'headingRef'> {
  query: ListQuery;
}

function BannedList({
  query,
  version,
  headingRef,
  onUnban,
}: ListProps & Pick<BansSectionProps, 'onUnban'>) {
  const list = usePagedList(
    moderationService.listBans,
    searchParam(query.search),
    query,
    version,
  );
  return (
    <PagedList
      list={list}
      onPageChange={query.setPage}
      headingRef={headingRef}
      errorText="Erro ao carregar banimentos."
      empty={
        query.search
          ? 'Nenhum banimento encontrado para a busca.'
          : 'Nenhum banimento registrado.'
      }
    >
      {(bans) => (
        <div className="admin__bans-list">
          {bans.map((b) => (
            <div key={b.id} className="admin__ban-card">
              <div className="admin__ban-card-header">
                <div className="admin__user-cell">
                  <Avatar
                    src={b.user.avatar}
                    initial={b.user.avatar_initial}
                    className="admin__avatar admin__avatar--sm admin__avatar--banned"
                  />
                  <div>
                    <p className="admin__user-cell-name">{b.user.full_name}</p>
                    <p className="admin__user-cell-email">
                      {userHandle(b.user)}
                    </p>
                  </div>
                </div>
                <div className="admin__ban-card-meta">
                  <p className="admin__cell-muted admin__cell-nowrap">
                    Banido em {new Date(b.created_at).toLocaleString('pt-BR')}
                  </p>
                  <p className="admin__cell-muted">
                    por <strong>{b.banned_by.full_name}</strong>
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="admin__unban-btn"
                  onClick={() => onUnban(b)}
                >
                  Desbanir
                </Button>
              </div>

              <div className="admin__ban-card-body">
                <p className="admin__ban-label">Motivo do banimento</p>
                <p className="admin__reason">{b.reason}</p>

                {b.trigger_message && (
                  <div className="admin__trigger-message" role="note">
                    <p className="admin__trigger-message-label">
                      <svg
                        viewBox="0 0 16 16"
                        fill="currentColor"
                        width="14"
                        height="14"
                        aria-hidden="true"
                      >
                        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM7.5 4.5a.5.5 0 1 1 1 0v3a.5.5 0 0 1-1 0v-3zm.5 6a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5z" />
                      </svg>
                      Mensagem que originou o banimento
                    </p>
                    <blockquote className="admin__trigger-message-text">
                      {b.trigger_message}
                    </blockquote>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PagedList>
  );
}

function RequestList({
  query,
  version,
  headingRef,
  onDecide,
  submitting,
}: ListProps & Pick<BansSectionProps, 'onDecide' | 'submitting'>) {
  const { currentUser, can } = useAuth();
  const list = usePagedList(
    moderationService.listBanRequests,
    { status: 'pending', ...searchParam(query.search) },
    query,
    version,
  );
  return (
    <PagedList
      list={list}
      onPageChange={query.setPage}
      headingRef={headingRef}
      errorText="Erro ao carregar solicitações de banimento."
      empty={
        query.search ? (
          'Nenhuma solicitação encontrada para a busca.'
        ) : (
          <>
            <p style={{ fontWeight: 600, marginBottom: 'var(--sp-2)' }}>
              Nenhuma solicitação pendente
            </p>
            <p
              style={{
                fontSize: 'var(--text-sm)',
                color: 'var(--clr-muted)',
              }}
            >
              Editores podem solicitar banimentos de usuários — aparecem aqui
              para sua aprovação.
            </p>
          </>
        )
      }
    >
      {(requests) => (
        <div className="admin__bans-list">
          {requests.map((r) => (
            <div key={r.id} className="admin__ban-card">
              <div className="admin__ban-card-header">
                <div className="admin__user-cell">
                  <Avatar
                    src={r.target.avatar}
                    initial={r.target.avatar_initial}
                    className="admin__avatar admin__avatar--sm"
                  />
                  <div>
                    <p className="admin__user-cell-name">
                      {r.target.full_name}
                    </p>
                    <p className="admin__user-cell-email">
                      {userHandle(r.target)}
                    </p>
                  </div>
                </div>
                <div className="admin__ban-card-meta">
                  <p className="admin__cell-muted admin__cell-nowrap">
                    Solicitada em{' '}
                    {new Date(r.created_at).toLocaleString('pt-BR')}
                  </p>
                  <p className="admin__cell-muted">
                    por <strong>{r.requested_by?.full_name ?? '—'}</strong>
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                  {/* Quem não bane não aprova o pedido que fez (ADR-054). */}
                  {(can('bans.apply') ||
                    r.requested_by?.id !== currentUser?.id) && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onDecide(r, 'approve')}
                      disabled={submitting}
                    >
                      Aprovar
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onDecide(r, 'reject')}
                    disabled={submitting}
                  >
                    Rejeitar
                  </Button>
                </div>
              </div>

              <div className="admin__ban-card-body">
                <p className="admin__ban-label">Motivo da solicitação</p>
                <p className="admin__reason">{r.reason}</p>

                {r.trigger_message && (
                  <div className="admin__trigger-message" role="note">
                    <p className="admin__trigger-message-label">
                      <svg
                        viewBox="0 0 16 16"
                        fill="currentColor"
                        width="14"
                        height="14"
                        aria-hidden="true"
                      >
                        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM7.5 4.5a.5.5 0 1 1 1 0v3a.5.5 0 0 1-1 0v-3zm.5 6a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5z" />
                      </svg>
                      Mensagem que originou
                    </p>
                    <blockquote className="admin__trigger-message-text">
                      {r.trigger_message}
                    </blockquote>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PagedList>
  );
}
