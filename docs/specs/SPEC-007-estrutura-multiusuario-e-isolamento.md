# SPEC-007 — Conta multiusuário e LGPD

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/auth` (cadastro, confirmação, recuperação de senha, controle de acesso), `src/modules/account` (novo: consentimento, exportação, exclusão de conta), `src/shared` (Turnstile, rotas abertas), `scripts/` (`check:prod`), `supabase/` · **ADRs relacionados:** [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (proposto; substitui o ADR-005 e parte do ADR-008), ADR-001, ADR-006, ADR-007, ADR-008, ADR-011

## 1. Objetivo
Abrir o Gabarita para qualquer pessoa sem expor os dados de ninguém. Hoje qualquer usuário autenticado pode alterar a taxonomia e os concursos de todos (A-4), apagar um usuário deixaria os dados dele órfãos (A-5) e não há cadastro, termos, exportação nem exclusão de conta. Esta spec corrige a RLS, liga cadastro com confirmação de e-mail e CAPTCHA, publica termos e política de privacidade com aceite registrado, e entrega exportação e exclusão de conta. O cadastro só abre **depois** de a RLS corrigida estar em produção.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Referência e conteúdo só com `select` para `authenticated`; nenhuma política de escrita; escrita revogada de `anon` e `authenticated` | ADR-014 § 2; análise A-4, R-1 | As 10 tabelas atuais trocam `authenticated_<t>` por `read_<t>`. O seed continua gravando como `postgres` pelo `db:push` (ADR-008). As tabelas novas das SPECs 008 e 009 seguem a mesma regra. |
| Tabela pessoal com `owner_<t>` e FK `user_id → auth.users(id) on delete cascade`, com índice em `user_id` | ADR-014 § 2; análise A-5, C-14 | Vale para as 10 tabelas com `user_id` que existem hoje (`materials`, `settings`, `study_sessions`, `schedule_items`, `mock_exams`, `answers`, `cards`, `essays`, `ai_requests`, `exam_weights`). As filhas (`review_logs`, `mock_exam_questions`) são apagadas pelo `on delete cascade` do pai, que já existe. |
| Teste de catálogo que impede tabela nova sem RLS, sem FK ou com escrita em referência | ADR-014 § 2 | CA-8. É o que garante que as SPECs 008 em diante não esqueçam a regra. |
| Cadastro por e-mail e senha, confirmação obrigatória, SMTP próprio, Turnstile em cadastro, login e recuperação, limites do Auth | ADR-014 § 1; Q-2, Q-3 | Login social e link mágico ficam fora. **Senha mínima:** o ADR-014 diz 10 caracteres; a produção já usa **12** (SPEC-002, P-13, CA-13). Esta spec mantém 12 para não enfraquecer a configuração atual (P-3). |
| Aceite versionado de termos e política, novo aceite quando a versão muda, antes de qualquer outra tela | ADR-014 § 5 | `consents` é só de inserção pelo usuário (sem `update`/`delete`); a versão é a data de publicação do texto. Quem não aceitou a versão vigente ainda pode exportar os dados e excluir a conta (direitos do titular não dependem do novo aceite). |
| Exportação dos próprios dados em JSON com a sessão do usuário; teste que falha se uma tabela pessoal ficar de fora | ADR-014 § 5 | O ADR fala em *server action*; aqui é um *route handler* `GET` com a sessão do usuário, porque o download precisa de resposta de arquivo e funciona sem JavaScript. Mesma garantia: RLS recorta, a lista vem dos tipos gerados. |
| Exclusão de conta por `delete_my_account()` `security definer`, sem `service_role` no aplicativo | ADR-014 § 5; doc 06 § Banco ("`service_role` nunca no código da aplicação") | A ação exige senha e o e-mail digitado antes de chamar a função. |
| Reaplicar exclusões ao restaurar backup | ADR-014 § 5 ("o mecanismo… fica na SPEC-007 e no runbook") | Tabela interna `account_deletions` (só `uuid` e data), sem política, gravada pela função (§ 5.3). |
| Ping diário contra a pausa de 7 dias | ADR-014 § 4 (R-6: "detalhe na SPEC-007") | Cron da Vercel (1 por dia no Hobby) chama `/api/keepalive`, protegido por `CRON_SECRET`. |
| `check:prod` invertido: cadastro ligado, confirmação exigida, CAPTCHA ligado, escrita anônima negada | ADR-014 § 7; SPEC-002 CA-12 | Sem criar conta real em produção: o CAPTCHA é verificado por uma tentativa de login com credenciais inexistentes e sem token (§ 5.2). |
| Dado mínimo; nada pessoal em logs da aplicação | ADR-014 § 5 | Só e-mail e senha no cadastro. `console.error` não recebe e-mail, senha nem token (CA-34). |
| Rotas em inglês | ADR-007; doc 06 § Nomenclatura ("Código em inglês: … rotas") | **Divergência:** o ADR-014, a análise (§ 1.3) e o pedido citam `/cadastro`, `/privacidade` e `/termos`. As rotas atuais são `/login`, `/settings` e `/topics`. Esta spec usa `/signup`, `/privacy`, `/terms`, `/forgot-password`, `/reset-password` e `/auth/confirm`, que seguem o ADR-007, e deixa a escolha ao dono (P-1). Os textos da interface continuam em português. |
| Uma linha de `settings` por usuário, criada no login | SPEC-001 § 5.3; `ensureSettings` | Continua. O primeiro login depois da confirmação cria a linha e grava os consentimentos do cadastro. |
| Expandir e contrair; migração aplicada antes do merge; RLS e pgTAP em toda tabela | doc 06 § Banco | A migração é compatível com o código atual: nenhum código de produção escreve em referência, e todos os `user_id` existentes são do dono (CA-6 confere órfãos antes). |
| Domínio puro, Zod em toda entrada, resultado tipado | doc 06 | § 5.2. |
| Interface AA, teclado, 360 px, componente novo em `design/` antes do código | doc 05; doc 06 § Interface | § 5.4. Cadastro, login, recuperação e exclusão passam a **exigir JavaScript** em produção por causa do Turnstile (P-6). |

## 3. Escopo
**Dentro:**
- **Migração de segurança** (§ 5.3): troca das políticas de escrita das 10 tabelas de referência por `read_<t>` só de `select`, revogação de `insert`/`update`/`delete` para `anon` e `authenticated`; FKs `user_id → auth.users on delete cascade` nas 10 tabelas pessoais, com checagem de órfãos e `not valid` + `validate`; índices de `user_id` que faltam; tabela `consents`; tabela interna `account_deletions`; função `delete_my_account()`.
- **Cadastro** (`/signup`): e-mail, senha (mínimo 12, P-3), confirmação da senha, caixa de aceite dos termos e da política (com links e versões), Turnstile; mensagem única de "verifique seu e-mail", sem revelar se o e-mail já existe; reenvio do e-mail de confirmação com espera de 60 s.
- **Confirmação de e-mail** (`/auth/confirm`, *route handler*): troca o `token_hash` por sessão (`verifyOtp`) e redireciona; link inválido ou vencido mostra o motivo e oferece reenvio.
- **Recuperação de senha:** `/forgot-password` (e-mail + Turnstile, resposta única) e `/reset-password` (nova senha, com a sessão aberta pelo link).
- **Login** com Turnstile e mensagem para e-mail não confirmado; aviso de conta excluída.
- **Controle de acesso:** rotas só para visitante (`/login`, `/signup`, `/forgot-password`), rotas abertas a todos (`/privacy`, `/terms`, `/auth/confirm`, `/api/keepalive`) e o portão de consentimento nas rotas do aplicativo.
- **Páginas públicas** `/privacy` e `/terms`, com texto versionado no repositório, versão e data visíveis; teste que obriga a subir a versão quando o texto muda.
- **Portão de consentimento** (`/consent`): quem não aceitou a versão vigente vê só essa tela (com links para exportar dados e excluir a conta) até aceitar.
- **Configurações > Conta** (seção nova, `PageSection`): e-mail da conta, versões aceitas com data, "Exportar meus dados (JSON)" e "Excluir minha conta" (página de confirmação `/settings/account/delete`).
- **Exportação** (`GET /settings/account/export`): arquivo JSON com a conta (e-mail, datas) e todas as linhas das tabelas pessoais e filhas do usuário, paginadas.
- **Exclusão** com senha, e-mail digitado e Turnstile; chama `delete_my_account()`, encerra a sessão e leva ao login com aviso.
- **Ping diário** (`vercel.json` + `/api/keepalive`).
- **`check:prod` invertido** e checagem de escrita anônima negada; `public-tables` com a classificação das tabelas.
- **Testes reescritos:** `public-signup.int.test.ts`, `rls.test.sql` (escrita negada em referência, catálogo, FKs), pgTAP novo `account.test.sql`; pgTAP existentes passam a criar os usuários em `auth.users` (exigência das FKs).
- **Configuração do Auth:** `supabase/config.toml` (local) e checklist do painel (produção): cadastro, confirmação, senha mínima, SMTP, modelos de e-mail em português, Turnstile, URLs de redirecionamento.
- **Documentação** (na implementação): docs 01 (usuário), 02, 03 (regra de RLS por bloco, FKs, `consents`, `account_deletions`, 23 tabelas), 06 (rotas abertas e de visitante; módulo `account`), 07 (jornadas 10 e 11, pgTAP novo, `check:prod`), 08 (consentimento, conta, exclusão), runbooks de implantação e de backup (restauração com reaplicação das exclusões), `README.md`, `CLAUDE.md` e agentes ("uso pessoal" sai), `CHANGELOG.md`.

**Fora (fica para depois):**
- Login com Google e link mágico (Q-2, opção b numa spec futura).
- Troca de e-mail e troca de senha com a sessão aberta (a recuperação cobre a troca de senha).
- Exclusão automática de contas inativas e aviso por e-mail (Q-5): rotina do administrador numa spec própria; aqui só a política de privacidade declara o prazo decidido.
- Medição do tamanho do banco e desligamento do cadastro a 70% (ADR-014 § 4): rotina local do runbook, sem código nesta spec.
- Tela de administração e papel `admin` (ADR-014 § 3).
- Importação de um arquivo exportado (a exportação é só para o titular levar os dados).
- Mudança dos pesos padrão vistos por usuários novos: até a SPEC-009, quem se cadastrar vê no mapa os pesos padrão do seed (risco em § 7).

## 4. Critérios de aceite

### 4.1 Regras de domínio
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado as versões vigentes `{ terms: '2026-12-10', privacy_policy: '2026-12-10' }`, quando chamo `consentStatus` com os aceites do usuário, então: com as duas versões vigentes aceitas → `{ ok: true }`; sem nenhum aceite → `{ ok: false, missing: ['privacy_policy', 'terms'] }` (ordem estável); com `terms` antigo e `privacy_policy` vigente → `missing: ['terms']`; aceite de versão **posterior** à vigente (texto revertido) não conta como vigente. | unitário |
| CA-2 | Dado `decideAccess`, então: visitante em `/signup`, `/forgot-password` ou `/login` → segue; autenticado nessas rotas → vai para `/`; visitante ou autenticado em `/privacy`, `/terms`, `/auth/confirm?token_hash=…` e `/api/keepalive` → segue; visitante em `/reset-password` ou `/settings/account/export` → `/login?next=…`; `/signupx` e `/privacy-old` não são tratadas como rotas públicas (comparação por segmento, como hoje). | unitário |
| CA-3 | Dado `decideConsentGate` com o caminho e o estado de consentimento, então: consentimento em dia → segue em qualquer rota; pendente → `/consent` para `/`, `/topics` e `/settings`; pendente → segue em `/consent`, `/settings/account/export` e `/settings/account/delete` (direitos do titular). | unitário |
| CA-4 | Dado `resendWaitSeconds(lastSentAt, now)`, então devolve 0 sem envio anterior, 60 logo após o envio, 1 a 59 s depois e 0 a partir de 60 s (limite exato), com `now` injetado. | unitário |
| CA-5 | Dado os esquemas Zod: cadastro rejeita e-mail inválido ("Informe um e-mail válido."), senha com 11 caracteres ("Use pelo menos 12 caracteres."), senha com mais de 72 bytes, confirmação diferente ("As senhas não conferem."), aceite ausente ("Para criar a conta, aceite os Termos de uso e a Política de privacidade.") e token do CAPTCHA vazio quando o CAPTCHA está ligado; exclusão rejeita e-mail digitado diferente do da conta (comparação sem diferenciar maiúsculas e sem espaços nas pontas) e senha vazia; nova senha segue a mesma regra do cadastro. | unitário |

### 4.2 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-6 | Dado um banco com uma linha em `answers` cujo `user_id` não existe em `auth.users`, quando a migração roda, então ela falha com a mensagem `orphan rows in answers` e nada é aplicado; dado um banco sem órfãos, então as 10 FKs são criadas `not valid`, validadas, e cada uma é `on delete cascade` para `auth.users(id)`. | pgTAP (estrutura) + ensaio manual no passo 2 de § 5.5 |
| CA-7 | Dado o usuário A autenticado, quando tenta `insert`, `update` e `delete` em cada uma das 10 tabelas de referência e conteúdo, então o `insert` falha com `42501` e `update`/`delete` não alteram nenhuma linha (conferido como dono depois); `select` continua devolvendo as linhas do seed; o anônimo não lê nem grava nada. | pgTAP (`rls.test.sql`) |
| CA-8 | Dado o catálogo do banco, quando o teste percorre `pg_tables` e `pg_policies`, então falha se: alguma tabela de `public` estiver sem RLS; alguma tabela com coluna `user_id` não tiver política de dono **e** FK para `auth.users` com `on delete cascade`; alguma tabela de referência tiver política que não seja só `select` para `authenticated`; `anon` ou `authenticated` tiverem privilégio de `insert`, `update` ou `delete` numa tabela de referência; alguma tabela não estiver em exatamente uma das listas (pessoal, filha, referência, interna). | pgTAP (`rls.test.sql`) |
| CA-9 | Dado os usuários A e B com linhas em **todas** as tabelas pessoais e filhas (inclusive `consents`), quando A consulta, insere, atualiza e apaga, então A só enxerga e altera as próprias linhas, não grava linha com `user_id` de B nem filha de pai de B. | pgTAP (`rls.test.sql`) |
| CA-10 | Dado `consents`, então: `document` só aceita `terms` e `privacy_policy`; `version` só aceita `AAAA-MM-DD`; `(user_id, document, version)` é único; `accepted_at` é sempre `now()` da gravação, mesmo que o cliente envie outro valor; A insere o próprio aceite, mas `update` e `delete` de A não alteram nenhuma linha (só a exclusão da conta apaga). | pgTAP (`account.test.sql`) |
| CA-11 | Dado A com linhas em todas as tabelas pessoais e filhas e B com as mesmas, quando A chama `delete_my_account()`, então: a linha de A em `auth.users` some; nenhuma linha de A sobra em nenhuma tabela pessoal ou filha; as linhas de B e as de referência continuam iguais; `account_deletions` ganha uma linha com o `uuid` de A e a data. | pgTAP (`account.test.sql`) |
| CA-12 | Dado `delete_my_account()`, então: o anônimo não tem `execute` (`42501`); `public` não tem `execute`; chamada com `auth.uid()` nulo como `authenticated` falha com `42501`; a função é `security definer` com `search_path` vazio; `account_deletions` tem RLS ativa, nenhuma política e nenhum privilégio para `anon` e `authenticated`. | pgTAP (`account.test.sql`) |

### 4.3 Cadastro, confirmação, login e recuperação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-13 | Dado o Supabase local, quando alguém chama `auth.signUp` com a chave publicável e senha de 12 caracteres, então o usuário é criado sem e-mail confirmado, sem sessão, com as versões aceitas em `user_metadata`, e um e-mail de confirmação chega ao servidor de e-mail local; `signInWithPassword` antes da confirmação falha com `email_not_confirmed`; depois da confirmação, entra. Com senha de 11 caracteres → `weak_password` e nenhum usuário criado. Com um e-mail já cadastrado → nenhum erro, nenhum usuário novo e nenhuma diferença na resposta que revele a existência da conta. | integração (`public-signup.int.test.ts`, reescrito) |
| CA-14 | Dado `/signup` com JavaScript, quando preencho e-mail, senha, confirmação, marco o aceite, o Turnstile responde e envio, então vejo "Enviamos um link de confirmação para seu@email. Abra o e-mail e confirme para entrar. O link vale por 24 horas." com o botão "Reenviar e-mail"; a mesma mensagem aparece para um e-mail já cadastrado. | E2E (jornada 10) + componente |
| CA-15 | Dado o e-mail de confirmação (lido no servidor de e-mail local), quando abro o link, então `/auth/confirm` cria a sessão e chega em `/`, com o portão de consentimento já satisfeito pelos aceites do cadastro (as duas linhas existem em `consents`, com as versões de `user_metadata`) e a linha de `settings` criada; abrir o mesmo link de novo, ou um link com `token_hash` alterado, leva a `/login?confirm_error=1` com "Este link de confirmação é inválido ou já foi usado. Entre ou peça um novo e-mail." | E2E (jornada 10) + integração |
| CA-16 | Dado "Reenviar e-mail", quando aciono, então o botão fica desabilitado com a contagem "Reenviar em 60 s" (anunciada só no início e no fim, sem anunciar cada segundo); dado o erro de limite do Auth (`over_email_send_rate_limit`), então aparece "Muitos e-mails enviados agora. Tente de novo em alguns minutos." sem detalhe técnico. | componente + integração (cliente simulado) |
| CA-17 | Dado `/login` com um usuário de e-mail não confirmado, quando entro, então aparece "Confirme seu e-mail antes de entrar." com o link "Reenviar e-mail de confirmação"; credenciais erradas continuam com "E-mail ou senha incorretos." (SPEC-001); falha do CAPTCHA mostra "Não foi possível confirmar que você não é um robô. Tente de novo." e reinicia o widget. | componente + integração (cliente simulado) |
| CA-18 | Dado `/forgot-password`, quando informo qualquer e-mail (cadastrado ou não) e envio, então vejo "Se houver uma conta com esse e-mail, você vai receber um link para criar uma nova senha."; o e-mail de recuperação chega só para o cadastrado; o link abre `/reset-password` com sessão; ao salvar uma senha válida, aparece "Senha alterada." e sigo para `/`; com a senha antiga o login falha e com a nova entra. Sem sessão, `/reset-password` leva ao login. | E2E (jornada 10) + integração |
| CA-19 | Dado `/signup`, `/login`, `/forgot-password` e `/reset-password`, então cada página tem `h1` único ("Criar conta", "Entrar", "Recuperar senha", "Criar nova senha"), links entre si ("Criar conta", "Já tenho conta", "Esqueci minha senha"), campos com rótulo, `autocomplete` correto (`email`, `new-password`, `current-password`), mensagens de erro ligadas por `aria-describedby`, resumo de erro que recebe o foco, e a orientação de senha "Use pelo menos 12 caracteres. Uma frase longa é mais fácil de lembrar e mais difícil de adivinhar." | componente + E2E (jornada 10) |
| CA-20 | Dado o ambiente sem `TURNSTILE_SITE_KEY` (local e E2E), então os formulários não carregam o script da Cloudflare e enviam sem token; dado o ambiente com a chave, então o widget aparece antes do botão de envio, com rótulo acessível, e o envio sem token mostra "Confirme que você não é um robô." sem chamar o Auth. Sem JavaScript e com a chave, os formulários mostram "Ative o JavaScript para entrar ou criar conta." (P-6). | componente |

### 4.4 Consentimento, termos e privacidade
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-21 | Dado `/privacy` e `/terms` sem sessão e com sessão, então abrem com `h1` ("Política de privacidade", "Termos de uso"), a linha "Versão de 10/12/2026" (data da versão vigente) e o texto completo; a política cobre controlador e contato (Q-4), dados coletados, finalidades, bases legais, operadores (Supabase, Vercel, Cloudflare, provedor de SMTP), região dos dados, retenção (conta, backups em até cerca de 8 semanas, contas inativas conforme Q-5), direitos do titular e como exercê-los (exportar, excluir, contato) e cookies (sessão, tema, aviso de pesos). | componente + E2E (jornada 10) |
| CA-22 | Dado o texto de `/privacy` ou `/terms` alterado sem mudar a versão, quando `npm test` roda, então o teste de integridade falha com "O texto de privacy mudou: suba a versão em legal-documents.ts" (versão e `sha256` do texto registrados juntos). | unitário |
| CA-23 | Dado um usuário cujo último aceite de `terms` é anterior à versão vigente, quando abre qualquer rota do aplicativo, então vai para `/consent`, que mostra os documentos pendentes com links, a caixa "Li e aceito…" e "Aceitar e continuar", além dos links "Exportar meus dados" e "Excluir minha conta"; ao aceitar, grava as linhas pendentes em `consents` e volta para o destino original (`?next=`, validado por `safeReturnPath`); sem marcar a caixa, mostra o erro e não grava. | E2E (jornada 10) + integração |
| CA-24 | Dado o dono (conta anterior a esta spec, sem nenhuma linha em `consents`), quando entra depois da implantação, então passa pelo portão de consentimento uma vez e depois usa o aplicativo normalmente. | integração + checklist manual (§ 5.5) |

### 4.5 Conta: exportação e exclusão
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-25 | Dado `/settings`, então há a seção "Conta" (`h2`), depois das seções existentes e antes de "Aparência", com o e-mail da conta, "Termos de uso aceitos em 10/12/2026 (versão 10/12/2026)" e o mesmo para a política, o botão "Exportar meus dados (JSON)" e o link "Excluir minha conta". | componente + E2E (jornada 11) |
| CA-26 | Dado A com linhas em todas as tabelas pessoais e filhas e B com outras, quando A baixa a exportação, então a resposta é `200`, `Content-Type: application/json`, `Content-Disposition: attachment; filename="gabarita-dados-AAAA-MM-DD.json"`, `Cache-Control: no-store`; o arquivo valida contra `exportFileSchema`, tem `format: 'gabarita-export'`, `version: 1`, a data da exportação, o e-mail de A e uma chave por tabela pessoal e filha com **todas** as linhas de A (inclusive mais de 1.000 linhas numa tabela, por paginação) e nenhuma de B. Sem sessão → redireciona ao login. | integração + E2E (jornada 11) |
| CA-27 | Dado a lista de tabelas de `database.types.ts` classificada em `scripts/public-tables.ts`, quando o teste roda, então toda tabela pessoal e filha está em `EXPORTED_TABLES` e nenhuma de referência ou interna está; uma tabela pessoal nova sem entrada faz o teste falhar. | unitário |
| CA-28 | Dado `/settings/account/delete`, então a página explica o que é apagado ("Todos os seus dados: alvos, plano, respostas, cartões, configurações e aceites. Não dá para desfazer.") e o prazo dos backups ("Cópias de segurança são apagadas em até 8 semanas."), oferece "Exportar meus dados antes" e pede o e-mail da conta, a senha e o Turnstile; com e-mail diferente → "Digite o e-mail desta conta para confirmar."; senha errada → "Senha incorreta." e nada é apagado. | componente + integração |
| CA-29 | Dado a confirmação correta, quando aciono "Excluir minha conta definitivamente", então `delete_my_account()` roda, a sessão é encerrada, chego em `/login?account_deleted=1` com "Sua conta e seus dados foram excluídos." (`role="status"`), entrar com as mesmas credenciais falha com "E-mail ou senha incorretos." e o mesmo e-mail pode se cadastrar de novo. | E2E (jornada 11) + integração |
| CA-30 | Dado falha do banco na exportação, no aceite ou na exclusão (cliente simulado), então a exportação devolve `500` com uma página de erro em português sem detalhe técnico, o aceite mostra "Não foi possível registrar o aceite. Tente de novo." e a exclusão mostra "Não foi possível excluir a conta agora. Nada foi apagado. Tente de novo." | integração (cliente simulado) |

### 4.6 Produção, ping e acessibilidade
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-31 | Dado `checkProduction` com `fetch` simulado, então passa só quando: `/auth/v1/settings` tem `disable_signup: false`, `mailer_autoconfirm: false` e `external.email: true`; `POST /auth/v1/token?grant_type=password` com e-mail inexistente e sem token devolve `error_code: 'captcha_failed'` (com `invalid_credentials` a checagem falha com "CAPTCHA desligado"); `POST /rest/v1/<t>` com corpo `{}` e a chave publicável devolve 401 ou 403 para cada tabela de referência; a leitura anônima de cada tabela continua negada ou vazia; `/signup` responde 200 e contém o contêiner do Turnstile com `data-sitekey`. A checagem de cadastro desligado sai. | unitário (`check-production.test.ts`) |
| CA-32 | Dado `/api/keepalive`, então: sem `Authorization: Bearer <CRON_SECRET>` → 401 sem consultar o Supabase; com o segredo → faz uma requisição a `/auth/v1/health` e devolve `200 { ok: true }`; com falha do Supabase → `503 { ok: false }`; `vercel.json` agenda a rota uma vez por dia. | unitário + integração (rota com `fetch` simulado) |
| CA-33 | Dado `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/consent`, `/privacy`, `/terms`, `/settings` (seção Conta) e `/settings/account/delete`, nos temas claro e escuro e em 360 px, então o axe não acha violação séria nem crítica, não há rolagem horizontal, alvos de toque têm 44 × 44 px e tudo é operável por teclado com foco visível, em ordem lógica. | E2E (jornadas 10 e 11) |
| CA-34 | Dado as ações de cadastro, login, recuperação, aceite e exclusão, quando falham, então o que vai para `console.error` tem o código do erro, sem e-mail, senha, token do CAPTCHA nem `token_hash`. | revisão + unitário (espião em `console.error`) |
| CA-35 | Dado a implantação (§ 5.5), então: a migração foi aplicada antes do merge, com a consulta de órfãos zerada e o backup feito; `npm run db:test:remote` passou; o código foi publicado com o cadastro ainda desligado; SMTP, modelos, Turnstile e URLs foram configurados e o dono testou a recuperação de senha; só então o cadastro foi ligado e `npm run check:prod` passou com as checagens novas; um cadastro real com um e-mail secundário do dono foi confirmado e excluído pela interface. | manual (checklist no PR) + pgTAP remoto |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/auth/domain/decide-access.ts` (+ teste) | Alterar | `GUEST_ONLY_ROUTES`, `OPEN_ROUTES`; `decideAccess` com as três classes (CA-2) |
| domain | `src/modules/auth/domain/resend-wait.ts` (+ teste) | Criar | `resendWaitSeconds` (CA-4) |
| domain | `src/modules/account/domain/legal-documents.ts` (+ teste) | Criar | `LEGAL_DOCUMENTS` (versão e `sha256` do texto), `consentStatus` (CA-1, CA-22) |
| domain | `src/modules/account/domain/consent-gate.ts` (+ teste) | Criar | `decideConsentGate` (CA-3) |
| domain | `src/modules/account/domain/export-file.ts` (+ teste) | Criar | `buildExportFile`, tipo `ExportFile` (CA-26) |
| domain | `src/modules/account/domain/index.ts` | Criar | API pura do domínio |
| data | `src/modules/account/data/consents-repository.ts` (+ `.int.test.ts`) | Criar | `readConsents`, `insertConsents` |
| data | `src/modules/account/data/export-repository.ts` (+ `.int.test.ts`) | Criar | `readAllRows(client, table)` com paginação de 1.000 em 1.000, ordem pela chave (CA-26) |
| data | `src/modules/account/data/exported-tables.ts` | Criar | `EXPORTED_TABLES` (pessoais e filhas), com a coluna de ordenação |
| data | `src/modules/account/data/account-repository.ts` (+ `.int.test.ts`) | Criar | `deleteMyAccount(client)` (chama a função), `readAccountSummary` |
| actions | `src/modules/auth/actions/signup-schema.ts` (+ teste), `signup.ts` (+ `.int.test.ts`) | Criar | Cadastro (CA-5, CA-13, CA-14) |
| actions | `src/modules/auth/actions/resend-confirmation.ts` (+ `.int.test.ts`) | Criar | Reenvio (CA-16) |
| actions | `src/modules/auth/actions/password-recovery-schema.ts` (+ teste), `request-password-reset.ts`, `reset-password.ts` (+ `.int.test.ts`) | Criar | CA-18 |
| actions | `src/modules/auth/actions/login.ts`, `login-schema.ts` (+ testes) | Alterar | Token do CAPTCHA, `email_not_confirmed`, `captcha_failed`, gravação dos consentimentos do cadastro no primeiro login (`recordSignupConsents`) (CA-15, CA-17) |
| actions | `src/modules/account/actions/accept-consents.ts` (+ schema, `.int.test.ts`) | Criar | `'use server'`, aceite no portão (CA-23) |
| actions | `src/modules/account/actions/get-account-gate.ts` | Criar | Leitor de servidor: estado de consentimento para o *layout* (CA-23, CA-24) |
| actions | `src/modules/account/actions/get-account-summary.ts` | Criar | Leitor de servidor para a seção Conta (CA-25) |
| actions | `src/modules/account/actions/export-my-data.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor usado pelo *route handler* (CA-26) |
| actions | `src/modules/account/actions/delete-account-schema.ts` (+ teste), `delete-account.ts` (+ `.int.test.ts`) | Criar | `'use server'`: Zod, reautenticação com senha e CAPTCHA, função, `signOut`, redirecionamento (CA-28 a CA-30) |
| components | `src/modules/auth/components/SignupForm.tsx`, `ResendConfirmation.tsx`, `ForgotPasswordForm.tsx`, `ResetPasswordForm.tsx` (+ testes) | Criar | Formulários (CA-14, CA-16, CA-18, CA-19) |
| components | `src/modules/auth/components/LoginForm.tsx` (+ teste) | Alterar | Turnstile, mensagens novas, links "Criar conta" e "Esqueci minha senha", aviso de conta excluída (CA-17, CA-29) |
| components | `src/modules/account/components/ConsentForm.tsx`, `AccountSection.tsx`, `DeleteAccountForm.tsx` (+ testes) | Criar | Portão, seção Conta, confirmação de exclusão (CA-23, CA-25, CA-28) |
| components | `src/modules/account/components/PrivacyPolicy.tsx`, `TermsOfUse.tsx` | Criar | Textos versionados (CA-21, CA-22) |
| módulo | `src/modules/auth/index.ts`, `src/modules/account/index.ts` | Alterar/Criar | APIs públicas (§ 5.2) |
| shared/ui | `src/shared/ui/TurnstileWidget.tsx` (+ teste) | Criar | Carrega o script só com chave; expõe o token num campo oculto `cf-turnstile-response`; `reset()` após erro (CA-20) |
| shared | `src/shared/supabase/site-url.ts` | Criar | URL pública do site para `emailRedirectTo` e `redirectTo` (variável de servidor `SITE_URL`) |
| app | `src/app/(public)/signup/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `privacy/page.tsx`, `terms/page.tsx` (+ testes de página) | Criar | Rotas públicas (CA-14, CA-18, CA-21) |
| app | `src/app/(public)/login/page.tsx` | Alterar | Avisos `confirm_error`, `account_deleted` |
| app | `src/app/auth/confirm/route.ts` (+ teste) | Criar | `verifyOtp` e redirecionamento (CA-15) |
| app | `src/app/consent/page.tsx` | Criar | Portão de consentimento, fora da casca (CA-23) |
| app | `src/app/(app)/layout.tsx` | Alterar | Lê `getAccountGate` e aplica `decideConsentGate` antes de renderizar (CA-23) |
| app | `src/app/(app)/settings/page.tsx` | Alterar | Seção "Conta" antes de "Aparência" (CA-25) |
| app | `src/app/(app)/settings/account/export/route.ts`, `settings/account/delete/page.tsx` | Criar | Exportação e confirmação de exclusão (CA-26, CA-28) |
| app | `src/app/api/keepalive/route.ts` (+ teste), `vercel.json` | Criar/Alterar | Ping diário (CA-32) |
| proxy | `src/proxy.ts` | Alterar | Nada além do `decideAccess` novo; `/api/keepalive` continua passando pelo *matcher* e é rota aberta |
| banco | `supabase/migrations/<timestamp>_reference_read_only_and_account.sql` | Criar | § 5.3 |
| banco | `supabase/config.toml`, `supabase/templates/confirmation.html`, `recovery.html` | Alterar/Criar | Cadastro ligado, confirmação, senha 12, modelos em português com `token_hash`, URLs de redirecionamento, CAPTCHA desligado no local (§ 5.3) |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `supabase/tests/rls.test.sql` | Alterar | Escrita negada em referência, catálogo, FKs, 23 tabelas + interna (CA-7 a CA-9) |
| testes | `supabase/tests/account.test.sql` | Criar | CA-10 a CA-12 |
| testes | `supabase/tests/exam_weights.test.sql`, `topic_views.test.sql`, `settings_theme.test.sql`, `schema_constraints.test.sql` | Alterar | Criar os usuários fictícios em `auth.users` antes de inserir dados (FKs) |
| testes | `src/modules/auth/public-signup.int.test.ts` | Reescrever | CA-13 |
| testes | `tests/factories/users.ts`, `tests/factories/mailbox.ts` | Alterar/Criar | `deleteUser` sem apagar `settings` antes (cascata); leitura do servidor de e-mail local (Mailpit, porta 54324) para pegar os links |
| testes | `tests/e2e/journey-10-signup.spec.ts`, `journey-11-account.spec.ts`, `tests/e2e/pages/SignupPage.ts`, `AccountPage.ts` | Criar | Jornadas 10 e 11 |
| testes | `tests/e2e/journey-01-login.spec.ts`, `LoginPage.ts` | Alterar | Links novos; sem afrouxar as verificações atuais |
| scripts | `scripts/check-production.ts` (+ teste), `scripts/public-tables.ts` (+ teste) | Alterar | CA-27, CA-31 |
| design | `design/components.css`, doc 05 | Alterar | `gb-turnstile`, `gb-legal` (página de texto longo), bloco de perigo da exclusão (`gb-danger-zone`) antes do código |
| docs | ver § 3 | Alterar | |

