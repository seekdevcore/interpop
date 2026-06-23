<!-- MELHORIA — caminho de escalabilidade do banco já existente (Postgres local no VPS).
     Modelada como UMA melhoria com ETAPAS gatilhadas por métrica, conforme ADR-016. -->

# MEL-08 — Caminho de escalabilidade do Postgres

> **Tipo**: Melhoria (escalabilidade do banco existente — etapas gatilhadas por métrica)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: o banco já existente (Postgres local no VPS, `production.py`) — sem trocar de tecnologia
> **Origem**: [ADR-016 §"Caminho de escalabilidade"](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) · §11.7 B14 do [Improvement-system.md](../../planning/Improvement-system.md)
> **Prioridade**: ⚪ Baixa (etapas iniciais 🟡; só sobem sob gatilho medido)
> **Status**: 📝 Proposto (etapas dormentes até o gatilho disparar)

---

## Descrição (visão de produto)

O Interpop decidiu manter **Postgres local no VPS** (ADR-016, com Supabase formalmente rejeitado), e a escala futura virá por **cache + scaling vertical**, não por banco gerenciado. Esta melhoria materializa o **caminho de escalabilidade que a ADR-016 desenhou**, como uma sequência de etapas que só são acionadas **quando uma métrica real disparar** — nunca por antecipação. Não é capacidade nova de produto: é robustez do banco existente, modelada como degraus que se sobe um de cada vez. Cada etapa tem seu próprio gatilho medido, para que ninguém otimize cedo nem tarde demais.

> **Por que é uma só melhoria com etapas**: as etapas compartilham o mesmo objetivo (aguentar até ~100k MAU sem trocar de tecnologia) e a mesma decisão de fundo (ADR-016). Modelá-las como sub-itens preserva a ordem e os gatilhos.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                      | O que muda                                                 | Decisão de fundo                                                                       |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Postgres local no VPS (`HOST=localhost`, `CONN_MAX_AGE=60`, `sslmode=require`) | Pooling → replica de leitura sob gatilho, sem trocar de DB | [ADR-016](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) |

## Critérios de Aceitação (CAs) — uma etapa por degrau

| ID       | Critério (etapa)                                                                                | Gatilho de acionamento                                                          | Status                                                      |
| -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **CA01** | Cache de leitura (Redis) absorve a maioria das leituras repetidas — **degrau 0**, pré-requisito | Antes de qualquer escala de DB                                                  | ⏳ (ver [MEL-06](./MEL-06-cache-leitura-editorial.md))      |
| **CA02** | `view_count` sai de coluna write-heavy para contador Redis com flush periódico                  | Contagem de views competindo com o read-path                                    | ⏳ (ver [MEL-06](./MEL-06-cache-leitura-editorial.md) CA06) |
| **CA03** | **PgBouncer local** (transaction pooling) instalado e ativo                                     | Número de workers/conexões crescer a ponto de o overhead pesar                  | ⏳                                                          |
| **CA04** | Upgrade vertical para KVM 2 (8 GB) avaliado e aplicado se necessário                            | >30k MAU sustentado **ou** RAM apertada com Redis+Celery no mesmo box (ADR-005) | ⏳                                                          |
| **CA05** | **Read replica** em box dedicado, com views read-only de admin roteadas para ela                | Cache hit ratio caindo **E** CPU de DB sustentada >70% (gatilho duplo, ADR-016) | ⏳                                                          |

## User Stories

### US-08.1 — Pooling de conexões quando os workers crescerem

> **Como** operador da plataforma
> **Quero** reduzir o overhead de conexão do Postgres com pooling
> **Para** suportar mais workers sem esgotar conexões do banco.

- **Prioridade**: 🟡 · **Estimativa**: 3 SP · **Status**: ⏳
- **CAs cobertos**: CA03 · **Persona**: operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Pooling de conexões
  Cenário: Pico de workers sem esgotar conexões
    Dado que o número de workers gunicorn aumentou
    Quando há um pico de requisições simultâneas
    Então o PgBouncer multiplexa as conexões e o Postgres não esgota o limite
```

### US-08.2 — Isolar leitura pesada do admin em réplica

> **Como** operador da plataforma
> **Quero** rotear queries pesadas do admin para uma réplica de leitura
> **Para** que o painel de métricas não bloqueie a leitura pública de artigos.

- **Prioridade**: ⚪ · **Estimativa**: 8 SP · **Status**: ⏳ (dormente até gatilho duplo)
- **CAs cobertos**: CA05 · **Persona**: operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Read replica
  Cenário: Métricas pesadas não competem com a leitura
    Dado que existe uma réplica de leitura ativa
    Quando um admin abre o painel de métricas pesado
    Então as queries vão para a réplica, sem competir com a listagem pública
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                             | Camada  | Commit | Status |
| -------- | ------------------------------------------------------------------------------------------------ | ------- | ------ | ------ |
| T-08.1.1 | `[infra]` Instalar e configurar PgBouncer local (transaction pooling) (ADR-016 degrau 2)         | Infra   | —      | ⏳     |
| T-08.2.1 | `[infra]` Postgres streaming replication: master KVM 1 + replica em VPS Hostinger dedicado (B14) | Infra   | —      | ⏳     |
| T-08.2.2 | `[back]` `DATABASES['replica']` + `using='replica'` nas views read-only de admin (B14)           | Backend | —      | ⏳     |
| TX-04    | `[infra]` Monitorar cache hit ratio + CPU do DB para acionar o gatilho de réplica (ADR-016)      | Infra   | —      | ⏳     |

## ADRs relacionadas

[ADR-016 — Postgres local no VPS confirmado](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) (define o caminho e os gatilhos) · [ADR-015 — Avaliação de Supabase adiada](../../planning/adrs/ADR-015-supabase-evaluation-deferred.md) · [ADR-005 — Hostinger KVM 1 com upgrade condicional](../../planning/adrs/ADR-005-hostinger-kvm1.md). O degrau 0 (cache) vive em [MEL-06](./MEL-06-cache-leitura-editorial.md).
