import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Ban, Plus, Shield, TriangleAlert, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Modal } from '@/components/ui/Modal';
import moderationService, {
  type ApiBan,
  type ApiBanRequest,
} from '@/services/moderationService';
import metricsService, {
  type AdminMetricsResponse,
  type MetricsPeriod,
} from '@/services/metricsService';
import { NotFound } from '@/pages/NotFound';
import { MetricsDashboard } from './MetricsDashboard';
import { AdminHeader } from './AdminHeader';
import { AdminPosts } from './AdminPosts';
import { AdminSidebar } from './AdminSidebar';
import { BansSection } from './BansSection';
import { PeopleSection } from './PeopleSection';
import { RolesPermissions } from './RolesPermissions';
import { TabList, TabPanel } from './Tabs';
import { UserStats } from './UserStats';
import { useUserSummary } from './useUserSummary';
import {
  ADMIN_PATHS,
  canOpen,
  resolveSection,
  type AdminSection,
} from './sections';
import { useAdminMenu } from './useAdminMenu';
import { moveFocus, useFocusMove } from '@/utils/focusMove';
import { useRefusal } from './useRefusal';
import { userHandle } from './userHandle';
import { HeroKpi } from './_metrics/HeroKpi';
import { SmallStat } from './_metrics/SmallStat';
import { ArticleRanking } from './_metrics/ArticleRanking';
import type { ApiUser as ModerationUser } from '@/services/authService';
import { extractApiError } from '@/utils/extractApiError';
import './Admin.css';

type MetricsView = 'simples' | 'dashboard';

const PERIOD_LABELS: { key: MetricsPeriod; label: string }[] = [
  { key: 'day', label: 'Dia' },
  { key: 'week', label: 'Semana' },
  { key: 'month', label: 'Mês' },
  { key: 'year', label: 'Ano' },
];

interface BanModalState {
  open: boolean;
  user: ModerationUser | null;
  reason: string;
  triggerMessage: string;
}

interface UnbanModalState {
  open: boolean;
  ban: ApiBan | null;
}

const USER_TABS = [
  {
    key: 'pessoas' as const,
    label: 'Pessoas',
    to: ADMIN_PATHS.pessoas,
    Icon: Users,
  },
  {
    key: 'permissoes' as const,
    label: 'Papéis e permissões',
    to: ADMIN_PATHS.permissoes,
    Icon: Shield,
  },
  {
    key: 'banimentos' as const,
    label: 'Banimentos',
    to: ADMIN_PATHS.banimentos,
    Icon: Ban,
  },
];

/** Lê a seção no endereço. O painel não remonta ao trocar de seção. */
export function Admin() {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const resolved = resolveSection(pathname, can);

  if (!resolved) return <NotFound />;
  return (
    <>
      {resolved.redirectTo && <Navigate to={resolved.redirectTo} replace />}
      <AdminPanel section={resolved.section} />
    </>
  );
}

