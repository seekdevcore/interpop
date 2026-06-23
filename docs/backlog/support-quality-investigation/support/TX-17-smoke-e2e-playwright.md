# TX-17 — Smoke navegado da página de busca

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling (E2E) / Frontend
> **Status**: ✅ Done
> **Sprint**: 5

---

## What & why

Encerrar o blocker B-06 ("E2E Playwright não existe → smoke 100% manual") instalando `@playwright/test` e escrevendo o **primeiro smoke navegado** da rota `/buscar`: o sistema sobe, a página responde e os elementos básicos da busca aparecem. Não testa lógica de domínio — é sanity-check de fumaça que dá o chão para os testes E2E de fluxo virem depois (esses, US-bound, vivem como `TNN.M.K`). Artefatos do Playwright (`test-results/`, reports) foram adicionados ao `.gitignore` no mesmo movimento.

> O runner E2E serve o projeto todo (qualquer rota pode ganhar smoke) → infraestrutura `TX`. Os cenários E2E que cobrem **uma** US (input → results → load-more → article) permanecem `T30.1.X21` etc. dentro da US.

## Traceability

| Direction      | Links to                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ↑ motivated by | blocker [B-06](../../../specs/project/STATE.md) · política de testes tipo 5 (E2E) de [`testing-standards.md`](../../../tests/testing-standards.md) · [TEST-STRATEGY §2 (E2E)](../../../specs/busca-editorial/TEST-STRATEGY.md) |
| ↓ delivered by | `8e2ac8f` test(e2e): adiciona @playwright/test + smoke /buscar (TX-17) · `24aec7f` chore(e2e): ignora artefatos do Playwright                                                                                                  |

> Done = `@playwright/test` instalado, smoke `/buscar` verde, artefatos ignorados no git. Habilita os E2E de fluxo (Sprint 5+) e o axe E2E ([QA-04](../qa/QA-04-a11y-axe-core-busca.md)).
