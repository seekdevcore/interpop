# Design — Módulo `newsletter` (retroativo)

> **Tipo**: Spec retroativo, atualizado com o resumo semanal · **Versão**: v2 · **Data**: 2026-06-09, v2 em 2026-12-31 · **Status**: ✅ Implementado
> **Realiza**: [RF-004 — Newsletter e comunicação](../../requirements/RF/RF-004-newsletter.md)
> **Epic**: [EP-04 — Newsletter e comunicação](../../backlog/epics/EP-04-newsletter-comunicacao.md)
> **Specialist**: `backend-architect` (retroativo; sem fan-out — backend-only, sem decisão de UI/UX além do template HTML do email)

---

## 0. Responsabilidade

Capturar **opt-in público** de leitores anônimos (apenas e-mail; sem cadastro), entregar o **e-mail de boas-vindas** logo após a inscrição e mandar, **uma vez por semana**, um resumo com as matérias publicadas nos últimos sete dias ([ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md)). Todo envio passa pelo Celery (ADR-009), para não bloquear o request HTTP. Permite **cancelamento 1-clique** via token UUID estável (preservado entre cancelar e reinscrever).

Publicar uma matéria **não manda e-mail**. Até 31/12/2026 cada publicação mandava um e-mail para a lista inteira; o resumo substituiu esse envio. É a única feature do Interpop que manda e-mail em massa; o resto (redefinição de senha, aviso de banimento) é um por evento.

---

## 1. Stack (dependências entre apps)

| Dependência                          | O que importa                                                                  | Uso no `newsletter`                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `apps.articles`                      | `Article` (slug, status, published_at, cover_image, excerpt, category, author) | `services.digest_articles` lê as matérias da janela. Só leitura, e só nesta direção: `articles` não importa nada de `newsletter`.    |
| `apps.users`                         | Nenhuma FK — subscriber é **dissociado** do `User`                             | Decisão explícita: ler newsletter não exige conta. Subscriber tem apenas `email`, não `user_id`.                                     |
| `apps.audit`                         | Nenhum import direto                                                           | DELETE de subscriber (raro) cai no `AuditMiddleware` HTTP via admin. Subscribe/unsubscribe **não** geram `AuditLog` próprio.         |
| `apps.moderation`                    | Nenhum                                                                         | Ban de `User` **não** desativa subscriber homônimo (subscriber não conhece `User`).                                                  |
| `Celery` (broker Redis)              | `@shared_task` em `tasks.py`                                                   | ADR-009: as três tarefas têm `autoretry_for=(Exception,)` + backoff (§3.3).                                                          |
| `Celery beat` (`django_celery_beat`) | `CELERY_BEAT_SCHEDULE` em `config/settings/base.py`                            | Dispara `send_weekly_digest` às sextas, 9h de Brasília. Sem o processo `celery beat` no ar, nenhum resumo sai (§6.5).                |
| Django Email backend                 | `EmailMultiAlternatives` (SMTP genérico)                                       | **Não usa SendGrid** apesar do ADR-004 — SMTP via `EMAIL_HOST=smtp.gmail.com` (base.py:255). Migrar = trocar 3 env vars, sem código. |

Layout do app (`backend/apps/newsletter/`): `models.py · views.py · serializers.py · services.py · tasks.py · urls.py · admin.py · apps.py · templates/newsletter/emails/{welcome,weekly_digest}.{html,txt} + base.html · tests/{test_views,test_services,test_digest}.py`. **Não existe `signals.py`**, nem aqui nem em `articles`: o envio sai pelo agendamento.

---

## 2. Data model

### 2.1 `NewsletterSubscriber` (`backend/apps/newsletter/models.py`)

