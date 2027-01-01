# F-10 — Publicação e leitura de artigos

> **Tipo**: Feature consolidada (4 sub-capacidades)
> **Epic pai**: [EP-02 Publicação editorial](../epics/EP-02-publicacao-editorial.md)
> **Sprint de execução**: Sprint 1-2 (pre-busca) — bootstrap + pivô editorial
> **Status**: ✅ Done em produção · 🚧 2 hotfix candidates ativos (OPS-1, D-10)
> **Prioridade**: 🔴 Imediato (núcleo editorial)

---

## Descrição (visão de produto)

Editor (papel `editor`, `admin` ou `dev`) cria rascunho de artigo, que só precisa do título. Para publicar, preenche também resumo, corpo de texto, imagem de capa com legenda e uma das 5 editorias canônicas (Música, Moda, Cinema, Literatura, Cultura Digital); o servidor confere tudo e lista o que falta (ADR-061). O texto pode levar até 5 fotos com legenda, guardadas na biblioteca da matéria (ADR-062). Enquanto escreve, vê a prévia, e o navegador guarda uma cópia do texto até ele salvar. Quando publica, o sistema carimba o momento da publicação, a matéria entra no resumo semanal da newsletter (ADR-059), e o artigo passa a aparecer no listing público.

Leitor (anônimo ou autenticado) acessa o artigo via URL pública `/noticia/<slug-humano>`, com slug em português (`/noticia/a-nova-hegemonia-coreana-no-spotify`). Cada leitura conta como visualização, mas o mesmo IP só conta uma vez a cada 5 minutos para impedir inflação por F5. Quando alguém compartilha o link em WhatsApp/Twitter/Facebook/LinkedIn/Telegram/Discord/Slack, o robô do aplicativo recebe HTML enriquecido com Open Graph e Twitter Card — independente da SPA do navegador.

Esta é a **Feature consolidada** que materializa todo o ciclo editorial. As 4 sub-capacidades cobertas (publicação, leitura, view_count, OG meta) são acopladas no app `apps.articles` por razões históricas — refactor para `apps/seo/` é débito OPS-2 documentado.

---

## Requisitos atendidos (rastreabilidade ↑)

| ID                                                             | Requisito                                                                                        | Relação                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| [RF-001](../../requirements/RF/RF-001-articles.md)             | Sistema permite publicação editorial + leitura via slug humano + OG meta + view_count anti-abuse | Realiza diretamente (todas as 6 subseções) |
| [RNF-perf](../../requirements/RNF/RNF-perf.md)                 | Listing público p95 ≤ 200ms; índices `(status, -published_at)` + `(author, status)`              | Realiza CA12                               |
| [RNF-security](../../requirements/RNF/RNF-security.md)         | `ArticleAccess`, com as permissões da ADR-054; escape XSS no boundary                            | Realiza CA13                               |
| [RNF-a11y](../../requirements/RNF/RNF-a11y.md)                 | WCAG 2.2 AA na página de artigo; landmarks; contraste em legenda                                 | Realiza implícito (frontend)               |
| [RNF-lgpd](../../requirements/RNF/RNF-lgpd.md)                 | IP do leitor usado apenas como chave de bucket (5 min TTL); não persistido                       | Realiza CA06                               |
| [RNF-availability](../../requirements/RNF/RNF-availability.md) | Crawler social tem path server-side dedicado; SPA quebrada não impede preview                    | Realiza CA07                               |

