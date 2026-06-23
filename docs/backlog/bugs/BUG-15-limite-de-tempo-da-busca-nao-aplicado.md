# BUG-15 — Limite de tempo da busca não era aplicado de verdade

> **Type**: Bug (defect) · _orig. F2-B-01 (REVIEW-PHASE-2)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: o `SET LOCAL statement_timeout` rodava em `with connection.cursor()` separado, que fechava a transação implícita; a query real abria OUTRA transação → o timeout não se aplicava (Invariante #12 quebrada). Em consulta de pior caso no índice GIN, a busca podia rodar sem teto de tempo.
- **Expected**: toda consulta de busca respeita o limite de tempo configurado (`statement_timeout`), abortando consultas patológicas — proteção contra exaustão de recurso (CWE-400).

## Steps to reproduce

1. Disparar consulta de busca custosa.
2. Inspecionar `SHOW statement_timeout` dentro da transação da query.
3. O valor configurado não estava ativo na transação real.

## Causa raiz (curto)

`SET LOCAL` em cursor separado (`services.py:341-348`) fecha a TX antes da query real (`:285-287`).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                  | Where                                                           |
| -------- | ----------------------------------- | --------------------------------------------------------------- |
| Feature  | `F-30` — Busca por texto livre      | [F-30](../features/F-30-busca-texto-livre.md)                   |
| Epic     | `EP-10` — Busca editorial           | [EP-10](../epics/EP-10-busca-editorial.md)                      |
| ADR      | ADR-021b (mitigações GIN pior-caso) | [REVIEW-PHASE-2](../../specs/busca-editorial/REVIEW-PHASE-2.md) |

## Origin ← (where it came from)

- Triaged from review: REVIEW-PHASE-2 da busca editorial (orig. **F2-B-01**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                  |
| Commit / PR     | `14649d7` — fix(search): F2-B-01 @transaction.atomic em \_query_postgres [REVIEW-PHASE-2] |
| Regression test | teste de integração Postgres — `SHOW statement_timeout` na mesma TX da query              |
