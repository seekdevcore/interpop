/**
 * chartPeriod — textos dos gráficos de Métricas que mudam com o período.
 *
 * O servidor agrupa por hora (Dia), dia (Semana e Mês) ou mês (Ano), no fuso
 * do projeto. As datas daqui usam o mesmo fuso; no do navegador, quem está
 * fora do Brasil veria no canto um dia diferente do que está no eixo.
 */
import type {
  AdminMetricsResponse,
  MetricsPeriod,
} from '@/services/metricsService';

const TIME_ZONE = 'America/Sao_Paulo';

const BUCKET: Record<MetricsPeriod, string> = {
  day: 'hora',
  week: 'dia',
  month: 'dia',
  year: 'mês',
};

/** "Atividade por hora", "por dia" ou "por mês". */
export const activityTitle = (period: MetricsPeriod) =>
  `Atividade por ${BUCKET[period]}`;

const dayMonth = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
});
const monthName = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  month: 'short',
});
const yearMonth = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
});

function yearAndMonth(date: Date) {
  const parts = yearMonth.formatToParts(date);
  const read = (type: 'year' | 'month') =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: read('year'), month: read('month') };
}

/** "dez/25", como no eixo do Ano. */
const monthYear = (date: Date) =>
  `${monthName.format(date).replace('.', '')}/${String(yearAndMonth(date).year).slice(-2)}`;

/** "24/12 a 31/12"; no Ano, "dez/25 a dez/26". */
export function periodRange({
  period,
  since,
  now,
}: Pick<AdminMetricsResponse, 'period' | 'since' | 'now'>): string {
  const format = (iso: string) => {
    const date = new Date(iso);
    return period === 'year' ? monthYear(date) : dayMonth.format(date);
  };
  return `${format(since)} a ${format(now)}`;
}

/**
 * Rótulos do eixo. No Ano o servidor manda os meses em inglês ("Feb/26"),
 * porque o Python formata sem idioma; aqui eles viram "fev/26", contados a
 * partir do mês de `since`, que é o primeiro ponto. Nos outros períodos valem
 * os do servidor, que são só números.
 */
export function axisLabels({
  period,
  since,
  time_series: { labels },
}: Pick<AdminMetricsResponse, 'period' | 'since'> & {
  time_series: Pick<AdminMetricsResponse['time_series'], 'labels'>;
}): string[] {
  if (period !== 'year') return labels;
  const first = yearAndMonth(new Date(since));
  return labels.map((_, i) =>
    // Dia 15: longe da virada do mês em qualquer fuso.
    monthYear(new Date(Date.UTC(first.year, first.month - 1 + i, 15))),
  );
}