function AdminPanel({ section }: { section: AdminSection | null }) {
  const { can, logout } = useAuth();
  const canBan = can('bans.apply');
  const canReview = can('bans.review');
  const seesUsers = can('users.view');
  const noteRefusal = useRefusal();
  const navigate = useNavigate();
  const menu = useAdminMenu(useLocation().key);

  const isMetrics = section === 'metricas';

  // Sobe depois de cada ação: a lista à vista, os cartões e o número de
  // pedidos carregam de novo.
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);

  // Total de pedidos pendentes (`count` da API), em qualquer seção.
  const [pendingCount, setPendingCount] = useState<number>();
  const userSummary = useUserSummary(
    seesUsers && (section === 'pessoas' || section === 'banimentos'),
    version,
  );

  // ── Métricas ──
  const [metricsPeriod, setMetricsPeriod] = useState<MetricsPeriod>('week');
  const [metricsView, setMetricsView] = useState<MetricsView>('simples');
  const [metrics, setMetrics] = useState<AdminMetricsResponse | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);

  const [banModal, setBanModal] = useState<BanModalState>({
    open: false,
    user: null,
    reason: '',
    triggerMessage: '',
  });
  const [unbanModal, setUnbanModal] = useState<UnbanModalState>({
    open: false,
    ban: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState('');

  // ── Foco ──
  const titleRef = useRef<HTMLHeadingElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusOn = useFocusMove();

  // Uma permissão perdida pode fechar a seção aberta. Só quando o foco se
  // perdeu com ela: quem trocou de seção pelo menu continua no link.
  const lastSection = useRef(section);
  useEffect(() => {
    if (lastSection.current === section) return;
    lastSection.current = section;
    if (document.activeElement === document.body) moveFocus(titleRef.current);
  }, [section]);

  // ── Data fetching ────────────────────────────────────────────────────────
  //
  // Cada lista carrega na própria seção (usePagedList). Os effects só chamam
  // setState nas respostas, nunca no corpo (React Compiler), e a flag
  // `cancelled` ignora resposta que chegou tarde.

  // Métricas carrega ao abrir a seção e a cada troca de período.
  useEffect(() => {
    if (!isMetrics) return;
    let cancelled = false;

    metricsService
      .get(metricsPeriod)
      .then((r) => {
        if (!cancelled) setMetrics(r.data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setApiError(
          noteRefusal(err)
            ? extractApiError(err, 'Erro ao carregar métricas.')
            : 'Erro ao carregar métricas.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingMetrics(false);
      });

    return () => {
      cancelled = true;
      // A próxima carga já começa como "carregando".
      setLoadingMetrics(true);
    };
  }, [isMetrics, metricsPeriod, noteRefusal]);

  // O número de pedidos é de quem decide.
  useEffect(() => {
    if (!canReview) return;
    let cancelled = false;

    moderationService
      .listBanRequests({ status: 'pending' })
      .then((r) => {
        if (!cancelled) setPendingCount(r.data.count);
      })
      .catch((err: unknown) => {
        // Recusa aqui não vira aviso: a sessão nova já tira o número da tela.
        if (!cancelled && !noteRefusal(err))
          setApiError('Erro ao carregar o número de solicitações pendentes.');
      });

    return () => {
      cancelled = true;
    };
  }, [canReview, version, noteRefusal]);

  // ── Actions ──────────────────────────────────────────────────────────────

  const closeBanModal = () =>
    setBanModal({ open: false, user: null, reason: '', triggerMessage: '' });
  const closeUnbanModal = () => setUnbanModal({ open: false, ban: null });

  async function confirmBan() {
    if (!banModal.user || !banModal.reason.trim()) return;
    setSubmitting(true);
    setApiError('');
    try {
      if (canBan) {
        await moderationService.ban({
          user_id: banModal.user.id,
          reason: banModal.reason.trim(),
          trigger_message: banModal.triggerMessage.trim(),
        });
      } else {
        // Sem a permissão de banir, só solicita: outra pessoa decide.
        await moderationService.createBanRequest({
          target_id: banModal.user.id,
          reason: banModal.reason.trim(),
          trigger_message: banModal.triggerMessage.trim(),
        });
      }
      closeBanModal();
      refresh();
      focusOn(listHeadingRef);
    } catch (err: unknown) {
      // extractApiError surfa detail global OU primeiro field-error
      // (user_id pra ban direto, target_id pra solicitação, etc.).
      setApiError(
        extractApiError(
          err,
          canBan ? 'Erro ao banir usuário.' : 'Erro ao enviar solicitação.',
        ),
      );
      // Recusado, insistir não adianta: fecha para o motivo aparecer.
      if (noteRefusal(err)) {
        closeBanModal();
        focusOn(noticeRef);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function decideBanRequest(
    req: ApiBanRequest,
    action: 'approve' | 'reject',
  ) {
    setSubmitting(true);
    setApiError('');
    try {
      await moderationService.decideBanRequest(req.id, { action });
      refresh();
      focusOn(listHeadingRef);
    } catch (err: unknown) {
      setApiError(extractApiError(err, 'Erro ao decidir solicitação.'));
      noteRefusal(err);
      focusOn(noticeRef);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmUnban() {
    if (!unbanModal.ban) return;
    setSubmitting(true);
    setApiError('');
    try {
      await moderationService.unban(unbanModal.ban.id);
      closeUnbanModal();
      refresh();
      focusOn(listHeadingRef);
    } catch (err: unknown) {
      setApiError(extractApiError(err, 'Erro ao desbanir usuário.'));
      if (noteRefusal(err)) {
        closeUnbanModal();
        focusOn(noticeRef);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  // ── Render ───────────────────────────────────────────────────────────────

  // Os mesmos cartões em Pessoas e Banimentos.
  const stats = seesUsers && <UserStats {...userSummary} />;

  const userTabs = USER_TABS.filter(({ key }) => canOpen(key, can));
  const userTab = userTabs.find(({ key }) => key === section)?.key;
  const userViews = {
    pessoas: (
      <>
        {stats}
        <PeopleSection
          version={version}
          headingRef={listHeadingRef}
          onBan={(user) =>
            setBanModal({ open: true, user, reason: '', triggerMessage: '' })
          }
        />
      </>
    ),
    permissoes: <RolesPermissions />,
    banimentos: (
      <>
        {stats}
        <BansSection
          bannedCount={userSummary.summary?.banned}
          pendingCount={pendingCount}
          version={version}
          headingRef={listHeadingRef}
          onUnban={(ban) => setUnbanModal({ open: true, ban })}
          onDecide={decideBanRequest}
          submitting={submitting}
        />
      </>
    ),
  };

  return (
    <div className="admin">
      <AdminSidebar
        id="admin-menu"
        section={section}
        pendingCount={canReview ? (pendingCount ?? 0) : 0}
        open={menu.open}
        onClose={menu.closeMenu}
        closeButtonRef={menu.closeButtonRef}
        onLogout={handleLogout}
      />
      {menu.open && (
        <div
          className="admin__scrim"
          onClick={menu.closeMenu}
          aria-hidden="true"
        />
      )}

      {/* ── Main ── (`inert`: com a gaveta aberta, o teclado fica nela) */}
      <main className="admin__main" inert={menu.open}>
        <AdminHeader
          section={section}
          menuId="admin-menu"
          menuOpen={menu.open}
          onOpenMenu={menu.openMenu}
          menuButtonRef={menu.openButtonRef}
          titleRef={titleRef}
          action={
            section === 'publicacoes' &&
            can('articles.create') && (
              <ButtonLink to="/criar-publicacao" size="lg">
                <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
                Nova publicação
              </ButtonLink>
            )
          }
        />

        {apiError && (
          <p
            ref={noticeRef}
            className="admin__api-error"
            role="alert"
            tabIndex={-1}
          >
            {apiError}
          </p>
        )}

        {section === null && (
          <div className="admin__empty" role="status">
            <p className="admin__empty-title">
              Nenhuma seção liberada para o seu cargo
            </p>
            <p>Peça a um administrador para liberar o que você precisa usar.</p>
          </div>
        )}

        {/* ── Usuários ── com uma aba só (a do editor), não há barra de abas. */}
        {userTab && userTabs.length === 1 && userViews[userTab]}
        {userTab && userTabs.length > 1 && (
          <>
            <TabList
              id="users"
              label="Seções de usuários"
              selected={userTab}
              items={userTabs}
            />
            {userTabs.map(({ key }) => (
              <TabPanel key={key} id="users" tab={key} active={userTab === key}>
                {userViews[key]}
              </TabPanel>
            ))}
          </>
        )}

        {/* ── Publicações ── */}
        {section === 'publicacoes' && (
          <AdminPosts
            headingRef={listHeadingRef}
            onNotice={(message) => {
              setApiError(message);
              if (message) focusOn(noticeRef);
            }}
          />
        )}

        {/* ── Métricas ── */}
        {isMetrics && (
          <section className="metrics" aria-labelledby="admin-heading">
            <div className="metrics__topbar">
              <div className="metrics__controls">
                {/* View toggle — Simples (cards) vs Dashboard (charts) */}
                <div
                  className="metrics__view-toggle"
                  role="group"
                  aria-label="Modo de visualização"
                >
                  <button
                    type="button"
                    className={`metrics__view-btn ${metricsView === 'simples' ? 'metrics__view-btn--active' : ''}`}
                    aria-pressed={metricsView === 'simples'}
                    onClick={() => setMetricsView('simples')}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <rect x="1.5" y="1.5" width="6" height="6" rx="1" />
                      <rect x="8.5" y="1.5" width="6" height="6" rx="1" />
                      <rect x="1.5" y="8.5" width="6" height="6" rx="1" />
                      <rect x="8.5" y="8.5" width="6" height="6" rx="1" />
                    </svg>
                    Simples
                  </button>
                  <button
                    type="button"
                    className={`metrics__view-btn ${metricsView === 'dashboard' ? 'metrics__view-btn--active' : ''}`}
                    aria-pressed={metricsView === 'dashboard'}
                    onClick={() => setMetricsView('dashboard')}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <path
                        d="M2 13l3-4 3 2 5-7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle cx="2" cy="13" r="0.8" fill="currentColor" />
                      <circle cx="5" cy="9" r="0.8" fill="currentColor" />
                      <circle cx="8" cy="11" r="0.8" fill="currentColor" />
                      <circle cx="13" cy="4" r="0.8" fill="currentColor" />
                    </svg>
                    Dashboard
                  </button>
                </div>

                {/* Linear/Vercel-style segmented period switcher */}
                <div
                  className="metrics__period"
                  role="group"
                  aria-label="Selecionar período"
                >
                  {PERIOD_LABELS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      className={`metrics__period-btn ${metricsPeriod === key ? 'metrics__period-btn--active' : ''}`}
                      aria-pressed={metricsPeriod === key}
                      onClick={() => setMetricsPeriod(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loadingMetrics && !metrics ? (
              <div className="metrics__skeleton-grid">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="metrics__skeleton-card" />
                ))}
              </div>
            ) : metrics ? (
              <>
                {/* Hero KPIs — sempre no topo dos dois modos de visualização.
                    Padrão `referencias_dashboards` em AGENTS.md (Klipfolio):
                    "agregados monetários/percentuais no topo, detalhamentos
                    gráficos logo abaixo". Cada card exibe valor atual, delta
                    vs. período anterior idêntico e contexto em uma linha. */}
                <h2 className="metrics__section-eyebrow">
                  Visão geral · {periodLabel(metrics.period).toLowerCase()}
                </h2>

                <div className="metrics__hero-grid">
                  <HeroKpi
                    label="Assinantes (newsletter)"
                    value={metrics.totals.subscribers}
                    delta={
                      metrics.period_stats.new_subscribers -
                      metrics.previous_period_stats.new_subscribers
                    }
                    deltaSuffix="vs. período anterior"
                  />
                  <HeroKpi
                    label="Visualizações"
                    value={metrics.totals.views}
                    delta={null}
                    deltaSuffix="total acumulado"
                  />
                  <HeroKpi
                    label="Usuários ativos"
                    value={metrics.period_stats.active_users}
                    delta={
                      metrics.period_stats.active_users -
                      metrics.previous_period_stats.active_users
                    }
                    deltaSuffix="comentaram ou curtiram"
                  />
                  <HeroKpi
                    label="Engajamento"
                    value={
                      metrics.period_stats.new_comments +
                      metrics.period_stats.new_likes
                    }
                    delta={
                      metrics.period_stats.new_comments +
                      metrics.period_stats.new_likes -
                      (metrics.previous_period_stats.new_comments +
                        metrics.previous_period_stats.new_likes)
                    }
                    deltaSuffix="comentários + curtidas"
                  />
                </div>

                {metricsView === 'dashboard' ? (
                  <>
                    <h2 className="metrics__section-eyebrow">
                      Atividade e composição
                    </h2>
                    <MetricsDashboard metrics={metrics} />
                  </>
                ) : (
                  <>
                    {/* Secondary grid — context numbers, lifetime + period mix */}
                    <h2 className="metrics__section-eyebrow">Detalhes</h2>
                    <div className="metrics__secondary-grid">
                      <SmallStat
                        label="Usuários cadastrados (total)"
                        value={metrics.totals.users}
                      />
                      <SmallStat
                        label="Publicações (total)"
                        value={metrics.totals.articles}
                      />
                      <SmallStat
                        label="Comentários (total)"
                        value={metrics.totals.comments}
                      />
                      <SmallStat
                        label="Curtidas (total)"
                        value={metrics.totals.likes}
                      />
                      <SmallStat
                        label="Novos usuários no período"
                        value={metrics.period_stats.new_users}
                      />
                      <SmallStat
                        label="Novas publicações no período"
                        value={metrics.period_stats.new_articles}
                      />
                    </div>

                    {/* Per-article ranking with inline bar chart (Plausible/Posthog) */}
                    <h2 className="metrics__section-eyebrow">
                      Publicações por performance
                    </h2>
                    {metrics.per_article.length === 0 ? (
                      <div className="metrics__empty">
                        <p className="metrics__empty-title">
                          Sem publicações ainda
                        </p>
                        <p className="metrics__empty-hint">
                          Crie sua primeira publicação para começar a coletar
                          métricas.
                        </p>
                      </div>
                    ) : (
                      <ArticleRanking articles={metrics.per_article} />
                    )}
                  </>
                )}
              </>
            ) : (
              <div className="metrics__empty">Sem dados disponíveis.</div>
            )}
          </section>
        )}
      </main>

      {/* ── Modal: Banir ── */}
      <Modal
        open={banModal.open}
        onClose={closeBanModal}
        title={`${canBan ? 'Banir' : 'Solicitar banimento de'} ${banModal.user?.full_name ?? ''}`}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeBanModal}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={confirmBan}
              disabled={!banModal.reason.trim() || submitting}
              className="admin__confirm-ban"
            >
              {submitting
                ? 'Processando…'
                : canBan
                  ? 'Confirmar banimento'
                  : 'Enviar solicitação'}
            </Button>
          </>
        }
      >
        <div className="admin__ban-modal-body">
          <div className="admin__ban-modal-user">
            <Avatar
              src={banModal.user?.avatar ?? null}
              initial={banModal.user?.avatar_initial ?? ''}
              className="admin__avatar"
            />
            <div>
              <p className="admin__user-cell-name">
                {banModal.user?.full_name}
              </p>
              <p className="admin__user-cell-email">
                {banModal.user && userHandle(banModal.user)}
              </p>
            </div>
          </div>

          <div className="input-field">
            <label htmlFor="ban-reason" className="input-label">
              Motivo do banimento <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="ban-reason"
              className="admin__ban-reason"
              placeholder="Descreva o motivo detalhadamente…"
              value={banModal.reason}
              onChange={(e) =>
                setBanModal((s) => ({ ...s, reason: e.target.value }))
              }
              rows={3}
              required
            />
          </div>

          <div className="input-field">
            <label htmlFor="ban-trigger" className="input-label">
              Mensagem que originou o banimento
              <span className="admin__label-optional"> (opcional)</span>
            </label>
            <textarea
              id="ban-trigger"
              className="admin__ban-reason admin__ban-trigger"
              placeholder="Cole aqui o comentário ou conteúdo ofensivo…"
              value={banModal.triggerMessage}
              onChange={(e) =>
                setBanModal((s) => ({ ...s, triggerMessage: e.target.value }))
              }
              rows={3}
            />
          </div>

          <p className="admin__ban-warning">
            <TriangleAlert size={16} />O usuário perderá acesso imediato à
            plataforma. Esta ação pode ser revertida a qualquer momento.
          </p>
        </div>
      </Modal>

      {/* ── Modal: Desbanir ── */}
      <Modal
        open={unbanModal.open}
        onClose={closeUnbanModal}
        title="Confirmar desbanimento"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeUnbanModal}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={confirmUnban}
              disabled={submitting}
            >
              {submitting ? 'Processando…' : 'Desbanir usuário'}
            </Button>
          </>
        }
      >
        <div className="admin__ban-modal-body">
          <div className="admin__ban-modal-user">
            <Avatar
              src={unbanModal.ban?.user.avatar ?? null}
              initial={unbanModal.ban?.user.avatar_initial ?? ''}
              className="admin__avatar admin__avatar--banned"
            />
            <div>
              <p className="admin__user-cell-name">
                {unbanModal.ban?.user.full_name}
              </p>
              <p className="admin__user-cell-email">
                {unbanModal.ban && userHandle(unbanModal.ban.user)}
              </p>
            </div>
          </div>
          <p className="admin__unban-info">
            O usuário voltará a ter acesso completo à plataforma após o
            desbanimento.
          </p>
        </div>
      </Modal>
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

function periodLabel(p: MetricsPeriod): string {
  switch (p) {
    case 'day':
      return 'Últimas 24h';
    case 'week':
      return 'Últimos 7 dias';
    case 'month':
      return 'Últimos 30 dias';
    case 'year':
      return 'Últimos 365 dias';
  }
}

// Sub-componentes de métricas movidos para Admin/_metrics/ (E4):
//   - HeroKpi.tsx
//   - SmallStat.tsx
//   - ArticleRanking.tsx
//   - formatNumber.ts (compartilhado)
