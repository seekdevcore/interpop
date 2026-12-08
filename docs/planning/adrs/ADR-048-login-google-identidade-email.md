# ADR-048: Login com Google como outra forma de entrar na mesma conta (o e-mail continua sendo a identidade)

- **Status:** Aceita
- **Data:** 2026-11-15
- **Tags:** produto, auth, segurança, lgpd, frontend, backend
- **Stakeholders:** Gabriel Marques (decisão de produto), code-implementer, cyber-security-architect
- **Camada:** Produto / Backend / Frontend
- **Requisito:** [RF-005: Usuários e autenticação](../../requirements/RF/RF-005-users-auth.md), item "SSO Google", que estava bloqueado por esta decisão
- **Origem:** réplica animada de 14/11, onde o login começa com "Entrar com Google" e o divisor "ou entre com seu e-mail" (ver `docs/planning/2026-11-14-replica-animada-execucao.md`)

## Contexto

O login com Google estava no backlog, travado por uma pergunta de produto: o e-mail com senha continua sendo a identidade principal da conta? A réplica aprovada em 14/11 põe o Google no topo das telas de login e de cadastro. Por isso a pergunta precisou ser respondida agora.

Dois fatos do sistema atual pesam na decisão:

1. **O cadastro não confirma o e-mail** (RF-005, item "Email verification" no backlog). Qualquer pessoa pode criar uma conta com o e-mail de outra.
2. **A sessão é JWT em cookie httpOnly**, gravado por `apps/users/services.py`, com django-axes contra força bruta no login por senha.

## O que guiou a decisão

- Cada pessoa tem uma conta só, sem conta duplicada para quem entra das duas formas.
- Ninguém pode ganhar acesso a uma conta que não é sua, mesmo sem a confirmação de e-mail.
- A sessão continua igual (o mesmo cookie e o mesmo `/auth/me/`), e o resto do site não percebe como a pessoa entrou.
- Banimento vale para qualquer forma de entrar.
- Minimização de dados (ADR-008).

## Opções consideradas

**Identidade da conta:**

1. **O e-mail continua sendo a identidade, e o Google é só mais uma porta para a mesma conta.** Escolhida.
2. Contas Google separadas das contas com senha. Descartada: a mesma pessoa poderia acabar com duas contas.

**E-mail do Google igual ao de uma conta que já tem senha:**

1. **Pedir a senha uma vez para ligar as duas.** Escolhida por Gabriel em 15/11.
2. Ligar direto e desligar a senha antiga. É seguro, mas a senha some sem a pessoa esperar.
3. Ligar direto e manter a senha. Descartada: quem criou a conta com o e-mail de outra pessoa continuaria entrando com a senha. Como o cadastro não confirma o e-mail, isso deixa a conta ser roubada antes mesmo de o dono aparecer.

**Implementação:**

1. **Google Identity Services com o botão oficial do Google e um token assinado, verificado no backend com a biblioteca `google-auth`.** Escolhida. Não precisa de client secret nem de redirecionamento, e se encaixa no login por cookie que já existe.
2. django-allauth. Descartada: é pesada, trabalha com sessão e redirecionamento, e não combina com o JWT em cookie.
3. Botão próprio usando o fluxo de código do OAuth. Daria controle total do visual, mas exige client secret no servidor e mais uma rota de retorno. Fica para depois, se o botão oficial destoar demais.

## Decisão

1. **O e-mail é a identidade.** Há uma conta por e-mail, e o Google é mais uma forma de entrar nela. A conta guarda o identificador do Google (`sub`) num campo novo, `User.google_sub`, único e opcional.
2. **Rota `POST /api/v1/auth/google/`** com o `credential` que o botão do Google devolve. O backend confere o token com `google.oauth2.id_token.verify_oauth2_token`, com `audience = GOOGLE_OAUTH_CLIENT_ID`, e só aceita se `email_verified` for verdadeiro. Os casos:
   - **O `sub` já está ligado a uma conta:** entra.
   - **Nenhuma conta com esse e-mail:** cria uma conta de leitor sem senha. O nome e o sobrenome vêm do Google, e o nome de usuário é gerado a partir do e-mail, com sufixo se já existir. A pessoa entra.
   - **Já existe uma conta com esse e-mail, sem Google:** a resposta é `409` com `code: "link_required"` e um `link_token` assinado (`django.core.signing`, vale 10 minutos, leva o `sub` e o e-mail). A tela pede a senha da conta e manda as duas para `POST /api/v1/auth/google/link/`. O backend confere a senha com `authenticate(request, ...)`, então o django-axes conta as tentativas erradas, grava o `sub` e a pessoa entra. Quem não lembra a senha usa "Esqueceu a senha?". Se a conta não tem senha (foi criada pelo Django admin), o caminho é o mesmo.
   - **Conta banida:** a mesma mensagem neutra do login por senha.
