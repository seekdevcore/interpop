# RF-001 — Publicação e leitura de artigos editoriais

> **Tipo**: Requisito Funcional
> **Prioridade**: 🔴 Imediato (núcleo editorial — sem isto não há produto)
> **Status**: ✅ Realizado em produção (Sprint 1-2, pre-busca) · 🚧 documentação retroativa formalizada nesta entrega

---

## Enunciado de negócio (pt-BR, sem termo técnico)

> **Sistema permite que editor publique artigos editoriais com título, resumo, corpo de texto, capa, autor e editoria, e que leitor anônimo ou autenticado leia esses artigos via URL com slug humano, com contagem de visualização anti-abuso e meta tags ricas para crawlers sociais.**

### Subseção §publicação

> Editor (papel `editor`, `admin` ou `dev`) cria artigo em rascunho, que só precisa do título. Para publicar, são obrigatórios título (até 120 caracteres), resumo (até 240), corpo de texto sem erro de sintaxe, imagem de capa com legenda e uma das 5 editorias canônicas; se algo faltar, o sistema recusa e lista todos os erros ([ADR-061](../../planning/adrs/ADR-061-sintaxe-do-corpo-e-regras-de-publicacao.md)). Enquanto escreve, o editor vê a prévia, e o navegador guarda uma cópia do texto até ele salvar. O endereço da matéria nasce do título, é refeito na primeira publicação e depois não muda. Quando publica, o sistema registra automaticamente o momento da publicação, e a matéria entra no resumo semanal da newsletter (ADR-059).
>
> O corpo aceita comandos para título, negrito, itálico, citação com autoria, link, vídeo do YouTube ou do Vimeo e foto com legenda. Cada matéria tem uma biblioteca de até 5 fotos, sem contar a capa, e o sistema tira delas e da capa a localização e os dados da câmera ([ADR-062](../../planning/adrs/ADR-062-biblioteca-de-fotos-da-materia.md)).

### Subseção §aprovações

> Quem escreve publica a própria matéria sem pedir licença. Duas coisas dependem de aprovação: mudar matéria de outra pessoa e pôr uma matéria no destaque da home. Aprova quem tem "Aprovar alterações e destaques" (no início: `admin` e `dev`), e ninguém aprova a própria proposta ([ADR-052](../../planning/adrs/ADR-052-aprovacoes-editoriais.md)).
>
> **Proposta de alteração**: quem não pode editar a matéria de outra pessoa manda uma proposta para o título, o resumo, o corpo, a categoria ou a legenda da capa. O que está no ar só muda com a aprovação. Se a matéria mudar antes disso, a proposta fica desatualizada e precisa ser refeita. Recusar exige motivo.
>
> **Pedido de destaque**: o autor pede o destaque da própria matéria, que já precisa estar no ar. O pedido vale 7 dias. Aprovado, a matéria toma o lugar da que estava em destaque.
>
> Cada matéria no ar guarda o histórico do que mudou, de quem escreveu e de quem decidiu, e só a equipe o vê. Quem salva a partir de uma tela antiga é avisado, e nada é gravado por cima do texto mais novo.

### Subseção §leitura

> Qualquer leitor (anônimo ou autenticado) acessa o artigo via URL pública no formato `/noticia/<slug-humano>`. O slug aceita acentuação portuguesa (`/noticia/o-novo-disco-da-céu`). Só vê rascunho, na lista ou pelo endereço, quem tem "Criar publicações e ver rascunhos" (no início: `editor`, `admin` e `dev`) ou "Aprovar alterações e destaques" e, sem nenhuma das duas, o próprio autor que pode editar as suas. Para os demais, o endereço de um rascunho responde "não encontrado" ([ADR-054](../../planning/adrs/ADR-054-permissoes-editaveis-no-site.md)).

### Subseção §view_count

> Cada leitura conta como uma visualização, mas o mesmo leitor (mesmo IP) só conta uma vez a cada 5 minutos por artigo. Isso impede inflação artificial por F5 ou recarga acidental. A contagem é usada para ranquear "mais lidos" e nunca decresce.

### Subseção §OG-meta

> Quando alguém compartilha um link de artigo em WhatsApp, Twitter, Facebook, LinkedIn, Telegram, Discord, Slack ou Pinterest, a prévia mostrada (cartão social) traz título, resumo, capa e autor corretos. O sistema detecta o robô do aplicativo de mensagem e responde com a página enriquecida em meta tags, sem depender do JavaScript do navegador.

### Subseção §categorias-fixas

> Sistema oferece exatamente 5 editorias canônicas (Música, Moda, Cinema, Literatura, Cultura Digital). Editor escolhe uma por artigo. Vocabulário é estável — adicionar nova editoria é decisão editorial deliberada, não criação livre por editor (ver Restrição "tags livres deferidas").

