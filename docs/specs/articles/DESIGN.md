# Design — Módulo `articles` (retroativo)

> **Tipo**: Spec retroativo · **Versão**: v1 · **Data**: 2026-06-09 · **Status**: ✅ Em produção
> **Realiza**: [RF-001 — Publicação editorial](../../requirements/RF/RF-001-articles.md)
> **Epic**: [EP-02 — Publicação editorial](../../backlog/epics/EP-02-publicacao-editorial.md)
> **Specialist**: `backend-architect` (retroativo). Concentração no boundary backend; SEO/OG e sitemap são responsabilidades adjacentes que **vivem dentro do app** por acoplamento histórico (ver §7 OPS-1).

---

## 0. Responsabilidade

`apps.articles` é o **hub editorial** do Interpop: define o `Article` (UUID, `slug`, `status`, `body`, `cover_image`, `view_count`, `is_featured`) e `Category` (5 categorias fixas pós-pivô: Música/Moda/Cinema/Literatura/Cultura Digital — `migrations/0003`). Guarda também o histórico da matéria, as propostas de alteração e os pedidos de destaque (ADR-052). Materializa o ciclo de vida editorial (`draft → published`) com `published_at` carimbado **por `publication.py`, chamado pela API e pelo admin** (não no model), bucket anti-abuse de `view_count` por (slug, IP, 5min), invariante de "featured único" no `save()`, com `transaction.atomic` e uma trava do PostgreSQL, e três responsabilidades adjacentes carregadas pelo app: (a) middleware OG para crawlers sociais em `/noticia/<slug>`, (b) `sitemap.xml` + `robots.txt` apontando para o **frontend**, (c) conversor de path `<uslug:>` registrado global em `ready()`. É **Ca=4 / Ce=2 / I=0.33** no grafo de apps (ARCHITECTURE §dependências) — toda escrita editorial passa aqui; `comments`, `audit`, `newsletter` e `search` leem do modelo `Article`.

---

## 1. Stack (dependências entre apps)

| Dependência  | O que `articles` importa                                                                                                                                                             | Direção / Uso                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `apps.users` | `ArticleAccess`, `Can`, `IsNotBanned` (`permissions.py`); `user_can`, `user_can_now`, `roles_that_can` (`access.py`); `UserPublicSerializer`; `AUTH_USER_MODEL`                      | Quem pode o quê, sempre pelas permissões editáveis no site (ADR-054)                              |
| `apps.audit` | `get_client_ip` (extração X-Forwarded-For única no projeto, C13); `AuditLog`                                                                                                         | Chave do bucket de `view_count`; registro de propostas, pedidos e destaque (`saving.py`, ADR-052) |
| **Quem lê**  | `comments` (FK→Article), `search` (read-projection via trigger PL/pgSQL — ADR-018), `audit` (`AdminMetricsView`), `newsletter` (lê as matérias da semana em `services.py` — ADR-059) | Sentido inverso — `articles` é hub editorial                                                      |

Há `publication.py` (regra única das datas de publicação, republicação e edição, e do endereço refeito na primeira publicação, usada pela API e pelo admin; ADR-060), `validation.py` (o que o rascunho e a publicação exigem, também para os dois; ADR-061), `body_syntax.py` (os erros de sintaxe do corpo; ADR-061), `photos.py` (limites e preparo das fotos da biblioteca; ADR-062), `cover.py` (limites e regravação da capa; ADR-062), `signals.py` (apaga do disco a foto que saiu do banco; ADR-062), `admin.py`, `og_middleware.py` (não-DRF — intercepta nginx-origin), `sitemaps.py` (não usa `django.contrib.sitemaps` — explicação em `sitemaps.py:1-9`), `robots_view.py`, `converters.py` (`<uslug:>` único registro do projeto — `apps.py:13`). As aprovações editoriais (ADR-052) ficam em:

- `saving.py`: o caminho único de gravação da matéria, para a API, o admin e a aprovação. Trava a linha, compara e sobe a versão, grava o histórico, desatualiza a proposta pendente e registra no `AuditLog`.
- `proposals.py` e `featuring.py`: as regras da proposta e do pedido de destaque.
- `access.py`: quem vê cada matéria, quem lê as aprovações e o que espera decisão.
- `approval_views.py` e `approval_serializers.py`: os endereços e o formato das respostas.
- `tasks.py`: os avisos por e-mail a quem decide.

**Não há** `services.py` nem `permissions.py` próprios: as permissões vêm de `apps.users` (débito D-07 documentado: lógica do `ArticleViewCountView` poderia migrar para `services.py`).

---

## 2. Data model

### 2.1 `Category` (`models.py:7-22`)

| Campo  | Tipo                           | Notas                                                                                     |
| ------ | ------------------------------ | ----------------------------------------------------------------------------------------- |
| `name` | `CharField(100)` unique        | 5 valores canônicos pós-pivô editorial (`migrations/0003_seed_pop_culture_categories.py`) |
| `slug` | `SlugField(100)` unique, blank | Auto-gerado via `slugify(name, allow_unicode=True)` no `save()` (`models.py:16-19`)       |

**Meta**: `db_table='categories'`, `ordering=['name']`. Sem FK a `User` (categoria é vocabulário global, não user-owned). **Onde nasce categoria nova**: data migration (`migrations/0003` é o padrão) **OU** Django admin (`admin.py:8-11` com `prepopulated_fields`). API expõe apenas `GET /api/v1/categories/` — **não há POST/PATCH público**. Decisão deliberada: vocabulário editorial é estável (ADR-002 — tags livres deferidas).

### 2.2 `Article` (`models.py:25-95`)

