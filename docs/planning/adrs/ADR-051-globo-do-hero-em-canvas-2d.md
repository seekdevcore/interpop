# ADR-051: Globo do hero em canvas 2D, sem three.js

- **Status:** Aceita (Fatia 7).
- **Data:** 2026-12-01
- **Tags:** frontend, performance, a11y, dependência
- **Stakeholders:** Gabriel Marques (dono do produto), frontend-architect, code-implementer
- **Camada:** Frontend
- **Requisito:** plano `docs/planning/2026-11-14-replica-animada-execucao.md`, Fatia 7 (globo no painel do hero).
- **Origem:** a réplica animada (`interpop-replica-animada.html`) desenha no painel do hero um globo pontilhado com three.js: os continentes em pontos, seis fluxos da cultura pop em arcos coloridos que crescem a partir da cidade de origem, pulsos brancos correndo pelos arcos e etiquetas "Cidade · Fluxo". A decisão de 06/11 era usar three.js. O plano pede um ADR antes de instalar, com peso real, estratégia de carga, plano B e medição do LCP e do CLS antes e depois.

## Contexto

O painel à direita do manifesto mostra hoje o logo sobre um padrão de pontos (`.home-hero__visual`, `aria-hidden`). A Fatia 7 troca esse conteúdo pelo globo da réplica.

O LCP da home é o manifesto (`h1.home-hero__manifesto`). No build do demo, depois da 6d, a mediana é 2 984 ms no celular e 680 ms no desktop. O CLS da home já existe antes desta fatia (0,3026 no celular e 0,2438 no desktop). O pacote de entrada tem 141,71 kB gzip.

O globo da réplica não usa nada que precise de uma GPU programável: não tem luz, sombra, textura nem shader próprio. São pontos, linhas e círculos chapados sobre uma esfera em perspectiva, girando em torno do eixo vertical. A única conta 3D é projetar cada ponto e saber se ele está na frente ou atrás da esfera.

## O que guiou a decisão

- O LCP e o CLS da home não podem piorar. A medição, na mesma máquina e com o mesmo método da 6d, é o critério.
- O peso que vai para o pacote de entrada tem de ser mínimo; o resto fica num chunk que só baixa depois do `load`, no ócio.
- Uma imagem parada aparece de imediato e fica no lugar quando o movimento não roda.
- Desvio da decisão de 06/11 só com medição que o justifique (como a 6d fez com o ScrollTrigger).

## Opções consideradas

1. **three.js inteiro.**
2. **three.js com tree-shaking**, importando só as classes que o globo usa.
3. **Canvas 2D** com a mesma cena, projetada à mão.
4. **SVG** com a mesma cena.

O spike (fora do repositório, scripts e saídas copiados para a pasta do relatório da Fatia 7) portou a cena da réplica para as opções 2 e 3, com os mesmos dados, cores, câmera e animação, e mediu peso, partida e custo por quadro.

### Peso (three.js 0.187.0, MIT, publicado em 2026-10-30)

| Módulo | Minificado | `gzip -9` | gzip no relatório do Vite |
| --- | --- | --- | --- |
| three.js inteiro (`three.module`) | 744 071 B | 184 845 B | 187,92 kB |
| Só o `WebGLRenderer` (o mínimo para desenhar qualquer coisa) | 526 386 B | 128 504 B | 130,42 kB |
| Cena do globo em three.js (opção 2: renderer, câmera, `Points`, `TubeGeometry`, `CanvasTexture`, materiais) | 547 982 B | 134 365 B | 136,46 kB |
| Cena do globo em canvas 2D (opção 3, só o movimento) | 3 144 B | 1 667 B | 1,65 kB |
| Chunk `globeMotion` entregue (opção 3, com a guarda) | 2 792 B | 1 487 B | 1,49 kB |
| Base comum às duas (máscara da terra, projeção, dados dos fluxos) | 4 480 B | 2 210 B | 2,29 kB |

O tree-shaking quase não ajuda. O `WebGLRenderer` sozinho já carrega o sistema de materiais, os shaders embutidos e o gerenciador de estado do WebGL, e isso dá 70 % do pacote inteiro. A cena do globo soma só 6 kB gzip a ele. A opção 2 custa cerca de 134 kB gzip, quase o pacote de entrada inteiro do site (141,71 kB), para desenhar pontos e linhas.

### Partida e custo por quadro

O mesmo `spikequadro.py` serviu as duas cenas num build de produção, com 5 rodadas por perfil, e mediu: o tempo do `import()`, a criação da cena, o primeiro quadro, as tarefas longas (`PerformanceObserver` de `longtask`) e, em 120 quadros girando, o `Performance.getMetrics` do CDP dividido pelos quadros.

