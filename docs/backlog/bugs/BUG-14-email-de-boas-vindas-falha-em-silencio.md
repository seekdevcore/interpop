# BUG-14 — E-mail de boas-vindas falha em silêncio e ninguém percebe

> **Type**: Bug (defect) · _orig. BUG-2 (newsletter)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: o envio de boas-vindas envolvia `msg.send(fail_silently=False)` num `try/except Exception: return False`. Falhas de SMTP eram engolidas silenciosamente E matavam o `autoretry_for=(Exception,)` do wrapper Celery — o assinante nunca recebia o welcome e ninguém ficava sabendo.
- **Expected**: falha no envio de boas-vindas propaga para o Celery, que tenta novamente; nada de falha silenciosa.

## Steps to reproduce

1. Cadastrar um assinante com SMTP indisponível.
2. O envio falha mas retorna `False` em silêncio.
3. O autoretry do Celery nunca dispara; nenhum alerta é gerado.

## Causa raiz (curto)

`try/except Exception: return False` no `send_welcome` engolia a exceção que deveria acionar o autoretry do Celery (`services.py:42-58`).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                 | Where                                             |
| -------- | ---------------------------------- | ------------------------------------------------- |
| Feature  | `F-40` — Newsletter editorial      | [F-40](../features/F-40-newsletter-editorial.md)  |
| Epic     | `EP-04` — Newsletter e comunicação | [EP-04](../epics/EP-04-newsletter-comunicacao.md) |

## Origin ← (where it came from)

- Direct report (orig. **BUG-2**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                             |
| --------------- | ------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                              |
| Commit / PR     | `b08055c` — fix(newsletter): BUG-2 remove try/except em send_welcome (mata autoretry) |
| Regression test | suite de newsletter — falha de envio propaga e dispara retry                          |

> Mesma classe de antipadrão de BUG-01 (`except Exception: pass` mascarando falha real).
