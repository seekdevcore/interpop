import { describe, expect, it } from 'vitest';
import { shortName } from '../shortName';

describe('shortName — o nome que cabe no menu', () => {
  it.each([
    ['nome e sobrenome', 'Ana Lima', 'Ana Lima'],
    [
      'nome completo: o primeiro e o segundo',
      'Maria Aparecida Conceição do Nascimento Albuquerque',
      'Maria Aparecida',
    ],
    ['sem segundo nome, o sobrenome', 'Cecília Vieira Pinto', 'Cecília Vieira'],
    ['conectivo fica com o seguinte', 'João da Silva Souza', 'João da Silva'],
    ['conectivo em maiúscula', 'MARIA DOS SANTOS LIMA', 'MARIA DOS SANTOS'],
    ['uma palavra só (conta institucional)', 'Interpop', 'Interpop'],
    ['espaços sobrando', '  Ana   Lima  Souza ', 'Ana Lima'],
    ['vazio', '', ''],
  ])('%s', (_case, full, short) => {
    expect(shortName(full)).toBe(short);
  });
});
