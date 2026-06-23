<!-- MELHORIA — polimento visual e consolidação de tokens sobre telas existentes. -->

# MEL-02 — Polimento visual e consolidação de design tokens

> **Tipo**: Melhoria (UI sobre telas existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: paleta e tokens de cor, chips de categoria, cards de autor, destaque da home, estados vazios, sistema de tokens centralizado
> **Origem**: auditoria UI/UX §11.4 do [Improvement-system.md](../../planning/Improvement-system.md) (U8–U16) · commits de UI já aplicados · skill [`ecossistemas-ui-ux`](../../../skills/ecossistemas-ui-ux/)
> **Prioridade**: 🟡 Normal
> **Status**: 🚧 Em andamento (paleta sóbria, chips de categoria e cards de autor já entregues)

---

## Descrição (visão de produto)

O produto editorial vive da experiência de leitura. Esta melhoria não adiciona telas — ela **refina o acabamento visual do que já existe** para parecer um veículo profissional (referências Substack/NYT/The Verge): paleta sóbria e coerente, chips de categoria com a cor da própria editoria, card de autor com mais respiração, seção de destaque da home com hierarquia visual real e estados vazios que orientam em vez de só informar. Tecnicamente, consolida cores soltas no codebase numa **única fonte de verdade de tokens**, eliminando hex hard-coded espalhados que divergem com o tempo.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                   | O que muda                                                      | Requisito de fundo                                              |
| --------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Paleta, chips de categoria, card de autor, destaque da home, estados vazios | Acabamento visual coerente + tokens como única fonte de verdade | (UX editorial — sem RNF formal; deriva de `ecossistemas-ui-ux`) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                     | Como verificar                                                              | Status       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------ |
| **CA01** | A paleta de interface usa cores sóbrias coerentes; estados de checklist (pendente/cumprido) usam tom muted/verde consistente | Inspeção visual da troca de senha e do checklist; sem cores destoantes      | ✅           |
| **CA02** | Chips de categoria assumem a cor da própria editoria e o texto permanece legível em todos os estados (normal, ativo, hover)  | Hover e clique em cada chip; texto nunca some nem perde contraste           | ✅           |
| **CA03** | O card de autor no rodapé do artigo tem foto, bio com respiração e identidade visual distintiva                              | Inspeção visual do rodapé de um artigo com autor preenchido                 | ✅ (parcial) |
| **CA04** | A seção de destaque da home se distingue visualmente das demais (largura, título maior, eyebrow)                             | Comparar destaque vs. cards normais na home                                 | ⏳           |
| **CA05** | O estado vazio da home oferece reforço visual + CTA, não apenas texto                                                        | Esvaziar a lista e verificar o estado renderizado                           | ⏳           |
| **CA06** | Nenhuma cor de marca fica hard-coded em componente: todas leem de tokens centralizados                                       | `grep` por hex em `.tsx/.css` de componentes não retorna cor de marca solta | ⏳ (parcial) |

## User Stories

### US-02.1 — Identidade visual coerente na leitura

> **Como** leitor do Interpop
> **Quero** uma interface visualmente coerente e sóbria
> **Para** confiar no veículo e ler com conforto.

- **Prioridade**: 🟡 · **Estimativa**: 5 SP · **Status**: 🚧
- **CAs cobertos**: CA01, CA02, CA03, CA04, CA05 · **Persona**: leitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Polimento visual
  Cenário: Chip de categoria com cor da editoria
    Dado um artigo da editoria "Música"
    Quando o chip de categoria é exibido e passo o mouse sobre ele
    Então o chip usa a cor da editoria e o texto continua legível no hover

  Cenário: Destaque da home com hierarquia própria
    Dado que a home tem um artigo em destaque
    Quando comparo o destaque com os cards comuns
    Então o destaque tem largura maior, título maior e um eyebrow visível
```

### US-02.2 — Tokens como fonte única de verdade de cor

> **Como** mantenedor do frontend
> **Quero** que toda cor de marca venha de tokens centralizados
> **Para** mudar a identidade em um só lugar sem caçar hex espalhados.

- **Prioridade**: 🟡 · **Estimativa**: 3 SP · **Status**: ⏳
- **CAs cobertos**: CA06 · **Persona**: mantenedor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Tokens centralizados
  Cenário: Dashboard de métricas lê cores dos tokens
    Dado o painel de métricas do admin
    Quando ele precisa de uma cor de editoria ou da cor de marca
    Então ele lê de getComputedStyle dos tokens, sem constante hard-coded
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                                     | Camada   | Commit               | Status |
| -------- | -------------------------------------------------------------------------------------------------------- | -------- | -------------------- | ------ |
| T-02.1.1 | `[front]` Checklist de senha fixo + paleta sóbria (pendente muted, cumprido verde) (U10)                 | Frontend | `b5bb714`            | ✅     |
| T-02.1.2 | `[front]` Chips de categoria com cor da editoria + breadcrumb navegável                                  | Frontend | `ec572c0`            | ✅     |
| T-02.1.3 | `[front]` Corrigir texto do chip de categoria sumindo no estado ativo+hover                              | Frontend | `633946d`            | ✅     |
| T-02.1.4 | `[front]` Bio do autor no card de rodapé do artigo + `<Avatar>` reusado                                  | Frontend | `7ec8699`, `084a532` | ✅     |
| T-02.1.5 | `[front]` `@username` abaixo do nome (author card + navbar)                                              | Frontend | `6864d7c`            | ✅     |
| T-02.1.6 | `[front]` Card de autor estilo Substack/NYT: foto maior, bio multi-linha (U11)                           | Frontend | —                    | ⏳     |
| T-02.1.7 | `[front]` Hierarquia visual real no destaque da home (full-bleed, título 2×, eyebrow) (U12)              | Frontend | —                    | ⏳     |
| T-02.1.8 | `[front]` Empty state da home com CTA + reforço visual (U13)                                             | Frontend | —                    | ⏳     |
| T-02.2.1 | `[front]` Tokens faltantes (`--clr-error-soft`, `--clr-warning`, escala `--z-*`, `--border-*`) (U14)     | Frontend | —                    | ⏳     |
| T-02.2.2 | `[front]` Substituir `NAVY`/`CATEGORY_COLORS` hard-coded por leitura de tokens em MetricsDashboard (U15) | Frontend | —                    | ⏳     |
| T-02.2.3 | `[front]` Vermelho de erro hard-coded (`#991B1B/#FEE2E2`) → tokens `--clr-error[-soft]` (U9)             | Frontend | —                    | ⏳     |
| T-02.2.4 | `[front]` `#1f1f1f` do corpo de artigo → `--clr-text-article` (U16)                                      | Frontend | —                    | ⏳     |

## ADRs relacionadas

Sem ADR dedicada — decisões de UI derivam da skill [`ecossistemas-ui-ux`](../../../skills/ecossistemas-ui-ux/). Dark mode (cor coordenada com tokens) é tratado à parte em [MEL-03](./MEL-03-dark-mode-leitura.md), sob a ADR-011.