- **Desktop:** 1366×768, palco de 560×380, DPR 1.
- **Celular:** 412×823, palco de 358×300, DPR 2, CPU 4× mais lenta.
- **GPU real:** o Chromium sem janela usa o SwiftShader (GPU em software) por padrão, o que distorce o three.js. As medianas abaixo usam `--enable-gpu --ignore-gpu-blocklist --use-angle=gl`, com a Intel HD 630 da máquina (Mesa, OpenGL 4.6).

| Cena, perfil | Quadros/s | Script por quadro | Tarefas por quadro | Import + criação + 1º quadro | Tarefas longas na partida |
| --- | --- | --- | --- | --- | --- |
| three.js, desktop | 60,3 | 0,883 ms | 1,926 ms | 95 + 162 + 75 ms | 2 (288 e 132 ms) |
| Canvas 2D, desktop | 60,0 | 1,152 ms | 2,058 ms | 12 + 11 + 18 ms | nenhuma |
| three.js, celular | 60,0 | 2,550 ms | 5,109 ms | 134 + 259 + 132 ms | 2 (253 e 135 ms) |
| Canvas 2D, celular | 60,3 | 3,082 ms | 5,895 ms | 22 + 27 + 96 ms | nenhuma |

Com o SwiftShader (o que acontece num aparelho sem GPU liberada para o WebGL), o three.js caiu para 23 quadros/s no celular, com 33 ms de tarefas por quadro e uma tarefa longa de 50 ms a cada poucos quadros. O canvas 2D ficou em 46 quadros/s, sem tarefas longas no giro.

Por quadro, as duas cenas ficam no mesmo patamar: o three.js gasta menos script, o canvas 2D desenha 4 343 pontos na CPU. Na partida, o three.js trava a página por cerca de 400 ms em duas tarefas longas (compilar os shaders e montar a cena). O canvas 2D começa em menos de 50 ms, sem tarefa longa.

### Aparência

As capturas das duas cenas no mesmo instante (pasta do relatório) mostram os mesmos continentes, arcos, cores, etiquetas e oclusão atrás da esfera. A diferença que fica é o desenho dos pontos (quadrados de 1 a 2 px no canvas, discos no three.js), que não se percebe no tamanho do painel.

### SVG

Não foi portado. A cena tem 4 343 pontos de terra que mudam de posição a cada quadro: em SVG, são 4 343 elementos no DOM recalculados a cada quadro, ou um `path` reescrito a cada quadro, que o navegador tem de interpretar de novo. Para o pôster parado, o canvas 2D também ganha: um `img` ou `background` em SVG ou PNG entra na disputa do LCP, e o canvas não.

## Decisão

Opção 3: **canvas 2D, sem three.js**. A decisão de 06/11 é revista pela medição: o three.js custaria cerca de 134 kB gzip e 400 ms de tarefas longas na partida, para o mesmo desenho que o canvas 2D faz com 1,5 kB gzip no chunk entregue (1,7 kB no spike) e sem tarefa longa.

1. **Pôster no pacote de entrada.** O componente `HeroGlobe` desenha na montagem, num `canvas`, o globo parado: disco do oceano, borda, continentes em pontos e as seis cidades de origem. Vai no pacote de entrada junto com a máscara da terra (uma esfera de Fibonacci com 15 000 pontos, 1 bit por ponto, 2 500 caracteres em base64, 1 068 B gzip medidos). Com a projeção, os dados dos fluxos e o componente, o pacote de entrada passa de 139 806 para 144 056 B em `gzip -9` (+4 250 B; 141,71 → 146,09 kB no relatório do Vite), e o CSS de entrada ganha 116 B. O `canvas` não é candidato a LCP, e o desenho acontece no efeito, depois da primeira pintura, então o manifesto continua o LCP. No celular medido, o primeiro desenho do pôster veio de 15 a 18 ms depois da pintura do manifesto (3 rodadas), e adiar o pôster não mudou o LCP (ver "Medição").
2. **Movimento num chunk próprio.** Os 16 arcos dos seis fluxos, pulsos, pontos de chegada, etiquetas e o laço de quadros ficam em `globeMotion.ts`, pedido por `import()` com uma promessa só (como o `loadGsap`), que volta a tentar se falhar. O chunk não está no HTML nem no pacote de entrada.
3. **Só depois do `load`, no ócio.** O pedido sai quando `document.readyState` é `complete` (ou no evento `load`) e, depois disso, no `requestIdleCallback` com teto de 4 s (ou 1,5 s sem ele). O `whenIdle` de `src/motion/gsap.ts` não espera o `load`, por isso há um auxiliar novo, `afterLoadAndIdle`, que também pode ser cancelado ao desmontar.
4. **Três modos, decididos na montagem:**
   - **economia de dados** (`navigator.connection.saveData`): só o pôster, o chunk nunca é pedido;
   - **movimento reduzido**: o chunk vem no mesmo momento e desenha um quadro parado, completo (arcos e etiquetas), sem laço e sem botão;
   - **movimento**: o globo gira, os arcos crescem e os pulsos correm.
   Se o chunk falhar, o pôster fica. Se o navegador não der o contexto 2D, fica o fundo do palco (o halo escuro da réplica, em CSS), com o nome do pôster.
