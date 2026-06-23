<!-- MELHORIA — caching de read-path sobre endpoints já existentes. Não é capacidade nova. -->

# MEL-06 — Cache do caminho de leitura editorial

> **Tipo**: Melhoria (performance backend sobre endpoints existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: endpoints de leitura já existentes (lista de artigos, categorias, detalhe, métricas do admin, OG middleware, contador de views)
> **Origem**: §11.2 do [Improvement-system.md](../../planning/Improvement-system.md) (A14, A17–A19) · §11.5 · [ADR-001](../../planning/adrs/ADR-001-celery-background-queue.md)
> **Prioridade**: 🟠 Alta
> **Status**: 📝 Proposto

---

## Descrição (visão de produto)

O Interpop é read-heavy: a mesma lista de artigos e o mesmo detalhe são servidos milhares de vezes para leitores diferentes, recalculados do zero a cada vez. Esta melhoria não cria endpoints — ela **coloca uma camada de cache sobre o caminho de leitura que já existe** (Redis local, já previsto na capacidade do VPS), de modo que respostas repetidas saiam da memória em vez de baterem no banco. Inclui mover o contador de visualizações para um contador em memória com descarga periódica (hoje é uma escrita no banco a cada leitura, que invalida cache). O resultado é um servidor que aguenta um pico de tráfego viral sem cair — o cenário que a auditoria marcou como risco real.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                                                                 | O que muda                                             | Decisão de fundo                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `ArticleListView`, `CategoryListView`, `ArticleDetailView`, `AdminMetricsView`, `og_middleware`, contador de `view_count` | Respostas cacheadas; contador desacoplado do read-path | [ADR-001](../../planning/adrs/ADR-001-celery-background-queue.md) · [RNF-perf](../../requirements/RNF/RNF-perf.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                 | Como verificar                                                     | Status |
| -------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------ |
| **CA01** | A lista pública de artigos é cacheada por curto TTL e servida da memória em hits repetidos               | Duas requisições seguidas: a segunda não gera query de listagem    | ⏳     |
| **CA02** | A lista de categorias é cacheada por TTL maior (muda raramente)                                          | Inspeção de cache; query só no primeiro hit dentro do TTL          | ⏳     |
| **CA03** | O detalhe do artigo responde com ETag baseada em `updated_at`, devolvendo 304 sem corpo quando não mudou | Requisição condicional com `If-None-Match` retorna 304             | ⏳     |
| **CA04** | O dashboard de métricas do admin é cacheado por período, em vez de refazer ~15 queries a cada abertura   | Reabrir o painel dentro do TTL não dispara as 15 queries           | ⏳     |
| **CA05** | O `og_middleware` para crawlers serve metadados de cache, sem query por request                          | Dois hits de crawler no mesmo slug: só o primeiro consulta o banco | ⏳     |
| **CA06** | O contador de visualizações vira contador em Redis com descarga a cada ~5min, não escrita por leitura    | Ler um artigo N vezes gera 1 flush agendado, não N writes          | ⏳     |
| **CA07** | A invalidação de cache acontece ao publicar/editar/remover artigo (sem conteúdo obsoleto)                | Editar artigo → próxima leitura reflete a mudança                  | ⏳     |

## User Stories

### US-06.1 — Leitura servida da memória

> **Como** leitor (e como o servidor sob pico de tráfego)
> **Quero** que respostas de leitura repetidas venham do cache
> **Para** que as páginas respondam rápido e o servidor sobreviva a um share viral.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA01..CA05, CA07 · **Persona**: leitor / operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Cache de leitura
  Cenário: Segundo acesso à lista vem do cache
    Dado que a lista de artigos foi servida e cacheada
    Quando um segundo leitor pede a mesma lista dentro do TTL
    Então a resposta vem do cache, sem nova query de listagem

  Cenário: Detalhe não modificado devolve 304
    Dado que já recebi um artigo com sua ETag
    Quando peço de novo enviando If-None-Match com a mesma ETag
    Então recebo 304 sem o corpo do artigo

  Cenário: Edição invalida o cache
    Dado um artigo cacheado
    Quando o editor publica uma alteração nele
    Então a próxima leitura reflete o conteúdo atualizado
```

### US-06.2 — Contador de views fora do caminho de leitura

> **Como** operador da plataforma
> **Quero** que contar visualizações não escreva no banco a cada leitura
> **Para** não invalidar cache nem competir com o tráfego de leitura.

- **Prioridade**: 🟡 · **Estimativa**: 3 SP · **Status**: ⏳
- **CAs cobertos**: CA06 · **Persona**: operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Contador de visualizações desacoplado
  Cenário: Várias leituras, uma descarga
    Dado um artigo lido 100 vezes em 5 minutos
    Quando o intervalo de descarga é atingido
    Então o banco recebe uma única atualização agregada do contador
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                          | Camada  | Commit | Status |
| -------- | --------------------------------------------------------------------------------------------- | ------- | ------ | ------ |
| T-06.1.1 | `[back]` `CACHES` Redis local em `base.py` (4h)                                               | Backend | —      | ⏳     |
| T-06.1.2 | `[back]` `cache_page(60)` em `ArticleListView`; `cache_page(600)` em `CategoryListView` (A18) | Backend | —      | ⏳     |
| T-06.1.3 | `[back]` ETag por `updated_at` em `ArticleDetailView` (A18)                                   | Backend | —      | ⏳     |
| T-06.1.4 | `[back]` Cachear response inteiro de `AdminMetricsView` por período (A17)                     | Backend | —      | ⏳     |
| T-06.1.5 | `[back]` `cache.get_or_set` no `og_middleware` por slug (A19)                                 | Backend | —      | ⏳     |
| T-06.1.6 | `[back]` Invalidação de cache em signals de publish/update/delete de Article                  | Backend | —      | ⏳     |
| T-06.2.1 | `[back]` `view_count` em contador Redis com flush 5min via Celery beat (A14)                  | Backend | —      | ⏳     |

## ADRs relacionadas

[ADR-001 — Celery + Redis](../../planning/adrs/ADR-001-celery-background-queue.md) (Redis é o backend de cache). O caminho de escalabilidade que segue além do cache está em [MEL-08](./MEL-08-escalabilidade-postgres.md) (PgBouncer → read replica, ADR-016).