| Campo            | Tipo                                                              | Notas                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | `UUIDField` PK `default=uuid4`                                    | Convenção UUID do projeto (bate com `User.id` e `Comment.id`)                                                                                                                                                                                                                                                           |
| `title`          | `CharField(500)`                                                  | A coluna aceita 500; a API e o admin, até **120** (`validation.py`, ADR-061)                                                                                                                                                                                                                                            |
| `slug`           | `SlugField(520)` unique, **blank**, db_index                      | Gerado do título via `_unique_slug()` — sufixa `-1`, `-2` até achar único; título sem letra nem número vira `materia`. É refeito na **primeira publicação** (`publication.py`) e depois não muda. **`allow_unicode=True`** → requer conversor `<uslug:>` no path (`converters.py:16`)                                   |
| `excerpt`        | `TextField(max_length=1000)`                                      | Usado no card de listing + `og:description` (`og_middleware.py:54`, truncado em 300). A API e o admin aceitam até **240** caracteres (ADR-061)                                                                                                                                                                          |
| `body`           | `TextField()` **sem `max_length`**                                | Texto puro com os comandos da ADR-061 (`\section{}`, `\textbf{}`, `\begin{quote}`…), conferidos ao publicar; JSON estruturado deferido (ADR-014). **Sem sanitização HTML no boundary** — débito S-01 (CONCERNS)                                                                                                         |
| `cover_image`    | `ImageField(upload_to='covers/%Y/%m/')` null/blank                | JPEG regravado por `cover.py`, na API e no admin: até 1920 px, com nome aleatório e sem EXIF (ADR-062). Salva em `media/covers/2026/06/...`. URL é **relativa**; o e-mail da newsletter completa com `SITE_URL` (D-10, resolvido em 2026-06-09)                                                                         |
| `cover_caption`  | `CharField(300)` blank/default=''                                 | "Padrão G1/Folha — `Foto: Agência`". Pode ficar vazia no rascunho; **obrigatória para publicar** (`validation.py`, ADR-061)                                                                                                                                                                                             |
| `author`         | FK `AUTH_USER_MODEL` **`PROTECT`**                                | Apagar conta de autor com artigos publicados **levanta `ProtectedError`** — escolha consciente (autoria é parte do registro histórico). Contrasta com `Comment.author=CASCADE`.                                                                                                                                         |
| `category`       | FK `Category` **`SET_NULL`**, null, blank                         | Apagar categoria deixa artigo órfão (rótulo). Mostra que `Article` sobrevive sem categoria. Obrigatória para publicar (ADR-061): a órfã segue no ar, e a próxima gravação pede uma.                                                                                                                                     |
| `status`         | `CharField(12) choices=Draft/Published` default=`draft`, db_index | **Apenas 2 estados** — não há `submitted`, `archived`. `archived` mencionado no template do RF-001 está fora-de-escopo hoje.                                                                                                                                                                                            |
| `is_featured`    | `BooleanField default=False`, db_index                            | Destaque único na home. Só quem tem `articles.review` marca ou tira; dos demais, o valor enviado é ignorado (ADR-052). Matéria no ar com `True` desmarca as outras que estão no ar (`save()`). Rascunho só guarda a marca, e a troca acontece quando ele é publicado. Matéria que sai do ar perde a marca (`saving.py`) |
| `view_count`     | `PositiveIntegerField default=0`                                  | Incrementado **apenas** via `ArticleViewCountView` (`views.py:91-124`) com bucket; ranqueável (`ordering_fields=['view_count']`, `views.py:36`) — débito S-06: vaza entre workers gunicorn                                                                                                                              |
| `created_at`     | `auto_now_add`                                                    | Imutável                                                                                                                                                                                                                                                                                                                |
| `updated_at`     | `auto_now`                                                        | Toca em qualquer save                                                                                                                                                                                                                                                                                                   |
| `published_at`   | `DateTimeField` null/blank                                        | Data da **primeira** publicação; não muda mais. Gravada por `publication.py`, na API e no admin (ADR-060). **Não há trigger de model**                                                                                                                                                                                  |
| `republished_at` | `DateTimeField` null/blank                                        | Última vez que voltou ao ar depois de despublicada (ADR-060)                                                                                                                                                                                                                                                            |
| `edited_at`      | `DateTimeField` null/blank                                        | Última mudança em título, resumo, texto, capa, legenda ou foto citada no texto com a matéria no ar (ADR-060)                                                                                                                                                                                                            |
| `version`        | `IntegerField default=1`, `CHECK >= 1`                            | Sobe a cada gravação que muda título, resumo, corpo, categoria, legenda, capa, fotos ou situação (`saving.py`, ADR-052). Destaque e leituras não contam                                                                                                                                                                 |

**Meta** (`models.py:63-69`): `db_table='articles'`, `ordering=['-published_at','-created_at']`, índices `(status, -published_at)` (cobre o listing público) + `(author, status)` (cobre "drafts do editor X").

**Override de `save()`**:

1. Auto-slug se vazio (`_unique_slug()`).
2. Só quando a matéria está **no ar** e em destaque: **`transaction.atomic` envolvendo `super().save()` + UPDATE em massa** para desmarcar as outras **no ar** com `is_featured=True`. A marca de um rascunho não mexe em ninguém e ninguém mexe nela.
3. No PostgreSQL, a matéria que vai **virar** o destaque espera a vez em `pg_advisory_xact_lock`. Sem essa fila, duas matérias marcadas no mesmo instante não se veriam, e as duas ficariam em destaque. Quem já é o destaque não entra na fila, para não esperar por quem espera por ela.

### 2.3 `ArticlePhoto` (`models.py`)

A biblioteca de fotos da matéria (ADR-062). Até 5 por matéria; o limite está em `photos.py`, não no banco.

| Campo             | Tipo                             | Notas                                                                   |
| ----------------- | -------------------------------- | ----------------------------------------------------------------------- |
| `id`              | `UUIDField` PK `default=uuid4`   | É o que `removed_photos` recebe                                         |
| `article`         | FK `Article` **`CASCADE`**       | A foto sai junto com a matéria                                          |
| `name`            | `CharField(100)`                 | Nome do arquivo enviado, citado em `\image{…}`. Único dentro da matéria |
| `image`           | `ImageField`, em `photos/%Y/%m/` | WebP regravado por `apps/images.py`, com nome aleatório e sem EXIF      |
| `width`, `height` | `PositiveIntegerField`           | Reservam o espaço da foto na página                                     |
| `created_at`      | `auto_now_add`                   | Ordem da biblioteca                                                     |

### 2.4 `ArticleVersion` (`models.py`)

O histórico da matéria e as propostas de alteração, na mesma tabela (ADR-052). Gravada só por `saving.py` e `proposals.py`.

| Campo                                                   | Tipo                               | Notas                                                                     |
| ------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| `id`                                                    | `UUIDField` PK `default=uuid4`     |                                                                           |
| `article`                                               | FK `Article` **`CASCADE`**         | O histórico sai junto com a matéria                                       |
| `base_version`                                          | `IntegerField`, `CHECK >= 1`       | A versão da matéria de onde o texto partiu                                |
| `title`, `excerpt`, `body`, `category`, `cover_caption` | os tipos de `Article`              | Os cinco campos inteiros, mesmo os que não mudaram                        |
| `author`                                                | FK usuário **`SET_NULL`**          | Quem escreveu. Conta apagada deixa a linha sem nome                       |
| `status`                                                | `CharField(10)`, com `CHECK`       | `applied` (gravada direto), `pending`, `approved`, `rejected`, `outdated` |
| `decided_by`, `decided_at`, `decision_note`             | FK usuário `SET_NULL`, data, texto | Quem decidiu, quando e o motivo da recusa                                 |
| `created_at`                                            | `auto_now_add`                     |                                                                           |

