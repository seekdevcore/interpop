# ADR-011: Dark mode como entregável de MVP editorial

## Status

Accepted (pendente — depende de U14/U15/U16 do Improvement-system).

## Context

Produto editorial = leitura longa de artigo. Newsreader (serif do body) tem desenho otimizado pra leitura em dark; fundo branco às 23h é UX hostil. Padrão Substack/NYT/The Verge.

## Decision

Dark mode entra **antes da abertura pública** como:

- Default **respeita `prefers-color-scheme`** (sistema do OS)
- Toggle manual no `NavbarUserMenu`

## Consequences

**Positivas:**

- Sistema de tokens já centralizado (`src/styles/global.css`) — adicionar `:root[data-theme="dark"] { ... }` é ~80 linhas de CSS + 30 linhas de toggle.

**Trade-off:**

- Cada token de cor ganha variante dark. Mais tokens pra manter — aceito porque já estão centralizados.

## Cross-ref

- Tokens base: `src/styles/global.css` (D12 do reorganization-proposal adicionou --clr-{success,error,border}-soft).
- Pendência: U14 (tokens semânticos dark) + U15 (toggle) + U16 (revisão de hardcoded colors).
- Fonte: `Improvement-system.md §11.0 ADR-011`.
