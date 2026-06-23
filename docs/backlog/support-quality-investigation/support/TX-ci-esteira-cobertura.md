# TX-ci — Esteira de integração com gate de cobertura

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Infra (CI)
> **Status**: ✅ Done
> **Sprint**: 1

---

## What & why

Criar o workflow base de CI (`.github/workflows/ci.yml`) que roda `uv run pytest --cov-fail-under=40` em todo PR e **bloqueia o merge** se a cobertura cai abaixo do gate. É a infraestrutura que sustenta a política de testes (§6 do CLAUDE.md): "PR não merge se cobertura DESCE". O gate sobe ~10pp por sprint até 80%. Também hospeda o branch-gate workflow (CONTRIBUTING.md). O workflow em si é apoio transversal; a meta de cobertura é a [QA-05](../qa/QA-05-gates-de-cobertura.md).

> Esteira que serve todos os PRs do projeto → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ↑ motivated by | política de testes §6 ([`testing-standards.md`](../../../tests/testing-standards.md)) · [Improvement-system §A26 (CI gate)](../../../planning/Improvement-system.md) · [QA-05 gates de cobertura](../qa/QA-05-gates-de-cobertura.md) |
| ↓ delivered by | `e11ccf1` CI: workflow GitHub Actions com gate de cobertura ≥40% (A26) · `e3f2914` branch-gate workflow + CONTRIBUTING.md · `cea7b48` gitignore Vitest coverage/                                                                     |

> Done = `ci.yml` roda pytest com `--cov-fail-under` em todo PR e barra o merge quando a cobertura regride.
