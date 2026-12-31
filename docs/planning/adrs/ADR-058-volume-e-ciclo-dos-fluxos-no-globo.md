# ADR-058: volume e um fluxo por vez no globo do hero

- **Status:** Proposta. Passa a aceita no merge do PR da fatia 7.
- **Data:** 2026-12-31
- **Tags:** frontend, performance, a11y, ui-ux
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Frontend (`src/components/home/HeroGlobe.*`, `src/components/home/globe/` e os tokens `--clr-globe-*`)
- **Origem:** `docs/planning/2026-12-08-front-ultimas-definicoes.md`, fatia 7, decisão F8. Prévia aprovada em 08/12.
- **Relação com a ADR-051:** complementa. Continuam valendo o canvas 2D sem biblioteca, o pôster no pacote de entrada, o movimento só depois do `load` e no ócio, os três modos, a pausa, o limite de 2 pontos de tela por px, a altura fixa do painel e a guarda de aparelho lento. Mudam o desenho da esfera e dos pontos, o que o globo mostra a cada momento e o quadro parado.
- **Relação com a ADR-057:** as cores da esfera e da etiqueta são tokens `--clr-globe-*`. As cores que não mudam com o tema (fluxos, pontos, luz e halo) ficam em `globe/geo.ts`, que é a exceção prevista em `colorTokens.test.ts`.

## Contexto

O globo da ADR-051 mostrava os seis fluxos juntos: 16 arcos altos, que podiam ser cortados na borda do painel, e todas as etiquetas ao mesmo tempo. A esfera era um disco da cor do fundo, sem luz, e o lado de trás sumia.

A decisão F8 pede profundidade e etiquetas mais limpas. A ADR-051 dizia que luz, textura ou sombra pediriam outra decisão. É esta.

## Opções consideradas

1. **three.js, com luz de verdade.** Os números da ADR-051 continuam valendo: cerca de 134 kB gzip e 400 ms de tarefas longas na partida. A luz daqui é fixa, então não precisa de shader.
2. **Canvas 2D com os degradês refeitos a cada quadro**, como na prévia.
3. **Canvas 2D com os degradês prontos em duas camadas fora da tela** (adotada). A luz não gira com o globo, então a esfera iluminada é sempre a mesma imagem.

## Decisão

### 1. A esfera tem volume, em duas camadas prontas

- **Por baixo dos pontos:** o halo e o corpo, com o miolo claro do lado da luz (de cima à esquerda).
- **Por cima dos pontos:** a sombra da borda, um brilho suave e o contorno.
- As camadas são refeitas só quando o painel muda de tamanho ou o tema troca. Cada quadro copia as duas com `drawImage`.
- **Pontos redondos**, em sete faixas de luz e três tamanhos. Cada ponto é um traço de 0,01 px com ponta redonda, e não um círculo (`arc`). O desenho é o mesmo e o script custa menos da metade. Cada grupo de mesma luz e tamanho é um `beginPath` com um `stroke`.
- **Lado de trás:** pontos de 0,6 px a 12% de opacidade. A faixa rente à borda fica vazia, porque ali eles se amontoariam num anel.
- **Folga para o halo e os arcos:** o globo ocupa 76% da altura do painel largo (antes, 82%) e 82% da largura do estreito (antes, 86%).
- O pôster usa a mesma base. Quando o movimento chega, entram os arcos e a etiqueta; a esfera não muda.
- **O pôster é desenhado uma vez só.** O `ResizeObserver` avisa assim que é ligado, mesmo sem mudança de tamanho, e antes isso refazia o pôster inteiro durante a primeira pintura da Home. Agora o painel só é redesenhado se a largura, a altura ou a densidade da tela mudarem.

### 2. Um fluxo por vez

Os arcos do fluxo crescem a partir da cidade de origem, ficam e somem. Só então entra o próximo.

