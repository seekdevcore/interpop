# BUG-03 — Ação de moderação pode deixar estado pela metade ao falhar

> **Type**: Bug (defect) · _orig. C3 (Improvement-system §11.1 / ADR-012)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: operações que gravam dois registros (banir usuário, desbanir, aprovar pedido de ban, confirmar nova senha) não eram transacionais. Um crash entre as duas escritas deixava o sistema em estado inconsistente silencioso (ex.: `Ban` criado mas `User.is_banned` não marcado).
- **Expected**: a ação de moderação é tudo-ou-nada — ou as duas escritas acontecem juntas, ou nenhuma.

## Steps to reproduce

1. Disparar `ban_user` / `unban_user` / `approve_ban_request` / confirmação de senha.
2. Simular falha entre as duas escritas.
3. Estado parcial persiste — usuário "meio banido".

## Causa raiz (curto)

`grep -r "@transaction.atomic" apps/` retornava zero ocorrências. Services com ≥2 writes sem `@transaction.atomic` (`moderation/services.py:18-65`, `users/serializers.py:164-169`).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                 | Where                                               |
| -------- | ---------------------------------- | --------------------------------------------------- |
| Feature  | `F-50` — Ban + BanRequest workflow | [F-50](../features/F-50-ban-banrequest-workflow.md) |
| Epic     | `EP-05` — Moderação da comunidade  | [EP-05](../epics/EP-05-moderacao-comunidade.md)     |

## Origin ← (where it came from)

- Direct report — auditoria de integridade transacional (orig. **C3** · ADR-012).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                              |
| --------------- | ---------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                               |
| Commit / PR     | `b487aaa` — Fix: @transaction.atomic em services com 2+ writes (C3)    |
| Regression test | suite de moderation/users — falha injetada não persiste estado parcial |

## Related ADRs

- ADR-012 — Política de integridade transacional + soft-delete uniforme.
