# ADR-046: Endpoint `/api/v1/authors/` deriva da SearchIndex + `pg_trgm`

- **Date**: 2026-06-20
- **Status**: Accepted
- **Feature**: F-31 (filtros de busca) · **Tags**: backend, api, security, lgpd, performance

## Context

O filtro de autor da F-31 (CA16) precisa de um popover com search-as-you-type. O endpoint de busca já aceita `author=<UUID>`, mas não existe endpoint para **listar/buscar autores**. Riscos: (1) virar enumeração de usuários/PII; (2) seq scan na tabela `users` a cada tecla.

## Decision

Criar `GET /api/v1/authors/` (`ListAPIView` em `apps.articles`, `AllowAny`, espelha `CategoryListView`) cujos resultados **derivam de `Article` (fonte canônica)**, não de `User.objects.all()` nem da `SearchIndex`:

- Query: `User.objects.annotate(article_count=Count('articles', filter=Q(articles__status='published'), distinct=True)).filter(article_count__gt=0)`. Garante por construção "autor com ≥1 artigo publicado", **ORM-native** (testável em SQLite via `icontains`), sem acoplar um endpoint comum ao subsistema de busca (`SearchIndex` é `managed=False`/trigger-Postgres). Refino descoberto na implementação: `Article` é a fonte de verdade de "quem publicou" e o endpoint vive em `apps.articles` — coesão > reuso da projeção de busca.
- Params: `q` (opcional, `len>=2`, normalizado, `%`/`_` escapados, cap 60 chars), `page`/`page_size` (10, máx 20). Sem `q`: ordena `article_count desc, name asc`.
- Response: `{count,next,previous,results:[{id,name,article_count}]}`. Detail `GET /api/v1/authors/<uuid>/` para label do chip em cold-load. **Sem** `email`/`username`/`role`/`is_active`.
- `q` usa **GIN `pg_trgm`** sobre `first_name||' '||last_name` (migration `CREATE EXTENSION IF NOT EXISTS pg_trgm`).
- Service puro `apps/articles/services/authors.py` (ADR-017). Throttle scope `authors`.

## Consequences

- ✅ Sem enumeração: só nomes já públicos (assinam artigos públicos); resposta idêntica para "não existe" vs "não publicou".
- ✅ Autor despublicado/banido some automaticamente (`status != 'published'` o exclui da agregação; sem caminho stale; sem dependência de trigger).
- ✅ `q` indexado (trigram) → p95 baixo.
- ❌ Nova extensão Postgres (`pg_trgm`) a manter; migration atomic para índice.
- ❌ `full_name` pode duplicar (dois autores homônimos) — `id` desambigua; aceitável no popover.

## Links

- Feature: [F-31-DESIGN.md](../F-31-DESIGN.md) · Service layer: ADR-017 · Trigger: ADR-018 · Índices: ADR-030-DB · Throttle: ADR-024/036