| Campo               | Tipo                                                        | Notas                                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `BigAutoField` PK                                           | Único model do projeto que **não** usa UUID (decisão histórica; sem rationale documentado — ver §9).                                                                                              |
| `email`             | `EmailField(unique=True, db_index=True)`                    | Normalizado para `lower().strip()` no serializer (`serializers.py:8-9`). Constraint single source of truth.                                                                                       |
| `subscribed_at`     | `auto_now_add`                                              | Carimbo de opt-in — relevante para LGPD (prova de consentimento). **Sem registro de IP** (gap §7 L-01).                                                                                           |
| `is_active`         | `BooleanField(default=True, db_index=True)`                 | Soft-unsubscribe — linha permanece, flag muda. Nunca há `DELETE FROM newsletter_subscribers` no fluxo público.                                                                                    |
| `unsubscribe_token` | `UUIDField(unique=True, default=uuid.uuid4, db_index=True)` | UUID4 estável entre cancel/re-subscribe (regressão coberta em `tests/test_views.py:155-177`). 122 bits entrópicos — não-enumerável sem signing extra.                                             |
| `last_edition_end`  | `DateTimeField(null=True, editable=False)`                  | Fim da janela da última edição enviada a esta pessoa. É marcado **antes** do envio, num `UPDATE` condicional, e impede que uma tarefa refeita mande de novo (§4.2). Vazio = nunca recebeu resumo. |

**Meta**: `db_table='newsletter_subscribers'`, `ordering=['-subscribed_at']`, índice composto `(email, is_active)` para filtros de campanha.

**Não há campos** `unsubscribed_at`, `bounce_count`, `preferences`, `frequency`, `categories`, `user_id`. O domínio é deliberadamente **mínimo**: todos os inscritos recebem o mesmo resumo (ver §7 GAP-1/2).

### 2.2 `NewsletterEdition` (`newsletter_editions`)

Uma linha por edição do resumo. Semana sem matéria não tem linha.

| Campo        | Tipo                         | Notas                                                                                                                    |
| ------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `window_end` | `DateTimeField(unique=True)` | Fim da janela (sexta, 9h). Único: a mesma semana não gera duas edições.                                                  |
| `created_at` | `auto_now_add`               | Quando a tarefa semanal começou a montar a fila.                                                                         |
| `queued_at`  | `DateTimeField(null=True)`   | Quando **todos** os envios foram para a fila. Vazio = a montagem foi interrompida; a próxima tentativa continua por ela. |

A tabela não guarda quais matérias saíram nem quem recebeu. As matérias se recalculam pela janela, e quem recebeu está em `last_edition_end`, que só lembra a última edição. Histórico por pessoa não existe (alternativa descartada na ADR-059).

### 2.3 Migrações

- `0001_initial.py`: cria `newsletter_subscribers`.
- `0002_weekly_digest.py`: cria `newsletter_editions` e acrescenta `newsletter_subscribers.last_edition_end`. Modelo de dados v1.2.0.

---

## 3. Public contract

### 3.1 Endpoints (`urls.py:4-7`, prefixo `/api/v1/` via ADR-010)

| Método | URL                               | View              | Permissões | Throttle                             |
| ------ | --------------------------------- | ----------------- | ---------- | ------------------------------------ |
| `POST` | `/api/v1/newsletter/subscribe/`   | `SubscribeView`   | `AllowAny` | `AnonRateThrottle` default (100/h)   |
| `POST` | `/api/v1/newsletter/unsubscribe/` | `UnsubscribeView` | `AllowAny` | default — **sem throttle explícita** |

**Divergência intencional vs. convenção 1-click**: o unsubscribe é `POST` com `token` no **body** (`serializers.py:20-21`), não `GET /unsubscribe/<token>/`. Trade-off:

- ✅ Token não vaza em logs de proxy / Referer / histórico de browser.
- ❌ Link direto no email **não** pode dar GET — requer página intermediária no FE que faz o POST (rota FE `/newsletter/cancelar/<token>` em `services.py:33`, formato `${SITE_URL}/newsletter/cancelar/{token}`).
- ❌ Quebra RFC 8058 (`List-Unsubscribe-Post`) onde provedor (Gmail/Outlook) faz POST direto pra inbox protection — débito §7 GAP-3.

### 3.2 Serializers (`backend/apps/newsletter/serializers.py`)

