# BUG-22 — HTML inválido, tipo de papel solto e 404 sem identidade editorial

> **Type**: Bug (defect) · _orig. D6, D7, D8 (reorganization-proposal)_
> **Severity**: 🟢 Low
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 22/05/2026

---

## Defect (observed × expected)

Três defeitos pequenos de frontend agrupados por terem sido corrigidos no mesmo commit. Cada um preserva o código original.

| Cód.   | Observed                                                                                            | Expected                                                                                |
| ------ | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **D6** | `ApiArticle.author.role` era `string` solto — typo silencioso em comparações passava no compilador. | Tipo `'dev' \| 'admin' \| 'editor' \| 'user'`, erro de comparação pego em compile-time. |
| **D7** | `<button>` aninhando `<a>` — HTML inválido.                                                         | Marcação semântica válida.                                                              |
| **D8** | Página 404 genérica, sem identidade editorial.                                                      | 404 com identidade editorial do Interpop.                                               |

## Steps to reproduce

1. D6: comparar `author.role === 'admni'` (typo) → compilava sem erro.
2. D7: inspecionar DOM → `<button><a>` inválido.
3. D8: acessar rota inexistente → 404 sem cara do produto.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                                                | Where                                                        |
| -------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| Feature  | `F-10` — Publicação e leitura de artigos (404 + tipagem de autor) | [F-10](../features/F-10-publicacao-leitura-artigos.md)       |
| Feature  | `F-01` — Autenticação JWT (tipo de papel)                         | [F-01](../features/F-01-autenticacao-jwt-cookie-httponly.md) |
| Epic     | `EP-02` / `EP-01`                                                 | [EP-02](../epics/EP-02-publicacao-editorial.md)              |

## Origin ← (where it came from)

- Direct report — reorganization-proposal-2026-05-21 (orig. **D6/D7/D8**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                 |
| --------------- | ------------------------------------------------------------------------- |
| Fix Task        | `[front]`                                                                 |
| Commit / PR     | `350eb15` — fix: D6+D7+D8 — typing role, button>a inválido, 404 editorial |
| Regression test | typecheck (`tsc --noEmit`) cobre D6; verificação manual D7/D8             |
