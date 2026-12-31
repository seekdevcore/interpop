const CONNECTOR = /^d(e|[ao]s?)$/i;

/**
 * Nome curto para o menu: a primeira palavra e a seguinte, que é o segundo
 * nome ou, sem ele, o sobrenome. Conectivo não conta: "João da Silva".
 */
export function shortName(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  return words.slice(0, CONNECTOR.test(words[1] ?? '') ? 3 : 2).join(' ');
}
