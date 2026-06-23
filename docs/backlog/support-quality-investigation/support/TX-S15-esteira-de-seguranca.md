# TX-S15 — Esteira de segurança na integração contínua

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Infra (CI) / Security
> **Status**: ✅ Done
> **Sprint**: 1–2 (Fase B)

---

## What & why

Montar o workflow `.github/workflows/security.yml` com os scanners de segurança que devem rodar em todo PR/push: **gitleaks** (secret scan), **pip-audit** + **npm audit** (dependências vulneráveis), **bandit -ll** e **semgrep** (`p/django`, `p/javascript`). Política: falha o merge em severidade ≥ MEDIUM. Sem esse gate, OWASP A06 (componentes vulneráveis) e vazamento de segredo passam silenciosos. É o item **S15** do Improvement-system materializado como tarefa de apoio.

> Serve a higiene de segurança do repositório inteiro → `TX`, não US-bound.

## Traceability

| Direction      | Links to                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ↑ motivated by | [Improvement-system §S15 / §5.5 / ADR-006 DevSecOps embedded](../../../planning/Improvement-system.md) · [ADR-006](../../../planning/adrs/ADR-006-devsecops-embedded.md) |
| ↓ delivered by | `1fe7920` Sec: Fase B/3 — S15 security workflow + S16 Dependabot                                                                                                         |

> Done = `security.yml` rodando gitleaks + pip-audit + npm audit + bandit + semgrep em PR, bloqueando em severidade ≥ MEDIUM. Pareia com [TX-S16](TX-S16-dependabot.md).