Um índice único parcial garante **uma proposta `pending` por matéria**. Geram linha `applied` a publicação, a republicação e a edição direta de matéria no ar que muda um dos cinco campos. Rascunho, destaque, capa e fotos não geram. Matéria anterior à migration `0007` começa na versão 1, sem histórico.

### 2.5 `FeatureRequest` (`models.py`)

O pedido para pôr a matéria no destaque da home (ADR-052).

| Campo                        | Tipo                           | Notas                                                       |
| ---------------------------- | ------------------------------ | ----------------------------------------------------------- |
| `id`                         | `UUIDField` PK `default=uuid4` |                                                             |
| `article`                    | FK `Article` **`CASCADE`**     |                                                             |
| `requested_by`, `decided_by` | FK usuário **`SET_NULL`**      |                                                             |
| `status`                     | `CharField(10)`, com `CHECK`   | `pending`, `approved`, `rejected`, `cancelled`, `expired`   |
| `decline_reason`             | `CharField(300)` blank         | Opcional                                                    |
| `created_at`, `decided_at`   | datas                          | O pedido vale 7 dias a partir de `created_at` (`VALID_FOR`) |

Um índice único parcial garante **um pedido `pending` por matéria**. O vencimento é calculado na leitura (`current_status`). A linha só é gravada como `expired` quando outro pedido ou a marca direta toma o lugar dela, porque o índice ainda conta a vencida como pendente.

### 2.6 Migrações relevantes

| Migration                           | O que faz                                                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001_initial`, `0002_initial`      | Schema base de Category + Article                                                                                                                                                                             |
| `0003_seed_pop_culture_categories`  | Data migration **idempotente**: cria as 5 categorias do pivô; remove 6 legadas (Política, Tecnologia, Cultura, Negócios, Internacional, Economia) **apenas se vazias**. Documentado em docstring linhas 1-19. |
| `0004_article_cover_caption`        | Adiciona `cover_caption` (CharField 300, blank, default='')                                                                                                                                                   |
| `0005_republished_and_edited_dates` | Adiciona `republished_at` e `edited_at`, nulos (ADR-060)                                                                                                                                                      |
| `0006_article_photos`               | Cria `article_photos`, com nome único por matéria (ADR-062)                                                                                                                                                   |
| `0007_editorial_approvals`          | Adiciona `articles.version` e cria `article_versions` e `feature_requests` (ADR-052)                                                                                                                          |

---

## 3. Public contract

### 3.1 Endpoints DRF (`urls.py`, prefixo `/api/v1/` — ADR-010)

| Método          | URL                                                        | View                   | Permissions                                                                                             | Notas                                                                                                                                                                                                                                                                                                        |
| --------------- | ---------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`           | `/api/v1/categories/`                                      | `CategoryListView`     | `AllowAny`                                                                                              | 5 itens fixos                                                                                                                                                                                                                                                                                                |
| `GET`           | `/api/v1/articles/`                                        | `ArticleListView`      | `ArticleAccess`                                                                                         | Cada pessoa recebe o que `visible_to` deixa (`access.py`): com `articles.create` ou `articles.review`, tudo; só com `articles.manage_own`, as publicadas e as suas; os demais, só as publicadas. Para a equipe, cada item traz `awaiting`                                                                    |
| `POST`          | `/api/v1/articles/`                                        | `ArticleListView`      | `ArticleAccess` (`articles.create`)                                                                     | Rascunho exige só `title`. Com `status=published`, exige título, resumo, corpo sem erro, categoria, capa e legenda; senão, 400 com a lista por campo (ADR-061). Fotos em `new_photos`, no mesmo envio (ADR-062)                                                                                              |
| `GET`           | `/api/v1/articles/<uslug:slug>/`                           | `ArticleDetailView`    | `ArticleAccess`                                                                                         | Lookup por slug unicode-aware. Rascunho que a pessoa não vê responde 404. Traz `version`                                                                                                                                                                                                                     |
| `PATCH`/`PUT`   | `/api/v1/articles/<uslug:slug>/`                           | `ArticleDetailView`    | `ArticleAccess`: `articles.manage_own` na própria, `articles.edit_others` na de outra pessoa            | Publicar por PATCH confere também o que já estava gravado (ADR-061). Fotos entram por `new_photos` e saem por `removed_photos` (ADR-062). `version` é opcional: se não for a atual, 409 e nada é gravado. Um PATCH só com `is_featured` basta ter `articles.review`, em matéria de qualquer pessoa (ADR-052) |
| `DELETE`        | `/api/v1/articles/<uslug:slug>/`                           | `ArticleDetailView`    | `ArticleAccess`: `articles.manage_own` na própria, `articles.delete_others` na de outra pessoa          | **Delete físico** (não há soft-delete em Article) — contraste com `Comment`. Leva junto o histórico e os pedidos                                                                                                                                                                                             |
| `POST`          | `/api/v1/articles/<uslug:slug>/view/`                      | `ArticleViewCountView` | `AllowAny`                                                                                              | Bump anti-abuse; sempre 204 (mesmo quando bucket bloqueia)                                                                                                                                                                                                                                                   |
| `GET`           | `/api/v1/article-summary/`                                 | `ArticleSummaryView`   | `IsNotBanned` + qualquer `articles.*`                                                                   | Contagens por situação do que a pessoa vê. `awaiting` só vem para quem tem `articles.review`                                                                                                                                                                                                                 |
| `POST`          | `/api/v1/articles/<uslug:slug>/proposals/`                 | `ProposalView`         | `articles.create`, sem poder editar direto aquela matéria                                               | Envia a proposta. `version` é obrigatória. Responde 201                                                                                                                                                                                                                                                      |
| `GET`           | `/api/v1/articles/<uslug:slug>/history/`                   | `HistoryView`          | `articles.create`, `articles.edit_others` ou `articles.review`; só com `articles.manage_own`, a própria | `version`, `versions` e `feature_requests`, da mais nova para a mais antiga, sem os textos                                                                                                                                                                                                                   |
| `GET`           | `/api/v1/article-versions/<uuid:pk>/`                      | `VersionView`          | as do histórico                                                                                         | Os cinco campos, em `before` e `after`. `before` vem `null` quando nada esteve no ar antes                                                                                                                                                                                                                   |
| `POST`          | `/api/v1/article-versions/<uuid:pk>/approve/`, `…/reject/` | `ProposalDecisionView` | `articles.review`, e não em proposta própria                                                            | Recusar exige `reason`, até 300 caracteres                                                                                                                                                                                                                                                                   |
| `POST`/`DELETE` | `/api/v1/articles/<uslug:slug>/feature-request/`           | `FeatureRequestView`   | o autor, com `articles.manage_own` e sem `articles.review`                                              | Pede (201) e cancela (204)                                                                                                                                                                                                                                                                                   |
| `POST`          | `/api/v1/feature-requests/<uuid:pk>/approve/`, `…/reject/` | `FeatureDecisionView`  | `articles.review`                                                                                       | `reason` é opcional ao recusar                                                                                                                                                                                                                                                                               |

