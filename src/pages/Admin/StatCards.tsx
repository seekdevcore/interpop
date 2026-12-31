/** Cartões de número do Painel, com as contagens do banco inteiro. */
import type { LucideIcon } from 'lucide-react';

export interface StatCard {
  label: string;
  /** Sem número (carregando ou com erro), o cartão mostra "—". */
  value: number | undefined;
  Icon: LucideIcon;
  danger?: boolean;
}

interface StatCardsProps {
  cards: StatCard[];
  /** O que dizer se os números não vierem; vazio quando vieram. */
  error: string;
}

export function StatCards({ cards, error }: StatCardsProps) {
  return (
    <>
      {error && (
        <p className="admin__api-error" role="alert">
          {error}
        </p>
      )}
      <div
        className={`admin__stats ${cards.length === 3 ? 'admin__stats--three' : ''}`.trim()}
      >
        {cards.map(({ label, value, Icon, danger }) => (
          <div
            key={label}
            className={`admin__stat-card ${danger ? 'admin__stat-card--danger' : ''}`.trim()}
          >
            <span className="admin__stat-icon">
              <Icon size={20} aria-hidden="true" />
            </span>
            {/* dl/dt/dd: par rótulo→valor é semanticamente uma definição, e o
                WAVE não marca dt/dd como "possible heading". column-reverse
                mantém o valor no topo. */}
            <dl className="admin__stat-text">
              <dt className="admin__stat-label">{label}</dt>
              <dd className="admin__stat-value">
                {value?.toLocaleString('pt-BR') ?? '—'}
              </dd>
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}