**Por que um módulo `account` novo:** consentimento, exportação e exclusão tratam da conta como um todo e leem todas as tabelas pessoais; colocá-los em `auth` misturaria sessão com dados de estudo, e em `settings` faria esse módulo conhecer as tabelas de todos os outros. `auth` fica com identidade e sessão (cadastro, login, confirmação, recuperação); `account`, com o que a LGPD exige do titular.

### 5.2 Contratos

```ts
// src/modules/auth/domain/decide-access.ts
export const LOGIN_ROUTE = '/login';
/** Only for visitors; an authenticated user is sent home. */
export const GUEST_ONLY_ROUTES: readonly string[] = ['/login', '/signup', '/forgot-password'];
/** For everyone, with or without a session. */
export const OPEN_ROUTES: readonly string[] = ['/privacy', '/terms', '/auth/confirm', '/api/keepalive'];
export function decideAccess(input: { path: string; authenticated: boolean }): AccessDecision; // CA-2

// src/modules/auth/domain/resend-wait.ts
export const RESEND_INTERVAL_SECONDS = 60;
export function resendWaitSeconds(lastSentAt: Date | null, now: Date): number; // 0..60
```

```ts
// src/modules/account/domain/legal-documents.ts
export const LEGAL_DOCUMENT_KINDS = ['privacy_policy', 'terms'] as const;   // = enum legal_document
export type LegalDocumentKind = (typeof LEGAL_DOCUMENT_KINDS)[number];
/** Version = publication date (YYYY-MM-DD). textSha256 pins the text to the version (CA-22). */
export type LegalDocument = { kind: LegalDocumentKind; version: string; textSha256: string };
export const LEGAL_DOCUMENTS: Readonly<Record<LegalDocumentKind, LegalDocument>>;
export type AcceptedConsent = { document: LegalDocumentKind; version: string };
export function consentStatus(
  accepted: ReadonlyArray<AcceptedConsent>,
  current: Readonly<Record<LegalDocumentKind, { version: string }>>,
): { ok: true } | { ok: false; missing: ReadonlyArray<LegalDocumentKind> };

// src/modules/account/domain/consent-gate.ts
/** Paths a user with pending consent may still open: data subject rights do not wait for acceptance. */
export const CONSENT_EXEMPT_ROUTES: readonly string[] = ['/consent', '/settings/account/export', '/settings/account/delete'];
export function decideConsentGate(input: {
  path: string;
  consent: ReturnType<typeof consentStatus>;
}): { type: 'continue' } | { type: 'redirect'; destination: string };   // '/consent?next=…'

// src/modules/account/domain/export-file.ts
export const EXPORT_FORMAT = 'gabarita-export';
export const EXPORT_VERSION = 1;
export type ExportFile = {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;                                   // ISO 8601, from the injected now
  account: { id: string; email: string; createdAt: string; emailConfirmedAt: string | null; lastSignInAt: string | null };
  tables: Readonly<Record<string, ReadonlyArray<Record<string, unknown>>>>;
};
export function buildExportFile(input: {
  account: ExportFile['account'];
  tables: ExportFile['tables'];
  now: Date;
}): ExportFile;
```

