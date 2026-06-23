# BUG-21 — Segredo de assinatura do JWT degrada para a chave geral em produção

> **Type**: Bug (defect) · _orig. S-02 (CONCERNS)_
> **Severity**: 🔴 Critical
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: `SIGNING_KEY` do JWT usava `config('JWT_SIGNING_KEY', default=config('SECRET_KEY'))`. Se o operador esquecesse `JWT_SIGNING_KEY` em produção, ele degradava silenciosamente para `SECRET_KEY`. Vazamento de `SECRET_KEY` (traceback, dump Sentry, supply chain) comprometeria signing de sessão E de JWT — forja de access token e impersonação de qualquer usuário.
- **Expected**: em produção, o sistema recusa subir (hard-fail) se `JWT_SIGNING_KEY` estiver vazio ou igual a `SECRET_KEY` — mesmo padrão já aplicado ao HMAC do cursor de busca (BUG-17 / F2-B-03).

## Steps to reproduce

1. Subir produção sem definir `JWT_SIGNING_KEY`.
2. O signing degrada para `SECRET_KEY` sem aviso.
3. Quem conhece `SECRET_KEY` forja tokens de qualquer usuário.

## Causa raiz (curto)

`settings/base.py:150` com fallback silencioso para `SECRET_KEY`, sem hard-fail em prod (CONCERNS S-02).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                           | Where                                                        |
| -------- | -------------------------------------------- | ------------------------------------------------------------ |
| Feature  | `F-01` — Autenticação JWT em cookie httpOnly | [F-01](../features/F-01-autenticacao-jwt-cookie-httponly.md) |
| Epic     | `EP-01` — Fundação da plataforma             | [EP-01](../epics/EP-01-fundacao-plataforma.md)               |

## Origin ← (where it came from)

- Direct report — inventário de débito de segurança (orig. **S-02**); replicou o padrão de hard-fail validado em F2-B-03 (BUG-17).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                                       |
| Commit / PR     | `8828aab` — fix(users-auth): S-02 hard-fail JWT_SIGNING_KEY igual a SECRET_KEY em prod                         |
| Regression test | teste de settings de produção — `raise ImproperlyConfigured` quando `JWT_SIGNING_KEY` vazio ou == `SECRET_KEY` |
