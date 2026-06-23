# BUG-12 — Barreiras de acessibilidade WCAG AA pela interface (lote consolidado)

> **Type**: Bug (defect) · _orig. C5/C6/C8 visuais + bateria WAVE/axe + U1_
> **Severity**: 🟡 Medium (cumulativo High)
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 1–4 · **Reported**: 22/05/2026

---

## Defect (observed × expected)

Lote consolidado de defeitos de acessibilidade triviais-mas-recorrentes (contraste, estrutura semântica, foco, links redundantes) detectados por WAVE/axe e auditoria manual. Cada um, isolado, é pequeno; em conjunto violam WCAG 2.2 AA, que é gate obrigatório do projeto (CLAUDE.md §4 + §6.1 teste #8). O focus trap do Modal (orig. C5) tem registro próprio em [BUG-05](./BUG-05-foco-de-teclado-escapa-da-janela-modal.md); o CLS por imagem sem dimensão (orig. C8) está em [BUG-23](./BUG-23-imagens-sem-dimensao-causam-salto-de-layout.md).

- **Observed**: skip-link ausente; saltos de nível de heading em `/sobre` e `/noticias`; "possible heading" nos KPIs do admin; contraste insuficiente em badge de categoria, footer e botão da página Sobre; links/alt redundantes (WAVE); chip de categoria com texto sumindo em ativo+hover; `id` de Modal não-único.
- **Expected**: interface conforme WCAG 2.2 AA — contraste mínimo, hierarquia de heading correta, semântica `dl/dt/dd` onde cabe, foco visível, skip-link, sem redundância que confunda leitor de tela.

## Steps to reproduce

1. Rodar WAVE/axe em `/`, `/sobre`, `/noticias`, `/admin`, `/publicar`.
2. Observar erros de contraste, alertas de heading e links redundantes.
3. Navegar por teclado: ausência de skip-link e foco inconsistente.

## Traceability ↑ (what this defect VIOLATES)

| Violates             | ID                                                              | Where                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critério transversal | Acessibilidade WCAG 2.2 AA (CLAUDE.md §4 + §6.1 teste #8)       | [CONCERNS](../../specs/codebase/CONCERNS.md)                                                                                                                        |
| Features afetadas    | `F-10` (leitura), `F-20` (chips/categoria), `F-60` (KPIs admin) | [F-10](../features/F-10-publicacao-leitura-artigos.md) · [F-20](../features/F-20-comentarios-e-curtidas.md) · [F-60](../features/F-60-observability-audit-trail.md) |
| Epics                | `EP-02`, `EP-03`, `EP-06`                                       | [EP-02](../epics/EP-02-publicacao-editorial.md)                                                                                                                     |

## Origin ← (where it came from)

- Direct report — bateria WAVE/axe + auditoria manual de acessibilidade (orig. U1 skip-link + lote WCAG AA).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix Task        | `[front]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Commit / PR     | `52e6869` (skip-link U1) · `904e9ef` + `6bde9ed` (WAVE: contraste + alt/links redundantes footer) · `5eb944f` (heading /sobre /noticias) · `d5a06c6` (dl/dt/dd KPIs admin) · `688fc2b` (h2 destaque home + dl donut) · `88a3498` (landmarks + label publicação) · `e315146` (contraste badge literatura) · `633946d` (chip ativo+hover) · `8e35805` (id único Modal + contraste botão Sobre) · `ec572c0` (chips com cor da editoria) · `b5bb714` (paleta sóbria checklist senha) |
| Regression test | testes de a11y axe-core (busca) + verificação manual WAVE/axe nas páginas afetadas                                                                                                                                                                                                                                                                                                                                                                                               |

> Itens de a11y com defeito de componente compartilhado mantêm ID próprio: [BUG-05](./BUG-05-foco-de-teclado-escapa-da-janela-modal.md) (focus trap), [BUG-20](./BUG-20-tela-de-busca-quebra-sem-backend-e-promessa-de-acessibilidade-vazia.md) (axe-core ausente na busca).
