# F-31 — DESIGN (Filtros: autor, editoria, intervalo de datas)

> **Feature**: [F-31](../../backlog/features/F-31-filtros-busca.md) · **Epic**: EP-10 Busca editorial · **Sprint**: 5
> **Orquestrador**: main loop · **Especialistas**: `ui-ux-architect`, `frontend-architect`, `backend-architect`, `testing-engineer` (fan-out paralelo isolado, 2026-06-20)
> **Estende** F-30 (busca texto livre). **Não** substitui.

## 0. Achado que define o escopo

A infraestrutura **backend de filtro já está pronta** (entregue na F-30): `SearchService.query(QuerySpec)` aplica WHERE condicional para `author_id`/`category_id`/`de`/`ate` (`services.py:243-280`); `SearchQuerySerializer` valida os 4 filtros; índices compostos parciais já existem ([ADR-030-DB]); trigger mantém a `SearchIndex`. O plumbing **frontend de estado-na-URL também existe** (`useSearchParamsState`, `useSearch`, `fetchSearch`, tipos, shell `FilterChips`).

**Logo F-31 = (1) UI de seleção de filtros no frontend + (2) UM endpoint novo de autores.** Banco/SQL/serializer de busca: zero mudança.

## 1. Decisões do orquestrador (perguntas abertas resolvidas)

| Tema                            | Decisão                                                                       | Razão                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Seleção                         | **Única por filtro** (1 autor, 1 editoria, 1 intervalo)                       | Casa com o backend pronto (`author_id = X`); multi reabriria SQL/serializer. Multi = extensão futura.               |
| `author` na URL                 | **UUID id** (sem slug)                                                        | `User` não tem slug; criar = migration fora de escopo. Label do chip resolvido via `GET /api/v1/authors/<id>/`.     |
| Editoria                        | **Fetch do `/api/v1/categories/` existente** (`staleTime: Infinity`)          | Categorias são linhas no DB (`Category`), não enum fixo. Resolve também o label do chip.                            |
| Popover                         | **Popover API nativa + CSS anchor** (sem lib)                                 | Zero dep de popover/floating instalada; preserva bundle budget.                                                     |
| Mobile                          | **Um `<dialog showModal()>`** agregando os 3 filtros                          | Focus-trap/Esc/scrim nativos; `dvh` + safe-area.                                                                    |
| `q` (search-as-you-type) na URL | Texto de lookup é **estado local** (não-URL); só a **seleção** escreve na URL | Não re-busca resultados ao digitar nome de autor.                                                                   |
| Escrita na URL                  | Seleção/remoção de filtro = **`push`**; texto livre `q` = `replace`           | "Voltar" do browser desfaz um filtro (requisito).                                                                   |
| Endpoint autores                | Deriva de **`Article`** (`status=published`) — refino da slice 1              | Coesão (vive em `apps.articles`) + testável; evita acoplar à projeção de busca. Anti-enumeração/PII por construção. |
| `q` no endpoint autores         | **`pg_trgm` GIN** no nome                                                     | Search-as-you-type sem seq scan.                                                                                    |

## 2. Camada por camada

### 2.1 Backend (único trabalho server-side)

`GET /api/v1/authors/` — `ListAPIView` em `apps.articles` (espelha `CategoryListView`, `AllowAny`).

- Params: `q` (opcional, `len>=2`, normalizado/escapado, cap 60 chars), `page`/`page_size` (default 10, máx 20).
- Fonte: `User.objects.annotate(article_count=Count('articles', filter=Q(status='published'), distinct=True)).filter(article_count__gt=0)`. **Article** é a fonte canônica (refino da slice 1: coesão + testável em SQLite, vs acoplar à `SearchIndex` `managed=False`/trigger). **Nunca** `User.objects.all()`.
- Response: `{count,next,previous,results:[{id:uuid, name:full_name, article_count:int}]}`. **Sem** email/username/role.
- Detail `GET /api/v1/authors/<uuid>/` → `{id,name,article_count}` para resolver label do chip em cold-load da URL.
- Service puro: `apps/articles/services.py::list_authors(q)` (ADR-017). Throttle scope `authors_anon`/`authors_user` (espelha a busca; em base + development).
- Índice trigram `pg_trgm` **deferido** (Postgres-only; o conjunto de autores é pequeno → `icontains` seq scan basta até crescer — ver ADR-046).
- **Segurança** (handoff de `cyber-security-architect`/backend): só nomes já públicos (quem assina artigo público); resposta idêntica para "não existe" vs "não publicou"; throttle + min-length anti-enumeração; autor despublicado some via trigger.

### 2.2 Frontend

Árvore (em `src/pages/Buscar/`):