- **`SubscribeSerializer`** (linhas 5-17): aceita `email`; normaliza `lower().strip()`; `save()` faz `get_or_create` e, se existe inativo, **reativa** (`is_active=True`) preservando `id` + `unsubscribe_token`. Retorna tupla `(subscriber, created)` para a view diferenciar a mensagem ("inscrição realizada" vs. "e-mail já inscrito e reativado").
- **`UnsubscribeSerializer`** (linhas 20-33): aceita `token` (UUID). `validate_token` carrega `NewsletterSubscriber.objects.get(unsubscribe_token=value, is_active=True)` — duplo-unsubscribe retorna **400** com mensagem amigável (regressão em `test_views.py:123-135`). `save()` faz `update_fields=['is_active']` — não consome o token, permite re-subscribe futuro.

### 3.3 Tasks Celery (`backend/apps/newsletter/tasks.py`)

| Task                                           | Retry policy                                                                                     | Disparo                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `send_welcome_email(subscriber_id)`            | `max_retries=3`, backoff exponencial até 300s                                                    | `SubscribeView.post` → `.delay(...)`              |
| `send_weekly_digest()`                         | `max_retries=5`, backoff a partir de 60s                                                         | Celery beat, sexta às 9h (`CELERY_BEAT_SCHEDULE`) |
| `send_digest_email(subscriber_id, edition_id)` | `max_retries=5`, backoff de 60s, dobrando a cada vez: as tentativas cabem em cerca de 31 minutos | `send_weekly_digest`, uma por inscrito ativo      |

**As tarefas recebem ids, não objetos**: entre ir para a fila e rodar podem passar minutos, e o que vale é o **estado atual**. Quem cancelou nesse meio-tempo não recebe; matéria despublicada sai do resumo.

**Por que uma tarefa por pessoa**: o Celery corta a tarefa aos 300s e refaz a que não terminou (`CELERY_TASK_ACKS_LATE`). Uma tarefa só, com a lista inteira, recomeçaria do zero.

**Por que as tentativas param em 31 minutos**: o Redis reentrega uma tarefa que fica mais de 1 hora sem confirmação. Esperas menores que isso não geram cópia, e se gerassem a marca em `last_edition_end` barraria a segunda.

### 3.4 Templates de email (`templates/newsletter/emails/`)

| Template                                   | Uso                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `base.html`                                | Layout master (tabelas inline-CSS pra Outlook).                                                |
| `welcome.html` + `welcome.txt`             | Confirmação de inscrição (multipart/alternative).                                              |
| `weekly_digest.html` + `weekly_digest.txt` | Resumo da semana. Por matéria: capa (se houver), editoria, título, autor, data, resumo e link. |

Multipart obrigatório: o serviço sempre anexa HTML **e** texto puro, porque filtro de spam penaliza e-mail só com HTML. O link de cancelamento vai nos dois, em todo e-mail.

Assunto do resumo: o título da matéria mais recente e, se houver mais, "e mais N análises".

### 3.5 Services helpers (`backend/apps/newsletter/services.py`)

- **`send_welcome(subscriber)`**: monta e manda as boas-vindas. A falha de SMTP **propaga** para a tarefa, que tenta de novo (era o BUG-2, §7).
- **`digest_window(now)`**: a última janela fechada, de sexta 9h a sexta 9h. Depende do calendário, não do instante em que a tarefa roda.
- **`digest_articles(start, end)`**: matérias `published` com `published_at` em `[start, end)`, da mais recente para a mais antiga. Rascunho, data futura e data vazia ficam de fora.
- **`build_digest(subscriber, articles)`**: monta a mensagem. A capa vai com `SITE_URL` na frente, porque cliente de e-mail não resolve endereço relativo (era o BUG-1).
- **`pending_subscribers(window_end)`**: inscritos ativos que ainda não receberam aquela edição.
- **`send_digest(subscriber, window_end)`**: manda a edição a uma pessoa, no máximo uma vez (§4.2).

---

## 4. Fluxos críticos

### 4.1 Subscribe → welcome email

