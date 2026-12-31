/**
 * Testes do Modal: id do título, botão Fechar, foco e fechamento.
 *
 * Regressão (U22): o efeito de foco dependia de onClose. Com onClose inline,
 * cada tecla num campo do modal renderizava o pai, o efeito rodava de novo e
 * o foco ia para o botão "Fechar": "abc" virava "a", e o espaço fechava.
 *
 * Regressão: o Modal usava id="modal-title" hardcoded. Dois modais montados
 * ao mesmo tempo (ex.: Register tem "Termos" + "Privacidade") colidiam — id
 * duplicado no DOM e aria-labelledby ambíguo, quebrando leitores de tela.
 * Agora cada instância gera um id via useId().
 */
import { createRef, useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '../Modal';

describe('Modal — id único de título', () => {
  it('dois modais abertos têm aria-labelledby distintos e válidos', () => {
    render(
      <>
        <Modal open onClose={() => {}} title="Termos">
          conteúdo A
        </Modal>
        <Modal open onClose={() => {}} title="Privacidade">
          conteúdo B
        </Modal>
      </>,
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);

    const ids = dialogs.map((d) => d.getAttribute('aria-labelledby'));
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBeTruthy();
    // Sem colisão entre instâncias
    expect(ids[0]).not.toBe(ids[1]);

    // Cada aria-labelledby aponta para o h2 correto
    expect(document.getElementById(ids[0]!)).toHaveTextContent('Termos');
    expect(document.getElementById(ids[1]!)).toHaveTextContent('Privacidade');
  });
});

describe('Modal — botão Fechar', () => {
  it('usa ícone SVG decorativo em vez do glifo ✕', () => {
    render(
      <Modal open onClose={() => {}} title="Termos">
        conteúdo
      </Modal>,
    );

    const close = screen.getByRole('button', { name: 'Fechar' });
    expect(close.textContent).not.toContain('✕');
    const svg = close.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });
});

/** Formulário controlado, com onClose inline: cada tecla renderiza o pai. */
function ReasonForm({ onClosed }: { onClosed?: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Modal
        open={open}
        onClose={() => {
          onClosed?.(reason);
          setOpen(false);
        }}
        title="Banir"
        footer={<button type="button">Confirmar</button>}
      >
        <label htmlFor="reason">Motivo</label>
        <textarea
          id="reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>
    </>
  );
}

async function openForm(onClosed?: (reason: string) => void) {
  const user = userEvent.setup();
  render(<ReasonForm onClosed={onClosed} />);
  const trigger = screen.getByRole('button', { name: 'Abrir' });
  await user.click(trigger);
  const close = screen.getByRole('button', { name: 'Fechar' });
  await waitFor(() => expect(close).toHaveFocus());
  return { user, trigger, close, field: screen.getByLabelText('Motivo') };
}

describe('Modal — foco inicial', () => {
  it('vai para o elemento escolhido, e não para o "Fechar"', async () => {
    const cancelRef = createRef<HTMLButtonElement>();
    render(
      <Modal
        open
        onClose={() => {}}
        title="Excluir"
        initialFocusRef={cancelRef}
        footer={
          <button type="button" ref={cancelRef}>
            Cancelar
          </button>
        }
      >
        Tem certeza?
      </Modal>,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus(),
    );
  });
});

describe('Modal — foco ao digitar (U22)', () => {
  it('mantém o foco no campo e aceita o texto inteiro, com espaços', async () => {
    const { user, field } = await openForm();

    await user.click(field);
    await user.keyboard('abc de fg');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(field).toHaveValue('abc de fg');
    expect(field).toHaveFocus();
  });

  it('Esc depois de digitar chama o onClose mais recente', async () => {
    const onClosed = vi.fn();
    const { user, field } = await openForm(onClosed);

    await user.click(field);
    await user.keyboard('abc');
    await user.keyboard('{Escape}');

    expect(onClosed).toHaveBeenCalledExactlyOnceWith('abc');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('devolve o foco a quem abriu, mesmo depois de digitar', async () => {
    const { user, trigger, field } = await openForm();

    await user.click(field);
    await user.keyboard('abc');
    await user.keyboard('{Escape}');

    expect(trigger).toHaveFocus();
  });
});

describe('Modal — teclado e fechamento', () => {
  it('Tab e Shift+Tab ficam presos dentro do modal', async () => {
    const { user, close, field } = await openForm();
    const confirm = screen.getByRole('button', { name: 'Confirmar' });

    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(field).toHaveFocus();
  });

  it('clique fora fecha e devolve o foco; clique dentro não fecha', async () => {
    const { user, trigger } = await openForm();

    await user.click(screen.getByRole('heading', { name: 'Banir' }));
    const backdrop = screen.getByRole('dialog');
    expect(backdrop).toBeInTheDocument();

    await user.click(backdrop);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('trava a rolagem da página só enquanto está aberto', async () => {
    const { user } = await openForm();
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
  });
});