5. **O laço só roda quando faz sentido:** com o painel na tela (`IntersectionObserver`), a aba visível (`visibilitychange`) e o visitante sem ter pausado. Fora disso, nenhum `requestAnimationFrame` fica agendado.
6. **Aparelho que não aguenta o giro fica com o quadro parado.** Os primeiros 60 intervalos entre quadros do giro servem de sondagem (o primeiro quadro de cada volta não conta). Intervalo acima de 20 ms é um quadro perdido. Se 15 dos 60 (um quarto) se perderem, o que dá menos de uns 48 quadros por segundo, o giro assenta: para de vez, desenha o quadro parado e completo do movimento reduzido e tira o botão de pausa. A conta é de quadros perdidos, e não a mediana dos intervalos, porque o tempo que o `requestAnimationFrame` entrega anda em degraus do vsync (16,7 ms ou 33,3 ms a 60 Hz): no celular sem GPU medido, a 36 a 40 quadros por segundo, a mediana dava 16,7 ms e a guarda só assentou em 2 de 5 rodadas. Sem aceleração, o raster do canvas roda na linha principal, e um giro a 30 ou 40 quadros por segundo ocupa a linha que o toque e a rolagem precisam (ver "Custo por quadro"). Uma vez decidido, não se mede de novo.
7. **Densidade de pixels limitada a 2.** Acima disso, o canvas fica com o dobro do tamanho em CSS e o navegador amplia.
8. **Ao sair da home, tudo é liberado:** o quadro agendado, os observadores, os ouvintes, as etiquetas e o buffer do canvas (largura e altura zeradas).

### Altura fixa (CLS)

O painel tem altura própria desde o primeiro quadro: no desktop, a da coluna do texto (como hoje, com mínimo de 280 px); até 900 px de largura, 300 px. A réplica só fixa os 300 px abaixo de 640 px; aqui eles valem desde 900 px, que é onde a grade do hero já vira uma coluna e o painel perderia a altura da coluna do texto. O `canvas` e as etiquetas ficam em `position: absolute; inset: 0`, então nada no fluxo da página muda quando o pôster vira movimento, nem quando o botão de pausa aparece (também absoluto).

### Acessibilidade

- **Não é decoração pura.** O globo mostra texto (as etiquetas "Seul · K-pop", "Lagos · Moda nigeriana"...) e ilustra o assunto do manifesto. Pela WCAG 1.1.1 (conteúdo não textual), ele ganha um texto alternativo: o palco tem `role="img"` e um `aria-label` que diz o que o globo mostra. O `canvas` e as etiquetas ficam com `aria-hidden`. São dois nomes: enquanto só o pôster está na tela, "Globo terrestre pontilhado, com polos da cultura pop marcados em cores."; quando o chunk chega (com ou sem movimento), o nome passa a listar os seis fluxos e as cidades de origem, que são o texto das etiquetas. O nome não muda sozinho para quem já está nele: `aria-label` não é região viva, e a troca acontece uma vez, logo depois do `load`.
- **Pausa (WCAG 2.2.2, Pausar, parar, ocultar).** O giro começa sozinho, dura mais de 5 s e divide a tela com o texto. Por isso há um botão de pausa no canto inferior esquerdo do painel, só no modo movimento, como o botão do carrossel de notícias. O nome é fixo ("Pausar a animação do globo") e o estado vai em `aria-pressed`. O alvo tem 32 px (WCAG 2.5.8 pede 24 px) e foco branco sobre o fundo escuro (1.4.11). Fica à esquerda porque à direita moram os botões flutuantes da página (VLibras e, na demo, o selo "Modo demo"), que no celular cobririam o botão e o foco (2.4.11).
- **Movimento reduzido:** sem giro, sem crescimento de arco e sem pulso. O quadro parado mostra a mesma informação.
- **Nada rouba o foco nem a rolagem:** o palco não é focável, tem `pointer-events: none` e não ouve toque, roda nem arrasto.