---

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                                                                                                                                                                                                | Como verificar                                                                                                                                                                                                                       | Status                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| **CA01** | Editor publica artigo com título, resumo, corpo de texto, autor, editoria, capa e legenda da capa. O rascunho exige só o título (ADR-061)                                                                                                                                                               | `test_draft_needs_only_the_title`, `test_publishing_without_anything_lists_everything_missing`                                                                                                                                       | ✅                                                                                   |
| **CA02** | Slug é gerado do título (kebab-case, único: sufixa `-1`, `-2` em caso de colisão) e aceita acentuação portuguesa. É refeito na primeira publicação, porque o rascunho pode ter nascido com título provisório, e depois não muda                                                                         | DB constraint `unique=True`; `test_address_is_remade_at_the_first_publication`, `test_address_does_not_change_after_the_first_publication`                                                                                           | ✅                                                                                   |
| **CA03** | A primeira publicação carimba `published_at = now()` automaticamente, pela API e pelo Django admin; a data não muda ao republicar (ADR-060)                                                                                                                                                             | `test_publishing_sends_no_email` (API) e `test_save_model_sets_published_at_when_transitioning_to_published` (admin)                                                                                                                 | ✅                                                                                   |
| **CA04** | Artigo com `status=published` nunca tem `published_at NULL` (invariante I1)                                                                                                                                                                                                                             | Query `Article.objects.filter(status='published', published_at__isnull=True).count() == 0`                                                                                                                                           | 🟠 violado por OPS-1 (mesma causa de CA03)                                           |
| **CA05** | Leitor lê artigo via `/noticia/<slug>` em qualquer dispositivo; slug em português (`/noticia/o-novo-disco-da-céu`) funciona                                                                                                                                                                             | Conversor `UnicodeSlugConverter` registrado em `apps.py:17`                                                                                                                                                                          | ✅                                                                                   |
| **CA06** | `view_count` incrementa apenas 1× por tupla (article, IP, janela 5 min) — bucket anti-abuse                                                                                                                                                                                                             | `test_view_count_incremented_once_per_5min_window`                                                                                                                                                                                   | 🟡 **vaza entre workers gunicorn** (S-06 — Redis resolve)                            |
| **CA07** | Crawler social conhecido (Twitterbot, WhatsApp, facebookexternalhit, LinkedInBot, Slackbot, Discordbot, TelegramBot, Pinterest, redditbot, Applebot) recebe HTML com OG/Twitter Card meta — interceptado por `SocialOGMiddleware` em `/noticia/<slug>`                                                  | Manual `curl -A "WhatsApp/2.0" .../noticia/<slug>/`                                                                                                                                                                                  | 🟡 **sem teste automatizado** (GAP-1)                                                |
| **CA08** | Sistema oferece exatamente 5 editorias canônicas (Música, Moda, Cinema, Literatura, Cultura Digital) — data migration `0003` idempotente                                                                                                                                                                | Migration `0003_seed_pop_culture_categories.py` (linhas 1-19)                                                                                                                                                                        | ✅                                                                                   |
| **CA09** | Cada editoria tem cor e ícone próprios na UI (tokens `--clr-cat-*`)                                                                                                                                                                                                                                     | Tokens em `src/styles/global.css`                                                                                                                                                                                                    | ✅                                                                                   |
| **CA10** | Imagem de capa tem fallback se ausente; `cover_image` + `cover_caption` são obrigatórios para publicar, pela API e pelo Django admin                                                                                                                                                                    | `test_publish_rules.py` e `test_admin_refuses_to_publish_an_incomplete_article`                                                                                                                                                      | ✅                                                                                   |
| **CA11** | Apenas 1 matéria no ar com `is_featured=True` (invariante I2): publicar uma com o destaque desmarca a outra na mesma transação; marcar num rascunho não mexe na que está no ar. Só quem tem `articles.review` marca ou tira, e a matéria que sai do ar perde a marca (ADR-052)                          | `test_marking_article_featured_unsets_previous`, `test_only_one_featured_after_multiple_marks`, `test_featured_draft_waits_to_be_published`, `test_editor_does_not_feature_when_creating`, `test_leaving_the_air_takes_the_mark_off` | ✅                                                                                   |
| **CA12** | Ordenação default em listings: `-published_at, -created_at`                                                                                                                                                                                                                                             | `Article.Meta.ordering` (`models.py:65`)                                                                                                                                                                                             | ✅                                                                                   |
| **CA13** | Corpo de texto (`body`) nunca vira HTML — os comandos da ADR-061 são desenhados com elementos do React, e o resto é texto escapado via JSX (defesa em camada única, débito S-01 documentado)                                                                                                            | `ArticleBody.test.tsx` (o que parece HTML continua texto; `javascript:` nunca vira link); zero `dangerouslySetInnerHTML` em `src/`                                                                                                   | 🟡 **defesa única** (S-01 — quando `body` virar JSON estruturado, sanitização migra) |
| **CA14** | Anon **não vê** rascunhos; quem tem `articles.create` ou `articles.review` vê os de todos, e quem só tem `articles.manage_own` vê os seus                                                                                                                                                               | `test_list_articles_anon_returns_only_published`, `_editor_sees_drafts`, `_reader_does_not_see_drafts`                                                                                                                               | ✅                                                                                   |
| **CA15** | Editor X não edita nem apaga artigo de editor Y via API (`ArticleAccess`, no objeto); pode propor a mudança (CA23)                                                                                                                                                                                      | `test_editor_cannot_update_other_editors_article`, `_cannot_delete_`                                                                                                                                                                 | ✅                                                                                   |
| **CA16** | Ao lado da data original, a matéria mostra "Publicada novamente" ou "Editada" quando voltou ao ar ou teve título, resumo, texto, capa ou legenda alterados; vale a mudança mais recente (ADR-060)                                                                                                       | `test_views.py` ("Datas da matéria"), `test_admin.py` e `Article.dates.test.tsx`                                                                                                                                                     | ✅                                                                                   |
| **CA17** | O corpo aceita título, subtítulo, negrito, itálico, citação com autoria, link para categoria, matéria e endereço externo, e vídeo do YouTube ou do Vimeo, que só carrega depois do clique (ADR-061)                                                                                                     | `articleBodyCases.json`, lido por `test_body_syntax.py` e `articleBody.test.ts`; `ArticleBody.test.tsx`                                                                                                                              | ✅                                                                                   |
| **CA18** | Publicar com erro de sintaxe responde 400 com a linha de cada erro; rascunho com erro é salvo; matéria no ar com `\artigo` quebrado ainda aceita correção no título (ADR-061)                                                                                                                           | `test_publish_rules.py`                                                                                                                                                                                                              | ✅                                                                                   |
| **CA19** | Título até 120 e resumo até 240 caracteres, pela API e pelo Django admin (ADR-061)                                                                                                                                                                                                                      | `test_limits`, `test_admin_has_the_same_limits`                                                                                                                                                                                      | ✅                                                                                   |
| **CA20** | No editor, a pessoa salva rascunho e publica um rascunho salvo; cada erro do corpo aparece com a linha, e clicar nele leva o cursor até lá; com erro, a matéria não é publicada                                                                                                                         | `CreatePost.test.tsx`, `BodyField.test.tsx`                                                                                                                                                                                          | ✅                                                                                   |
| **CA21** | O texto não salvo fica guardado neste navegador, por pessoa e por matéria. A cópia some ao salvar e ao sair da conta, e fica quando a sessão expira. Sair da tela com alteração não salva pede confirmação                                                                                              | `LocalCopy.test.tsx`, `draftCopy.test.ts`, `AuthContext.test.tsx`                                                                                                                                                                    | ✅                                                                                   |
| **CA22** | A matéria aceita até 5 fotos no texto, em JPEG, PNG ou WebP de até 10 MB. O servidor regrava cada uma, sem localização nem dados da câmera. Foto citada que não está na biblioteca impede publicar, com a linha do erro (ADR-062)                                                                       | `test_photos.py`, `test_body_syntax.py`, `Photos.test.tsx`, `ArticleBody.test.tsx`                                                                                                                                                   | ✅                                                                                   |
| **CA23** | Quem não pode editar a matéria de outra pessoa propõe a mudança de título, resumo, corpo, categoria ou legenda. A matéria no ar só muda quando alguém com `articles.review` aprova, e ninguém aprova a própria proposta. Recusar exige motivo. Há no máximo uma proposta pendente por matéria (ADR-052) | `test_proposals.py`, `test_approval_access.py`                                                                                                                                                                                       | ✅ no servidor; telas na fatia 13b                                                   |
| **CA24** | O autor pede o destaque da própria matéria no ar e pode cancelar. O pedido vence em 7 dias; aprovado, troca o destaque da home. Há no máximo um pedido pendente por matéria (ADR-052)                                                                                                                   | `test_feature_requests.py`                                                                                                                                                                                                           | ✅ no servidor; telas na fatia 13b                                                   |
| **CA25** | Nenhuma gravação apaga o texto de outra: quem salva a partir de uma versão antiga recebe 409 e nada muda, e a proposta feita sobre texto que mudou fica desatualizada (ADR-052)                                                                                                                         | `test_versions.py`, `test_any_change_to_the_article_outdates_the_proposal`, `test_approvals_concurrency.py` (só PostgreSQL)                                                                                                          | ✅                                                                                   |
| **CA26** | A matéria no ar guarda o histórico do texto, com quem escreveu e quem decidiu. Proposta, pedido e histórico só aparecem para a equipe; para os demais, o endereço responde 404 (ADR-052)                                                                                                                | `test_versions.py`, `test_outsiders_get_the_same_answer_as_for_an_address_that_does_not_exist`                                                                                                                                       | ✅ no servidor; telas na fatia 13b                                                   |

