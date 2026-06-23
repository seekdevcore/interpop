<!-- MELHORIA — modo escuro sobre o sistema de tokens já existente. Carrega uma decisão (ADR-011). -->

# MEL-03 — Modo escuro para leitura noturna

> **Tipo**: Melhoria (UX de leitura sobre o tema existente)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: o tema visual já existente (sistema de tokens em `src/styles/global.css`) e o menu de usuário do Navbar
> **Origem**: [ADR-011](../../planning/adrs/ADR-011-dark-mode-mvp.md) · §11.4 U8 do [Improvement-system.md](../../planning/Improvement-system.md)
> **Prioridade**: 🟠 Alta (entregável de MVP editorial — ADR-011)
> **Status**: 📝 Proposto

---

## Descrição (visão de produto)

O Interpop é leitura longa, e leitura longa acontece à noite. Forçar fundo branco puro às 23h é UX hostil — é o padrão que Substack, NYT e The Verge já abandonaram. Esta melhoria adiciona um **modo escuro** sobre o tema que já existe: respeita por padrão a preferência do sistema (`prefers-color-scheme`) e oferece um interruptor no menu de usuário, com a escolha lembrada entre visitas. Não é capacidade nova de produto — é um refinamento de conforto sobre a mesma leitura que já entregamos, viabilizado porque os tokens de cor já estão centralizados.

## O que melhora (rastreabilidade ↑)

| Já existe                                                       | O que muda                                      | Decisão de fundo                                        |
| --------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| Tema claro via tokens (`global.css`), menu de usuário do Navbar | Variante escura dos tokens + toggle persistente | [ADR-011](../../planning/adrs/ADR-011-dark-mode-mvp.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                   | Como verificar                                                  | Status |
| -------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------ |
| **CA01** | Na primeira visita, o tema segue o `prefers-color-scheme` do sistema operacional do leitor                                 | Alternar tema do SO e recarregar sem escolha salva              | ⏳     |
| **CA02** | Existe um interruptor de tema no menu de usuário do Navbar que alterna claro/escuro na hora                                | Clicar no toggle → a página troca de tema imediatamente         | ⏳     |
| **CA03** | A escolha do leitor persiste entre sessões e tem precedência sobre a preferência do sistema                                | Escolher escuro, fechar e reabrir o navegador → continua escuro | ⏳     |
| **CA04** | Todas as superfícies de leitura (corpo de artigo, cards, navbar, formulários) têm variante escura legível com contraste AA | Auditoria de contraste no tema escuro sem violação              | ⏳     |
| **CA05** | A troca de tema não causa flash de tema errado no carregamento (sem FOUC)                                                  | Carregar com tema escuro salvo → não pisca claro antes          | ⏳     |

## User Stories

### US-03.1 — Ler no escuro sem cansar a vista

> **Como** leitor que acessa à noite
> **Quero** um modo escuro que respeite minha preferência e seja lembrado
> **Para** ler artigos longos sem cansaço visual.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA01..CA05 · **Persona**: leitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Modo escuro
  Cenário: Respeitar preferência do sistema na primeira visita
    Dado que nunca escolhi um tema neste navegador
    E que meu sistema operacional está em modo escuro
    Quando abro o Interpop pela primeira vez
    Então a interface carrega no tema escuro

  Cenário: Lembrar a escolha do leitor
    Dado que ativei o modo escuro pelo interruptor do menu
    Quando fecho e reabro o navegador
    Então a interface continua no tema escuro, independentemente do sistema

  Cenário: Sem flash de tema errado
    Dado que minha escolha salva é o tema escuro
    Quando uma página carrega
    Então ela aparece escura desde o primeiro frame, sem piscar claro
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                                     | Camada   | Commit | Status |
| -------- | -------------------------------------------------------------------------------------------------------- | -------- | ------ | ------ |
| T-03.1.1 | `[front]` `:root[data-theme="dark"] { ... }` com variante escura de todos os tokens em `global.css` (U8) | Frontend | —      | ⏳     |
| T-03.1.2 | `[front]` Toggle de tema no NavbarUserMenu com persistência em localStorage                              | Frontend | —      | ⏳     |
| T-03.1.3 | `[front]` Default = `prefers-color-scheme`; escolha do usuário tem precedência                           | Frontend | —      | ⏳     |
| T-03.1.4 | `[front]` Script inline no `<head>` aplica `data-theme` antes do paint (anti-FOUC)                       | Frontend | —      | ⏳     |
| T-03.1.5 | `[front]` Auditoria de contraste AA no tema escuro (axe/WAVE)                                            | Frontend | —      | ⏳     |

## ADRs relacionadas

[ADR-011 — Dark mode como entregável de MVP editorial](../../planning/adrs/ADR-011-dark-mode-mvp.md).
