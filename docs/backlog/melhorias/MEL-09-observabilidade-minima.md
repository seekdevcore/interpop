<!-- MELHORIA — observabilidade sobre o backend já existente (logs, erros, healthcheck).
     Não é capacidade de produto; é visibilidade operacional sobre o que já roda. -->

# MEL-09 — Observabilidade mínima do backend

> **Tipo**: Melhoria (observabilidade sobre o backend existente)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: o backend que já roda — logging, tratamento de erros silenciosos, healthcheck, métricas
> **Origem**: [ADR-013](../../planning/adrs/ADR-013-observability-gate.md) · §11.2 (A2, A27–A30) do [Improvement-system.md](../../planning/Improvement-system.md)
> **Prioridade**: 🟠 Alta (gate de go-live — ADR-013)
> **Status**: 📝 Proposto

---

## Descrição (visão de produto)

O backend já funciona, mas é **cego**: há mais de oito `try/except: pass` que engolem erros silenciosamente (um deles mascarou um bug crítico de sessão por semanas), os logs são strings opacas no journald e não há um endpoint que diga "estou vivo e saudável". Esta melhoria não adiciona recurso de produto — ela **dá visão ao que já existe**: logs estruturados em JSON, captura de exceções num serviço de erros (Sentry, com filtro de dados pessoais), um healthcheck que Nginx e monitores externos consultam, e métricas de latência/fila. É a diferença entre descobrir um problema pelo painel e descobri-lo quando o leitor simplesmente para de voltar.

## O que melhora (rastreabilidade ↑)

| Já existe                                                  | O que muda                                        | Decisão de fundo                                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Backend com `except: pass`, logs em texto, sem healthcheck | Logs JSON, erros capturados, `/healthz`, métricas | [ADR-013](../../planning/adrs/ADR-013-observability-gate.md) · [RNF-availability](../../requirements/RNF/RNF-availability.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                             | Como verificar                                              | Status        |
| -------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------- |
| **CA01** | Nenhum bloco engole exceção silenciosamente; todo `except` registra com `logger.warning(..., exc_info=True)`         | `grep` por `except Exception: pass` no `apps/` retorna zero | ⏳            |
| **CA02** | Os logs saem em JSON estruturado, com nível por ambiente (INFO+ em prod, DEBUG em dev)                               | Inspecionar saída de log; campos estruturados presentes     | ⏳            |
| **CA03** | Exceções não tratadas são capturadas num serviço de erros, com dados pessoais (email/senha) filtrados antes do envio | Forçar erro → evento aparece no Sentry sem PII              | ⏳            |
| **CA04** | `GET /api/v1/healthz/` responde status, versão (git sha) e saúde de DB e Redis com checagem rápida                   | `curl /healthz/` retorna `{status, version, db, redis}`     | ⏳            |
| **CA05** | Existe endpoint de métricas com latência p50/p95/p99 por endpoint, profundidade de fila e taxa de acerto de cache    | Scrape do `/metrics` retorna as séries                      | ⏳ (pós-fila) |

## User Stories

### US-09.1 — Enxergar erros antes do usuário reclamar

> **Como** operador da plataforma
> **Quero** que erros apareçam em logs estruturados e num painel de erros
> **Para** descobrir e corrigir problemas antes que o leitor simplesmente vá embora.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA01, CA02, CA03 · **Persona**: operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Visibilidade de erros
  Cenário: Erro deixa rastro estruturado
    Dado um bloco de código que antes engolia a exceção
    Quando uma exceção ocorre ali
    Então um log JSON com stack trace é registrado, não silêncio

  Cenário: Erro vai ao painel sem dados pessoais
    Dado que uma exceção não tratada acontece num request com email do usuário
    Quando o evento é enviado ao serviço de erros
    Então o email e a senha foram removidos antes do envio
```

### US-09.2 — Saber que o sistema está vivo

> **Como** Nginx e monitor externo
> **Quero** um endpoint de saúde rápido e confiável
> **Para** detectar queda de DB/Redis e acionar rollback/alerta automaticamente.

- **Prioridade**: 🟠 · **Estimativa**: 2 SP · **Status**: ⏳
- **CAs cobertos**: CA04 · **Persona**: operação / monitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Healthcheck
  Cenário: Banco indisponível é reportado
    Dado que o Postgres está fora do ar
    Quando o monitor consulta /api/v1/healthz/
    Então a resposta indica db diferente de "ok"
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                            | Camada  | Commit | Status |
| -------- | ----------------------------------------------------------------------------------------------- | ------- | ------ | ------ |
| T-09.1.1 | `[back]` Substituir todo `except Exception: pass` por `logger.warning(..., exc_info=True)` (A2) | Backend | —      | ⏳     |
| T-09.1.2 | `[back]` `LOGGING` em `base.py` + `python-json-logger`; níveis por ambiente (A27)               | Backend | —      | ⏳     |
| T-09.1.3 | `[back]` `sentry-sdk[django]` + DSN via env; `before_send` filtra PII (A28)                     | Backend | —      | ⏳     |
| T-09.2.1 | `[back]` `GET /api/v1/healthz/` com `SELECT 1` + `redis.ping()` + git sha (A29)                 | Backend | —      | ⏳     |
| T-09.2.2 | `[back]` `django-prometheus` + `/metrics`: latências, queue depth, cache hit rate (A30)         | Backend | —      | ⏳     |

## ADRs relacionadas

[ADR-013 — Observabilidade mínima como gate de go-live](../../planning/adrs/ADR-013-observability-gate.md).
