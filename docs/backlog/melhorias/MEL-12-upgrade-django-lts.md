<!-- MELHORIA — atualização da base de dependências existente (Django 5.1 → 5.2 LTS).
     Não é feature nem bug; é manutenção evolutiva sobre o que já roda. -->

# MEL-12 — Atualização do Django para a versão LTS

> **Tipo**: Melhoria (manutenção evolutiva de dependências existentes)
> **Epic pai**: [Melhorias](./README.md)
> **Melhora**: a base de dependências já existente (`django==5.1.4` no `backend/pyproject.toml`)
> **Origem**: §11.7 B16 do [Improvement-system.md](../../planning/Improvement-system.md)
> **Prioridade**: 🟠 Alta (suporte do 5.1 expira; LTS dá horizonte até 2028)
> **Status**: 📝 Proposto

---

## Descrição (visão de produto)

A plataforma roda sobre Django 5.1, cujo suporte regular se encerra em dezembro/2025; a próxima versão LTS, a 5.2, tem suporte até abril/2028. Esta melhoria não muda o produto que o leitor vê — ela **moderniza a fundação que já sustenta tudo**, comprando anos de correções de segurança e destravando atualizações de bibliotecas que hoje estão bloqueadas (o `django-filter` major, por exemplo, exige Django ≥ 5.2 e está com update represado no Dependabot). É manutenção evolutiva sobre o que já roda, feita num momento sem feature crítica em andamento para minimizar risco.

## O que melhora (rastreabilidade ↑)

| Já existe                                         | O que muda                                       | Requisito de fundo                                                                   |
| ------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `django==5.1.4` + `django-filter` major represado | Django 5.2 LTS + `django-filter` 25.x destravado | [RNF-availability](../../requirements/RNF/RNF-availability.md) (longevidade/suporte) |

## Critérios de Aceitação (CAs)

| ID       | Critério                                                                                                          | Como verificar                                                                 | Status |
| -------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ |
| **CA01** | O projeto roda sobre Django 5.2 LTS, com `pyproject.toml` + `uv.lock` + `requirements.txt` coerentes              | `uv run python -c "import django; print(django.VERSION)"` → 5.2.x              | ⏳     |
| **CA02** | `manage.py check --deploy` passa sem erro após o upgrade (settings deprecadas tratadas)                           | Saída limpa do check de deploy                                                 | ⏳     |
| **CA03** | A suíte de testes inteira passa, com atenção a middleware customizado e backend de auth                           | `uv run pytest` verde, sem regressão em `audit/middleware.py` e `auth_backend` | ⏳     |
| **CA04** | As libs com afinidade de versão (axes, celery-beat, cors-headers, DRF, simplejwt) confirmadas compatíveis com 5.2 | Changelogs verificados; suíte verde                                            | ⏳     |
| **CA05** | Após o upgrade, `django-filter` sobe para 25.x em PR próprio, removendo o `ignore` major do Dependabot            | `dependabot.yml` sem o ignore; PR de `django-filter` mergeado                  | ⏳     |

## User Stories

### US-12.1 — Fundação com horizonte de suporte longo

> **Como** mantenedor da plataforma
> **Quero** rodar sobre a versão LTS do Django com as libs alinhadas
> **Para** ter correções de segurança garantidas até 2028 e destravar updates represados.

- **Prioridade**: 🟠 · **Estimativa**: 5 SP · **Status**: ⏳
- **CAs cobertos**: CA01..CA05 · **Persona**: mantenedor

#### Cenários BDD (Gherkin)

```gherkin
Funcionalidade: Upgrade para LTS
  Cenário: Suíte verde sobre 5.2
    Dado que o projeto foi migrado para Django 5.2
    Quando rodo a suíte de testes inteira
    Então todos os testes passam, incluindo middleware e backend de auth customizados

  Cenário: django-filter destravado
    Dado que o projeto já está em Django 5.2
    Quando removo o ignore major de django-filter no Dependabot
    Então o update de django-filter 25.x pode ser mergeado
```

## Tasks (único nível com termo técnico)

| ID       | Task                                                                                                          | Camada  | Commit | Status |
| -------- | ------------------------------------------------------------------------------------------------------------- | ------- | ------ | ------ |
| T-12.1.1 | `[back]` `cd backend && uv add 'django>=5.2,<5.3'` (atualiza pyproject + uv.lock + requirements)              | Backend | —      | ⏳     |
| T-12.1.2 | `[back]` `uv run python manage.py check --deploy`; tratar settings deprecadas                                 | Backend | —      | ⏳     |
| T-12.1.3 | `[back]` `uv run pytest` completo; corrigir quebras em `apps/audit/middleware.py` e `apps.users.auth_backend` | Backend | —      | ⏳     |
| T-12.1.4 | `[back]` Verificar compat de `django-axes 8`, celery-beat, cors-headers 4.9, DRF 3.17, simplejwt 5.5          | Backend | —      | ⏳     |
| T-12.1.5 | `[infra]` Subir `django-filter` 25.x em PR próprio; remover ignore em `.github/dependabot.yml`                | Infra   | —      | ⏳     |

## ADRs relacionadas

Sem ADR dedicada — manutenção evolutiva alinhada à disciplina DevOps (§12.2) e à política de dependências (Dependabot, item S16) do Improvement-system. Correlato à melhoria de [hardening](./MEL-11-hardening-seguranca-superficies.md) (DevSecOps).
