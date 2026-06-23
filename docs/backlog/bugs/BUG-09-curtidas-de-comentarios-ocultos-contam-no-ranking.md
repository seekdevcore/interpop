# BUG-09 — Curtidas de comentários ocultos inflam o ranking de artigos

> **Type**: Bug (defect)
> **Severity**: 🟡 Medium
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 3 · **Reported**: 28/05/2026

---

## Defect (observed × expected)

- **Observed**: no ranking por artigo, `comment_count` já filtrava `is_deleted=False`, mas `like_count` contava curtidas de comentários ocultos (soft-deleted) — inflando a métrica de engajamento.
- **Expected**: curtidas de comentários removidos não contam no engajamento; o ranking reflete apenas conteúdo visível.

## Steps to reproduce

1. Curtir comentários em um artigo.
2. Soft-deletar esses comentários.
3. `like_count` do artigo ainda inclui as curtidas dos comentários ocultos.

## Causa raiz (curto)

Agregação de `like_count` no ranking per-article sem filtro `comment__is_deleted=False`.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                  | Where                                              |
| -------- | ----------------------------------- | -------------------------------------------------- |
| Feature  | `F-20` — Comentários e curtidas     | [F-20](../features/F-20-comentarios-e-curtidas.md) |
| Epic     | `EP-03` — Engajamento da comunidade | [EP-03](../epics/EP-03-engajamento-comunidade.md)  |

## Origin ← (where it came from)

- Direct report.

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                        |
| --------------- | -------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                         |
| Commit / PR     | `456084a` — fix(metrics): like_count ignora curtidas de comentários soft-deleted |
| Regression test | suite de métricas — curtidas de comentário oculto excluídas do agregado          |
