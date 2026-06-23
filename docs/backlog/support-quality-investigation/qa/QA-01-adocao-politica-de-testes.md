# QA-01 — Adoção da política de testes do projeto

> **Type**: Q&A (quality activity)
> **Category**: quality gate / test design
> **Layer**: Cross
> **Status**: ✅ Done (vivo)
> **Sprint**: 1 (estabelecido) · contínuo

---

## Quality objective

Estabelecer e manter `docs/tests/testing-standards.md` como documento-mestre **inegociável** (§6 do CLAUDE.md): 10 tipos de teste core + 13 de extensão + protocolo formal para criar tipo novo, naming, locality, templates de report, gates de cobertura e política dura de merge ("PR não merge se cobertura DESCE"). Esta `QA` é a adoção institucional da disciplina de testes — antes de qualquer código testável, deve existir teste.

## Traceability ↑ (what it verifies)

| Verifies              | ID                    | Where                                                         |
| --------------------- | --------------------- | ------------------------------------------------------------- |
| Quality discipline    | política de testes §6 | [`testing-standards.md`](../../../tests/testing-standards.md) |
| Cross-cutting quality | todo o repositório    | —                                                             |

## Activity & artifacts ↓ (what it produces)

| Artifact            | Reference                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documento-mestre    | `docs/tests/testing-standards.md` (10 tipos core + 13 extensão)                                                                                                                                   |
| Convenção de report | `docs/tests/reports/AAAA-MM-DD_HH-MM-SS.md` + PDF em `reports-pdf/`                                                                                                                               |
| Commits             | `073a72b` política de testes inegociável (§6) + docs/tests/ + script PDF · `28c58bb` expande 6→10 tipos core + 13 extensão + protocolo · `ac7db08` corrige refs stale "6 tipos" → "10 tipos core" |

> Pareia com [QA-05](QA-05-gates-de-cobertura.md) (os gates concretos) e é sustentada pela esteira [TX-ci](../support/TX-ci-esteira-cobertura.md).
