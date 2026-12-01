/**
 * Movimento do Button (Fatia 6a da réplica animada, ADR-050).
 *
 * - mola no clique (`spring`): "Criar conta", "Inscreva-se", envios;
 * - preenchimento circular que nasce do cursor (`fill`): "Entrar";
 * - ímã leve (`magnet`): "Assinar", só com mouse, sem cobrir o campo;
 * - carregando → ✓ (`feedback`), com o botão estreito virando círculo no
 *   centro (réplica v10, `patch_success_center.py`).
 *
 * Com movimento reduzido (e no jsdom, que não tem matchMedia) o botão fica
 * como era: sem estilo inline e o fim do envio segue na hora.
 */
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  gsapClock,
  setBox,
  stubMotionMedia,
  unstubMotionMedia,
} from '@/test/motion';
import { Button } from '../Button';

type Clock = Awaited<ReturnType<typeof gsapClock>>;

const label = (btn: HTMLElement) =>
  btn.querySelector<HTMLElement>('.btn__label')!;
const spin = (btn: HTMLElement) =>
  btn.querySelector<HTMLElement>('.btn__spin')!;
const check = (btn: HTMLElement) =>
  btn.querySelector<SVGElement>('.btn__check')!;

describe('Button — marcação', () => {
  it('sem props de movimento, é o botão de sempre', () => {
    render(<Button>Salvar</Button>);
    const btn = screen.getByRole('button', { name: 'Salvar' });
    expect(btn).not.toHaveClass('btn--mo');
    expect(btn.querySelector('.btn__label')).toBeNull();
    expect(btn.innerHTML).toBe('Salvar');
  });

  it('com feedback, o rótulo dá o nome; giro e ✓ ficam fora do leitor de tela', () => {
    render(<Button feedback="idle">Inscreva-se</Button>);
    const btn = screen.getByRole('button', { name: 'Inscreva-se' });
    expect(btn).toHaveClass('btn--mo');
    expect(label(btn)).toHaveTextContent('Inscreva-se');
    expect(spin(btn)).toHaveAttribute('aria-hidden', 'true');
    expect(check(btn)).toHaveAttribute('aria-hidden', 'true');
    expect(btn).not.toHaveAttribute('aria-busy');
  });

  it('feedback="busy" marca aria-busy', () => {
    render(
      <Button feedback="busy" disabled>
        Inscrevendo…
      </Button>,
    );
    expect(
      screen.getByRole('button', { name: 'Inscrevendo…' }),
    ).toHaveAttribute('aria-busy', 'true');
  });

  it('fill põe a camada do preenchimento antes do rótulo, escondida do leitor', () => {
    render(
      <Button variant="outline" fill>
        Entrar
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Entrar' });
    const first = btn.firstElementChild!;
    expect(first).toHaveClass('btn__fill');
    expect(first).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Button — movimento reduzido', () => {
  it('done chama onFeedbackEnd na hora, sem estilo inline', async () => {
    const onEnd = vi.fn();
    const { rerender } = render(
      <Button feedback="busy" onFeedbackEnd={onEnd}>
        Entrando…
      </Button>,
    );
    rerender(
      <Button feedback="done" onFeedbackEnd={onEnd}>
        Entrando…
      </Button>,
    );
    await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    const btn = screen.getByRole('button');
    expect(btn).not.toHaveAttribute('data-feedback');
    expect(btn).not.toHaveAttribute('style');
    expect(label(btn)).not.toHaveAttribute('style');
  });

  it('com a preferência ligada no sistema, hover não preenche e clique não encolhe', async () => {
    stubMotionMedia({ reducedMotion: true });
    try {
      render(
        <Button variant="outline" fill spring>
          Entrar
        </Button>,
      );
      const btn = screen.getByRole('button');
      fireEvent.pointerEnter(btn, { pointerType: 'mouse' });
      fireEvent.pointerDown(btn, { pointerType: 'mouse' });
      await new Promise((r) => setTimeout(r, 30));
      expect(btn).not.toHaveAttribute('data-filled');
      expect(btn).not.toHaveAttribute('style');
    } finally {
      unstubMotionMedia();
    }
  });
});

describe('Button — com movimento', () => {
  let clock: Clock;
  beforeEach(async () => {
    stubMotionMedia();
    clock = await gsapClock();
    clock.fast();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  describe('mola', () => {
    it('encolhe ao apertar e volta ao soltar', async () => {
      render(<Button spring>Criar conta</Button>);
      const btn = screen.getByRole('button');
      fireEvent.pointerDown(btn, { pointerType: 'mouse' });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'scale')).toBeCloseTo(0.94, 2),
      );
      fireEvent.pointerUp(btn, { pointerType: 'mouse' });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'scale')).toBeCloseTo(1, 3),
      );
    });

    it('também pelo teclado (Enter)', async () => {
      render(<Button spring>Criar conta</Button>);
      const btn = screen.getByRole('button');
      fireEvent.keyDown(btn, { key: 'Enter' });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'scale')).toBeCloseTo(0.94, 2),
      );
    });

    it('desabilitado não reage', async () => {
      render(
        <Button spring disabled>
          Criar conta
        </Button>,
      );
      const btn = screen.getByRole('button');
      fireEvent.pointerDown(btn, { pointerType: 'mouse' });
      await new Promise((r) => setTimeout(r, 30));
      expect(btn).not.toHaveAttribute('style');
    });
  });

  describe('preenchimento', () => {
    it('cresce a partir do cursor e some ao sair', async () => {
      render(
        <Button variant="outline" fill>
          Entrar
        </Button>,
      );
      const btn = screen.getByRole('button');
      setBox(btn, { width: 100, height: 40 });
      const fill = btn.querySelector<HTMLElement>('.btn__fill')!;

      fireEvent.pointerEnter(btn, {
        pointerType: 'mouse',
        clientX: 10,
        clientY: 20,
      });
      await waitFor(() => expect(btn).toHaveAttribute('data-filled'));
      expect(fill.style.left).toBe('10px');
      expect(fill.style.top).toBe('20px');
      // diâmetro que cobre o canto mais distante: 2 × hypot(90, 20)
      expect(parseFloat(fill.style.width)).toBeCloseTo(
        2 * Math.hypot(90, 20),
        1,
      );
      await waitFor(() =>
        expect(clock.gsap.getProperty(fill, 'scale')).toBeCloseTo(1, 2),
      );

      fireEvent.pointerLeave(btn, {
        pointerType: 'mouse',
        clientX: 120,
        clientY: 20,
      });
      await waitFor(() => expect(btn).not.toHaveAttribute('data-filled'));
      await waitFor(() =>
        expect(clock.gsap.getProperty(fill, 'scale')).toBeCloseTo(0, 2),
      );
    });

    // Regressão (medida no Chromium): o círculo é posicionado dentro da
    // borda (caixa de padding), então nascia 2px à direita e abaixo do
    // cursor, e 2px fora do centro no foco. Desconta a borda.
    it('desconta a borda: nasce no cursor e, no foco, no centro', async () => {
      render(
        <Button variant="outline" fill>
          Entrar
        </Button>,
      );
      const btn = screen.getByRole('button');
      setBox(btn, { width: 100, height: 40 });
      Object.defineProperty(btn, 'clientLeft', { value: 2 });
      Object.defineProperty(btn, 'clientTop', { value: 2 });
      const fill = btn.querySelector<HTMLElement>('.btn__fill')!;

      fireEvent.pointerEnter(btn, {
        pointerType: 'mouse',
        clientX: 10,
        clientY: 20,
      });
      await waitFor(() => expect(btn).toHaveAttribute('data-filled'));
      expect(fill.style.left).toBe('8px');
      expect(fill.style.top).toBe('18px');

      fireEvent.pointerLeave(btn, {
        pointerType: 'mouse',
        clientX: 102,
        clientY: 20,
      });
      await waitFor(() => expect(btn).not.toHaveAttribute('data-filled'));
      expect(fill.style.left).toBe('100px');

      vi.spyOn(btn, 'matches').mockReturnValue(true); // :focus-visible
      btn.focus();
      await waitFor(() => expect(btn).toHaveAttribute('data-filled'));
      expect(fill.style.left).toBe('48px');
      expect(fill.style.top).toBe('18px');
    });

    it('toque não preenche (só mouse)', async () => {
      render(
        <Button variant="outline" fill>
          Entrar
        </Button>,
      );
      const btn = screen.getByRole('button');
      fireEvent.pointerEnter(btn, { pointerType: 'touch' });
      await new Promise((r) => setTimeout(r, 30));
      expect(btn).not.toHaveAttribute('data-filled');
    });
  });

  describe('ímã', () => {
    function MagnetForm() {
      const zone = useRef<HTMLFormElement>(null);
      const guard = useRef<HTMLInputElement>(null);
      return (
        <form ref={zone} data-testid="zone">
          <input ref={guard} aria-label="E-mail" />
          <Button type="submit" magnet={{ zone, guard, max: 18 }}>
            Assinar
          </Button>
        </form>
      );
    }

    function setup() {
      render(<MagnetForm />);
      const btn = screen.getByRole('button', { name: 'Assinar' });
      const input = screen.getByRole('textbox', { name: 'E-mail' });
      setBox(btn, { left: 300, top: 0, width: 120, height: 48 });
      setBox(input, { left: 0, top: 0, width: 290, height: 48 });
      return { btn, input, zone: screen.getByTestId('zone') };
    }

    it('segue o cursor sem passar de 18px', async () => {
      const { btn, zone } = setup();
      fireEvent.pointerMove(zone, {
        pointerType: 'mouse',
        clientX: 500,
        clientY: 24,
      });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(18, 1),
      );
    });

    it('não cobre o campo: a borda esquerda para 4px depois dele', async () => {
      const { btn, zone } = setup();
      fireEvent.pointerMove(zone, {
        pointerType: 'mouse',
        clientX: 250,
        clientY: 24,
      });
      // sem o campo, iria a −18; com ele, para em 290 + 4 − 300 = −6
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(-6, 1),
      );
    });

    it('com o cursor sobre o campo, solta', async () => {
      const { btn, input, zone } = setup();
      fireEvent.pointerMove(zone, {
        pointerType: 'mouse',
        clientX: 500,
        clientY: 24,
      });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(18, 1),
      );
      fireEvent.pointerMove(input, {
        pointerType: 'mouse',
        clientX: 100,
        clientY: 24,
      });
      await waitFor(() =>
        expect(clock.gsap.getProperty(btn, 'x')).toBeCloseTo(0, 1),
      );
    });

    it('toque não puxa', async () => {
      const { btn, zone } = setup();
      fireEvent.pointerMove(zone, {
        pointerType: 'touch',
        clientX: 500,
        clientY: 24,
      });
      await new Promise((r) => setTimeout(r, 30));
      expect(clock.gsap.getProperty(btn, 'x')).toBe(0);
    });
  });

  describe('carregando → ✓', () => {
    function Box({
      phase,
      onEnd,
      style,
      flexGrow,
    }: {
      phase: 'idle' | 'busy' | 'done';
      onEnd?: () => void;
      style?: React.CSSProperties;
      flexGrow?: number;
    }) {
      return (
        <div style={{ padding: 0, ...style }}>
          <Button
            size="lg"
            fullWidth
            feedback={phase}
            onFeedbackEnd={onEnd}
            disabled={phase !== 'idle'}
            style={flexGrow ? { flexGrow } : undefined}
          >
            {phase === 'idle' ? 'Entrar' : 'Entrando…'}
          </Button>
        </div>
      );
    }

    function mount(
      width: number,
      extra: Partial<Parameters<typeof Box>[0]> = {},
    ) {
      const onEnd = vi.fn();
      const utils = render(<Box phase="idle" onEnd={onEnd} {...extra} />);
      const btn = screen.getByRole('button');
      setBox(btn, { width, height: 48 });
      Object.defineProperty(btn.parentElement!, 'clientWidth', {
        configurable: true,
        value: width,
      });
      const to = (phase: 'idle' | 'busy' | 'done') =>
        utils.rerender(<Box phase={phase} onEnd={onEnd} {...extra} />);
      return { btn, onEnd, to };
    }

    it('botão estreito de largura cheia vira círculo no centro, com o giro', async () => {
      const { btn, to } = mount(300);
      to('busy');
      expect(btn).toHaveAttribute('aria-busy', 'true');
      await waitFor(() => expect(btn.style.width).toBe('48px'));
      // O raio (altura / 2) não é conferido aqui: no jsdom o GSAP não
      // escreve border-radius nenhum. O círculo é medido no Chromium (report).
      expect(btn.style.marginLeft).toBe('auto');
      expect(btn.style.marginRight).toBe('auto');
      // o pai é bloco: vira flex para a margem automática centralizar
      expect(btn.style.display).toBe('flex');
      expect(btn).toHaveAttribute('data-feedback', 'busy');
      await waitFor(() => expect(spin(btn).style.visibility).toBe('inherit'));
    });

    it('o rótulo some só na opacidade: continua sendo o nome do botão', async () => {
      const { btn, to } = mount(300);
      to('busy');
      await waitFor(() => expect(label(btn).style.opacity).toBe('0'));
      expect(label(btn).style.visibility).not.toBe('hidden');
      expect(screen.getByRole('button', { name: 'Entrando…' })).toBe(btn);
    });

    it('botão largo (≥ 320px) não vira círculo', async () => {
      const { btn, to } = mount(400);
      to('busy');
      await waitFor(() => expect(spin(btn).style.visibility).toBe('inherit'));
      expect(btn.style.width).toBe('400px');
      expect(btn.style.paddingLeft).toBe('');
    });

    it('botão que cresce no flex (dividindo a linha) não vira círculo', async () => {
      const { btn, to } = mount(200, {
        style: { display: 'flex' },
        flexGrow: 1,
      });
      to('busy');
      await waitFor(() => expect(spin(btn).style.visibility).toBe('inherit'));
      expect(btn.style.paddingLeft).toBe('');
      expect(btn.style.width).not.toBe('48px');
    });

    it('done desenha o ✓ em verde e só então chama onFeedbackEnd', async () => {
      const { btn, to, onEnd } = mount(300);
      to('busy');
      to('done');
      await waitFor(() => expect(check(btn).style.visibility).toBe('inherit'));
      expect(btn).not.toHaveAttribute('aria-busy');
      await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
      // a cor anima junto com o ✓; no fim, verde (--clr-success, #059669)
      expect(btn.style.backgroundColor.replace(/\s/g, '')).toMatch(/5,150,105/);
    });

    it('done espera o giro aparecer antes do ✓', async () => {
      const { to, onEnd } = mount(300);
      clock.pause();
      to('busy');
      to('done');
      await new Promise((r) => setTimeout(r, 50));
      expect(onEnd).not.toHaveBeenCalled();
      clock.fast();
      await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    });

    it('erro (volta a idle) desfaz tudo e não chama onFeedbackEnd', async () => {
      const { btn, to, onEnd } = mount(300);
      to('busy');
      await waitFor(() => expect(btn.style.width).toBe('48px'));
      to('idle');
      await waitFor(() => expect(btn.style.width).toBe(''));
      expect(btn.style.paddingLeft).toBe('');
      expect(btn.style.marginLeft).toBe('');
      expect(label(btn).style.opacity).toBe('');
      expect(btn).not.toHaveAttribute('data-feedback');
      expect(onEnd).not.toHaveBeenCalled();
    });
  });
});
