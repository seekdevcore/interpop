<!-- MANDATORY STRUCTURAL BUCKET (a directory, not an EP-NN file) — seeded by the scaffolder.
     This directory IS a backlog bucket, child of backlog/ (sibling of epics/, features/, sprints/).
     On OpenProject export it COLLAPSES into a ROOT Epic ("Melhorias" / Improvements), depth 0,
     sibling of the feature-front Epics (e.g. "Aplicação Web"). This README is the Epic's body/vision;
     each MEL-NN-*.md file beside it is exported as a CHILD of that Epic. -->

# Melhorias (_Improvements_) — Interpop

> **O que é**: diretório-bucket, **filho de `backlog/`** (irmão de `epics/`, `features/`, `sprints/`).
> **No OpenProject**: colapsa num **Epic na raiz** do backlog (depth 0), **irmão de "Aplicação Web"**.
> **Prioridade global**: 🟡 Normal (cada melhoria carrega a própria prioridade — algumas sobem a 🟠 Alta por serem gate de deploy).
> **Origem deste corpo**: backfill retroativo de 2026-06-22 a partir de [`Improvement-system.md` §11](../../planning/Improvement-system.md), do git log de UX/a11y/perf, das ADRs (009–016) e de [`STATE.md`](../../specs/project/STATE.md).

---

## Visão de produto (vira a _descrição_ do Epic no export)

Casa das **melhorias do Interpop** — refinamentos, otimizações e aprimoramentos de coisas **que já existem** e que **não são uma capacidade nova**. O Interpop é um produto editorial read-heavy cuja moeda é tráfego orgânico (SEO/Core Web Vitals); por isso boa parte das melhorias aqui é sobre **performance percebida, acessibilidade, robustez de segurança e qualidade do contrato técnico** das telas e endpoints já no ar. Aqui entram: ajustes de usabilidade e leitura, polimento visual, conformidade WCAG, cache do read-path, observabilidade, hardening de superfícies existentes e manutenção evolutiva de dependências.

> **As três fronteiras (regra de classificação):**
>
> - **Melhoria** (mora aqui) — _melhora algo que já existe_ sem ser capacidade nova. Ex.: cachear a lista de artigos que já é servida.
> - **Feature nova** (`../features/`, sob o Epic de domínio) — _entrega capacidade nova_ ao cliente. Ex.: a busca editorial (F-30).
> - **Bug** (`../bugs/`, type parentado à Feature que viola) — _defeito_: o sistema faz algo errado. Ex.: rotação de refresh token quebrada (C1).
>
> Itens em que o sistema **funciona, mas poderia ser melhor** caem aqui — inclusive o caso-limite do [MEL-05](./MEL-05-auth-anonimo-sem-401.md) (visitante anônimo disparava 2 requisições inúteis: correto em resultado, desperdício em perf → melhoria, não bug).

## Itens deste bucket (cada `MEL-NN-*.md` ao lado vira filho do Epic no export)

| ID                                                       | Melhoria                                         | O que melhora (já existe)                                           | Prioridade | Status          |
| -------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- | ---------- | --------------- |
| [MEL-01](./MEL-01-acessibilidade-wcag-aa.md)             | Refinamentos de acessibilidade WCAG 2.2 AA       | Navbar, Modal, PageLayout, busca, badges, headings de páginas       | 🟠 Alta    | 🚧 Em andamento |
| [MEL-02](./MEL-02-polimento-visual-design-tokens.md)     | Polimento visual e consolidação de design tokens | Paleta, chips de categoria, card de autor, destaque da home, tokens | 🟡 Normal  | 🚧 Em andamento |
| [MEL-03](./MEL-03-dark-mode-leitura.md)                  | Modo escuro para leitura noturna                 | Tema visual (tokens) + menu de usuário do Navbar                    | 🟠 Alta    | 📝 Proposto     |
| [MEL-04](./MEL-04-performance-core-web-vitals.md)        | Performance percebida e Core Web Vitals          | Fontes, imagens de capa/avatar, placeholder, bundle                 | 🟠 Alta    | 🚧 Em andamento |
| [MEL-05](./MEL-05-auth-anonimo-sem-401.md)               | Visitante anônimo sem requisições 401 natimortas | Fluxo de restauração de sessão (AuthContext)                        | 🟡 Normal  | ✅ Done         |
| [MEL-06](./MEL-06-cache-leitura-editorial.md)            | Cache do caminho de leitura editorial            | Lista/detalhe/categorias/métricas/OG/view_count                     | 🟠 Alta    | 📝 Proposto     |
| [MEL-07](./MEL-07-emails-em-segundo-plano.md)            | Envio de emails em segundo plano                 | Reset, notificação de publicação, boas-vindas, aviso de ban         | 🟠 Alta    | 📝 Proposto     |
| [MEL-08](./MEL-08-escalabilidade-postgres.md)            | Caminho de escalabilidade do Postgres (etapas)   | Banco local no VPS — pooling → réplica de leitura                   | ⚪ Baixa   | 📝 Proposto     |
| [MEL-09](./MEL-09-observabilidade-minima.md)             | Observabilidade mínima do backend                | Logging, erros silenciosos, healthcheck, métricas                   | 🟠 Alta    | 📝 Proposto     |
| [MEL-10](./MEL-10-contrato-uniforme-frontend-backend.md) | Contrato uniforme entre frontend e backend       | Forma de erro, tipos compartilhados, busca de dados                 | 🟡 Normal  | 🚧 Em andamento |
| [MEL-11](./MEL-11-hardening-seguranca-superficies.md)    | Endurecimento de segurança das superfícies       | Auth/sessão, upload, headers, permissões, chaves                    | 🟠 Alta    | 🚧 Em andamento |
| [MEL-12](./MEL-12-upgrade-django-lts.md)                 | Atualização do Django para a versão LTS          | Base de dependências (Django 5.1 → 5.2 LTS)                         | 🟠 Alta    | 📝 Proposto     |

