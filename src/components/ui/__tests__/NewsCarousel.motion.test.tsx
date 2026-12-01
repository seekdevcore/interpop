/**
 * Carrossel da home: os cards visíveis entram juntos, em cascata, quando o
 * carrossel chega a 90% da tela (Fatia 6b, réplica: só os slides visíveis).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { loadGsap } from '@/motion/gsap';
import { makeArticle } from '@/test/articles';
import {
  gsapClock,
  holdIdle,
  releaseIdle,
  stubIntersectionObserver,
  stubMotionMedia,
  stubRects,
  unstubIntersectionObserver,
  unstubMotionMedia,
} from '@/test/motion';
import { NewsCarousel } from '../NewsCarousel';

const ARTIGOS = [1, 2, 3, 4, 5, 6].map((n) => makeArticle(n));

let clock: Awaited<ReturnType<typeof gsapClock>>;
let io: ReturnType<typeof stubIntersectionObserver>;
let unstubRects: () => void;
let trackTop = 1000;

beforeEach(async () => {
  holdIdle();
  io = stubIntersectionObserver();
  // Trilho de 900 px de largura; slides de 300 px lado a lado: três visíveis.
  unstubRects = stubRects((el) => {
    if (el.classList.contains('news-carousel__track'))
      return { top: trackTop, left: 0, width: 900, height: 400 };
    if (el.classList.contains('news-carousel__slide')) {
      const i = Array.from(el.parentElement!.children).indexOf(el);
      return { top: trackTop, left: i * 300, width: 300, height: 400 };
    }
    return null;
  });
  await loadGsap();
  clock = await gsapClock();
  clock.pause();
});
afterEach(() => {
  clock.reset();
  trackTop = 1000;
  unstubRects();
  unstubIntersectionObserver();
  releaseIdle();
  unstubMotionMedia();
});

function montar() {
  render(
    <MemoryRouter>
      <NewsCarousel articles={ARTIGOS} autoRotateMs={60_000} />
    </MemoryRouter>,
  );
  const track = document.querySelector<HTMLElement>('.news-carousel__track')!;
  const slides = Array.from(
    track.querySelectorAll<HTMLElement>('.news-carousel__slide'),
  );
  return { track, slides };
}

describe('NewsCarousel — entrada dos cards (Fatia 6b)', () => {
  it('abaixo da tela: só os slides visíveis se escondem, e entram quando o carrossel chega', async () => {
    stubMotionMedia();
    const { track, slides } = montar();
    slides.slice(0, 3).forEach((s) => expect(s.style.opacity).toBe('0'));
    slides.slice(3).forEach((s) => expect(s.style.opacity).toBe(''));
    expect(io.observed()).toEqual([track]);
    expect(io.instances[0].rootMargin).toBe('0px 0px -10% 0px');

    clock.fast(60);
    io.enter(track);
    await waitFor(() =>
      slides.forEach((s) => {
        expect(s.style.opacity).toBe('');
        expect(s.style.transform).toBe('');
      }),
    );
  });

  it('já na tela ao montar: entra na hora, de baixo (30 px)', async () => {
    stubMotionMedia();
    trackTop = 300;
    const { slides } = montar();
    expect(slides[0].style.opacity).toBe('0');
    expect(clock.gsap.getProperty(slides[0], 'y')).toBe(30);
    expect(io.observed()).toHaveLength(0);
  });

  it('com movimento reduzido, nada se esconde', () => {
    stubMotionMedia({ reducedMotion: true });
    const { slides } = montar();
    slides.forEach((s) => expect(s.style.opacity).toBe(''));
    expect(io.observed()).toHaveLength(0);
  });

  it('as setas continuam rolando o trilho (ref do trilho compartilhada)', () => {
    stubMotionMedia({ reducedMotion: true });
    const { track } = montar();
    const scrollTo = (track.scrollTo = vi.fn());
    fireEvent.click(screen.getByRole('button', { name: 'Próximo slide' }));
    expect(scrollTo).toHaveBeenCalled();
  });
});
