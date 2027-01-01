# ADR-052: aprovações editoriais (proposta de alteração e pedido de destaque)

- **Status:** Proposta. Passa a aceita no merge do PR da fatia 13a.
- **Data:** 2027-01-01
- **Tags:** backend, banco, autorização, editorial, auditoria, LGPD
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (`apps/articles`, `apps/users`), nesta fatia. As telas são a 13b.
- **Origem:** decisões P4 e P11 de `docs/planning/2026-12-08-front-ultimas-definicoes.md`.
- **Relação com outras:** usa as permissões da ADR-054, as datas da ADR-060, a validação da ADR-061 e a Biblioteca da ADR-062.

## Contexto

Hoje o editor recebe 403 na matéria de outra pessoa e não tem como sugerir uma correção. Ao mesmo tempo, ele marca "Destacar na home" sem pedir a ninguém. Como só existe um destaque, a marca tira do topo a matéria de outro.

A P11 e a P4 resolvem os dois casos do mesmo jeito: o editor pede, e quem tem a permissão decide. A matéria também ganha um histórico.

Um terceiro problema já existe e piora com as aprovações. O servidor grava o que a tela mandar, sem conferir se a matéria mudou desde que foi aberta. Se alguém aprovar uma proposta enquanto o autor está com o editor aberto, o próximo "Salvar" dele tira do ar o texto aprovado, sem aviso.

## Decisão

### Quem pode o quê

1. Permissão nova, `articles.review`, "Aprovar alterações e destaques". Nasce ligada para admin e dev, pode ser dada ao editor e fica travada para o leitor.

   | Ação | Quem pode |
   | --- | --- |
   | Propor alteração | Quem tem `articles.create` e não pode editar aquela matéria direto |
   | Pedir e cancelar destaque | O autor da matéria, com `articles.manage_own` e sem `articles.review` |
   | Aprovar e recusar | `articles.review` |
   | Marcar e tirar o destaque direto | `articles.review`, em matéria de qualquer pessoa |
   | Ler histórico, propostas e pedidos | `articles.create`, `articles.edit_others` ou `articles.review`; quem só tem `articles.manage_own` lê os das próprias matérias |

   Quem decide precisa ver o que decide. Por isso `articles.review` também abre os rascunhos da equipe e o resumo das publicações (`article-summary/`), mesmo sem `articles.create`.

2. Ninguém decide a própria proposta.
3. A permissão e a situação da conta de quem decide são lidas de novo no banco, dentro da transação da decisão.
4. Visitante, leitor e conta suspensa recebem 404 em todos os endereços novos, exista ou não a matéria. Quem é da equipe e não pode fazer aquela ação recebe 403.
5. `is_featured` é só leitura para quem não tem `articles.review`. O valor enviado é ignorado, a matéria fica com a marca que tinha, e a resposta traz o valor real.
6. Matéria que sai do ar perde o destaque. Hoje ela guarda a marca, e o editor poderia tirar do ar e republicar uma matéria que já foi destaque para tomar o lugar de outra sem pedir.

### O número da versão

7. `articles.version` começa em 1 e sobe a cada gravação que muda título, resumo, corpo, categoria, legenda, capa, fotos ou situação. Destaque e número de leituras não contam.
8. Toda gravação trava a linha da matéria e compara o número dentro da transação. Se a matéria mudou desde que foi lida, a resposta é 409 e nada é gravado.
9. O detalhe da matéria passa a trazer `version`, e o editor do site a devolve ao salvar. Assim, o autor com a tela aberta desde antes da aprovação recebe um aviso em vez de apagar o texto aprovado. Na API o campo é opcional: sem ele, vale só a comparação do item 8.

### O histórico

10. `article_versions` guarda o histórico e as propostas. Cada linha tem título, resumo, corpo, categoria e legenda inteiros, a versão em que se baseou, quem escreveu e a situação: `applied`, `pending`, `approved`, `rejected` ou `outdated`.
11. Grava uma linha `applied`:
    - a publicação e a republicação;
    - a edição direta de matéria no ar que muda um desses cinco campos, no site ou no admin do Django.
