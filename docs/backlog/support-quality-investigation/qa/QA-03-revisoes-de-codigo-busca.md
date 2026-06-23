# QA-03 — Campanha de revisão de código da busca (3 fases)

> **Type**: Q&A (quality activity)
> **Category**: code review
> **Layer**: Cross
> **Status**: ✅ Done (APROVADO COM RESSALVAS)
> **Sprint**: 4

---

## Quality objective

Conduzir as **três fases de code review** da busca editorial — uma por etapa de implementação, com fix inline (não acumular dívida): REVIEW-PHASE-1 (achados gerais), REVIEW-PHASE-2 (backend: transação atômica, Cache-Control, hard-fail de segredo) e REVIEW-PHASE-3 (frontend: DRY de constantes, cleanup do mark.js, guarda de categoria — APROVADO COM RESSALVAS, 2 BLOQUEIOs + 4 HIGHs). Lição dura capturada no STATE: o BLOQUEIO-2 pegou um commit que **mentia** ("[a11y axe-core]" sem nenhum import) — commit message não é contrato.

## Traceability ↑ (what it verifies)

| Verifies        | ID           | Where                                               |
| --------------- | ------------ | --------------------------------------------------- |
| Feature coberta | F-30 (EP-10) | [busca-editorial/](../../../specs/busca-editorial/) |
| Estratégia-mãe  | —            | [QA-02](QA-02-estrategia-de-teste-da-busca.md)      |

## Activity & artifacts ↓ (what it produces)

| Artifact       | Reference                                                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review fase 1  | `docs/specs/busca-editorial/REVIEW-PHASE-1.md`                                                                                                                                   |
| Review fase 2  | `docs/specs/busca-editorial/REVIEW-PHASE-2.md` — fixes `14649d7` F2-B-01 @transaction.atomic · `2362305` F2-B-02 Cache-Control private · `96cdad5` F2-B-03 hard-fail HMAC secret |
| Review fase 3  | `docs/specs/busca-editorial/REVIEW-PHASE-3.md` — `6633dc2` aprovado com ressalvas · `25bb5f9` H-01/H-02/H-03 · `cbb9001` BLOQUEIO-2 a11y axe-core (12 testes)                    |
| Defects raised | F2-B-01/02/03 (fixados inline); BLOQUEIO-2 (commit que mentia)                                                                                                                   |

> Os fixes de segurança alocados a partir do SECURITY-REVIEW vivem em [QA-07](QA-07-tipos-de-teste-avancados-busca.md) e no BACKLOG da busca (T30.4.X\*).
