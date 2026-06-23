# BUG-11 — Comentários sem limite de criação permitem flood em artigo viral

> **Type**: Bug (defect) · _orig. S-07 (CONCERNS)_
> **Severity**: 🟡 Medium
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: a criação de comentários dependia apenas do `UserRateThrottle 1000/hour` padrão do DRF — spam de ~16 comentários/min por usuário era aceito. Em artigo viral, isso vira vetor de moderação manual sufocante.
- **Expected**: a criação de comentários tem limite específico por usuário (anti-flood), protegendo a fila de moderação.

## Steps to reproduce

1. Autenticar como leitor comum.
2. POST repetido em `/comments/` em alta cadência.
3. Mais de uma dezena de comentários por minuto passa sem barreira.

## Causa raiz (curto)

Sem `ScopedRateThrottle 'comments_create'` no endpoint de criação de comentário (CONCERNS S-07).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                  | Where                                              |
| -------- | ----------------------------------- | -------------------------------------------------- |
| Feature  | `F-20` — Comentários e curtidas     | [F-20](../features/F-20-comentarios-e-curtidas.md) |
| Epic     | `EP-03` — Engajamento da comunidade | [EP-03](../epics/EP-03-engajamento-comunidade.md)  |

## Origin ← (where it came from)

- Direct report — inventário de débito de segurança (orig. **S-07**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                        |
| --------------- | -------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                         |
| Commit / PR     | `e3f552e` — fix(comments): S-07 ScopedRateThrottle anti-flood em POST /comments/ |
| Regression test | suite de comments — POST acima do rate retorna 429                               |

> Vetor de abuso correlato ainda aberto em CONCERNS: S-01 (sanitização de `content`/`body` no backend) permanece débito conhecido.