Nos endereços das aprovações, quem está fora da equipe (visitante, leitor e conta suspensa) recebe **404** em qualquer caso, exista ou não a matéria (`TeamOnly`). Quem é da equipe e não pode fazer aquela ação recebe 403. Erro de conteúdo responde 400, com os campos da publicação. Situação que mudou (já decidida, vencida, desatualizada, fora do ar, outra pendente) responde **409**, com uma frase para a tela em `detail`.

Filtros: `?category__slug=cinema&status=published&is_featured=true`; `?awaiting=true` traz só as que esperam decisão, e não tem efeito para quem não lê as aprovações; busca `?search=foo` em `title, excerpt, body, author__first_name, author__last_name` via `icontains` (SQLite + Postgres — sem dep extra, **não é FTS** — search real vive em `apps/search` com `SearchIndex`). Ordering: `?ordering=-view_count` ou `published_at`. Annotation `comment_count=Count('comments', filter=Q(comments__is_deleted=False))` zera N+1 no listing (lido em `serializers.py:16`).

### 3.2 Serializers (`serializers.py`)

- **`CategorySerializer`** (5-9): `id`, `name`, `slug`.
- **`ArticleListSerializer`** (12-24): leitura plana — `author` nested via `UserPublicSerializer`, `category` nested, `comment_count` lido da annotation (zero query extra). **Não inclui `body`** (payload da listagem fica leve). `awaiting` (`proposal`, `feature_request`) só aparece para quem lê as aprovações.
- **`ArticleDetailSerializer`** (27-30): herda + `body`, `cover_caption`, `photos`, `updated_at`, `republished_at`, `edited_at`, `version`. **`cover_caption` só no detail** ("não inflate o payload da listagem").
- **`ArticleWriteSerializer`**: confere só o formato dos campos; aceita `category_id` (PK ref) e recebe o `body` sem aparar, para a linha do erro ser a que o autor vê. O que o rascunho e a publicação exigem, os limites e a sintaxe do corpo vêm de `article_errors()` (`validation.py`), com mensagens em pt-BR. A resposta traz `id` e `slug`, só de leitura: o editor precisa dos dois depois de criar o rascunho, e do endereço que a primeira publicação refez. `cover_image: null` e `category_id: null` limpam o campo do rascunho; em matéria no ar, faltar um deles responde 400. `author` injetado em `create()` a partir de `request.user`. `new_photos` (arquivos) e `removed_photos` (ids) mudam a biblioteca na mesma transação, e o corpo é conferido contra a biblioteca como ela vai ficar; recusa de foto sai na chave `photos` (ADR-062). `version`, opcional, é a que a tela abriu. `is_featured` é ignorado para quem não tem `articles.review`, e a resposta traz a marca como ela está (ADR-052).
- **`ProposalSerializer`** (`approval_serializers.py`): os cinco campos da proposta, com a validação da publicação. Recusa capa e fotos, e recusa proposta igual ao que está no ar.
- **`VersionSerializer`**, **`VersionTextsSerializer`**, **`FeatureRequestSerializer`** (`approval_serializers.py`): a linha do histórico sem os textos, os textos, e o pedido com `expires_at`.

### 3.3 Signals

Um só: `delete_photo_file` (`post_delete` de `ArticlePhoto`) apaga o arquivo da foto depois do commit, seja ela tirada da biblioteca ou levada junto com a matéria (ADR-062).

Publicar uma matéria não manda e-mail. Até 2026-12-31, dois receivers em `signals.py` detectavam `draft → published` e punham na fila um e-mail por matéria (ADR-009); saíram com a ADR-059. Hoje a `newsletter` lê as matérias publicadas da semana e manda um resumo às sextas-feiras, às 9h: ver [newsletter/DESIGN.md](../newsletter/DESIGN.md). A prova é `tests/test_views.py::test_publishing_sends_no_email`.

Proposta e pedido de destaque mandam e-mail a quem tem `articles.review` e está com a conta ativa, menos a quem enviou (`tasks.py`). Sai uma mensagem por pessoa, depois do commit, com o título, quem enviou e o link do Painel, sem o texto proposto. Falha no envio não desfaz o pedido.

### 3.4 Admin (`admin.py`)

`ArticleAdmin` usa o `ArticleForm`, com a mesma validação da API (`validation.py`, ADR-061), e tem `list_display`, `list_filter`, `search_fields`, `prepopulated_fields={'slug':('title',)}`, `readonly_fields=('view_count', 'version', 'created_at', 'updated_at')`, mais `is_featured` para quem não tem `articles.review`. `save_model` grava por `save_article` (`saving.py`), com a mesma versão, o mesmo histórico e a mesma auditoria da API (ADR-052), e respeita a data e o endereço preenchidos à mão (OPS-1, resolvido; ADR-060). O formulário leva a versão que a tela abriu, e a tela velha é recusada. `ArticleVersion` e `FeatureRequest` não entram no admin, porque ali seriam gravadas sem essas regras. A action `resend_notification` saiu em 2026-12-31, porque mandava o mesmo e-mail por matéria (ADR-059).

### 3.5 Middlewares / SEO / Operacional