---

## Justificativa (por que este requisito existe)

Interpop é um veículo editorial brasileiro de análise crítica de Soft Power e geopolítica da cultura pop. Publicação editorial **é o produto** — sem ela, não há leitor, não há retenção, não há newsletter, não há comentário, não há busca. Todos os demais módulos (`comments`, `newsletter`, `search`, `audit`, `moderation`) lêem ou referenciam `Article`.

Por que cada subseção existe:

- **§publicação**: editor precisa de fluxo de rascunho → publicado para permitir revisão antes do leitor ver. Sem isso, todo erro de digitação vira erro público.
- **§aprovações**: um texto assinado não muda sem que alguém responsável veja, e o destaque da home é um só, disputado por toda a equipe. O histórico mostra quem mudou o quê.
- **§leitura**: URL humana (`/noticia/a-nova-hegemonia-coreana`) é melhor para SEO, compartilhamento e memorização do que `/articles/uuid/`. Acentuação portuguesa importa porque o público é brasileiro e títulos editoriais brasileiros têm acento.
- **§view_count**: KPI editorial mais usado pelo time é "mais lidos da semana". Contagem inflada por F5 do próprio autor invalida o ranking.
- **§OG-meta**: 60-80% do tráfego de artigos editoriais brasileiros vem de redes sociais (Twitter/X + WhatsApp). Cartão social pobre = cliques perdidos.
- **§categorias-fixas**: editorias são identidade de marca. Tag livre cria caos taxonômico (sinônimos, plurais, capitalização) e dilui SEO.

**Implicação de produto**: este RF é a **fundação editorial** — qualquer Sprint que toque artigos deve preservar todos os 6 sub-comportamentos sem regressão.

---

## Realizado por (rastreabilidade ↓)

Este requisito é executado pelos seguintes Epics e Features:

| Epic                                                                            | Feature(s)                                                                                        | Status                          |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------- |
| [EP-02 Publicação editorial](../../backlog/epics/EP-02-publicacao-editorial.md) | [F-10 Publicação e leitura de artigos](../../backlog/features/F-10-publicacao-leitura-artigos.md) | ✅ Done (Sprint 1-2, pre-busca) |

---

## Requisitos Não-Funcionais que limitam este RF

| RNF                                            | Limite imposto                                                                                                                                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [RNF-perf](../RNF/RNF-perf.md)                 | Listing público p95 ≤ 200ms server (cobre índice `(status, -published_at)` em `articles`); LCP/INP/CLS dentro dos gates                                                                                       |
| [RNF-security](../RNF/RNF-security.md)         | `ArticleAccess` (com os valores iniciais do ADR-054, editor X não muda artigo de editor Y, só propõe a mudança; ADR-052); escape XSS no boundary do `body` (defesa em camada única documentada — débito S-01) |
| [RNF-a11y](../RNF/RNF-a11y.md)                 | Página de artigo passa WCAG 2.2 AA; landmarks corretos (`<article>`, `<main>`, `<aside>`); contraste em legenda de capa                                                                                       |
| [RNF-lgpd](../RNF/RNF-lgpd.md)                 | IP do leitor usado apenas como chave de bucket anti-abuse (5 min TTL); não persistido em log de leitura                                                                                                       |
| [RNF-availability](../RNF/RNF-availability.md) | Crawler social tem código próprio — middleware funciona mesmo com SPA quebrada; sitemap.xml e robots.txt servidos dinamicamente                                                                               |

---

## Restrições e fora-de-escopo

- **Tags livres por artigo**: fora de escopo (ADR-002). Vocabulário taxonômico fica restrito às 5 editorias canônicas. Re-avaliar quando volume de artigos passar de ~500.
- **Corpo de texto estruturado em blocos**: fora de escopo hoje (ADR-014). `body` é texto (`TextField` sem `max_length`), com os comandos da ADR-061 escritos dentro dele. Migração para JSON estruturado (com blocos tipados) é decisão editorial futura — depende de demanda do time de redação.
- **Sanitização HTML server-side no boundary**: hoje é **defesa em camada única** (React escapa via JSX). Documentado como débito S-01. Não bloqueia o RF porque o frontend hoje cobre o caso; entra como hardening quando `body` virar JSON estruturado.
- **Status expandido (`submitted`, `archived`)**: fora de escopo. Hoje só `draft` e `published`. Decisão editorial: time aceita "publicar = revisado" sem etapa formal de review-before-publish.
- **Soft-delete**: fora de escopo. `DELETE` é físico e cascateia em `Comment` (LGPD-OK: dado pessoal do leitor sai junto). Padrão NYT/Folha (never delete) será re-avaliado quando volume de artigos publicados passar de ~200.
- **Personalização por leitor**: fora de escopo. Listagem é única para todos. Recomendação por ML / embeddings é roadmap Sprint 6+.
- **Múltiplos autores por artigo**: fora de escopo. Hoje `author` é FK single (`PROTECT`). Coautoria entra se demanda editorial aparecer.
- **Internacionalização (en/es)**: fora de escopo. Conteúdo é pt-BR; UI também.

