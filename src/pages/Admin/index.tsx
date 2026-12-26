import { useState, useEffect, useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Ban,
  Plus,
  Shield,
  TriangleAlert,
  UserCheck,
  Users,
} from 'lucide-react';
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
import { BansSection, type BansView } from './BansSection';
import { PeopleSection } from './PeopleSection';
import { RolesPermissions } from './RolesPermissions';
import { TabList, TabPanel } from './Tabs';
import { ADMIN_PATHS, resolveSection, type AdminSection } from './sections';
import { useAdminMenu } from './useAdminMenu';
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
    key: 'pessoas' as AdminSection,
    label: 'Pessoas',
    to: ADMIN_PATHS.pessoas,
    Icon: Users,
  },
  {
    key: 'permissoes' as AdminSection,
    label: 'Papéis e permissões',
    to: ADMIN_PATHS.permissoes,
    Icon: Shield,
  },
  {
    key: 'banimentos' as AdminSection,
    label: 'Banimentos',
    to: ADMIN_PATHS.banimentos,
    Icon: Ban,
  },
];

/** Lê a seção no endereço. O painel não remonta ao trocar de seção. */
export function Admin() {
  const { isAdmin } = useAuth();
  const { pathname } = useLocation();
  const resolved = resolveSection(pathname, isAdmin);

  if (!resolved) return <NotFound />;
  return (
    <>
      {resolved.redirectTo && <Navigate to={resolved.redirectTo} replace />}
      <AdminPanel section={resolved.section} />
    </>
  );
}