```ts
// src/modules/auth/actions/signup-schema.ts
import { z } from 'zod';
export const MIN_PASSWORD_LENGTH = 12;                  // P-3; equals the Auth setting
const MAX_PASSWORD_BYTES = 72;                          // bcrypt limit used by Supabase Auth
export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, { error: 'Use pelo menos 12 caracteres.' })
  .refine((value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES, {
    error: 'Use no máximo 72 caracteres.',
  });
export const signupSchema = z
  .object({
    email: z.string().trim().pipe(z.email({ error: 'Informe um e-mail válido.' })),
    password: passwordSchema,
    passwordConfirmation: z.string(),
    acceptLegal: z.literal('on', {
      error: 'Para criar a conta, aceite os Termos de uso e a Política de privacidade.',
    }),
    captchaToken: z.string().trim().optional(),          // required when TURNSTILE_SITE_KEY is set (checked in the action)
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    path: ['passwordConfirmation'],
    error: 'As senhas não conferem.',
  });
export type SignupState =
  | { status: 'idle' }
  | { status: 'sent'; email: string }                   // same state for a new and an existing e-mail
  | { status: 'error'; message?: string; fields?: Partial<Record<'email' | 'password' | 'passwordConfirmation' | 'acceptLegal', string>>; email: string };

// src/modules/auth/actions/signup.ts
'use server';
export async function signup(previous: SignupState, formData: FormData): Promise<SignupState>;
// Zod → auth.signUp({ email, password, options: { captchaToken, emailRedirectTo: `${SITE_URL}/auth/confirm?next=/`,
//   data: { accepted_legal: { terms: <version>, privacy_policy: <version> } } } })
// Errors: captcha_failed, weak_password, over_email_send_rate_limit, signup_disabled ("O cadastro está fechado no momento."),
// anything else → generic message. Never logs the e-mail.

// src/modules/auth/actions/login.ts (changes)
// After signInWithPassword and ensureSettings: recordSignupConsents(client, user) inserts the versions found in
// user_metadata.accepted_legal when the user has no consents row yet (validated with Zod; unknown shape = nothing recorded).
// New error mapping: email_not_confirmed, captcha_failed.

// src/modules/auth/actions/resend-confirmation.ts
'use server';
export async function resendConfirmation(previous: ResendState, formData: FormData): Promise<ResendState>;
export type ResendState = { status: 'idle' } | { status: 'sent'; sentAt: string } | { status: 'error'; message: string };

// src/modules/auth/actions/request-password-reset.ts / reset-password.ts
'use server';
export async function requestPasswordReset(previous: RecoveryState, formData: FormData): Promise<RecoveryState>;
// resetPasswordForEmail(email, { captchaToken, redirectTo: `${SITE_URL}/auth/confirm?next=/reset-password` }); same reply for any e-mail
export async function resetPassword(previous: ResetPasswordState, formData: FormData): Promise<ResetPasswordState>;
// auth.getUser (no session → /login); passwordSchema + confirmation; auth.updateUser({ password })
```

