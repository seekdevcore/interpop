# ADR-049: Verificação em duas etapas (2FA) com app autenticador, obrigatória para a equipe

- **Status:** Proposta. Aguarda as duas decisões de Gabriel listadas em "Decisões em aberto".
- **Data:** 2026-11-30
- **Tags:** segurança, auth, produto, frontend, backend, a11y, lgpd
- **Stakeholders:** Gabriel Marques (decisão de produto), cyber-security-architect, code-implementer
- **Camada:** Backend / Frontend / Produto
- **Requisito:** [RF-005: Usuários e autenticação](../../requirements/RF/RF-005-users-auth.md), item "2FA / TOTP para staff". Fecha o débito **S-04** (crítico) de [CONCERNS](../../specs/codebase/CONCERNS.md).
- **Origem:** pedido de 30/11 ("adicione uma opção de 2FA"), feito durante o redesign do /perfil (`docs/planning/2026-11-30-perfil-redesign-execucao.md`).

## Contexto

Hoje a senha é a única barreira de qualquer conta (S-04, CWE-308). Para `dev` e `admin`, esse é o maior risco aberto do projeto. Quem acerta a senha do `dev` toma o site inteiro, e o `dev` não pode ser banido. O django-axes bloqueia depois de 5 erros em 30 minutos (por IP e usuário). Isso atrasa a força bruta, mas não segura uma senha vazada de outro site nem phishing.

A pergunta "TOTP agora ou WebAuthn (passkeys) primeiro?" está aberta desde junho em seis documentos:

- `docs/specs/users-auth/DESIGN.md:296`;
- RF-005;
- F-01;
- CONCERNS S-04;
- ROADMAP;
- `session-auth-strategy.md` §4.4.

O pedido de hoje é o gatilho para fechá-la.

Fatos do sistema que pesam na decisão:

1. **O login por senha** é `POST /api/v1/auth/login/`, que grava o JWT em cookie httpOnly com `issue_tokens_for_user` (`apps/users/services.py`). O access token dura 30 minutos e o refresh, 30 dias. O cadastro (`RegisterView`) chama a mesma função.
2. **Existe uma segunda porta, `/django-admin/`**, que usa a sessão do Django e pede só a senha.
3. **O login com Google (ADR-048)** está decidido, mas não implementado. Vai ser a terceira porta.
4. **A redefinição de senha por e-mail não abre sessão**, só troca a senha. Isso é bom: com 2FA, quem controla o e-mail continua precisando do segundo fator.
5. **Trocar a senha já encerra todas as sessões** (S7).

## O que guiou a decisão

- Nenhuma porta pode pular o segundo fator: nem o login por senha, nem o Google, nem o `/django-admin/`.
- A equipe não fica sem 2FA enquanto ninguém lembra de ativar.
- Quem perde o celular consegue voltar a entrar sem esperar suporte manual, e esse caminho não pode virar um atalho para quem ataca.
- O 2FA precisa funcionar com leitor de tela, com colar o código e com gerenciador de senhas (WCAG 2.2, critério 3.3.8, Autenticação acessível).
- Nenhum serviço externo vê o segredo. Isso exclui gerar o QR por API de terceiros.
- O esforço tem de ser proporcional ao estágio do produto: um admin e poucos leitores.

## Opções consideradas

**Método:**

1. **TOTP agora, com códigos de recuperação, e passkeys numa segunda etapa.** Recomendada. TOTP é o código do app autenticador: Google Authenticator, Authy, 1Password, Bitwarden e outros.
   - O `django-otp` é maduro e cobre tanto o TOTP quanto os códigos de uso único.
   - Ele já recusa o mesmo código usado duas vezes (`last_t`) e aumenta a espera depois de cada erro.
   - Funciona em qualquer celular e em qualquer navegador, sem depender do domínio de produção.
   - O ponto fraco é o phishing em tempo real: uma página falsa pode repassar o código. Mesmo assim, TOTP barra a senha vazada e a força bruta, que são os ataques prováveis hoje.
