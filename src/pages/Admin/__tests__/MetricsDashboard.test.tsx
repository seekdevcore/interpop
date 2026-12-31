/**
 * Gráficos de Métricas, desenhados pelo recharts de verdade.
 *
 * O jsdom não calcula tamanho, e sem tamanho o recharts não desenha nada.
 * Aqui só o contêiner do gráfico recebe uma medida; o resto (eixos, áreas,
 * rosca) é o que a biblioteca produz com os dados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type {
  AdminMetricsPeriod,
  AdminMetricsResponse,
} from '@/services/metricsService';
import globalCss from '@/styles/global.css?raw';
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
  since: '2026-12-24T15:00:00Z',
  now: '2026-12-31T15:00:00Z',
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

/** Largura de um algarismo no eixo: fonte de 12 px. */
const DIGIT_WIDTH = 7;

/** Um mês é mais largo que o outro: "mar/26" ocupa mais que "jul/26". */
const textWidth = (text: string) =>
  [...text].reduce(
    (sum, c) => sum + (c === 'm' ? 11 : 'ijl/'.includes(c) ? 4 : DIGIT_WIDTH),
    0,
  );

let chartWidth: number;

beforeEach(() => {
  chartWidth = 600;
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
      if (this.classList.contains('recharts-responsive-container'))
        return new DOMRect(0, 0, chartWidth, 240);
      // Onde o recharts mede os rótulos das datas. Ele guarda a medida por
      // texto, então vale em todos os testes, e não só no que precisa dela.
      if (this.id === 'recharts_measurement_span')
        return new DOMRect(0, 0, textWidth(this.textContent), 12);
      return measure.call(this);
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
    const activity = chart(
      /^Atividade por dia: 6 comentários e 15 curtidas ao longo de 3 pontos/,
    );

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
      'var(--clr-cat-musica)',
      'var(--clr-cat-moda)',
    ]);
    expect(screen.queryByText('Cinema')).not.toBeInTheDocument();
  });

  it('editoria que o projeto não conhece fica cinza', () => {
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          category_breakdown: [{ slug: 'games', name: 'Games', count: 1 }],
        }}
      />,
    );
    const [slice] = shapes(chart(/Games 1/), '.recharts-pie-sector path');
    expect(slice).toHaveAttribute('fill', 'var(--clr-cat-default)');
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

describe('MetricsDashboard — o gráfico acompanha o período', () => {
  const card = (title: string) =>
    screen
      .getByRole('heading', { level: 3, name: title })
      .closest<HTMLElement>('.dash__card')!;

  it.each([
    ['day', '2026-12-30T15:00:00Z', 'Atividade por hora', '30/12 a 31/12'],
    ['week', '2026-12-24T15:00:00Z', 'Atividade por dia', '24/12 a 31/12'],
    ['month', '2026-12-01T15:00:00Z', 'Atividade por dia', '01/12 a 31/12'],
    ['year', '2025-12-31T15:00:00Z', 'Atividade por mês', 'dez/25 a dez/26'],
  ] as const)(
    '%s: título, descrição e datas',
    (period, since, title, range) => {
      render(<MetricsDashboard metrics={{ ...METRICS, period, since }} />);

      expect(within(card(title)).getByText(range)).toBeVisible();
      expect(within(card(title)).getByRole('img')).toHaveAccessibleName(
        new RegExp(`^${title}: `),
      );
      expect(within(card('Novos assinantes')).getByText(range)).toBeVisible();
      // Editorias e Top publicações somam tudo, não só o período.
      expect(screen.getAllByText(range)).toHaveLength(2);
    },
  );

  it('no Ano, o eixo mostra os meses em português', () => {
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          period: 'year',
          since: '2026-02-10T15:00:00Z',
          time_series: {
            ...METRICS.time_series,
            labels: ['Feb/26', 'Mar/26', 'Apr/26'],
          },
        }}
      />,
    );
    for (const name of [/^Atividade por mês/, /novos assinantes/]) {
      const axis = chart(name).querySelectorAll(
        '.recharts-xAxis-tick-labels text',
      );
      expect([...axis].map((label) => label.textContent)).toEqual([
        'fev/26',
        'mar/26',
        'abr/26',
      ]);
    }
  });
});