function AdminPanel({ section }: { section: AdminSection }) {
  // `isAdmin` vem do AuthContext e já trata dev como admin++ (dono/criador).
  // NÃO recomputar localmente — antes recomputava só `role === 'admin'` e o
  // dev perdia tab Métricas, ações de ban etc.
  const { currentUser, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const menu = useAdminMenu(useLocation().key);

  const isMetrics = section === 'metricas';
  const isUsers = !isMetrics && section !== 'publicacoes';

  const [search, setSearch] = useState('');

  const [users, setUsers] = useState<ModerationUser[]>([]);
  const [bans, setBans] = useState<ApiBan[]>([]);
  const [banRequests, setBanRequests] = useState<ApiBanRequest[]>([]);
  // Total de pedidos pendentes (`count` da API): a lista traz só uma página.
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingBans, setLoadingBans] = useState(true);
  const [loadingBanReqs, setLoadingBanReqs] = useState(true);

  const [bansView, setBansView] = useState<BansView>('ativos');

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

  // ── Data fetching ────────────────────────────────────────────────────────
  //
  // Pattern: setState dentro de useEffect dispara cascading renders
  // (eslint-plugin-react-hooks v7 / React Compiler). Por isso:
  //
  //   1. O fetch inicial (montagem) NÃO chama setLoadingX(true) — o useState
  //      já é inicializado em `true`. Apenas o `.finally` flipa para `false`.
  //   2. Os fetchers reusáveis (fetchUsers, fetchBans, fetchBanRequests) são
  //      chamados de event handlers / callbacks de mutação, nunca de effects.
  //   3. A flag `cancelled` evita setState após desmontagem.

  const fetchUsers = useCallback(() => {
    setLoadingUsers(true);
    moderationService
      .listUsers()
      .then((r) => setUsers(r.data.results))
      .catch(() => setApiError('Erro ao carregar usuários.'))
      .finally(() => setLoadingUsers(false));
  }, []);

  const fetchBans = useCallback(() => {
    setLoadingBans(true);
    moderationService
      .listBans()
      .then((r) => setBans(r.data.results))
      .catch(() => setApiError('Erro ao carregar banimentos.'))
      .finally(() => setLoadingBans(false));
  }, []);

  const fetchBanRequests = useCallback(() => {
    setLoadingBanReqs(true);
    moderationService
      .listBanRequests({ status: 'pending' })
      .then((r) => {
        setBanRequests(r.data.results);
        setPendingCount(r.data.count);
      })
      .catch(() => setApiError('Erro ao carregar solicitações de banimento.'))
      .finally(() => setLoadingBanReqs(false));
  }, []);

  // Métricas carrega ao abrir a seção e a cada troca de período.
  useEffect(() => {
    if (!isMetrics) return;
    let cancelled = false;

    metricsService
      .get(metricsPeriod)
      .then((r) => {
        if (!cancelled) setMetrics(r.data);
      })
      .catch(() => {
        if (!cancelled) setApiError('Erro ao carregar métricas.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMetrics(false);
      });

    return () => {
      cancelled = true;
      // A próxima carga já começa como "carregando".
      setLoadingMetrics(true);
    };
  }, [isMetrics, metricsPeriod]);

  // Mount-only initial fetch. Não chama fetchUsers/fetchBans para evitar o
  // setLoadingX(true) síncrono dentro do effect — o estado inicial já é true.
  useEffect(() => {
    let cancelled = false;

    moderationService
      .listUsers()
      .then((r) => {
        if (!cancelled) setUsers(r.data.results);
      })
      .catch(() => {
        if (!cancelled) setApiError('Erro ao carregar usuários.');
      })
      .finally(() => {
        if (!cancelled) setLoadingUsers(false);
      });

    // Banidos e pedidos são da aba Banimentos, que o editor não tem.
    if (isAdmin) {
      moderationService
        .listBans()
        .then((r) => {
          if (!cancelled) setBans(r.data.results);
        })
        .catch(() => {
          if (!cancelled) setApiError('Erro ao carregar banimentos.');
        })
        .finally(() => {
          if (!cancelled) setLoadingBans(false);
        });

      moderationService
        .listBanRequests({ status: 'pending' })
        .then((r) => {
          if (cancelled) return;
          setBanRequests(r.data.results);
          setPendingCount(r.data.count);
        })
        .catch(() => {
          if (!cancelled) setApiError('Erro ao carregar solicitações.');
        })
        .finally(() => {
          if (!cancelled) setLoadingBanReqs(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // ── Derived state ────────────────────────────────────────────────────────

  const bannedIds = new Set(bans.map((b) => b.user.id));
  const activeUsers = users.filter((u) => !bannedIds.has(u.id) && !u.is_banned);

  const filteredUsers = activeUsers.filter((u) =>
    `${u.full_name} @${u.username} ${u.email ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const filteredBans = bans.filter((b) =>
    `${b.user.full_name} ${b.user.email ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const stats = [
    { label: 'Total de usuários', value: users.length, Icon: Users },
    { label: 'Usuários ativos', value: activeUsers.length, Icon: UserCheck },
    { label: 'Banidos', value: bans.length, Icon: Ban, highlight: true },
    // Dev + Admin contam juntos no card "Staff" (hierarquia interna), mas o selo
    // na coluna CARGO diferencia (Dev vs Admin).
    {
      label: 'Staff (Dev + Admin)',
      value: users.filter((u) => u.role === 'admin' || u.role === 'dev').length,
      Icon: Shield,
    },
  ];

  // ── Actions ──────────────────────────────────────────────────────────────

  async function confirmBan() {
    if (!banModal.user || !banModal.reason.trim()) return;
    setSubmitting(true);
    setApiError('');
    try {
      if (isAdmin) {
        // Admin bana direto
        await moderationService.ban({
          user_id: banModal.user.id,
          reason: banModal.reason.trim(),
          trigger_message: banModal.triggerMessage.trim(),
        });
        fetchBans();
      } else {
        // Redator: só consegue solicitar (admin aprova depois)
        await moderationService.createBanRequest({
          target_id: banModal.user.id,
          reason: banModal.reason.trim(),
          trigger_message: banModal.triggerMessage.trim(),
        });
      }
      setBanModal({ open: false, user: null, reason: '', triggerMessage: '' });
      fetchUsers();
    } catch (err: unknown) {
      // extractApiError surfa detail global OU primeiro field-error
      // (user_id pra ban direto, target_id pra solicitação, etc.).
      setApiError(
        extractApiError(
          err,
          isAdmin ? 'Erro ao banir usuário.' : 'Erro ao enviar solicitação.',
        ),
      );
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
      fetchBanRequests();
      if (action === 'approve') {
        fetchUsers();
        fetchBans();
      }
    } catch {
      setApiError('Erro ao decidir solicitação.');
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmUnban() {
    if (!unbanModal.ban) return;
    setSubmitting(true);
    try {
      await moderationService.unban(unbanModal.ban.id);
      setUnbanModal({ open: false, ban: null });
      fetchUsers();
      fetchBans();
    } catch {
      setApiError('Erro ao desbanir usuário.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  // ── Render ───────────────────────────────────────────────────────────────

  // Cartões e busca: iguais em Pessoas e Banimentos.
  const overview = (
    <>
      <div className="admin__stats">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`admin__stat-card ${s.highlight ? 'admin__stat-card--danger' : ''}`}
          >
            <span className="admin__stat-icon">
              <s.Icon size={20} />
            </span>
            {/* dl/dt/dd: par rótulo→valor é semanticamente uma definição,
                    e o WAVE não marca dt/dd como "possible heading" (que era o
                    alerta nos números grandes). column-reverse mantém o valor no topo. */}
            <dl className="admin__stat-text">
              <dt className="admin__stat-label">{s.label}</dt>
              <dd className="admin__stat-value">{s.value}</dd>
            </dl>
          </div>
        ))}
      </div>
      <div className="admin__search">
        <svg
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          width="16"
          height="16"
        >
          <circle
            cx="8.5"
            cy="8.5"
            r="5.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M13 13l3 3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <input
          type="search"
          placeholder={
            isAdmin ? 'Buscar por nome ou e-mail...' : 'Buscar por nome ou @...'
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Buscar usuário"
        />
      </div>
    </>
  );

  const people = (
    <>
      {overview}
      <PeopleSection
        users={filteredUsers}
        loading={loadingUsers}
        isAdmin={isAdmin}
        onBan={(user) =>
          setBanModal({ open: true, user, reason: '', triggerMessage: '' })
        }
      />
    </>
  );

  return (
    <div className="admin">
      <AdminSidebar
        id="admin-menu"
        section={section}
        isAdmin={isAdmin}
        currentUser={currentUser}
        pendingCount={pendingCount}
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
          action={
            section === 'publicacoes' && (
              <ButtonLink to="/criar-publicacao" size="lg">
                <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
                Nova publicação
              </ButtonLink>
            )
          }
        />

        {apiError && (
          <p className="admin__api-error" role="alert">
            {apiError}
          </p>
        )}

        {/* ── Usuários ── o editor só tem Pessoas, então não há abas. */}
        {isUsers && !isAdmin && people}
        {isUsers && isAdmin && (
          <>
            <TabList
              id="users"
              label="Seções de usuários"
              selected={section}
              items={USER_TABS}
            />
            <TabPanel id="users" tab="pessoas" active={section === 'pessoas'}>
              {people}
            </TabPanel>
            <TabPanel
              id="users"
              tab="permissoes"
              active={section === 'permissoes'}
            >
              <RolesPermissions />
            </TabPanel>
            <TabPanel
              id="users"
              tab="banimentos"
              active={section === 'banimentos'}
            >
              {overview}
              <BansSection
                view={bansView}
                onViewChange={setBansView}
                bans={filteredBans}
                loadingBans={loadingBans}
                onUnban={(ban) => setUnbanModal({ open: true, ban })}
                requests={banRequests}
                pendingCount={pendingCount}
                loadingRequests={loadingBanReqs}
                onDecide={decideBanRequest}
                submitting={submitting}
              />
            </TabPanel>
          </>
        )}

        {/* ── Publicações ── */}
        {section === 'publicacoes' && (
          <AdminPosts currentUser={currentUser} isAdmin={isAdmin} />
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
                <p className="metrics__section-eyebrow">
                  Visão geral · {periodLabel(metrics.period).toLowerCase()}
                </p>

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
                    <p className="metrics__section-eyebrow">
                      Atividade e composição
                    </p>
                    <MetricsDashboard metrics={metrics} />
                  </>
                ) : (
                  <>
                    {/* Secondary grid — context numbers, lifetime + period mix */}
                    <p className="metrics__section-eyebrow">Detalhes</p>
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
                    <p className="metrics__section-eyebrow">
                      Publicações por performance
                    </p>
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
        onClose={() =>
          setBanModal({
            open: false,
            user: null,
            reason: '',
            triggerMessage: '',
          })
        }
        title={`${isAdmin ? 'Banir' : 'Solicitar banimento de'} ${banModal.user?.full_name ?? ''}`}
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() =>
                setBanModal({
                  open: false,
                  user: null,
                  reason: '',
                  triggerMessage: '',
                })
              }
            >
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
                : isAdmin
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
        onClose={() => setUnbanModal({ open: false, ban: null })}
        title="Confirmar desbanimento"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setUnbanModal({ open: false, ban: null })}
            >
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
                {unbanModal.ban?.user.email}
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
