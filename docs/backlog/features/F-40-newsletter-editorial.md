# F-40 — Newsletter editorial

> **Tipo**: Feature
> **Epic pai**: [EP-04 Newsletter e comunicação](../epics/EP-04-newsletter-comunicacao.md)
> **Sprint de execução**: Sprint 2-3 (pre-busca) — implementação original · documentação retroativa Sprint 5 (chore/docs-reorg, PR #39)
> **Status**: ✅ Done — em produção desde Sprint 3 · resumo semanal no lugar do e-mail por matéria desde a fatia 8a (2026-12-31, [ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md))
> **Prioridade**: 🟠 Alta (canal owned crítico de retenção)

---

## Descrição (visão de produto)

Leitor (anônimo ou autenticado) digita seu email num formulário público: o convite acima do rodapé (botão "Inscreva-se") ou a página `/newsletter` (botão "Assinar"). Sistema confirma na hora ("Inscrição realizada com sucesso!") e dispara em background um **email de boas-vindas** com link único de descadastro.

A partir desse momento, **toda sexta-feira às 9h de Brasília**, o leitor recebe um e-mail com as matérias publicadas na semana: título, resumo, autor, editoria, capa e link de cada uma. Semana sem matéria não gera e-mail. Quando quiser cancelar, basta clicar no link de descadastro presente em qualquer email — uma única ação resolve, sem precisar logar.

Esta Feature é a **fundação completa do canal newsletter** — F-41 (bounce + open rate), F-42 (segmentação) e F-43 (A/B subject) constroem em cima dela.

### Anti-sycophancy — o que esta Feature NÃO entrega

> Esta documentação é retroativa. **Sou direto sobre limites reais**:

- **Não há open rate tracking** — sem pixel, sem UTM padronizado. Métrica de engajamento zero hoje. Backlog F-41.
- **Não há bounce handling** — hard-bounce reentra em toda edição e degrada reputação SMTP. Backlog F-41.
- **Não há segmentação** — leitor que só se importa com Música recebe peça de Cinema → unsub. Backlog F-42.
- **Publicar não manda e-mail** — quem dispara o resumo é o Celery beat. Sem o processo `celery beat` no ar, nenhuma edição sai.
- **Unsubscribe é POST com token no body, não GET com token na URL** — violação consciente da convenção 1-click clássica. Trade-off documentado em CA06.
- **SendGrid declarado em ADR-004 mas NÃO instalado** — produção usa Gmail SMTP. Migração = 3 env vars, sem código.
- **Não há aviso automático perto do teto do Gmail** (500 por dia). O que acontece acima dele está no DESIGN §6.6.

---

## Requisitos atendidos (rastreabilidade ↑)

| ID                                                             | Requisito                                                              | Relação                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------- |
| [RF-004](../../requirements/RF/RF-004-newsletter.md)           | Cadastro + resumo semanal + descadastro 1-clique                       | Realiza integralmente      |
| [RNF-security](../../requirements/RNF/RNF-security.md)         | Throttle anon no subscribe; token UUID 122 bits não-enumerável         | Realiza CA01, CA05         |
| [RNF-lgpd](../../requirements/RNF/RNF-lgpd.md)                 | Opt-in explícito; link de unsub em todo email; direito ao esquecimento | Realiza CA07, CA09         |
| [RNF-availability](../../requirements/RNF/RNF-availability.md) | Celery worker isola SMTP do request HTTP; subscribe sempre 200         | Realiza CA02 (assíncrono)  |
| [RNF-a11y](../../requirements/RNF/RNF-a11y.md)                 | Templates inline-CSS Outlook-safe + multipart com texto puro           | Realiza templates de email |

---

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                                                                                                                                                                                    | Como verificar                                                                                                                                                                       | Status                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| **CA01** | Leitor (anônimo ou autenticado) cadastra email para newsletter via `POST /api/v1/newsletter/subscribe/` com body `{email}` e recebe 200 + mensagem amigável                                                                                                                                 | `tests/test_views.py:test_subscribe_creates_subscriber`                                                                                                                              | ✅                            |
| **CA02** | Sistema envia welcome email após subscribe via Celery task `send_welcome_email.delay(subscriber_id=...)` — view retorna sem esperar SMTP                                                                                                                                                    | `tests/test_views.py:test_subscribe_dispatches_welcome_email_task`                                                                                                                   | ✅                            |
| **CA03** | Toda sexta-feira, às 9h de Brasília, a tarefa `send_weekly_digest` acha as matérias publicadas desde a sexta anterior às 9h e põe na fila um `send_digest_email` para **cada** inscrito com `is_active=True`. Semana sem matéria não gera e-mail                                            | `tests/test_digest.py:test_schedule_fires_when_the_window_closes`, `test_one_send_is_queued_per_active_subscriber` e `test_week_without_articles_sends_nothing`                      | ✅                            |
| **CA04** | **Ninguém recebe a mesma edição duas vezes**, mesmo que a tarefa semanal ou o envio de uma pessoa seja refeito. Publicar uma matéria não manda e-mail                                                                                                                                       | `tests/test_digest.py:test_second_run_of_the_same_week_queues_nothing` e `test_redelivered_send_does_not_repeat`; `apps/articles/tests/test_views.py:test_publishing_sends_no_email` | ✅                            |
| **CA05** | Email contém link único de unsubscribe com formato `${SITE_URL}/newsletter/cancelar/<uuid_token>` — UUID4 com 122 bits entrópicos, não-enumerável sem signing extra                                                                                                                         | `services.py:_unsubscribe_url` + `tests/test_digest.py:test_email_brings_every_article_in_html_and_text`                                                                             | ✅                            |
| **CA06** | Unsubscribe via `POST /api/v1/newsletter/unsubscribe/` com `{token}` no body — **NÃO GET com token na URL**. Trade-off: token não vaza em logs/Referer/histórico browser; custo: requer página FE intermediária; **viola RFC 8058 `List-Unsubscribe-Post`** (Gmail não mostra botão nativo) | `views.py:UnsubscribeView` + DESIGN §3.1 trade-off documentado                                                                                                                       | ✅ (débito GAP-3)             |
| **CA07** | Unsubscribe marca `is_active=False` via `update_fields=['is_active']` — preserva `unsubscribe_token` para re-subscribe futuro funcionar com o mesmo link da newsletter velha                                                                                                                | `tests/test_views.py:test_subscribe_unsubscribe_resubscribe_full_cycle`                                                                                                              | ✅                            |
| **CA08** | `email` é único no DB via `EmailField(unique=True)` — subscribe duplicado **reativa** linha inativa em vez de criar nova (`get_or_create` no serializer)                                                                                                                                    | `tests/test_views.py:test_subscribe_duplicate_email_returns_200_and_does_not_duplicate` + `test_subscribe_reactivates_inactive_subscriber`                                           | ✅                            |
| **CA09** | **LGPD opt-in explícito**: `subscribed_at` carimbado em `auto_now_add` como prova de consentimento. ⚠️ **Sem registro de IP, sem `consent_version`, sem texto exato apresentado** — débito L-01. Não há `unsubscribed_at` (débito L-02)                                                     | `models.py:6` (`subscribed_at = auto_now_add`)                                                                                                                                       | 🟡 parcial (L-01/L-02)        |
| **CA10** | **SendGrid declarado em ADR-004 mas NÃO instalado** — produção usa Gmail SMTP (`base.py:255` default `smtp.gmail.com`). Migração para SendGrid é troca de 3 env vars (`EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`) — sem mudança de código                                       | INTEGRATIONS.md §SendGrid + DESIGN §1 tabela "Django Email backend"                                                                                                                  | 🟡 INT-1 (Sprint 8 candidato) |
| **CA11** | A capa vai no e-mail com endereço absoluto (`SITE_URL`). Era o BUG-1, corrigido em 2026-06-09 (`39b85c67`)                                                                                                                                                                                  | `tests/test_digest.py:test_cover_has_an_absolute_address`                                                                                                                            | ✅                            |
| **CA12** | Falha no e-mail de boas-vindas sobe para a tarefa do Celery, que tenta de novo. Era o BUG-2, corrigido em 2026-06-09 (`7ac496fb`)                                                                                                                                                           | `tests/test_services.py`                                                                                                                                                             | ✅                            |

---

## User Stories

### US40.1 — Leitor anônimo cadastra email para receber newsletter

> **Como** leitor anônimo do Interpop (sem conta no site)
> **Quero** digitar meu email no convite acima do rodapé, ou na página `/newsletter`, e receber um confirmação por email
> **Para** garantir que serei avisado de novas matérias sem precisar voltar manualmente.

- **Prioridade**: 🔴 Imediato (canal owned — base de retenção)
- **Estimativa**: 5 Story Points
- **Sprint**: 2 (pre-busca)
- **Status**: ✅ Done
- **CAs cobertos**: CA01, CA02, CA05, CA08, CA09
- **Persona**: leitor anônimo

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Cadastro de leitor anônimo na newsletter
  Como leitor sem conta no site
  Quero me inscrever na newsletter informando apenas meu email
  Para receber novos artigos sem precisar voltar manualmente ao site

Cenário: Inscrição inédita com email válido (caminho feliz)
  Dado que estou no convite da newsletter, acima do rodapé
  E que ainda não estou inscrito na newsletter
  Quando preencho "leitor@exemplo.com" no campo de email
  E clico em "Inscreva-se"
  Então vejo a mensagem "Inscrição realizada com sucesso!"
  E uma nova linha em "newsletter_subscribers" é criada com is_active=True
  E subscribed_at recebe o timestamp atual
  E um unsubscribe_token UUID é gerado automaticamente
  E uma task "send_welcome_email" é enfileirada via Celery

Cenário: Inscrição com email já existente e ativo
  Dado que "leitor@exemplo.com" já está inscrito com is_active=True
  Quando preencho o mesmo email novamente
  E clico em "Inscreva-se"
  Então vejo a mensagem "E-mail já inscrito e reativado."
  E nenhuma nova linha é criada (constraint unique respeitada)
  E o welcome email é re-enviado mesmo assim

Cenário: Reativação de inscrição cancelada anteriormente
  Dado que "leitor@exemplo.com" estava com is_active=False (já tinha cancelado)
  Quando preencho o mesmo email novamente
  E clico em "Inscreva-se"
  Então vejo a mensagem "E-mail já inscrito e reativado."
  E is_active passa para True
  E o unsubscribe_token original é preservado (mesmo UUID de antes)
  E subscribed_at NÃO é atualizado (carimbo do opt-in original)

Cenário: Email normalizado antes do lookup
  Dado que estou no convite da newsletter, acima do rodapé
  Quando preencho "  LEITOR@Exemplo.com  " (com espaços e maiúsculas)
  E clico em "Inscreva-se"
  Então o email gravado no DB é "leitor@exemplo.com" (lowercase + trim)
  E uma busca por "leitor@exemplo.com" encontra esse registro
```

---

### US40.2 — Inscrito recebe o resumo semanal

> **Como** leitor inscrito na newsletter (anônimo ou autenticado)
> **Quero** receber uma vez por semana as matérias publicadas
> **Para** acompanhar o Interpop sem entrar no site todo dia e sem um e-mail a cada matéria.

- **Prioridade**: 🔴 Imediato (razão de existir do canal)
- **Estimativa**: 8 Story Points
- **Sprint**: 3 (pre-busca, como e-mail por matéria) · fatia 8a (2026-12-31, como resumo semanal)
- **Status**: ✅ Done
- **CAs cobertos**: CA03, CA04, CA05, CA10, CA11
- **Persona**: leitor anônimo inscrito + leitor autenticado inscrito

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Resumo semanal
  Como inscrito ativo
  Quero receber as matérias da semana num e-mail só
  Para acompanhar o Interpop sem entrar no site

Cenário: Semana com matérias (caminho feliz)
  Dado que existem 47 inscritos com is_active=True
  E que três matérias foram publicadas desde a última sexta-feira às 9h
  Quando chega a sexta-feira às 9h de Brasília
  Então cada um dos 47 inscritos recebe um e-mail com as três matérias
  E o assunto é o título da mais recente seguido de "e mais 2 análises"
  E o e-mail traz o link de cancelamento

Cenário: Semana sem matéria
  Dado que nenhuma matéria foi publicada desde a última sexta-feira às 9h
  Quando chega a sexta-feira às 9h de Brasília
  Então nenhum e-mail é enviado

Cenário: Matéria publicada na virada da semana
  Dado que uma matéria foi publicada na sexta-feira às 9h em ponto
  Quando o resumo dessa sexta-feira é enviado
  Então a matéria não está nele
  E ela está no resumo da sexta-feira seguinte

Cenário: A tarefa da mesma semana roda de novo
  Dado que o resumo da semana já foi para todos os inscritos
  Quando a tarefa semanal roda outra vez
  Então ninguém recebe um segundo e-mail

Cenário: Cancelamento entre a fila e o envio
  Dado que o envio de "leitor@exemplo.com" já está na fila
  Quando a pessoa cancela a inscrição antes de ele sair
  Então ela não recebe o resumo

Cenário: Publicar não manda e-mail
  Dado que existem inscritos ativos
  Quando uma pessoa da equipe publica uma matéria
  Então nenhum e-mail é enviado nesse momento
```

---

### US40.3 — Subscriber se descadastra via link único do email

> **Como** subscriber que não quer mais receber a newsletter
> **Quero** clicar em um link único no email e ver confirmação de cancelamento
> **Para** parar de receber sem precisar logar no site nem responder ao remetente.

- **Prioridade**: 🟠 Alta (LGPD compliance + boa prática de email)
- **Estimativa**: 5 Story Points
- **Sprint**: 2 (pre-busca)
- **Status**: ✅ Done
- **CAs cobertos**: CA05, CA06, CA07
- **Persona**: subscriber ativo querendo cancelar

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Descadastro 1-clique via link do email
  Como subscriber que quer cancelar
  Quero clicar em um link único no email e confirmar o cancelamento
  Para parar de receber a newsletter sem precisar logar nem responder

Cenário: Cancelamento via link único (caminho feliz)
  Dado que sou subscriber ativo com unsubscribe_token "abc-123-uuid"
  Quando clico no link "https://interpop.com.br/newsletter/cancelar/abc-123-uuid" do email
  E a página FE faz POST /api/v1/newsletter/unsubscribe/ {token: "abc-123-uuid"}
  Então o backend valida o token via UnsubscribeSerializer.validate_token
  E encontra o subscriber com is_active=True
  E executa UPDATE is_active=False (update_fields=['is_active'])
  E retorna 200 com "Inscrição cancelada com sucesso."
  E o unsubscribe_token "abc-123-uuid" é PRESERVADO (não regenerado)

Cenário: Double-unsubscribe retorna 400 amigável (não 500)
  Dado que sou subscriber JÁ cancelado (is_active=False)
  Quando clico no mesmo link de cancelamento de novo
  E a página FE faz POST /api/v1/newsletter/unsubscribe/ {token: "abc-123-uuid"}
  Então o backend filtra is_active=True na query
  E não encontra o subscriber (já cancelado)
  E retorna 400 com mensagem "Token inválido ou já cancelado"
  E o erro NÃO é 500 (UX amigável mesmo em re-tentativa)

Cenário: Token preservado permite re-subscribe completo
  Dado que sou subscriber cancelado (is_active=False, token "abc-123-uuid")
  Quando faço novo subscribe com o mesmo email no convite acima do rodapé
  Então is_active volta para True
  E meu unsubscribe_token continua "abc-123-uuid" (PRESERVADO)
  E o link da newsletter velha que recebi 6 meses atrás ainda funciona

Cenário (RFC 8058 ausente — GAP-3): Gmail não mostra botão nativo de cancelar
  Dado que estou abrindo o email da newsletter no Gmail
  Quando o Gmail busca por List-Unsubscribe-Post: List-Unsubscribe=One-Click
  Então o header NÃO está presente nos emails do Interpop
  E o Gmail NÃO mostra o botão "Cancelar inscrição" na barra superior
  E meu reputation score como remetente é prejudicado
  E o UX é pior comparado a newsletters que implementam RFC 8058
```

---

## Tasks (implementação)

### Tasks US-bound retroativas (todas ✅ Done — Sprint 2-3, pre-busca)

| ID      | Descrição                                                                                                                                                                                                                                | Prioridade | Status                                                         | Sprint |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------- | ------ |
| T40.1.1 | Bootstrap do Django app `apps.newsletter` (apps.py, urls.py, admin.py, estrutura de pastas)                                                                                                                                              | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.2 | Model `NewsletterSubscriber` (`email unique`, `subscribed_at auto_now_add`, `is_active default=True`, `unsubscribe_token UUIDField default=uuid.uuid4`) + Meta `db_table='newsletter_subscribers'` + index composto `(email, is_active)` | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.3 | Migration `0001_initial.py` — schema completo de `newsletter_subscribers`                                                                                                                                                                | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.4 | `SubscribeSerializer` com normalização `lower().strip()` em `validate_email` + `get_or_create` no save + reativação de inativo preservando token                                                                                         | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.5 | `SubscribeView` (APIView + AllowAny + AnonRateThrottle) chamando `send_welcome_email.delay(subscriber_id=str(pk))`                                                                                                                       | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.6 | Celery task `send_welcome_email` com `autoretry_for=(Exception,)` + `retry_backoff_max=300` + `max_retries=3`                                                                                                                            | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.7 | Service `send_welcome(subscriber)` em `services.py` (carrega template, monta `EmailMultiAlternatives` multipart, dispara)                                                                                                                | 🟠         | ✅ Done (Sprint 2-3, pre-busca); BUG-2 corrigido em 2026-06-09 | 2      |
| T40.1.8 | Templates `templates/newsletter/emails/welcome.html` + `welcome.txt` + `base.html` (layout inline-CSS Outlook-safe)                                                                                                                      | 🟠         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.1.9 | URLs `subscribe/` + `unsubscribe/` em `apps/newsletter/urls.py` + inclusão em `config/urls.py` sob `/api/v1/newsletter/`                                                                                                                 | 🟠         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.2.1 | Celery task `send_article_notification(article_id)` com recarregamento por `pk` + `autoretry_for=(Exception,)` + `max_retries=2` (menos crítico que welcome)                                                                             | 🔴         | 🔁 Substituída em 2026-12-31 (ADR-059)                         | 3      |
| T40.2.2 | Signal `post_save` em `apps/articles/signals.py:42-64` (cross-app reverso — produtor) + guard `became_published = created OR prev_status != PUBLISHED` para evitar refan-out                                                             | 🔴         | 🔁 Substituída em 2026-12-31 (ADR-059)                         | 3      |
| T40.2.3 | Service `_dispatch_article_notification_sync(article, subscribers=None)` em `services.py:62-113` (loop síncrono — chamar só de task)                                                                                                     | 🟠         | 🔁 Substituída em 2026-12-31 (ADR-059)                         | 3      |
| T40.2.4 | Templates `article_notification.html` + `article_notification.txt` com título, excerpt, cover_image, link canônico, link unsub                                                                                                           | 🟠         | 🔁 Substituída em 2026-12-31 (ADR-059)                         | 3      |
| T40.2.5 | Admin action `resend_notification` em `apps/articles/admin.py:30-50` (fallback editorial p/ reenvio manual em SMTP outage; usa `.delay()`)                                                                                               | 🟡         | 🔁 Substituída em 2026-12-31 (ADR-059)                         | 3      |
| T40.3.1 | `UnsubscribeSerializer` com `validate_token` filtrando `is_active=True` + `update_fields=['is_active']` (preserva token)                                                                                                                 | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.3.2 | `UnsubscribeView` (APIView + AllowAny) chamando serializer (200 sucesso · 400 já cancelado/token inválido)                                                                                                                               | 🔴         | ✅ Done (Sprint 2-3, pre-busca)                                | 2      |
| T40.4.1 | Suite `tests/test_views.py` — 13 testes E2E batendo DB + Celery EAGER (subscribe inédito, duplicado, reativa, normaliza, welcome enqueue, unsub feliz, double-unsub, full cycle subscribe→unsub→resubscribe com token preservado)        | 🟠         | ✅ Done (Sprint 2-3, pre-busca)                                | 2-3    |
| T40.4.2 | `apps.py` sem `ready()` conectando signals, com o porquê em comentário (decisão depois do bug C2)                                                                                                                                        | 🟠         | ✅ Done (Sprint 2-3, pre-busca)                                | 3      |

### Tasks da fatia 8a — resumo semanal (ADR-059)

| ID      | Descrição                                                                                                            | Prioridade | Status               |
| ------- | -------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------- |
| T40.5.1 | Migration `0002_weekly_digest`: tabela `newsletter_editions` e coluna `last_edition_end` em `newsletter_subscribers` | 🔴         | ✅ Done (2026-12-31) |
| T40.5.2 | Tarefas `send_weekly_digest` e `send_digest_email`, com a janela e o envio sem repetição em `services.py`            | 🔴         | ✅ Done (2026-12-31) |
| T40.5.3 | Agendamento em `CELERY_BEAT_SCHEDULE`, com dia e hora em `NEWSLETTER_DIGEST_*`                                       | 🔴         | ✅ Done (2026-12-31) |
| T40.5.4 | Templates `weekly_digest.html` e `weekly_digest.txt`; boas-vindas sem "Recomendações editoriais"                     | 🟠         | ✅ Done (2026-12-31) |
| T40.5.5 | Saída do e-mail por matéria: signal, tarefa, função, templates e ação do admin                                       | 🟠         | ✅ Done (2026-12-31) |
| T40.5.6 | Suíte `tests/test_digest.py` e `test_publishing_sends_no_email` em `apps/articles`                                   | 🔴         | ✅ Done (2026-12-31) |

### Tasks transversais (TX) — retroativas (✅ Done Sprint 2-3, pre-busca)

| ID    | Descrição                                                                                                 | Prioridade | Status                          |
| ----- | --------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------- |
| TX-40 | Config Celery base + Redis broker em `config/settings/base.py` (ADR-009) — pré-requisito para tasks async | 🔴         | ✅ Done (Sprint 2-3, pre-busca) |
| TX-41 | Config `EMAIL_BACKEND` + `EMAIL_HOST` em `base.py:255` (default `smtp.gmail.com`) + flag `USE_REAL_EMAIL` | 🔴         | ✅ Done (Sprint 2-3, pre-busca) |

### Hotfixes

| ID                   | Descrição                                                   | Status                                                                      |
| -------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| **HOTFIX-1 (BUG-1)** | Capa com endereço relativo no e-mail                        | ✅ Done (2026-06-09, `39b85c67`)                                            |
| **HOTFIX-2 (BUG-2)** | `send_welcome` engolia a exceção e impedia a nova tentativa | ✅ Done (2026-06-09, `7ac496fb`)                                            |
| HOTFIX-3             | Teste contra o envio repetido ao editar matéria publicada   | ✅ Sem objeto: publicar não manda e-mail (`test_publishing_sends_no_email`) |

---

## Open Questions (para roadmap pós-F-40)

> Cada item abaixo é uma decisão pendente que afeta o produto. **Não delego de volta — recomendo a ordem abaixo**:

| #   | Pergunta                                                                          | Recomendação                                                                                                                                                                                                                                                           | Bloqueio                                               |
| --- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 3   | **Quando migrar Gmail SMTP → SendGrid real?**                                     | Sprint 8 (junto com F-41 bounce handling). O teto de 500/dia do Gmail vale por edição: trocar antes de ~400 inscritos ativos (DESIGN §6.6). Um plano de 100 e-mails por dia não cobre uma edição para mais de 100 pessoas. A troca desbloqueia webhooks de bounce/open | Criar conta SendGrid + configurar DNS (SPF/DKIM/DMARC) |
| 4   | **GET unsubscribe RFC 8058 para Gmail mostrar botão nativo de cancelar (GAP-3)?** | Sprint 8 ou antes. Adicionar header `List-Unsubscribe-Post: List-Unsubscribe=One-Click` é 4 linhas em `services.py`. Endpoint POST `/api/v1/newsletter/unsubscribe-oneclick/?token=...` (sem CSRF, AllowAny) — Gmail manda direto sem precisar de página FE            | Mínimo — concebível em 1 PR pequeno                    |
| 5   | **Adicionar `unsubscribed_at` + `consent_version` + `consent_ip` (L-01/L-02)?**   | Sprint 8 (migration custo < 10min; benefício compliance imediato + permite métricas churn). Pode entrar junto com #4.                                                                                                                                                  | Nenhum                                                 |
| 6   | **Bounce handling via webhook SendGrid (GAP-1)?**                                 | Bloqueado por #3. Quando SendGrid plugado, webhook é 1 endpoint POST que faz `is_active=False` + grava `bounce_reason`                                                                                                                                                 | Depende de #3                                          |
| 7   | **Open rate tracking via pixel (GAP-5)?**                                         | Sprint 8 **APÓS** modelo de opt-in granular LGPD (L-01 resolvido em #5). Sem opt-in separado, pixel viola LGPD                                                                                                                                                         | Depende de #3 + #5                                     |
| 8   | **Substituir PK `BigAutoField` por `UUIDField` para coerência arquitetural?**     | ⚪ Baixa prioridade. Migration custosa, FKs cross-app inexistentes ajudam, mas churn não justifica hoje                                                                                                                                                                | Nenhum                                                 |
| 9   | **Cleanup policy de inativos (deletar `is_active=False` após N meses)?**          | Definir junto com modelo LGPD do projeto (retenção declarada). Sem ADR ainda — bloqueio é decisão de produto, não técnico                                                                                                                                              | Decisão editorial                                      |

---

## Definition of Done — verificação

- [x] CA01–CA10 verificados em código (em produção desde Sprint 3)
- [x] CA11–CA12 corrigidos em 2026-06-09, com teste de regressão
- [x] US40.1, US40.2, US40.3 com cenários BDD descritos (US40.1 e US40.3 cobertas por `tests/test_views.py`; US40.2, por `tests/test_digest.py`)
- [x] Todas as Tasks T40.X.X retroativas marcadas Done com nota "(Sprint 2-3, pre-busca)"
- [x] Code-review aprovado historicamente (sem PR específico — implementação inicial pré-processo de review formal)
- [x] Cobertura backend ≥ 85% no módulo (`apps/newsletter/`) via 13 testes E2E
- [x] Documentação cruzada atualizada — RF-004 + EP-04 + DESIGN.md citam esta Feature
- [x] Em produção via deploy contínuo (Sprint 3 → presente)
- [ ] Resumo semanal em produção — depende do deploy, com o `celery beat` no ar

**Status final**: ✅ **Done em código**, com 7 open questions para o roadmap pós-F-40.

---

## Specs técnicas relacionadas

- [DESIGN.md módulo newsletter](../../specs/newsletter/DESIGN.md) — 9 seções: stack, data model, contract, fluxos críticos (Mermaid), invariantes, runbook ops, débitos, cross-refs, open questions
- [INTEGRATIONS.md §SendGrid](../../specs/codebase/INTEGRATIONS.md) — config real Gmail vs. declarada SendGrid (INT-1)
- [CONCERNS.md](../../specs/codebase/CONCERNS.md) — INT-1 (SendGrid não usado), L-01 (sem proof granular), L-02 (sem `unsubscribed_at`), GAP-1/3/4/5

---

## Cross-references resumidas

| Direção                    | Onde                                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ Requisitos atendidos     | [RF-004](../../requirements/RF/RF-004-newsletter.md), [RNF-security](../../requirements/RNF/RNF-security.md), [RNF-lgpd](../../requirements/RNF/RNF-lgpd.md), [RNF-availability](../../requirements/RNF/RNF-availability.md), [RNF-a11y](../../requirements/RNF/RNF-a11y.md) |
| ↑ Epic pai                 | [EP-04 Newsletter e comunicação](../epics/EP-04-newsletter-comunicacao.md)                                                                                                                                                                                                   |
| → Sprint(s)                | Sprint 2-3 (implementação original, pre-busca) · documentação retroativa em chore/docs-reorg (PR #39, 2026-06-09)                                                                                                                                                            |
| → Specs técnicas           | [DESIGN.md newsletter](../../specs/newsletter/DESIGN.md) + ADRs ADR-001, ADR-004, ADR-009, ADR-010, [ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md)                                                                                                   |
| → Features filhas          | n/a (F-40 é Feature, não Epic)                                                                                                                                                                                                                                               |
| ← Features irmãs sob EP-04 | F-41 Bounce handling + open rate (⏳ Sprint 8) · F-42 Segmentação por editoria (⏳ Sprint 8) · F-43 A/B subject lines (⏳ Sprint 8+)                                                                                                                                         |

---

_F-40 documentada retroativamente em 2026-06-09 (chore/docs-reorg) e atualizada em 2026-12-31 para o resumo semanal (fatia 8a, ADR-059) e em 2027-01-01 para os formulários de inscrição de hoje (fatia 8b). **Próxima ação recomendada**: trocar o Gmail por um provedor de envio em massa antes de a lista chegar a cerca de 400 inscritos ativos._