## Custo por quadro

`quadro.py` (o método das fatias anteriores): build do demo servido por `vite preview`, contexto novo a cada rodada, espera o `load` e mais 6 s (chunk carregado, arcos crescidos), conta os quadros de um laço de `requestAnimationFrame` próprio durante 3 s e divide o `Performance.getMetrics` do CDP pelos quadros. Desktop 1366×768, DPR 1; celular 412×823, DPR 2, CPU 4× mais lenta. Medianas de 5 rodadas. "Sem GPU" é o padrão do Chromium sem janela (raster do canvas em software); "GPU" é a Intel HD 630 da máquina (`--enable-gpu --ignore-gpu-blocklist --use-angle=gl`). O "antes" é a home parada da `develop`.

| Perfil | Antes: tarefas por quadro | Depois, sem a guarda | Depois, com a guarda de quadros perdidos |
| --- | --- | --- | --- |
| Desktop, sem GPU | 0,474 ms | 6,419 ms, 59,7 quadros/s | 5,926 ms, 60,2 quadros/s, girando |
| Celular, sem GPU | 2,117 ms | 27,578 ms, 36,3 quadros/s | assentou em 5 de 5 rodadas: 2,298 ms, 60,2 quadros/s |
| Desktop, GPU | 0,507 ms | 3,287 ms, 60,1 quadros/s | 3,327 ms, 60,3 quadros/s, girando |
| Celular, GPU | 1,891 ms | 8,773 ms, 60,3 quadros/s | 9,027 ms, 60,2 quadros/s, girando |

- O script do globo é de 1,2 a 1,4 ms por quadro no desktop e cerca de 4 ms no celular com CPU 4×. O resto das tarefas é o raster do canvas: com GPU ele sai da linha principal, sem GPU fica nela.
- O caso que pesa é o celular sem GPU: 36 quadros/s, 27,6 ms de tarefas por quadro e uma tarefa longa de 50 a 90 ms a cada poucos quadros. Limitar o giro a 30 quadros/s não resolveria (ele já roda perto disso). A guarda o leva ao quadro parado e devolve a página ao custo de antes.
- Com a guarda da mediana (a primeira versão), o celular sem GPU assentou em 2 de 5 rodadas e a mediana ficou em 37,5 quadros/s e 27,2 ms. Por isso a conta passou a ser de quadros perdidos.
- Na sondagem (`sondagem.py`, primeiros 60 intervalos do `requestAnimationFrame`, 3 rodadas por perfil no build final), o celular sem GPU perdeu 21, 27 e 24 quadros e assentou nas três; o celular com GPU, 4, 4 e 7; o desktop sem GPU, 1, 9 e 5, e os dois seguiram girando. O corte de 15 separa os dois lados, com folga menor no desktop sem GPU numa máquina ocupada: errar ali leva ao quadro parado, que é a saída segura.

## Medição do LCP e do CLS

Método da 6d (`lcp.py`): build do demo servido por `vite preview`, contexto novo do Chromium a cada rodada, celular 412×823 com CPU 4× e rede Slow 4G, desktop 1366×768 sem limitação, pares de 15 rodadas. O "antes" é a `develop` em `e72eb43`. Foram 4 pares por perfil, com antes e depois intercalados, em duas sessões: 60 rodadas de cada lado.

| Perfil | LCP mediano, antes → depois | Faixa, antes → depois | FCP mediano | CLS mediano |
| --- | --- | --- | --- | --- |
| Celular | 3 106 → 3 058 ms | 2 812–3 628 → 2 852–3 604 ms | 1 812 → 1 802 ms | 0,3026 → 0,1956 |
| Desktop | 712 → 706 ms | 552–1 408 → 564–1 192 ms | 542 → 534 ms | 0,2438 → 0,2436 |

