<!-- STRUCTURAL BUCKET — seeded by the scaffolder; skips if it exists. en-CA folder: `bugs/`.
     UNLIKE the other buckets, bugs do NOT collapse into an Epic of their own. Each BUG-NN-*.md exports as a
     work-package of TYPE "Bug", PARENTED to the US/Feature it violates (it inherits that Feature's Epic). This
     README is documentation only — it is NOT exported as an Epic description. -->

# Bugs (_Defeitos_) — defect bucket (type, not Epic)

> **What it is**: a directory-bucket, **child of `backlog/`** (sibling of `epics/`, `features/`, `melhorias/`).
> **On OpenProject**: each item is a work-package of **type "Bug"** — **parented to the US/Feature it violates**, NOT grouped under a "Bugs" Epic. This keeps the defect one link away from the `CA` it breaks.
> **Priority is per-bug** (severity), not a single bucket priority.

---

## Why bugs are a _type_, not an Epic

A bug is a **defect against an existing acceptance criterion**. Its value as a backlog item is the **traceability** `BUG → CA → US → RF` — so it must live next to the requirement it violates, inheriting that Feature's Epic. Grouping all bugs under one "Bugs" Epic would sever that link. The OpenProject **"Bug" type** lets every defect be filtered together **without** detaching it from its Feature.

## Itens deste bucket (cada `BUG-NN-*.md` → work-package tipo "Bug" parenteado à US/Feature violada)

> Backfill retroativo (2026-06-22) dos defeitos já corrigidos no histórico do projeto — mapeados das fontes (`Improvement-system.md`, `CONCERNS.md`, `REVIEW-PHASE-1/2/3`, `SECURITY-REVIEW`, `STATE.md`, git log). Cada BUG preserva o **código original** (C1, S-07, OPS-1, F2-B-01, H-01…) no corpo. Todos **✅ Verified** (já corrigidos + regressão verde).

| ID                                                                                      | Sintoma                                                       | Sev. | Camada    | Área (Feature/RF) | Status |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---- | --------- | ----------------- | ------ |
| [BUG-01](BUG-01-sessao-expira-em-15-minutos.md)                                         | Sessão do leitor expira a cada 15 min (refresh não rotaciona) | 🔴   | Backend   | Auth/sessão       | ✅     |
| [BUG-02](BUG-02-dois-emails-por-publicacao.md)                                          | Dois e-mails por artigo publicado                             | 🟠   | Backend   | Newsletter        | ✅     |
| [BUG-03](BUG-03-estado-inconsistente-em-acoes-de-moderacao.md)                          | Ação de moderação deixa estado pela metade ao falhar          | 🟠   | Backend   | Moderação         | ✅     |
| [BUG-04](BUG-04-contador-de-visualizacoes-inflavel.md)                                  | Contador de visualizações inflável em loop                    | 🟡   | Backend   | Artigos           | ✅     |
| [BUG-05](BUG-05-foco-de-teclado-escapa-da-janela-modal.md)                              | Foco de teclado escapa do modal                               | 🟡   | Frontend  | A11y global       | ✅     |
| [BUG-06](BUG-06-deadlock-no-fim-da-sessao.md)                                           | Loop quando access e refresh expiram juntos                   | 🟠   | Frontend  | Auth/sessão       | ✅     |
| [BUG-07](BUG-07-anonimo-dispara-erro-de-sessao-em-toda-carga.md)                        | Anônimo dispara erro de sessão em toda visita                 | 🟡   | Fullstack | Auth/sessão       | ✅     |
| [BUG-08](BUG-08-comentarios-alem-da-primeira-pagina-inacessiveis.md)                    | Comentários além da 1ª página inacessíveis + contagem errada  | 🟠   | Frontend  | Comentários       | ✅     |
| [BUG-09](BUG-09-curtidas-de-comentarios-ocultos-contam-no-ranking.md)                   | Curtidas de comentários ocultos inflam o ranking              | 🟡   | Backend   | Artigos           | ✅     |
| [BUG-10](BUG-10-artigo-publicado-sem-data-some-das-listas.md)                           | Artigo publicado sem data some das listas                     | 🟠   | Backend   | Artigos           | ✅     |
| [BUG-11](BUG-11-comentarios-sem-limite-permitem-flood.md)                               | Comentários sem limite permitem flood                         | 🟡   | Backend   | Comentários       | ✅     |
| [BUG-12](BUG-12-barreiras-de-acessibilidade-wcag.md)                                    | Barreiras de acessibilidade WCAG AA (lote consolidado)        | 🟡   | Frontend  | A11y global       | ✅     |
| [BUG-13](BUG-13-capa-do-artigo-quebra-no-email-da-newsletter.md)                        | Capa quebrada no e-mail da newsletter                         | 🟠   | Backend   | Newsletter        | ✅     |
| [BUG-14](BUG-14-email-de-boas-vindas-falha-em-silencio.md)                              | E-mail de boas-vindas falha em silêncio                       | 🟠   | Backend   | Newsletter        | ✅     |
| [BUG-15](BUG-15-limite-de-tempo-da-busca-nao-aplicado.md)                               | Limite de tempo da busca não aplicado                         | 🟠   | Backend   | Busca (EP-10)     | ✅     |
| [BUG-16](BUG-16-busca-de-leitor-logado-vaza-pelo-cache-compartilhado.md)                | Busca de leitor logado vaza pelo cache compartilhado          | 🟠   | Backend   | Busca (EP-10)     | ✅     |
| [BUG-17](BUG-17-cursor-de-busca-forjavel-com-segredo-padrao.md)                         | Cursor da busca forjável com segredo padrão                   | 🔴   | Backend   | Busca (EP-10)     | ✅     |
| [BUG-18](BUG-18-busca-pagina-infinitamente-no-fim-dos-resultados.md)                    | Busca pagina infinitamente no fim dos resultados              | 🟠   | Frontend  | Busca (EP-10)     | ✅     |
| [BUG-19](BUG-19-defeitos-de-qualidade-na-tela-de-busca.md)                              | Defeitos de qualidade na tela de busca (4 achados)            | 🟠   | Frontend  | Busca (EP-10)     | ✅     |
| [BUG-20](BUG-20-tela-de-busca-quebra-sem-backend-e-promessa-de-acessibilidade-vazia.md) | Busca quebra sem backend + a11y prometida inexistente         | 🟠   | Frontend  | Busca (EP-10)     | ✅     |
| [BUG-21](BUG-21-segredo-do-jwt-degrada-para-secret-key.md)                              | Segredo do JWT degrada para a chave geral em prod             | 🔴   | Backend   | Auth/segurança    | ✅     |
| [BUG-22](BUG-22-pagina-404-e-tipagem-fraca-no-frontend.md)                              | HTML inválido, tipo de papel solto e 404 sem identidade       | 🟢   | Frontend  | Frontend global   | ✅     |
| [BUG-23](BUG-23-imagens-sem-dimensao-causam-salto-de-layout.md)                         | Imagens sem dimensão causam salto de layout (CLS)             | 🟡   | Frontend  | Frontend/perf     | ✅     |
| [BUG-24](BUG-24-documentacao-afirmava-artefatos-inexistentes.md)                        | Documentação afirmava artefatos de deploy inexistentes        | 🟢   | Infra     | Docs/infra        | ✅     |
| [BUG-25](BUG-25-editor-podia-alterar-artigo-de-outro-editor.md)                         | Editor podia alterar/excluir artigo de outro editor pela API  | 🟠   | Backend   | Artigos/authz     | ✅     |

**Resumo**: 25 defeitos · 🔴 3 críticos (BUG-01/17/21) · 🟠 12 altos · 🟡 7 médios · 🟢 2 baixos · todos ✅ Verified.

## Traceability (the whole point)

Every `BUG-NN` links **↑** to the `CA`/`US`/`RF` it violates, **← origin** to the `ISS-NN` it was triaged from (if any), and **↓** to its fix (Task `[front]`/`[back]` · commit/PR · **regression test that failed before**). Closed bugs are `git mv`-d to [`../done/`](../done/).

## Related ADRs

Vários BUGs carregam decisão de design: BUG-17/21 → ADRs de segurança da busca + ADR-006 (DevSecOps); BUG-15 → ADR da busca (statement_timeout); BUG-03 → ADR-012 (integridade transacional). Ver o corpo de cada BUG.
