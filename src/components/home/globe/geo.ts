/**
 * Dados e geometria do globo do hero (Fatia 7, ADR-051).
 *
 * Vai no pacote de entrada com o pôster: cores, cidades, fluxos, a máscara
 * da terra e a câmera. Os arcos, que só o chunk de movimento desenha, ficam
 * em `globeMotion.ts`.
 */
import { LAND_MASK, LAND_N } from './landMask';

export const DEG = Math.PI / 180;
export type Vec3 = [number, number, number];
export interface Rotation {
  x: number;
  y: number;
}

/** Rotação inicial: o Atlântico de frente, um pouco inclinado. */
export const START_ROTATION: Readonly<Rotation> = Object.freeze({
  x: 12 * DEG,
  y: 30 * DEG,
});

/**
 * Cores da réplica (tons da marca sobre o fundo escuro do painel). São as
 * mesmas nos dois temas, menos o oceano: `base.ts` lê `--clr-globe-bg`, e o
 * valor daqui é a reserva para quando o CSS não carregou.
 */
export const COLORS = {
  ocean: '#100d36',
  rim: '#b3adf0',
  land: '#8f88dc',
  musica: '#f8b046',
  moda: '#f2937f',
  cinema: '#c8c2ff',
  lit: '#86dcaa',
  dig: '#6fd6ec',
  point: '#ffffff',
} as const;

export type FlowCategory = 'musica' | 'moda' | 'cinema' | 'lit' | 'dig';

/** Latitude e longitude, em graus. */
export const CITY: Record<string, [number, number]> = {
  Seul: [37.57, 126.98],
  'São Paulo': [-23.55, -46.63],
  'Cidade do México': [19.43, -99.13],
  'Los Angeles': [34.05, -118.24],
  Jacarta: [-6.2, 106.85],
  Lagos: [6.52, 3.38],
  Londres: [51.51, -0.13],
  Paris: [48.86, 2.35],
  'Nova York': [40.71, -74.0],
  Mumbai: [19.08, 72.88],
  Dubai: [25.2, 55.27],
  Nairóbi: [-1.29, 36.82],
  Tóquio: [35.68, 139.69],
  'San Juan': [18.47, -66.11],
  Madri: [40.42, -3.7],
  'Rio de Janeiro': [-22.91, -43.17],
  Lisboa: [38.72, -9.14],
  Miami: [25.76, -80.19],
};

export interface Flow {
  name: string;
  cat: FlowCategory;
  from: string;
  to: string[];
  /** Etiqueta abaixo do ponto (as cidades vizinhas ficam acima). */
  down?: boolean;
}

export const FLOWS: readonly Flow[] = [
  {
    name: 'K-pop',
    cat: 'musica',
    from: 'Seul',
    to: ['São Paulo', 'Cidade do México', 'Los Angeles', 'Jacarta'],
  },
  {
    name: 'Moda nigeriana',
    cat: 'moda',
    from: 'Lagos',
    to: ['Londres', 'Paris', 'Nova York'],
  },
  {
    name: 'Bollywood',
    cat: 'cinema',
    from: 'Mumbai',
    to: ['Dubai', 'Londres', 'Nairóbi'],
  },
  {
    name: 'Romance japonês',
    cat: 'lit',
    from: 'Tóquio',
    to: ['São Paulo', 'Paris'],
    down: true,
  },
  {
    name: 'Reggaeton',
    cat: 'musica',
    from: 'San Juan',
    to: ['Madri', 'Cidade do México'],
  },
  {
    name: 'Funk e memes',
    cat: 'dig',
    from: 'Rio de Janeiro',
    to: ['Lisboa', 'Miami'],
    down: true,
  },
];

/** Latitude e longitude viram um vetor unitário; (0, 0) olha para +z. */
export function v3(lat: number, lon: number): Vec3 {
  const p = lat * DEG;
  const l = lon * DEG;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}

/** Meio ângulo de visão vertical da câmera (30° de abertura). */
export const T15 = Math.tan(15 * DEG);

/**
 * Distância da câmera ao centro: o globo ocupa 82% da altura no painel
 * largo e 86% da largura no estreito.
 */
export function camDist(w: number, h: number): number {
  return Math.max(1 / (T15 * 0.82), 1 / (T15 * (w / h) * 0.86));
}

let land: Float32Array | null = null;

/**
 * Pontos de terra: vetores unitários (x, y, z) em sequência. A esfera de
 * Fibonacci é refeita aqui; a máscara diz quais pontos são terra.
 */
export function landPoints(): Float32Array {
  if (land) return land;
  const bits = atob(LAND_MASK);
  const out: number[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < LAND_N; i++) {
    if (!((bits.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1)) continue;
    const y = 1 - (2 * i + 1) / LAND_N;
    const r = Math.sqrt(1 - y * y);
    out.push(r * Math.sin(i * ga), y, r * Math.cos(i * ga));
  }
  land = new Float32Array(out);
  return land;
}
