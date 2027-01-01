# ADR-060: a data original fica, e a matéria avisa que mudou

- **Status:** Proposta. Passa a aceita no merge do PR desta correção.
- **Data:** 2027-01-01
- **Tags:** backend, frontend, editorial, banco de dados
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (`apps/articles`) e a página da matéria (`src/pages/Article.tsx`)
- **Origem:** pergunta aberta da fatia 8a em `docs/planning/2026-12-08-front-ultimas-definicoes.md`, respondida em 01/01.
- **Relação com a ADR-059:** muda uma consequência dela. Matéria republicada não volta mais ao resumo semanal.

## Contexto

Despublicar uma matéria e publicar de novo pela API renovava `published_at`. Com isso, a matéria perdia a data original, voltava ao topo do site e entrava outra vez no resumo semanal. Pelo admin do Django a data não mudava, então os dois caminhos davam resultados diferentes. E o leitor não tinha como saber que um texto foi alterado depois de publicado.

## Decisão

1. `published_at` é a data da **primeira** publicação e não muda mais. Ela ordena o site e escolhe as matérias do resumo.
2. Duas colunas opcionais guardam a última mudança: `republished_at` e `edited_at`.
3. Ao lado da data original, a página mostra só a frase: "Publicada novamente" ou "Editada". Sem a data da mudança, a pedido do Gabriel. Se houver as duas, vale a mais recente.
4. **Editada** quer dizer: mudou título, resumo, texto, capa ou legenda com a matéria no ar. Destaque, editoria e situação não contam.
5. Mudança feita com a matéria fora do ar não conta como edição. Ao voltar, ela aparece como "Publicada novamente".
6. A regra fica num lugar só, `apps/articles/publication.py`, usada pela API e pelo admin.

## Opções recusadas

- **Usar `updated_at`.** Ele muda em qualquer gravação, até ao trocar o destaque, e acusaria edição onde não houve.
- **Uma coluna só com o tipo da mudança.** Bastaria para a frase, mas perderia quando a mudança aconteceu. Esse dado não se recupera depois, e a coluna custa o mesmo.
- **Histórico de versões.** Já está planejado para o Editor de publicação (P11). Este aviso não depende dele.

## Consequências

- O aviso sai na página da matéria. Listas, cartões e busca continuam só com a data original.
- A API de detalhe ganha `republished_at` e `edited_at`. A de lista não muda.
- Corrigir uma vírgula também marca "Editada". Para tirar a marca, apague a data no admin do Django.
- Matérias alteradas antes desta versão não ganham aviso, porque o banco não guardou essa informação.
- **Limite:** um rascunho com data passada posta à mão no admin conta como já publicado, e sai como "Publicada novamente". O banco não guarda se ele esteve no ar. Com data futura isso não acontece.
- Banco: duas colunas opcionais, migration `articles/0005_republished_and_edited_dates`, versão v1.3.0 do modelo de dados.

## Como voltar atrás

Reverter o PR. A migration só acrescenta colunas, então o código anterior funciona com ela aplicada.

## Testes exigidos (§6)

- `apps/articles/tests/test_views.py`, seção "Datas da matéria", e `test_admin.py`: primeira publicação, republicação, edição de cada campo, reenvio sem mudança, destaque e editoria, rascunho, rascunho agendado, marca apagada à mão.
- `apps/newsletter/tests/test_digest.py`: matéria republicada não volta ao resumo.
- `src/pages/__tests__/Article.dates.test.tsx`: sem aviso, com cada um, e com os dois.
- `src/mocks/demo/__tests__/demoApi.test.ts`: a demo segue a mesma regra.
