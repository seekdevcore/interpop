# ADR-061: a sintaxe do corpo da matéria e o que é preciso para publicar

- **Status:** Aceita em 01/01/2027, no merge do PR #107 (fatia 12a).
- **Data:** 2027-01-01
- **Tags:** backend, frontend, editorial, segurança
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (`apps/articles`), a página da matéria e a prévia do editor
- **Origem:** decisões P4, P5 e P6 de `docs/planning/2026-12-08-front-ultimas-definicoes.md`, fatia 12a.
- **Relação com a ADR-014:** muda parte dela. O corpo continua texto puro na mesma coluna, mas passa a aceitar negrito, itálico, link e vídeo, que a ADR-014 deixava para quando o corpo virasse JSON.
- **Relação com a ADR-060:** nenhuma regra de data muda. A comparação de textos é a mesma, agora compartilhada.

## Contexto

O corpo entendia só `## ` e `> `. Toda citação saía assinada com o nome do autor da matéria, mesmo quando a fala era de outra pessoa. Não havia negrito, link nem vídeo.

O servidor recusava rascunho incompleto, e por isso o editor sempre publicava. E nada conferia o texto: um erro de digitação ia direto para o leitor.

## Decisão

### A sintaxe

| Comando                                         | O que faz                                         |
| ----------------------------------------------- | ------------------------------------------------- |
| `\section{…}`, `\subsection{…}`                 | Títulos, sozinhos entre linhas em branco          |
| `\textbf{…}`, `\textit{…}`                      | Negrito e itálico                                 |
| `\begin{quote}…\end{quote}`                     | Citação sem assinatura                            |
| `\begin{quote}[Autoria]…\end{quote}`            | Citação assinada por quem falou                   |
| `\tag{slug}{texto}`                             | Link para `/noticias?categoria=<slug>`            |
| `\artigo{slug}{texto}`                          | Link para `/noticia/<slug>`                       |
| `\href{url}{texto}`                             | Link externo, só `https://` ou `http://`          |
| `\begin{video}\url{…}\caption{…}\end{video}`    | Vídeo do YouTube ou do Vimeo; a legenda é opcional |

1. Linha em branco separa parágrafos. Barra sem letra depois e chave solta são texto comum.
2. É erro: comando ou bloco desconhecido, chave ou bloco sem fechar, campo vazio, `\href` com outro começo, `\url` de outro site, `\file`, e `\artigo` para matéria que não está no ar.
3. Também é erro um link dentro de outro, porque a página não aceita, e mais de 5 comandos um dentro do outro, para um texto malicioso não derrubar o servidor nem a página.
4. `figure` e `\image` só entram com a biblioteca de fotos (fatia 15). Até lá são comandos desconhecidos.
5. O markdown leve sai. `## ` e `> ` viram texto comum.

### Dois parsers, um arquivo de casos

6. O site precisa desenhar e o servidor precisa validar, então há um parser em cada lado: `src/utils/articleBody.ts` e `backend/apps/articles/body_syntax.py`.
7. O que impede que divirjam é `src/utils/__tests__/articleBodyCases.json`, com o texto e os erros esperados de cada caso. O vitest e o pytest leem o mesmo arquivo. Comando ou mensagem nova entra nele primeiro; se um lado não acompanhar, o CI dele falha.
8. Os casos comparam a linha e a mensagem, não a posição, porque JavaScript e Python contam emoji de formas diferentes. Pelo mesmo motivo, os espaços são listados por extenso nos dois lados.
9. Os dois percorrem o texto uma vez só. O tempo cresce com o tamanho do corpo, não com a malícia dele.

### Segurança

10. A saída é sempre texto do React, nunca `dangerouslySetInnerHTML`. `\href` abre com `rel="noopener noreferrer"`.
11. O endereço do player é montado a partir do código do vídeo, nunca do texto digitado. O vídeo só carrega depois do clique, com `youtube-nocookie.com` no YouTube e `dnt=1` no Vimeo.

