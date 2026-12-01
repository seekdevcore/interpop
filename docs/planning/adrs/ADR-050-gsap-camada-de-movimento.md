# ADR-050: GSAP como camada de movimento da réplica animada

- **Status:** Aceita (Fatia 6a, botões; Fatia 6b, entradas; Fatia 6c, capa que voa; Fatia 6d, barra de leitura, sem ScrollTrigger).
- **Data:** 2026-11-30
- **Tags:** frontend, performance, a11y, dependência
- **Stakeholders:** Gabriel Marques (dono do produto), frontend-architect, code-implementer
- **Camada:** Frontend
- **Requisito:** plano `docs/planning/2026-11-14-replica-animada-execucao.md`, Fatia 6 (6a botões; 6b–6d hero, cards, rolagem).
- **Origem:** a réplica animada (`interpop-replica-animada.html`) usa GSAP 3 com Flip, ScrollTrigger e SplitText. O plano pede um ADR antes de instalar a biblioteca e uma medição do LCP antes e depois.

## Contexto

A Fatia 6 traz para o site os movimentos da réplica:

- botões com mola, preenchimento circular, ímã e carregando → ✓ (6a);
- texto do hero em linhas (6b);
- cards e listas com Flip (6c; ficou a capa que voa do card até o artigo, sem o plugin Flip, ver abaixo);
- barra de leitura que acompanha a rolagem (6d; ficou com `scaleX` e sem o ScrollTrigger, ver abaixo).

O CSS dá conta de transições simples. Ele não dá conta de quatro coisas: molas com `elastic`, uma linha do tempo que se desfaz pela metade quando o envio falha, a medição da largura para recolher o botão em círculo, e a divisão do texto em linhas que acompanha a quebra real.

O LCP da home é o manifesto do hero (`h1.home-hero__manifesto`), pintado junto com o FCP. Qualquer JavaScript a mais no pacote de entrada atrasa esse texto no celular.

## O que guiou a decisão

- O LCP da home não pode piorar. A medição, na mesma máquina e com o mesmo método, é o critério.
- Movimento é enfeite. Com `prefers-reduced-motion: reduce`, o site fica como está hoje: sem mola, sem ímã, sem círculo, e o envio segue sem espera extra.
- Licença compatível com um site editorial com chance de monetização.
- Uma biblioteca só para as quatro subfatias, em vez de uma por efeito.

## Opções consideradas

