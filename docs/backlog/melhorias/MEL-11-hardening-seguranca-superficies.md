<!-- MELHORIA — endurecimento de segurança sobre superfícies que JÁ existem (auth, upload,
     headers, permissões). Não são defeitos exploráveis hoje no sentido funcional clássico;
     são camadas de defesa adicionais (defense-in-depth) sobre o que já roda. -->

# MEL-11 — Endurecimento de segurança das superfícies existentes

> **Tipo**: Melhoria (hardening defense-in-depth sobre superfícies existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: auth/sessão, upload de imagem, headers HTTP, permissões e chaves — tudo já existente
> **Origem**: §11.6 (S3–S9) do [Improvement-system.md](../../planning/Improvement-system.md) · [ADR-006](../../planning/adrs/ADR-006-devsecops-embedded.md) · [ADR-014](../../planning/adrs/ADR-014-article-body-texto-puro.md)
> **Prioridade**: 🟠 Alta
> **Status**: 🚧 Em andamento (política de complexidade de senha já entregue)

---

## Descrição (visão de produto)

O Interpop já tem segurança de base (JWT em cookie httpOnly, django-axes contra força bruta, papéis bem definidos). Esta melhoria **soma camadas de defesa sobre essas superfícies que já existem** — o princípio de defense-in-depth da política DevSecOps do projeto. Não corrige um buraco aberto explorável hoje; ela **fecha vetores latentes antes que virem incidente**: trocar a senha derruba todas as sessões abertas, uploads de imagem são validados de verdade (magic bytes, re-encode), headers de segurança (CSP, COOP, Permissions-Policy) endurecem o navegador, a chave de assinatura do JWT deixa de compartilhar segredo com o resto do app, e quem está banido perde acesso por padrão. É polimento de robustez sobre o que já protege.

## O que melhora (rastreabilidade ↑)

| Já existe                                                                  | O que muda                                                                                                       | Decisão de fundo                                                                                                      |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Auth/sessão, upload de capa/avatar, headers, permissões DRF, segredo único | Sessões invalidadas na troca de senha, upload validado, headers duros, chave JWT separada, `IsNotBanned` default | [RNF-security](../../requirements/RNF/RNF-security.md) · [ADR-006](../../planning/adrs/ADR-006-devsecops-embedded.md) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                                    | Como verificar                                                             | Status |
| -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------ |
| **CA01** | Trocar de senha (ou redefinir) invalida **todas** as sessões/refresh tokens existentes do usuário                           | Trocar senha numa aba → outra aba logada cai no próximo refresh            | ⏳     |
| **CA02** | Upload de imagem valida magic bytes, re-abre com Pillow `verify()`, limita dimensões e re-encoda server-side                | Subir arquivo renomeado/malicioso → rejeitado; imagem válida → re-encodada | ⏳     |
| **CA03** | Respostas trazem CSP estrita (após semana em report-only), `Permissions-Policy` e `Cross-Origin-Opener-Policy: same-origin` | Inspecionar headers de resposta; CSP em enforce sem quebrar a app          | ⏳     |
| **CA04** | A chave de assinatura do JWT é uma env separada do `SECRET_KEY`                                                             | `JWT_SIGNING_KEY` distinta de `SECRET_KEY` no settings                     | ⏳     |
| **CA05** | Usuário banido é barrado por padrão nas permissões DRF                                                                      | Banir e tentar ação autenticada → negada via `IsNotBanned` default         | ⏳     |
| **CA06** | A política de complexidade de senha é aplicada no backend e refletida no checklist do frontend                              | Tentar senha fraca → rejeitada; checklist mostra requisitos cumpridos      | ✅     |

## User Stories

### US-11.1 — Sessão e credenciais resistentes

> **Como** dono de conta (especialmente staff)
> **Quero** que trocar a senha derrube sessões antigas e que a chave do token seja isolada
> **Para** que credencial comprometida deixe de valer imediatamente.

- **Prioridade**: 🟠 · **Estimativa**: 3 SP · **Status**: 🚧 (CA06 entregue)
- **CAs cobertos**: CA01, CA04, CA06 · **Persona**: dono de conta / staff

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Resistência de sessão
  Cenário: Troca de senha derruba sessões abertas
    Dado que estou logado em dois dispositivos
    Quando troco minha senha em um deles
    Então a sessão do outro dispositivo deixa de ser válida no próximo refresh
```

### US-11.2 — Superfícies endurecidas contra abuso

> **Como** operador da plataforma
> **Quero** uploads validados, headers de segurança duros e banidos barrados por padrão
> **Para** fechar vetores de abuso antes que virem incidente.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA02, CA03, CA05 · **Persona**: operação

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Hardening de superfícies
  Cenário: Upload disfarçado é rejeitado
    Dado um arquivo executável renomeado para .png
    Quando ele é enviado como capa de artigo
    Então a validação por magic bytes rejeita o upload

  Cenário: Banido é barrado por padrão
    Dado um usuário banido
    Quando ele tenta uma ação autenticada
    Então a permissão IsNotBanned nega o acesso
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                                              | Camada        | Commit               | Status |
| -------- | ----------------------------------------------------------------------------------------------------------------- | ------------- | -------------------- | ------ |
| T-11.1.1 | `[back]` Invalidar todos os tokens na troca/reset de senha (`blacklist_all`) (S7)                                 | Backend       | —                    | ⏳     |
| T-11.1.2 | `[back]` `JWT_SIGNING_KEY` env separada do `SECRET_KEY` (S4)                                                      | Backend       | —                    | ⏳     |
| T-11.1.3 | `[back]` Política de complexidade de senha (backend + checklist no front)                                         | Backend+Front | `fe812d3`, `c8c96e5` | ✅     |
| T-11.2.1 | `[back]` Validação real de upload: `python-magic` + Pillow `verify()` + limite de dimensões + re-encode WebP (S5) | Backend       | —                    | ⏳     |
| T-11.2.2 | `[infra]` CSP estrita via `django-csp`/Nginx (report-only → enforce) (S3)                                         | Infra         | —                    | ⏳     |
| T-11.2.3 | `[back]` `Permissions-Policy` + `Cross-Origin-Opener-Policy: same-origin` nos headers (S9)                        | Backend       | —                    | ⏳     |
| T-11.2.4 | `[back]` `IsNotBanned` em `DEFAULT_PERMISSION_CLASSES` (S8)                                                       | Backend       | —                    | ⏳     |

## Defeitos relacionados

Itens que são **defeito ativo** (ex.: bug de rotação de refresh token C1) vivem em `../bugs/`, não aqui. Esta melhoria é exclusivamente sobre **camadas adicionais** de defesa sobre superfícies que já funcionam.

## ADRs relacionadas

[ADR-006 — DevSecOps embedded](../../planning/adrs/ADR-006-devsecops-embedded.md) · [ADR-007 — Cloudflare Turnstile](../../planning/adrs/ADR-007-cloudflare-turnstile.md) (anti-bot em register/reset/comment, item S6, correlato) · [ADR-014 — body texto puro](../../planning/adrs/ADR-014-article-body-texto-puro.md) (fecha XSS persistente latente).
