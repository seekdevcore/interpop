<!-- MELHORIA — perf/UX sobre o fluxo de auth existente. NÃO é bug funcional clássico:
     o sistema funcionava; eliminamos 2 requests natimortos por carga anônima. Commit bafd244. -->

# MEL-05 — Visitante anônimo sem requisições 401 natimortas

> **Tipo**: Melhoria (perf/UX sobre o fluxo de autenticação existente)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: o fluxo de restauração de sessão já existente (`AuthContext` + `/auth/me/` + `/auth/refresh/`)
> **Origem**: commit `bafd244` · auditoria de tráfego (maioria do tráfego editorial é anônima)
> **Prioridade**: 🟡 Normal
> **Status**: ✅ Done (entregue em `bafd244`)

---

## Descrição (visão de produto)

A maior parte de quem lê o Interpop nunca faz login — chega pelo Google, lê o artigo e sai. Mesmo assim, toda carga de página disparava **duas requisições de autenticação que já nasciam mortas** (`/auth/me/` e `/auth/refresh/`, ambas retornando 401), porque o app sondava a sessão de forma incondicional. Isso não é um defeito funcional — a sessão de quem estava logado funcionava — mas é **desperdício de banda e latência sobre o tráfego mais comum**. Esta melhoria ensina o frontend a só perguntar pela sessão quando há indício de que ela existe, levando o visitante anônimo a **zero requisição de auth** por carga, sem perder a restauração de sessão de quem tem token expirado.

> **Por que é Melhoria e não Bug**: o comportamento anterior era correto em resultado (anônimo continuava anônimo); apenas ineficiente. Melhoria = incremento de qualidade sobre algo que já funciona.

## O que melhora (rastreabilidade ↑)

| Já existe                                                           | O que muda                                             | Requisito de fundo                                                                                                                    |
| ------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `AuthContext` sondando `/auth/me/` + `/auth/refresh/` em toda carga | Sonda só com a dica `has_session`; anônimo = 0 request | [F-01 Autenticação](../../backlog/features/F-01-autenticacao-jwt-cookie-httponly.md) · [RNF-perf](../../requirements/RNF/RNF-perf.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                               | Como verificar                                                   | Status |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------ |
| **CA01** | O login define um cookie-dica `has_session` **não-httpOnly** (legível por JS), limpo no logout                         | DevTools → cookies após login/logout                             | ✅     |
| **CA02** | O visitante anônimo (sem a dica) não dispara nenhuma requisição a `/auth/me/` nem `/auth/refresh/`                     | Aba de rede em janela anônima: zero request de auth na carga     | ✅     |
| **CA03** | A sessão de usuário com access-token expirado ainda é restaurada (dica presente → `/me` 401 → interceptor faz refresh) | Expirar o access token e recarregar: sessão volta sem novo login | ✅     |
| **CA04** | A melhoria está coberta por testes (backend + AuthContext) e e2e                                                       | Suíte: 2 testes backend + 2 AuthContext + cobertura e2e verdes   | ✅     |

## User Stories

### US-05.1 — Carga anônima sem requisição inútil

> **Como** leitor anônimo que chega pela busca orgânica
> **Quero** que a página não gaste requisições tentando autenticar uma sessão que não existe
> **Para** que ela carregue mais leve e rápido.

- **Prioridade**: 🟡 · **Estimativa**: 3 SP · **Status**: ✅ Done
- **CAs cobertos**: CA01..CA04 · **Persona**: leitor anônimo

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Auth anônimo eficiente
  Cenário: Visitante anônimo não sonda a sessão
    Dado que sou um visitante sem cookie-dica de sessão
    Quando carrego qualquer página
    Então nenhuma requisição a /auth/me/ ou /auth/refresh/ é feita

  Cenário: Sessão expirada ainda é restaurada
    Dado que tenho o cookie-dica has_session mas o access token expirou
    Quando carrego uma página
    Então /me retorna 401, o interceptor faz refresh e minha sessão é restaurada
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                              | Camada   | Commit    | Status |
| -------- | ------------------------------------------------------------------------------------------------- | -------- | --------- | ------ |
| T-05.1.1 | `[back]` Setar cookie não-httpOnly `has_session` no login; limpar no logout (`users/services.py`) | Backend  | `bafd244` | ✅     |
| T-05.1.2 | `[front]` `AuthContext` só sonda `/me` se a dica `has_session` existir                            | Frontend | `bafd244` | ✅     |
| T-05.1.3 | `[back]` 2 testes de fluxo de auth (`test_auth_flow.py`)                                          | Backend  | `bafd244` | ✅     |
| T-05.1.4 | `[front]` 2 testes de `AuthContext` cobrindo anônimo e restauração                                | Frontend | `bafd244` | ✅     |

## Defeitos relacionados

Esta melhoria coexiste com a correção de mensagem específica de 401 em `/perfil` (sessão expirada), commit `61d867f` — aquele é polimento de mensagem, este é eliminação de request. Não confundir com bug funcional.

## ADRs relacionadas

Sem ADR dedicada — decisão tática registrada no próprio commit `bafd244` e alinhada à premissa de tráfego read-heavy/anônimo do [ADR-016](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md).