2. **Passkeys (WebAuthn) primeiro, com TOTP de reserva.** É a meta que `session-auth-strategy.md` §4.4 recomenda. Não é a ordem recomendada aqui por três motivos:
   - A passkey também precisa de uma reserva para quem perde o aparelho, e a reserva padrão é justamente TOTP com códigos de recuperação. Fazer TOTP primeiro não joga trabalho fora: é a base.
   - A passkey fica presa ao domínio (o RP ID). O site demo no Render e o domínio de produção são diferentes, e trocar de domínio invalida todas as passkeys.
   - Custa mais: cerca de 3 a 4 dias só para ela. Além disso, o cadastro muda de um sistema para outro (iCloud, Google, Windows Hello).

   A meta da §4.4 continua valendo: a passkey vira o fator preferido, num ADR próprio, quando houver um segundo admin ou 1 mil usuários ativos por mês.
3. **SMS.** Descartada pela troca de chip (SIM swap), pelo custo por mensagem e porque um provedor externo receberia o telefone (ADR-008).
4. **Código por e-mail.** Descartada para a equipe. O e-mail é a mesma porta da redefinição de senha, então quem controlasse o e-mail teria os dois fatores.

**Quem é obrigado a usar:**

1. **`dev`, `admin` e `editor` obrigados; leitor opcional.** Recomendada. É o que o S-04 pede e o padrão de NYT, G1 e BBC (`session-auth-strategy.md` §3).
   - O editor publica com a marca do Interpop. Uma conta de editor roubada vira desfiguração do site e dano de reputação.
   - Para o editor, o custo é um cadastro feito uma vez e um código a cada login novo. O refresh dura 30 dias, então isso é raro.
2. **Só `dev` e `admin` obrigados, editor opcional** (`session-auth-strategy.md` §6). Gera menos atrito, mas deixa a porta de publicação protegida só pela senha.

**Como a equipe que ainda não tem 2FA passa a ter:**

1. **Cadastro forçado no próximo login.** Recomendada. Depois da senha, quem é da equipe e ainda não tem 2FA cai na tela de cadastro, e só recebe a sessão depois de confirmar o primeiro código. Assim, "nenhuma sessão de equipe sem segundo fator" é uma regra simples e fácil de testar.
2. **Prazo de carência com aviso** (por exemplo, 7 dias). Descartada: com um admin só, a carência apenas adia o risco.

**`/django-admin/`:**

1. **`OTPAdminSite` do django-otp.** Recomendada. O formulário de login do Django admin passa a pedir o código.
2. **Fechar `/django-admin/` por firewall ou WireGuard** (mitigação já citada no S-04). Pode se somar à opção 1, mas sozinha não protege a API.

## Decisão (proposta)

1. **Método:** TOTP com `django-otp` (`TOTPDevice`), mais 10 códigos de recuperação de uso único (`StaticDevice`).
   - O TOTP segue a RFC 6238: 6 dígitos, janela de 30 segundos, com tolerância de uma janela para cada lado.
   - As passkeys ficam para um ADR posterior.
2. **Quem é obrigado:** `dev`, `admin` e `editor`; para o leitor é opcional, ativado no /perfil.
   - A lista de cargos obrigados fica numa configuração (`MFA_REQUIRED_ROLES`), para que mudar o escopo seja uma linha.
3. **O login passa a ter duas etapas, sem sessão aberta entre elas:**
   - `POST /auth/login/` confere a senha como hoje, e o django-axes continua contando os erros. As respostas:
     - se a conta tem 2FA: `200` com `{"mfa_required": true, "mfa_token": "..."}` e **nenhum cookie**;
     - se é da equipe e ainda não tem 2FA: `{"mfa_setup_required": true, "mfa_token": "..."}`.
   - O `mfa_token` é assinado com `django.core.signing` (sal próprio) e vale 5 minutos. Ele leva o id do usuário e um identificador aleatório. Não é sessão e não dá acesso a nenhuma outra rota.
   - `POST /auth/login/2fa/` recebe o `mfa_token` e o `code`, que pode ser o TOTP ou um código de recuperação.
     - Com o código certo, a sessão é aberta como hoje.
     - Usa o mesmo limite de tentativas do login (`ScopedRateThrottle`, escopo `auth`) e a espera crescente do django-otp.
     - Depois de 5 códigos errados, o `mfa_token` deixa de valer e a pessoa volta para a senha. O contador fica no cache, guardado pelo identificador do token.
   - **Uma função só decide** entre abrir a sessão e pedir o segundo fator: `services.start_session_or_challenge`.
     - Passam por ela o login por senha, o cadastro e o Google (ADR-048, a rota principal e a de ligar contas).
     - Nenhum módulo fora de `services.py` chama `issue_tokens_for_user` direto.
