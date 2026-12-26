/** Busca das listas do Painel: espera a pessoa parar de digitar. */
import { useEffect, useEffectEvent, useState } from 'react';
import { Search } from 'lucide-react';

const TYPING_PAUSE_MS = 300;

interface ListSearchProps {
  /** Busca que está no endereço. */
  value: string;
  onSearch: (term: string) => void;
  /** Só admin e dev buscam por e-mail (U11). */
  byEmail: boolean;
}

export function ListSearch({ value, onSearch, byEmail }: ListSearchProps) {
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);

  // O endereço mudou. Se não foi por esta caixa (Voltar, por exemplo), ela
  // acompanha; se foi, fica como está, para não apagar o que veio depois.
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }

  const send = useEffectEvent((term: string) => {
    setSent(term);
    onSearch(term);
  });

  useEffect(() => {
    const term = text.trim();
    if (term === sent) return;
    const timer = setTimeout(() => send(term), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, sent]);

  return (
    <div className="admin__search">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        placeholder={
          byEmail ? 'Buscar por nome ou e-mail...' : 'Buscar por nome ou @...'
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Buscar usuário"
      />
    </div>
  );
}