12. Rascunho, destaque e gravação sem mudança não criam linha.
13. A proposta aprovada já é a linha do histórico. Não se grava outra.
14. A matéria que já existe fica na versão 1, sem histórico.

### A proposta

15. Só para matéria no ar, com uma pendente por matéria. Quem envia manda a versão que abriu; se ela já não for a atual, recebe 409. Proposta igual ao que está no ar é recusada.
16. Passa pela mesma validação da publicação ao enviar e de novo ao aprovar. Foto fora da Biblioteca e `\artigo` que não existe são erro nos dois momentos.
17. Não aceita foto nova nem troca de capa. Isso fica com quem edita direto.
18. Qualquer gravação que suba a versão da matéria marca a proposta pendente como `outdated`, na mesma transação. Vale também para troca de capa, de foto e para tirar do ar.
19. Aprovar grava os cinco campos pela `publication_fields`, sobe a versão e fecha a proposta, tudo numa transação. O aviso de matéria editada aparece pelas regras da ADR-060: mudar só a categoria não o mostra.
20. Recusar exige motivo, de até 300 caracteres.

### O pedido de destaque

21. Só para matéria no ar que ainda não é o destaque, com um pendente por matéria. Quem pediu pode cancelar.
22. Aprovar marca o destaque e fecha o pedido numa transação. É barrado se a matéria saiu do ar.
23. A troca de destaque acontece uma por vez no site inteiro, com uma trava do PostgreSQL. Sem ela, aprovar duas matérias diferentes no mesmo instante deixaria dois destaques.
24. Recusar aceita motivo opcional, de até 300 caracteres.
25. O pedido vence 7 dias depois de criado. O vencimento é calculado na leitura: o vencido some da fila e não pode ser decidido. Ao chegar um pedido novo, o antigo é gravado como `expired` na mesma transação.
26. Se alguém com `articles.review` marca o destaque direto numa matéria com pedido pendente, o pedido fica aprovado por essa pessoa.
27. "Publicar e pedir destaque" são duas chamadas da tela. Se a segunda falhar, a matéria continua no ar e a tela oferece pedir de novo.

### Os endereços

Todos sob `/api/v1/`.

| Endereço | O que faz |
| --- | --- |
| `POST articles/<slug>/proposals/` | Envia a proposta |
| `GET articles/<slug>/history/` | Versões, propostas e pedidos da matéria, sem os textos |
| `GET article-versions/<id>/` | Os textos de uma versão: antes e depois |
| `POST article-versions/<id>/approve/` e `.../reject/` | Decide a proposta |
| `POST` e `DELETE articles/<slug>/feature-request/` | Pede e cancela o destaque |
| `POST feature-requests/<id>/approve/` e `.../reject/` | Decide o pedido |

28. A fila é a própria lista de matérias, com o filtro `?awaiting=true`. Para a equipe, cada matéria traz `awaiting`, com `proposal`, `feature_request`, os dois ou nenhum. Para os demais, o campo não vem e o filtro não tem efeito.
29. `article-summary/` ganha `awaiting`, só para quem tem `articles.review`. Conta matérias, como a lista: uma matéria com proposta e pedido conta uma vez.
30. Erro de conteúdo responde 400, com os mesmos campos da publicação. Situação que mudou (já decidida, vencida, desatualizada, fora do ar, outra pendente) responde 409, com uma frase para a tela.

### E-mail e auditoria

31. Cada proposta e cada pedido manda e-mail a quem tem `articles.review` e está com a conta ativa, menos a quem enviou. É uma mensagem por pessoa, disparada depois de gravar. Traz o título da matéria, quem enviou e o link do Painel, sem o texto proposto. Se o envio falhar, o pedido continua valendo. A resposta ao editor aparece na tela, sem e-mail.
32. Enviar, aprovar, recusar, cancelar, desatualizar e marcar ou tirar o destaque direto vão para o `AuditLog`, na mesma transação da ação. O registro cita a matéria e os números, sem nome nem e-mail.

### O banco