| Arquivo                   | Responsabilidade                                                                                                                                                                                                                                                                                                                                                                                                                                   | Wire-up                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `og_middleware.py:99-122` | `SocialOGMiddleware`: regex `_CRAWLER_RE` em UA (facebookexternalhit, Twitterbot, WhatsApp, LinkedInBot, Slackbot, Discordbot, TelegramBot, Pinterest, redditbot, Applebot — `og_middleware.py:28-32`); intercepta `GET /noticia/<slug>` e devolve HTML com OG/Twitter Card meta. SPA puro do React **não renderiza meta a tempo**; produção tem origem única (nginx → backend) então middleware **funciona em prod, não em dev** (Vite em :5173). | `MIDDLEWARE` em `config/settings/base.py` (verificar ordem)               |
| `sitemaps.py:33-68`       | `sitemap_xml(request)` manual via `SimplerXMLGenerator`. **Não usa `django.contrib.sitemaps`** porque ele auto-prefixa `request.scheme://request.host` — sitemap deve apontar para o **frontend** (`SITE_URL`), não para o backend. Inclui 4 rotas estáticas + N artigos publicados.                                                                                                                                                               | URL `/sitemap.xml` (config global)                                        |
| `robots_view.py:8-18`     | `robots.txt` dinâmico: `Allow: /`, `Disallow: /api/`, `/django-admin/` + linha `Sitemap: <SITE_URL>/sitemap.xml`                                                                                                                                                                                                                                                                                                                                   | URL `/robots.txt` (config global)                                         |
| `converters.py:16-31`     | `UnicodeSlugConverter` registrado como `'uslug'`. Regex `[-\w]+` — `\w` é unicode-aware em Python. Aceita `à`, `ç`, `é`, `ã` (vs built-in `<slug:>` que rejeita).                                                                                                                                                                                                                                                                                  | `apps.py:13` (`ready()`) — registro único anti-`RemovedInDjango60Warning` |
| `apps.py:9-13`            | Wire dos converters no `ready()`                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                           |

### 3.6 Management commands

**Nenhum.** Não há `management/commands/` no módulo. Seed de categorias vive em data migration (`0003`); não há `seed_test_articles.py`.

---

## 4. Fluxos críticos

### 4.1 Publicação completa (draft → published)

```mermaid
sequenceDiagram
  participant FE as Frontend (CreatePost)
  participant API as ArticleDetailView (PATCH)
  participant PERM as ArticleAccess
  participant DB as Postgres
  participant SRCH as search trigger (PL/pgSQL)

  FE->>API: PATCH /api/v1/articles/{slug}/ {status: 'published'}
  API->>PERM: check (view + object)
  PERM-->>API: ok (a própria com articles.manage_own, a de outra pessoa com articles.edit_others)
  API->>API: ArticleWriteSerializer — article_errors() confere o estado final da matéria (ADR-061)
  Note over API,FE: com erro: 400 com a lista por campo, e nada é gravado
  API->>DB: SELECT … FOR UPDATE na matéria e comparação da versão (saving.py)
  Note over API,FE: se a matéria mudou desde que foi lida: 409, e nada é gravado
  API->>API: save_article — publication_fields(): 1ª publicação = published_at e slug refeito do título, volta ao ar = republished_at, mudança no ar = edited_at
  API->>DB: UPDATE articles SET status='published', version, a data que couber e, na 1ª vez, o slug
  API->>DB: INSERT article_versions (applied), e a proposta pendente vira outdated (ADR-052)
  DB->>SRCH: trigger PL/pgSQL atualiza SearchIndex (ADR-018, fora-de-app)
  API-->>FE: 200 + ArticleWriteSerializer(article), com id e slug
```

### 4.2 Crawler social em `/noticia/<slug>`

```mermaid
sequenceDiagram
  participant UA as Twitterbot / WhatsApp / Slackbot
  participant NX as nginx
  participant GU as gunicorn (Django)
  participant MW as SocialOGMiddleware
  participant DB

  UA->>NX: GET /noticia/sobre-o-bts/<br/>User-Agent: WhatsApp/2.x
  NX->>GU: proxy_pass
  GU->>MW: __call__
  MW->>MW: _CRAWLER_RE.search(UA) → match
  MW->>MW: _ARTICLE_URL_RE.match('/noticia/sobre-o-bts/') → slug
  MW->>DB: Article.objects.select_related('author','category').get(slug=..., status='published')
  alt slug não existe ou draft
    MW-->>NX: 404
  else artigo publicado
    MW->>MW: _render_og_html(article) — escapa via _escape custom (débito S-11)
    MW-->>NX: 200 text/html + meta OG/Twitter Card
  end
  NX-->>UA: HTML mínimo (h1+p+link)
```

**Importante**: em dev (Vite em :5173 + Django em :8000), o crawler nunca bate no backend — o frontend serve. Em produção a origem é única (nginx → gunicorn) e o middleware sempre intercepta. Testar manualmente:

```bash
curl -A "WhatsApp/2.0" http://localhost:8000/noticia/<slug>/
```

### 4.3 Bump de `view_count` com bucket anti-abuse

```mermaid
sequenceDiagram
  participant FE as Article page
  participant API as ArticleViewCountView
  participant CA as cache (LocMem hoje; Redis no A20)
  participant DB

  FE->>API: POST /api/v1/articles/{slug}/view/
  API->>API: bucket_key = f'view_count:{slug}:{get_client_ip(request) or "0.0.0.0"}'
  API->>CA: cache.get(bucket_key)
  alt já existe → bucket bloqueia
    API-->>FE: 204 (silencioso — FE não sabe se contou)
  else bucket livre
    API->>CA: cache.add(bucket_key, True, timeout=300) — atômico, evita race
    alt add() retorna False (race entre 2 reqs)
      API-->>FE: 204
    else add() retorna True
      API->>DB: UPDATE articles SET view_count=view_count+1 WHERE slug=... AND status='published'
      API-->>FE: 204
    end
  end
```

**Limites conhecidos**: (a) **S-06**: LocMemCache é per-worker → com 3 workers gunicorn, mesmo IP atinge 3 buckets distintos = ~36×/hora por artigo. Aceitável até A20 (Redis); (b) `get_client_ip()` com fallback `'0.0.0.0'` colapsa todos os clientes sem IP detectável num só bucket (anti-pattern §6 CONCERNS).

### 4.4 Aprovar uma proposta

