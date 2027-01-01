# ADR-059: um resumo por semana no lugar do e-mail por matéria

- **Status:** Proposta. Passa a aceita no merge do PR da fatia 8a.
- **Data:** 2026-12-31
- **Tags:** backend, newsletter, celery, banco de dados
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (`apps/newsletter`, `apps/articles` e o agendamento em `config/settings/base.py`)
- **Origem:** `docs/planning/2026-12-08-front-ultimas-definicoes.md`, fatia 8a, decisão F6.
- **Relação com a ADR-001 (Celery e Redis):** continua valendo. O exemplo de lá, `send_article_notification`, deixa de existir.
- **Relação com a ADR-004 (SendGrid):** não muda. O envio segue pelo Gmail até a troca de provedor, que está no backlog.

## Contexto

Publicar uma matéria mandava um e-mail para todos os inscritos ativos. Dois problemas:

- **O texto prometia outra coisa.** As boas-vindas falam em "edições semanais".
- **O volume crescia com a redação.** Cinco matérias numa semana eram cinco e-mails por pessoa, com o teto de 500 por dia do Gmail.

A decisão F6 trocou isso por um resumo semanal, sem e-mail nas semanas sem matéria. Faltava definir quando ele sai e como não chega duas vezes à mesma pessoa.

A repetição é um risco real. O projeto usa `CELERY_TASK_ACKS_LATE` e `CELERY_TASK_REJECT_ON_WORKER_LOST`, então a tarefa interrompida é refeita. Ela também é cortada aos 300 s. E o cache fica na memória de cada processo, então não serve de trava entre eles.

## Decisão

### 1. Uma edição por semana, com janela fixa

- A edição sai **na sexta-feira, às 9h de Brasília**. Fecha a semana e deixa a leitura longa para o fim de semana.
- Ela traz as matérias publicadas **de sexta às 9h até a sexta seguinte às 9h**. O início entra e o fim não, então a matéria publicada às 9h em ponto vai só na edição seguinte.
- A janela vem do calendário, e não da hora em que a tarefa roda. Um atraso menor que uma semana não repete nem perde matéria.
- O dia e a hora ficam em `NEWSLETTER_DIGEST_WEEKDAY` e `NEWSLETTER_DIGEST_HOUR`. O agendamento e a janela leem os dois do mesmo lugar, e um teste cobra que combinem.
- Semana sem matéria não gera e-mail nem edição.

### 2. Uma tarefa por pessoa

`send_weekly_digest` acha as matérias e põe na fila um `send_digest_email` por inscrito ativo. A falha de um não afeta os outros, e nenhuma tarefa precisa percorrer a lista inteira em 300 s.

### 3. Duas marcas no banco contra a repetição

| Marca | Onde | O que impede |
| --- | --- | --- |
| Edição enviada | tabela `newsletter_editions`, com `window_end` único | pôr a mesma semana na fila outra vez |
| Última edição recebida | coluna `last_edition_end` em `newsletter_subscribers` | mandar a mesma edição de novo à mesma pessoa |

A tabela sozinha não basta. O worker pode cair depois de o e-mail sair e antes de a tarefa ser confirmada; a fila então refaz o envio daquela pessoa, e a edição já consta como enviada. A coluna fecha esse caso.

Se a montagem da fila parar no meio, a edição fica sem `queued_at`, e a tentativa seguinte completa o que falta.

### 4. A marca vem antes do envio

O envio a cada pessoa segue esta ordem:

1. monta o e-mail e abre a conexão, que é o que pode falhar sem risco;
2. marca a edição como recebida, com um `UPDATE` que só vale se a pessoa estiver ativa e ainda sem aquela edição;
3. manda o e-mail.

De duas tarefas iguais ao mesmo tempo, só uma consegue marcar. Quem cancelou até o passo 2 não recebe.

| O que acontece no passo 3 | O que o sistema faz |
| --- | --- |
| O servidor recusa | desfaz a marca e tenta de novo, por até 31 minutos |
| A conexão cai sem resposta | mantém a marca, não repete e registra o erro |
| O worker cai | mantém a marca; a tarefa refeita não manda nada |

