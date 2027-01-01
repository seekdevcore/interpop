# RF-004 — Newsletter editorial

> **Tipo**: Requisito Funcional
> **Prioridade**: 🟠 Alta
> **Status**: ✅ Realizado em código (Sprint 2-3) · 📝 documentação retroativa concluída em 2026-06-09

---

## Enunciado de negócio (pt-BR)

> **Sistema permite que leitor (autenticado ou anônimo via email) se cadastre para receber newsletter editorial via email, receba uma vez por semana um resumo com as matérias publicadas, e se descadastre via link único em qualquer email recebido.**

A newsletter é a **única feature do Interpop que manda e-mail para a lista inteira**. É também o único canal de retenção fora da home — leitor que opt-in vira leitor recorrente sem depender de SEO ou redes sociais.

### Subseção §subscribe

> Leitor digita apenas o email em formulário público (convite acima do rodapé e página `/newsletter`). Sistema valida formato + normaliza (lower+strip), grava em `newsletter_subscribers` com `is_active=True` e dispara welcome email assíncrono. Cadastro NÃO exige conta no site — leitor anônimo é cidadão de primeira classe na newsletter.

### Subseção §welcome

> Após inscrição bem-sucedida, sistema envia 1 email de boas-vindas confirmando a inscrição e contendo o link único de descadastro (token UUID). Envio é assíncrono via Celery (`send_welcome_email`) — falha SMTP não trava o subscribe nem aparece pra leitor.

### Subseção §resumo-semanal

> Toda **sexta-feira, às 9h de Brasília**, o sistema manda a cada inscrito ativo um resumo com as matérias publicadas desde a sexta anterior, às 9h: título, resumo, autor, editoria, capa e link de cada uma. Semana sem matéria não gera e-mail. Publicar uma matéria não manda nada.

Regras:

- Cada pessoa recebe uma edição **no máximo uma vez**, mesmo que a tarefa seja refeita.
- Quem cancela antes do envio não recebe, mesmo que o envio já esteja na fila.
- Rascunho, matéria com data futura e matéria despublicada ficam de fora.
- Assunto: o título da matéria mais recente e, se houver mais, "e mais N análises".

Decisão: [ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md).

### Subseção §unsubscribe-1-click

> Todo email contém link único `${SITE_URL}/newsletter/cancelar/<token>` com UUID de 122 bits entrópicos. Clicar carrega página FE que faz POST `/api/v1/newsletter/unsubscribe/` com o token no body. Sistema marca `is_active=False`, preserva o `unsubscribe_token` (re-subscribe futuro reaproveita), retorna confirmação amigável. Double-unsubscribe (clicar 2x) retorna 400 com mensagem legível, nunca 500.

---

## Justificativa (por que este requisito existe)

Interpop é leitura longa. Tráfego depende de:

1. Leitores diretos que voltam à home → frágil, depende de hábito
2. SEO → médio prazo, depende de autoridade de domínio
3. Redes sociais → alta variância, depende de algoritmo de terceiros
4. **Newsletter** → único canal **owned**, 1ª-party, sem intermediário

Sem newsletter, cada publicação só atinge quem já estava lendo naquele dia. Com newsletter, as matérias da semana chegam a **toda a lista ativa**, num e-mail só.

**Implicação de produto**: newsletter é base de retenção e de medição editorial. Quando segmentação por editoria existir (GAP futuro, Sprint 8), também vira base de monetização (sponsor por editoria).

---

## Realizado por (rastreabilidade ↓)

| Epic                                                                                  | Feature(s)                                                                       | Status                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [EP-04 Newsletter e comunicação](../../backlog/epics/EP-04-newsletter-comunicacao.md) | [F-40 Newsletter editorial](../../backlog/features/F-40-newsletter-editorial.md) | ✅ Done (Sprint 2-3, retroativo documentado 2026-06-09) |
| [EP-04 Newsletter e comunicação](../../backlog/epics/EP-04-newsletter-comunicacao.md) | F-41 Bounce handling + open rate                                                 | ⏳ Sprint 8                                             |
| [EP-04 Newsletter e comunicação](../../backlog/epics/EP-04-newsletter-comunicacao.md) | F-42 Segmentação por editoria                                                    | ⏳ Sprint 8                                             |
| [EP-04 Newsletter e comunicação](../../backlog/epics/EP-04-newsletter-comunicacao.md) | F-43 A/B subject lines                                                           | ⏳ Sprint 8+                                            |

---

## Restrições e fora-de-escopo