| Fase | Duração |
|---|---|
| Crescimento de cada arco, com 0,22 s entre um e outro | 1,25 s |
| Permanência, com todos completos | 1,9 s |
| Saída, arcos e etiqueta juntos | 0,7 s |

Um fluxo tem de 2 a 4 arcos, então o ciclo dura de 4,1 a 4,5 s. O plano falava em "2 ou 3 arcos por vez"; vale a prévia, com o fluxo inteiro.

Os arcos sobem de 2% a 16% do raio, em proporção à distância. O trecho que passa atrás do globo não é desenhado.

### 3. O próximo fluxo é o que está há mais tempo sem aparecer

Antes de cada ciclo, o código calcula como cada fluxo ficaria, já contando o giro. Serve o fluxo que tem:

- a etiqueta legível até o fim da permanência; e
- pelo menos 60% dos arcos à vista.

Entre os que servem, entra o que está há mais tempo sem aparecer. Se nenhum servir, entra o melhor deles, mesmo repetido. Isso acontece por cerca de 24° do giro, quando o Pacífico está de frente.

**Diferença para a prévia.** A regra de lá escolhia pela posição no começo do ciclo. Na simulação, a etiqueta sumia ou ficava fraca em 34 de 74 ciclos. Com a regra nova, em cerca de 5 de 75.

O globo começa a 24°, e não a 30°, para que os seis fluxos apareçam nos primeiros 35 s. A 30°, levava 51 s.

### 4. Uma etiqueta, a do fluxo ativo

- `0.7rem`, sem `backdrop-filter`, com fundo próprio e sombra (`--shadow-globe-label`).
- Fica inteira até perto da borda do globo e some ali, junto com a cidade.
- Fica sempre dentro do painel, a 8 px da borda.
- O texto tem pelo menos 4,5:1 contra o fundo dela, mesmo sobre a parte mais clara da esfera. `themeContrast.test.ts` cobra isso nos dois temas.

### 5. O quadro parado mostra um fluxo completo

Vale para o movimento reduzido e para o aparelho que não aguenta o giro. O quadro mostra um fluxo completo ("Lagos · Moda nigeriana"), com a etiqueta dele, e as seis cidades de origem.

O `aria-label` continua descrevendo os seis fluxos, porque é o que o ciclo inteiro mostra. No quadro parado, quem usa leitor de tela recebe mais do que a imagem mostra, e não menos.

### 6. Tema escuro com a mesma esfera

O tema escuro usa a mesma esfera do claro. Só a sombra muda: ela acompanha o fundo do painel (`--clr-globe-sphere-shade` aponta para `--clr-globe-bg`). O fundo da etiqueta passou de 78% para 84% de opacidade.

## Custo por quadro

Tempo de tarefas por quadro na thread principal, com os scripts do report `2026-12-01_05-00-08`. Mediana de três rodadas, antes e depois intercalados.

| Situação | `develop` | Fatia 7 | Gira? |
|---|---|---|---|
| Desktop, com GPU | 3,52 ms | 2,23 ms (duas rodadas) | sim; na terceira, assentou |
| Desktop, sem GPU | 6,41 ms | 8,85 ms | sim, 60 quadros por segundo |
| Celular, com GPU | 7,04 ms | 6,45 ms | sim, 60 quadros por segundo |
| Celular, sem GPU | assentou em 2 de 3 | assentou em 3 de 3 | não |

O celular é simulado: 412 px, 2 pontos de tela por px e CPU 4 vezes mais lenta.

**Por que os pontos são traços.** Com um círculo por ponto, o celular com GPU gastava 11,82 ms por quadro e assentou em 3 de 11 rodadas. Com o traço de ponta redonda, assentou em nenhuma de 7. Não foi preciso usar os quadrados.

**Guarda de aparelho lento, no desktop com GPU.** Ela para o globo com 15 ou mais quadros lentos nos 60 primeiros.

