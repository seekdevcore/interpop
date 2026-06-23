<!-- MELHORIA — uniformiza o contrato frontend↔backend que JÁ existe (forma de erro, types,
     data fetching). Não cria endpoints novos; padroniza e moderniza o que já se comunica. -->

# MEL-10 — Contrato uniforme entre frontend e backend

> **Tipo**: Melhoria (consolidação da fronteira frontend↔backend existente)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: a comunicação que já existe — forma de erro da API, tipos compartilhados, e o jeito como o frontend busca dados
> **Origem**: §11.2 (A6, A7) + §11.3 (F3, F4, F8, F9) do [Improvement-system.md](../../planning/Improvement-system.md) · [ADR-010](../../planning/adrs/ADR-010-api-v1-versioning.md)
> **Prioridade**: 🟡 Normal
> **Status**: 🚧 Em andamento (consolidação de `extractApiError` e `formatDate` já entregues)

---

## Descrição (visão de produto)

O frontend e o backend já conversam, mas conversam em **dialetos ligeiramente diferentes**: a API devolve erros em formatos variados (alguns `detail`, outros `campo: [msg]`), o que obrigou o frontend a manter **seis implementações distintas** da mesma função de extrair erro; os tipos do frontend são escritos à mão e divergem dos serializers do backend com o tempo; e cada página reinventa seu próprio padrão de "carregando + erro + cache". Esta melhoria não cria nenhuma capacidade nova — ela **padroniza e moderniza a fronteira que já existe**: uma forma única de erro, tipos gerados a partir do próprio esquema da API (fim das divergências), validação de payloads críticos em runtime, e uma camada única de busca de dados. O ganho é menos bug de integração e menos código duplicado.

## O que melhora (rastreabilidade ↑)

| Já existe                                                | O que muda                                                  | Decisão de fundo                                                                 |
| -------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Erros em formatos variados, types à mão, fetchers ad-hoc | Forma de erro única, types do schema, camada única de fetch | [ADR-010](../../planning/adrs/ADR-010-api-v1-versioning.md) (`/api/v1/` estável) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                         | Como verificar                                                     | Status       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------ |
| **CA01** | A API devolve erros sempre na mesma forma (`{error: {code, message, field_errors}}`)                                             | Forçar erros de validação e de permissão → mesma estrutura         | ⏳           |
| **CA02** | O frontend tem **uma única** função de extrair erro, consumida por todas as páginas                                              | `grep` mostra um só `extractApiError`; sem cópias                  | ✅           |
| **CA03** | A API publica um esquema navegável (`/api/v1/schema/` + `/docs/`)                                                                | Abrir `/api/v1/docs/` e ver a referência                           | ⏳           |
| **CA04** | Os tipos do frontend para payloads críticos são gerados do esquema, não escritos à mão                                           | CI gera tipos via `openapi-typescript`; divergência quebra o build | ⏳           |
| **CA05** | Payloads críticos (login, detalhe de artigo, usuário atual) são validados em runtime, com tipos derivados do schema de validação | Resposta malformada é rejeitada por guard, não assumida            | ⏳           |
| **CA06** | O frontend usa uma camada única de busca de dados com cache, loading e erro padronizados                                         | Páginas migradas usam o mesmo hook; sem `useEffect`-fetch ad-hoc   | ⏳ (parcial) |

## User Stories

### US-10.1 — Erros e tipos consistentes na fronteira

> **Como** desenvolvedor full-stack do Interpop
> **Quero** que erro de API e tipos sejam consistentes entre front e back
> **Para** parar de tratar formatos divergentes e tipos que envelhecem.

- **Prioridade**: 🟡 · **Estimativa**: 5 SP · **Status**: 🚧
- **CAs cobertos**: CA01..CA05 · **Persona**: mantenedor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Contrato uniforme
  Cenário: Erro de validação com forma padrão
    Dado um POST com campo inválido
    Quando a API recusa a requisição
    Então o corpo segue {error: {code, message, field_errors}}

  Cenário: Tipo do frontend acompanha o backend
    Dado que um serializer mudou de shape no backend
    Quando o CI regenera os tipos a partir do schema
    Então o build do frontend quebra onde o consumo divergiu
```

### US-10.2 — Busca de dados padronizada

> **Como** mantenedor do frontend
> **Quero** uma camada única de busca de dados com cache e estados padrão
> **Para** não reinventar loading/erro/cache em cada página.

- **Prioridade**: 🟡 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA06 · **Persona**: mantenedor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Camada de dados única
  Cenário: Página migrada usa o hook padrão
    Dado uma página que antes fazia fetch em useEffect
    Quando ela é migrada para a camada única de dados
    Então ela passa a ter cache, loading e erro padronizados sem código ad-hoc
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                         | Camada   | Commit    | Status |
| -------- | -------------------------------------------------------------------------------------------- | -------- | --------- | ------ |
| T-10.1.1 | `[front]` Consolidar `extractApiError` numa única utility (~150 LOC dup → 1) (F3)            | Frontend | `5a83e20` | ✅     |
| T-10.1.2 | `[back]` `EXCEPTION_HANDLER` custom com shape `{error:{code,message,field_errors}}` (A6)     | Backend  | —         | ⏳     |
| T-10.1.3 | `[back]` `drf-spectacular`: `/api/v1/schema/` + `/api/v1/docs/` (A7)                         | Backend  | —         | ⏳     |
| T-10.1.4 | `[infra]` `openapi-typescript` no CI gera tipos do schema (F9)                               | Infra    | —         | ⏳     |
| T-10.1.5 | `[front]` `zod` validando login, detalhe de artigo e usuário atual; tipos via `z.infer` (F8) | Frontend | —         | ⏳     |
| T-10.2.1 | `[front]` Adotar TanStack Query com wrapper único `useApi`; migração página-a-página (F4)    | Frontend | —         | ⏳     |
| T-10.2.2 | `[front]` Consolidar `formatDate` (4 cópias → utilities) (D5)                                | Frontend | `bf6f50d` | ✅     |

## ADRs relacionadas

[ADR-010 — Versionamento `/api/v1/`](../../planning/adrs/ADR-010-api-v1-versioning.md) (a base estável sobre a qual o contrato uniforme assenta).
