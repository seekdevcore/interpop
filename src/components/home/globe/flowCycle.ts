/**
 * Ciclo dos fluxos do globo (ADR-058): um fluxo por vez, que cresce, fica e
 * some. Aqui ficam os tempos e a escolha do próximo, sem nada de desenho.
 */

/** Atraso entre os arcos do mesmo fluxo, em segundos. */
export const STAGGER = 0.22;
/** Crescimento de cada arco. */
export const GROW = 1.25;
/** Tempo com todos os arcos completos. */
export const HOLD = 1.9;
/** Saída: arcos e etiqueta somem juntos. */
export const FADE = 0.7;
/** Entrada da etiqueta. */
export const LABEL_IN = 0.45;

/** Duração do ciclo de um fluxo com `n` arcos. */
export const cycleTime = (n: number) => (n - 1) * STAGGER + GROW + HOLD + FADE;

/**
 * O instante do quadro parado: o fim da permanência, com os arcos completos,
 * a etiqueta inteira e nada sumindo.
 */
export const stillTime = (n: number) => cycleTime(n) - FADE;

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Quanto a etiqueta aparece conforme a cidade se vira (`z` = 1 de frente).
 * Fica inteira até perto da borda do globo (`z` ≈ 0,2) e só some ali.
 */
export const labelFacing = (z: number) => clamp01((z - 0.22) / 0.1);

export interface FlowScore {
  /** Legibilidade média da etiqueta até o fim da permanência, de 0 a 1. */
  label: number;
  /** Fração dos arcos à vista perto do fim da permanência. */
  arcs: number;
}

/**
 * O próximo fluxo: o que está há mais tempo sem aparecer, entre os que têm a
 * etiqueta legível o tempo todo e a maior parte dos arcos à vista. Se nenhum
 * servir (o Pacífico de frente), o melhor deles, mesmo que se repita.
 * `shown` guarda o número do último ciclo de cada fluxo (-1 = nunca).
 */
export function pickFlow(
  scores: readonly FlowScore[],
  shown: readonly number[],
): number {
  let next = -1;
  let best = 0;
  scores.forEach((s, i) => {
    if (s.label >= 0.999 && s.arcs >= 0.6) {
      if (next < 0 || shown[i] < shown[next]) next = i;
    }
    if (s.label * s.arcs > scores[best].label * scores[best].arcs) best = i;
  });
  return next < 0 ? best : next;
}
