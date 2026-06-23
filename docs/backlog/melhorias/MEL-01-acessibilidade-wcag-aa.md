<!-- MELHORIA — incremento a telas que JÁ existem (não é capacidade nova, não é defeito).
     Exportada como filho do Epic "Melhorias". Vários CAs agrupados porque são a mesma melhoria
     transversal de conformidade WCAG 2.2 AA sobre o frontend existente. -->

# MEL-01 — Refinamentos de acessibilidade WCAG 2.2 AA

> **Tipo**: Melhoria (transversal de frontend)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: telas e componentes já existentes (Navbar, Modal, PageLayout, busca, badges de editoria, cabeçalhos de páginas de conteúdo)
> **Origem**: auditoria UI/UX §11.4 do [Improvement-system.md](../../planning/Improvement-system.md) (U1–U7) · convenção §4 do `CLAUDE.md` (WCAG 2.2 obrigatório) · commits de a11y já aplicados
> **Prioridade**: 🟠 Alta (impacto cumulativo HIGH)
> **Status**: 🚧 Em andamento (vários itens já entregues — ver Tasks)

---

## Descrição (visão de produto)

O leitor que navega por teclado, leitor de tela ou com baixa visão precisa conseguir usar tudo o que já existe na plataforma com a mesma autonomia de quem usa mouse e enxerga bem. Esta melhoria não cria telas novas — ela **eleva ao padrão WCAG 2.2 AA o que já está no ar**: ordem de foco previsível, navegação por teclado sem armadilhas, contraste de texto suficiente, cabeçalhos em sequência lógica e marcos de página corretos. É um incremento de qualidade sobre a experiência existente, motivado pela regra dura do projeto de que toda entrega de frontend valida WCAG 2.2.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                 | O que muda                                                              | Requisito de fundo                             |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------- |
| Navbar, PageLayout, Modal, busca, badges de editoria, páginas de conteúdo | Conformidade WCAG 2.2 AA: foco, teclado, contraste, headings, landmarks | [RNF-a11y](../../requirements/RNF/RNF-a11y.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                      | Como verificar                                                                             | Status       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------ |
| **CA01** | Existe skip link "Pular para o conteúdo" visível ao foco no topo de toda página (WCAG 2.4.1)                                  | Tab a partir do load → primeiro foco é o skip link; Enter pula para `#main`                | ⏳           |
| **CA02** | O Modal prende o foco enquanto aberto e devolve ao gatilho ao fechar; Tab não vaza para o fundo (WCAG 2.4.3)                  | Abrir modal, navegar com Tab/Shift+Tab em loop dentro dele; Esc fecha e foco volta         | ✅           |
| **CA03** | Todo texto de interface atinge contraste ≥ 4.5:1 sobre seu fundo (AA)                                                         | axe/WAVE sem violação de contraste; `--clr-subtle` e badge de categoria literatura medidos | ✅           |
| **CA04** | A sequência de cabeçalhos de cada página não pula níveis (h1→h2→h3)                                                           | axe "heading-order" sem alerta em `/sobre`, `/noticias`, home, publicação                  | ✅           |
| **CA05** | Marcos de página (`<nav>`, `<main>`, `<header>`) estão semânticos; menu mobile não se anuncia como dialog modal indevidamente | axe "landmark" sem violação; menu mobile usa `<nav aria-label>`                            | ✅ (parcial) |
| **CA06** | Campos de busca submetem por `<form>` mesmo com debounce, anunciando o resultado a leitores de tela                           | Enter no campo aciona submit; região de resultados tem `aria-live`                         | ⏳           |
| **CA07** | Auditoria automatizada de a11y roda no CI com gate (axe + Lighthouse a11y ≥ 95)                                               | `@axe-core/playwright` + Lighthouse CI falham o PR abaixo do gate                          | ⏳           |

## User Stories

### US-01.1 — Navegação completa por teclado e leitor de tela

> **Como** leitor que usa teclado ou leitor de tela
> **Quero** alcançar e operar todos os elementos já existentes da plataforma
> **Para** ler e interagir com autonomia, sem ficar preso ou perdido.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: 🚧 (CA02, CA05 entregues)
- **CAs cobertos**: CA01, CA02, CA05, CA06 · **Persona**: leitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Acessibilidade por teclado
  Cenário: Pular direto para o conteúdo
    Dado que uma página acabou de carregar
    Quando pressiono Tab uma vez e Enter no link em foco
    Então o foco salta para o início do conteúdo principal

  Cenário: Foco preso dentro do modal
    Dado que um modal está aberto
    Quando navego com Tab até o último elemento e pressiono Tab de novo
    Então o foco volta para o primeiro elemento do modal, sem vazar para o fundo

  Cenário: Resultado de busca anunciado
    Dado que estou na página de busca usando leitor de tela
    Quando digito um termo e os resultados chegam
    Então o leitor de tela anuncia a quantidade de resultados encontrados
```

### US-01.2 — Texto legível e estrutura compreensível

> **Como** leitor com baixa visão ou usando leitor de tela
> **Quero** contraste suficiente e cabeçalhos em ordem lógica
> **Para** ler confortavelmente e entender a hierarquia da página.

- **Prioridade**: 🟠 · **Estimativa**: 3 SP · **Status**: ✅ (CA03, CA04 entregues)
- **CAs cobertos**: CA03, CA04 · **Persona**: leitor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Legibilidade e estrutura
  Cenário: Contraste do badge de editoria
    Dado um artigo da editoria "Literatura"
    Quando o badge de categoria é exibido
    Então a cor do texto sobre o fundo atinge contraste AA (≥ 4.5:1)

  Cenário: Hierarquia de cabeçalhos na página Sobre
    Dado que abro a página /sobre com auditoria de a11y
    Quando a árvore de cabeçalhos é avaliada
    Então não há salto de nível (nenhum h3 sem h2 anterior)
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                              | Camada   | Commit    | Status |
| -------- | ------------------------------------------------------------------------------------------------- | -------- | --------- | ------ |
| T-01.1.1 | `[front]` Skip link `<a href="#main">` em PageLayout, visível ao foco (U1)                        | Frontend | —         | ⏳     |
| T-01.1.2 | `[front]` Focus trap + foco inicial no `<Modal>` (`useId`, retorno de foco) (U2/F11)              | Frontend | `8e35805` | ✅     |
| T-01.1.3 | `[front]` Trocar `<div role="dialog">` mobile da Navbar por `<nav aria-label="Menu mobile">` (U3) | Frontend | —         | ⏳     |
| T-01.1.4 | `[front]` Campos de busca em `<form onSubmit>` + região `aria-live` nos resultados (U4)           | Frontend | —         | ⏳     |
| T-01.2.1 | `[front]` Contraste do badge de categoria literatura para AA (U5)                                 | Frontend | `e315146` | ✅     |
| T-01.2.2 | `[front]` Corrigir saltos de nível de heading em `/sobre` e `/noticias`                           | Frontend | `5eb944f` | ✅     |
| T-01.2.3 | `[front]` h2 no destaque da home + `<dl>` no centro do donut de editorias                         | Frontend | `688fc2b` | ✅     |
| T-01.2.4 | `[front]` `<dl>/<dt>/<dd>` nos cartões de KPI do admin (remove "possible heading")                | Frontend | `d5a06c6` | ✅     |
| T-01.2.5 | `[front]` Landmarks + label na página de publicação (nova/editar)                                 | Frontend | `88a3498` | ✅     |
| TX-01    | `[infra]` `@axe-core/playwright` + Lighthouse CI com gate a11y ≥ 95 no PR (U7)                    | Infra    | —         | ⏳     |

## ADRs relacionadas

Sem ADR dedicada — a melhoria deriva da convenção §4 do `CLAUDE.md` (WCAG 2.2 AA obrigatório) e da política de testes §6 (teste de acessibilidade, tipo 8).