```mermaid
sequenceDiagram
  participant ED as Editor
  participant API
  participant DB as Postgres
  participant RV as Quem aprova

  ED->>API: POST /articles/{slug}/proposals/ {version, campos mudados}
  API->>API: validação da publicação
  API->>DB: trava a matéria, compara a versão e grava article_versions (pending) + AuditLog
  API-->>RV: e-mail, depois do commit
  RV->>API: POST /article-versions/{id}/approve/
  API->>DB: trava a matéria e a proposta, e lê de novo a permissão e a conta
  API->>API: a proposta segue pendente, a matéria segue na versão em que ela se baseou, e a validação passa de novo
  API->>DB: save_article: os cinco campos, version + 1 e edited_at, e a proposta vira approved + AuditLog
  API-->>RV: 200
```

Qualquer gravação que suba a versão da matéria marca a proposta pendente como `outdated`, na mesma transação. Por isso o texto do autor e o da proposta nunca se sobrepõem: quem chega depois recebe 409.

---

## 5. Invariantes

| #   | Invariante                                                                                                                                        | Onde se sustenta                                                                    | Coberto por                                                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | `status='published' ⇒ published_at NOT NULL` **(via API DRF)**                                                                                    | `publication.py`, chamado por `perform_create`/`perform_update`                     | API: `test_publishing_sends_no_email` (`test_views.py:398`); admin: `test_save_model_sets_published_at_when_transitioning_to_published` (`test_admin.py:70`)                                                                                                                                                                                                      |
| I2  | **Apenas 1 matéria no ar com `is_featured=True`**; rascunho marcado não conta até ser publicado; matéria que sai do ar perde a marca              | `Article.save()`, com `transaction.atomic` e a trava do PostgreSQL; `saving.py`     | `test_marking_article_featured_unsets_previous`, `test_only_one_featured_after_multiple_marks` (`test_views.py`), `test_featured_draft_waits_to_be_published` (`test_publish_rules.py`), `test_leaving_the_air_takes_the_mark_off` (`test_feature_requests.py`), `test_two_approved_together_leave_one_featured` (`test_approvals_concurrency.py`, só PostgreSQL) |
| I3  | `slug` é único (sufixa `-1`, `-2`, …) e **não muda depois da primeira publicação**                                                                | `_unique_slug()` e `publication.py`                                                 | DB constraint `unique=True`; `test_address_is_remade_at_the_first_publication`, `test_address_does_not_change_after_the_first_publication` (`test_publish_rules.py`)                                                                                                                                                                                              |
| I4  | `view_count` nunca decrementa                                                                                                                     | `views.py:122` — `update(view_count=F('view_count')+1)`. Não há endpoint `-`        | `test_view_count_incremented_once_per_5min_window` (`test_views.py:324`)                                                                                                                                                                                                                                                                                          |
| I5  | Crawler social em `/noticia/<slug>` publicado **sempre vê** OG meta (não 200 vazio)                                                               | `og_middleware.py:114-120`                                                          | **Sem teste automatizado** — gap (GAP-1 §7)                                                                                                                                                                                                                                                                                                                       |
| I6  | Rascunho só aparece para quem tem `articles.create` ou `articles.review`, ou para o autor com `articles.manage_own`                               | `visible_to` (`access.py`)                                                          | `test_list_articles_anon_returns_only_published`, `_editor_sees_drafts`, `_reader_does_not_see_drafts` (`test_views.py`); `test_review_alone_sees_what_it_has_to_decide` (`test_approval_access.py`)                                                                                                                                                              |
| I7  | Editar ou apagar matéria de outra pessoa exige `articles.edit_others` ou `articles.delete_others`; sem isso, só por proposta                      | `ArticleAccess`, no objeto                                                          | `test_editor_cannot_update_other_editors_article`, `_cannot_delete_` (`test_views.py`)                                                                                                                                                                                                                                                                            |
| I8  | View_count **só sobe** em artigo `status='published'`                                                                                             | `views.py:121` — `.filter(slug=..., status='published')`                            | `test_view_count_unpublished_article_not_incremented` (`:366`)                                                                                                                                                                                                                                                                                                    |
| I9  | Apagar autor com artigos publicados levanta `ProtectedError` (autoria preservada)                                                                 | FK `on_delete=PROTECT` (`models.py:46`)                                             | **Sem teste direto** — gap (GAP-2)                                                                                                                                                                                                                                                                                                                                |
| I10 | Apagar categoria deixa artigo órfão (rótulo, não conteúdo)                                                                                        | FK `on_delete=SET_NULL` (`models.py:51`)                                            | **Sem teste direto** — gap (GAP-3)                                                                                                                                                                                                                                                                                                                                |
| I11 | `search_index` reflete `Article` publicado — mantido por **trigger SQL** (não signal)                                                             | ADR-018; `apps/search/migrations/0001_initial.py` (trigger PL/pgSQL)                | Testes em `apps/search/tests/` com `connection.vendor == 'postgresql'` guard                                                                                                                                                                                                                                                                                      |
| I12 | Publicar exige título, resumo, corpo sem erro de sintaxe, categoria, capa e legenda. Com a matéria no ar, o corpo só é conferido de novo se mudou | `article_errors()` em `validation.py`, chamado pelo serializer e pelo `ArticleForm` | `test_publish_rules.py`, `test_admin.py` e os casos compartilhados de `test_body_syntax.py`                                                                                                                                                                                                                                                                       |
| I13 | Uma proposta e um pedido de destaque pendentes por matéria, no máximo                                                                             | Índices únicos parciais; `proposals.py` e `featuring.py`                            | `test_one_pending_proposal_per_article`, `test_one_pending_request_per_article`, `test_two_requests_together_leave_one_pending`                                                                                                                                                                                                                                   |
| I14 | Nenhuma gravação apaga o texto de outra: quem parte de versão antiga recebe 409                                                                   | `lock_unchanged` e `lock_to_decide` (`saving.py`)                                   | `test_versions.py`, `test_proposals.py`, `test_approval_and_the_authors_save_never_lose_text` (só PostgreSQL)                                                                                                                                                                                                                                                     |
| I15 | Ninguém decide a própria proposta, e a permissão de quem decide é lida de novo na hora                                                            | `proposals.py`, `featuring.py`, `user_can_now`                                      | `test_nobody_decides_their_own_proposal`, `test_the_decision_rereads_who_decides`                                                                                                                                                                                                                                                                                 |
| I16 | Proposta, pedido e histórico não vazam: fora da equipe, todo endereço responde 404                                                                | `TeamOnly` (`approval_views.py`)                                                    | `test_outsiders_get_the_same_answer_as_for_an_address_that_does_not_exist`, `test_outsiders_do_not_get_the_field_nor_the_filter`                                                                                                                                                                                                                                  |