### Rascunho e publicação

12. A regra fica num lugar só, `apps/articles/validation.py`, usada pela API e pelo admin do Django.
13. Rascunho exige só o título, de onde sai o endereço. Ele é salvo mesmo com erro de sintaxe.
14. Publicar exige título, resumo, corpo sem erro, categoria, capa e legenda. Vale o estado final da matéria: um PATCH só com a situação confere também o que já estava gravado.
15. Numa matéria no ar, o corpo só é conferido de novo se mudou. Senão, um `\artigo` para matéria apagada impediria até corrigir o título.
16. Título até 120 e resumo até 240 caracteres. O limite fica na validação, não na coluna.
17. Com erro, a resposta é 400, com a lista por campo: `{"body": ["Linha 12: falta fechar a chave de \\textbf{"]}`. A lista do corpo para em 50 e diz quantos faltam.

## Opções recusadas

- **Ampliar o markdown leve.** Era a recomendação inicial. O Gabriel decidiu pela sintaxe do protótipo em 08/12.
- **Um parser só, no servidor, com a prévia pedindo o resultado a ele.** A prévia dependeria da rede a cada tecla, e a demo não tem servidor.
- **Corpo em JSON, com blocos (ADR-014).** Pede migration e um editor de blocos. Continua possível: os blocos que o parser devolve são um ponto de partida.
- **Limites na coluna.** Pediria migration e versão nova do banco, sem ganho para quem escreve.
- **Comando para converter as matérias antigas.** Estava no plano, mas não há o que converter: o site não está no ar e o banco local não tem matérias. Os textos da demo foram convertidos à mão.

## Consequências

- A API aceita rascunho só com título. Quem chamava `POST /articles/` sem capa recebia 400 e agora cria um rascunho.
- **Limite:** se a matéria citada em `\artigo` sair do ar, o link passa a dar "não encontrada", e ninguém é avisado. O erro só aparece quando alguém mudar o corpo.
- **Limite:** `\tag` com uma categoria que não existe não é erro. O link abre a página de Notícias com esse filtro.
- Apagar uma categoria deixa as matérias dela sem categoria. Elas continuam no ar, mas a próxima gravação vai pedir uma.
- A citação não ganha mais aspas automáticas. Quem escreve decide.
- O índice da busca copia o corpo inteiro e passa a guardar os comandos. A busca está desligada por padrão; o conserto pede migration e está anotado na seção B do plano.
- A demo tem uma terceira cópia das regras de publicação, em `src/mocks/demo/articleRules.ts`, conferida por testes próprios. O parser ela usa do site.
- Banco: sem migration e sem versão nova.
- Hospedagem: `https://player.vimeo.com` entra no `frame-src` da CSP (`docs/planning/HOSTING-DEPLOY-PLAN.md`).
- Privacidade: a Política passa a citar os vídeos nas matérias e o Vimeo, que grava cookies de segurança mesmo com `dnt=1`.

## Como voltar atrás

Reverter o PR. Nada muda no banco. As matérias escritas com os comandos passam a mostrá-los como texto.

## Testes exigidos (§6)

- `backend/apps/articles/tests/test_body_syntax.py` e `src/utils/__tests__/articleBody.test.ts`: os casos compartilhados, e textos hostis de centenas de milhares de caracteres.
- `backend/apps/articles/tests/test_publish_rules.py`: rascunho, publicação, PATCH de situação, limites, `\artigo` quebrado e a lista de erros.
- `backend/apps/articles/tests/test_admin.py`: as mesmas regras no admin do Django.
- `src/components/article/__tests__/ArticleBody.test.tsx`: cada comando desenhado, o trecho com erro na prévia e o vídeo só depois do clique.
- `src/utils/__tests__/readingTime.test.ts`: conta só o texto que o leitor vê.
- `src/mocks/demo/__tests__/demoApi.test.ts`: a demo segue as mesmas regras.
