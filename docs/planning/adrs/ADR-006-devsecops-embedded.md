# ADR-006: DevSecOps embedded (não Sprint 5 separado)

## Status

Accepted. Implementação em curso (Fase B do reorganization-proposal fechou Sprint 1 de security).

## Context

Segurança tratada como sprint dedicado posterior vira "política de papel" — gate ignorado por pressão de feature work.

## Decision

Trabalho de segurança **distribuído nos 4 sprints existentes**, com gates de cada sprint incluindo entregáveis security complementares ao trabalho funcional.

## Consequences

**Positivas:**

- Sprint 1: +5 itens security (S1-S9, gates de deploy).
- Sprint 2: +2 itens.
- Sprint 3: +4 itens.
- Sprint 4: +5 itens.
- Total: **16 entregáveis embedded** + 2 backlog (§6.5) + 6 quick wins (§6.6).

**Trade-off:**

- Cada sprint demora ~15-20% mais que se ignorasse security. Aceitável — sprint sem security é débito futuro maior.

## Cross-ref

- Fase B do reorganization-proposal fechou S3+S4+S7+S8+S9+S15+S16.
- Detalhe sprint a sprint: `Improvement-system.md §11.6`.
- Fonte: `Improvement-system.md §1.5 ADR-006`.