| Máquina | Pares | `develop` | Fatia 7 |
|---|---|---|---|
| Livre | 4 | 0 a 1 lento; gira em 4 de 4 | 0 a 3 lentos; gira em 4 de 4 |
| Com os 8 núcleos ocupados | 2 | 3 lentos; gira em 2 de 2 | 19 e 21 lentos; assenta em 2 de 2 |

Com o processador todo ocupado por outro programa, o globo novo assenta e o anterior não. A rodada do desktop que assentou deve ter o mesmo motivo, mas nela a carga durante a sondagem não foi registrada. A segunda situação tem só dois pares, porque a medição foi encerrada antes do fim.

## Medição do LCP e do CLS

| Largura | Medida | `develop` | Fatia 7 |
|---|---|---|---|
| 390 px, CPU 4x mais lenta e rede lenta (6 cargas) | LCP | 2.982 ms | 2.972 ms |
| 1440 px, sem limitação (12 pares) | LCP | 1.068 ms | 1.114 ms |
| 1440 px, sem limitação (12 pares) | FCP | 460 ms | 512 ms |

- **390 px:** empate. O maior elemento continua sendo o `h1` do manifesto.
- **1440 px:** cerca de 40 ms mais lento (mediana da diferença par a par; mais lento em 9 dos 12 pares). O maior elemento é a imagem de capa da matéria, nas duas versões. Fica bem abaixo do limite de 2,5 s, mas a causa não foi isolada.
- **CLS:** igual nas duas versões, até 0,014 a 390 px e 0,28 a 1440 px. O de 1440 px já existia e está na seção B do plano.
- O globo não é o maior elemento em nenhuma das duas larguras.

## Peso

| Arquivo | Antes | Depois |
|---|---|---|
| Chunk `globeMotion` | 2,76 kB (1,47 kB gzip) | 3,64 kB (1,96 kB gzip) |
| JS de entrada | 494,58 kB (159,70 kB gzip) | 496,79 kB (160,68 kB gzip) |
| CSS de entrada | 100,02 kB (17,67 kB gzip) | 100,36 kB (17,78 kB gzip) |

## Plano B

Na ordem, se um aparelho real mostrar que o globo pesa:

1. tirar os pontos do lado de trás (a chamada de `dots` com `BACK`);
2. baixar o corte da guarda, para assentar com menos quadros perdidos;
3. deixar só o pôster, como na ADR-051.

## Consequências

- Nenhuma dependência nova.
- Quem olha por poucos segundos vê um ou dois fluxos, e não os seis. Em troca, cada um dá para ler.
- As duas camadas guardam uma cópia da área do globo cada uma. Ao sair da Home, elas são zeradas junto com o canvas.
- Com o processador todo ocupado por outro programa, o globo pode assentar no quadro parado, mesmo em desktop com GPU. O anterior continuava girando.
- O LCP a 1440 px fica cerca de 40 ms maior.
- Cidade ou fluxo novo exige rodar de novo o teste do primeiro meio minuto, porque a escolha depende da posição das cidades.

## Testes exigidos (§6)

- **Ciclo (`flowCycle.test.ts`):** duração por número de arcos; instante do quadro parado; etiqueta por posição; escolha do próximo fluxo, inclusive quando nenhum serve.
- **Geometria (`geo.test.ts`):** posição inicial, faixas de luz e cores.
- **Pontos (`base.test.ts`):** nenhum círculo por ponto; traço curtíssimo de ponta redonda; três tamanhos na frente e o menor atrás.
- **Movimento (`globeMotion.test.ts`):** uma etiqueta por vez; os seis fluxos em 35 s; arcos que crescem, ficam e somem; trecho de trás não desenhado; quadro parado com um fluxo completo; guarda de aparelho lento.
- **Componente (`HeroGlobe.test.tsx`):** nome acessível, pausa, três modos, troca de tema, um pôster só na entrada e liberação ao sair.
- **Cores:** `themeContrast.test.ts` e `colorTokens.test.ts`, nos dois temas.