```ts
// src/app/auth/confirm/route.ts
export async function GET(request: NextRequest): Promise<NextResponse>;
// token_hash + type ('email' | 'recovery') validated with Zod; verifyOtp; next via safeReturnPath;
// failure → /login?confirm_error=1
```

```ts
// src/modules/account/actions/get-account-gate.ts (server only, no 'use server')
export function getAccountGate(client: DbClient, userId: string): Promise<LoadResult<{ consent: ReturnType<typeof consentStatus> }>>;
// SPEC-009 adds the onboarding state to the same reader (one query per layout render).

// src/modules/account/actions/accept-consents.ts
'use server';
export const acceptConsentsSchema = z.object({ accept: z.literal('on'), next: z.string().optional() });
export async function acceptConsents(previous: ConsentFormState, formData: FormData): Promise<ConsentFormState>;
// inserts only the pending documents with the current versions; on conflict do nothing; redirect(safeReturnPath(next))

// src/modules/account/actions/export-my-data.ts (server only)
export function exportMyData(client: DbClient, user: User, now: Date): Promise<LoadResult<ExportFile>>;

// src/modules/account/actions/delete-account-schema.ts
export const deleteAccountSchema = z.object({
  confirmEmail: z.string().trim(),
  password: z.string().min(1, { error: 'Informe a senha.' }),
  captchaToken: z.string().trim().optional(),
});
// src/modules/account/actions/delete-account.ts
'use server';
export async function deleteAccount(previous: DeleteAccountState, formData: FormData): Promise<DeleteAccountState>;
// 1. auth.getUser (no session → /login); 2. Zod; confirmEmail equals user.email (case-insensitive) else field error;
// 3. signInWithPassword({ email: user.email, password, options: { captchaToken } }) — wrong → "Senha incorreta.";
// 4. rpc('delete_my_account'); 5. signOut({ scope: 'local' }); 6. redirect('/login?account_deleted=1').

// src/modules/account/data/exported-tables.ts
/** Personal and child tables, with the column that orders the pages. A test compares it with public-tables.ts (CA-27). */
export const EXPORTED_TABLES: ReadonlyArray<{ table: PersonalOrChildTable; orderBy: string }>;

// src/modules/account/index.ts
export { getAccountGate, getAccountSummary, exportMyData, acceptConsents, deleteAccount };
export { ConsentForm, AccountSection, DeleteAccountForm, PrivacyPolicy, TermsOfUse };
export { decideConsentGate, LEGAL_DOCUMENTS } from './domain';
```