```mermaid
sequenceDiagram
  participant FE as NewsletterInvite.tsx ou Newsletter.tsx (Interpop FE)
  participant API as SubscribeView
  participant SER as SubscribeSerializer
  participant DB as Postgres
  participant CEL as Celery (Redis broker)
  participant W as Worker
  participant SMTP as smtp.gmail.com

  FE->>API: POST /api/v1/newsletter/subscribe/ {email}
  API->>SER: validate (lower+strip)
  SER->>DB: get_or_create(email=...)
  alt já existia e is_active=False
    SER->>DB: UPDATE is_active=True (token preservado)
  end
  API->>CEL: send_welcome_email.delay(subscriber_id=str(pk))
  API-->>FE: 200 {detail: "Inscrição realizada com sucesso!" | "...reativado."}
  Note over CEL,W: Em dev: CELERY_TASK_ALWAYS_EAGER=True → roda síncrono
  W->>DB: SELECT subscriber by pk
  W->>SMTP: EmailMultiAlternatives(welcome.{html,txt})
  Note over W: falha de SMTP propaga e a task tenta de novo (até 3 vezes)
```

### 4.2 Resumo semanal

```mermaid
sequenceDiagram
  participant B as Celery beat
  participant W as Worker
  participant DB as Postgres
  participant Q as Redis (fila)
  participant SMTP as smtp.gmail.com

  B->>Q: sexta 9h: send_weekly_digest
  Q->>W: send_weekly_digest
  W->>DB: matérias publicadas em [sexta anterior 9h, sexta 9h)
  alt nenhuma matéria
    W->>W: registra no log e para
  else há matéria
    W->>DB: get_or_create(NewsletterEdition, window_end)
    alt queued_at preenchido
      W->>W: a semana já foi para a fila, para
    else
      loop cada inscrito ativo que não recebeu esta edição
        W->>Q: send_digest_email(subscriber_id, edition_id)
      end
      W->>DB: queued_at = agora
    end
  end

  Q->>W: send_digest_email (uma por pessoa)
  W->>DB: matérias da janela (estado atual)
  W->>SMTP: abre a conexão
  W->>DB: UPDATE last_edition_end = window_end<br/>WHERE ativo E ainda não recebeu
  alt nenhuma linha alterada
    W->>W: cancelou ou já recebeu, para
  else
    W->>SMTP: envia
  end
```

**A ordem é o que impede a repetição.** Tudo que pode falhar sem risco vem antes da marca: montar o e-mail e abrir a conexão. O que acontece em cada falha:

| Falha                                                | Marca no banco     | Tenta de novo? | A pessoa recebe                           |
| ---------------------------------------------------- | ------------------ | -------------- | ----------------------------------------- |
| SMTP fora do ar, login recusado                      | não chegou a haver | sim            | quando o servidor voltar, em até 31 min   |
| Servidor recusa a mensagem (4xx ou 5xx)              | desfeita           | sim            | se uma das tentativas for aceita          |
| Conexão cai durante o envio, sem resposta            | fica               | não            | talvez; no pior caso perde uma edição     |
| Worker morre depois da marca                         | fica               | não            | talvez; no pior caso perde uma edição     |
| `send_weekly_digest` cai no meio da montagem da fila | `queued_at` vazio  | sim            | uma vez, mesmo com envio repetido na fila |

Entre perder uma edição e receber duas vezes, a escolha é perder (ADR-059). A conexão que cai sem resposta gera log de erro com o id do inscrito, sem o e-mail.

**Atraso do beat**: se ele estiver fora do ar na sexta às 9h, a tarefa roda assim que ele volta, com a mesma janela. Se ficar fora uma semana inteira, só a última janela sai; a anterior se perde.

**Bordas da janela**: matéria das 9h00 em ponto entra na edição seguinte. Matéria com data futura entra na semana dessa data. Matéria com data preenchida à mão **para antes** da janela atual não entra em nenhuma edição. Despublicar e publicar de novo não muda `published_at`, e a matéria não volta ao resumo (ADR-060).

### 4.3 Unsubscribe 1-clique (modificado — POST)

