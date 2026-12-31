# ADR-057: cores por papel e tema escuro em `html.dark`

- **Status:** Aceita. A parte dos tokens passa a valer no merge do PR 4a, que traz este arquivo. A do tema escuro, no merge do PR 4b.
- **Data:** 2026-12-31
- **Tags:** ui-ux, design tokens, tema escuro, WCAG
- **Stakeholders:** Gabriel Marques (responsável pelo produto)
- **Camada:** front (`src/styles/global.css` e os CSS de componentes e páginas)
- **Origem:** `docs/planning/2026-12-08-front-ultimas-definicoes.md`, fatia 4, decisão F1: modo escuro sim, amarelo `#f8b046` nos dois temas, rosa fora.
- **Relação com a ADR-029:** substitui os valores do bloco `html.dark` daquela ADR. O resto dela continua valendo, inclusive a regra de não redefinir `--clr-primary`, `--clr-accent` e as fontes em `src/pages/Buscar/`.

## Contexto

O tema escuro aprovado no Make troca o valor das variáveis de cor. No código, isso ainda não funcionava, por três motivos:

- **`--clr-white` tinha dois sentidos.** Era fundo de cartão, menu e campo, e também texto sobre navy. No escuro, o primeiro muda e o segundo não.
- **`--clr-primary` também tinha dois sentidos.** Era fundo de botão e cor de texto. Navy como texto sobre o fundo escuro `#101a2f` dá 1,0:1, ou seja, some.
- **Havia cor escrita direto em 22 dos 41 arquivos CSS fora de `global.css`.** Essas não mudam com o tema.

## Decisão

### 1. Cada token de cor tem um sentido só

| Papel | Token | No tema escuro |
|---|---|---|
| Preenchimento (botão, barra, marcador) | `--clr-primary`, `--clr-primary-hover` | muda |
| Texto e ícone sobre esse preenchimento | `--clr-on-primary` | muda |
| Navy como texto, linha, borda e foco | `--clr-primary-text`, `--clr-primary-text-strong` | muda |
| Fundo de cartão, menu, campo e janela | `--clr-surface` | muda |
| Painel navy (rodapé, menu do Painel, lateral do acesso) e o que vai nele | `--clr-panel*`, `--clr-on-panel*` | continua escuro, com texto claro |
| Elemento branco sobre painel navy | `--clr-inverse*`, `--clr-on-inverse*` | não muda |
| Texto e véu sobre foto | `--clr-on-media*`, `--clr-media-scrim-*` | não muda |
| Erro, sucesso e âmbar, com texto, linha e fundo separados | `--clr-error-*`, `--clr-success-*`, `--clr-amber-*` | muda |

`--clr-white` e `--clr-primary-dark` viram só paleta: aparecem dentro de `global.css` e em nenhum outro lugar.

### 2. Cor só nasce em `global.css`

Fora dele, só `var(--clr-*)`. O teste `src/styles/__tests__/colorTokens.test.ts` reprova cor escrita direto, variável que não existe, `--clr-white` fora de `global.css`, token de texto usado como fundo e token de fundo usado como texto. As exceções ficam numa lista curta dentro do teste, cada uma com o motivo, e o teste também reprova exceção que deixou de ser necessária.

### 3. A classe é `html.dark`

Ela já existe em `global.css` desde a ADR-029. O Make usa `html.theme-dark`, mas não há motivo para ter dois nomes.

### 4. Onde a ADR-029 e o Make divergem, vale o Make

| Token | ADR-029 | Make, adotado |
|---|---|---|
| `--clr-bg` | `#0f0f1a` | `#101a2f` |
| `--clr-surface` | `#15152a` | `#162139` |
| `--clr-text` | `#ecedf3` | `#f4f1f3` |
| `--clr-chip-bg` | `rgba(248, 176, 70, 0.12)`; no código, `#2a2658` | `#282039` |
| `--clr-chip-on` | `#fbcb73`; no código, `#d6d4ea` | `#f0dbe7` |
| `--clr-skeleton` | `#1a1a2e`; no código, `#1f1f3a` | `#1c2943` |