```ts
// scripts/public-tables.ts (changes)
export const PERSONAL_TABLES: readonly string[];   // tables with user_id (11 after this spec, consents included)
export const CHILD_TABLES: readonly string[];      // review_logs, mock_exam_questions
export const REFERENCE_TABLES: readonly string[];  // the 10 current ones; SPEC-008 adds its own
export const INTERNAL_TABLES: readonly string[];   // account_deletions
// Test: the union equals the tables in database.types.ts, with no table in two lists.

// scripts/check-production.ts (changes)
const authSettingsSchema = z.object({
  disable_signup: z.boolean(),
  mailer_autoconfirm: z.boolean(),
  external: z.object({ email: z.boolean() }),
});
async function checkSignupOpen(input: Input, fetchFn: FetchFn): Promise<ProductionCheck[]>;
/** Password grant for a non-existent address, without a captcha token: captcha_failed proves the captcha is on.
 *  Neither outcome creates a user or sends an e-mail (unlike a signUp attempt, SPEC-002 § 5.2). */
async function checkCaptchaRequired(input: Input, fetchFn: FetchFn): Promise<ProductionCheck[]>;
/** POST {} to each reference table with the publishable key: 401/403 expected; the empty row would also
 *  break NOT NULL columns, so nothing is written even if the grants were wrong. */
async function checkAnonymousWriteDenied(input: Input, table: string, fetchFn: FetchFn): Promise<ProductionCheck[]>;
async function checkSignupPage(appUrl: string, fetchFn: FetchFn): Promise<ProductionCheck[]>; // 200 + data-sitekey
```