```mermaid
sequenceDiagram
  participant Mail as Cliente de email
  participant FE as Página /newsletter/cancelar/<token>
  participant API as UnsubscribeView
  participant SER as UnsubscribeSerializer
  participant DB

  Mail->>FE: click no link {SITE_URL}/newsletter/cancelar/<uuid>
  FE->>API: POST /api/v1/newsletter/unsubscribe/ {token}
  API->>SER: validate_token
  SER->>DB: SELECT WHERE unsubscribe_token=? AND is_active=True
  alt não encontrado
    SER-->>API: 400 "Token inválido ou já cancelado"
  else encontrado
    SER->>DB: UPDATE is_active=False (token PRESERVADO)
    API-->>FE: 200 "Inscrição cancelada com sucesso"
  end
```

**Token preservado** após unsubscribe = link da newsletter velha continua válido se usuário re-subscrever depois (regressão coberta em `test_views.py:155-177`).

---

## 5. Invariantes

| #   | Invariante                                                           | Onde se sustenta                                                                         | Coberto por                                                                                                                                       |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | `email` é único no DB                                                | `EmailField(unique=True)` (`models.py:6`) + `get_or_create` no serializer                | `test_subscribe_duplicate_email_returns_200_and_does_not_duplicate` (`test_views.py:50`)                                                          |
| I2  | Subscribe duplicado **reativa** linha existente em vez de criar nova | `SubscribeSerializer.save` (`serializers.py:14-16`)                                      | `test_subscribe_reactivates_inactive_subscriber` (`test_views.py:58`)                                                                             |
| I3  | `unsubscribe_token` é estável através de cancel/re-subscribe         | `save(update_fields=['is_active'])` — `update_fields` exclui o campo `unsubscribe_token` | `test_subscribe_unsubscribe_resubscribe_full_cycle` (`test_views.py:155`)                                                                         |
| I4  | Email é normalizado (`lower().strip()`) antes do lookup/insert       | `validate_email` (`serializers.py:8-9`)                                                  | `test_subscribe_normalizes_email_lowercase_strip` (`test_views.py:39`)                                                                            |
| I5  | Publicar, editar ou republicar matéria **não manda e-mail**          | Não há sinal nem ação de admin que mande e-mail                                          | `test_publishing_sends_no_email` (`articles/tests/test_views.py`)                                                                                 |
| I6  | Uma pessoa recebe cada edição **no máximo uma vez**                  | `UPDATE` condicional em `send_digest` + `window_end` único + `queued_at`                 | `test_redelivered_send_does_not_repeat`, `test_second_run_of_the_same_week_queues_nothing`, `test_interrupted_queueing_resumes_without_repeating` |
| I7  | Welcome email **não bloqueia** o subscribe response                  | `.delay()` em `views.py:22`                                                              | `test_subscribe_dispatches_welcome_email_task` (`test_views.py:83`) — verifica enqueue                                                            |
| I8  | Token consumido em double-unsubscribe retorna 400 (não 500)          | `validate_token` filtra `is_active=True` (`serializers.py:25`)                           | `test_unsubscribe_already_cancelled_token_returns_400` (`test_views.py:123`)                                                                      |
| I9  | Cada matéria entra em exatamente uma janela                          | `[start, end)`: início incluído, fim excluído                                            | `test_article_on_the_edge_goes_in_exactly_one_edition`, `test_consecutive_windows_touch_without_gap_or_overlap`                                   |
| I10 | Quem cancela antes do envio não recebe                               | `is_active` na condição do `UPDATE`                                                      | `test_who_cancels_after_queueing_does_not_receive`, `test_who_cancels_while_the_email_is_built_does_not_receive`                                  |
| I11 | O agendamento dispara no instante em que a janela fecha              | `NEWSLETTER_DIGEST_*` alimenta os dois                                                   | `test_schedule_fires_when_the_window_closes`                                                                                                      |
| I12 | A falha de um inscrito não afeta os outros                           | Uma tarefa por pessoa                                                                    | `test_one_failure_does_not_affect_the_others`                                                                                                     |

---

## 6. Conhecimento operacional

### 6.1 Testar localmente sem SMTP real

```bash
# .env (dev) — default já é console backend
USE_REAL_EMAIL=False     # config/settings/development.py:37
CELERY_TASK_ALWAYS_EAGER=True  # task roda síncrono no mesmo thread
# Email "enviado" sai como texto puro no stdout do runserver
uv run python manage.py runserver
```