> Cada arquivo é exportado como **filho** do Epic "Melhorias" no OpenProject (Feature/User story conforme o ID). Este `README.md` **não** é exportado como item — ele é a **descrição** do Epic.

## Rastreabilidade — fonte de cada melhoria

| ID     | Fonte primária                                                                                                 | Itens da auditoria que consolida |
| ------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| MEL-01 | [Improvement-system §11.4](../../planning/Improvement-system.md) + commits a11y                                | U1–U7                            |
| MEL-02 | Improvement-system §11.4 + commits UI + `ecossistemas-ui-ux`                                                   | U9–U16                           |
| MEL-03 | [ADR-011](../../planning/adrs/ADR-011-dark-mode-mvp.md) + §11.4                                                | U8                               |
| MEL-04 | Improvement-system §11.5 + commits perf                                                                        | P1–P7                            |
| MEL-05 | commit `bafd244` (cookie-dica `has_session`)                                                                   | —                                |
| MEL-06 | Improvement-system §11.2/§11.5                                                                                 | A14, A17–A19                     |
| MEL-07 | [ADR-009](../../planning/adrs/ADR-009-celery-gate-deploy.md) + §11.2                                           | A20–A22                          |
| MEL-08 | [ADR-016 §escalabilidade](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) + §11.7 | B14                              |
| MEL-09 | [ADR-013](../../planning/adrs/ADR-013-observability-gate.md) + §11.2                                           | A2, A27–A30                      |
| MEL-10 | Improvement-system §11.2/§11.3 + [ADR-010](../../planning/adrs/ADR-010-api-v1-versioning.md)                   | A6, A7, F3, F4, F8, F9           |
| MEL-11 | Improvement-system §11.6 + [ADR-006](../../planning/adrs/ADR-006-devsecops-embedded.md)                        | S3–S9                            |
| MEL-12 | Improvement-system §11.7                                                                                       | B16                              |

## ADRs relacionadas

| ADR                                                                                                            | Melhoria que a materializa |
| -------------------------------------------------------------------------------------------------------------- | -------------------------- |
| [ADR-009 — Celery gate de deploy](../../planning/adrs/ADR-009-celery-gate-deploy.md)                           | MEL-07                     |
| [ADR-010 — `/api/v1/`](../../planning/adrs/ADR-010-api-v1-versioning.md)                                       | MEL-10                     |
| [ADR-011 — Dark mode MVP](../../planning/adrs/ADR-011-dark-mode-mvp.md)                                        | MEL-03                     |
| [ADR-013 — Observabilidade gate](../../planning/adrs/ADR-013-observability-gate.md)                            | MEL-09                     |
| [ADR-014 — Body texto puro](../../planning/adrs/ADR-014-article-body-texto-puro.md)                            | MEL-11 (fecha XSS latente) |
| [ADR-016 — Postgres local no VPS](../../planning/adrs/ADR-016-db-postgres-vps-supabase-cenario-b-rejeitado.md) | MEL-08                     |

## Fora deste bucket (para não confundir)

- **Defeitos** (sistema faz algo errado) → `../bugs/` como type parentado à Feature violada (ex.: C1 rotação de refresh token, C2 email duplicado, C3 services sem `@transaction.atomic`).
- **Capacidades novas** → `../features/` sob o Epic de domínio (busca editorial, newsletter, moderação…).
- **Trabalho técnico transversal não atado a uma Feature/US** (config, tooling, CI) → `../support-quality-investigation/support/` como `TX-NN`.
- **Ideias deferred sem requisito formal** (GraphQL, federação, newsletter premium) → permanecem em [`STATE.md` §Ideias deferred](../../specs/project/STATE.md); promovem-se a MEL-NN quando a dor surgir.

---

_Backfill retroativo criado em 2026-06-22 — bucket `melhorias/` populado com 12 melhorias (MEL-01..MEL-12) a partir de Improvement-system.md §11, git log de UX/a11y/perf, ADRs 009–016 e STATE.md, aplicando a skill `engenharia-de-requisitos`._
