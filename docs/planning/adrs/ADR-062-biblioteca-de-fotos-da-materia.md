# ADR-062: a biblioteca de fotos da matéria

- **Status:** Aceita no merge do PR #109. A parte "A capa" foi acrescentada depois, no mesmo dia.
- **Data:** 2027-01-01
- **Tags:** backend, frontend, banco, editorial, segurança, LGPD
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (`apps/articles`, `apps/images.py`), o editor e a página da matéria
- **Origem:** decisão P6 de `docs/planning/2026-12-08-front-ultimas-definicoes.md`, fatia 15.
- **Relação com a ADR-061:** completa o item 4 dela. `figure` e `\image` passam a ser comandos válidos.

## Contexto

A matéria só tinha a capa. Foto no meio do texto não existia, e o protótipo aprovado tem uma "Biblioteca de mídia" em Metadados, com os arquivos que o texto pode citar.

A P6 já definiu o alcance: fotos sim, até 5 por matéria, em JPEG, PNG ou WebP, com limite de tamanho e regravadas pelo servidor. Vídeo só do YouTube ou do Vimeo, por endereço. Vídeo enviado ao servidor não.

## Decisão

### A sintaxe

1. Entra um bloco novo:

   ```
   \begin{figure}
   \image{palco-seul.jpg}
   \caption{O palco em Seul. Foto: Agência}
   \end{figure}
   ```

2. `\image` recebe o nome do arquivo, como ele aparece na Biblioteca. Nome que não está lá é erro, com a linha.
3. **A legenda é obrigatória.** Ela é também o texto alternativo da foto. Sem ela, quem usa leitor de tela não saberia o que a foto mostra. No protótipo a legenda era opcional.
4. Os casos novos entram no `articleBodyCases.json`, lido pelos dois parsers (ADR-061, item 7).

### A foto

5. Até 5 fotos por matéria, sem contar a capa. Cada arquivo tem até 10 MB e 50 megapixels.
6. O servidor regrava toda foto com `apps/images.py`, o mesmo código da foto de perfil: aplica a rotação, reduz o lado maior a 1600 px e salva em WebP, sem EXIF nem XMP. Somem o GPS, o aparelho e o autor da câmera.
7. O arquivo no disco tem nome aleatório. O nome original fica só no banco, porque é ele que o texto cita.
8. O nome é único na matéria e aceita até 100 letras, números, espaços, pontos, hífens, sublinhados e parênteses. Chave e barra quebrariam o comando.

### O envio

9. As fotos vão no mesmo envio que salva a matéria, em `new_photos` e `removed_photos`, e entram na mesma transação. Não há endereço próprio para foto.
10. O corpo é conferido contra a Biblioteca como ela vai ficar depois de salvar. Tirar uma foto que o texto ainda cita é erro em matéria no ar.
11. Quando a foto sai da matéria, ou a matéria é apagada, o arquivo sai do disco depois do commit.
12. Foto recusada responde 400 na chave `photos`, com um aviso por arquivo. Nada é gravado.

### O banco

13. Tabela nova `article_photos`: matéria (apaga junto), nome, caminho, largura, altura e data. A largura e a altura reservam o espaço da foto na página, para o texto não pular. A ligação com a matéria não tem índice próprio: o do nome único já começa por ela.

### A capa

14. A capa passa pelo mesmo `apps/images.py`, na API e no admin: JPG, PNG ou WebP de até 10 MB, sem os dados da câmera, com o lado maior reduzido a 1920 px. GIF deixa de ser aceito.
15. Ela sai em JPEG, e não em WebP como as fotos do texto. A capa também vai no e-mail da newsletter, e o Outlook para Windows não mostra WebP. O que era transparente fica branco.
16. O JPG de celular que traz uma segunda imagem dentro (MPO) é aceito, e fica só a principal. Vale também para as fotos do texto e para a foto de perfil.

## Opções recusadas

- **Enviar cada foto assim que é escolhida.** Deixaria fotos sem matéria no disco, e pediria uma rotina de limpeza e um endereço a mais para proteger.
- **Uma biblioteca comum a todas as matérias.** Permitiria reaproveitar fotos, mas pede busca, dono e regra para apagar foto em uso. A P6 fala em fotos por matéria.
- **Aba de vídeos, como no protótipo.** A P6 não aceita vídeo enviado. Ele entra por endereço, no menu "Mais comandos".
- **Guardar a foto original.** Ocuparia mais disco e manteria os dados da câmera.
- **Citar a foto por número.** Seria curto, mas o número mudaria ao tirar uma foto, e o texto passaria a mostrar outra.

## Consequências

- **Hospedagem, antes do deploy** (`docs/planning/HOSTING-DEPLOY-PLAN.md`): o Nginx precisa aceitar 65 MB em `/api/v1/articles/`. Com o limite geral de 10 MB, ele recusaria a matéria antes do Django. E o `img-src` da CSP precisa de `blob:`; sem ele, a miniatura e a prévia ficam vazias.
- Regravar leva cerca de 1 segundo por foto de 50 MP na máquina de desenvolvimento. Cinco fotos desse tamanho cabem nos 30 segundos do Nginx, mas a KVM 1 é mais lenta e isso não foi medido nela.
- **Limite:** a cópia que o navegador guarda enquanto se escreve não inclui as fotos. Ao recuperar o texto, a tela avisa quais é preciso escolher de novo.
- **Limite:** duas gravações simultâneas da mesma matéria podem passar de 5 fotos. Só quem edita a matéria chega lá, e o pior caso são algumas fotos a mais.
- **Limite:** as capas gravadas antes desta regra continuam como vieram.
- **Limite:** some também o crédito gravado dentro do arquivo. O crédito que o leitor vê é a legenda, obrigatória para publicar.
- **Limite:** foto em CMYK (de impressão) é convertida para RGB sem o perfil de cor, e as cores podem mudar um pouco.
- Privacidade: a Política passa a contar o que o navegador guarda enquanto se escreve.
- Banco: versão nova do modelo, v1.4.0 (acréscimo compatível). A versão planejada, que tinha esse número, passa a v1.5.0.

## Como voltar atrás

Reverter o PR e desfazer a migration `articles.0006`. Isso apaga a tabela, mas não os arquivos em `media/photos/`. As matérias que usam `figure` passam a mostrar o comando como texto.

## Testes exigidos (§6)

- `backend/apps/articles/tests/`: limite de 5, formatos, arquivo falso, tamanho, nome repetido, EXIF removido, foto citada que saiu, arquivo apagado do disco depois do commit e mantido se a transação falhar.
- `test_body_syntax.py` e `articleBody.test.ts`: os casos compartilhados de `figure`.
- `src/pages/CreatePost/__tests__/Photos.test.tsx`: escolher, recusar, inserir no texto, remover e o que vai no envio.
- `ArticleBody.test.tsx`: a foto com legenda, texto alternativo e tamanho reservado.
- `demoApi.test.ts`: a demo segue as mesmas regras.