Para inspecionar HTML renderizado em dev sem mandar pra ninguém:

```bash
USE_REAL_EMAIL=False
EMAIL_BACKEND='django.core.mail.backends.filebased.EmailBackend'
EMAIL_FILE_PATH=/tmp/interpop-emails  # cada mensagem vira .log no diretório
```

### 6.2 Rodar testes

```bash
cd backend
uv run pytest apps/newsletter/ -v
uv run pytest apps/newsletter/tests/test_views.py::test_subscribe_unsubscribe_resubscribe_full_cycle
```

### 6.3 Inspecionar no shell

```python
uv run python manage.py shell
>>> from apps.newsletter.models import NewsletterSubscriber
>>> NewsletterSubscriber.objects.filter(is_active=True).count()
>>> # Subscribers que cancelaram nos últimos 7 dias (precisa de unsubscribed_at — gap §7):
>>> # hoje impossível, só by-proxy: criados há muito + is_active=False
>>> # O que sairia se a tarefa semanal rodasse agora (não manda nada):
>>> from django.utils import timezone
>>> from apps.newsletter import services
>>> start, end = services.digest_window(timezone.now())
>>> [a.title for a in services.digest_articles(start, end)]
>>> services.pending_subscribers(end).count()
```

### 6.4 Rotacionar credencial SMTP

Hoje é `EMAIL_HOST_PASSWORD` (Gmail app password, não SendGrid). Rotação:

1. Gerar nova app password em `myaccount.google.com/apppasswords`.
2. Atualizar `EMAIL_HOST_PASSWORD` no `.env` de produção.
3. `sudo systemctl restart interpop-gunicorn interpop-celery-worker`.
4. Validar com `uv run python manage.py shell -c "from django.core.mail import send_mail; send_mail('test', 'ok', None, ['voce@gmail.com'])"`.

Quando migrar pra SendGrid (ADR-004): mesmo procedimento, `EMAIL_HOST=smtp.sendgrid.net`, `EMAIL_HOST_USER=apikey`, `EMAIL_HOST_PASSWORD=<api_key>`. Sem mudança de código (INTEGRATIONS.md:59).

### 6.5 Agendamento do resumo

- **Precisa do `celery beat` no ar**, além do worker. Os dois estão no plano de hospedagem (`docs/planning/HOSTING-DEPLOY-PLAN.md`, que é local). Só pode haver **um** beat.
- **Mudar dia ou hora**: `NEWSLETTER_DIGEST_WEEKDAY` e `NEWSLETTER_DIGEST_HOUR` em `config/settings/base.py`, com deploy. O beat regrava a configuração no banco toda vez que sobe, então mudar o horário só pelo Django admin não dura. A janela usa os mesmos valores. Na semana da troca a janela nova tem sete dias contados do horário novo; confira se ela encosta na última enviada.
- **Pausar**: desmarcar `enabled` em "Periodic tasks" no Django admin. Isso o beat não regrava. Ao religar, só a última janela fechada sai.
- **No primeiro deploy** nada sai na hora: o beat espera a próxima sexta, 9h.
- **A edição da semana falhou inteira** (Redis fora do ar por mais tempo que as tentativas): antes da sexta seguinte, rode `send_weekly_digest.delay()` no shell. Ela continua de onde parou, sem repetir envio.
- **Em desenvolvimento** as tarefas rodam na hora e não há beat. Para ver o e-mail, use o backend de arquivo (§6.1).

### 6.6 O teto do Gmail (500 e-mails por dia)

O resumo manda um e-mail por inscrito, todos na sexta de manhã. Com a lista perto de 500 pessoas:

1. O Gmail passa a recusar mensagens com erro 5xx (por exemplo, `550 5.4.5 Daily user sending limit exceeded`).
2. Cada envio recusado tenta de novo por cerca de 31 minutos. O bloqueio dura até 24 horas, então as tentativas não bastam.
3. **Quem ficou depois do teto perde a edição.** Não há segunda chance no dia seguinte. Como a fila segue a ordem de inscrição, são sempre os inscritos mais recentes.
4. **Os outros e-mails da mesma conta param junto**: redefinição de senha, aviso de banimento e boas-vindas. É o efeito mais grave, porque atinge quem nem assina a newsletter.

