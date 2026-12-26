/** Aba Banimentos (admin e dev): contas banidas e pedidos a decidir. */
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import type { ApiBan, ApiBanRequest } from '@/services/moderationService';
import { TabList, TabPanel } from './Tabs';

export type BansView = 'ativos' | 'solicitacoes';

interface BansSectionProps {
  view: BansView;
  onViewChange: (view: BansView) => void;
  bans: ApiBan[];
  loadingBans: boolean;
  onUnban: (ban: ApiBan) => void;
  requests: ApiBanRequest[];
  /** Total de pedidos pendentes na API, não só os desta página. */
  pendingCount: number;
  loadingRequests: boolean;
  onDecide: (request: ApiBanRequest, action: 'approve' | 'reject') => void;
  submitting: boolean;
}

export function BansSection({
  view,
  onViewChange,
  bans,
  loadingBans,
  onUnban,
  requests,
  pendingCount,
  loadingRequests,
  onDecide,
  submitting,
}: BansSectionProps) {
  return (
    <section className="admin__section" aria-labelledby="bans-heading">
      <h2 id="bans-heading">Banimentos</h2>

      <TabList
        id="bans"
        label="Visão de banimentos"
        selected={view}
        onSelect={onViewChange}
        items={[
          { key: 'ativos', label: 'Usuários banidos', count: bans.length },
          {
            key: 'solicitacoes',
            label: 'Solicitações de banimento',
            count: pendingCount,
          },
        ]}
      />

      <TabPanel id="bans" tab="ativos" active={view === 'ativos'}>
        {loadingBans ? (
          <div className="admin__empty">Carregando…</div>
        ) : bans.length === 0 ? (
          <div className="admin__empty">Nenhum banimento registrado.</div>
        ) : (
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
                      <p className="admin__user-cell-name">
                        {b.user.full_name}
                      </p>
                      <p className="admin__user-cell-email">{b.user.email}</p>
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
      </TabPanel>

      <TabPanel id="bans" tab="solicitacoes" active={view === 'solicitacoes'}>
        {loadingRequests ? (
          <div className="admin__empty">Carregando…</div>
        ) : requests.length === 0 ? (
          <div className="admin__empty">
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
          </div>
        ) : (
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
                      <p className="admin__user-cell-email">{r.target.email}</p>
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
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onDecide(r, 'approve')}
                      disabled={submitting}
                    >
                      Aprovar
                    </Button>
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
      </TabPanel>
    </section>
  );
}
