/**
 * Escolha do fluxo da vez no globo (ADR-058): quem está há mais tempo sem
 * aparecer, desde que a etiqueta fique legível e os arcos, à vista.
 */
import { describe, expect, it } from 'vitest';
import {
  HOLD,
  cycleTime,
  labelFacing,
  pickFlow,
  stillTime,
} from '../flowCycle';

const good = { label: 1, arcs: 1 };
const hidden = { label: 0, arcs: 0 };

describe('pickFlow', () => {
  it('na primeira vez, o primeiro da ordem que está à vista', () => {
    expect(pickFlow([hidden, good, good], [-1, -1, -1])).toBe(1);
  });

  it('entre os que servem, o que está há mais tempo sem aparecer', () => {
    expect(pickFlow([good, good, good], [4, 2, 3])).toBe(1);
    expect(pickFlow([good, good, good], [4, 2, -1])).toBe(2);
  });

  it('não repete o fluxo atual se outro servir', () => {
    expect(pickFlow([good, good], [7, 8])).toBe(0);
  });

  it('recusa etiqueta que apaga no meio e arcos quase todos atrás do globo', () => {
    const fading = { label: 0.8, arcs: 1 };
    const behind = { label: 1, arcs: 0.5 };
    expect(pickFlow([fading, behind, good], [1, 2, 3])).toBe(2);
  });

  it('se nenhum servir (o Pacífico de frente), o melhor deles, mesmo repetido', () => {
    const weak = { label: 0.5, arcs: 0.7 };
    expect(pickFlow([hidden, weak, hidden], [1, 3, 2])).toBe(1);
  });
});

describe('tempos do ciclo', () => {
  it('mais arcos, ciclo mais longo; todos abaixo de 5 s', () => {
    expect(cycleTime(4)).toBeGreaterThan(cycleTime(2));
    expect(cycleTime(4)).toBeLessThan(5);
  });

  it('o quadro parado é o fim da permanência: tudo aceso, nada sumindo', () => {
    for (const n of [2, 3, 4]) {
      expect(stillTime(n)).toBeLessThan(cycleTime(n));
      expect(stillTime(n)).toBeGreaterThan(HOLD);
    }
  });

  it('a etiqueta some só perto da borda do globo', () => {
    expect(labelFacing(1)).toBe(1);
    expect(labelFacing(0.4)).toBe(1);
    expect(labelFacing(0.2)).toBe(0);
    expect(labelFacing(-1)).toBe(0);
  });
});
