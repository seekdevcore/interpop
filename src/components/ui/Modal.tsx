import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import './Modal.css';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Recebe o foco ao abrir. Sem ele, é o primeiro focável (o "Fechar"). */
  initialFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  initialFocusRef,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  // id único por instância — antes era hardcoded "modal-title", então 2 modais
  // montados juntos colidiam (id duplicado + aria-labelledby ambíguo).
  const titleId = useId();

  // O onClose mais recente vai por ref para o efeito de foco não rodar de novo
  // quando o pai renderiza. Com onClose nas dependências, cada tecla digitada
  // num campo do modal levava o foco para o botão "Fechar" (U22).
  const onCloseRef = useRef(onClose);
  const initialFocus = useRef(initialFocusRef);
  useEffect(() => {
    onCloseRef.current = onClose;
    initialFocus.current = initialFocusRef;
  });

  // Focus management + Esc + scroll lock (C5 / WCAG 2.4.3 do Improvement-system §11.4).
  // - Ao abrir: memoriza foco anterior + move foco pro `initialFocusRef` ou,
  //   sem ele, pro primeiro focusable do modal.
  // - Tab/Shift+Tab fica preso dentro do modal (trap).
  // - Esc fecha.
  // - Ao fechar: foco volta pro elemento que abriu (a11y obrigatória).
  useEffect(() => {
    if (!open) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    // Move foco inicial (próximo tick — Modal acabou de montar).
    const focusFirst = () => {
      const root = modalRef.current;
      if (!root) return;
      const target =
        initialFocus.current?.current ??
        root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      target?.focus();
    };
    const t = window.setTimeout(focusFirst, 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      // Focus trap
      const root = modalRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => !el.hasAttribute('disabled'));
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      // Restaura foco no trigger (ou body se elemento sumiu).
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={modalRef}
        className={`modal modal--${size}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__header">
          <h2 id={titleId}>{title}</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={18} />
          </Button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