Onde o Make usa os rosas `#c26598` e `#dfa0c3`, entra o amarelo `#f8b046`. O Make não define o destaque dos termos da busca (`--clr-highlight-*`): ali continuam os valores da ADR-029.

### 5. O trabalho vai em dois PRs

- **4a:** tokens, sem mudar nada na tela. A prova é o CSS resolvido e as fotos iguais antes e depois.
- **4b:** o tema escuro, com valores, botão, escolha guardada, globo, botão do Google, logo e `theme-color`.

### 6. Regras do tema escuro, para o 4b

- Vale para o site inteiro, inclusive `/buscar`, telas de acesso, `/criar` e Painel.
- Na primeira visita, segue o tema do aparelho. Depois do clique, vale a escolha da pessoa.
- É aplicado antes de a página aparecer, por um arquivo pequeno em `public/`. Um script dentro do `index.html` seria bloqueado pela CSP prevista em `docs/planning/HOSTING-DEPLOY-PLAN.md` (`script-src 'self'`).
- A escolha fica só no navegador, sem API.

## Contraste medido

Mínimo do WCAG 2.2 para texto comum: 4,5:1. Fundo escuro `#101a2f`, cartão escuro `#162139`.

| Par | Contraste | Consequência no 4b |
|---|---|---|
| Amarelo `#f8b046` sobre o fundo e sobre o cartão | 9,3:1 e 8,6:1 | serve como `--clr-primary-text` |
| Navy `#19144c` sobre amarelo | 9,1:1 | é o `--clr-on-primary` do escuro |
| Branco sobre amarelo | 1,9:1 | reprova: `--clr-on-primary` não pode continuar branco |
| Navy sobre o fundo escuro | 1,0:1 | motivo de separar `--clr-primary-text` |
| `--clr-error-text` e `--clr-error-text-strong` sobre o cartão | 2,5:1 e 1,9:1 | precisam de valor próprio |
| `--clr-success-text` e `--clr-amber-text` sobre o cartão | 2,9:1 e 2,3:1 | precisam de valor próprio |
| As cinco cores de editoria sobre o cartão | 2,0:1 a 3,2:1 | precisam de valor próprio, e `--clr-on-cat` acompanha |
| Branco sobre o vermelho de `--clr-danger` | 4,8:1 | não precisa mudar |

## Referências usadas

- **Sistemas de design:** Material Design 3, papéis de cor. É a origem do par "cor" e "on-cor" (`primary` e `on-primary`) e do papel `inverse-surface`. O Carbon, da IBM, também separa os tokens por uso: fundo, texto e borda.
- **Auditoria:** WCAG 2.2, critérios 1.4.3 (texto) e 1.4.11 (elementos que não são texto), com os contrastes medidos acima.

## Consequências

- O 4b muda valores num arquivo só. Os componentes não precisam de regra própria para o escuro, salvo o que não é cor de CSS: globo, botão do Google, logo e `theme-color`.
- `global.css` passou de 51 para 145 variáveis `--clr-*`. É o preço de manter o tema claro idêntico: cada cinza e cada opacidade que já existia ganhou nome. Juntar os valores quase iguais, como as 18 opacidades de branco sobre painel, muda a tela e fica para outra decisão.
- Os cinzas dos comentários (`--clr-comment-*`) não são da paleta. O CSS citava variáveis `--color-*` que nunca existiram, e a tela mostrava o valor reserva. Eles foram mantidos como estavam.
- Quem escrever uma cor nova precisa criar o token em `global.css`. Sem isso, o teste reprova.

## Alternativas descartadas

- **Regras `html.dark .componente` em cada arquivo.** Repete seletor, espalha o tema por mais de 30 arquivos, e cada componente novo precisaria lembrar dele.
- **Um PR só.** A comparação ponto a ponto deixaria de ser possível, porque o visual mudaria no mesmo PR.
- **`color-mix()` no lugar das opacidades numeradas.** O arredondamento pode diferir do `rgba()` de hoje, e a regra desta etapa é diferença zero.
- **`html.theme-dark`, como no Make.** Criaria um segundo nome para a mesma coisa.
