# BUG-25 — Editor conseguia alterar ou excluir artigo de outro editor pela API

> **Type**: Bug (defect) · _defeito de autorização (IDOR) — CWE-639_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 3 · **Reported**: 28/05/2026

---

## Defect (observed × expected)

- **Observed**: `ArticleDetailView` não tinha autorização em nível de objeto. Qualquer editor conseguia editar/excluir o artigo de OUTRO editor direto pela API — a restrição existia só no frontend, trivial de burlar. Além disso, capa e legenda de capa não eram obrigatórias na criação, e a listagem perdia a ordenação quando `annotate(Count)` injetava `GROUP BY`.
- **Expected**: só o dono do artigo (ou admin) pode editá-lo/excluí-lo; capa+legenda obrigatórias; listagem sempre ordenada de forma determinística.

## Steps to reproduce

1. Logar como editor A.
2. Via API, enviar PATCH/DELETE no artigo do editor B.
3. A operação era aceita (autorização ausente no backend).

## Causa raiz (curto)

Sem permission de objeto `IsOwnerOrAdmin` em `ArticleDetailView`; ordenação perdida por `GROUP BY` do `annotate(Count)` sem `.order_by()` explícito.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                       | Where                                                  |
| -------- | ---------------------------------------- | ------------------------------------------------------ |
| Feature  | `F-10` — Publicação e leitura de artigos | [F-10](../features/F-10-publicacao-leitura-artigos.md) |
| Epic     | `EP-02` — Publicação editorial           | [EP-02](../epics/EP-02-publicacao-editorial.md)        |

## Origin ← (where it came from)

- Direct report — auditoria de autorização da API de artigos.

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                       |
| Commit / PR     | `0f43830` — fix(articles): autorização de dono, capa+destaque obrigatórios, paginação ordenada |
| Regression test | suite de articles — editor não-dono recebe 403 em update/delete; listagem ordenada             |
