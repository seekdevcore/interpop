# BUG-08 — Comentários além da primeira página ficam inacessíveis e a contagem erra

> **Type**: Bug (defect)
> **Severity**: 🟠 High
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 3 · **Reported**: 28/05/2026

---

## Defect (observed × expected)

- **Observed**: a tela de comentários só carregava a primeira página (20 do topo); o restante ficava inacessível, sem botão para carregar mais. Além disso, excluir um comentário-pai contava apenas 1 na redução do contador, embora apagasse pai + respostas — a contagem ficava errada. Faltava também feedback de erro.
- **Expected**: o leitor consegue navegar por todos os comentários ("ver mais"), o contador reflete a contagem real (incluindo respostas removidas junto com o pai) e erros têm feedback visível.

## Steps to reproduce

1. Abrir um artigo com mais de 20 comentários.
2. Tentar ver comentários além dos 20 do topo — não há acesso.
3. Excluir um comentário-pai com respostas — contador cai só 1.

## Causa raiz (curto)

Front carregava só a 1ª página sem "ver mais"; lógica de contagem ignorava cascata pai→respostas; sem tratamento de erro.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                  | Where                                              |
| -------- | ----------------------------------- | -------------------------------------------------- |
| Feature  | `F-20` — Comentários e curtidas     | [F-20](../features/F-20-comentarios-e-curtidas.md) |
| Epic     | `EP-03` — Engajamento da comunidade | [EP-03](../epics/EP-03-engajamento-comunidade.md)  |

## Origin ← (where it came from)

- Direct report.

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------- |
| Fix Task        | `[front]`                                                                                      |
| Commit / PR     | `3571d1b` — fix(comments): paginação "ver mais", feedback de erro e contagem correta           |
| Regression test | testes de comments — paginação anexa com dedup por id; contador correto na exclusão em cascata |