---

## User Stories

### US10.1 — Editor publica artigo editorial (draft → published)

> **Como** editor (papel `editor`, `admin` ou `dev`)
> **Quero** criar um rascunho de artigo e publicá-lo quando estiver pronto
> **Para** entregar conteúdo editorial revisado ao leitor e colocar a matéria no resumo semanal da newsletter.

- **Prioridade**: 🔴 Imediato
- **Estimativa**: 13 Story Points (consolidada — bootstrap completo)
- **Sprint**: 1-2 (pre-busca)
- **Status**: ✅ Done
- **CAs cobertos**: CA01, CA02, CA03, CA04, CA10, CA11, CA13, CA14, CA15
- **Persona**: [editor + admin + dev](../../requirements/personas-e-cenarios.md)

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Publicação de artigo editorial
  Como editor do Interpop
  Quero criar e publicar artigos
  Para entregar conteúdo revisado ao leitor

Cenário: Editor cria rascunho só com o título
  Dado que estou autenticado como editor "ana@interpop.com.br"
  Quando envio POST para "/api/v1/articles/" só com o título
  Então recebo 201 Created
  E o artigo tem status="draft"
  E o slug é gerado automaticamente a partir do título
  E o campo published_at está vazio
  E o autor do artigo é "ana@interpop.com.br"

Cenário: Editor publica rascunho via API
  Dado que existe um artigo draft completo de minha autoria com slug "sobre-o-bts"
  Quando envio PATCH "/api/v1/articles/sobre-o-bts/" com {"status": "published"}
  Então recebo 200 OK
  E published_at é preenchido com o momento atual
  E o slug é refeito a partir do título, porque é a primeira publicação
  E nenhum e-mail é enviado (a matéria entra no resumo semanal, ADR-059)
  E o artigo aparece na listagem pública anônima

Cenário: Editor publica via Django admin (BUG conhecido OPS-1)
  Dado que existe um artigo draft de minha autoria
  Quando publico pelo Django admin alterando status para "published" e salvando
  Então o status fica como "published"
  Mas published_at permanece NULL
  E o artigo some da ordenação default ("-published_at, -created_at")
  E o invariante I1 é violado
  # Hotfix candidato Sprint 5: mover lógica de carimbo para Article.save() OU override ArticleAdmin.save_model

Cenário: Editor X não edita artigo de editor Y
  Dado que estou autenticado como editor "joao@interpop.com.br"
  E existe um artigo de "ana@interpop.com.br" com slug "sobre-o-bts"
  Quando envio PATCH "/api/v1/articles/sobre-o-bts/" com {"title": "Tentativa hostil"}
  Então recebo 403 Forbidden
  E o título original permanece inalterado
  # ArticleAccess, no objeto: quem tem articles.edit_others edita; os demais propõem (US10.5)

Cenário: Slug é único — sufixa em caso de colisão
  Dado que já existe um artigo com slug "sobre-o-bts"
  Quando crio outro artigo com título "Sobre o BTS"
  Então o novo artigo recebe slug "sobre-o-bts-1"

Cenário: Hero único — marcar como featured desmarca o anterior atomicamente
  Dado que estou autenticado como admin
  E existe artigo A no ar com is_featured=True
  Quando publico o artigo B com is_featured=True
  Então B fica com is_featured=True
  E A fica com is_featured=False
  E a transação é atômica (transaction.atomic)

