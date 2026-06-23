<!-- CHILD-EPIC BUCKET — seeded by the scaffolder; skips if it exists. en-CA folder: `issues/spikes/`.
     On OpenProject export → child Epic "Spikes" UNDER the "Issues" child Epic (which is under the umbrella).
     Each SPK-NN-*.md beside this README exports as a child of the "Spikes" Epic. -->

# Spikes (_Spikes_) — child-Epic bucket (under Issues)

> **What it is**: child-bucket of [`../`](../) (Issues), grandchild of the umbrella.
> **On OpenProject**: child Epic **"Spikes"** under the **"Issues"** Epic.
> **Global priority**: 🟡 Normal · **always time-boxed**.

---

## Product vision (becomes the _description_ of the "Spikes" Epic on export)

Home of **time-boxed investigations** — a `SPK-NN` answers a _question_ ("which index strategy holds p95 ≤ 300 ms?", "is library X viable?") **before** a US can be estimated or a design decided. A Spike produces **knowledge, not a feature**: its deliverable is an **ADR**, a finding note, or an estimate — never shipped code.

> **Spike vs. Bug**: a Spike investigates an **open question**; a Bug fixes a **known defect**. A spike that uncovers a defect raises a `BUG-NN`.

## Items in this bucket (each `SPK-NN-*.md` → a child of the "Spikes" Epic)

| ID                                       | Pergunta a responder                                          | Time-box                       | Resultado         | Status       |
| ---------------------------------------- | ------------------------------------------------------------- | ------------------------------ | ----------------- | ------------ |
| [`SPK-01`](SPK-01-avaliacao-supabase.md) | Supabase entra na stack do Interpop e, se sim, em qual papel? | 3 dias (Sprint 6, sob gatilho) | ADR-015 + ADR-016 | ✅ Concluded |

> O **spike de avaliação Supabase** é o `SPK` canônico do projeto: separou 3 cenários (suplemento / DB managed / replatform), adiou o cenário A sob gatilhos (ADR-015) e rejeitou o cenário B com 4 especialistas isolados convergindo em Postgres local (ADR-016). Knowledge, não código — preservou 60 commits + 35 ADRs da busca.

## Traceability

Um `SPK-NN` liga **↑** ao que o disparou (a `USNN.M` / `F-NN` / decisão / `ISS-NN` que precisa da resposta) e **↓** ao seu resultado (o `ADR-NNN` que produz, ou a estimativa/decisão que destrava). Este `README.md` **não** é exportado como item.

## Related ADRs

- [ADR-015 — Supabase evaluation deferred](../../../../planning/adrs/ADR-015-supabase-evaluation-deferred.md) (cenário A adiado, gatilhos explícitos)
- [ADR-016 — Postgres local no VPS confirmado](../../../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) (cenário B rejeitado)
