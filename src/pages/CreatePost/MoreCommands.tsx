import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MORE_COMMANDS } from './commands';

interface MoreCommandsProps {
  onPick: (command: (typeof MORE_COMMANDS)[number]) => void;
  onGuide: () => void;
}

export function MoreCommands({ onPick, onGuide }: MoreCommandsProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div
      ref={root}
      className="editor-more"
      onKeyDown={(event) => {
        if (!open || event.key !== 'Escape') return;
        setOpen(false);
        toggle.current?.focus();
      }}
      onBlur={(event) => {
        const to = event.relatedTarget;
        if (to && !event.currentTarget.contains(to)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="editor-toolbar__more"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        Mais comandos
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          className="editor-more__panel"
          role="group"
          aria-label="Mais comandos"
        >
          <button
            type="button"
            className="editor-more__guide"
            onClick={() => {
              setOpen(false);
              // O guia devolve o foco a quem o tinha ao abrir.
              toggle.current?.focus();
              onGuide();
            }}
          >
            Ver guia completo
          </button>
          {MORE_COMMANDS.map((command) => (
            <button
              key={command.label}
              type="button"
              onClick={() => {
                setOpen(false);
                onPick(command);
              }}
            >
              <span>{command.label}</span>{' '}
              <code>{command.text.replace('|', '').split('\n')[0]}</code>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