```ts
// src/app/api/keepalive/route.ts
export async function GET(request: Request): Promise<Response>;
// Authorization must equal `Bearer ${process.env.CRON_SECRET}` (compared in constant time); then
// fetch(`${NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, { headers: { apikey } }) → 200 { ok: true } | 503 { ok: false }
```

**Variáveis de ambiente novas (servidor, sem `NEXT_PUBLIC_`):** `SITE_URL`, `TURNSTILE_SITE_KEY` (lida no servidor e passada como *prop* ao widget; é pública por natureza, mas assim o doc 06 § Segurança não muda), `CRON_SECRET`. A chave secreta do Turnstile fica só no painel do Supabase. O ADR-014 fala em `NEXT_PUBLIC_*` para a chave do site; a diferença é só de onde ela é lida (P-6 registra).

**Termos novos (glossário, antes do código):** consentimento = `consent` / `consents`; documento legal = `legal_document` (`terms`, `privacy_policy`); portão de consentimento = *consent gate*; conta = `account`; exclusão de conta = *account deletion* / `account_deletions`; exportação = *data export*; rota só de visitante = *guest-only route*; rota aberta = *open route*; manter ativo = *keepalive*.

**Mensagens (texto de interface):**
| Situação | Texto |
|---|---|
| Cadastro enviado | "Enviamos um link de confirmação para {e-mail}. Abra o e-mail e confirme para entrar. O link vale por 24 horas." |
| Cadastro fechado | "O cadastro está fechado no momento." |
| CAPTCHA | "Confirme que você não é um robô." · "Não foi possível confirmar que você não é um robô. Tente de novo." |
| Limite de e-mail | "Muitos e-mails enviados agora. Tente de novo em alguns minutos." |
| E-mail não confirmado | "Confirme seu e-mail antes de entrar." + "Reenviar e-mail de confirmação" |
| Link inválido | "Este link de confirmação é inválido ou já foi usado. Entre ou peça um novo e-mail." |
| Recuperação | "Se houver uma conta com esse e-mail, você vai receber um link para criar uma nova senha." · "Senha alterada." |
| Conta excluída | "Sua conta e seus dados foram excluídos." |
| Falha genérica | "Não foi possível concluir agora. Tente de novo em instantes." |

### 5.3 Banco
**Migração nova:** `supabase/migrations/<timestamp>_reference_read_only_and_account.sql` (timestamp maior que `20261119000000`).

```sql
-- Multi-user security: read-only reference tables, user_id foreign keys, consents and account deletion (SPEC-007, ADR-014).

-- 1. Reference and content: select only, no write policy, no write grant.
do $$
declare t text;
begin
  foreach t in array array['exam_boards','rubrics','exams','topics','subtopics','incidences',
                           'papers','questions','question_topics','essay_prompts'] loop
    execute format('drop policy %I on %I', 'authenticated_' || t, t);
    execute format('create policy %I on %I for select to authenticated using (true)', 'read_' || t, t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- 2. Every personal row belongs to an existing user and goes away with it.
--    Fails loudly instead of deleting rows nobody can explain.
do $$
declare t text; orphans bigint;
begin
  foreach t in array array['materials','settings','study_sessions','schedule_items','mock_exams',
                           'answers','cards','essays','ai_requests','exam_weights'] loop
    execute format('select count(*) from %I x where not exists (select 1 from auth.users u where u.id = x.user_id)', t)
      into orphans;
    if orphans > 0 then
      raise exception 'orphan rows in %: %', t, orphans;
    end if;
    -- not valid + validate: the check runs without blocking writes for the whole table scan.
    execute format('alter table %I add constraint %I foreign key (user_id) references auth.users(id) on delete cascade not valid',
                   t, t || '_user_id_fkey');
    execute format('alter table %I validate constraint %I', t, t || '_user_id_fkey');
  end loop;
end $$;

-- Cascade deletes and RLS filter by user_id; these tables had no index starting with it.
create index idx_materials_user   on materials (user_id);
create index idx_mock_exams_user  on mock_exams (user_id);
create index idx_cards_user       on cards (user_id);
create index idx_essays_user      on essays (user_id);
create index idx_ai_requests_user on ai_requests (user_id);

-- 3. Consents: the user appends; only account deletion removes.
create type legal_document as enum ('privacy_policy', 'terms');
create table consents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document    legal_document not null,
  version     text not null check (version ~ '^\d{4}-\d{2}-\d{2}$'),
  accepted_at timestamptz not null default now(),
  unique (user_id, document, version)
);
create function force_consent_time() returns trigger language plpgsql as $$
begin
  new.accepted_at := now();
  return new;
end $$;
create trigger trg_consents_time before insert on consents
  for each row execute function force_consent_time();
alter table consents enable row level security;
create policy owner_consents_select on consents for select to authenticated using (user_id = auth.uid());
create policy owner_consents_insert on consents for insert to authenticated with check (user_id = auth.uid());
comment on table consents is
  'Acceptance of each version of the terms and privacy policy (SPEC-007). Append-only for the user; '
  'accepted_at is set by the database. Removed only with the account.';

-- 4. Deleted accounts, to re-apply deletions after restoring a backup (runbook). No policy: only the owner role reads it.
create table account_deletions (
  deleted_user_id uuid primary key,
  deleted_at      timestamptz not null default now()
);
alter table account_deletions enable row level security;
revoke all on account_deletions from anon, authenticated;
comment on table account_deletions is
  'UUID and time of each self-deleted account. Read only by the administrator to re-apply deletions after a restore; '
  'rows older than the backup retention (8 weeks) are purged by the runbook (SPEC-007).';

-- 5. Self-service account deletion without service_role in the app.
create function delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.account_deletions (deleted_user_id) values (uid) on conflict do nothing;
  delete from auth.users where id = uid;   -- foreign keys cascade to every personal and child row
end $$;
revoke all on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
comment on function delete_my_account() is
  'Deletes the calling user from auth.users; ON DELETE CASCADE removes all personal data (SPEC-007, ADR-014).';
