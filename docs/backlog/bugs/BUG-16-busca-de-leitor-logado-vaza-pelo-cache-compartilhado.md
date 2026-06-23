# BUG-16 — Resultado de busca de leitor logado pode vazar pelo cache compartilhado

> **Type**: Bug (defect) · _orig. F2-B-02 (REVIEW-PHASE-2)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: o endpoint de busca devolvia `Cache-Control: public` + `Vary: Authorization` mesmo para autenticados. Como o Interpop usa cookie httpOnly (o header `Authorization` não é enviado), a CDN podia mesclar respostas de anônimo e de usuário no mesmo cache (CWE-524). Hoje "seguro" só porque a resposta é function-pure; qualquer regressão futura vazaria entre tiers.
- **Expected**: resposta de busca para leitor autenticado é marcada `private`; só anônimo recebe `public` cacheável.

## Steps to reproduce

1. Fazer busca autenticado (cookie httpOnly).
2. Inspecionar headers de cache da resposta.
3. `Cache-Control: public` com `Vary: Authorization` sem efeito → potencial merge de tier na CDN.

## Causa raiz (curto)

`_apply_cache_headers` não diferenciava anônimo de autenticado (`views.py:48-53`); `Vary: Authorization` é inócuo com auth por cookie.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                        | Where                                                           |
| -------- | ----------------------------------------- | --------------------------------------------------------------- |
| Feature  | `F-30` — Busca por texto livre            | [F-30](../features/F-30-busca-texto-livre.md)                   |
| Epic     | `EP-10` — Busca editorial                 | [EP-10](../epics/EP-10-busca-editorial.md)                      |
| ADR      | ADR-023 (endpoint + cache headers + Vary) | [REVIEW-PHASE-2](../../specs/busca-editorial/REVIEW-PHASE-2.md) |

## Origin ← (where it came from)

- Triaged from review: REVIEW-PHASE-2 da busca editorial (orig. **F2-B-02**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                |
| --------------- | ---------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                 |
| Commit / PR     | `2362305` — fix(search): F2-B-02 Cache-Control private para autenticado [REVIEW-PHASE-2] |
| Regression test | teste de headers — autenticado recebe `private`, anônimo `public`                        |