3. **A equipe também pode usar o Google** (decidido em 15/11). O Google nunca muda o cargo: conta nova é sempre de leitor, e promover continua sendo pelo painel ou por comando.
4. **Os dois endpoints usam o mesmo limite de tentativas do login** (`ScopedRateThrottle`, escopo `auth`).
5. **Dados:** guardar só o `sub`, o e-mail, o nome e o sobrenome. A foto do Google não é guardada (ADR-008). A Política de privacidade passa a dizer que o login com Google existe e quais dados vêm dele.
6. **Termos:** abaixo do botão, nas telas de login e de cadastro, aparece o aviso "Ao continuar com o Google, você aceita os Termos de uso e a Política de privacidade", com links para os dois.
7. **Configuração:** `GOOGLE_OAUTH_CLIENT_ID` no backend e `VITE_GOOGLE_CLIENT_ID` no frontend, os dois com o mesmo valor, que é público. Sem a variável, o botão não aparece e a rota responde `404`. O site demo (MSW, Render) não mostra o botão.
8. **Cabeçalhos:**
   - a CSP (hoje em Report-Only, débito S-03) passa a liberar `https://accounts.google.com` em `script-src`, `frame-src`, `connect-src` e `style-src`;
   - as páginas que mostram o botão precisam de `Cross-Origin-Opener-Policy: same-origin-allow-popups`, porque com `same-origin` a janela do Google não devolve o resultado. Conferir no Nginx de produção.
9. **Desempenho:** o script do Google (`https://accounts.google.com/gsi/client`) só carrega nas telas de login e de cadastro, com `async`, num espaço de altura fixa, para não mexer no LCP das outras páginas nem causar CLS.

## Implementação (Fatia 3b, 01/12/2026)

Branch `feat/entrar-com-google`, report `docs/tests/reports/2026-12-01_07-22-35.md`, PR #79. A revisão de segurança independente foi feita em 01/12, e as correções estão em "Correções da revisão de segurança". Em 08/12 Gabriel testou com o Client ID real no ambiente local (`http://localhost:5173`): a entrada pelo Google funcionou e criou uma conta de leitor com o `google_sub` gravado. O G-14 foi decidido no mesmo dia (ver "Decisão do G-14" abaixo), e o PR entrou na `develop`.

**O que a Decisão não fixava e ficou assim:**

