# BUG-02 — Assinante recebe dois e-mails a cada artigo publicado

> **Type**: Bug (defect) · _orig. C2 (Improvement-system §11.1)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 1 · **Reported**: 20/05/2026

---

## Defect (observed × expected)

- **Observed**: a cada artigo publicado, todo assinante da newsletter recebia **dois e-mails distintos** — um em HTML e outro em texto puro.
- **Expected**: uma única notificação por publicação.

## Steps to reproduce

1. Publicar um artigo com status `PUBLISHED`.
2. Conferir a caixa de entrada de um assinante ativo.
3. Dois e-mails chegam para a mesma publicação.

## Causa raiz (curto)

Dois signals concorrentes ouviam o mesmo evento: `articles/signals.py:56` (template HTML) e um `apps/newsletter/signals.py` duplicado (texto puro). Ambos disparavam no publish.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                 | Where                                             |
| -------- | ---------------------------------- | ------------------------------------------------- |
| Feature  | `F-40` — Newsletter editorial      | [F-40](../features/F-40-newsletter-editorial.md)  |
| Epic     | `EP-04` — Newsletter e comunicação | [EP-04](../epics/EP-04-newsletter-comunicacao.md) |

## Origin ← (where it came from)

- Direct report — auditoria de fan-out de e-mail (orig. **C2**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                     |
| Commit / PR     | `1d7d3eb` — Fix: deletar apps/newsletter/signals.py duplicado — 2 emails por publicação (C2) |
| Regression test | suite de newsletter — assert de um único envio por publicação                                |