Cenário: Editor não marca o destaque
  Dado que estou autenticado como editor, sem a permissão articles.review
  Quando publico o artigo B com is_featured=True
  Então B é publicado com is_featured=False
  # O editor pede o destaque (US10.6)

Cenário: Destaque marcado num rascunho espera a publicação
  Dado que estou autenticado como admin
  E existe artigo A no ar com is_featured=True
  Quando salvo o rascunho B com is_featured=True
  Então A continua com is_featured=True
  E A só perde o destaque quando B é publicado

Cenário: Publicar exige a matéria completa
  Dado que existe um artigo draft de minha autoria, sem capa, com slug "sobre-o-bts"
  Quando envio PATCH "/api/v1/articles/sobre-o-bts/" com {"status": "published"}
  Então recebo 400 Bad Request
  E a resposta contém mensagem pt-BR "A imagem de capa é obrigatória."
  E o artigo continua como rascunho

Cenário: Publicar com erro de sintaxe no corpo
  Dado que estou autenticado como editor
  Quando publico uma matéria com "\textbf{sem fechar" na linha 3 do corpo
  Então recebo 400 Bad Request
  E a resposta contém "Linha 3: falta fechar a chave de \textbf{"
  Mas a mesma matéria é salva se eu mandar como rascunho
```

---

### US10.2 — Leitor lê artigo via URL com slug humano

> **Como** leitor (anônimo ou autenticado)
> **Quero** acessar o artigo via URL legível em português
> **Para** ler conteúdo editorial e compartilhar o link com colegas.

- **Prioridade**: 🔴 Imediato
- **Estimativa**: 5 Story Points
- **Sprint**: 1-2 (pre-busca)
- **Status**: ✅ Done
- **CAs cobertos**: CA05, CA06, CA12, CA14
- **Persona**: [leitor anônimo + leitor autenticado](../../requirements/personas-e-cenarios.md)

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Leitura de artigo via slug humano
  Como leitor do Interpop
  Quero acessar artigo por URL legível
  Para ler e compartilhar conteúdo editorial

Cenário: Anônimo lê artigo publicado via slug
  Dado que existe artigo publicado com slug "a-nova-hegemonia-coreana"
  Quando acesso "/noticia/a-nova-hegemonia-coreana"
  Então vejo título, capa, legenda da capa, corpo e autor
  E vejo a editoria com cor e ícone próprios
  E o body aparece com títulos, citações e links, e o que parece HTML continua texto

Cenário: Slug com acentuação portuguesa funciona
  Dado que existe artigo publicado com slug "o-novo-disco-da-céu"
  Quando acesso "/noticia/o-novo-disco-da-céu"
  Então recebo 200 OK e vejo o artigo
  # Conversor <uslug:> aceita \w unicode-aware

Cenário: Anônimo NÃO vê rascunho
  Dado que existe artigo com status="draft"
  Quando o anônimo lista "/api/v1/articles/"
  Então o draft NÃO aparece na resposta
  # visible_to (access.py): o anônimo só recebe as publicadas

Cenário: Editor autenticado vê drafts seus na listagem
  Dado que estou autenticado como editor com 2 drafts e 1 published
  Quando faço GET "/api/v1/articles/"
  Então a resposta contém os 3 artigos (incluindo drafts)
  # visible_to (access.py): articles.create vê todos os rascunhos

Cenário: View_count incrementa 1× por (article, IP, 5min)
  Dado que existe artigo publicado com slug "sobre-o-bts" e view_count=10
  Quando o IP 192.0.2.1 envia POST "/api/v1/articles/sobre-o-bts/view/" 5× em 1 minuto
  Então view_count fica 11 (não 15)
  E o bucket "view_count:sobre-o-bts:192.0.2.1" expira em 5 minutos
  # Em prod com 3 workers gunicorn: vaza para 13 (S-06 — Redis A20 resolve)

Cenário: View_count NÃO incrementa em artigo draft
  Dado que existe artigo draft
  Quando envio POST "/api/v1/articles/<slug>/view/"
  Então recebo 204 No Content
  Mas view_count permanece em 0
  # Invariante I8: filter status='published' na query de UPDATE

Cenário: Ordenação default privilegia publicação recente
  Dado que existem 3 artigos publicados em datas diferentes
  Quando faço GET "/api/v1/articles/"
  Então a ordem é "-published_at, -created_at" (mais recente primeiro)
```

---

### US10.3 — Crawler social recebe cartão rico com OG meta

> **Como** robô de rede social (Twitterbot, WhatsApp, facebookexternalhit, LinkedInBot, Slackbot, Discordbot, TelegramBot, Pinterest, redditbot, Applebot)
> **Quero** receber HTML server-side com Open Graph e Twitter Card preenchidos
> **Para** mostrar prévia (cartão) com título, capa, autor e resumo quando o leitor compartilhar o link.

- **Prioridade**: 🟠 Alta (60-80% do tráfego vem de redes sociais)
- **Estimativa**: 5 Story Points
- **Sprint**: 2 (entrou junto com pivô editorial)
- **Status**: ✅ Done · 🟡 sem teste automatizado (GAP-1)
- **CAs cobertos**: CA07
- **Persona**: crawler social (não-humano)

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Cartão social rico via SocialOGMiddleware
  Como robô de rede social
  Quero receber HTML server-side com OG meta
  Para renderizar prévia correta do artigo

