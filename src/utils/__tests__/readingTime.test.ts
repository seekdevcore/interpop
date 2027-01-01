import { describe, expect, it } from 'vitest';
import { readingTime } from '../readingTime';

const words = (n: number) => Array(n).fill('palavra').join(' ');

describe('readingTime', () => {
  it('200 palavras por minuto, arredondando para cima', () => {
    expect(readingTime(words(200))).toBe(1);
    expect(readingTime(words(201))).toBe(2);
    expect(readingTime(words(1000))).toBe(5);
  });

  it('nunca é menos de um minuto', () => {
    expect(readingTime('')).toBe(1);
    expect(readingTime(' \n ')).toBe(1);
  });

  it('conta o texto de cada comando, e não o comando', () => {
    // 200 palavras ao todo: uma a mais e daria 2 minutos.
    const body = [
      '\\section{uma duas}',
      '\\subsection{três}',
      'quatro \\textbf{cinco \\textit{seis}} \\href{https://exemplo.com}{sete}',
      '\\tag{cinema}{oito} \\artigo{uma-materia}{nove}',
      '\\begin{quote}[Autora dez]\nonze\n\ndoze\n\\end{quote}',
      '\\begin{video}\n\\url{https://youtu.be/aqz-KE-bpKQ}\n\\caption{treze}\n\\end{video}',
      words(186),
    ].join('\n\n');
    expect(readingTime(body)).toBe(1);
    expect(readingTime(`${body} mais`)).toBe(2);
  });

  it('comando no meio da palavra não a divide', () => {
    expect(readingTime(Array(200).fill('pa\\textbf{la}vra').join(' '))).toBe(1);
  });

  it('o trecho com erro fica de fora', () => {
    expect(readingTime(`${words(200)} \\file{video.mp4}`)).toBe(1);
  });
});