1. **GSAP 3 (escolhida).** Versão 3.15.1, de 04/11/2026.
   - Licença "Standard 'no charge' license" (https://gsap.com/standard-license). Desde a compra pela Webflow, todos os plugins, inclusive os que antes eram pagos (SplitText), são gratuitos também para uso comercial. A licença proíbe usar o GSAP num produto que concorra com o construtor visual da Webflow, o que não é o caso.
   - Peso medido em `node_modules/gsap/dist/*.min.js`, com `gzip -9`:

     | Módulo | Minificado | gzip |
     | --- | --- | --- |
     | núcleo (`gsap`, com CSSPlugin) | 73 357 B | **28 415 B** |
     | Flip (6c, não usado: ver Fatia 6c) | 25 596 B | **9 719 B** |
     | ScrollTrigger (6d, não usado: ver Fatia 6d) | 44 683 B | **18 034 B** |
     | SplitText (6b) | 7 955 B | **3 657 B** |

     A 6a usa só o núcleo. Os plugins entram cada um na sua subfatia e são carregados só pela página que os usa.
2. **Motion (antigo Framer Motion).** Ótimo para React declarativo. Não tem divisão de texto em linhas nem um Flip equivalente ao da réplica. Teríamos de reescrever as animações em vez de portá-las.
3. **Só CSS e Web Animations API.** É o mais leve, mas a mola, a reversão no meio do caminho e o recolhimento dependente da largura viram código próprio, difícil de testar e de manter. Fica como plano B.

## Decisão

GSAP 3.15.1 como dependência de produção, com quatro regras:

1. **Fora do pacote de entrada.** O código importa o GSAP só por `import('gsap')` (`src/motion/gsap.ts`). O Vite gera um chunk separado. Esse chunk é pré-carregado quando o navegador fica ocioso (`requestIdleCallback`), depois da primeira pintura. Um clique antes disso só espera o chunk chegar.
2. **Movimento reduzido.** `prefers-reduced-motion: reduce` é lido no momento do evento. Sem `matchMedia` (jsdom e navegadores antigos), vale como movimento reduzido.
3. **Plugins por subfatia.** Cada plugin é importado pelo componente que o usa, com import dinâmico, e o peso dele vai no relatório da subfatia.
4. **O hero só anima se a medição deixar.** A 6b repete a medição do LCP. Se a mediana piorar, o hero fica estático e o resto da Fatia 6 segue.

## Medição do LCP

Método: `docs/tests/reports/2026-11-30_22-28-38/lcp.py`.

- Build de produção servido por `vite preview`, em contexto novo do Chromium a cada rodada, sem cache.
- Celular: 412×823, CPU 4× mais lenta, rede Slow 4G (150 ms, 1,44 Mbps de descida).
- Desktop: 1366×768, sem limitação.
- 15 rodadas de cada. O número é a mediana.

| Medição | Celular (mediana) | Desktop (mediana) | Pacote de entrada (gzip) |
| --- | --- | --- | --- |
| Antes do GSAP (develop `8a2bea5`) | 1 852 ms | 340 ms | 134,09 kB |
| Depois (Fatia 6a) | 1 660 ms | 280 ms | 137,05 kB |
| Antes da 6b (develop `352aeb6`) | 1 754 ms | 334 ms | 137,06 kB |
| Depois (Fatia 6b) | 1 688 ms | 356 ms | 138,79 kB |
| Antes da 6c (develop `692263b`), build do demo | 3 060 ms | 712 ms | 139,00 kB |
| Depois (Fatia 6c), build do demo | 2 932 ms | 668 ms | 141,58 kB |
| Antes da 6d (develop `4177200`), build do demo | 3 124 ms | 692 ms | 141,58 kB |
| Depois (Fatia 6d), build do demo | 2 984 ms | 680 ms | 141,71 kB |

O elemento do LCP é o `h1.home-hero__manifesto` em todas as medições. As duas linhas da 6c são do build do demo (com o MSW e o painel do demo), por isso não se comparam com as de cima, que são do build normal. O LCP da linha "Depois (Fatia 6c)" foi medido no build de 141,38 kB, antes das três correções descritas abaixo, que somaram 0,20 kB gzip ao pacote de entrada. A home não foi medida de novo; o artigo foi (par 4 no relatório). As duas linhas da 6d também são do build do demo, no build final da fatia.

A diferença no LCP fica dentro da variação entre rodadas (celular: 1 596 a 1 972 ms depois). O pacote de entrada cresceu 2,96 kB gzip: é o código de movimento do projeto (`src/motion/`, as props novas do botão). O GSAP ficou fora dele, num chunk próprio de 27,43 kB gzip que não está no HTML e é pedido depois do LCP nas 5 rodadas de `gsap-ocioso.py` (mesma pasta). Relatório: `docs/tests/reports/2026-11-30_22-28-38.md`.

**Fatia 6b** (mesmo `lcp.py`, agora em `docs/tests/reports/2026-12-01_00-17-25/`; a home foi medida em dois pares de 15 rodadas e as medianas da tabela juntam as 30):

- O elemento do LCP da home continua o manifesto. O mesmo build da develop deu 1 852 ms na 6a e 1 754 ms agora: a variação de um dia para o outro é maior que a diferença entre antes e depois. Sem piora; o plano B não foi usado.
- O título do artigo também sobe em linhas, então o artigo (`/noticia/:slug`, build do demo) foi medido em três pares de 15 rodadas: celular 3 604 → 3 672 ms (o LCP é o `h1.article-title`) e desktop 1 180 → 1 192 ms (o LCP é a capa). Os pares do mesmo build "antes" variaram de 3 524 a 3 792 ms no celular, então também sem piora.
- O CLS não mudou: home 0,1967 (celular) e 0,1243 (desktop); artigo 0,5816 e cerca de 0,516. Ele já existia e vem da chegada dos dados, não das entradas (rolar com as entradas soma 0 no Chromium).
- O pacote de entrada cresceu 1,73 kB gzip: `useCascade`, `useLineReveal` e `splitText.ts`.

### SplitText (Fatia 6b)

- Vem por `import('gsap/SplitText')` em `src/motion/splitText.ts` e é registrado no mesmo GSAP do site. O chunk `SplitText-*.js` tem 7,35 kB minificado e 3,36 kB gzip, fica fora do HTML e é pré-carregado no ócio, só quando a página tem texto para dividir. No artigo, isso quer dizer depois que os dados chegam, sem disputar a rede com eles.
- **Só anima na navegação dentro do site.** O texto só sobe se o SplitText já estava na memória quando a página montou. Na carga fria, o manifesto e o título do artigo são o LCP e já foram pintados: ficam parados. Assim, a regra 4 vale por construção na primeira visita, sem depender de medição.
- Usa `mask: 'lines'` (só `transform`, sem opacidade) e `aria: 'auto'`: durante a subida, o elemento tem `aria-label` com a frase inteira e as linhas têm `aria-hidden`. No fim, `revert()` devolve o HTML original. `autoSplit` refaz a divisão se a fonte chegar ou a largura mudar no meio.
- A cascata dos cards não usa plugin. Ela é feita com `IntersectionObserver` e `gsap.to` do núcleo, e o ScrollTrigger fica para a 6d.
- O escopo das subfatias foi fixado no plano depois deste ADR: 6b cascata e linhas, 6c capa que voa do card até o artigo (Flip) e 6d barra de leitura (ScrollTrigger).

### Capa que voa (Fatia 6c)

- **Sem o plugin Flip (desvio da regra 3).** A cópia da imagem é um `img` com `position: fixed` em `left`/`top` 0, posto no `body`. O voo é um `gsap.to` do núcleo em `x`, `y`, `width`, `height` e `border-radius`, do retângulo de tela do card até o da capa (ou o contrário, na volta), medidos com `getBoundingClientRect`. É o que o `Flip.fit` faria com um elemento fixo. Se o destino andar no meio do voo, a cópia acompanha (ver abaixo). Como o Flip não é importado, o build não tem `Flip-*.js`. O desvio economiza 24,17 kB minificados e 9,22 kB gzip (o chunk que o Vite gerava enquanto o plugin estava no código) e um pedido de rede. No jsdom, o `Flip.fit` devolvia 0 em tudo, o que deixava o pouso sem teste. Com o `gsap.to` direto, o teste confere o retângulo de destino.
- **Ida:** o estado é capturado no clique do card, antes de navegar. Só voa com a capa do card carregada, o GSAP já na memória e sem movimento reduzido (lido na hora do clique). Clique com tecla modificadora, botão do meio ou `defaultPrevented` segue o navegador, sem voo. A capa do artigo fica escondida (`visibility: hidden`) só enquanto a cópia está na tela. No fim, a capa aparece e a cópia sai.
- **Volta:** pelo botão voltar do navegador ou pelo link do artigo, só quando o destino é a lista de onde se saiu. A imagem do card que recebe a capa fica escondida desde a montagem até o pouso. Se a cascata da 6b ainda não mostrou o card, o evento `cascade:show` mostra só ele, na hora.
- **Nunca some nem duplica.** Se algo interromper (artigo sem capa, erro, demora acima de 1,5 s, nova navegação, rodinha, toque, tecla, mudança de largura), a cópia esmaece e o destino aparece. Se o destino estiver fora da tela, não há voo: a cópia esmaece no lugar. A cópia tem `aria-hidden`, `alt=""` e `pointer-events: none`, e o foco não muda.
- **Três defeitos que só o navegador mostrou, corrigidos com teste antes:**
  - **O destino anda durante o voo.** Na volta, o card ainda assenta uns 3 px depois de montar. A cópia pousava no lugar medido na saída, e a troca final mostrava cópia e card desencontrados por 7 a 8 quadros. Agora, a cada quadro, um `modifiers` do núcleo soma ao caminho a diferença entre a caixa de agora e a da saída, na proporção do voo (`tween.ratio`). A cópia sai do mesmo lugar e pousa onde o destino está. É uma leitura de `getBoundingClientRect` por quadro, só durante os 0,7 s do voo. Isso também cobre a capa do artigo descendo enquanto o texto acima dela termina de montar.
  - **A legenda da capa.** A `figcaption` fica sobre a imagem, com texto claro num véu escuro. Com a capa escondida, ela ficava solta sobre o fundo da página, e o axe acusava contraste no meio do voo. Agora a legenda some e volta junto com a capa.
  - **A cópia entrava duas vezes no DOM.** O `gsap.set` de um elemento solto faz o CSSPlugin pendurá-lo no `<html>` por um instante para medir o `transform`. Agora a cópia entra no `body`, já com largura e altura, antes do `gsap.set`.
- **Peso:** o pacote de entrada do build do demo cresceu 2,58 kB gzip (139,00 → 141,58 kB), com `coverFlight.ts` e a mudança no `useCascade`. O GSAP (27,43 kB) e o SplitText (3,36 kB) não mudaram. Um passo possível, não feito: levar o corpo do voo para um chunk carregado junto com o GSAP e deixar na entrada só o clique e a leitura do estado.
- **LCP e CLS:** o mesmo `lcp.py` em `docs/tests/reports/2026-12-01_01-56-10/`, build do demo nos dois lados, com 60 rodadas por perfil no artigo (4 pares de 15) e 15 na home. Artigo: celular 3 766 → 3 782 ms (o LCP é o `h1.article-title`), desktop 1 124 → 1 142 ms (o LCP é a capa). No par 4, o único medido no build final, foi 3 772 → 3 876 ms e 1 068 → 1 132 ms. Tudo isso cabe na variação entre pares do mesmo build "antes" (3 668 a 4 088 ms no celular). Home: celular 3 060 → 2 932 ms e desktop 712 → 668 ms. O CLS do artigo ficou igual (0,5816 no celular e 0,5158 no desktop). Sem piora, e o voo não foi desligado na carga fria: ele nem existe na carga fria, porque começa no clique de um card.
- **Pré-carga: avaliada e mantida como está (`whenIdle`).** O pedido era avaliar adiar a pré-carga do GSAP, do SplitText e do Flip para depois do primeiro LCP ou do evento `load`. O `ocioso.py` (mesma pasta do `lcp.py`) registrou, no artigo e no build do demo, quando cada chunk é pedido, com 5 rodadas por perfil antes e depois da 6c. O que se viu:
  - o Flip não existe mais no build;
  - adiar para o `load` não muda nada. O `load` já vem antes do pedido do GSAP em 10 de 10 rodadas no celular e em 8 de 10 no desktop. Nas outras 2, o GSAP saiu 41 e 74 ms antes do `load`;
  - o GSAP sai antes do LCP em 10 de 10 rodadas, como já era desde a 6a. No celular, o LCP é o título, que é texto e não disputa rede com o chunk. No desktop, o LCP é a capa, e nenhum chunk de movimento foi pedido enquanto ela baixava (0 de 10);
  - "depois do LCP" não tem um instante definido numa SPA: o navegador só fecha o LCP na primeira interação. Esperar por ele atrasaria o GSAP até o primeiro toque, e o primeiro clique num card ficaria sem voo.

  Decisão: manter o `whenIdle` (rIC com teto de 4 s). Risco que fica: com a API real numa rede lenta, o GSAP (27 kB) pode disputar banda com o JSON do artigo. Isso não foi medido, porque o demo usa o MSW. Se a medição com a API real mostrar a disputa, vale o passo 2 do plano B: pré-carregar na primeira interação.

### Barra de leitura (Fatia 6d)

- **`scaleX` sim, ScrollTrigger não (desvio da regra 3 e do pedido).** O pedido era trocar o motor da barra para o ScrollTrigger com `scaleX`. O `scaleX` entrou, o plugin não. O componente `src/components/article/ReadingProgress.tsx` escreve `transform: scaleX(p)` direto no preenchimento, com `p = scrollY / (scrollHeight − clientHeight)`, no máximo uma vez por quadro:
  - o evento `scroll` (passivo) só agenda um `requestAnimationFrame`, e o quadro lê a rolagem e escreve;
  - a altura rolável fica guardada e é medida de novo quando o `body` muda de tamanho (`ResizeObserver`) ou a janela muda (`resize`), nunca no quadro de rolagem;
  - valor igual ao anterior não é escrito, e o React não renderiza nada na rolagem.

  Para decidir, uma variante do mesmo componente trocava esse caminho pelo `ScrollTrigger.create({ start: 0, end: 'max', onUpdate })` depois de carregar o plugin como o `splitText.ts`. Foi medida no mesmo build do demo. Três motivos para deixar o plugin de fora:
  - **Erra a posição sem ajuda.** O ScrollTrigger só recalcula o `end` no `load`, no `resize`, no `visibilitychange` e no `DOMContentLoaded`. Criado depois do `load`, com o artigo ainda montando, ele guardou `end` = 2 010 px numa página de 2 757 px. A barra marcava 0,686 no meio do texto e 100% com 73% lidos. Com 2 000 px de conteúdo a mais no fim (comentários, imagens), o erro chegou a 0,5. O caminho escolhido errou 0,000 nos dois casos. Corrigir pediria um `ResizeObserver` chamando `ScrollTrigger.refresh()`, que refaz a medida de todos os gatilhos com layout forçado: o mesmo mecanismo do caminho escolhido, mais caro e com o plugin por cima.
  - **Não ganha nada por quadro.** Com o mesmo CSS, a variante gastou 0,998 ms de tarefas por quadro no desktop e 3,865 ms no celular, contra 1,062 e 3,585 ms do caminho escolhido.
  - **Custa 17,4 kB gzip e um pedido.** O chunk `ScrollTrigger-*.js` que o Vite gerava tinha 42 867 B minificado e 17 423 B com `gzip -9` (17,57 kB no relatório do Vite).

  Sem plugin, não há chunk novo nem decisão de pré-carga. O que a barra mede é o mesmo da `develop` (a fração do documento inteiro), não o da réplica (de `.article-page` no topo até o fim dela).
- **Sem transição.** A `develop` tinha `transition: width 100ms linear`. Com o `scaleX` e 100 ms de transição em `transform`, cada quadro de rolagem redirecionava a transição: 1,99 recálculos de estilo por quadro em vez de 0,99, e a barra ficava atrás da rolagem (0,188 no meio do texto, dois quadros depois de rolar). A réplica também usa `transition: none`. Sem transição, a barra é a mesma com e sem movimento reduzido: segue a rolagem sem suavizar e não tem o que desligar em `prefers-reduced-motion`.
- **Custo por quadro.** Medido com `quadro.py`, com 180 quadros de rolagem do topo ao fim, 5 rodadas por perfil, medianas do `Performance.getMetrics` do CDP, no build do demo:

  | Perfil | Layouts por quadro | Recálculos de estilo | Script | Tarefas |
  | --- | --- | --- | --- | --- |
  | Desktop, antes (`4177200`) | 1,00 (0,105 ms) | 1,01 (0,207 ms) | 3,395 ms | 4,888 ms |
  | Desktop, depois | 0 | 0,99 (0,056 ms) | 0,063 ms | 0,744 ms |
  | Celular (CPU 4×), antes | 1,00 (0,410 ms) | 1,01 (0,828 ms) | 13,477 ms | 19,382 ms |
  | Celular (CPU 4×), depois | 0 | 0,99 (0,242 ms) | 0,248 ms | 2,855 ms |

  O script de antes era o React renderizando a página inteira do artigo a cada evento de rolagem (`setState` no `scroll`), e a largura forçava um layout por quadro.
- **Acessibilidade: barra decorativa (`aria-hidden`), sem `role="progressbar"`.** A `develop` e a réplica expunham a barra como `progressbar`, com `aria-valuenow` mudando a cada evento de rolagem. O papel `progressbar` é para o andamento de uma tarefa. Aqui a barra só repete a posição da rolagem, que o navegador e o leitor de tela já informam. Com isso:
  - WCAG 1.3.1 (Informações e relações): nada que a barra mostra fica sem equivalente;
  - WCAG 4.1.2 (Nome, função, valor): a barra não é um componente de interface, então não precisa de papel nem de valor.

  Um valor que muda a cada pixel vira ruído para quem usa leitor de tela. Não foi testado com leitor de tela real.
- **Peso:** o `ReadingProgress` vai no pacote de entrada, junto com a página do artigo: +327 B minificados e +140 B com `gzip -9` (Vite: 141,58 → 141,71 kB). O CSS cresceu 44 B minificados, e o gzip ficou igual.
- **LCP e CLS:** sem piora. Mesmo `lcp.py` da 6c, build do demo em `vite preview`, antes (`develop` `4177200`) e depois medidos em seguida, medianas:
  - artigo, 30 rodadas por lado (dois pares de 15): celular 3 764 → 3 534 ms, desktop 1 094 → 1 098 ms. O mesmo build "antes" deu 4 040 e 3 616 ms no celular nos dois pares, então a queda está dentro da variação e não é um ganho medido. Elemento do LCP: `h1.article-title` no celular e a capa no desktop;
  - home, 15 rodadas: celular 3 124 → 2 984 ms, desktop 692 → 680 ms (tabela acima). Elemento: `h1.home-hero__manifesto`;
  - CLS igual: artigo 0,5816 no celular e 0,5162 no desktop (já existia, vem do corpo e da capa chegando depois do título); home 0,3026 / 0,2438. A barra não é fonte de nenhum `layout-shift`.

  A barra é um `div` fixo de 3 px, não é candidata a LCP, e o que ela tirou foi trabalho da rolagem, que vem depois da carga.
- **Relatório:** `docs/tests/reports/2026-12-01_03-37-02.md`, com `lcp.py`, `quadro.py`, `crescer.py`, `medir.py`, a variante com o ScrollTrigger e as saídas na pasta de mesmo nome.

## Plano B

Se a mediana do LCP no celular piorar mais que a variação entre rodadas, na ordem:

1. confirmar que o GSAP não vazou para o pacote de entrada (algum import estático);
2. adiar o pré-carregamento para a primeira interação (`pointerover`/`focusin`) em vez do ócio;
3. deixar o hero estático (sem SplitText) e manter os botões;
4. se ainda piorar, trocar os botões para CSS e Web Animations API (opção 3) e remover o GSAP.

## Consequências

- Mais uma dependência de produção, com atualizações a acompanhar. A licença não é OSI. Se a Webflow mudar os termos, a versão 3.15.1 continua coberta pela licença com que foi baixada.
- O primeiro clique antes do pré-carregamento pode esperar o chunk (cerca de 28 kB gzip). O envio do formulário não depende dele: o pedido sai na hora e só a animação espera.
- Testes em jsdom continuam sem movimento por padrão (sem `matchMedia`). Testes que precisam do movimento ligam um `matchMedia` falso e aceleram a linha do tempo global.

## Testes exigidos (§6)

- Unitário: leitura de `prefers-reduced-motion` e do ponteiro fino; carregamento único do GSAP.
- Integração: mola, preenchimento, ímã e carregando → ✓ no `Button`, com e sem movimento reduzido; fluxo dos formulários (rodapé, Newsletter, login, cadastro, esqueci e redefinir a senha) esperando o ✓ antes da mensagem de sucesso ou da navegação.
- Acessibilidade: axe nos componentes tocados; o nome acessível do botão continua o texto do rótulo durante o carregamento; `aria-busy` no envio.
- Performance: LCP antes e depois, com o mesmo método (tabela acima).
- Fatia 6b:
  - cascata nas quatro listas (grade da /noticias, resultados da /buscar e carrossel da home), com e sem movimento reduzido;
  - carga fria parada e foco do teclado mostrando o item na hora;
  - texto em linhas com `aria-label` e HTML devolvido no fim;
  - no Chromium, a árvore de acessibilidade lendo o título inteiro durante a subida.
- Fatia 6c:
  - ida pelo card da grade e pela miniatura da busca; volta pelo link do artigo e pelo botão voltar; o mesmo artigo em dois cards pousa no que foi clicado;
  - sem voo com movimento reduzido, sem o GSAP na memória, com clique modificado ou já tratado, com a imagem do card sem carregar, com card ou artigo sem capa, e na volta de um artigo aberto direto;
  - interrupções (artigo lento, erro, sair no meio, rolar, clicar de novo) sem cópia sobrando e sem nada escondido; StrictMode com uma cópia só; foco igual;
  - o destino que anda no meio do voo (capa na ida, card na volta) recebe a cópia onde está; a cópia entra no DOM uma vez só; a legenda da capa some e volta junto com ela;
  - no Chromium, a 1366 e a 390: a cópia sai do card e pousa na capa (e o contrário), nunca duas, axe limpo no meio do voo, sem rolagem horizontal, CLS igual ao do movimento reduzido.
- Fatia 6d:
  - `scaleX` (nunca `width`) em 0, 0,5 e 1, com limite nas pontas e com página que não rola;
  - uma escrita por quadro, nenhuma durante o evento; nova medida quando o `body` ou a janela mudam de tamanho; nada sobrando ao desmontar;
  - a página do artigo sem `progressbar` e sem nova renderização do React na rolagem;
  - no Chromium, a 1366 e a 390, no dev e no build: a barra coerente com a rolagem de 0 a 100%, também depois de mudar a janela e de o conteúdo crescer, com e sem movimento reduzido; axe; sem rolagem horizontal; CLS sem a barra; sem ouvinte nem observador sobrando ao sair do artigo; o chunk do ScrollTrigger nunca pedido;
  - custo por quadro na rolagem, antes e depois (`quadro.py`).
