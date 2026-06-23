# BUG-20 — Tela de busca quebra sem backend e a checagem de acessibilidade prometida não existia

> **Type**: Bug (defect) · _orig. BLOQUEIO-1 e BLOQUEIO-2 (REVIEW-PHASE-3)_
> **Severity**: 🟠 High
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

Dois bloqueios de PR da Fase 3 — regressão de escopo entre o que os commits afirmavam e o que o código entregava. Preservados com código original.

| Cód.           | Observed                                                                                                                                                                        | Expected                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **BLOQUEIO-1** | `src/mocks/handlers/` existia vazio (0 arquivos) apesar de `msw` instalado (~3 MB). Novo dev clonava o repo e `/buscar` mostrava Error sem o backend Django na porta 8000.      | Handlers MSW reais (success / no_results / 429) ativados em DEV, para a tela funcionar localmente sem backend. |
| **BLOQUEIO-2** | O commit declarava "[a11y axe-core]" mas não havia uma única linha de `vitest-axe`/`@axe-core/react` nos testes. A promessa de acessibilidade automatizada (ADR-045) era vazia. | Testes axe-core cobrindo os 5 estados da busca, conforme ADR-045.                                              |

## Steps to reproduce

1. BLOQUEIO-1: clonar o repo, rodar só o frontend (`npm run dev`), abrir `/buscar` → tela de erro.
2. BLOQUEIO-2: `grep -r "vitest-axe\|toHaveNoViolations" src/` → zero ocorrências, apesar do commit alegar o contrário.

## Causa raiz (curto)

Diretório de mocks criado vazio; testes de a11y nunca escritos embora a dependência estivesse instalada e o commit afirmasse cobertura (lição STATE.md §Evitar: "commit message ≠ contrato").

## Traceability ↑ (what this defect VIOLATES)

| Violates             | ID                                                    | Where                                                           |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------------- |
| Critério transversal | Acessibilidade WCAG 2.2 / ADR-045 (axe nos 5 estados) | [REVIEW-PHASE-3](../../specs/busca-editorial/REVIEW-PHASE-3.md) |
| Feature              | `F-30` — Busca por texto livre                        | [F-30](../features/F-30-busca-texto-livre.md)                   |
| Epic                 | `EP-10` — Busca editorial                             | [EP-10](../epics/EP-10-busca-editorial.md)                      |

## Origin ← (where it came from)

- Triaged from review: REVIEW-PHASE-3 da busca editorial (orig. **BLOQUEIO-1**, **BLOQUEIO-2**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix Task        | `T30.1.X12` (MSW) · `T30.1.X13` (axe-core) · `[front]`                                                                                                                                                                                         |
| Commit / PR     | `ffa5150` — feat(buscar): BLOQUEIO-1 MSW handlers + worker DEV-only · `cbb9001` — test(buscar): BLOQUEIO-2 a11y axe-core 12 testes + fix landmark Skeleton [ADR-045] · `2bdf681` — fix(mocks): handler MSW captura cross-origin localhost:8000 |
| Regression test | `src/mocks/handlers/search.ts` (3 cenários) + 12 testes axe-core nos 5 estados — **falhavam/ausentes antes, verdes depois**                                                                                                                    |

> Ao corrigir BLOQUEIO-2, o axe-core pegou um defeito adicional de landmark no `Skeleton`, corrigido no mesmo commit.