```

- **Compatível com o código em produção:** o código da `main` não escreve em referência (só o seed, como `postgres`), grava `user_id` sempre do usuário logado e não conhece `consents`, `account_deletions` nem a função. A checagem de órfãos impede a migração se algo inesperado existir; em produção todos os `user_id` são do dono.
- **Índices:** os cinco novos atendem a cascata e o filtro da RLS. As demais tabelas já têm índice que começa por `user_id` (`settings` e `exam_weights` pela chave primária; `study_sessions`, `schedule_items` e `answers` pelos índices compostos). `consents` usa o índice da restrição `unique`.
- **`delete from auth.users` pela função:** depende de o dono da função (o papel que aplica a migração) ter `delete` em `auth.users`. O pgTAP local prova; no remoto, o passo 4 de § 5.5 roda `account.test.sql` com `db:test:remote` (em transação com `rollback`). Se faltar o privilégio no remoto, a implementação para e o dono decide a alternativa sem `service_role` no Next.js (ADR-014 § 5).
- **pgTAP e as FKs:** os testes existentes usam `uuid` fictícios sem linha em `auth.users` (SPEC-001 § 5.3 apostava nisso). Com as FKs, cada teste insere antes os usuários fictícios em `auth.users` (`id`, `email`, `aud`, `role`, `instance_id`), como dono, dentro da transação.
- **Visões:** nenhuma muda.
- **Backup e restauração:** o `backup:verify` passa a restaurar dados com FKs entre `public` e `auth`; o ensaio de restauração é refeito na implantação. O runbook ganha: depois de restaurar, rodar `delete from auth.users where id in (<uuids de account_deletions do banco antigo posteriores ao backup>)` quando o banco antigo estiver acessível; quando não estiver, as exclusões feitas depois do último backup não podem ser reaplicadas e a política de privacidade diz isso. Purga mensal de `account_deletions` com mais de 8 semanas.
- **Auth local (`supabase/config.toml`):** `enable_signup = true`; `[auth.email] enable_confirmations = true`; `minimum_password_length = 12`; `site_url = "http://localhost:3000"`; `additional_redirect_urls` com `http://localhost:3000/auth/confirm`; `[auth.email.template.confirmation]` e `[auth.email.template.recovery]` apontando para `supabase/templates/*.html` (português, link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/`); `[auth.captcha]` **desligado** no local (testes sem rede; o CAPTCHA de produção é conferido pelo `check:prod`, CA-31).
- **Auth em produção (painel, checklist):** "Allow new users to sign up" (por último, § 5.5); "Confirm email" ligado; senha mínima 12; SMTP do provedor da Q-3 com remetente do domínio verificado; modelos de confirmação e recuperação colados dos arquivos versionados; Turnstile com a chave secreta; Site URL e URLs de redirecionamento só de produção; limites de envio conferidos (30 por hora no Supabase com SMTP próprio).
- **Tipos e docs:** `npm run db:types`; doc 03 (23 tabelas de `public` mais a interna, regra de RLS por bloco, FKs, `consents`, `account_deletions`, a função, a decisão de modelagem corrigida).

### 5.4 Interface

**`/signup` — celular (360 px)**
```
┌──────────────────────────────┐
│ Gabarita                     │
│ Criar conta                  │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ E-mail                       │
│ [                          ] │
│ Senha                        │
│ [                          ] │
│ Use pelo menos 12 caracteres…│
│ Confirme a senha             │
│ [                          ] │
│ [ ] Li e aceito os Termos de │
│     uso e a Política de      │
│     privacidade.             │
│ [ Turnstile ]                │
│ [        Criar conta       ] │
│ Já tenho conta · Entrar      │
└──────────────────────────────┘
```
- **Casca pública:** as páginas de visitante reaproveitam o *layout* do login (painel de marca a partir de 1024 px). A linha de marca do login muda para incluir o técnico (ADR-016, análise C-2) só na SPEC-008, quando o catálogo tiver técnico; aqui ela não muda.
- **Formulários:** `Field`, `CheckboxField` (links dos documentos abrem na mesma aba, com `?next` de volta preservado no formulário), `Button primary` em largura total no celular; resumo de erro `Notice kind="error"` focado após envio; `Notice kind="success"` com `role="status"` para "enviado".
- **Turnstile** (`gb-turnstile`): modo "managed", tema seguindo `data-theme`, idioma `pt-br`; contêiner com altura reservada para o layout não pular; erro do widget anunciado no resumo.
- **Páginas legais** (`gb-legal`): largura de leitura (≈ 70 caracteres), títulos `h2` por seção, sumário com âncoras no topo, versão e data abaixo do `h1`. Fora da casca autenticada; com sessão, um link "Voltar ao Gabarita".
- **Portão de consentimento** (`/consent`): fora da casca, `h1` "Atualizamos nossos termos", lista dos documentos pendentes com versão e link, `CheckboxField`, "Aceitar e continuar"; abaixo, régua e os links "Exportar meus dados" e "Excluir minha conta".
- **Seção Conta** (`AccountSection` em `PageSection id="account"`): e-mail (texto), lista dos aceites, `Button secondary` "Exportar meus dados (JSON)" (link de download, funciona sem JavaScript), link de texto "Excluir minha conta".
- **Exclusão** (`/settings/account/delete`, dentro da casca): bloco `gb-danger-zone` (borda e ícone `TriangleAlert` + texto, nunca só cor), lista do que é apagado, link "Exportar meus dados antes", campos e Turnstile, botão `danger` "Excluir minha conta definitivamente", link "Cancelar" de volta a `/settings#account`.

**Estados**
| Estado | Cadastro / recuperação | Conta e exclusão |
|---|---|---|
| Carregando | Botão com `aria-busy` e `disabled` durante o envio | Idem; a exportação é download direto |
| Vazio | — | Sem aceites registrados (dono antes do portão): "Nenhum aceite registrado." |
| Erro de validação | Resumo focado + erro por campo, valores mantidos (exceto senhas) | Idem |
| Erro do serviço | Mensagens de § 5.2, sem detalhe técnico | CA-30 |
| Sucesso | "Enviamos um link…", "Senha alterada." | Download; redireciona com "Sua conta e seus dados foram excluídos." |

**Teclado e leitor de tela:** ordem natural; `Enter` envia; a contagem do reenvio usa `aria-live="polite"` só ao começar e ao terminar; o foco vai para o resumo de erro ou para a mensagem de sucesso. **Sem JavaScript:** formulários são `<form>` com Server Action (padrão do doc 06), mas com o Turnstile ligado o envio exige JavaScript, e um `<noscript>` explica (P-6). Exportação, páginas legais e logout funcionam sem JavaScript.

### 5.5 Ordem de implantação (RLS antes do cadastro)
1. **PR com migração, código, testes e docs.** Local verde: `lint`, `typecheck`, `test`, `db:test`, `test:int`, `test:e2e`.
2. **Antes do `db:push`:** `npm run backup`; no SQL Editor do remoto, a consulta de órfãos (mesma da migração) para as 10 tabelas deve dar 0. Ensaiar a migração com `backup:verify` no Supabase local a partir do backup recém-feito.
3. `npm run db:push` (só a migração nova na lista do *dry-run*). A produção continua com o código da `main`, que não percebe a mudança.
4. `npm run db:test:remote` com os testes da branch (inclui `account.test.sql`, que prova o `delete` em `auth.users` sob `rollback`). Se falhar por privilégio, parar (§ 5.3).
5. `npm run check:prod` **da branch, ainda com o cadastro desligado:** as checagens de escrita anônima negada e de leitura passam; as de cadastro ligado e CAPTCHA falham, como esperado nesta etapa.
6. **Merge** (a Vercel publica). Com o cadastro desligado no painel, `/signup` mostra "O cadastro está fechado no momento." O dono entra, passa pelo portão de consentimento (CA-24) e confere a seção Conta e a exportação.
7. **Configurar o Auth no painel** (SMTP, modelos, Turnstile, Site URL, redirecionamentos, senha 12, "Confirm email"), variáveis da Vercel (`SITE_URL`, `TURNSTILE_SITE_KEY`, `CRON_SECRET`) e redeploy. O dono testa a recuperação de senha com a própria conta.
8. **Ligar o cadastro** no painel e rodar `npm run check:prod`: todas as checagens passam.
9. Cadastro real com um e-mail secundário do dono: confirmar, aceitar, exportar, excluir pela interface (CA-35).
10. Runbooks atualizados (checklist do painel, restauração com `account_deletions`, `check:prod` novo, ping diário).