Cenário: WhatsApp recebe HTML com OG meta
  Dado que existe artigo publicado com slug "sobre-o-bts"
  Quando o User-Agent "WhatsApp/2.0" faz GET "/noticia/sobre-o-bts/"
  Então recebo 200 text/html com meta tags OG
  E vejo og:title=<título do artigo>
  E vejo og:description=<excerpt truncado em 300 chars>
  E vejo og:image=<URL absoluta da capa, prefixada com SITE_URL>
  E vejo og:url=<SITE_URL>/noticia/sobre-o-bts/
  E vejo twitter:card=summary_large_image

Cenário: Crawler em artigo draft recebe 404
  Dado que existe artigo draft com slug "rascunho-vazado"
  Quando "facebookexternalhit/1.1" faz GET "/noticia/rascunho-vazado/"
  Então recebo 404
  # Middleware filtra status='published' explicitamente

Cenário: Navegador comum NÃO é interceptado
  Dado o mesmo artigo publicado
  Quando User-Agent "Mozilla/5.0" (humano) faz GET "/noticia/sobre-o-bts/"
  Então a requisição vai direto para o SPA (não passa pelo middleware OG)
  # _CRAWLER_RE só casa com 10 user agents conhecidos (case-insensitive)

Cenário: SITE_URL ausente em produção falha cedo (RNF — anti-OPS-3)
  Dado que SITE_URL não está definido em produção
  Quando o backend inicializa
  Então o boot falha com ImproperlyConfigured
  # Hoje: fallback localhost:5173 hardcoded — OPS-3 ativo
```

---

### US10.4 — Editor categoriza artigo em uma das 5 editorias canônicas

> **Como** editor
> **Quero** classificar o artigo em uma das 5 editorias canônicas (Música, Moda, Cinema, Literatura, Cultura Digital)
> **Para** sustentar a identidade taxonômica da marca e permitir filtragem pelo leitor.

- **Prioridade**: 🟠 Alta
- **Estimativa**: 3 Story Points
- **Sprint**: 2 (pivô editorial)
- **Status**: ✅ Done
- **CAs cobertos**: CA08, CA09
- **Persona**: editor

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Categorização editorial em 5 editorias fixas
  Como editor do Interpop
  Quero escolher entre 5 editorias canônicas
  Para classificar o artigo dentro da identidade da marca

Cenário: Sistema oferece exatamente 5 editorias canônicas após migrations
  Dado que as migrations 0001-0003 foram aplicadas
  Quando consulto Category.objects.all().order_by('name')
  Então vejo exatamente: Cinema, Cultura Digital, Literatura, Moda, Música
  E nenhuma categoria legada (Política, Tecnologia, Cultura, Negócios, Internacional, Economia) sobrevive vazia

Cenário: Apagar categoria deixa artigo órfão (rótulo, não conteúdo)
  Dado que existe artigo na editoria "Música"
  Quando a categoria "Música" é apagada
  Então o artigo permanece (category=NULL via SET_NULL)
  # Invariante I10: conteúdo sobrevive sem categoria

Cenário: API NÃO permite criar categoria nova
  Dado que estou autenticado como editor ou admin
  Quando tento POST "/api/v1/categories/" com {"name": "Esportes"}
  Então recebo 405 Method Not Allowed
  # Vocabulário só muda via data migration OU Django admin (ADR-002)

Cenário: Editor escolhe editoria ao criar artigo
  Dado que estou autenticado como editor
  Quando crio artigo com category_id=<id de "Cinema">
  Então o artigo é salvo com category="Cinema"
  E na resposta vejo o nome e slug da categoria nested

Cenário: Filtrar listagem por editoria
  Quando faço GET "/api/v1/articles/?category__slug=cinema&status=published"
  Então recebo apenas artigos publicados da editoria Cinema
```

---

### US10.5 — Editor propõe mudança na matéria de outra pessoa

> **Como** editor
> **Quero** propor uma correção na matéria de outra pessoa
> **Para** melhorar o texto sem mudar o que está no ar antes de alguém conferir.

- **Prioridade**: 🟠 Alta
- **Sprint**: fatia 13a do Painel (servidor) e 13b (telas)
- **Status**: ✅ servidor · ⬜ telas
- **CAs cobertos**: CA15, CA23, CA25, CA26
- **Persona**: editor + admin + dev

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Proposta de alteração
  Como editor do Interpop
  Quero propor mudanças em matérias de outras pessoas
  Para que elas sejam conferidas antes de ir ao ar

Cenário: Proposta enviada não muda a matéria
  Dado que estou autenticado como editor "joao@interpop.com.br"
  E existe uma matéria no ar de "ana@interpop.com.br", na versão 3
  Quando envio uma proposta com outro título, a partir da versão 3
  Então recebo 201 Created
  E a matéria no ar continua com o título original
  E quem tem articles.review recebe um e-mail com o link do Painel

Cenário: Aprovar põe a proposta no ar
  Dado que existe uma proposta pendente de "joao@interpop.com.br"
  Quando um admin aprova a proposta
  Então a matéria mostra o texto proposto e o aviso "Editada"
  E o histórico registra quem propôs e quem aprovou

Cenário: Quem propôs não aprova
  Dado que enviei uma proposta e tenho articles.review
  Quando tento aprovar a minha proposta
  Então recebo 403 Forbidden

Cenário: A matéria mudou depois da proposta
  Dado que existe uma proposta pendente feita sobre a versão 3
  Quando a autora salva a matéria, que passa para a versão 4
  Então a proposta fica desatualizada
  E aprovar responde 409 Conflict, sem mudar o texto da autora