Nos dois últimos casos não dá para saber se o e-mail saiu. Perder uma edição é melhor que receber duas.

### 5. O agendamento fica no código

`CELERY_BEAT_SCHEDULE` guarda o horário. O `django_celery_beat` copia essa configuração para o banco toda vez que o beat sobe, então não há cadastro à mão em produção. Mudar o horário só pelo admin não dura. Desligar o envio por lá, sim: o campo `enabled` não é sobrescrito.

### 6. O e-mail por matéria sai inteiro

Saem o sinal, a tarefa, a função, os templates e a ação do admin "Reenviar notificação aos assinantes". `articles` deixa de depender de `newsletter`.

## Opções descartadas

- **Manter o e-mail por matéria, ou deixar a pessoa escolher.** O primeiro contraria a F6. O segundo exige tela de preferências e dois fluxos de envio para uma lista que ainda é pequena.
- **Janela de "7 dias antes de a tarefa rodar".** Se a tarefa atrasa 2 horas, a janela anda junto: 2 horas de matérias ficam de fora de uma edição ou entram em duas.
- **Tabela com uma linha por edição e por pessoa.** Dá histórico de entrega, mas cresce 52 linhas por inscrito ao ano. Para não repetir, basta saber a última edição de cada um. Se a taxa de abertura entrar no produto, essa tabela volta à mesa.
- **Trava no cache.** O `LocMemCache` é de cada processo, e uma trava não sobrevive à queda do worker.
- **Uma tarefa só, com a lista inteira.** Seria cortada aos 300 s e recomeçaria do zero.
- **Agendar pelo admin.** Cada ambiente teria de ser configurado à mão, e o horário ficaria fora da revisão de código.

## Consequências

- Cada pessoa recebe no máximo um resumo por semana, qualquer que seja o número de matérias.
- **Uma edição pode se perder** em três situações: para uma pessoa, se a conexão ou o worker cair durante o envio dela; para uma pessoa, se o servidor recusar todas as tentativas; para todos, se o beat ou o worker ficar fora do ar por uma semana inteira.
- **O envio depende do `celery beat`**, e só pode haver um no ar. Ele já estava no plano de hospedagem.
- **O teto do Gmail passa a valer por edição.** Com mais de 500 ativos, os últimos da fila ficam sem ela, e a mesma conta também manda a redefinição de senha e as boas-vindas. Trocar de provedor antes de cerca de 400 ativos ([DESIGN §6.6](../../specs/newsletter/DESIGN.md)).
- **Despublicar e publicar de novo** não põe a matéria outra vez no resumo. Até 01/01/2027 punha, porque a API renovava `published_at`; mudou na [ADR-060](ADR-060-data-original-e-aviso-de-mudanca.md).
- **Matéria com data anterior à janela atual não entra em resumo nenhum**, como a que recebe uma data antiga à mão no admin.
- O banco ganha uma tabela e uma coluna opcional: versão v1.2.0 do modelo de dados, migration `newsletter/0002_weekly_digest`.

## Como voltar atrás

Desligar o agendamento no admin (`newsletter-weekly-digest`, campo `enabled`) para o envio na hora, sem deploy. A migration só acrescenta, então o código anterior funciona com ela aplicada.

## Testes exigidos (§6)

Em `apps/newsletter/tests/test_digest.py`, salvo indicação:

- **Janela:** as duas pontas; janelas seguidas sem buraco nem sobreposição; rascunho, data futura e matéria sem data de fora; agendamento no mesmo instante em que a janela fecha.
- **Edição:** semana vazia; um envio por ativo; segunda execução da mesma semana; fila interrompida que continua sem repetir.
- **Envio:** tarefa refeita; quem cancela depois da fila ou durante a montagem; falha de um sem afetar os outros; recusa que tenta de novo; queda de conexão antes do envio (tenta de novo) e durante (não tenta).
- **E-mail:** todas as matérias em HTML e em texto; capa com endereço absoluto; link de cancelamento; assunto; boas-vindas que só prometem o que o resumo entrega.
- **Publicação:** publicar não manda e-mail (`apps/articles/tests/test_views.py`).
