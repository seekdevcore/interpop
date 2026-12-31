/**
 * Leitura do CSS do site para os testes de cor.
 *
 * Os arquivos vêm por `?raw` porque o vitest esvazia todo .css importado e o
 * jsdom não aplica folha de estilo.
 */

/** Todo .css, .ts e .tsx de src/, pelo caminho a partir de src/. */
export const sources: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('/src/**/*.{css,ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).map(([file, text]) => [file.replace('/src/', ''), text]),
);

/** Onde toda cor nasce (ADR-057). */
export const GLOBAL_CSS = 'styles/global.css';

/** Troca por espaços, para as linhas continuarem batendo com o arquivo. */
export const blank = (text: string) => text.replace(/[^\n]/g, ' ');

export interface Decl {
  file: string;
  line: number;
  selector: string;
  prop: string;
  value: string;
  /** Todas as declarações do mesmo bloco. */
  block: Decl[];
}

export function parseCss(file: string, css = sources[file]): Decl[] {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/'[^'\n]*'|"[^"\n]*"/g, blank);
  const out: Decl[] = [];
  const stack: { selector: string; decls: Decl[] }[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch !== '{' && ch !== '}' && ch !== ';') continue;
    const raw = text.slice(start, i);
    const open = stack[stack.length - 1];
    const colon = raw.indexOf(':');
    if (ch === '{') {
      stack.push({ selector: raw.trim().replace(/\s+/g, ' '), decls: [] });
    } else if (open && colon > 0) {
      const lead = raw.length - raw.trimStart().length;
      const decl: Decl = {
        file,
        line: text.slice(0, start + lead).split('\n').length,
        selector: open.selector,
        prop: raw.slice(0, colon).trim(),
        value: raw
          .slice(colon + 1)
          .trim()
          .replace(/\s+/g, ' '),
        block: open.decls,
      };
      open.decls.push(decl);
      out.push(decl);
    }
    if (ch === '}') stack.pop();
    start = i + 1;
  }
  return out;
}
