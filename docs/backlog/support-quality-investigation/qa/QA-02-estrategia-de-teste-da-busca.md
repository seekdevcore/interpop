# QA-02 — Estratégia de teste da busca editorial

> **Type**: Q&A (quality activity)
> **Category**: test design
> **Layer**: Cross
> **Status**: ✅ Done (APROVADO COM RESSALVAS)
> **Sprint**: 4

---

## Quality objective

Desenhar a estratégia de teste completa da busca editorial (F-30/F-31/F-32) como **gate pré-implementação**: matriz de cobertura pelos 10 tipos core, cenários BDD em Gherkin pt-BR por User Story, mapeamento dos 12 invariantes de domínio → testes, edge-cases adversariais e pirâmide de testes concreta (~110 testes no PR, +k6/mutation no nightly). O veredito foi **APROVADO COM RESSALVAS**: o `code-implementer` pôde começar mediante 9 compromissos que viraram 17 Tasks novas + 6 ADRs de teste. Anti-sycophancy ativa: apontou que cobertura percentual alta sem property/contract/visual entrega falsa segurança.

## Traceability ↑ (what it verifies)

| Verifies           | ID                               | Where                                                                 |
| ------------------ | -------------------------------- | --------------------------------------------------------------------- |
| Feature coberta    | F-30/F-31/F-32 (EP-10)           | [busca-editorial/DESIGN.md](../../../specs/busca-editorial/DESIGN.md) |
| RNF de qualidade   | p95 ≤ 300ms · WCAG 2.2 AA · LGPD | [TEST-STRATEGY.md](../../../specs/busca-editorial/TEST-STRATEGY.md)   |
| Política de testes | 10 tipos core                    | [QA-01](QA-01-adocao-politica-de-testes.md)                           |

## Activity & artifacts ↓ (what it produces)

| Artifact                | Reference                                                                        |
| ----------------------- | -------------------------------------------------------------------------------- |
| Documento de estratégia | `docs/specs/busca-editorial/TEST-STRATEGY.md` (668 linhas)                       |
| Tasks novas geradas     | 14× `T30.1.TY*` + 3× `TX` (TY = test-yard) — US-bound, vivem no BACKLOG da busca |
| ADRs de teste propostos | ADR-035..ADR-040 (property/contract/mutation/visual/trigger/a11y)                |
| Cenários BDD            | Gherkin pt-BR por US (US30.1..US32.3)                                            |

> Os tipos de teste novos exigidos (property, contract, mutation, visual regression) são detalhados em [QA-07](QA-07-tipos-de-teste-avancados-busca.md). As 3 fases de review estão em [QA-03](QA-03-revisoes-de-codigo-busca.md).