- **Sem piora.** O elemento do LCP foi o `h1.home-hero__manifesto` em todas as rodadas. As medianas de pares do mesmo build variaram de 100 a 150 ms. Na primeira sessão (30 rodadas de cada lado), o celular deu 3 068 → 3 156 ms (+88 ms); nas sessões seguintes, o sinal se inverteu.
- **O chunk é pedido depois do `load`** em todas as 60 rodadas de cada perfil: mediana de 1 534 ms depois do `load` no celular (1 327 a 2 596 ms) e de 34 ms no desktop (6 a 516 ms).
- **CLS do celular:** a queda não é uma correção do CLS que já existia (`cls-fontes.py`, 3 rodadas de cada lado). No celular, ele tem duas partes. A maior (0,19) é o texto do hero descendo cerca de 40 px por volta de 3 s, e o painel desce junto, sem mudar de tamanho. Essa parte continua, com ou sem o globo. A outra (0,11) é a seção de notícias saindo da tela. Com o painel de 300 px, a seção já começa abaixo da dobra e o mesmo movimento quase não conta (0,003). Desktop igual.

### Plano B: o que foi verificado

Por causa dos +88 ms da primeira sessão, os dois primeiros passos do plano B foram conferidos antes de concluir:

1. **Nada do movimento no pacote de entrada.** O pacote de entrada só tem o `import("./globeMotion-*.js")` dinâmico; o HTML não cita o chunk.
2. **Pôster adiado.** Duas variantes do componente: o pôster depois da primeira pintura (`requestAnimationFrame` e `setTimeout(0)`) e o pôster no ócio, depois do `load` (o passo 2). No celular, 2 voltas de 15 rodadas por build, intercaladas, as medianas de 30 rodadas foram: antes 3 114 ms, pôster na montagem 2 968 ms, pôster depois da pintura 2 980 ms, pôster no ócio 2 956 ms. Adiar o pôster não muda o LCP. O pôster fica na montagem.

## Plano B

Se a mediana do LCP no celular piorar além da variação entre rodadas, ou se o CLS da home subir, na ordem:

1. confirmar que nada do movimento vazou para o pacote de entrada (algum import estático do chunk);
2. adiar também o pôster para o ócio (o painel fica com o gradiente até lá);
3. deixar só o pôster (sem o chunk de movimento);
4. se ainda piorar, voltar o painel ao logo.

Se o custo por quadro pesar num aparelho real, a guarda de quadros perdidos (decisão 6) já leva o globo ao quadro parado. Limitar o giro a 30 quadros/s, a ideia inicial, não ajudaria: no celular sem GPU medido, o giro já rodava a 36 quadros/s. Se a guarda errar para o lado de girar demais, o passo seguinte é baixar o corte (menos quadros perdidos para assentar) e só então o passo 3.

## Consequências

- Nenhuma dependência nova. A máscara da terra é gerada uma vez a partir dos pontos da réplica (script na pasta do relatório) e vive no código.
- A cena é desenhada à mão: luz, textura ou sombra no futuro pediriam outra decisão. A interface que o componente usa (desenhar, iniciar, parar, mudar de tamanho, liberar) não depende do desenho, e o three.js pode voltar atrás dela se uma fatia futura precisar.
- O desenho de cada quadro roda na CPU. A medição mostra de 3,3 a 5,9 ms de tarefas por quadro no desktop e 9 ms no celular com GPU e CPU 4× mais lenta; o laço para fora da tela, com a aba escondida e na pausa, e assenta parado onde o aparelho não aguenta.
- A guarda é uma heurística de uma janela só: um aparelho de 120 Hz que só entregue 60 quadros/s não assenta (intervalos de 16,7 ms), e um modo de economia de energia a 30 quadros/s assenta, o que também é o desejado.

## Testes exigidos (§6)

- Unitário: `afterLoadAndIdle` (espera o `load` e o ócio, cancela); escolha do modo (economia de dados, movimento reduzido, movimento); carregador de uma promessa só, que tenta de novo depois de falhar; projeção e máscara da terra; o giro assenta com quadros de 33 ms e com o tempo em degraus do vsync (um quadro perdido em três), e segue com quadros de 16 ms e com soluços raros (seis quadros de 200 ms em 60).
- Integração (`HeroGlobe` e a home): palco com `role="img"` e nome, nada focável no palco; o chunk não é pedido antes do `load` e do ócio; economia de dados nunca pede o chunk; movimento reduzido desenha um quadro parado, sem laço e sem botão; chunk que falha deixa o pôster; o laço para fora da tela, com a aba escondida e na pausa, e volta depois; quando o giro assenta, o botão de pausa sai; desmontar libera tudo.
- Acessibilidade: axe na home com o globo; nome do botão de pausa fixo com `aria-pressed`.
- Performance: LCP e CLS antes e depois, custo por quadro do globo, delta do pacote de entrada; no Chromium, a 1366 e a 390, o chunk pedido só depois do `load`, sem WebGL, com economia de dados, com movimento reduzido, pausa fora da tela e com a aba escondida, sem vazamento depois de sair e voltar à home.
