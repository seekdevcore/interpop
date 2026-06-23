# BUG-06 — App trava em loop quando access e refresh expiram juntos

> **Type**: Bug (defect)
> **Severity**: 🟠 High
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: quando access e refresh tokens estavam ambos expirados, o interceptor axios entrava em deadlock — `/auth/me/` dava 401, o retry de refresh também dava 401, e o tratamento se enroscava.
- **Expected**: com ambos os tokens expirados, o app encerra a sessão de forma limpa e leva o leitor ao estado deslogado, sem travar.

## Steps to reproduce

1. Deixar access e refresh tokens expirarem.
2. Recarregar a aplicação (dispara `/auth/me/`).
3. Refresh retorna 401 e a sequência de interceptação trava em vez de finalizar a sessão.

## Causa raiz (curto)

O interceptor axios não tratava o 401 do próprio endpoint de refresh, reentrando na fila de espera de refresh.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                           | Where                                                        |
| -------- | -------------------------------------------- | ------------------------------------------------------------ |
| Feature  | `F-01` — Autenticação JWT em cookie httpOnly | [F-01](../features/F-01-autenticacao-jwt-cookie-httponly.md) |
| Epic     | `EP-01` — Fundação da plataforma             | [EP-01](../epics/EP-01-fundacao-plataforma.md)               |

## Origin ← (where it came from)

- Direct report — investigação do fluxo de sessão expirada.

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                 |
| --------------- | ------------------------------------------------------------------------- |
| Fix Task        | `[front]`                                                                 |
| Commit / PR     | `0cc0f1a` — Fix: deadlock no interceptor axios quando refresh retorna 401 |
| Regression test | testes do interceptor — duplo 401 finaliza sessão sem loop                |