**Reverter:** desligar o cadastro no painel (efeito imediato) e, se preciso, "Promote" da implantação anterior. A migração não é revertida: ela só restringe. Remover algo dela exige migração nova.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `decideAccess`, `resendWaitSeconds`, `consentStatus`, `decideConsentGate`, `buildExportFile`, integridade dos textos legais, esquemas Zod, classificação de `public-tables`, `check-production` com `fetch` simulado, rota de *keepalive*, espião de `console.error` | CA-1 a CA-5, CA-22, CA-27, CA-31, CA-32, CA-34 |
| Componente | `SignupForm`, `ResendConfirmation`, `LoginForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `TurnstileWidget` (com e sem chave), `ConsentForm`, `AccountSection`, `DeleteAccountForm`, páginas legais e de visitante | CA-14, CA-16, CA-17, CA-19 a CA-21, CA-25, CA-28 |
| Integração | Cadastro real no Supabase local com leitura do e-mail local, confirmação, login não confirmado, e-mail repetido, recuperação, consentimentos do cadastro gravados no primeiro login, portão, exportação de A sem dados de B e com mais de 1.000 linhas, exclusão real, falhas simuladas | CA-13, CA-15, CA-18, CA-23, CA-24, CA-26, CA-29, CA-30 |
| pgTAP | `rls.test.sql` (escrita negada em referência, isolamento em todas as pessoais e filhas, catálogo, FKs), `account.test.sql` (`consents`, função, `account_deletions`); demais arquivos com usuários em `auth.users` | CA-6 a CA-12 |
| E2E | **Jornada 10 (nova)**, cadastro → e-mail local → confirmação → `/` → recuperação de senha → páginas legais → portão de consentimento com versão nova (fixture); **jornada 11 (nova)**, seção Conta → exportação → exclusão → login falha → recadastro; ambas com usuários descartáveis, axe nos dois temas e 360 px; **jornada 1** com os links novos | CA-14, CA-15, CA-18, CA-19, CA-21, CA-23, CA-25, CA-26, CA-29, CA-33 |
| Manual | Checklist de implantação no PR | CA-24, CA-35 |

Casos-limite: senha com exatamente 12 caracteres e com 11; senha com acentos perto de 72 bytes; e-mail com maiúsculas e espaços; reenvio aos 59 s e aos 60 s; link de confirmação reutilizado e adulterado; aceite de versão futura; usuário sem nenhum aceite (dono); tabela com 1.001 linhas na exportação; exclusão com e-mail digitado em maiúsculas; usuário B não vê nem apaga dado de A em nenhuma tabela (CA-9, CA-11, CA-26); `auth.uid()` nulo chamando a função.

## 7. Riscos e alternativas descartadas
**Riscos**
- **Privilégio de `delete` em `auth.users` no remoto:** se o papel que aplica a migração não tiver, a função falha. Mitigação: prova no `db:test:remote` antes do merge; parada explícita (§ 5.5, passo 4).
- **Ordem das checagens do Auth no `check:prod`:** a checagem de CAPTCHA supõe que o Auth confere o CAPTCHA antes das credenciais no login por senha (assim ele devolve `captcha_failed` sem chegar a `invalid_credentials`). Confirmar no passo 8; se o comportamento for outro, trocar o método antes de fechar a spec, sem nunca criar conta em produção.
- **Usuários novos veem os pesos padrão do dono até a SPEC-009** (C-5): o mapa do edital mostra a prioridade com os pesos do seed. Mitigação: anunciar o Gabarita só depois da SPEC-009, ou manter o cadastro desligado e abrir por convite até lá (ADR-014, alternativas). Decisão do dono (P-5).
- **Limite de e-mails** (R-5): 30 por hora no Supabase e 100 por dia no provedor recomendado. Mitigação: mensagem própria (CA-16), reenvio com espera, Turnstile.
- **Dependência da Cloudflare:** se o Turnstile cair, ninguém entra. Mitigação: o dono pode desligar o CAPTCHA no painel temporariamente (o `check:prod` acusa).
- **Prova do aceite com `accepted_at` do primeiro login:** o cadastro não tem sessão, então o aceite é gravado no primeiro login a partir de `user_metadata` (que o próprio usuário pode alterar). Aceito: o aceite é declaração do próprio titular; a alternativa com gatilho em `auth.users` foi descartada na SPEC-001 e continua descartada abaixo.
- **Exclusões posteriores ao último backup** não podem ser reaplicadas se o banco antigo se perder. Mitigação: política declara; SPEC-003 com prioridade (R-3).
- **Mudança das FKs quebra testes que usam `uuid` fictícios:** previsto em § 5.1.

**Alternativas descartadas**
- **Exclusão com `service_role` no servidor Next.js:** ADR-014, ADR-008, doc 06.
- **Gatilho em `auth.users` para gravar `consents` e `settings` no cadastro:** grava na hora certa, mas acopla o schema interno do Supabase às migrações (SPEC-001 § 7). O primeiro login já cria `settings`; os aceites seguem o mesmo caminho.
- **Verificar o CAPTCHA no `check:prod` por `signUp`:** criaria conta e mandaria e-mail se o CAPTCHA estivesse desligado (SPEC-002 § 5.2).
- **CAPTCHA ligado também no Supabase local com as chaves de teste da Cloudflare:** os testes de integração e E2E passariam a depender de rede; o comportamento de produção é conferido pelo `check:prod`.
- **Exportação por Server Action que devolve o JSON para o cliente montar o arquivo:** exige JavaScript; o *route handler* é um download comum.
- **Aceite separado por documento no cadastro (duas caixas):** mais cliques sem ganho; o registro continua por documento.
- **Confirmação da exclusão só com o e-mail digitado:** protege contra clique acidental, mas não contra sessão esquecida aberta num computador compartilhado; a senha resolve.
- **Guardar IP e agente do navegador no aceite:** mais prova, mais dado pessoal; contraria o dado mínimo do ADR-014.

## 8. Perguntas em aberto
| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| **Q-2** (bloqueante; análise § 5) | Aceita o modelo do ADR-014: e-mail e senha com confirmação, Turnstile, administrador = repositório + `db:push`, sem tela de admin? | (a) só e-mail e senha agora; Google numa spec futura. | |
| **Q-3** (bloqueante; análise § 5) | Provedor de SMTP gratuito. | Resend com domínio próprio (o domínio é custo fora do "custo zero"). | |
| **Q-4** (bloqueante; análise § 5) | Quem é o controlador dos dados, com qual e-mail de contato? | Você, pessoa física, com um e-mail de contato dedicado. O texto da política só é escrito com essa resposta e com a conferência jurídica das bases legais e do regime de pequeno porte (ADR-014 § 5). | |
| Q-5 (análise § 5) | Conta inativa: apagar depois de quanto tempo? | 12 meses sem login, aviso 30 dias antes. Aqui só entra o texto da política; a rotina é outra spec. | |
| **P-1** (bloqueante) | Rotas em inglês (`/signup`, `/privacy`, `/terms`, ADR-007, como `/login` e `/settings`) ou em português (`/cadastro`, `/privacidade`, `/termos`, como no ADR-014 e no pedido)? | **Inglês**, pelo ADR-007. Se preferir português nas páginas públicas, é preciso registrar a exceção no ADR-007 (ou num ADR novo) antes do código. | |
| P-2 | Guardar a prova do aceite depois da exclusão da conta (ADR-014 pede para conferir)? | **Não**: apagar com a conta. Guardar exigiria manter vínculo com uma pessoa que pediu exclusão; conferir com a orientação jurídica da Q-4. | |
| P-3 | Senha mínima: 10 (ADR-014) ou 12 (produção hoje, SPEC-002 P-13)? | **12**, para não enfraquecer a configuração atual. | |
| P-4 | Idade mínima nos termos de uso? | **18 anos**, evitando o tratamento de dados de crianças e adolescentes (LGPD art. 14); confirmar com a orientação jurídica. | |
| P-5 | Abrir o cadastro no fim desta spec ou só depois da SPEC-009 (pesos zerados)? | **Ligar no fim desta spec, mas só divulgar depois da SPEC-009.** O risco de § 7 é de experiência, não de segurança. | |
| P-6 | Aceita que cadastro, login, recuperação e exclusão exijam JavaScript em produção (Turnstile) e que a chave do site seja lida no servidor (sem `NEXT_PUBLIC_`)? | **Sim** para os dois. | |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação, a partir da análise da nova visão e do ADR-014 (proposto). |
