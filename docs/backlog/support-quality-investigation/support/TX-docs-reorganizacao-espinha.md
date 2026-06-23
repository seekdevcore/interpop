# TX-docs — Reorganização da documentação e espinha de rastreabilidade

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling (docs)
> **Status**: ✅ Done
> **Sprint**: 4 (reorg) · contínuo

---

## What & why

Reorganizar `docs/` na espinha de rastreabilidade da skill `engenharia-de-requisitos`: introduzir `requirements/` (RF/RNF/personas) + `backlog/` (epics/features/sprints) com a hierarquia Epic → Feature → CA · US → BDD → Task, promover os stubs retroativos a documentos completos (6 EPs + 6 RFs + 6 Features) e separar `planning/` de `references/`. Inclui o scaffolder de estrutura (`scaffold-structure.sh`) que materializa a espinha. Documentação não é entregável de cliente → `TX`. O unignore dos ADRs (blocker B-02) é tratado em [ISS-02](../issues/ISS-02-adrs-gitignored-invisiveis.md).

> Estrutura documental do projeto inteiro → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | skill `engenharia-de-requisitos` §0 (espinha `docs/`, RF por módulo, tiering de ADR) · [STATE — naming pt-BR + SDD](../../../specs/project/STATE.md)                                                                                            |
| ↓ delivered by | `97a6b4c` docs(reorg): introduz requirements/ + backlog/ com hierarquia · `e4b8c23` promove stubs para completo — 6 EPs + 6 RFs + 6 Features · `0551fea` reorganizar docs/ em planning/ + references/ · `f60bbc5` consolida docs-reorg (PR #39) |

> Done = espinha `docs/requirements/` + `docs/backlog/` + `docs/planning/` materializada e povoada; PR #39 mergeado.