| Item                                                  | Status                                                                                                                             |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Bounce handling automatizado**                      | ❌ Não existe — hard-bounce reentra em toda edição, degrada reputação SMTP. Backlog F-41 Sprint 8. Bloqueado por INT-1 (SendGrid). |
| **Open rate tracking via pixel**                      | ❌ Não existe — sem pixel, sem UTM padronizado. Backlog F-41 Sprint 8 **com opt-in LGPD granular** obrigatório (L-01).             |
| **Segmentação por editoria**                          | ❌ Não existe — toda edição vai para 100% da lista ativa. Backlog F-42 Sprint 8.                                                   |
| **A/B subject lines**                                 | ❌ Não existe — sem instrumentação de campanha. Backlog F-43 Sprint 8+.                                                            |
| **Escolha de frequência** (diário, semanal ou mensal) | ❌ Não existe — a frequência é uma só, semanal. Backlog longo prazo.                                                               |
| **`unsubscribed_at` timestamp**                       | ❌ Não existe — cancelamento muda só `is_active`. Métricas churn impossíveis. Débito L-02.                                         |
| **Proof de consentimento granular** (LGPD)            | ❌ Apenas `subscribed_at` registrado — sem IP, sem `consent_version`, sem texto exato. Débito L-01.                                |
| **`List-Unsubscribe-Post` RFC 8058**                  | ❌ Header ausente — Gmail/Outlook não mostram botão nativo de cancelar. Débito GAP-3.                                              |
| **Idioma**                                            | Só português brasileiro. Templates `welcome.{html,txt}` e `weekly_digest.{html,txt}` em pt-BR exclusivamente.                      |
| **Personalização**                                    | Conteúdo do email é fixo — não considera histórico do leitor. Fora de escopo.                                                      |
| **Salvar buscas / alertas custom**                    | Fora de escopo (relação com F-31/F-32 da busca editorial é zero).                                                                  |

---

## RNFs aplicáveis

- [RNF-security](../RNF/RNF-security.md) — throttle de subscribe; token UUID não-enumerável; CSRF AllowAny justificado
- [RNF-lgpd](../RNF/RNF-lgpd.md) — opt-in explícito; direito ao esquecimento via unsubscribe; débitos L-01/L-02 priorizados
- [RNF-availability](../RNF/RNF-availability.md) — envio via Celery worker, com agendamento no Celery beat; SMTP falha não trava endpoint; Gmail SMTP teto 500/dia ([o que acontece acima disso](../../specs/newsletter/DESIGN.md))
- [RNF-a11y](../RNF/RNF-a11y.md) — templates HTML inline-CSS com alt em imagens; texto puro em multipart fallback

---

## Decisões técnicas relacionadas (ADRs)

- **ADR-001** — Celery em vez de ThreadPoolExecutor (justifica os envios assíncronos; o exemplo `send_article_notification` de lá saiu com a ADR-059)
- **ADR-004** — SendGrid declarado como provider transacional ⚠️ **NÃO implementado** — produção usa Gmail SMTP (`smtp.gmail.com`, app password). Migração SendGrid é troca de 3 env vars sem código (INTEGRATIONS.md §SendGrid).
- **ADR-009** — Gate Celery + retry policy: `autoretry_for=(Exception,)` + backoff exponencial até 300s
- **ADR-010** — Prefixo `/api/v1/` em todos os endpoints
- **[ADR-059](../../planning/adrs/ADR-059-resumo-semanal-da-newsletter.md)** — resumo semanal no lugar do e-mail por matéria: janela fixa, envio sem repetição e horário

---

## Bugs invisíveis resolvidos

| Bug   | O quê                                                                                      | Resolvido                                                                                 |
| ----- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| BUG-1 | A capa ia no e-mail com endereço relativo, e aparecia quebrada para todos os inscritos     | 2026-06-09 (`39b85c67`). O resumo semanal também usa endereço absoluto, com teste próprio |
| BUG-2 | `send_welcome` engolia a exceção, e a tarefa nunca tentava de novo quando o e-mail falhava | 2026-06-09 (`7ac496fb`). A exceção sobe para a tarefa do Celery                           |

---

## Histórico

| Data       | Evento                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Sprint 2   | Inscrição + welcome + endpoints REST implementados                                                                              |
| Sprint 3   | Notificação por artigo publicado + signal cross-app reverso em `apps.articles.signals` (fix do bug C2 — double-email histórico) |
| 2026-05-29 | Observação BUG-1 (cover URL relativa em emails) documentada                                                                     |
| 2026-06-09 | Observação BUG-2 (`send_welcome` swallow mata retry da task) confirmada via análise comparativa task↔service                    |
| 2026-06-09 | RF-004 preenchido retroativamente (chore/docs-reorg PR #39)                                                                     |
| 2026-06-09 | BUG-1 e BUG-2 corrigidos                                                                                                        |
| 2026-12-31 | Resumo semanal no lugar do e-mail por matéria (ADR-059, decisão F6)                                                             |

---

## Cross-references

- [DESIGN técnico completo do módulo](../../specs/newsletter/DESIGN.md) — 9 seções incluindo invariantes, débitos, runbook
- [Personas e cenários](../personas-e-cenarios.md) — leitor anônimo + autenticado
- [EP-04 (backlog)](../../backlog/epics/EP-04-newsletter-comunicacao.md)
- [F-40 Newsletter editorial (feature)](../../backlog/features/F-40-newsletter-editorial.md)
- [INTEGRATIONS.md §SendGrid](../../specs/codebase/INTEGRATIONS.md) — config real vs declarada
- [CONCERNS.md](../../specs/codebase/CONCERNS.md) — débitos INT-1, L-01, L-02, GAP-1/3/4/5
