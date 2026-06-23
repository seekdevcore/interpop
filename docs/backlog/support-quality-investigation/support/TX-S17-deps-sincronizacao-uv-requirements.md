# TX-S17 — Sincronização do lockfile uv ↔ requirements

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Infra (build) / Tooling
> **Status**: ✅ Done (recorrente)
> **Sprint**: 1+ (recorrente a cada bump)

---

## What & why

Manter `backend/uv.lock` e `backend/requirements.txt` em sincronia. O projeto adota `uv` como padrão (não `pip`/`venv`), mas mantém um `requirements.txt` exportado para tooling externo que ainda o exige. Cada bump do Dependabot, cada merge de PR de dependência e o `uv sync --frozen` de deploy dependem de o lock estar coerente. O item **S17** do Improvement-system (`uv export --hashes` para verificação de supply chain) também vive aqui. É trabalho recorrente de manutenção do build, não entrega de produto.

> Manutenção do build do projeto inteiro → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | preferência de toolchain `uv` (CLAUDE.md global) · [Improvement-system §S17](../../../planning/Improvement-system.md) · pareia com [TX-S16](TX-S16-dependabot.md)                                          |
| ↓ delivered by | `7425153` fix(deps): regenera backend/requirements.txt sincronizado com uv.lock · `dbb88cb` / `ae60234` / `8218cc9` sincroniza uv.lock + requirements.txt após merges · `8ff5461` corrige workflow uv lock |

> Done (por iteração) = `uv.lock` resolve e `requirements.txt` exportado bate com o lock; `uv sync --frozen` passa em CI/deploy.