4. **Cadastro e gestão do 2FA** ficam em `/auth/2fa/...`. Essas rotas aceitam a sessão normal ou o `mfa_token` do cadastro forçado.
   - `POST setup/` exige a senha atual. Ele cria um `TOTPDevice` ainda não confirmado e devolve três coisas:
     - a URI `otpauth://`, com o emissor "Interpop" e o e-mail como conta;
     - o QR em SVG, gerado no servidor com `segno`, sem serviço externo;
     - a chave em texto, em grupos de 4, para digitar à mão.
   - `POST confirm/` recebe o primeiro código.
     - Confirma o aparelho e gera os 10 códigos de recuperação, que são devolvidos **uma vez só**.
     - Encerra as outras sessões da conta (como na troca de senha) e mantém a atual.
   - `POST recovery/regenerate/` exige senha e código, e troca os 10 códigos.
   - `POST disable/` exige senha e código, e desliga o 2FA. Para os cargos obrigados, a resposta é `403`.
   - Nesta etapa, cada conta tem um aparelho TOTP só.
5. **Quem perde o celular e os códigos:**
   - Um admin zera o 2FA de leitores e editores pelo painel. O 2FA de um admin só um `dev` zera. É a mesma hierarquia do banimento (`can_ban`).
   - Zerar o 2FA encerra as sessões da conta e fica registrado no `AuditLog`.
   - Para o `dev`, o caminho é o comando `uv run python manage.py reset_2fa <email>` no servidor. O acesso SSH funciona como fator de recuperação.
6. **Django admin:** `admin.site` passa a ser um `OTPAdminSite`, e só entra quem tem 2FA confirmado.
7. **Promoção de cargo:** promover alguém a `editor` ou acima encerra as sessões dessa pessoa. Assim o cadastro forçado acontece no login seguinte.
8. **Interface:**
   - **No /perfil, cartão "Conta e segurança":** uma linha "Verificação em duas etapas".
     - Mostra o estado: "Desativada" ou "Ativada desde 30/11/2026".
     - Tem os botões "Ativar", "Gerar novos códigos" e "Desativar".
     - O fluxo é próprio, fora da barra "Salvar alterações", como o da senha.
     - **Já existe a linha, sem função (30/11):** mostra "Desativada", a dica "Em breve: …" e um "Ativar" com `aria-disabled`, sem nenhuma ação. Ela não finge ativar nada, para não dar falsa segurança se a página for ao ar antes do 2FA. A Fatia B troca o botão pelo fluxo de verdade e apaga a dica.
   - **Campo do código:**
     - um campo só, não seis caixas;
     - `inputmode="numeric"` e `autocomplete="one-time-code"`;
     - aceita colar e aceita espaço ou hífen no meio do código.

     O critério 3.3.8 da WCAG 2.2 exige que copiar, colar e o preenchimento automático funcionem.
   - **QR:** a chave aparece em texto ao lado, porque quem usa leitor de tela não lê o QR, e há um botão "Copiar chave".
   - **Códigos de recuperação:**
     - aparecem numa lista legível, com os botões "Copiar" e "Baixar .txt";
     - a caixa "Guardei os códigos" precisa ser marcada antes de continuar.
   - **Login:**
     - a segunda tela diz "Digite o código do app autenticador" e tem o link "Usar um código de recuperação";
     - os erros aparecem em `role="alert"` e o foco vai para o campo.
