# ADR-050: GSAP como camada de movimento da réplica animada

- **Status:** Aceita (Fatia 6a, botões; Fatia 6b, entradas).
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
- cards e listas com Flip (6c);
- entradas na rolagem (6d).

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
     | Flip (6c) | 25 596 B | **9 719 B** |
     | ScrollTrigger (6d) | 44 683 B | **18 034 B** |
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

O elemento do LCP é o `h1.home-hero__manifesto` nas duas medições.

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
