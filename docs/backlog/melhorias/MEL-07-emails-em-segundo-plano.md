<!-- MELHORIA — mover envios de email síncronos (que JÁ existem) para fila de segundo plano.
     Não é capacidade nova de email; é robustez/perf sobre os envios existentes. -->

# MEL-07 — Envio de emails em segundo plano

> **Tipo**: Melhoria (robustez/perf backend sobre fluxos de email existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: os envios de email que já existem (reset de senha, notificação de publicação, boas-vindas de newsletter, aviso de pedido de banimento)
> **Origem**: [ADR-009](../../planning/adrs/ADR-009-celery-gate-deploy.md) · §11.2 (A20–A22) do [Improvement-system.md](../../planning/Improvement-system.md)
> **Prioridade**: 🟠 Alta (gate de deploy — ADR-009)
> **Status**: 📝 Proposto

---

## Descrição (visão de produto)

Hoje, quando um editor publica um artigo, o servidor percorre **todos os assinantes ativos enviando email um a um dentro da própria requisição** — com 200+ assinantes, o "publicar" do editor pode estourar o tempo limite e falhar. O mesmo acontece em reset de senha, boas-vindas e aviso de pedido de banimento. Esta melhoria não adiciona um recurso de email novo — ela **tira esses envios que já existem do caminho da requisição** e os coloca numa fila de segundo plano (Celery + Redis), para que a ação do usuário responda na hora e o email seja entregue de forma confiável e reprocessável. É a diferença entre um "publicar" que trava e um que confirma instantaneamente.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                                             | O que muda                                         | Decisão de fundo                                             |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ |
| Reset de senha, notificação de publicação, boas-vindas, aviso de pedido de banimento (envio síncrono) | Mesmos emails, agora enfileirados em segundo plano | [ADR-009](../../planning/adrs/ADR-009-celery-gate-deploy.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                             | Como verificar                                                      | Status |
| -------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------ |
| **CA01** | Publicar um artigo retorna imediatamente; o fan-out de emails acontece em segundo plano              | POST de publicação responde rápido mesmo com centenas de assinantes | ⏳     |
| **CA02** | Reset de senha, boas-vindas e aviso de pedido de banimento são enfileirados, não enviados no request | Inspeção: nenhum `send_mail` síncrono no thread da requisição       | ⏳     |
| **CA03** | Cada assinante recebe **um único** email por publicação (sem o envio duplicado atual)                | Publicar e conferir que não chegam dois emails distintos            | ⏳     |
| **CA04** | A fila roda como serviço separado e tolera reinício sem perder tarefas                               | Reiniciar worker com tarefas na fila → elas são processadas         | ⏳     |
| **CA05** | Nenhum endpoint que dispara ≥1 email vai a produção sem estar enfileirado (gate ADR-009)             | Checklist de go-live confirma envios enfileirados                   | ⏳     |

## User Stories

### US-07.1 — Publicar sem esperar o envio de emails

> **Como** editor
> **Quero** que publicar um artigo responda na hora
> **Para** não ficar travado esperando o envio para todos os assinantes.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA01, CA03, CA04, CA05 · **Persona**: editor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Email em segundo plano
  Cenário: Publicação responde sem esperar o fan-out
    Dado que existem 300 assinantes ativos
    Quando o editor publica um artigo
    Então a resposta volta imediatamente e os emails são enfileirados

  Cenário: Um único email por publicação
    Dado um assinante ativo
    Quando um artigo é publicado
    Então ele recebe exatamente um email de notificação, não dois
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                                                     | Camada  | Commit | Status |
| -------- | ------------------------------------------------------------------------------------------------------------------------ | ------- | ------ | ------ |
| T-07.1.1 | `[infra]` Setup Celery + Redis + django-celery-beat; worker como systemd unit separado (A20)                             | Infra   | —      | ⏳     |
| T-07.1.2 | `[back]` Mover para `@shared_task`: reset de senha, notificação de publicação, boas-vindas, aviso de ban request (A21)   | Backend | —      | ⏳     |
| T-07.1.3 | `[back]` Deletar `apps/newsletter/signals.py` duplicado (texto puro); manter só o de articles (A22, corrige envio duplo) | Backend | —      | ⏳     |

## Defeitos relacionados

O envio duplicado de email por publicação (dois signals concorrentes, item C2 da auditoria) é **defeito ativo** — modelado como BUG em `../bugs/`; esta melhoria o resolve estruturalmente ao consolidar num único signal enfileirado.

## ADRs relacionadas

[ADR-009 — Background queue como gate de deploy](../../planning/adrs/ADR-009-celery-gate-deploy.md) · [ADR-001 — Celery + Redis](../../planning/adrs/ADR-001-celery-background-queue.md).
