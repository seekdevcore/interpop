# ADR-002: Tags pré-cadastradas (não livres)

## Status

Accepted.

## Context

Taxonomia de tags em produto editorial precisa de consistência para gerar páginas de tag indexáveis (SEO). Tag livre por redator gera variantes ("Brasil", "brasil", "Br") que matam descoberta orgânica.

## Decision

Taxonomia geopolítica gerenciada por admin Django; redatores escolhem entre ~35 tags pré-existentes nos 4 eixos definidos (§4 do Improvement-system).

## Consequences

**Positivas:**

- Páginas de tag têm cobertura semântica clara → Google indexa cluster.
- Curadoria editorial consistente desde o primeiro artigo.

**Trade-off:**

- Redator perde flexibilidade de "criar tag nova" — mitigado por canal informal pra propor adição.
- Liberar tag livre depois requer UI de "sugerir nova tag" (entra como `is_draft=True` até admin aprovar). NÃO no Sprint 2.

## Cross-ref

- Implementação: Sprint 2 do Improvement-system (`apps/articles/models.py::Tag` quando entrar).
- Fonte: `Improvement-system.md §1.5 ADR-002`.
