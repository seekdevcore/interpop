# BUG-23 — Imagens sem dimensão causam salto de layout ao carregar

> **Type**: Bug (defect) · _orig. C8 (Improvement-system §11.1) / D9 (perf)_
> **Severity**: 🟡 Medium (CLS cumulativo)
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: `<img>` em NewsCard, Avatar, thumbnails do admin e logo da navbar sem `width`/`height` declarados. Ao terminar de baixar, a imagem empurrava o conteúdo — CLS (Cumulative Layout Shift) garantido, penalizando Core Web Vitals (gate obrigatório do projeto).
- **Expected**: o navegador reserva a área da imagem antes do load (via `width`/`height` ou `aspect-ratio`), eliminando o salto de layout.

## Steps to reproduce

1. Carregar a Home ou um artigo com conexão lenta.
2. Observar o conteúdo "pular" quando as capas terminam de baixar.
3. Medir CLS no Lighthouse → acima do limite.

## Causa raiz (curto)

`<img>` críticos para LCP sem dimensão (NewsCard `models.py`/template, Article cover, avatar, logo) — orig. C8; corrigido como D9.

## Traceability ↑ (what this defect VIOLATES)

| Violates             | ID                                                   | Where                                                  |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| Critério transversal | Core Web Vitals / CLS (CLAUDE.md §4 + §6.1 teste #9) | [CONCERNS P-06](../../specs/codebase/CONCERNS.md)      |
| Feature              | `F-10` — Publicação e leitura de artigos             | [F-10](../features/F-10-publicacao-leitura-artigos.md) |
| Epic                 | `EP-02` — Publicação editorial                       | [EP-02](../epics/EP-02-publicacao-editorial.md)        |

## Origin ← (where it came from)

- Direct report — auditoria de performance (orig. **C8**, realizado como **D9**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix Task        | `[front]`                                                                                                                                      |
| Commit / PR     | `5fda17e` — perf: D9+D10+D11+D12+D13 — anti-CLS, SVG placeholder, bundle viz, tokens (D9: width/height em NewsCard 800×450 e Article 1600×900) |
| Regression test | verificação Lighthouse CLS (gate manual hoje; Lighthouse CI em B-04)                                                                           |

> **Débito residual** (CONCERNS P-06): hero da Home pode ainda apresentar CLS pré-existente sem aspect-ratio padronizado — pendente de ADR de cover.
