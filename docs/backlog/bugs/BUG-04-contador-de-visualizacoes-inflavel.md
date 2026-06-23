# BUG-04 — Qualquer visitante consegue inflar o contador de visualizações em loop

> **Type**: Bug (defect) · _orig. C4 (Improvement-system §11.1)_
> **Severity**: 🟡 Medium
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: o endpoint de contagem de visualizações aceitava POST anônimo sem limite por artigo. Um visitante em loop inflava `view_count` indefinidamente, distorcendo métricas e ranking editorial.
- **Expected**: a contagem de visualização é protegida contra abuso — repetições do mesmo cliente no mesmo artigo não somam de forma ilimitada.

## Steps to reproduce

1. POST repetido em `/api/articles/<slug>/view/` sem autenticação.
2. `view_count` sobe a cada chamada, sem teto.
3. Artigo escala para "mais visto" artificialmente.

## Causa raiz (curto)

`ArticleViewCountView` (`apps/articles/views.py:76-83`) sem rate-limit por (slug, IP).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                       | Where                                                  |
| -------- | ---------------------------------------- | ------------------------------------------------------ |
| Feature  | `F-10` — Publicação e leitura de artigos | [F-10](../features/F-10-publicacao-leitura-artigos.md) |
| Epic     | `EP-02` — Publicação editorial           | [EP-02](../epics/EP-02-publicacao-editorial.md)        |

## Origin ← (where it came from)

- Direct report — auditoria de abuse cases (orig. **C4**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                          |
| --------------- | ---------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                           |
| Commit / PR     | `e49ea6a` — Fix: anti-abuse rate-limit por (slug, IP) em ArticleViewCountView (C4) |
| Regression test | suite de articles — POST repetido do mesmo (slug, IP) não soma além do teto        |

> **Débito residual** (CONCERNS S-06/P-01): o bucket LocMemCache ainda vaza entre workers gunicorn em prod — mitigação completa depende de Redis compartilhado (A20).
