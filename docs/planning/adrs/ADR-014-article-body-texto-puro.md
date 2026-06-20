# ADR-014: Body de artigo é texto puro até JSONField estruturado entrar

## Status

Accepted.

## Context

Auditoria de segurança classificou body livre como **R2 crítico latente**: hoje editor banido pode plantar XSS persistente armado quando alguém ceder à tentação de usar `dangerouslySetInnerHTML`.

## Decision

**Congelar `Article.body` como texto puro** processado por `renderArticleBody` (markdown leve atual). **Negar pedido de "permitir HTML/negrito/links inline"** até existir migração para `JSONField` com blocos tipados (estilo Ghost/Notion). Documentar isso no admin como warning visível.

## Consequences

**Positivas:**

- Vetor XSS persistente fechado para sempre.
- JSONField com renderer por bloco fecha o vetor para sempre (cada renderer escapa próprio conteúdo).

**Trade-off:**

- Sem negrito/itálico inline no curto prazo. Aceito porque produto editorial sobrevive (Pitchfork tipo, não Medium).

## Cross-ref

- Implementação atual: `src/utils/renderArticleBody.tsx` (markdown leve).
- Roadmap futuro: migração para JSONField — sem ID atribuído ainda.
- Fonte: `Improvement-system.md §11.0 ADR-014`.
