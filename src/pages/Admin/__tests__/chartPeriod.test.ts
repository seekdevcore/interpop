import { describe, expect, it } from 'vitest';
import {
  activityTitle,
  axisLabels,
  periodRange,
} from '../_metrics/chartPeriod';

describe('activityTitle — o título diz o que é cada ponto do gráfico', () => {
  it.each([
    ['day', 'Atividade por hora'],
    ['week', 'Atividade por dia'],
    ['month', 'Atividade por dia'],
    ['year', 'Atividade por mês'],
  ] as const)('%s: %s', (period, title) => {
    expect(activityTitle(period)).toBe(title);
  });
});

describe('periodRange — o intervalo no canto do gráfico', () => {
  it.each([
    ['day', '2026-12-30T15:00:00Z', '30/12 a 31/12'],
    ['week', '2026-12-24T15:00:00Z', '24/12 a 31/12'],
    ['month', '2026-12-01T15:00:00Z', '01/12 a 31/12'],
    ['year', '2025-12-31T15:00:00Z', 'dez/25 a dez/26'],
  ] as const)('%s', (period, since, range) => {
    expect(periodRange({ period, since, now: '2026-12-31T15:00:00Z' })).toBe(
      range,
    );
  });

  it('conta o dia no fuso do projeto, como o servidor', () => {
    // 1h da manhã em Londres ainda é a noite do dia anterior em São Paulo.
    expect(
      periodRange({
        period: 'week',
        since: '2026-12-25T01:00:00Z',
        now: '2027-01-01T01:00:00Z',
      }),
    ).toBe('24/12 a 31/12');
  });
});

describe('axisLabels — os rótulos do eixo', () => {
  // O que o servidor manda no Ano: meses em inglês.
  const ENGLISH = [
    ...['Nov/25', 'Dec/25', 'Jan/26', 'Feb/26', 'Mar/26', 'Apr/26', 'May/26'],
    ...['Jun/26', 'Jul/26', 'Aug/26', 'Sep/26', 'Oct/26', 'Nov/26'],
  ];

  it('no Ano, os meses saem em português, a partir do início do período', () => {
    expect(
      axisLabels({
        period: 'year',
        since: '2025-11-30T15:00:00Z',
        time_series: { labels: ENGLISH },
      }),
    ).toEqual([
      ...['nov/25', 'dez/25', 'jan/26', 'fev/26', 'mar/26', 'abr/26', 'mai/26'],
      ...['jun/26', 'jul/26', 'ago/26', 'set/26', 'out/26', 'nov/26'],
    ]);
  });

  it('o primeiro mês é o do fuso do projeto', () => {
    // Dia 1º em Londres, último dia do mês anterior em São Paulo.
    expect(
      axisLabels({
        period: 'year',
        since: '2026-01-01T01:00:00Z',
        time_series: { labels: ['Dec/25', 'Jan/26'] },
      }),
    ).toEqual(['dez/25', 'jan/26']);
  });

  it.each([
    ['day', ['14:00', '15:00']],
    ['week', ['24/12', '25/12']],
    ['month', ['01/12', '02/12']],
  ] as const)('%s: ficam os do servidor', (period, labels) => {
    expect(
      axisLabels({
        period,
        since: '2026-12-01T15:00:00Z',
        time_series: { labels: [...labels] },
      }),
    ).toEqual(labels);
  });
});