9. **Dados (ADR-008 e LGPD):**
   - Guardamos só o segredo TOTP e os códigos de recuperação. Nenhum telefone.
   - A Política de privacidade passa a citar a verificação em duas etapas.
   - O segredo TOTP fica em texto no banco, porque o servidor precisa dele para calcular o código. Os códigos de recuperação do django-otp também ficam em texto.
   - Por isso, um vazamento do banco anula o 2FA. O backup do banco continua cifrado e fora do servidor, como o deploy já exige.

## Decisões em aberto (Gabriel)

1. **Método:** TOTP agora e passkeys depois (recomendado), ou passkeys primeiro?
2. **Editor:** obrigado a usar 2FA (recomendado) ou opcional?

Com as duas respostas, o status muda para "Aceita" e a implementação começa pela Fatia A.

## Implementação em fatias

| Fatia | Conteúdo | Esforço |
|---|---|---|
| A, backend | `uv add django-otp segno`; `start_session_or_challenge`; rota `/auth/login/2fa/`; rotas `/auth/2fa/` (`setup`, `confirm`, `disable`, `recovery/regenerate`); cadastro forçado; `OTPAdminSite`; zerar o 2FA pelo painel (com AuditLog) e o comando `reset_2fa`; encerrar as sessões ao promover | cerca de 1,5 dia |
| B, frontend | segunda etapa do login; cadastro forçado dentro do login; ligar a linha do /perfil (que já existe sem função) para ativar, desativar e gerar códigos; testes vitest e axe | cerca de 1 dia |
| C, Google | o login com Google (ADR-048) passa por `start_session_or_challenge`; entra junto com a Fatia 3b do Google | cerca de 2 h |

## Consequências

**Positivas:**

- fecha o S-04, o risco mais sério aberto;
- senha vazada ou e-mail invadido deixam de bastar para entrar numa conta da equipe;
- uma regra só vale para as três portas: senha, Google e Django admin.

**Negativas:**

- duas dependências novas no backend (`django-otp` e `segno`);
- o login da equipe ganha um passo, cerca de 10 segundos, e só em login novo;
- o TOTP continua vulnerável a phishing em tempo real, o que as passkeys resolvem depois;
- haverá suporte manual quando alguém perder o celular e os códigos.

**Fora desta decisão (backlog):**

- passkeys e WebAuthn (ADR futuro);
- "lembrar este aparelho";
- pedir a senha ou o código de novo antes de ações destrutivas (step-up), e sessão mais curta para admin (`session-auth-strategy.md` §4.2 e §4.3);
- mais de um aparelho TOTP por conta.

## Testes exigidos (§6)

**pytest:**

- **Regressão:** uma conta sem 2FA entra igual a hoje.
- **Conta com 2FA:**
  - a senha certa não grava cookie, e o código certo grava;
  - código errado é recusado, assim como um `mfa_token` vencido, adulterado ou de outro usuário;
  - nem o código TOTP nem o código de recuperação servem duas vezes;
  - 5 códigos errados invalidam o `mfa_token`.
- **Equipe sem 2FA:** recebe `mfa_setup_required` e nenhum cookie, testado para cada cargo de `MFA_REQUIRED_ROLES`.
- **Gestão do 2FA:**
  - `disable/` responde `403` para cargo obrigado e, para o leitor, exige senha e código;
  - `setup/` sem a senha atual é recusado;
  - confirmar o aparelho encerra as outras sessões.
- **Django admin:** `/django-admin/` não entra só com a senha.
- **Zerar o 2FA:** respeita a hierarquia (um admin não zera um `dev`) e fica no AuditLog.
- **Varredura:** nenhum módulo fora de `services.py` chama `issue_tokens_for_user`. Isso garante que a porta do Google não esqueça o 2FA.

**vitest:**

- **Login:**
  - a resposta `mfa_required` mostra a segunda etapa, com o foco no campo;
  - o campo aceita colar "123 456" e "123-456";
  - "Usar um código de recuperação" troca o campo.
- **/perfil:**
  - ativar mostra o QR e a chave em texto;
  - os códigos de recuperação só deixam continuar depois de "Guardei os códigos".
- **Acessibilidade:** axe sem violações nas telas novas.