describe('MetricsDashboard — números e cores', () => {
  it('separa os milhares nos totais e na descrição', () => {
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          time_series: {
            ...METRICS.time_series,
            comments: [3682, 0, 0],
            likes: [10_906, 0, 0],
            subscribers: [1234, 0, 0],
          },
        }}
      />,
    );
    expect(screen.getByText(/14\.588 eventos no período/)).toBeVisible();
    expect(screen.getByText('3.682')).toBeVisible();
    expect(screen.getByText('10.906')).toBeVisible();
    expect(screen.getByText(/1\.234 no período/)).toBeVisible();
    chart(/3\.682 comentários e 10\.906 curtidas/);
    chart(/1\.234 no total/);
  });

  // Uma cor fixa não muda com o tema. Um token que não existe pinta de preto.
  it.each([
    ['com dados', METRICS],
    ['sem dados', EMPTY],
  ])('%s: toda cor vem de um token que existe', (_, metrics) => {
    const { container } = render(<MetricsDashboard metrics={metrics} />);
    const html = container.innerHTML;

    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    const tokens = new Set(html.match(/--clr-[\w-]+/g));
    expect(tokens).toContain('--clr-chart-1');
    for (const token of tokens) expect(globalCss).toContain(`${token}:`);
  });

  it('comentários e curtidas têm cores diferentes, iguais às da legenda', () => {
    render(<MetricsDashboard metrics={METRICS} />);
    const lines = shapes(chart(/^Atividade por dia/), '.recharts-area-curve');
    expect(lines.map((line) => line.getAttribute('stroke'))).toEqual([
      'var(--clr-chart-1)',
      'var(--clr-chart-2)',
    ]);
    const swatch = (name: RegExp) =>
      screen.getByText(name).querySelector('i')!.style.background;
    expect(swatch(/^Comentários$/)).toBe('var(--clr-chart-1)');
    expect(swatch(/^Curtidas$/)).toBe('var(--clr-chart-2)');
  });
});

describe('MetricsDashboard — eixo dos valores', () => {
  // O rótulo é alinhado à direita: `x` é onde ele termina. Se for mais largo
  // do que isso, o começo sai do desenho, e "80" aparece como "0".
  it.each([
    ['um algarismo', 8, '8'],
    ['dois algarismos', 80, '80'],
    ['cinco algarismos', 80_000, '80.000'],
  ])('%s: o rótulo cabe inteiro nos dois gráficos', (_, peak, text) => {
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
      expect(labels.map((l) => l.textContent)).toContain(text);
      for (const label of labels) {
        const width = label.textContent.length * DIGIT_WIDTH;
        expect(label).toHaveAttribute('text-anchor', 'end');
        expect(Number(label.getAttribute('x'))).toBeGreaterThanOrEqual(width);
      }
    }
  });
});

describe('MetricsDashboard — dica dos gráficos', () => {
  it('separa os milhares, como a legenda', () => {
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          time_series: { ...METRICS.time_series, likes: [2218, 0, 0] },
        }}
      />,
    );
    const activity = chart(/curtidas ao longo de/);
    // Pelo teclado: o foco no gráfico abre a dica no primeiro ponto.
    fireEvent.focus(within(activity).getByRole('application'));
    expect(
      activity.querySelector('.recharts-tooltip-wrapper'),
    ).toHaveTextContent('Curtidas : 2.218');
  });
});

describe('MetricsDashboard — eixo das datas', () => {
  // Sem largura para os 13 meses, somem alguns; os que ficam têm de pular
  // sempre a mesma quantidade ("dez, fev, abr", não "dez, jan, mar").
  it('Ano: os meses que aparecem ficam a distâncias iguais', () => {
    chartWidth = 282; // celular; de dois em dois, só os meses estreitos cabem
    const months = Array.from({ length: 13 }, (_, i) => i);
    render(
      <MetricsDashboard
        metrics={{
          ...METRICS,
          period: 'year',
          since: '2025-12-31T15:00:00Z',
          time_series: {
            labels: months.map(String),
            comments: months,
            likes: months,
            subscribers: months,
            users: months,
            articles: months,
          },
        }}
      />,
    );

    for (const name of [/curtidas ao longo de/, /no total ao longo de/]) {
      const ticks = [
        ...chart(name).querySelectorAll('.recharts-xAxis-tick-labels text'),
      ].map((label) => Number(label.getAttribute('x')));
      const steps = ticks.slice(1).map((x, i) => Math.round(x - ticks[i]));
      expect(ticks.length).toBeGreaterThan(2);
      expect(ticks.length).toBeLessThan(13);
      expect(new Set(steps).size).toBe(1);
      expect(chart(name)).toHaveTextContent('dez/26');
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
    expect(slices[0]).toHaveAttribute('fill', 'var(--clr-chart-empty)');
  });
});
