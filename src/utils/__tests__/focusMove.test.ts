import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusIsStillOn, moveFocus } from '../focusMove';

describe('focusMove', () => {
  const frames: FrameRequestCallback[] = [];
  const nextFrame = () => frames.splice(0).forEach((run) => run(0));

  beforeEach(() => {
    document.body.innerHTML =
      '<button>Ver mais</button><a href="/a">Card novo</a><a href="/b">Outro</a>';
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) =>
      frames.push(run),
    );
  });
  afterEach(() => {
    frames.length = 0;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const setup = () => {
    const [card, other] = document.querySelectorAll('a');
    return { card, other, scroll: vi.spyOn(card, 'scrollIntoView') };
  };

  it('leva o foco e a tela na hora, sem rolagem suave', () => {
    const { card, scroll } = setup();
    moveFocus(card);
    expect(card).toHaveFocus();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({
      block: 'nearest',
      behavior: 'instant',
    });
  });

  // Enter com a página ainda rolando suave: o Chrome soma o resto da rolagem.
  it('confere a posição de novo no quadro seguinte', () => {
    const { card, scroll } = setup();
    moveFocus(card, 'start');
    nextFrame();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith({
      block: 'start',
      behavior: 'instant',
    });
  });

  it('não puxa a tela de volta se o foco já foi para outro lugar', () => {
    const { card, other, scroll } = setup();
    moveFocus(card);
    other.focus();
    nextFrame();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('sem elemento, não faz nada', () => {
    moveFocus(null);
    expect(frames).toHaveLength(0);
    expect(document.body).toHaveFocus();
  });

  it('o foco ainda é do botão se está nele ou caiu no body', () => {
    const button = document.querySelector('button')!;
    expect(focusIsStillOn(button)).toBe(true);
    button.focus();
    expect(focusIsStillOn(button)).toBe(true);
    document.querySelector('a')!.focus();
    expect(focusIsStillOn(button)).toBe(false);
  });
});
