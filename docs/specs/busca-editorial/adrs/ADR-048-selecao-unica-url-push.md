# ADR-048: Seleção única por filtro (v1) + estado na URL via `push`

- **Date**: 2026-06-20
- **Status**: Accepted
- **Feature**: F-31 (filtros de busca) · **Tags**: frontend, product, state, ux

## Context

A F-31 introduz filtros de autor/editoria/datas sobre a busca. Duas questões de estado: (1) cardinalidade — 1 ou N valores por filtro? (2) como a seleção interage com o histórico do browser? O backend de busca pronto filtra **um** valor (`author_id = X`, `category_id = Y`); o estado de busca vive na URL (ADR-027).

## Decision

1. **Seleção única por filtro** na v1: 1 autor + 1 editoria + 1 intervalo de datas. Multi-seleção fica **deferida** (reabriria o SQL/serializer de busca — `IN(...)` + param CSV — contradizendo o backend já entregue).
2. **Estado na URL como SSOT**, generalizando `useSearchParamsState` com `setFilter(key,value,{push})` + `clearFilter(keys[])`:
   - **Seleção/remoção de um filtro → `history.push`** (entra no histórico; "Voltar" do browser desfaz o filtro).
   - **Texto livre `q` (search-as-you-type) → `replace`** (não polui histórico em debounce — já era o comportamento).
   - **Texto de lookup do autor → estado local efêmero** (não toca a URL; não re-busca resultados ao digitar).

## Consequences

- ✅ Backend de busca intacto — F-31 fica backend-light (só o endpoint de autores, ADR-046).
- ✅ "Voltar" desfaz filtros de forma intuitiva; URL compartilhável reflete o estado (prepara F-32 deep-linking).
- ✅ Digitar nome de autor não dispara re-fetch dos resultados (termo fora da `canonicalKey`).
- ❌ Sem multi-seleção (ex.: "Música OR Cinema") na v1 — limitação consciente; extensão futura.
- ❌ `clear-all` deve preservar `q` explicitamente (CA21) — coberto por teste.

## Links

- Feature: [F-31-DESIGN.md](../F-31-DESIGN.md) · URL SSOT: ADR-027 · Backend de busca single-value: `services.py:243-280`
