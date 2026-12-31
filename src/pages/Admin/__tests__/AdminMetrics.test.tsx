/** Métricas no Painel: os títulos da tela, na ordem, e o período escolhido. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import metricsService, {
  type AdminMetricsPeriod,
  type AdminMetricsResponse,
  type MetricsPeriod,
} from '@/services/metricsService';
import moderationService from '@/services/moderationService';
import { mockAuth, page, renderAdmin } from './helpers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: { listBanRequests: vi.fn() },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));

const STATS: AdminMetricsPeriod = {
  new_users: 3,
  new_subscribers: 4,
  new_articles: 1,
  new_comments: 6,
  new_likes: 15,
  active_users: 5,
};

const answer = (period: MetricsPeriod): AdminMetricsResponse => ({
  period,
  since: '2026-12-24T15:00:00Z',
  now: '2026-12-31T15:00:00Z',
  totals: {
    users: 1234,
    subscribers: 6,
    articles: 5,
    views: 1500,
    comments: 6,
    likes: 15,
  },
  period_stats: STATS,
  previous_period_stats: { ...STATS, new_subscribers: 1, active_users: 7 },
  per_article: [
    {
      slug: 'a',
      title: 'Matéria A',
      view_count: 1200,
      comment_count: 4,
      like_count: 9,
      published_at: '2026-12-25T15:00:00Z',
      engagement_rate: 0.01,
    },
  ],
  time_series: {
    labels: ['24/12', '25/12'],
    comments: [1, 5],
    likes: [4, 11],
    subscribers: [0, 4],
    users: [0, 3],
    articles: [0, 1],
  },
  category_breakdown: [{ slug: 'moda', name: 'Moda', count: 5 }],
});

const titles = () =>
  screen
    .getAllByRole('heading')
    .map((h) => `${h.tagName.toLowerCase()} ${h.textContent}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(moderationService.listBanRequests).mockReturnValue(page([]));
  vi.mocked(metricsService.get).mockImplementation(
    (period = 'week') => Promise.resolve({ data: answer(period) }) as never,
  );
});

describe('Métricas — títulos da tela', () => {
  it('Simples: cada parte tem um título de nível 2', async () => {
    mockAuth('admin');
    renderAdmin('/admin/metricas');
    await screen.findByText('Matéria A');
    expect(titles()).toEqual([
      'h1 Métricas',
      'h2 Visão geral · últimos 7 dias',
      'h2 Detalhes',
      'h2 Publicações por performance',
    ]);
  });

  it('Dashboard: os gráficos ficam abaixo de "Atividade e composição"', async () => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin('/admin/metricas');
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await screen.findByRole('heading', { name: 'Editorias' });
    expect(titles()).toEqual([
      'h1 Métricas',
      'h2 Visão geral · últimos 7 dias',
      'h2 Atividade e composição',
      'h3 Atividade por dia',
      'h3 Editorias',
      'h3 Novos assinantes',
      'h3 Top publicações',
    ]);
  });
});

describe('Métricas — o período escolhido', () => {
  it.each([
    ['Dia', 'Visão geral · últimas 24h', 'Atividade por hora'],
    ['Mês', 'Visão geral · últimos 30 dias', 'Atividade por dia'],
    ['Ano', 'Visão geral · últimos 365 dias', 'Atividade por mês'],
  ])('%s: o rótulo e o gráfico seguem', async (button, overview, activity) => {
    const user = userEvent.setup();
    mockAuth('admin');
    renderAdmin('/admin/metricas');
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(titles()).toContain(`h2 ${overview}`));
    expect(titles()).toContain(`h3 ${activity}`);
  });

  it('a variação tem seta e sinal, além da cor', async () => {
    mockAuth('admin');
    renderAdmin('/admin/metricas');
    expect(await screen.findByText('+3')).toHaveTextContent('▲+3');
    expect(screen.getByText('-2')).toHaveTextContent('▼-2');
  });
});