1. **Uma porta só para abrir sessão.** Senha, cadastro, Google e ligação chamam `services.start_session`, e nada no backend fora de `services.py` emite token ou grava cookie de sessão (um teste varre o backend inteiro; ver G-13 abaixo). Quando a Fatia A do ADR-049 trocar essa função pela que pede o segundo fator, o Google passa pelo 2FA sem mexer nas views. No front, `mfa_required` ou `mfa_setup_required` vindos do Google caem na mesma etapa do login por senha.
2. **"Lembrar de mim":** o botão do Google não tem a caixa. A entrada pelo Google vale 30 dias (`remember=True`), igual ao cadastro. O `link_token` leva esse `remember`, e a ligação abre a sessão com ele.
3. **Só JSON (login CSRF).** As duas rotas aceitam só `application/json`; formulário, multipart e texto levam `415`. Um site de terceiros consegue mandar um `<form>` para cá sem preflight, mas não um corpo JSON (o CORS barra). Isso impede que ele logue o leitor numa conta Google do atacante.
4. **Respostas.** Toda falha do token (assinatura, `aud`, `iss`, validade, `email_verified` diferente de `true`, rede ao buscar os certificados) responde `400` com o mesmo texto neutro, "Não foi possível entrar com o Google. Tente de novo." O mesmo vale para os casos estranhos: duas contas com o mesmo e-mail em caixa diferente, e-mail de uma conta já ligada a outro Google, corrida ao criar a conta, conta desativada. É `400` e não `401`, porque o front trata `401` como sessão vencida. O motivo vai só para o log, sem o token e sem o e-mail.
5. **Ligação.** O `link_token` usa um sal só dele (`apps.users.google.link`) e vale 10 minutos; leva o `sub`, o e-mail, o id da conta e o `remember`. Na ligação o backend confere de novo que a conta existe, tem o mesmo e-mail e não tem Google, e que o `sub` não foi para outra conta. Grava com um UPDATE condicional (`google_sub IS NULL`) e o índice único, então uma corrida vira mensagem neutra, não `500`. A senha passa por `authenticate(request, email=..., password=...)`, que o django-axes conta.
6. **Conta nova:** leitor, senha inutilizável, sem foto. Não grava aceite de termos (o aviso abaixo do botão cumpre esse papel) nem manda e-mail de boas-vindas. A auditoria ganha uma linha `auth.google.signup` ou `auth.google.link`, com a conta como autora e sem o token, o `sub` ou o e-mail.
7. **`google_sub`:** único, `NULL` quando não há Google (nunca `''`), `editable=False` e só leitura no admin. Trocá-lo à mão daria a uma conta Google a entrada em outra conta sem a senha.
8. **Sem a variável:** as rotas respondem `404` antes de ler o corpo e de gastar o limite de tentativas. Sem `VITE_GOOGLE_CLIENT_ID`, o front não mostra o botão, o aviso nem o divisor, e não pede o script.
9. **Tela.** O script entra uma vez só, `async`, só em Entrar e Criar conta, num espaço de 44 px. Se não carregar, o mesmo espaço diz "O botão do Google não carregou. Entre com seu e-mail abaixo." Em Criar conta, o botão fica no topo do passo 1. O aviso dos termos tem duas linhas fixas: numa linha só, a chegada da fonte Inter refazia a quebra a 375 e 390 px e o texto mexia (CLS até 0,041).
10. **Testes:** o pytest roda a verificação de verdade da `google-auth` (assinatura RS256, `aud`, `iss`, `exp`) com tokens assinados por uma chave de teste. Só a busca dos certificados do Google é trocada (`mock.patch` em `_fetch_certs`). Não existe desvio no código que pule a verificação, nem por `DEBUG` nem por variável de ambiente.

**Desvios da Decisão:**

- **Nome de usuário (item 2).** Vem do **nome** do Google, não do e-mail: `ana.souza.3f9a`, o nome em ASCII mais 4 caracteres aleatórios, sempre. Motivo: o nome de usuário é público (perfil e comentários) e o e-mail não é; mostrar o começo do e-mail ajuda spam e phishing. O sufixo sempre presente impede adivinhar o nome de usuário de alguém só pelo nome dela. Sem nome no Google, fica `leitor.<aleatório>`.
- **Conta banida (item 2).** A resposta é "Conta suspensa.", o mesmo texto do login por senha. A Decisão fala em "a mesma mensagem neutra do login por senha", mas o login por senha já diz que a conta está suspensa. Nos dois casos, só lê "Conta suspensa." quem provou ser o dono: com a senha certa, ou com um token do Google cujo e-mail verificado é o da conta. Na ligação, a senha é conferida antes do banimento.
- **CSP (item 8).** Libera só os caminhos do Google Identity Services, não o domínio todo: `https://accounts.google.com/gsi/client` em `script-src`, `https://accounts.google.com/gsi/style` em `style-src`, `https://accounts.google.com/gsi/` em `connect-src` e `frame-src`. São as diretivas da documentação do GIS.
- **COOP (item 8).** O Django continua com `same-origin` (`SECURE_CROSS_ORIGIN_OPENER_POLICY`). COOP só vale para a página aberta na janela. As respostas do Django são a API (JSON, onde ele não tem efeito) e o `/django-admin/`, que não mostra o botão. Quem serve a SPA é o Nginx, e é lá que entra `same-origin-allow-popups`: ver "Nginx" no `docs/planning/HOSTING-DEPLOY-PLAN.md`. O `map` do Nginx lê `$uri`, que vem normalizado, e não `$request_uri` (G-09).

