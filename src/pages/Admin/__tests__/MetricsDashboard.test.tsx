/**
 * Gráficos de Métricas, desenhados pelo recharts de verdade.
 *
 * O jsdom não calcula tamanho, e sem tamanho o recharts não desenha nada.
 * Aqui só o contêiner do gráfico recebe uma medida; o resto (eixos, áreas,
 * rosca) é o que a biblioteca produz com os dados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type {
  AdminMetricsPeriod,
  AdminMetricsResponse,
} from '@/services/metricsService';
import { MetricsDashboard } from '../MetricsDashboard';

const PERIOD: AdminMetricsPeriod = {
  new_users: 0,
  new_subscribers: 0,
  new_articles: 0,
  new_comments: 0,
  new_likes: 0,
  active_users: 0,
};

const METRICS: AdminMetricsResponse = {
  period: 'week',
  since: '2026-12-24T00:00:00Z',
  now: '2026-12-31T00:00:00Z',
  totals: {
    users: 9,
    subscribers: 6,
    articles: 5,
    views: 1500,
    comments: 6,
    likes: 15,
  },
  period_stats: PERIOD,
  previous_period_stats: PERIOD,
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
    {
      slug: 'b',
      title: 'Matéria B',
      view_count: 300,
      comment_count: 2,
      like_count: 6,
      published_at: null,
      engagement_rate: 0.02,
    },
  ],
  time_series: {
    labels: ['Seg', 'Ter', 'Qua'],
    comments: [1, 2, 3],
    likes: [4, 0, 11],
    subscribers: [0, 5, 1],
    users: [0, 0, 0],
    articles: [0, 0, 0],
  },
  category_breakdown: [
    { slug: 'música', name: 'Música', count: 3 },
    { slug: 'moda', name: 'Moda', count: 2 },
    { slug: 'cinema', name: 'Cinema', count: 0 },
  ],
};

const EMPTY: AdminMetricsResponse = {
  ...METRICS,
  per_article: [],
  time_series: {
    labels: [],
    comments: [],
    likes: [],
    subscribers: [],
    users: [],
    articles: [],
  },
  category_breakdown: METRICS.category_breakdown.map((c) => ({
    ...c,
    count: 0,
  })),
};

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const measure = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return this.classList.contains('recharts-responsive-container')
        ? new DOMRect(0, 0, 600, 240)
        : measure.call(this);
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const chart = (name: RegExp) => screen.getByRole('img', { name });
const shapes = (root: HTMLElement, selector: string) => [
  ...root.querySelectorAll<SVGPathElement>(selector),
];

/** Largura de um algarismo no eixo: fonte de 12 px. */
const DIGIT_WIDTH = 7;

/** O recharts mede os rótulos do eixo no DOM, e o jsdom responde zero. */
function measureAxisLabels() {
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: SVGElement) {
      const width = (this.textContent ?? '').length * DIGIT_WIDTH;
      return new DOMRect(0, 0, width, 12);
    },
  );
}

/** Um traço desenhado: tem caminho, e nenhuma conta deu NaN. */
function expectDrawn(paths: SVGPathElement[]) {
  for (const path of paths) {
    expect(path.getAttribute('d')).toMatch(/^M/);
    expect(path.getAttribute('d')).not.toContain('NaN');
  }
}

describe('MetricsDashboard — com dados', () => {
  it('atividade: duas áreas, um rótulo por dia e o resumo falado', () => {
    render(<MetricsDashboard metrics={METRICS} />);
    const activity = chart(/6 comentários e 15 curtidas ao longo de 3 pontos/);

    const areas = shapes(activity, '.recharts-area-area');
    expect(areas).toHaveLength(2);
    expectDrawn(areas);
    expect(areas.map((a) => a.getAttribute('fill'))).toEqual([
      'url(#gradComments)',
      'url(#gradLikes)',
    ]);
    for (const day of METRICS.time_series.labels) {
      expect(within(activity).getByText(day)).toBeInTheDocument();
    }
  });

  it('assinantes: uma área, com o total do período', () => {
    render(<MetricsDashboard metrics={METRICS} />);
    const subscribers = chart(/6 no total ao longo de 3 pontos/);

    const areas = shapes(subscribers, '.recharts-area-area');
    expect(areas).toHaveLength(1);
    expectDrawn(areas);
  });

  it('editorias: uma fatia por categoria com matéria, na cor dela', () => {
    render(<MetricsDashboard metrics={METRICS} />);
    const donut = chart(/5 publicações .* 2 editorias: Música 3, Moda 2/);

    const slices = shapes(donut, '.recharts-pie-sector path');
    expect(slices).toHaveLength(2);
    expectDrawn(slices);
    expect(slices.map((s) => s.getAttribute('fill'))).toEqual([
      '#5E4F3B',
      '#A8554C',
    ]);
    expect(screen.queryByText('Cinema')).not.toBeInTheDocument();
  });

  it('ranking: na ordem recebida, com as visualizações', () => {
    render(<MetricsDashboard metrics={METRICS} />);
    const rows = within(chart(/^Ranking das 2 publicações/)).getAllByRole(
      'listitem',
      { hidden: true },
    );
    expect(rows[0]).toHaveTextContent('Matéria A');
    expect(rows[0]).toHaveTextContent('1.200');
    expect(rows[1]).toHaveTextContent('Matéria B');
  });
});

describe('MetricsDashboard — eixo dos valores', () => {
  // O rótulo é alinhado à direita: `x` é onde ele termina. Se for mais largo
  // do que isso, o começo sai do desenho, e "80" aparece como "0".
  it.each([
    ['um algarismo', 8],
    ['dois algarismos', 80],
    ['cinco algarismos', 80_000],
  ])('%s: o rótulo cabe inteiro nos dois gráficos', (_, peak) => {
    measureAxisLabels();
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          time_series: {
            ...METRICS.time_series,
            likes: [0, peak, 0],
            subscribers: [0, peak, 0],
          },
        }}
      />,
    );

    for (const name of [/curtidas ao longo de/, /no total ao longo de/]) {
      const labels = [
        ...chart(name).querySelectorAll('.recharts-yAxis-tick-labels text'),
      ];
      expect(labels.map((l) => l.textContent)).toContain(String(peak));
      for (const label of labels) {
        const width = label.textContent.length * DIGIT_WIDTH;
        expect(label).toHaveAttribute('text-anchor', 'end');
        expect(Number(label.getAttribute('x'))).toBeGreaterThanOrEqual(width);
      }
    }
  });
});

describe('MetricsDashboard — sem dados', () => {
  it('mostra os avisos e a rosca neutra, sem quebrar', () => {
    render(<MetricsDashboard metrics={EMPTY} />);

    expect(
      screen.getByText('Aguardando primeira publicação'),
    ).toBeInTheDocument();
    expect(screen.getByText('Sem publicações ainda.')).toBeInTheDocument();

    const slices = shapes(
      chart(/^Sem dados de categoria/),
      '.recharts-pie-sector path',
    );
    expect(slices).toHaveLength(1);
    expectDrawn(slices);
    expect(slices[0]).toHaveAttribute('fill', '#EAEAEA');
  });
});
