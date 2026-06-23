# BUG-24 — Documentação afirmava existirem artefatos de deploy que não existiam

> **Type**: Bug (defect / doc) · _orig. C9, C10 (reorganization-proposal)_
> **Severity**: 🟢 Low
> **Layer**: Infra (documentação)
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 22/05/2026

---

## Defect (observed × expected)

Dois pontos da documentação afirmavam a existência de artefatos não criados — links 404 e promessa falsa. Agrupados por terem o mesmo fix.

| Cód.    | Observed                                                                                                          | Expected                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **C9**  | `testing-standards.md:181` dizia "já implementado em `scripts/deploy.sh`" e linkava o arquivo (404 — não existe). | Texto reflete a realidade: deploy _planejado_ em `scripts/deploy.sh` (stub futuro).            |
| **C10** | `ci.yml:8-9` dizia que o deploy era outro workflow (`deploy.yml`) que ainda não existia.                          | Comentário aponta para o plano (§A.3 do HOSTING-DEPLOY-PLAN), marcando como ainda inexistente. |

## Steps to reproduce

1. C9: abrir `testing-standards.md`, clicar no link de `scripts/deploy.sh` → 404.
2. C10: ler o cabeçalho de `ci.yml` → referência a `deploy.yml` inexistente.

## Causa raiz (curto)

Documentação descrevia o plano como se fosse realidade ("planning ≠ realidade") — orig. C9/C10.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                                 | Where                                                 |
| -------- | -------------------------------------------------- | ----------------------------------------------------- |
| Feature  | `F-60` — Observability + audit trail (CI/operação) | [F-60](../features/F-60-observability-audit-trail.md) |
| Epic     | `EP-06` — Administração do sistema                 | [EP-06](../epics/EP-06-administracao-sistema.md)      |

## Origin ← (where it came from)

- Direct report — reorganization-proposal (orig. **C9**, **C10**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                     |
| --------------- | ------------------------------------------------------------- |
| Fix Task        | `[back]` (docs/CI)                                            |
| Commit / PR     | `cb4bcfa` — C9+C10: footer-fixes (planning ≠ realidade)       |
| Regression test | revisão de links (sem 404); afirmação alinhada ao estado real |

> Mesma lição de STATE.md §Evitar e de BUG-20: "documentação/commit ≠ contrato — verificar contra o código".
