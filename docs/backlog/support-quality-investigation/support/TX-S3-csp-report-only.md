# TX-S3 — Política de segurança de conteúdo em modo observação

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Backend (Django) / Security
> **Status**: ✅ Done (report-only) · ⏳ Pending (enforce em prod)
> **Sprint**: 2 (report-only) → 4 (enforce)

---

## What & why

Adotar **Content-Security-Policy** começando em **Report-Only**: o cabeçalho é emitido mas não bloqueia, e as violações são coletadas no audit log via `CSPReportView` (auth-free). Depois de coletar relatórios reais por algumas semanas, a diretiva é endurecida para `Content-Security-Policy` enforced em produção (item §12 do Improvement-system / S3). Diretiva-alvo: `default-src 'self'; img-src 'self' data: https:; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`. Reduz superfície de XSS (OWASP A03) sem quebrar a app de surpresa.

> Hardening transversal do app inteiro → `TX`.

## Traceability

| Direction      | Links to                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | [Improvement-system §S3 / §12 CSP enforced / §5.5](../../../planning/Improvement-system.md) · OWASP A03 |
| ↓ delivered by | `0733712` S3: Content-Security-Policy em modo Report-Only · `<enforce em produção — PENDENTE Sprint 4>` |

> Done = report-only ativo coletando violações no audit log; o enforce em prod fica como segunda fase após análise dos relatórios.