**Não-invariante**: artigo com `author` banido **permanece visível**. Banir não desfaz publicação (decisão de produto consistente com CLAUDE.md §4 — ban é prospectivo, não retroativo). Verificado pela ausência de filtro `author__is_banned=False` nas queries de `ArticleListView`.

---

## 6. Conhecimento operacional

### 6.1 Rodar testes

```bash
cd backend
uv run pytest apps/articles/ -q
uv run pytest apps/articles/tests/test_views.py::test_marking_article_featured_unsets_previous
```

`test_approvals_concurrency.py` só roda no PostgreSQL: no SQLite, esses testes são pulados.

### 6.2 Simular crawler social (debug do OG middleware)

```bash
# DEV: Vite + Django separados — crawler bate no Vite (não no middleware)
# Para testar middleware em dev, force a requisição no backend:
curl -A "WhatsApp/2.0" http://127.0.0.1:8000/noticia/<slug>/
curl -A "facebookexternalhit/1.1" http://127.0.0.1:8000/noticia/<slug>/

# Não-crawler: passa direto (não há middleware OG na resposta — vai pro fluxo normal)
curl -A "Mozilla/5.0" http://127.0.0.1:8000/noticia/<slug>/
```

### 6.3 Inspecionar / limpar bucket de `view_count`

```python
uv run python manage.py shell
>>> from django.core.cache import cache
>>> # LocMem não suporta delete_pattern — em dev força clear total
>>> cache.clear()
>>> # Em prod (Redis no A20): cache.delete_pattern('view_count:*')
>>> # Inspecionar se bucket existe:
>>> cache.get('view_count:sobre-o-bts:127.0.0.1')  # True ou None
```

### 6.4 Criar Category nova

**Não pela API** (não há POST público). Opções:

1. **Data migration** (canônico): copiar padrão de `migrations/0003_seed_pop_culture_categories.py` (idempotente via `get_or_create`).
2. **Django admin** (`/django-admin/articles/category/add/`) — `prepopulated_fields` gera o slug. Útil para spike/experimento.
3. **Shell**: `Category.objects.create(name='Esportes')` — slug auto-gerado pelo override do `save()`.

### 6.5 Recarimbar `published_at` quando admin publicou direto