Cenário: Leitor não descobre que a proposta existe
  Dado que estou autenticado como leitor
  Quando abro o endereço de uma proposta
  Então recebo 404 Not Found
```

---

### US10.6 — Autor pede o destaque da home

> **Como** autor de uma matéria no ar
> **Quero** pedir que ela vire o destaque da home
> **Para** dar mais visibilidade ao texto, sem trocar o destaque por conta própria.

- **Prioridade**: 🟠 Alta
- **Sprint**: fatia 13a do Painel (servidor) e 13b (telas)
- **Status**: ✅ servidor · ⬜ telas
- **CAs cobertos**: CA11, CA24, CA26
- **Persona**: editor + admin + dev

#### Cenários BDD (Gherkin pt-BR)

```gherkin
Funcionalidade: Pedido de destaque
  Como autor de uma matéria
  Quero pedir o destaque da home
  Para que alguém responsável decida a troca

Cenário: Pedido aprovado troca o destaque
  Dado que a matéria A é o destaque da home
  E existe um pedido pendente para a matéria B
  Quando um admin aprova o pedido
  Então B vira o destaque da home
  E A deixa de ser

Cenário: Pedido vence em 7 dias
  Dado que existe um pedido feito há mais de 7 dias
  Quando um admin tenta aprovar
  Então recebo 409 Conflict
  E o autor pode fazer um pedido novo

Cenário: Matéria que saiu do ar
  Dado que existe um pedido pendente para uma matéria que voltou a rascunho
  Quando um admin tenta aprovar
  Então recebo 409 Conflict
  E o destaque da home não muda
