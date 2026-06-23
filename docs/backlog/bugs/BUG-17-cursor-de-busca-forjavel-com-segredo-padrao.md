# BUG-17 — Cursor de paginação da busca forjável com segredo padrão em produção

> **Type**: Bug (defect) · _orig. F2-B-03 (REVIEW-PHASE-2)_
> **Severity**: 🔴 Critical
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: `SEARCH_CURSOR_HMAC_SECRET` tinha `default=SECRET_KEY` sem warn nem fail em produção. Um vazamento de `SECRET_KEY` permitiria forjar o cursor (manipular `depth`, burlar a proteção de paginação profunda A3) — CWE-321.
- **Expected**: em produção, o sistema recusa subir (hard-fail) se o segredo HMAC do cursor estiver vazio ou igual a `SECRET_KEY`.

## Steps to reproduce

1. Subir produção sem definir `SEARCH_CURSOR_HMAC_SECRET`.
2. O segredo degrada silenciosamente para `SECRET_KEY`.
3. Quem conhece `SECRET_KEY` consegue assinar cursors arbitrários.

## Causa raiz (curto)

`settings/base.py:437-439` usava `default=SECRET_KEY` sem validação de hard-fail em prod.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                             | Where                                         |
| -------- | ------------------------------ | --------------------------------------------- |
| Feature  | `F-30` — Busca por texto livre | [F-30](../features/F-30-busca-texto-livre.md) |
| Epic     | `EP-10` — Busca editorial      | [EP-10](../epics/EP-10-busca-editorial.md)    |

## Origin ← (where it came from)

- Triaged from review: REVIEW-PHASE-2 + SECURITY-REVIEW da busca editorial (orig. **F2-B-03**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                           |
| Commit / PR     | `96cdad5` — fix(search): F2-B-03 hard-fail HMAC secret igual a SECRET_KEY em prod [REVIEW-PHASE-2] |
| Regression test | teste de settings de produção — `raise ImproperlyConfigured` quando HMAC vazio ou == `SECRET_KEY`  |

> Defeito-padrão **ainda aberto** para o JWT: CONCERNS S-02 pede o mesmo hard-fail para `JWT_SIGNING_KEY` (hoje só o cursor de busca tem essa proteção). Lição registrada em STATE.md §Evitar.
