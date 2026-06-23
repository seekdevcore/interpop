# BUG-10 — Artigo publicado pelo admin some das listas por falta de data

> **Type**: Bug (defect) · _orig. OPS-1_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: ao mudar `status` de `DRAFT` → `PUBLISHED` pelo Django admin, o campo `published_at` ficava `None` (o editor precisava preencher na mão e esquecia quase sempre). Sintomas em produção: ordenação `-published_at` jogava o artigo para o fim das listas; o template de data renderizava vazio (" · " no lugar de " · 8 de junho de 2026"); a busca caía no fallback `-created_at`, perdendo sinal editorial.
- **Expected**: publicar um artigo pelo admin preenche `published_at` automaticamente, e o artigo aparece corretamente datado e ordenado.

## Steps to reproduce

1. No Django admin, abrir um artigo em `DRAFT`.
2. Mudar `status` para `PUBLISHED` e salvar sem preencher `published_at`.
3. Artigo aparece sem data, no fim das listas, e some do topo da busca.

## Causa raiz (curto)

`ArticleAdmin.save_model` não auto-populava `published_at` na transição para `PUBLISHED` (campo `null=True, blank=True`).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                       | Where                                                  |
| -------- | ---------------------------------------- | ------------------------------------------------------ |
| Feature  | `F-10` — Publicação e leitura de artigos | [F-10](../features/F-10-publicacao-leitura-artigos.md) |
| Epic     | `EP-02` — Publicação editorial           | [EP-02](../epics/EP-02-publicacao-editorial.md)        |

## Origin ← (where it came from)

- Direct report — sintomas observados em produção (orig. **OPS-1**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                         |
| --------------- | --------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                          |
| Commit / PR     | `84096eb` — fix(articles): OPS-1 ArticleAdmin.save_model auto-popula published_at |
| Regression test | suite de articles — transição DRAFT→PUBLISHED preenche `published_at`             |
