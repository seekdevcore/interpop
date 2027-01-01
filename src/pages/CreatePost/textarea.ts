/** O que o editor faz no `<textarea>` do corpo: trocar texto e achar a linha. */
import { flushSync } from 'react-dom';
import type { Edit } from './commands';

/**
 * Aplica a troca pelo navegador (`insertText`), para o Ctrl+Z continuar valendo
 * para ela e para o que veio antes. Onde ele não atende, troca pelo estado.
 */
export function applyEdit(
  area: HTMLTextAreaElement,
  { from, to, text, select }: Edit,
  onChange: (value: string) => void,
) {
  area.focus();
  area.setSelectionRange(from, to);
  if (!document.execCommand?.('insertText', false, text)) {
    const { value } = area;
    flushSync(() => onChange(value.slice(0, from) + text + value.slice(to)));
  }
  area.setSelectionRange(...select);
}

const COPIED_STYLES = [
  'boxSizing',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'padding',
  'tabSize',
] as const;

/**
 * Distância do topo do campo até o fim da linha do cursor. O navegador não a
 * informa num `<textarea>`: mede-se um bloco igual, com o texto até o cursor.
 */
export function caretBottom(area: HTMLTextAreaElement) {
  const styles = getComputedStyle(area);
  const mirror = document.createElement('div');
  for (const name of COPIED_STYLES) mirror.style[name] = styles[name];
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    width: `${area.clientWidth}px`,
    paddingBottom: '0',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  });
  // O espaço sem largura dá altura à linha que ainda está vazia.
  mirror.textContent = `${area.value.slice(0, area.selectionStart)}\u200b`;
  document.body.append(mirror);
  const height = mirror.offsetHeight;
  mirror.remove();
  return height - area.scrollTop;
}

/** Leva o cursor e a tela até a posição. */
export function goToPosition(area: HTMLTextAreaElement, position: number) {
  area.setSelectionRange(position, position);
  // Só ao ganhar o foco o navegador rola o campo por dentro até o cursor.
  area.blur();
  area.focus();
  area.scrollIntoView({ block: 'center', behavior: 'instant' });
}
