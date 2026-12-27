# ADR-054: Permissões editáveis no site

- **Status:** Aceita no merge do PR da fatia 10d-1. As decisões e as travas foram aprovadas em 26 e 27/12.
- **Data:** 2026-12-27
- **Tags:** backend, segurança, autorização, banco, auditoria
- **Stakeholders:** Gabriel Marques (dono do produto)
- **Camada:** Backend (10d-1) e Frontend (10d-2)
- **Requisito:** plano `docs/planning/2026-12-08-front-ultimas-definicoes.md`, "Permissões editáveis no site" (P2).
- **Relacionados:** ADR-052 (aprovações) e ADR-053 (convites), reservados.

## Contexto

O que cada cargo pode fazer estava escrito em vários lugares: classes de permissão (`IsPublisher`, `IsAdminUser`, `IsOwnerOrAdmin`), propriedades do `User` (`is_admin`, `can_publish`), filtros dentro das views e o e-mail de pedido de banimento. A aba "Papéis e permissões" era uma tabela copiada à mão no front, sem ligação com nada disso.

O dono do produto quer que dev e admin liguem e desliguem as permissões de cada cargo pelo site. Isso muda a autorização de regra fixa para dado, e um dado errado aqui tranca a equipe fora do Painel ou aumenta o poder de alguém.

## O que guiou a decisão

- Ninguém ganha nem perde acesso no dia da publicação.
- O servidor decide. Esconder o botão no front não protege nada.
- A mudança vale na hora, em todos os processos do servidor.
- Cada mudança tem autor e valor antes e depois.
- As fatias 12 e 13 vão acrescentar permissões, e não devem precisar mexer em dados.

## Opções consideradas

1. **Permissões e grupos do Django** (`auth_permission`, `user.has_perm`). O cargo viraria um grupo. As permissões nascem de `ContentType`, uma por model e ação, e não correspondem às da tela ("Entrar no Painel", "Ver o e-mail dos usuários"). As travas ficariam fora, e o `/admin/` do Django editaria os grupos sem passar por elas.
2. **Tabela com todas as combinações**, semeada por migration. Cada permissão nova pediria migration de dados, e um valor inicial errado só se corrige com outra.
3. **Lista, valores iniciais e travas no código; o banco guarda só o que foi mudado.**

## Decisão

Opção 3.

1. **Lista no código.** `apps/users/permission_catalog.py` tem as 16 permissões, o texto de cada uma, os cargos que a têm no início e as travas.
2. **Tabela `role_permissions`** (`role`, `permission`, `allowed`, `updated_at`), única por cargo e permissão. Só existe linha para o que alguém já mudou. Um CHECK no banco recusa linha do cargo dev. É a versão v1.1.0 do banco, migration `users.0006_rolepermission`.
3. **Uma função responde "esta pessoa pode fazer isto?"**: `user_can(user, permission)`, em `apps/users/access.py`. As views, os services e a tarefa de e-mail passam por ela. Permissão que não está na lista é negada, até para o dev.
4. **A trava vence o banco.** Ela é conferida na escrita e também na leitura: uma linha gravada por fora (SQL direto, trava criada depois) não tem efeito.
5. **Uma leitura por requisição, sem cache entre requisições.** A tabela inteira cabe em poucas dezenas de linhas e é lida de uma vez, na primeira pergunta. Um middleware guarda o resultado até o fim da requisição. Fora de uma requisição (Celery, shell), cada pergunta lê o banco.
6. **Auditoria na mesma transação.** A mudança e a linha do `AuditLog` (autor, cargo, permissão, antes e depois) são gravadas juntas. Se a auditoria falhar, a mudança não acontece. É o contrário do middleware de auditoria, que engole o erro, porque aqui o registro faz parte da regra. Pedir o valor que já vale não grava nada.
7. **A tabela não entra no `/admin/` do Django**, que gravaria sem conferir as travas nem auditar.

### Travas

| Célula | Regra |
| --- | --- |
| Coluna Dev | Sempre ligada |
| Coluna Admin | Só o dev muda |
| "Gerenciar permissões" para Editor e Leitor | Sempre desligada |
| Leitor | Só "Comentar e curtir" muda; "Excluir o próprio comentário" fica ligada e o resto, desligado |
| "Excluir o próprio comentário" | Sempre ligada para todos |
| "Banir e desbanir admin" | Só o dev, sempre |

A hierarquia de banimento continua fixa no código, fora da tabela: dev nunca é banido, só o dev bane admin e ninguém bane a si mesmo.

### Regras que surgem ao separar as permissões

- **"Entrar no Painel" vale no servidor.** Usuários, banimentos, métricas e permissões só existem dentro do Painel; sem essa permissão, as APIs deles também recusam. Artigos e comentários ficam de fora, porque o site público também os usa. A leitura dos pedidos de banimento não recusa: como já era, quem está logado lê só os pedidos que fez, e a lista completa é de quem pode aprovar.
- **Aprovar não é banir.** Quem aprova pedidos de banimento, mas não pode banir, não aprova o próprio pedido: seria banir sem ter a permissão.
- **O alvo não decide.** Um editor pode passar a aprovar pedidos, e editor pode ser alvo de um. Ele não vê, não recebe por e-mail e não decide o pedido contra si.
- **O e-mail de pedido novo vai para quem pode aprovar** e não está suspenso, numa mensagem por pessoa: juntas no "Para", um editor veria o endereço dos admins. O endereço do alvo só aparece para quem tem "Ver o e-mail dos usuários".
- **O número de contas suspensas**, no resumo de Usuários, acompanha "Banir e desbanir leitor ou editor".

## Consequências

- Uma permissão nova é uma entrada na lista e uma chamada a `user_can`. Sem migration.
- Mudar um valor inicial no código não altera o que alguém já mudou pelo site.
- Cada requisição que pergunta por permissão custa uma consulta a mais.
- `is_admin` e `is_dev` continuam no `User` como fato sobre o cargo, para a hierarquia. Não servem mais para liberar acesso.
- **Limite conhecido:** um admin pode ligar para o Editor algo que o dev desligou para o Admin. A trava aprovada olha a coluna, não o que o admin tem.

## Testes exigidos (§6)

- O que cada cargo pode, endpoint por endpoint, escrito antes da mudança e verde depois dela (`test_role_access.py`).
- Cada célula da tabela pela API, como leitor, editor, admin e dev, contra a lista de travas escrita à mão no teste.
- Cada permissão ligada e desligada, com o efeito no endpoint dela.
- Trava que vence linha gravada por fora; permissão desconhecida negada; auditoria que falha desfaz a mudança; no máximo uma leitura da tabela por requisição.
