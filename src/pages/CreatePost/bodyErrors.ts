import type { BodyError } from '@/utils/articleBody';

/** Quantos a tela lista, como o servidor: um corpo todo errado não vira uma parede. */
const MAX_LISTED = 50;

export interface BodyProblems {
  errors: BodyError[];
  /** Quantos ficaram fora da lista. */
  more: number;
}

export const limited = (errors: BodyError[]): BodyProblems => ({
  errors: errors.slice(0, MAX_LISTED),
  more: Math.max(0, errors.length - MAX_LISTED),
});

function startOfLine(body: string, line: number) {
  const before = body.split('\n').slice(0, line - 1);
  return before.reduce((at, text) => at + text.length + 1, 0);
}

/** As mensagens do servidor para o corpo; `general` é o que não cita a linha. */
export function fromServer(messages: string[], body: string) {
  const problems: BodyProblems = { errors: [], more: 0 };
  const general: string[] = [];
  for (const text of messages) {
    const at = /^Linha (\d+): ([^]+)$/.exec(text);
    const more = /^Há mais (\d+) erros? no corpo\.$/.exec(text);
    if (at) {
      const line = Number(at[1]);
      const start = startOfLine(body, line);
      problems.errors.push({ line, start, message: at[2] });
    } else if (more) problems.more = Number(more[1]);
    else general.push(text);
  }
  return { problems, general };
}
