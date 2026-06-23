# BUG-19 — Defeitos de qualidade na tela de busca (4 achados agrupados)

> **Type**: Bug (defect) · _orig. H-01, H-02, H-03, H-04 (REVIEW-PHASE-3)_
> **Severity**: 🟠 High
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

Quatro achados HIGH da revisão de Fase 3 da busca, agrupados por compartilharem a mesma tela e o mesmo PR de correção. Cada um preserva seu código original.

| Cód.     | Observed                                                                                                                                                  | Expected                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **H-01** | `category=NaN`/`foo` na URL virava chip "Editoria: foo" (`FilterChips` lia raw, sem validar). UX-bug latente, não-XSS (React escapa).                     | Categoria inválida na URL é ignorada; nenhum chip espúrio.       |
| **H-02** | `staleTime`/`gcTime` duplicados em dois lugares (`main.tsx` + `useSearch.ts`). Coincidiam, mas alterar um lado dessincronizaria o cache.                  | Uma única fonte de verdade para os tempos de cache.              |
| **H-03** | `unmark({done: () => mark(...)})` assíncrono podia aninhar `<mark><mark>kpop</mark></mark>` em re-renders rápidos.                                        | Destaque limpo a cada render; sem aninhamento de `<mark>`.       |
| **H-04** | Chip de categoria usava `--clr-primary` em vez do token editorial dedicado (`--clr-cat-*`, validados WCAG AA), embora `data-variant` já estivesse no DOM. | Categoria colorida com o token editorial correto e contraste AA. |

## Steps to reproduce

1. H-01: abrir `/buscar?category=foo` → chip "Editoria: foo" aparece.
2. H-03: digitar e apagar rápido o termo → trechos com `<mark>` aninhado.
3. H-04: inspecionar a cor do chip de categoria → cor primária genérica, não a editorial.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                                     | Where                                         |
| -------- | ------------------------------------------------------ | --------------------------------------------- |
| Feature  | `F-31` — Filtros (autor, editoria, intervalo de datas) | [F-31](../features/F-31-filtros-busca.md)     |
| Feature  | `F-30` — Busca por texto livre (H-02/H-03/H-04)        | [F-30](../features/F-30-busca-texto-livre.md) |
| Epic     | `EP-10` — Busca editorial                              | [EP-10](../epics/EP-10-busca-editorial.md)    |

## Origin ← (where it came from)

- Triaged from review: REVIEW-PHASE-3 da busca editorial (orig. **H-01..H-04**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix Task        | `T30.1.X15` (H-01) · `T30.1.X16` (H-03) · `T30.1.X17` (H-04) · `[front]`                                                                                                      |
| Commit / PR     | `25bb5f9` — fix(buscar): H-01 H-02 H-03 (DRY consts + mark.js cleanup + category guard) · `d45478f` — fix(buscar): H-04 ResultCard categoria com tokens editoriais clr-cat-\* |
| Regression test | testes de `FilterChips` (input inválido), `HighlightedText` (race), `ResultCard` (variant→cor)                                                                                |
