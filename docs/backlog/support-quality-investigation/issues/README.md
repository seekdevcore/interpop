<!-- CHILD-EPIC BUCKET — seeded by the scaffolder; skips if it exists. en-CA folder: `issues/`.
     On OpenProject export → child Epic "Issues" under the "Atividades de Apoio, Qualidade e Investigação" umbrella.
     Each ISS-NN-*.md beside this README exports as a child of the "Issues" Epic. issues/spikes/ → child Epic
     "Spikes" under "Issues". -->

# Issues — triage inbox (_Issues_) — child-Epic bucket

> **What it is**: child-bucket of [`../`](../) (the Support/Quality/Investigation umbrella).
> **On OpenProject**: child Epic **"Issues"** under the umbrella root Epic.
> **Global priority**: 🟡 Normal.

---

## Product vision (becomes the _description_ of the "Issues" Epic on export)

The **triage inbox** — where anything raw enters before it is classified. An `ISS-NN` is **transient by design**: on triage it is reclassified into the right artifact and **moved** (`git mv`) to its real home. **To triage is to investigate** — analysing an incoming report _is_ the investigation step; deeper, time-boxed investigations become a **Spike** ([`spikes/`](spikes/), the child Epic).

```
raw report  →  ISS-NN (inbox)  →  triage  →  BUG-NN (bugs/)        ← defect
                                          →  SPK-NN (issues/spikes/) ← needs investigation
                                          →  TX-NN  (../support/)    ← technical/config
                                          →  Melhoria (../../melhorias/) ← enhancement
                                          →  duplicate / won't-fix   ← closed with rationale
```

## Items in this bucket (each `ISS-NN-*.md` → a child of the "Issues" Epic)

| ID                                                         | Relato cru                                           | Veredito        | Virou                        | Status        |
| ---------------------------------------------------------- | ---------------------------------------------------- | --------------- | ---------------------------- | ------------- |
| [`ISS-01`](ISS-01-scripts-ops-sao-stubs.md)                | Scripts de ops são esqueletos (deploy/backup/rotate) | TX (Sprint 7)   | TX a criar                   | 🏷️ Classified |
| [`ISS-02`](ISS-02-adrs-gitignored-invisiveis.md)           | ADRs invisíveis no GitHub (planning gitignored)      | TX (config)     | unignore `adrs/` (`531401a`) | 📦 Closed     |
| [`ISS-03`](ISS-03-factory-boy-sem-factories.md)            | factory-boy sem `factories.py`                       | QA              | QA-05 (Sprint 5+)            | 🏷️ Classified |
| [`ISS-04`](ISS-04-retencao-search-log-nao-automatizada.md) | Retenção do `search_log` não automatizada (LGPD)     | TX + segurança  | T30.4.X1 / ADR-035           | 🏷️ Classified |
| [`ISS-05`](ISS-05-remote-aponta-para-repo-antigo.md)       | Remote local aponta para repo antigo                 | TX (config git) | `git remote set-url`         | 🔍 Triaging   |

> Estes `ISS` materializam os **blockers ativos do [STATE](../../../specs/project/STATE.md)** (B-01..B-07) que ainda não viraram TX/QA fechados. Bugs **não** vivem aqui (são `BUG-NN` em `../../bugs/`). A investigação time-boxed do Supabase é o [SPK-01](spikes/SPK-01-avaliacao-supabase.md).

## Traceability

Um `ISS-NN` é o nó de **origem**: liga **↓** ao que virou (`BUG-NN` / `SPK-NN` / `TX-NN` / Melhoria), para que a cadeia _relato → triagem → trabalho_ nunca se perca. O item reclassificado liga de volta **↑** ao seu `ISS-NN`. Este `README.md` **não** é exportado como item.

## Related ADRs

- [ADR-015](../../../planning/adrs/ADR-015-supabase-evaluation-deferred.md) + [ADR-016](../../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) — produzidos pelo [SPK-01](spikes/SPK-01-avaliacao-supabase.md)