**Correções da revisão de segurança (PR #79, 01/12):**

- **G-03, certificados do Google.** Antes, todo token, até lixo, fazia o backend buscar os certificados no Google: dava para gastar workers e rede com requisições baratas. Agora:
  - um filtro de forma roda antes de qualquer acesso à rede: três partes em base64url, cabeçalho em JSON com `alg` igual a `RS256` e `kid` em texto. O que não passa recebe a mesma resposta neutra;
  - os certificados ficam num cache do processo (`_CertsCache` em `google_signin.py`), que segue o `max-age` do Google (hoje cerca de 6 h), com piso de 60 s, teto de 24 h e 5 min quando o cabeçalho falta. Uma falha ao buscar fica guardada por 5 s, e só uma busca vai à rede por vez;
  - a `verify_oauth2_token` continua conferindo assinatura, `aud`, `iss` e validade.
- **G-04:** ver "Redefinir a senha desliga o Google" abaixo.
- **G-07:** o Sentry filtra `credential`, `link_token` e `mfa_token`, que dão acesso à conta enquanto valem.
- **G-08:** `google-auth[urllib3]==2.63.1` e `urllib3==2.8.0`. O `backend/requirements.txt`, que o `pip-audit` do CI lê, foi exportado de novo: ainda não tinha a `google-auth`.
- **G-10:** na ligação, uma conta travada pelo django-axes recebe `429` "Muitas tentativas. Tente de novo mais tarde.", mesmo com a senha certa. Antes recebia "Senha incorreta.", que mentia e convidava a tentar de novo. O login por senha não mudou.
- **G-13:** o teste da porta única varre o backend inteiro, e não só as views, atrás de `issue_tokens_for_user`, `for_user(`, `_set_auth_cookies`, `set_cookie(` e `set_signed_cookie(`. As exceções têm motivo escrito no teste: `apps/users/services.py` (é a porta), `conftest.py` e as pastas `tests/`. Duas entradas continuam sem passar pela porta, a renovação (`rotate_refresh_token`) e o login do `/django-admin/`; estão anotadas na Fatia A do ADR-049.

## Redefinir a senha desliga o Google

Quem redefine a senha por "Esqueceu a senha?" perde a ligação com o Google. O `google_sub` volta a `NULL` na mesma gravação da senha nova (`PasswordResetConfirmSerializer.save`, com os dois campos no `update_fields`).

**Motivo:** redefinir a senha é como o dono retoma a conta pelo e-mail. Se outra pessoa soube a senha e ligou o Google dela à conta, a senha nova sozinha não a tira de lá, porque ela continua entrando pelo Google. Desligar o Google na redefinição fecha essa porta junto com a senha antiga.

**Custo:** quem usa o próprio Google liga de novo na próxima entrada pelo botão. Recebe o `409 link_required` e confirma com a senha nova, uma vez só. A Política de privacidade (seção 8) avisa disso.

A redefinição de senha não grava auditoria hoje, então o desligamento também não grava. Se ela passar a ser auditada, a linha deve dizer que o Google foi desligado.

## Decisão do G-14 (Gabriel, 08/12/2026)

**G-14 da revisão de segurança: a equipe entra pelo Google antes de existir o 2FA.** Pelo item 3 da Decisão, dev, admin e editor podem usar o Google. O segundo fator (ADR-049) ainda não existe. Então, para uma conta da equipe, o Google é mais uma porta com um fator só, e a força dele é a da conta Google da pessoa, que o Interpop não controla. A sessão aberta assim vale 30 dias.

As opções eram:

- **(a)** Bloquear a ligação e a entrada pelo Google para contas da equipe até a Fatia A do ADR-049. É uma linha em `google_signin` (recusar quando o `role` não é `user`) mais um teste. Era a recomendação do coordenador.
- **(b)** Aceitar o risco por escrito, aqui neste ADR, com nome e data.

**Escolhida: (b), com prazo.** Gabriel Marques aceitou o risco em 08/12/2026 **enquanto o site não estiver em produção**. Sem produção, não há conta real da equipe exposta: o backend roda só no ambiente local, e o demo (Render) não mostra o botão.

**A aceitação vence no deploy de produção.** Antes de ligar `GOOGLE_OAUTH_CLIENT_ID` no servidor, uma destas três coisas precisa estar feita:

1. a Fatia A do ADR-049 (2FA da equipe) está na `develop`, e o Google passa por ela;
2. a opção (a) foi implementada;
3. Gabriel renova a aceitação aqui, com nova data e o motivo.

Esse portão está na lista de bloqueadores de produção (`docs/planning/2026-12-01-endurecimento-pre-producao.md`, "Fora deste plano, mas ligado").

## Pré-requisito fora do código

Criar o OAuth Client ID no Google Cloud com a conta Google do projeto:

1. Em console.cloud.google.com, criar ou escolher o projeto Interpop.
2. Na tela de consentimento OAuth, escolher o público Externo e preencher o nome "Interpop", o e-mail de suporte e o domínio do site. Os escopos são só `openid`, `email` e `profile`, que não exigem verificação do Google.
3. Em Credenciais, criar um ID do cliente OAuth do tipo **Aplicativo da Web**:
   - em **Origens JavaScript autorizadas**, pôr `http://localhost`, `http://localhost:5173` e `https://<domínio de produção>`;
   - URI de redirecionamento não é necessária, porque o fluxo do botão não usa redirecionamento.
4. Pôr o Client ID em `backend/.env` (`GOOGLE_OAUTH_CLIENT_ID`) e num `.env.local` na raiz (`VITE_GOOGLE_CLIENT_ID`). Os dois arquivos não vão para o Git. O `VITE_` entra no build: depois de mudar, rodar `npm run dev` ou `npm run build` de novo.
5. Em produção, antes de ligar a variável: os cabeçalhos do Nginx (CSP e `Cross-Origin-Opener-Policy: same-origin-allow-popups` nas páginas da SPA), descritos em `docs/planning/HOSTING-DEPLOY-PLAN.md`.

## Consequências

**Positivas:**
- cadastro em um clique, que é a principal fricção que a réplica atacou;
- sem conta duplicada e sem conta roubada antes de o dono aparecer;
- a sessão e o banimento continuam num lugar só.

**Negativas:**
- uma dependência nova no backend: `google-auth[urllib3]`, fixada em 2.63.1, que traz `cryptography`, `pyasn1-modules` e `packaging`. O `urllib3` já vinha com o `sentry-sdk` e passa a ser declarado no `pyproject.toml`, fixado em 2.8.0, porque o código o importa para buscar os certificados do Google com tempo-limite;
- um script de terceiro nas telas de acesso;
- o botão é o do Google, então o visual pode ficar um pouco diferente do da réplica (o tema "outline" com formato pílula é o mais próximo);
- quem já tem conta com senha passa por uma tela a mais, uma vez só.

**Fora desta decisão (backlog):**
- desligar o Google pela tela de perfil;
- outros provedores (Apple, Microsoft);
- confirmar o e-mail no cadastro por senha (continua no RF-005).

## Testes exigidos (§6)

- **pytest**, com a verificação do Google substituída por um dublê, cobrindo:
  - os quatro casos da decisão: `sub` já ligado, conta nova, conta existente pedindo a ligação e conta banida;
  - token com `email_verified=false` ou com outro `aud` é recusado;
  - `link_token` vencido ou adulterado é recusado;
  - senha errada na ligação conta para o django-axes;
  - conta criada pelo Google é de leitor e não tem senha;
  - sem a variável `GOOGLE_OAUTH_CLIENT_ID`, a rota responde `404`;
  - da revisão de segurança: token sem forma de JWT RS256 do Google não vai à rede; vários tokens seguidos buscam os certificados uma vez só, e de novo depois do `max-age`; falha ao buscar dá a resposta neutra; redefinir a senha desliga o Google; conta travada pelo django-axes recebe `429` na ligação.
- **vitest**:
  - sem `VITE_GOOGLE_CLIENT_ID`, o botão não aparece;
  - a resposta `link_required` abre o pedido de senha;
  - o aviso dos termos tem os dois links.