Antes de a lista chegar a cerca de 400 ativos, trocar de provedor (INT-1). Hoje não há aviso automático: o número está no cartão da newsletter do painel `/admin`, e as falhas aparecem no log do worker.

---

## 7. Status atual e débitos (cross-ref [CONCERNS.md](../codebase/CONCERNS.md))

| #     | Item                                                                                                                                                                                                                                                                                                                  | Sev | Origem                            |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------------------------------- |
| BUG-1 | ✅ **Corrigido em 2026-06-09** (`39b85c67`): a capa ia com endereço relativo e aparecia quebrada no e-mail. O resumo manteve a correção, provada por `test_cover_has_an_absolute_address`.                                                                                                                            | —   | Observação 885 (May 29)           |
| BUG-2 | ✅ **Corrigido em 2026-06-09** (`7ac496fb`): `send_welcome` engolia a falha de SMTP e a tarefa nunca tentava de novo. Provado em `tests/test_services.py`.                                                                                                                                                            | —   | Análise comparativa task↔service  |
| OPS-1 | ✅ **Resolvido em 2026-12-31**: o sinal de `articles` que mandava o e-mail por matéria saiu, e com ele o acoplamento `articles → newsletter`. Histórico: o bug C2 mandava 2 e-mails por publicação, porque havia um sinal em cada app.                                                                                | —   | ADR-059                           |
| OPS-2 | ✅ **Resolvido em 2026-12-31**: o laço único com a lista inteira virou uma tarefa por inscrito. Cada uma abre a própria conexão SMTP; o custo é aceitável no volume do Gmail.                                                                                                                                         | —   | ADR-059                           |
| INT-1 | **SendGrid declarado, não usado**: ADR-004 + INTEGRATIONS.md §2.3 dizem SendGrid; `base.py:255` defaulta `smtp.gmail.com`; nenhum `SENDGRID_API_KEY` em uso. Quota Gmail (500/dia) já é um teto rígido pra crescimento; o que acontece acima dele está na §6.6. Migrar = 3 env vars, sem código (INTEGRATIONS.md:59). | 🟡  | INTEGRATIONS.md:19,55-60; ADR-004 |
| L-01  | **LGPD: sem proof de consentimento granular**. Apenas `subscribed_at` registrado — sem IP, sem `consent_version`, sem texto exato apresentado no opt-in. Em DSAR/auditoria não há como comprovar o que o sujeito viu na hora do clique.                                                                               | 🟡  | `models.py:5-17`                  |
| L-02  | **Sem `unsubscribed_at`**: cancelamento não carimba o momento. Métricas (`time_to_unsub`, churn por campanha) impossíveis. Auditoria LGPD-erasure perde precisão (só dá pra dizer "está inativo agora", não "foi cancelado em X").                                                                                    | 🟡  | `models.py` (campo ausente)       |
| GAP-1 | **Sem bounce handling**. Hard-bounce permanente reentra no `filter(is_active=True)` toda semana → reputação SMTP degrada → IP cai em blocklist. Solução: webhook SendGrid `bounce` → `is_active=False` + flag `bounce_reason`. Bloqueado em INT-1 (SendGrid não plugado).                                             | 🟠  | Backlog Sprint 8                  |
| GAP-2 | **Sem segmentação**. Todo inscrito ativo recebe o mesmo resumo, com todas as editorias. O envio semanal reduz o incômodo, mas quem só lê Música ainda recebe Cinema. Modelo de preferências (categorias + frequência) inexistente.                                                                                    | 🟢  | Backlog Sprint 8                  |
| GAP-3 | **`List-Unsubscribe` RFC 8058 ausente**. Sem cabeçalho `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, Gmail/Outlook não mostram o botão nativo de cancelar — derruba reputação de remetente e UX no Gmail.                                                                                                      | 🟡  | `services.py` (headers ausentes)  |
| GAP-4 | ✅ **Resolvido em 2026-12-31**: publicar não manda mais e-mail, e a I5 tem teste.                                                                                                                                                                                                                                     | —   | ADR-059                           |
| GAP-5 | **Sem open-rate tracking**. Sem pixel; sem UTM padronizado nos links. Métrica primária de newsletter (CTR + open) zerada. Esbarra em LGPD: tracking pixel exige opt-in granular separado (L-01 acima).                                                                                                                | 🟢  | Backlog Sprint 8                  |

**Não é débito**: `email`-only sem FK `User` é decisão consciente — leitor anônimo é a maioria; exigir conta cortaria conversão.

---

## 8. Cross-references

- **Requisito**: [RF-004](../../requirements/RF/RF-004-newsletter.md)
- **Epic**: [EP-04](../../backlog/epics/EP-04-newsletter-comunicacao.md)
- **Codebase mapping**:
  - [ARCHITECTURE.md — app newsletter e tarefas agendadas](../codebase/ARCHITECTURE.md)
  - [INTEGRATIONS.md §2.3 SendGrid](../codebase/INTEGRATIONS.md)
  - [STACK.md — Celery + Redis](../codebase/STACK.md)
  - [CONCERNS.md — ver INT-1, L-01, L-02, GAP-1/3/4](../codebase/CONCERNS.md)
- **ADRs ativas**:
  - ADR-001 — Celery em vez de ThreadPoolExecutor (justifica tasks.py)
  - ADR-004 — SendGrid (declarada; **não implementada** — ver INT-1)
  - ADR-009 — Gate Celery + retry policy
  - ADR-010 — Prefixo `/api/v1/`
  - [ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md) — resumo semanal no lugar do e-mail por matéria
- **Dependência entre apps**: só `newsletter → articles` (leitura de `Article` em `services.py`)
- **Tests**: [`test_views.py`](../../../backend/apps/newsletter/tests/test_views.py) (inscrição e cancelamento), [`test_services.py`](../../../backend/apps/newsletter/tests/test_services.py) (boas-vindas), [`test_digest.py`](../../../backend/apps/newsletter/tests/test_digest.py) (resumo semanal)
- **Improvement-system**: ADR-009 (Celery gate), bug C2 (double-email histórico)

---

## 9. Open questions (para futuro DESIGN evolutivo)

1. **Quando trocar Gmail SMTP → SendGrid (INT-1)?** O gatilho é o tamanho da lista: um envio por inscrito, todos no mesmo dia, com teto de 500 (§6.6). O plano gratuito do SendGrid (100/dia) **não** comporta uma edição para mais de 100 pessoas; a conta muda em relação ao envio por matéria e precisa ser refeita. Bloqueio: criar conta + DNS records (SPF/DKIM/DMARC). Desbloqueia GAP-1 (bounce webhook) e GAP-5 (event webhooks).
2. **`unsubscribed_at` + `consent_version` + `consent_ip` (L-01/L-02)** — adicionar agora ou postergar até ter caso real de DSAR? Custo de migration < 10min; benefício compliance imediato.
3. **`List-Unsubscribe-Post` (GAP-3)** — adicionar header é 4 linhas em `services.py`. Endpoint POST `/api/v1/newsletter/unsubscribe-oneclick/?token=...` (sem CSRF, AllowAny) — Gmail manda direto. Decisão: implementar agora?
4. **Cleanup policy de inativos**: deletar `is_active=False` após N meses? LGPD exige retenção definida. Sem ADR ainda.
5. **Segmentação por categoria (GAP-2)** — bate em redesenho do model (`Preference` M2M com `Category`). Sprint maior.
6. **Substituir PK `BigAutoField` por `UUIDField`?** — único model fora do padrão UUID. Migration custosa (FKs cross-app inexistentes ajudam — só `id` muda). Coerência arquitetural vs. churn. Não-urgente.

---

_Spec retroativo criado em 2026-06-09. Atualizado em 2026-12-31 com o resumo semanal (ADR-059): saem o sinal, a tarefa e os templates do envio por matéria; entram a tabela de edições, o agendamento e o teto do Gmail. BUG-1 e BUG-2, corrigidos desde junho, passam a constar como resolvidos. Em 2027-01-01, o fluxo 4.1 passa a citar também a página `/newsletter`._
