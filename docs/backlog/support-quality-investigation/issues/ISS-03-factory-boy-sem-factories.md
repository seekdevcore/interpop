# ISS-03 — factory-boy declarada mas sem factories

> **Type**: Issue (triage inbox)
> **Status**: 🏷️ Classified
> **Reporter**: Gabriel Marques (via STATE B-05) · **Reported**: 09/06/2026

---

## Raw report

`factory-boy` está declarada como dependência de teste, mas **não existe nenhum `factories.py`** nos apps. Os testes usam `Model.objects.create(...)` ad-hoc, o que é verboso e frágil quando o schema muda.

## Triage

- **Verdict**: QA (quality) — trabalho de qualidade de teste cross-cutting (test fixtures/data builders).
- **Rationale**: criar `factories.py` por app é hardening da suíte de testes, não feature. Adiado conscientemente até "doer a fixture" (Sprint 5+). Vira uma `QA-NN` (ou Tasks dentro de QA-05) quando ativado.

## Outcome ↓ (what it became — keep the chain)

| Became                  | ID                            | Where                                                                        |
| ----------------------- | ----------------------------- | ---------------------------------------------------------------------------- |
| QA (quality) — a ativar | factories por app (Sprint 5+) | [../../qa/QA-05-gates-de-cobertura.md](../../qa/QA-05-gates-de-cobertura.md) |

> Blocker [B-05](../../../specs/project/STATE.md). Sinalizado no TEST-STRATEGY (factory_boy bulk_create previsto para T30.1.TY2). Quando criado, anexar às atividades de [QA-05](../../qa/QA-05-gates-de-cobertura.md) e mover para `done/`.