```

---

## Tasks (implementação — retroativas Sprint 1-2, pre-busca)

### Tasks US-bound (T10.X — todas ✅ Done — Sprint 1-2, pre-busca)

| ID       | Descrição                                                                                                                                                                | Prioridade | Sprint    | Nota                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | --------- | ------------------------------------------------------------------------------------------------ |
| T10.1.1  | Bootstrap `apps.articles` (apps.py, urls.py, admin.py, models.py base)                                                                                                   | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.2  | Model `Article` (UUID PK, title, slug unique, excerpt, body, cover_image, author PROTECT, status)                                                                        | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.3  | Model `Category` (name unique, slug unique, ordering by name)                                                                                                            | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.4  | Migrations `0001_initial` + `0002_initial` — schema base                                                                                                                 | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.5  | `Article._unique_slug()` — sufixa `-1`, `-2` em caso de colisão                                                                                                          | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.6  | `Article.save()` override com `transaction.atomic` para invariante I2 (único featured)                                                                                   | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca) — ADR-012                                                        |
| T10.1.7  | `Category.save()` override com `slugify(name, allow_unicode=True)`                                                                                                       | 🟡         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.8  | `ArticleWriteSerializer` — `cover_image` + `cover_caption` obrigatórios na criação                                                                                       | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.9  | `ArticleListSerializer` (plano, sem body) + `ArticleDetailSerializer` (com body + cover_caption)                                                                         | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.10 | `ArticleListView` + `ArticleDetailView` (DRF generic views) com filtros `category__slug`, `status`, `is_featured`, busca `?search=`, ordering                            | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.11 | `CategoryListView` (read-only, AllowAny — 5 itens fixos)                                                                                                                 | 🟡         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.12 | URLs `/api/v1/articles/` + `/api/v1/articles/<uslug:slug>/` + `/api/v1/categories/` (prefixo ADR-010)                                                                    | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.13 | `ArticleDetailView.perform_create/update` carimba `published_at = now()` em transição draft → published                                                                  | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca) — **causa de OPS-1** (não roda via admin)                        |
| T10.1.14 | Permissions: `IsPublisherOrReadOnly` (view-level) + `IsOwnerOrAdmin` (object-level — editor X não toca artigo de editor Y)                                               | 🔴         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.1.15 | Signal `pre_save` — snapshot `_prev_status` (anti-double-fire de newsletter)                                                                                             | 🟠         | 2         | 🔁 Removido em 2026-12-31 (ADR-059): publicar não manda e-mail                                   |
| T10.1.16 | Signal `post_save` — dispara `send_article_notification.delay(article_id)` (lazy import anti-circular)                                                                   | 🟠         | 2         | 🔁 Removido em 2026-12-31 (ADR-059): publicar não manda e-mail                                   |
| T10.1.17 | `ArticleAdmin` Django — `list_display`, `list_filter`, `search_fields`, `prepopulated_fields={'slug':('title',)}`, ~~action `resend_notification`~~ (saiu com a ADR-059) | 🟡         | 1         | ✅ Done (Sprint 1-2, pre-busca) — **OPS-1 origina aqui** (admin não chama perform_create/update) |
| T10.1.18 | Migration `0003_seed_pop_culture_categories` — idempotente via `get_or_create`; remove 6 legadas se vazias                                                               | 🔴         | 2         | ✅ Done (Sprint 1-2, pre-busca) — pivô editorial                                                 |
| T10.1.19 | Migration `0004_article_cover_caption` — `CharField(300)` blank/default                                                                                                  | 🟡         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.2.1  | `ArticleViewCountView` (POST `/api/v1/articles/<slug>/view/`) — bucket anti-abuse `cache.add(key, True, 300)`                                                            | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.2.2  | Atomic update `Article.objects.filter(slug=..., status='published').update(view_count=F('view_count')+1)`                                                                | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca) — invariante I8                                                  |
| T10.2.3  | `apps.audit.get_client_ip` — extração X-Forwarded-For única no projeto (C13)                                                                                             | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.3.1  | `og_middleware.py` — `SocialOGMiddleware` com regex `_CRAWLER_RE` (10 user agents)                                                                                       | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.3.2  | `_render_og_html(article)` — gera HTML mínimo com OG/Twitter Card meta; escape via `_escape` custom (débito S-11)                                                        | 🟡         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.3.3  | `sitemaps.py` — sitemap.xml manual (SimplerXMLGenerator) apontando para `SITE_URL` (frontend), não backend                                                               | 🟡         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.3.4  | `robots_view.py` — robots.txt dinâmico com `Disallow: /api/`, `/django-admin/` + linha Sitemap                                                                           | 🟡         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.3.5  | `converters.py` — `UnicodeSlugConverter` registrado como `<uslug:>` global em `ready()` (anti-`RemovedInDjango60Warning`)                                                | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.4.1  | `Category` admin com `prepopulated_fields={'slug':('name',)}` (criação manual rápida)                                                                                    | 🟡         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                                                  |
| T10.6.1  | Permissão `articles.review`, versão da matéria e histórico (`saving.py`, migration `0007`)                                                                               | 🟠         | fatia 13a | ✅ Servidor (ADR-052)                                                                            |
| T10.6.2  | Proposta de alteração: enviar, ler, aprovar, recusar e desatualizar (`proposals.py`)                                                                                     | 🟠         | fatia 13a | ✅ Servidor (ADR-052)                                                                            |
| T10.6.3  | Pedido de destaque: pedir, cancelar, aprovar, recusar e vencer (`featuring.py`)                                                                                          | 🟠         | fatia 13a | ✅ Servidor (ADR-052)                                                                            |
| T10.6.4  | E-mail a quem decide, auditoria e contagem de "Esperando aprovação"                                                                                                      | 🟠         | fatia 13a | ✅ Servidor (ADR-052)                                                                            |
| T10.6.5  | Telas das aprovações no Painel e no editor                                                                                                                               | 🟠         | fatia 13b | ⬜ A fazer                                                                                       |

### Tasks de teste (baseline retroativa — Sprint 1-2, pre-busca)

| ID      | Descrição                                                                                                                       | Prioridade | Sprint    | Status                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------- | -------------------------------------------------------------- |
| T10.5.1 | `test_views.py` — 21+ testes cobrindo CRUD, permissões, filtros, featured-único, view_count                                     | 🔴         | 1-2       | ✅ Done (Sprint 1-2, pre-busca)                                |
| T10.5.2 | `test_article_publish_triggers_send_article_notification_once` — invariante I1 + dispatcher Celery                              | 🔴         | 4         | 🔁 Removido em 2026-12-31 (ADR-059): publicar não manda e-mail |
| T10.5.3 | `test_view_count_incremented_once_per_5min_window` — bucket anti-abuse (I4)                                                     | 🟠         | 2         | ✅ Done (Sprint 1-2, pre-busca)                                |
| T10.5.4 | `test_only_one_featured_after_multiple_marks` — invariante I2 (atomic)                                                          | 🟠         | 1         | ✅ Done (Sprint 1-2, pre-busca)                                |
| T10.5.5 | Testes das aprovações: permissões, versões, propostas, pedidos, avisos e duas gravações ao mesmo tempo (estes só no PostgreSQL) | 🟠         | fatia 13a | ✅ Done (ADR-052)                                              |

### Tasks transversais (TX-NN — configurações técnicas e infraestrutura cruzada)

| ID    | Descrição                                                                                 | Prioridade | Quando                                                   |
| ----- | ----------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------- |
| TX-01 | Configurar `MEDIA_URL` + `MEDIA_ROOT` para `cover_image` upload (`media/covers/%Y/%m/`)   | 🔴         | ✅ Done (Sprint 1-2, pre-busca)                          |
| TX-02 | Wire de `MIDDLEWARE` em `config/settings/base.py` (`SocialOGMiddleware` na ordem correta) | 🟠         | ✅ Done (Sprint 1-2, pre-busca)                          |
| TX-03 | Wire de URLs globais para `/sitemap.xml` + `/robots.txt` + `/noticia/<uslug:slug>/`       | 🟠         | ✅ Done (Sprint 1-2, pre-busca)                          |
| TX-04 | Configurar `SITE_URL` em `.env` (fallback `localhost:5173` hardcoded — débito OPS-3)      | 🟠         | ✅ Done (Sprint 1-2, pre-busca) — **débito OPS-3 ativo** |

---

## Definition of Done — verificação

- [x] CA01, CA02, CA05, CA08, CA09, CA10, CA11, CA12, CA14, CA15 verificados por test automatizado
- [ ] **CA03, CA04 violados em produção via Django admin** (OPS-1 — hotfix candidato Sprint 5)
- [x] CA06 ok em dev/testes; 🟡 vaza entre workers gunicorn em prod (S-06 — A20 Redis resolve)
- [ ] CA07 sem teste automatizado (GAP-1 — Sprint de hardening de testes)
- [x] CA13 mantido por escape JSX (defesa única — débito S-01 documentado)
- [x] US10.1, US10.2, US10.3, US10.4 com cenários BDD rodando verde (`apps/articles/tests/test_views.py` 21+ testes)
- [x] Todas as Tasks Imediate/Alta done com referência ao código
- [x] Code-review implícito (módulo em produção desde Sprint 2)
- [x] Documentação cruzada atualizada — RF-001 + EP-02 + [DESIGN.md](../../specs/articles/DESIGN.md) citam esta Feature
- [x] Em produção desde Sprint 2 (sem hotfix de regressão até 2026-06-09)

**Status final**: ✅ **Done** com 2 hotfix candidates (OPS-1 admin published_at + D-10 cover URL relativa em email) e 1 GAP de teste (GAP-1 crawler social). Não bloqueia evolução do produto, mas justifica Sprint de housekeeping.

---

## Open Questions (para futuro DESIGN evolutivo)

1. **OPS-1 — Publicar via Django admin não preenche `published_at`** (artigos somem da ordenação default). Hotfix: mover lógica de carimbo do `views.py:64,87` para `Article.save()` OU override `ArticleAdmin.save_model`. Prefira o segundo: mais cirúrgico, não acopla model a regra de boundary. **Sprint 5 candidato.**
2. **S-06 — `view_count` bucket vaza entre workers gunicorn** (LocMemCache per-process; 3 workers = 3× o limite por IP). Resolve com Redis distribuído (A20). Sem isso, ranking "mais lidos" infla artificialmente.
3. **ADR-002 — Tags livres entram quando?** Vocabulário fixo é decisão deliberada, mas re-avaliar quando volume passar de ~500 artigos publicados. Métrica de gatilho: editor pedindo classificação fora das 5 categorias > 5×/mês.
4. **ADR-014 — `body` JSONField estruturado entra quando?** Citação, link e vídeo já cabem no texto, com os comandos da ADR-061. Entra quando o time editorial demandar o que eles não cobrem (embed de tweet/Instagram, por exemplo). Migração: dual-write durante 2 sprints, depois flip de leitura, depois drop do `body` em texto.
5. **OPS-2 — Refactor SEO para `apps/seo/`?** Extrair `sitemap.py` + `robots_view.py` + `og_middleware.py` + conversor. Custo: tocar `MIDDLEWARE` em `base.py` + URLs globais + dependência circular com Article. Benefício: SRP + reuso do middleware em outros tipos de página (Sobre, Newsletter landing).
6. **Soft-delete em Article?** Padrão NYT/Folha (never delete) vs LGPD (apagar = remover dado pessoal de leitor). Decisão depende de pedido editorial. Re-avaliar a partir de 200 publicados.
7. **OG meta — sem teste automatizado (GAP-1)**. Test client + `HTTP_USER_AGENT='WhatsApp/2.0'` cobre invariante I5 em 5 LoC. Por que não temos? Sprint 1-2 priorizou cobertura de domínio sobre middleware.
8. **D-10 — newsletter envia link de capa quebrado** (relativo em email). Hotfix: usar `SITE_URL + article.cover_image.url` em template de email. Sprint 5 candidato (junto com OPS-1).

---

## Specs técnicas relacionadas

- [DESIGN.md](../../specs/articles/DESIGN.md) — spec retroativo completo (fonte de verdade técnica)
- [CONCERNS.md](../../specs/codebase/CONCERNS.md) — débitos S-01, S-06, S-11, D-07, D-10, OPS-1..6, GAP-1..4
- [ARCHITECTURE.md](../../specs/codebase/ARCHITECTURE.md) — grafo de apps (Ca=4 / Ce=3 / I=0.43)
- [CONVENTIONS.md](../../specs/codebase/CONVENTIONS.md) — permissions, slug, UUID
- [STRUCTURE.md](../../specs/codebase/STRUCTURE.md) — `backend/apps/articles/`
- [Improvement-system.md](../../planning/Improvement-system.md) — backlog mestre pré-reorg

---

## Cross-references resumidas

| Direção                    | Onde                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ Requisitos atendidos     | [RF-001](../../requirements/RF/RF-001-articles.md), [RNF-perf](../../requirements/RNF/RNF-perf.md), [RNF-security](../../requirements/RNF/RNF-security.md), [RNF-a11y](../../requirements/RNF/RNF-a11y.md), [RNF-lgpd](../../requirements/RNF/RNF-lgpd.md), [RNF-availability](../../requirements/RNF/RNF-availability.md) |
| ↑ Epic pai                 | [EP-02](../epics/EP-02-publicacao-editorial.md)                                                                                                                                                                                                                                                                            |
| → Sprint(s)                | Sprint 1 (bootstrap), Sprint 2 (pivô editorial + middleware OG)                                                                                                                                                                                                                                                            |
| → Specs técnicas           | [DESIGN.md retroativo](../../specs/articles/DESIGN.md) + ADRs 002/009/010/012/014/018/052                                                                                                                                                                                                                                  |
| → Features filhas          | n/a (F-10 consolida — não é Epic)                                                                                                                                                                                                                                                                                          |
| → Features que dependem    | [F-30 Busca por texto livre](F-30-busca-texto-livre.md) (read-projection via trigger PL/pgSQL sobre Article — ADR-018)                                                                                                                                                                                                     |
| ← Features irmãs sob EP-02 | (única Feature do Epic — granularidade deliberada)                                                                                                                                                                                                                                                                         |

---

_F-10 ✅ Done desde Sprint 2 (2026 H1, pre-busca). Formalizada retroativamente em 2026-06-09. **Hotfix candidate Sprint 5**: OPS-1 (admin published_at NULL) — bug latente que viola invariante I1 e some artigos da ordenação default. Custo de fix: ~30 LoC + 1 teste. Impacto: alto (qualquer artigo publicado pelo admin Django fica "invisível" no listing default)._