---

## Decisões técnicas relacionadas (ADRs)

Detalhe completo em [`docs/planning/Improvement-system.md`](../../planning/Improvement-system.md) (gitignored — ver O-01 em CONCERNS). Destaques que afetam diretamente o enunciado deste RF:

- **ADR-002** — Tags livres deferidas: vocabulário editorial fica restrito a 5 editorias canônicas (justifica §categorias-fixas)
- **ADR-009** — Newsletter via Celery. Desde a **ADR-059**, publicar não manda e-mail: a matéria entra no resumo semanal
- **ADR-010** — Prefixo `/api/v1/` em todos os endpoints REST (justifica `GET /api/v1/articles/` vs URL pública `/noticia/<slug>`)
- **ADR-012** — `transaction.atomic` em saves com side-effect múltiplo: garante invariante "apenas 1 matéria no ar em destaque" (`Article.save()`). Desde a ADR-052, uma trava do PostgreSQL cobre também duas trocas no mesmo instante
- **ADR-014** — JSON estruturado no `body` deferido (justifica fora-de-escopo "corpo estruturado")
- **ADR-052** — Aprovações editoriais: proposta de alteração, pedido de destaque, versão e histórico (justifica §aprovações)
- **ADR-061** — Sintaxe do corpo e regras de rascunho e publicação (justifica §publicação)
- **ADR-062** — Biblioteca de fotos da matéria (justifica §publicação)
- **ADR-018** — `SearchIndex` mantido por trigger PL/pgSQL e não por signal (CQRS-lite — `articles` é write model, `search` é read projection)

---

## Histórico

| Data       | Evento                                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sprint 1   | Módulo `apps.articles` bootstrap; `Article` + `Category` models; admin Django; serializers + views                                                                                                        |
| Sprint 2   | Pivô editorial: 5 categorias canônicas (`migrations/0003`); `cover_caption` obrigatório; `SocialOGMiddleware`; sitemap.xml + robots.txt; conversor `<uslug:>` unicode                                     |
| Sprint 4   | Refactor: `send_article_notification` migrou de chamada síncrona para `.delay()` Celery (ADR-009 — C12); read-projection `apps.search` instalada via trigger PL/pgSQL (ADR-018)                           |
| 2026-06-09 | DESIGN.md retroativo materializado ([`docs/specs/articles/DESIGN.md`](../../specs/articles/DESIGN.md)); RF-001 + EP-02 + F-10 preenchidos retroativamente (esta entrega)                                  |
| 2027-01-01 | Corpo com comandos (título, negrito, itálico, citação com autoria, links e vídeo); rascunho só com título; publicação conferida no servidor; limites de 120 e 240 (ADR-061)                               |
| 2027-01-01 | Editor novo: seções, prévia ao lado, salvar rascunho, erros por linha, barra de comandos, guia e cópia neste navegador; endereço refeito na primeira publicação; destaque de rascunho espera a publicação |
| 2027-01-01 | Biblioteca de mídia: até 5 fotos por matéria, citadas no texto pelo nome do arquivo, com legenda obrigatória e regravadas pelo servidor (ADR-062)                                                         |
| 2027-01-01 | Capa regravada pelo servidor, sem os dados da câmera, em JPG, PNG ou WebP de até 10 MB; GIF deixa de ser aceito (ADR-062)                                                                                 |
| 2027-01-01 | Aprovações editoriais no servidor: proposta de alteração, pedido de destaque, histórico e aviso ao salvar de tela antiga (ADR-052). As telas vêm na fatia seguinte                                        |

---

## Cross-references

- [Spec técnica retroativa completa](../../specs/articles/DESIGN.md) — fonte de verdade técnica
- [Epic pai](../../backlog/epics/EP-02-publicacao-editorial.md)
- [Feature](../../backlog/features/F-10-publicacao-leitura-artigos.md)
- [Personas e cenários](../personas-e-cenarios.md) — leitor anônimo, leitor autenticado, editor, admin, dev
- [Architecture overview §5 apps Django](../../architecture/overview.md)
- [CONCERNS.md — débitos S-01, S-06, S-11, D-07, D-10, OPS-1..3](../../specs/codebase/CONCERNS.md)
- [Improvement-system.md](../../planning/Improvement-system.md) — backlog mestre pré-reorg
- RFs vizinhos: [RF-002 comments](RF-002-comments.md), [RF-004 newsletter](RF-004-newsletter.md), [RF-007 busca editorial](RF-007-busca-editorial.md) — todos lêem `Article`