33. Versão v1.5.0 do modelo, migration `articles.0007`: a coluna `articles.version` e as tabelas `article_versions` e `feature_requests`, como no desenho planejado, com uma diferença: **quem escreveu a versão e quem pediu o destaque podem ficar vazios.** O resto da versão planejada passa a v1.6.0.
34. O admin do Django segue as mesmas regras ao editar matéria. As duas tabelas novas não entram nele, porque ali seriam gravadas sem essas regras.

### Quando uma conta é apagada

35. Versões, propostas e pedidos ficam, sem o nome da pessoa. A proposta pendente continua podendo ser decidida.
36. O desenho planejado impedia apagar a conta de quem tivesse escrito qualquer versão. Um editor que só corrigiu uma vírgula na matéria de outro não poderia mais sair do site, contra o que a Política de Privacidade promete. O autor de uma matéria continua sem poder ser apagado, como hoje.
37. Apagar a matéria apaga as versões e os pedidos dela. O `AuditLog` fica.

## Opções recusadas

- **Duas tabelas, uma para o histórico e outra para as propostas.** Os campos são os mesmos, e aprovar viraria copiar de uma para a outra.
- **Juntar os textos quando a matéria muda durante a espera.** Pediria resolver conflito de texto na tela. Desatualizar e refazer é mais simples e não perde nada.
- **Só travar a linha, sem comparar a versão.** Protege duas gravações no mesmo instante, mas não o autor que abriu a tela ontem.
- **Uma tarefa agendada para vencer os pedidos.** É mais uma peça para falhar, e a leitura já sabe a data.
- **Um endereço separado para a fila.** Repetiria a busca, a página e os filtros que a lista de matérias já tem.
- **Responder 401 ao visitante.** Seria o comum, mas a regra aprovada é não confirmar que há algo ali.

## Consequências

- O histórico guarda o texto inteiro a cada edição. Para matérias de texto, isso ocupa pouco.
- **Para a 13b:** o token de acesso dura 30 minutos e, vencido, a pessoa é lida como visitante. As telas precisam renovar o token ao receber 404 com sessão aberta, como a página da matéria já faz.
- **Limite:** o histórico mostra pedido e decisão de destaque, mas não a marca direta nem a saída do destaque, que o protótipo mostra. Esses ficam só no `AuditLog`.
- **Limite:** trocar só a capa ou as fotos não aparece no histórico.
- **Limite:** o editor não retira a própria proposta. Quem decide a recusa.
- **Limite:** na primeira edição de uma matéria anterior a esta fatia, o histórico não tem o "antes". O site ainda não está no ar e o banco local não tem matéria, então isso só ocorreria em outro banco.
- **Limite:** até a 13b, quem recebe o aviso do item 9, recarrega a página e recupera a cópia guardada no navegador ainda pode gravar por cima. O texto anterior fica no histórico.
- A demo ganha agora a permissão, a regra do destaque e a versão. Os endereços novos entram nela com as telas, na 13b.

## Como voltar atrás

Reverter o PR e desfazer a migration `articles.0007`. Isso apaga o histórico, as propostas e os pedidos. As matérias ficam com o texto que estiver no ar.

## Testes exigidos (§6)

- Cada endereço com cada cargo, com e sem `articles.review`, mais visitante e conta suspensa, chamando a API direto.
- Proposta: uma pendente por matéria, sem mudança, versão antiga, foto fora da Biblioteca, `\artigo` que saiu do ar entre o envio e a aprovação, desatualizada não aprovada, própria não aprovada, `edited_at` marcado ao aprovar, recusa sem motivo.
- Versão: o que a faz subir e o que não faz; salvar com versão antiga responde 409 e não muda nada, no site e no admin do Django.
- Destaque: editor não marca ao criar, editar, publicar nem republicar; matéria fora do ar barrada; vence em 7 dias e dá lugar a outro; marca direta fecha o pedido.
- Em PostgreSQL: duas aprovações da mesma proposta, aprovação junto com o salvar do autor, dois pedidos ao mesmo tempo e dois destaques aprovados ao mesmo tempo.
- E-mail só depois de gravar, a quem pode decidir e menos a quem enviou; auditoria que falha desfaz a ação.
- Conta apagada: versões, propostas e pedidos continuam, sem o nome.
