# BUG-05 — Foco de teclado escapa da janela e o leitor se perde no fundo

> **Type**: Bug (defect) · _orig. C5 (Improvement-system §11.1)_
> **Severity**: 🟡 Medium
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: ao abrir uma janela modal, o foco não se movia para dentro dela. Tabulando, o foco vazava para o conteúdo de fundo. Falha de acessibilidade WCAG 2.4.3 (Ordem de Foco).
- **Expected**: ao abrir a janela, o foco entra nela, fica preso enquanto ela está aberta (focus trap) e retorna ao gatilho ao fechar.

## Steps to reproduce

1. Abrir um modal usando o teclado.
2. Pressionar Tab repetidamente.
3. O foco percorre elementos do fundo, fora da janela.

## Causa raiz (curto)

`src/components/ui/Modal.tsx:14-65` sem focus trap, sem foco inicial nem restauração.

## Traceability ↑ (what this defect VIOLATES)

| Violates             | ID                                                                        | Where                                                  |
| -------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| Critério transversal | Acessibilidade WCAG 2.2 (CLAUDE.md §4 + §6.1 teste #8)                    | [CONCERNS](../../specs/codebase/CONCERNS.md)           |
| Feature              | `F-10` — Publicação e leitura de artigos (componente de UI compartilhado) | [F-10](../features/F-10-publicacao-leitura-artigos.md) |
| Epic                 | `EP-02` — Publicação editorial                                            | [EP-02](../epics/EP-02-publicacao-editorial.md)        |

## Origin ← (where it came from)

- Direct report — auditoria de acessibilidade (orig. **C5**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                      |
| --------------- | ------------------------------------------------------------------------------ |
| Fix Task        | `[front]`                                                                      |
| Commit / PR     | `7ccd0c1` — Fix: focus trap + foco inicial + restore em Modal (C5, WCAG 2.4.3) |
| Regression test | testes de Modal — foco entra, fica preso e retorna ao gatilho                  |

> Item agrupador de a11y relacionado: [BUG-12](./BUG-12-barreiras-de-acessibilidade-wcag.md). Mantido com ID próprio por ser defeito rastreado de componente compartilhado.
