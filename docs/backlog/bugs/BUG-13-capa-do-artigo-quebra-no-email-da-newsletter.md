# BUG-13 — Capa do artigo aparece quebrada no e-mail da newsletter

> **Type**: Bug (defect) · _orig. BUG-1 (newsletter) / D-10 (CONCERNS)_
> **Severity**: 🟠 High
> **Layer**: Backend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: o template `article_notification.html` usava `{{ article.cover_image.url }}` direto, que devolve caminho relativo (`/media/articles/...`). Clientes de e-mail (Gmail, Outlook, Apple Mail) não resolvem caminho relativo — todos os assinantes recebiam imagem-quebrada em toda notificação de novo artigo.
- **Expected**: o e-mail da newsletter exibe a capa do artigo corretamente, usando URL absoluta.

## Steps to reproduce

1. Publicar um artigo com capa.
2. Receber a notificação de novo artigo no Gmail/Outlook.
3. A capa aparece como placeholder de imagem quebrada.

## Causa raiz (curto)

Template de e-mail usava URL relativa de `MEDIA_URL`; cliente de e-mail não tem `<base href>` do site (CONCERNS D-10).

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                 | Where                                             |
| -------- | ---------------------------------- | ------------------------------------------------- |
| Feature  | `F-40` — Newsletter editorial      | [F-40](../features/F-40-newsletter-editorial.md)  |
| Epic     | `EP-04` — Newsletter e comunicação | [EP-04](../epics/EP-04-newsletter-comunicacao.md) |

## Origin ← (where it came from)

- Direct report — débito de marca (orig. **BUG-1** / **D-10**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------- |
| Fix Task        | `[back]`                                                                                  |
| Commit / PR     | `87f65dc` — fix(newsletter): BUG-1 cover_image url absoluta em article notification email |
| Regression test | suite de newsletter — assert de URL absoluta na capa do e-mail                            |
