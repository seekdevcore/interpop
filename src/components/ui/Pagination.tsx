import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';
import { PAGE_SIZE, lastPageOf } from './pageCount';
import './Pagination.css';

interface PaginationProps {
  /** Página à vista, a partir de 1. */
  page: number;
  /** Total de registros na API, não só os da página. */
  count: number;
  /** Outra página está carregando: os botões esperam. */
  busy?: boolean;
  onPageChange: (page: number) => void;
}

/** Rodapé de lista: "Mostrando 21–40 de 57", "Página 2 de 3" e os botões. */
export function Pagination({
  page,
  count,
  busy = false,
  onPageChange,
}: PaginationProps) {
  if (count === 0) return null;
  const last = lastPageOf(count);
  const format = (n: number) => n.toLocaleString('pt-BR');
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, count);

  return (
    <nav className="pagination" aria-label="Paginação">
      <p>{`Mostrando ${format(from)}–${format(to)} de ${format(count)}`}</p>
      <div className="pagination__pages">
        <Button
          variant="outline"
          size="sm"
          disabled={busy || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          Anterior
        </Button>
        <p>{`Página ${format(page)} de ${format(last)}`}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || page >= last}
          onClick={() => onPageChange(page + 1)}
        >
          Próxima
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
