# ADR-010: Versionamento `/api/v1/` desde JÁ

## Status

Accepted. Implementado (Sprint 1).

## Context

Frontend SPA acoplado a API REST. Sem versionamento, qualquer breaking change futuro (renomear `author` → `authors`, mudar pagination shape) exige migração coordenada SEM feature flag.

## Decision

TODAS as rotas migram de `/api/...` para `/api/v1/...` **ANTES** do go-live em `interpop.cc`. Frontend acompanha em PR único coordenado.

## Consequences

**Positivas:**

- Breaking change futuro pode coexistir como `/api/v2/` com deprecação anunciada.
- Custo de adicionar `v1/` hoje: ~1h. Custo de adicionar depois com produção rodando: dias + downtime.

**Trade-off:**

- Disciplina: nunca subir pra `v2` antes de ter `v1` deprecado com 90 dias de antecedência.

## Cross-ref

- Implementação: `backend/config/urls.py` (prefix `/api/v1/`), `src/services/*` apontam para `/api/v1/`.
- Fonte: `Improvement-system.md §11.0 ADR-010`.
