# ADR-012: Política de integridade transacional + soft-delete uniforme

## Status

Accepted.

## Context

Auditoria 2026-05-20 varreu `apps/` com `grep -r "@transaction.atomic"` e retornou **ZERO ocorrências**. Casos críticos sem proteção:

- `ban_user` (cria Ban + flag `User.is_banned`)
- `unban_user`
- `approve_ban_request`
- `PasswordResetConfirmSerializer.save`

Crash entre as duas escritas = estado inconsistente silencioso. Article hoje deleta hard com cascade em comments — apagar artigo publicado destrói thread de discussão sem audit.

## Decision

**TODOS** os services que escrevem ≥2 rows envolvidos em `@transaction.atomic`. Articles ganham soft-delete por paridade com Comment (`is_deleted` + `deleted_at` + `deleted_by`). Hard-delete vira operação administrativa explícita via Django admin com confirm dupla.

## Consequences

**Positivas:**

- Dado editorial preservado em crash.
- Audit trail completo em deletes.

**Trade-off:**

- ~5h de refactor + escrita de testes. Inegociável: dado editorial perdido = matéria perdida.

## Cross-ref

- Implementação parcial: `apps/users/serializers.py::PasswordResetConfirmSerializer.save` já tem `@transaction.atomic` (Fase B do reorganization-proposal).
- Pendente: `apps/moderation/services.py` (ban/unban/approve), Article soft-delete.
- Fonte: `Improvement-system.md §11.0 ADR-012`.
