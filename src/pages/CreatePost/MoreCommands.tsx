import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { MORE_COMMANDS, type Command } from './commands';

interface MoreCommandsProps {
  onPick: (command: Command) => void;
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
          <div className="editor-more__head">
            <strong>Mais comandos</strong>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                // O guia devolve o foco a quem o tinha ao abrir.
                toggle.current?.focus();
                onGuide();
              }}
            >
              Ver guia completo
            </button>
          </div>
          {MORE_COMMANDS.map(({ title, items }, index) => (
            <div
              key={title}
              className="editor-more__group"
              role="group"
              aria-labelledby={`${panelId}-${index}`}
            >
              <span id={`${panelId}-${index}`}>{title}</span>
              {items.map((command) => (
                <button
                  key={command.label}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPick(command);
                  }}
                >
                  <span>
                    <strong>{command.label}</strong> <code>{command.hint}</code>
                  </span>
                  <Plus size={13} aria-hidden="true" />
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
