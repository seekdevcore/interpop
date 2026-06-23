# BUG-07 — Visitante anônimo dispara erro de sessão em toda visita

> **Type**: Bug (defect)
> **Severity**: 🟡 Medium
> **Layer**: Fullstack
> **Status**: ✅ Verified
> **Sprint**: 5 · **Reported**: 20/06/2026

---

## Defect (observed × expected)

- **Observed**: todo visitante anônimo disparava `/auth/me/` + `/auth/refresh/` (dois 401) em cada carregamento de página. O JWT httpOnly é ilegível por JS, então o `AuthContext` sondava `/me` incondicionalmente — gerando dois 401 natimortos por visita. Como a maior parte do tráfego editorial é anônima, isso era desperdício de requisição em escala.
- **Expected**: visitante anônimo faz zero requisição de autenticação; a sondagem de sessão só ocorre quando há indício de sessão prévia.

## Steps to reproduce

1. Abrir o site sem estar logado (aba anônima).
2. Observar a aba Network.
3. `/auth/me/` e `/auth/refresh/` retornam 401 em toda carga.

## Causa raiz (curto)

`AuthContext` sondava `/me` sem nenhuma dica de sessão; o cookie JWT httpOnly não é legível por JS, então não dava para distinguir anônimo de sessão expirada no cliente.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                           | Where                                                        |
| -------- | -------------------------------------------- | ------------------------------------------------------------ |
| Feature  | `F-01` — Autenticação JWT em cookie httpOnly | [F-01](../features/F-01-autenticacao-jwt-cookie-httponly.md) |
| Epic     | `EP-01` — Fundação da plataforma             | [EP-01](../epics/EP-01-fundacao-plataforma.md)               |

## Origin ← (where it came from)

- Direct report — análise de performance do tráfego editorial (majoritariamente anônimo).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fix Task        | `[back]` + `[front]`                                                                                                                                                     |
| Commit / PR     | `bafd244` — fix(auth): elimina 401 natimorto do visitante anônimo (cookie-dica has_session)                                                                              |
| Regression test | `backend/apps/users/tests/test_auth_flow.py` (2) + `src/contexts/__tests__/AuthContext.test.tsx` (2) + cobertura e2e — anônimo: zero request; sessão expirada preservada |

> Backend passa a setar cookie **não-httpOnly** `has_session` no login (limpo no logout); `AuthContext` só sonda `/me` se a dica existir. Restauração de access-token expirado preservada (dica presente → `/me` 401 → interceptor refresh).
