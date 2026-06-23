# TX-S16 — Atualização automática de dependências

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Infra (CI) / Security
> **Status**: ✅ Done
> **Sprint**: 1–2 (Fase B)

---

## What & why

Ligar o **Dependabot** para `backend/uv.lock`, `package-lock.json` e GitHub Actions, com schedule semanal, apontado para `develop` (alinhado ao CONTRIBUTING). Mantém o supply chain atualizado sem trabalho manual e abre PRs de bump revisáveis. Inclui o ajuste fino de `ignore` (django-filter major travado até subir Django para 5.2) e a sincronização do `uv.lock` ↔ `requirements.txt` que cada bump exige. É o item **S16** do Improvement-system.

> Higiene de dependências do repositório inteiro → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | [Improvement-system §S16 / §S17 / ADR-006](../../../planning/Improvement-system.md) · OWASP A06                                                                                                                      |
| ↓ delivered by | `1fe7920` Sec: Fase B/3 — S15 security workflow + S16 Dependabot · `4de2009` aponta Dependabot para develop · `d3ff928` ignora django-filter major até subir django · `65e40b9` corrige comentário do dependabot.yml |

> Done = `.github/dependabot.yml` ativo (pip/uv + npm + actions), schedule weekly. Ver [TX-deps](TX-deps-sincronizacao-uv-requirements.md) para o follow-up de sincronização de lock.
