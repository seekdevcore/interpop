# ADR-055: pip-audit deixa o PR vermelho

- **Status:** Proposta (passa a aceita com o merge do PR que sobe o Django para a 5.2).
- **Data:** 2026-12-27
- **Tags:** segurança, CI, dependências
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** CI (`.github/workflows/security.yml`)
- **Origem:** `docs/planning/2026-12-27-atualizacao-dependencias.md`, parte 1. A regra do projeto pede ADR antes de mudar um gate (CLAUDE.md §6).

## Contexto

O job do pip-audit rodava com `continue-on-error: true` desde que foi criado, à espera da primeira limpeza. Ele achava falhas e ficava verde. Em 27/12 havia 109 avisos em 6 pacotes do backend, e nenhum PR mostrou isso.

Com a atualização desta parte (Django 5.2.20, DRF 3.18.3, Pillow 13.0.0, PyJWT 2.15.1, sqlparse 0.6.1 e certifi 2026.11.20) sobrou 1 aviso, o CVE-2026-137940 do Pillow, sem correção publicada.

## Decisão

1. Tirar o `continue-on-error` do job do pip-audit. Aviso novo deixa o job vermelho.
2. Aviso sem correção publicada é ignorado pelo código, com `--ignore-vuln`, e com o motivo e a data ao lado. A auditoria nunca é desligada inteira.
3. Um aviso só entra na lista depois de alguém conferir no código que ele não atinge o Interpop. Se atingir, a saída é trocar o pacote ou fechar o caminho no código.
4. O npm audit, o bandit e o semgrep continuam como estão. O npm audit muda na parte 2, quando o front estiver limpo.

### Lista em 27/12/2026

| Aviso | Pacote | Por que não atinge o Interpop | Quando sai da lista |
| --- | --- | --- | --- |
| CVE-2026-137940 (moderado) | Pillow 13.0.0 | A falha está no `ImageMath`. O Pillow só é importado em `apps/users/avatar.py`, que usa `Image` e `ImageOps`. | Quando sair uma versão do Pillow com a correção |

## Consequências

- Uma falha publicada hoje pode deixar vermelho um PR que não mexeu em dependência. É o efeito desejado: a varredura também roda todo domingo, então a maioria aparece fora de um PR.
- Quem abrir esse PR tem duas saídas: subir o pacote ou acrescentar o código à lista, com motivo e data.
- O pip-audit não avisa quando um item da lista ganha correção. A lista precisa ser relida a cada atualização de dependências.

## Alternativas descartadas

- **Manter `continue-on-error` e ler o log.** Foi o que deixou 109 avisos se acumularem.
- **Bloquear só os altos e críticos.** O pip-audit não filtra por gravidade; exigiria um script próprio.
