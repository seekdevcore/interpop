# TX-tooling — Padronização de lint, formatação e hooks de commit

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling (frontend)
> **Status**: ✅ Done
> **Sprint**: 1 (setup)

---

## What & why

Estabelecer a higiene de código do frontend: **Prettier** (`.prettierrc` + `.prettierignore`), **Husky** + **lint-staged** (formatação automática no pre-commit), **commitlint** + commit-msg hook (Conventional Commits) e ajuste de regras de **ESLint** pré-existentes. Esses gates rodam local e na esteira (o `prettier --check` é gate de PR). Configuração de tooling não é entregável de cliente → não é Feature, é `TX`. Requer Node ≥ 20 para os hooks (listr2 quebra em Node 18 — registrado no STATE).

> Toolchain de qualidade do repositório inteiro → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ↑ motivated by | regra de qualidade de código do projeto (Conventional Commits, formato puro) · [Improvement-system §A (lint/format)](../../../planning/Improvement-system.md)                                                                                    |
| ↓ delivered by | `0b38b7f` configurar Prettier + Husky + lint-staged · `7223f3a` aplicar Prettier ao codebase · `d77d914` rebaixar 2 rules ESLint para warn · `d47001d` ativa commitlint + commit-msg hook · `905897b` / `924c5b5` prettier --write (fix de gate) |

> Done = Prettier/ESLint/Husky/lint-staged/commitlint ativos; `prettier --check` é gate verde de PR.
