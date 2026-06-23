<!-- MELHORIA — performance percebida (CWV) sobre páginas e assets já existentes. -->

# MEL-04 — Performance percebida e Core Web Vitals

> **Tipo**: Melhoria (performance sobre páginas existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: carregamento de fontes, imagens de capa/avatar, placeholder, bundle do frontend — sobre as telas que já existem
> **Origem**: §11.5 do [Improvement-system.md](../../planning/Improvement-system.md) (P1–P7) · [RNF-perf](../../requirements/RNF/RNF-perf.md) · commits de perf já aplicados
> **Prioridade**: 🟠 Alta
> **Status**: 🚧 Em andamento (self-host de fontes, anti-CLS e placeholder SVG já entregues)

---

## Descrição (visão de produto)

A moeda do Interpop é tráfego orgânico, e tráfego orgânico depende de páginas que carregam rápido e não "pulam" enquanto carregam. Esta melhoria não cria telas — ela **acelera a percepção de carregamento do que já existe**: fontes auto-hospedadas (em vez do waterfall do Google Fonts), imagens com dimensões declaradas para não causar deslocamento de layout (CLS), placeholders leves e um orçamento de bundle vigiado no CI. O alvo são os Core Web Vitals (LCP, INP, CLS) que o projeto já definiu como requisito não-funcional.

## O que melhora (rastreabilidade ↑)

| Já existe                                                 | O que muda                              | Requisito de fundo                                                                 |
| --------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------- |
| Carregamento de fontes, `<img>` de capas/avatares, bundle | LCP/CLS reduzidos, bundle sob orçamento | [RNF-perf](../../requirements/RNF/RNF-perf.md): LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                          | Como verificar                                                       | Status                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------ |
| **CA01** | Fontes são auto-hospedadas com `font-display: swap` e os 2 pesos críticos pré-carregados; sem `@import` de CDN bloqueando o parse | DevTools: nenhuma request a `fonts.googleapis.com`; LCP melhora      | ✅                       |
| **CA02** | Toda `<img>` (capas, avatar, thumb do admin, logo) declara `width`/`height`, evitando deslocamento de layout                      | Lighthouse "CLS" próximo de 0; inspeção dos `<img>`                  | ✅ (parcial)             |
| **CA03** | O placeholder de imagem é um SVG inline, sem request a serviço externo                                                            | Sem request a `placehold.co` no carregamento                         | ✅                       |
| **CA04** | Capas servem `srcset`+`sizes` com variantes responsivas (480w/800w/1200w)                                                         | Inspecionar `<img srcset>`; rede baixa a variante certa por viewport | ⏳                       |
| **CA05** | O tamanho do bundle é medido no build e um crescimento >10% num PR dispara alerta no CI                                           | `vite-bundle-visualizer` no build + gate no CI                       | 🚧 (visualizer presente) |
| **CA06** | LCP ≤ 2.5s, INP ≤ 200ms e CLS ≤ 0.1 nas páginas de leitura                                                                        | Lighthouse CI / medição de campo                                     | ⏳                       |

## User Stories

### US-04.1 — Páginas que carregam rápido e estáveis

> **Como** leitor (muitas vezes em conexão móvel)
> **Quero** que as páginas carreguem rápido e não pulem enquanto carregam
> **Para** começar a ler sem espera nem layout instável.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: 🚧
- **CAs cobertos**: CA01..CA04, CA06 · **Persona**: leitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Core Web Vitals
  Cenário: Sem deslocamento de layout ao carregar imagens
    Dado que abro a home em conexão lenta
    Quando as imagens de capa terminam de carregar
    Então o conteúdo abaixo não se desloca (CLS ≤ 0.1)

  Cenário: Fontes sem waterfall externo
    Dado que carrego qualquer página
    Quando inspeciono as requisições de rede
    Então não há chamada bloqueante a fonts.googleapis.com
```

### US-04.2 — Orçamento de bundle vigiado

> **Como** mantenedor do frontend
> **Quero** ser alertado quando o bundle crescer demais num PR
> **Para** evitar regressões de performance entrando silenciosamente.

- **Prioridade**: 🟡 · **Estimativa**: 2 SP · **Status**: 🚧
- **CAs cobertos**: CA05 · **Persona**: mantenedor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Orçamento de bundle
  Cenário: PR estoura o orçamento
    Dado um PR que adiciona uma dependência pesada
    Quando o CI roda o build
    Então o passo de bundle alerta que o tamanho cresceu acima do limite
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                              | Camada   | Commit    | Status |
| -------- | ------------------------------------------------------------------------------------------------- | -------- | --------- | ------ |
| T-04.1.1 | `[front]` Self-host de fontes via `@fontsource-variable` + preload + `font-display: swap` (P1/C6) | Frontend | `9c631ea` | ✅     |
| T-04.1.2 | `[front]` Anti-CLS + SVG placeholder + tokens (D9–D13)                                            | Frontend | `5fda17e` | ✅     |
| T-04.1.3 | `[front]` `width`/`height` em toda `<img>` restante (NewsCard, Avatar, thumb admin, logo) (P2)    | Frontend | —         | ⏳     |
| T-04.1.4 | `[front]` `srcset`+`sizes` em capas; depende do pipeline de variantes WebP (P4 → A23/MEL-05)      | Frontend | —         | ⏳     |
| T-04.2.1 | `[infra]` `vite-bundle-visualizer` no `npm run build` + baseline no README (P7)                   | Infra    | —         | 🚧     |
| TX-02    | `[infra]` Gate de bundle no CI (alerta se cresce >10% num PR)                                     | Infra    | —         | ⏳     |
| TX-03    | `[infra]` Lighthouse CI com gates de LCP/INP/CLS                                                  | Infra    | —         | ⏳     |

## ADRs relacionadas

Sem ADR dedicada — deriva do [RNF-perf](../../requirements/RNF/RNF-perf.md) e do orçamento de performance (§12.3 do Improvement-system). O pipeline de variantes de imagem em background é tratado em [MEL-05](./MEL-05-pipeline-imagens-cdn.md).