```
Buscar.tsx (inalterado)
 └─ FilterChips  ← vira a barra de filtros (abre os popovers)
     ├─ lazy <FilterAuthor/>     combobox APG (search-as-you-type → /authors/?q=)
     ├─ lazy <FilterCategory/>   menu (menuitemradio, single) ← /categories/
     └─ lazy <FilterDateRange/>  <input type=date> de/até + validateRange
```

- `Filter*` consomem só `useSearchParamsState` (URL=SSOT). Não recebem props de resultado nem chamam `useSearch` → zero re-render dos resultados ao digitar.
- Listas como server-state separado: `['filters','categories']` (`staleTime: Infinity`) e `['filters','authors', debouncedTerm]` (`enabled: term>=2`, `keepPreviousData`, debounce próprio 200-250ms). Em `services/filtersService.ts` novo.
- Generalizar `useSearchParamsState`: `setFilter(key,value,{push})` + `clearFilter(keys[])` (mantém `setQ`).
- Code-split: `lazy()` nos 3 popovers → não incham o bundle de `/buscar`.
- Tipos novos (`types.ts`): `AuthorLookupItem{id,name,article_count?}`, `CategoryLookupItem{id,name,slug}`, `PaginatedAuthors`.

### 2.3 UI/UX

- **Autor**: popover `role=dialog` + `input role=combobox aria-expanded/controls/activedescendant` + `ul role=listbox` paginada (IntersectionObserver). Exceção justificada à ADR-028 (que veda combobox **só** no `SearchInput`).
- **Editoria**: `ul role=menu` com `li role=menuitemradio aria-checked` (single), ícone `aria-hidden` + label.
- **Datas**: dois `<input type=date>`; `ate<de` → `aria-invalid` + msg em `aria-describedby` (`--clr-error`), "Aplicar" desabilitado.
- **Mobile (≤640px)**: um `<dialog>` `showModal()`, `max-block-size:100dvh`, `padding-block-end: max(--sp-4, env(safe-area-inset-bottom))`; footer sticky vira estático ao focar input (teclado); `interactive-widget=resizes-content`; `prefers-reduced-motion` respeitado.
- **Tokens**: trigger ativo espelha chip (`--clr-chip-bg/-on/-border`); inativo `--clr-surface/--clr-border/--radius-md`; loading = `Skeletons` existente; foco `outline:2px var(--clr-primary)`. Sem nova paleta (ADR-029). Touch target ≥44px.
- Chips: mantêm `aria-pressed` + `aria-label="Remover filtro: …"`. Clear-all preserva `q` (CA21), anúncio em `aria-live`.

### 2.4 Testes (§6 — teste antes/junto; cada CA → 1 teste)

- **Ordem TDD**: (1) endpoint autores (RED) → (2) `validateRange` puro → (3) `useSearchParamsState` NaN-guard + replace/push → (4) componentes `FilterChips`→`FilterCategory`→`FilterAuthor`→`FilterDateRange` → (5) integração + **pairwise PICT** (4 dims → ~8-9 casos) → (6) E2E fluxo+clear-all → (7) a11y axe + teclado → (8) visual regression (baseline pós-UI estável).
- **Segurança**: teste explícito de que a resposta de `/authors/` **não** contém email/username e que leitor `user` não aparece.
- **CA→teste**: CA16 `FilterAuthor.spec`+E2E · CA17 `FilterCategory.spec` · CA18 `validateRange` · CA19 `FilterChips.spec` · CA20 a11y E2E+visual mobile · CA21 E2E clear-all + hook.

## 3. ADRs geradas

- [ADR-046](adrs/ADR-046-endpoint-autores-searchindex-trigram.md) — `/api/v1/authors/` deriva da SearchIndex + pg_trgm.
- [ADR-047](adrs/ADR-047-popover-nativo-dialog-mobile.md) — Popover API nativa + `<dialog>` mobile (sem lib).
- [ADR-048](adrs/ADR-048-selecao-unica-url-push.md) — Seleção única por filtro (v1) + estado na URL via `push`.

## 4. Decisões de teste a promover (atualizar `docs/tests/testing-standards.md`)

- `axe-playwright` como **gate de CI** a11y (severo bloqueia merge) — sai do "manual" (alinha TX-17).
- **PICT/pairwise** como técnica oficial p/ features ≥3 parâmetros (§2.11).
- Visual regression Playwright com baseline versionada + tolerância de pixel.
- Entrada de **vitest coverage no CI** (`package.json`) — F-31 é majoritariamente frontend.

## 5. Fora de escopo (deferido)

- Multi-seleção de autor/editoria (reabre backend) — extensão futura limpa.
- Slug de autor / página `/autor/<slug>` — feature separada (migration + backfill).
- F-32 deep-linking/share — depende de F-31 mas é sprint item próprio.
