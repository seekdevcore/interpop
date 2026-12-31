# ADR-056: npm audit de produção deixa o PR vermelho

- **Status:** Aceita. Passa a valer no merge do PR que traz este arquivo.
- **Data:** 2026-12-31
- **Tags:** segurança, CI, dependências
- **Stakeholders:** Gabriel Marques (responsável pelo produto)
- **Camada:** CI (`.github/workflows/security.yml`)
- **Origem:** `docs/planning/2026-12-27-atualizacao-dependencias.md`, parte 2. A regra do projeto pede ADR antes de mudar um gate (CLAUDE.md §6). Continua o ADR-055, que fez o mesmo com o pip-audit.

## Contexto

O job "Node deps audit" rodava com `continue-on-error: true` desde que foi criado, à espera da primeira limpeza. Em 31/12 ele achava 6 pacotes de produção com aviso (5 altos e 1 moderado) e ficava verde.

Com a atualização desta parte (axios 1.22.0, react-router-dom 7.18.8, es-toolkit 1.54.0, follow-redirects 1.16.3 e form-data 4.0.7) a auditoria de produção ficou em 0. A das dependências de desenvolvimento também foi de 36 para 0.

## Decisão

1. Tirar o `continue-on-error` do job do npm audit. Aviso novo, moderado ou maior, deixa o job vermelho.
2. O gate cobre **só produção** (`npm audit --omit=dev --audit-level=moderate`), que é o que chega a quem visita o site.
3. As dependências de desenvolvimento ficam fora do gate. Continuam conferidas com `npm audit` a cada atualização de dependências.
4. A correção nunca é feita com `npm audit fix --force`, que pode trocar a versão principal de um pacote.
5. O npm audit não tem opção para ignorar um aviso pelo código. Se aparecer um sem correção publicada, a saída é decidida na hora e registrada aqui, com o motivo e a data. A auditoria nunca é desligada inteira.
6. O bandit e o semgrep continuam como estão.

### Avisos ignorados em 31/12/2026

Nenhum.

## Consequências

- Uma falha publicada hoje pode deixar vermelho um PR que não mexeu em dependência. É o efeito desejado: a varredura também roda todo domingo, então a maioria aparece fora de um PR.
- O npm audit considera o pacote instalado, não o uso. Vai acusar falha que só existe no Node, como as do follow-redirects, mesmo que ela não rode no navegador. Subir a versão costuma ser mais barato que justificar.
- Um aviso crítico numa ferramenta de desenvolvimento não deixa o PR vermelho. Quem atualizar as dependências precisa rodar `npm audit` sem o `--omit=dev`.

## Alternativas descartadas

- **Manter `continue-on-error` e ler o log.** Foi o que deixou os avisos se acumularem no front e no backend.
- **Incluir as dependências de desenvolvimento no gate.** São a maioria dos avisos (30 dos 36 pacotes) e nenhum atingia o site. O gate ficaria vermelho com frequência por falhas que só existem na máquina de quem desenvolve, e a tendência seria voltar a ignorá-lo.
- **Bloquear só os altos e críticos.** Os moderados de produção são poucos, e o limite `moderate` já estava no comando.