Bug conhecido (observação #883 — admin não chama o code-path da view). Mitigação manual:

```python
>>> from django.utils import timezone
>>> from apps.articles.models import Article
>>> Article.objects.filter(status='published', published_at__isnull=True).update(published_at=timezone.now())
```

---

## 7. Status atual e débitos (cross-ref [CONCERNS.md](../codebase/CONCERNS.md))

| #     | Item                                                                                                                                                                                                                                                                                | Sev | Origem                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------------------------------------------------------------------------- |
| S-01  | `body` aceita HTML cru no boundary serializer. React escapa hoje (zero `dangerouslySetInnerHTML` no `src/`), mas é **defesa única** — viola defense-in-depth.                                                                                                                       | 🔴  | CONCERNS §S-01; `models.py:34`                                              |
| S-06  | `view_count` bucket vaza entre workers gunicorn (LocMemCache per-process). Em prod com 3 workers → mesmo IP infla 3× o limite.                                                                                                                                                      | 🟠  | CONCERNS §S-06; `views.py:100-103` (comment no próprio código)              |
| S-11  | `_escape` DIY em `og_middleware.py:38-46` é funcionalmente equivalente a `html.escape(quote=True)` da stdlib, mas escapa do gate de SAST (bandit/semgrep não reconhecem custom).                                                                                                    | 🟢  | CONCERNS §S-11                                                              |
| D-07  | Lógica de bump em `ArticleViewCountView` vive na view, não em `services.py`. Inconsistente com `apps.users` que tem `services.py` puro.                                                                                                                                             | 🟡  | CONCERNS §D-07; `views.py:91-124`                                           |
| D-10  | ~~Templates de email da `newsletter` usavam `article.cover_image.url` cru (relativo) → imagem quebrava em Gmail/Outlook.~~ **Resolvido em 2026-06-09** (`39b85c67`); o resumo semanal leva a mesma prova (`test_cover_has_an_absolute_address`).                                    | ✅  | CONCERNS §D-10                                                              |
| OPS-1 | ~~Publicar pelo Django admin não preenchia `published_at`.~~ **Resolvido**: `ArticleAdmin.save_model` carimba a data, com testes em `tests/test_admin.py`.                                                                                                                          | ✅  | `admin.py:21`                                                               |
| OPS-2 | **Acoplamento de responsabilidades**: `articles` carrega SEO (sitemap), conteúdo institucional (robots.txt), middleware de crawler (OG) e conversor global (`<uslug:>`). Coesão fraca por critério SRP. Refactor candidato: extrair `apps/seo/` (sitemap + robots + og_middleware). | 🟡  | `sitemaps.py`, `robots_view.py`, `og_middleware.py`, `converters.py`        |
| OPS-3 | `SITE_URL` com fallback `http://localhost:5173` hardcoded em 3 lugares (`og_middleware.py:51`, `sitemaps.py:22`, `robots_view.py:9`). Esquecer var em prod → meta tags + sitemap publicam URL de dev. Sem hard-fail.                                                                | 🟠  | observação #884; deve virar `raise ImproperlyConfigured` em `production.py` |
| OPS-4 | `og_middleware._CRAWLER_RE` é case-insensitive (`re.IGNORECASE` linha 31). **OK** — `WhatsApp/2.0` casa com `WhatsApp` no padrão. Verificado: não é débito.                                                                                                                         | ⚪  | `og_middleware.py:28-32` (refutado)                                         |
| OPS-5 | ~~Dois `save()` ao mesmo tempo em matérias diferentes podiam deixar dois destaques.~~ **Resolvido em 2027-01-01** com uma trava do PostgreSQL que põe as trocas em fila (ADR-052). No SQLite a trava não existe, mas ele só grava um por vez.                                       | ✅  | `Article._wait_for_the_swap` (`models.py`)                                  |
| OPS-6 | Apagar artigo (`DELETE` físico) **dispara CASCADE em `Comment`** (configurado em `apps.comments`). LGPD-OK (dado pessoal do leitor sai junto). Worth documentar formalmente.                                                                                                        | ⚪  | comportamento correto, não-documentado                                      |
| GAP-1 | Sem teste para I5 (crawler social vê OG meta). Regressão no middleware passa silenciosa.                                                                                                                                                                                            | 🟡  | `tests/test_views.py` ausência                                              |
| GAP-2 | Sem teste para I9 (`PROTECT` em author com artigos).                                                                                                                                                                                                                                | 🟢  | ausência                                                                    |
| GAP-3 | Sem teste para I10 (`SET_NULL` em category).                                                                                                                                                                                                                                        | 🟢  | ausência                                                                    |
| GAP-4 | Sem teste para anti-pattern: artigo de autor banido continua visível (decisão de produto não-formalizada em invariante negativa).                                                                                                                                                   | 🟢  | ausência                                                                    |

**Não é débito** (refutações):

- `og_middleware._escape` funciona — não é vulnerável. Débito S-11 é de **gate de auditoria**, não de segurança ativa.

---

## 8. Cross-references

- **Requisito**: [RF-001](../../requirements/RF/RF-001-articles.md) (stub — preencher retroativamente)
- **Epic**: [EP-02](../../backlog/epics/EP-02-publicacao-editorial.md)
- **Codebase mapping**:
  - [ARCHITECTURE.md §apps Django, §grafo de dependências](../codebase/ARCHITECTURE.md)
  - [CONVENTIONS.md — permissions, slug, UUID](../codebase/CONVENTIONS.md)
  - [CONCERNS.md — S-01, S-06, S-11, D-07, D-10, OPS-1..3](../codebase/CONCERNS.md)
  - [STRUCTURE.md — `backend/apps/articles/`](../codebase/STRUCTURE.md)
- **Specs vizinhos**:
  - [comments/DESIGN.md](../comments/DESIGN.md) — consome `Article` via FK
  - [busca-editorial/DESIGN.md](../busca-editorial/DESIGN.md) — read-projection sobre Article (CQRS-lite, ADR-016/018)
- **ADRs do projeto** (em `docs/planning/Improvement-system.md` — gitignored, ver O-01 em CONCERNS):
  - ADR-002 — tags livres deferidas (categoria fixa)
  - ADR-009 — newsletter via Celery
  - ADR-059 — resumo semanal no lugar do e-mail por matéria (`docs/planning/adrs/`)
  - ADR-010 — `/api/v1/` prefix
  - ADR-012 — `transaction.atomic` em saves com side-effect múltiplo
  - ADR-014 — JSON estruturado no `body` deferido; a ADR-061 mudou o resto
  - ADR-052 — aprovações editoriais: proposta de alteração, pedido de destaque, versão e histórico (`docs/planning/adrs/`)
  - ADR-054 — permissões editáveis no site (`docs/planning/adrs/`)
  - ADR-061 — sintaxe do corpo e regras de rascunho e publicação (`docs/planning/adrs/`)
  - ADR-062 — biblioteca de fotos da matéria (`docs/planning/adrs/`)
  - ADR-018 — `SearchIndex` mantido por trigger PL/pgSQL (não signal)
- **Tests**: [`backend/apps/articles/tests/test_views.py`](../../../backend/apps/articles/tests/test_views.py) — 21+ testes, todos batem DB
- **Improvement-system**: C2 (email duplicado ao publicar — hoje `test_publishing_sends_no_email`), C4 (view_count rate-limit — `:324`), C12 (admin resend — action removida, ADR-059), C13 (`get_client_ip` único), A20 (Redis), S-XX (sanitização HTML)

---

## 9. Open questions (para futuro DESIGN evolutivo)

1. **Sanitização HTML no boundary** (S-01): `nh3` ou `bleach.clean()` no `ArticleWriteSerializer.validate_body`? Decisão depende do roadmap do ADR-014 (body em texto → JSON estruturado). A sintaxe da ADR-061 não devolve HTML: o site desenha os comandos com elementos do React. Se `body` virar JSON com blocos tipados, sanitização migra para o renderizador.
2. ~~**`published_at` em `model.save()`** vs view (OPS-1)?~~ Resolvida com override de `ArticleAdmin.save_model`.
3. **`status` expandido** (`submitted`, `archived`)? RF-001 template lista; código tem só `draft`/`published`. Decisão de produto: precisamos de "review antes de publicar"? Se sim, ADR formal. A ADR-052 só pede aprovação para mudar matéria de outra pessoa e para o destaque; publicar continua livre.
4. **`view_count` atômico via Redis `INCR`** (A20)? Resolve S-06 (vaza entre workers) **e** torna o bucket realmente unique. Trade-off: depende de Redis em prod (já planejado).
5. **Refactor SEO** (OPS-2): extrair `apps/seo/` (sitemap + robots + og_middleware)? Custo: tocar `MIDDLEWARE` em `base.py` + URL config global + dependências de model. Benefício: SRP + reuso do middleware em outros tipos de página (Sobre, Newsletter).
6. **Soft-delete em Article**? Hoje `DELETE` é físico — cascateia em Comment (OPS-6). LGPD ok (dado de leitor sai junto), mas perde audit trail editorial ("quem apagou que artigo, quando, por quê"). Padrão de mídia (G1, Folha) é **never delete**: artigos publicados ficam acessíveis com flag `unpublished_at` ou similar.
7. **Ordenação do listing**: hoje `?ordering=` aceita `published_at`, `view_count`, `created_at` (`views.py:36`). Não há `?ordering=-comment_count` apesar da annotation existir. Adicionar?
8. **Resposta do `POST view/`** (today: sempre 204): FE poderia receber `view_count` atualizado em algum header? Hoje, refresh do detail é a forma de re-obter. Trade-off: 204 é correto semanticamente; adicionar dado é gambiarra.
9. ~~**Featured único realmente atômico** (OPS-5)?~~ Resolvida com uma trava do PostgreSQL só para a troca de destaque (ADR-052).

---

_Spec retroativo criado em 2026-06-09 (Sprint housekeeping). Alinha com [CONCERNS.md](../codebase/CONCERNS.md) (auditoria brownfield) e [comments/DESIGN.md](../comments/DESIGN.md) (mesmo estilo retroativo). Anti-sycophancy: nem todo débito listado vira tarefa de Sprint; alguns (S-11, OPS-4) são fricções pequenas e justificadas. Próximo passo: preencher RF-001 (negócio). Atualizado em 2026-12-31: sinais e ação de reenvio removidos (ADR-059); OPS-1 e D-10 marcados como resolvidos. Atualizado em 2027-01-01: sintaxe do corpo e regras de rascunho e publicação (ADR-061); aprovações editoriais, versão e histórico (ADR-052)._

_Skills aplicadas: `tlc-spec-driven`, `backend-architect`, `django-pro`, `architecture-decision-records`, `api-design-principles`._
