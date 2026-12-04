# SPEC-015 — Abertura do cadastro

**Status:** rascunho (adiada até o dono decidir abrir o cadastro) · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/auth` (cadastro, confirmação, recuperação de senha, controle de acesso), `src/modules/account` (novo: consentimento, exportação, exclusão de conta), `src/shared` (Turnstile, rotas abertas), `scripts/` (`check:prod`), `supabase/` · **ADRs relacionados:** [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (proposto; Parte B), ADR-001, ADR-006, ADR-007, ADR-008, ADR-011 · **Depende de:** [SPEC-007](SPEC-007-estrutura-multiusuario-e-isolamento.md) em produção

> **Adiada.** O dono decidiu manter o cadastro desligado por enquanto (análise § 5, Q-3). Esta spec guarda o que foi planejado para abrir o Gabarita a qualquer pessoa, a partir do texto da versão anterior da SPEC-007. Ela só é revista e levada à aprovação quando o dono decidir abrir o cadastro; nessa hora, as perguntas de § 8 e a conferência jurídica precisam estar respondidas, e os números (limites, preços) são conferidos de novo.

## 1. Objetivo
Abrir o Gabarita para qualquer pessoa sem expor os dados de ninguém. A SPEC-007 já deixa a referência só leitura, liga cada linha pessoal à conta com exclusão em cascata e cria a função `delete_my_account()`. Esta spec liga o cadastro com confirmação de e-mail e CAPTCHA, publica termos e política de privacidade com aceite registrado, e entrega exportação e exclusão de conta pela interface. O cadastro só abre **depois** de a SPEC-007 estar em produção e de os gatilhos do ADR-014 § B.1 estarem cumpridos.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Gatilhos para abrir o cadastro: SMTP próprio, Turnstile, termos e política publicados com conferência jurídica, consentimento versionado, exportação, monitoramento de capacidade, `check:prod` invertido | ADR-014 § B.1 | CA-29 confere a ordem. O monitoramento de capacidade é rotina local do runbook (§ 3, Fora). |
| RLS de referência só leitura, FKs para `auth.users`, isolamento A/B, `delete_my_account()`, `account_deletions`, classificação das tabelas | SPEC-007; ADR-014 § A.2 e A.3 | Pré-requisito. Esta spec só acrescenta `consents` (pessoal) às listas e ao teste de catálogo da SPEC-007. |
| Cadastro por e-mail e senha, confirmação obrigatória, SMTP próprio, Turnstile em cadastro, login e recuperação, limites do Auth | ADR-014 § B.2; Q-2, Q-3 | Login social e link mágico ficam fora. **Senha mínima de 12** (Q-2), igual à produção; o local sobe de 6 para 12 nesta spec (o usuário de teste do E2E já tem senha mais longa). |
| Aceite versionado de termos e política, novo aceite quando a versão muda, antes de qualquer outra tela | ADR-014 § B.4 | `consents` é só de inserção pelo usuário (sem `update`/`delete`); a versão é a data de publicação do texto. Quem não aceitou a versão vigente ainda pode exportar os dados e excluir a conta (direitos do titular não dependem do novo aceite). |
| Exportação dos próprios dados em JSON com a sessão do usuário; teste que falha se uma tabela pessoal ficar de fora | ADR-014 § B.4 | *Route handler* `GET` com a sessão do usuário, porque o download precisa de resposta de arquivo e funciona sem JavaScript. A RLS recorta; a lista vem da classificação de `scripts/public-tables.ts` (SPEC-007). |
| Exclusão de conta pela interface, chamando `delete_my_account()` | ADR-014 § B.4; SPEC-007 § 5.3; doc 06 § Banco ("`service_role` nunca no código da aplicação") | A função já existe (SPEC-007). A ação exige senha e o e-mail digitado antes de chamá-la. **Por que a interface ficou aqui e não na SPEC-007:** com o cadastro fechado só existem a conta do dono e a de teste; o dono apaga a de teste pelo painel e atende pedidos do avaliador diretamente (SPEC-007 § 3). A interface só se paga com titulares que o dono não conhece. |
| Reaplicar exclusões ao restaurar backup | SPEC-007 § 5.3 | Já existe; a política de privacidade declara o prazo. |
| Ping diário contra a pausa de 7 dias | ADR-014 § A.7; P-8 (resposta do dono) | Movido para a SPEC-007 (CA-14), que já o entrega antes do cadastro abrir. |
| `check:prod` invertido: cadastro ligado, confirmação exigida, CAPTCHA ligado | ADR-014 § B.6; SPEC-002 CA-12; SPEC-007 CA-8 | Sem criar conta real em produção: o CAPTCHA é verificado por uma tentativa de login com credenciais inexistentes e sem token (§ 5.2). As checagens de escrita e leitura anônimas negadas, da SPEC-007, continuam. |
| Controlador e contato na política | ADR-014 § B.4; Q-4 | O dono, pessoa física, com o e-mail de contato do dono, definido quando a política for publicada. O endereço não é escrito no repositório antes disso. |
| Dado mínimo; nada pessoal em logs da aplicação | ADR-014 § B.4 | Só e-mail e senha no cadastro. `console.error` não recebe e-mail, senha nem token (CA-28). |
| Rotas em inglês | ADR-007; doc 06 § Nomenclatura ("Código em inglês: … rotas") | **Divergência:** a análise (§ 1.3) cita `/cadastro`, `/privacidade` e `/termos`. As rotas atuais são `/login`, `/settings` e `/topics`. Esta spec usa `/signup`, `/privacy`, `/terms`, `/forgot-password`, `/reset-password` e `/auth/confirm`, que seguem o ADR-007, e deixa a escolha ao dono (P-1). Os textos da interface continuam em português. |
| Uma linha de `settings` por usuário, criada no login | SPEC-001 § 5.3; `ensureSettings` | Continua. O primeiro login depois da confirmação cria a linha e grava os consentimentos do cadastro. |
| Expandir e contrair; migração aplicada antes do merge; RLS e pgTAP em toda tabela | doc 06 § Banco | A migração só cria `consents`; é compatível com o código atual. |
| Domínio puro, Zod em toda entrada, resultado tipado | doc 06 | § 5.2. |
| Interface AA, teclado, 360 px, componente novo em `design/` antes do código | doc 05; doc 06 § Interface | § 5.4. Cadastro, login, recuperação e exclusão passam a **exigir JavaScript** em produção por causa do Turnstile (P-6). |

## 3. Escopo
**Dentro:**
- **Migração** (§ 5.3): tabela `consents`, com o tipo `legal_document`, gatilho de data e políticas de dono; `consents` entra nas listas da SPEC-007.
- **Cadastro** (`/signup`): e-mail, senha (mínimo 12), confirmação da senha, caixa de aceite dos termos e da política (com links e versões), Turnstile; mensagem única de "verifique seu e-mail", sem revelar se o e-mail já existe; reenvio do e-mail de confirmação com espera de 60 s.
- **Confirmação de e-mail** (`/auth/confirm`, *route handler*): troca o `token_hash` por sessão (`verifyOtp`) e redireciona; link inválido ou vencido mostra o motivo e oferece reenvio.
- **Recuperação de senha:** `/forgot-password` (e-mail + Turnstile, resposta única) e `/reset-password` (nova senha, com a sessão aberta pelo link).
- **Login** com Turnstile e mensagem para e-mail não confirmado; aviso de conta excluída.
- **Controle de acesso:** rotas só para visitante (`/login`, `/signup`, `/forgot-password`), rotas abertas a todos (`/privacy`, `/terms`, `/auth/confirm`; `/api/keepalive` já é aberta desde a SPEC-007) e o portão de consentimento nas rotas do aplicativo.
- **Páginas públicas** `/privacy` e `/terms`, com texto versionado no repositório, versão e data visíveis; teste que obriga a subir a versão quando o texto muda.
- **Portão de consentimento** (`/consent`): quem não aceitou a versão vigente vê só essa tela (com links para exportar dados e excluir a conta) até aceitar.
- **Configurações > Conta** (seção nova, `PageSection`): e-mail da conta, versões aceitas com data, "Exportar meus dados (JSON)" e "Excluir minha conta" (página de confirmação `/settings/account/delete`).
- **Exportação** (`GET /settings/account/export`): arquivo JSON com a conta (e-mail, datas) e todas as linhas das tabelas pessoais e filhas do usuário, paginadas.
- **Exclusão** com senha, e-mail digitado e Turnstile; chama `delete_my_account()` (SPEC-007), encerra a sessão e leva ao login com aviso.
- **`check:prod` invertido** (cadastro ligado, confirmação, CAPTCHA, página de cadastro com o widget), mantendo as checagens da SPEC-007.
- **Testes reescritos:** `public-signup.int.test.ts`; `rls.test.sql` e `account.test.sql` com `consents`.
- **Configuração do Auth:** `supabase/config.toml` (local) e checklist do painel (produção): cadastro, confirmação, senha mínima, SMTP, modelos de e-mail em português, Turnstile, URLs de redirecionamento.
- **Documentação** (na implementação): docs 01 (usuário), 02, 03 (`consents`), 06 (rotas abertas e de visitante; módulo `account`), 07 (jornadas 10 e 11, `check:prod`), 08 (consentimento, conta, portão), runbooks de implantação e de backup, `README.md`, `CLAUDE.md` e agentes ("cadastro fechado" sai), `CHANGELOG.md`.

**Fora (fica para depois):**
- Login com Google e link mágico (Q-2, opção b numa spec futura).
- Troca de e-mail e troca de senha com a sessão aberta (a recuperação cobre a troca de senha).
- Exclusão automática de contas inativas e aviso por e-mail (Q-5): rotina do administrador numa spec própria; aqui só a política de privacidade declara o prazo decidido.
- Medição do tamanho do banco e desligamento do cadastro a 70% (ADR-014 § B.3): rotina local do runbook, sem código nesta spec.
- Tela de administração e papel `admin` (ADR-014 § A.5).
- Importação de um arquivo exportado (a exportação é só para o titular levar os dados).
- Qualquer estrutura de banco já entregue pela SPEC-007 (RLS de referência, FKs, função, `account_deletions`).

## 4. Critérios de aceite

### 4.1 Regras de domínio
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado as versões vigentes `{ terms: '2026-12-10', privacy_policy: '2026-12-10' }` (datas ilustrativas; as reais saem na publicação), quando chamo `consentStatus` com os aceites do usuário, então: com as duas versões vigentes aceitas → `{ ok: true }`; sem nenhum aceite → `{ ok: false, missing: ['privacy_policy', 'terms'] }` (ordem estável); com `terms` antigo e `privacy_policy` vigente → `missing: ['terms']`; aceite de versão **posterior** à vigente (texto revertido) não conta como vigente. | unitário |
| CA-2 | Dado `decideAccess`, então: visitante em `/signup`, `/forgot-password` ou `/login` → segue; autenticado nessas rotas → vai para `/`; visitante ou autenticado em `/privacy`, `/terms`, `/auth/confirm?token_hash=…` e `/api/keepalive` (aberta desde a SPEC-007) → segue; visitante em `/reset-password` ou `/settings/account/export` → `/login?next=…`; `/signupx` e `/privacy-old` não são tratadas como rotas públicas (comparação por segmento, como hoje). | unitário |
| CA-3 | Dado `decideConsentGate` com o caminho e o estado de consentimento, então: consentimento em dia → segue em qualquer rota; pendente → `/consent` para `/`, `/topics` e `/settings`; pendente → segue em `/consent`, `/settings/account/export` e `/settings/account/delete` (direitos do titular). | unitário |
| CA-4 | Dado `resendWaitSeconds(lastSentAt, now)`, então devolve 0 sem envio anterior, 60 logo após o envio, 1 a 59 s depois e 0 a partir de 60 s (limite exato), com `now` injetado. | unitário |
| CA-5 | Dado os esquemas Zod: cadastro rejeita e-mail inválido ("Informe um e-mail válido."), senha com 11 caracteres ("Use pelo menos 12 caracteres."), senha com mais de 72 bytes, confirmação diferente ("As senhas não conferem."), aceite ausente ("Para criar a conta, aceite os Termos de uso e a Política de privacidade.") e token do CAPTCHA vazio quando o CAPTCHA está ligado; exclusão rejeita e-mail digitado diferente do da conta (comparação sem diferenciar maiúsculas e sem espaços nas pontas) e senha vazia; nova senha segue a mesma regra do cadastro. | unitário |

### 4.2 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-6 | Dado `consents`, então: `document` só aceita `terms` e `privacy_policy`; `version` só aceita `AAAA-MM-DD`; `(user_id, document, version)` é único; `accepted_at` é sempre `now()` da gravação, mesmo que o cliente envie outro valor; A insere o próprio aceite, mas `update` e `delete` de A não alteram nenhuma linha (só a exclusão da conta apaga); A não lê nem grava aceite de B; `consents` está em `PERSONAL_TABLES` e passa no teste de catálogo e no isolamento da SPEC-007; `delete_my_account()` apaga os aceites de A. | pgTAP (`account.test.sql`, `rls.test.sql`) |

### 4.3 Cadastro, confirmação, login e recuperação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-7 | Dado o Supabase local, quando alguém chama `auth.signUp` com a chave publicável e senha de 12 caracteres, então o usuário é criado sem e-mail confirmado, sem sessão, com as versões aceitas em `user_metadata`, e um e-mail de confirmação chega ao servidor de e-mail local; `signInWithPassword` antes da confirmação falha com `email_not_confirmed`; depois da confirmação, entra. Com senha de 11 caracteres → `weak_password` e nenhum usuário criado. Com um e-mail já cadastrado → nenhum erro, nenhum usuário novo e nenhuma diferença na resposta que revele a existência da conta. | integração (`public-signup.int.test.ts`, reescrito) |
| CA-8 | Dado `/signup` com JavaScript, quando preencho e-mail, senha, confirmação, marco o aceite, o Turnstile responde e envio, então vejo "Enviamos um link de confirmação para seu@email. Abra o e-mail e confirme para entrar. O link vale por 24 horas." com o botão "Reenviar e-mail"; a mesma mensagem aparece para um e-mail já cadastrado. | E2E (jornada 10) + componente |
| CA-9 | Dado o e-mail de confirmação (lido no servidor de e-mail local), quando abro o link, então `/auth/confirm` cria a sessão e chega em `/`, com o portão de consentimento já satisfeito pelos aceites do cadastro (as duas linhas existem em `consents`, com as versões de `user_metadata`) e a linha de `settings` criada; abrir o mesmo link de novo, ou um link com `token_hash` alterado, leva a `/login?confirm_error=1` com "Este link de confirmação é inválido ou já foi usado. Entre ou peça um novo e-mail." | E2E (jornada 10) + integração |
| CA-10 | Dado "Reenviar e-mail", quando aciono, então o botão fica desabilitado com a contagem "Reenviar em 60 s" (anunciada só no início e no fim, sem anunciar cada segundo); dado o erro de limite do Auth (`over_email_send_rate_limit`), então aparece "Muitos e-mails enviados agora. Tente de novo em alguns minutos." sem detalhe técnico. | componente + integração (cliente simulado) |
| CA-11 | Dado `/login` com um usuário de e-mail não confirmado, quando entro, então aparece "Confirme seu e-mail antes de entrar." com o link "Reenviar e-mail de confirmação"; credenciais erradas continuam com "E-mail ou senha incorretos." (SPEC-001); falha do CAPTCHA mostra "Não foi possível confirmar que você não é um robô. Tente de novo." e reinicia o widget. | componente + integração (cliente simulado) |
| CA-12 | Dado `/forgot-password`, quando informo qualquer e-mail (cadastrado ou não) e envio, então vejo "Se houver uma conta com esse e-mail, você vai receber um link para criar uma nova senha."; o e-mail de recuperação chega só para o cadastrado; o link abre `/reset-password` com sessão; ao salvar uma senha válida, aparece "Senha alterada." e sigo para `/`; com a senha antiga o login falha e com a nova entra. Sem sessão, `/reset-password` leva ao login. | E2E (jornada 10) + integração |
| CA-13 | Dado `/signup`, `/login`, `/forgot-password` e `/reset-password`, então cada página tem `h1` único ("Criar conta", "Entrar", "Recuperar senha", "Criar nova senha"), links entre si ("Criar conta", "Já tenho conta", "Esqueci minha senha"), campos com rótulo, `autocomplete` correto (`email`, `new-password`, `current-password`), mensagens de erro ligadas por `aria-describedby`, resumo de erro que recebe o foco, e a orientação de senha "Use pelo menos 12 caracteres. Uma frase longa é mais fácil de lembrar e mais difícil de adivinhar." | componente + E2E (jornada 10) |
| CA-14 | Dado o ambiente sem `TURNSTILE_SITE_KEY` (local e E2E), então os formulários não carregam o script da Cloudflare e enviam sem token; dado o ambiente com a chave, então o widget aparece antes do botão de envio, com rótulo acessível, e o envio sem token mostra "Confirme que você não é um robô." sem chamar o Auth. Sem JavaScript e com a chave, os formulários mostram "Ative o JavaScript para entrar ou criar conta." (P-6). | componente |

### 4.4 Consentimento, termos e privacidade
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | Dado `/privacy` e `/terms` sem sessão e com sessão, então abrem com `h1` ("Política de privacidade", "Termos de uso"), a linha "Versão de DD/MM/AAAA" (data da versão vigente) e o texto completo; a política cobre controlador e contato (o dono, pessoa física, com o e-mail de contato do dono, Q-4), dados coletados, finalidades, bases legais, operadores (Supabase, Vercel, Cloudflare, provedor de SMTP), região dos dados, retenção (conta, backups em até cerca de 8 semanas, contas inativas conforme Q-5), direitos do titular e como exercê-los (exportar, excluir, contato) e cookies (sessão, tema, aviso de pesos). | componente + E2E (jornada 10) |
| CA-16 | Dado o texto de `/privacy` ou `/terms` alterado sem mudar a versão, quando `npm test` roda, então o teste de integridade falha com "O texto de privacy mudou: suba a versão em legal-documents.ts" (versão e `sha256` do texto registrados juntos). | unitário |
| CA-17 | Dado um usuário cujo último aceite de `terms` é anterior à versão vigente, quando abre qualquer rota do aplicativo, então vai para `/consent`, que mostra os documentos pendentes com links, a caixa "Li e aceito…" e "Aceitar e continuar", além dos links "Exportar meus dados" e "Excluir minha conta"; ao aceitar, grava as linhas pendentes em `consents` e volta para o destino original (`?next=`, validado por `safeReturnPath`); sem marcar a caixa, mostra o erro e não grava. | E2E (jornada 10) + integração |
| CA-18 | Dado as contas anteriores a esta spec (a do dono e, se existir, a de teste da SPEC-007), sem nenhuma linha em `consents`, quando entram depois da implantação, então passam pelo portão de consentimento uma vez e depois usam o aplicativo normalmente. | integração + checklist manual (§ 5.5) |

### 4.5 Conta: exportação e exclusão
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-19 | Dado `/settings`, então há a seção "Conta" (`h2`), depois das seções existentes e antes de "Aparência", com o e-mail da conta, "Termos de uso aceitos em DD/MM/AAAA (versão DD/MM/AAAA)" e o mesmo para a política, o botão "Exportar meus dados (JSON)" e o link "Excluir minha conta". | componente + E2E (jornada 11) |
| CA-20 | Dado A com linhas em todas as tabelas pessoais e filhas e B com outras, quando A baixa a exportação, então a resposta é `200`, `Content-Type: application/json`, `Content-Disposition: attachment; filename="gabarita-dados-AAAA-MM-DD.json"`, `Cache-Control: no-store`; o arquivo valida contra `exportFileSchema`, tem `format: 'gabarita-export'`, `version: 1`, a data da exportação, o e-mail de A e uma chave por tabela pessoal e filha com **todas** as linhas de A (inclusive mais de 1.000 linhas numa tabela, por paginação) e nenhuma de B. Sem sessão → redireciona ao login. | integração + E2E (jornada 11) |
| CA-21 | Dado a classificação de `scripts/public-tables.ts` (SPEC-007), quando o teste roda, então toda tabela de `PERSONAL_TABLES` e `CHILD_TABLES` está em `EXPORTED_TABLES` e nenhuma de referência ou interna está; uma tabela pessoal nova sem entrada faz o teste falhar. | unitário |
| CA-22 | Dado `/settings/account/delete`, então a página explica o que é apagado ("Todos os seus dados: alvos, plano, respostas, cartões, configurações e aceites. Não dá para desfazer.") e o prazo dos backups ("Cópias de segurança são apagadas em até 8 semanas."), oferece "Exportar meus dados antes" e pede o e-mail da conta, a senha e o Turnstile; com e-mail diferente → "Digite o e-mail desta conta para confirmar."; senha errada → "Senha incorreta." e nada é apagado. | componente + integração |
| CA-23 | Dado a confirmação correta, quando aciono "Excluir minha conta definitivamente", então `delete_my_account()` roda, a sessão é encerrada, chego em `/login?account_deleted=1` com "Sua conta e seus dados foram excluídos." (`role="status"`), entrar com as mesmas credenciais falha com "E-mail ou senha incorretos." e o mesmo e-mail pode se cadastrar de novo. | E2E (jornada 11) + integração |
| CA-24 | Dado falha do banco na exportação, no aceite ou na exclusão (cliente simulado), então a exportação devolve `500` com uma página de erro em português sem detalhe técnico, o aceite mostra "Não foi possível registrar o aceite. Tente de novo." e a exclusão mostra "Não foi possível excluir a conta agora. Nada foi apagado. Tente de novo." | integração (cliente simulado) |

### 4.6 Produção e acessibilidade
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-25 | Dado `checkProduction` com `fetch` simulado, então passa só quando: `/auth/v1/settings` tem `disable_signup: false`, `mailer_autoconfirm: false` e `external.email: true`; `POST /auth/v1/token?grant_type=password` com e-mail inexistente e sem token devolve `error_code: 'captcha_failed'` (com `invalid_credentials` a checagem falha com "CAPTCHA desligado"); as checagens de escrita e leitura anônimas negadas da SPEC-007 (CA-8 de lá) continuam passando; `/signup` responde 200 e contém o contêiner do Turnstile com `data-sitekey`. A checagem de cadastro desligado sai. | unitário (`check-production.test.ts`) |
| CA-26 | Movido para a SPEC-007 (CA-14); numeração mantida para não renumerar os demais. | — |
| CA-27 | Dado `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/consent`, `/privacy`, `/terms`, `/settings` (seção Conta) e `/settings/account/delete`, nos temas claro e escuro e em 360 px, então o axe não acha violação séria nem crítica, não há rolagem horizontal, alvos de toque têm 44 × 44 px e tudo é operável por teclado com foco visível, em ordem lógica. | E2E (jornadas 10 e 11) |
| CA-28 | Dado as ações de cadastro, login, recuperação, aceite e exclusão, quando falham, então o que vai para `console.error` tem o código do erro, sem e-mail, senha, token do CAPTCHA nem `token_hash`. | revisão + unitário (espião em `console.error`) |
| CA-29 | Dado a implantação (§ 5.5), então: a SPEC-007 está em produção; a migração de `consents` foi aplicada antes do merge, com o backup feito; `npm run db:test:remote` passou; o código foi publicado com o cadastro ainda desligado; SMTP, modelos, Turnstile e URLs foram configurados e o dono testou a recuperação de senha; a política e os termos publicados passaram pela conferência jurídica; só então o cadastro foi ligado e `npm run check:prod` passou com as checagens novas; um cadastro real com um e-mail secundário do dono foi confirmado e excluído pela interface. | manual (checklist no PR) + pgTAP remoto |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/auth/domain/decide-access.ts` (+ teste) | Alterar | `GUEST_ONLY_ROUTES`, `OPEN_ROUTES`; `decideAccess` com as três classes (CA-2) |
| domain | `src/modules/auth/domain/resend-wait.ts` (+ teste) | Criar | `resendWaitSeconds` (CA-4) |
| domain | `src/modules/account/domain/legal-documents.ts` (+ teste) | Criar | `LEGAL_DOCUMENTS` (versão e `sha256` do texto), `consentStatus` (CA-1, CA-16) |
| domain | `src/modules/account/domain/consent-gate.ts` (+ teste) | Criar | `decideConsentGate` (CA-3) |
| domain | `src/modules/account/domain/export-file.ts` (+ teste) | Criar | `buildExportFile`, tipo `ExportFile` (CA-20) |
| domain | `src/modules/account/domain/index.ts` | Criar | API pura do domínio |
| data | `src/modules/account/data/consents-repository.ts` (+ `.int.test.ts`) | Criar | `readConsents`, `insertConsents` |
| data | `src/modules/account/data/export-repository.ts` (+ `.int.test.ts`) | Criar | `readAllRows(client, table)` com paginação de 1.000 em 1.000, ordem pela chave (CA-20) |
| data | `src/modules/account/data/exported-tables.ts` | Criar | `EXPORTED_TABLES` (pessoais e filhas), com a coluna de ordenação |
| data | `src/modules/account/data/account-repository.ts` (+ `.int.test.ts`) | Criar | `deleteMyAccount(client)` (chama a função da SPEC-007), `readAccountSummary` |
| actions | `src/modules/auth/actions/signup-schema.ts` (+ teste), `signup.ts` (+ `.int.test.ts`) | Criar | Cadastro (CA-5, CA-7, CA-8) |
| actions | `src/modules/auth/actions/resend-confirmation.ts` (+ `.int.test.ts`) | Criar | Reenvio (CA-10) |
| actions | `src/modules/auth/actions/password-recovery-schema.ts` (+ teste), `request-password-reset.ts`, `reset-password.ts` (+ `.int.test.ts`) | Criar | CA-12 |
| actions | `src/modules/auth/actions/login.ts`, `login-schema.ts` (+ testes) | Alterar | Token do CAPTCHA, `email_not_confirmed`, `captcha_failed`, gravação dos consentimentos do cadastro no primeiro login (`recordSignupConsents`) (CA-9, CA-11) |
| actions | `src/modules/account/actions/accept-consents.ts` (+ schema, `.int.test.ts`) | Criar | `'use server'`, aceite no portão (CA-17) |
| actions | `src/modules/account/actions/get-account-gate.ts` | Criar | Leitor de servidor: estado de consentimento para o *layout* (CA-17, CA-18) |
| actions | `src/modules/account/actions/get-account-summary.ts` | Criar | Leitor de servidor para a seção Conta (CA-19) |
| actions | `src/modules/account/actions/export-my-data.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor usado pelo *route handler* (CA-20) |
| actions | `src/modules/account/actions/delete-account-schema.ts` (+ teste), `delete-account.ts` (+ `.int.test.ts`) | Criar | `'use server'`: Zod, reautenticação com senha e CAPTCHA, função, `signOut`, redirecionamento (CA-22 a CA-24) |
| components | `src/modules/auth/components/SignupForm.tsx`, `ResendConfirmation.tsx`, `ForgotPasswordForm.tsx`, `ResetPasswordForm.tsx` (+ testes) | Criar | Formulários (CA-8, CA-10, CA-12, CA-13) |
| components | `src/modules/auth/components/LoginForm.tsx` (+ teste) | Alterar | Turnstile, mensagens novas, links "Criar conta" e "Esqueci minha senha", aviso de conta excluída (CA-11, CA-23) |
| components | `src/modules/account/components/ConsentForm.tsx`, `AccountSection.tsx`, `DeleteAccountForm.tsx` (+ testes) | Criar | Portão, seção Conta, confirmação de exclusão (CA-17, CA-19, CA-22) |
| components | `src/modules/account/components/PrivacyPolicy.tsx`, `TermsOfUse.tsx` | Criar | Textos versionados (CA-15, CA-16) |
| módulo | `src/modules/auth/index.ts`, `src/modules/account/index.ts` | Alterar/Criar | APIs públicas (§ 5.2) |
| shared/ui | `src/shared/ui/TurnstileWidget.tsx` (+ teste) | Criar | Carrega o script só com chave; expõe o token num campo oculto `cf-turnstile-response`; `reset()` após erro (CA-14) |
| shared | `src/shared/supabase/site-url.ts` | Criar | URL pública do site para `emailRedirectTo` e `redirectTo` (variável de servidor `SITE_URL`) |
| app | `src/app/(public)/signup/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `privacy/page.tsx`, `terms/page.tsx` (+ testes de página) | Criar | Rotas públicas (CA-8, CA-12, CA-15) |
| app | `src/app/(public)/login/page.tsx` | Alterar | Avisos `confirm_error`, `account_deleted` |
| app | `src/app/auth/confirm/route.ts` (+ teste) | Criar | `verifyOtp` e redirecionamento (CA-9) |
| app | `src/app/consent/page.tsx` | Criar | Portão de consentimento, fora da casca (CA-17) |
| app | `src/app/(app)/layout.tsx` | Alterar | Lê `getAccountGate` e aplica `decideConsentGate` antes de renderizar (CA-17) |
| app | `src/app/(app)/settings/page.tsx` | Alterar | Seção "Conta" antes de "Aparência" (CA-19) |
| app | `src/app/(app)/settings/account/export/route.ts`, `settings/account/delete/page.tsx` | Criar | Exportação e confirmação de exclusão (CA-20, CA-22) |
| proxy | `src/proxy.ts` | Alterar | Nada além do `decideAccess` novo; a rota aberta `/api/keepalive` já vem da SPEC-007 |
| banco | `supabase/migrations/<timestamp>_consents.sql` | Criar | § 5.3 |
| banco | `supabase/config.toml`, `supabase/templates/confirmation.html`, `recovery.html` | Alterar/Criar | Cadastro ligado, confirmação, senha 12, modelos em português com `token_hash`, URLs de redirecionamento, CAPTCHA desligado no local (§ 5.3) |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `supabase/tests/rls.test.sql` | Alterar | `consents` nas listas, no catálogo e no isolamento (CA-6) |
| testes | `supabase/tests/account.test.sql` | Alterar | CA-6 (aceites e exclusão dos aceites) |
| testes | `src/modules/auth/public-signup.int.test.ts` | Reescrever | CA-7 |
| testes | `tests/factories/mailbox.ts` | Criar | Leitura do servidor de e-mail local (Mailpit, porta 54324) para pegar os links |
| testes | `tests/e2e/journey-10-signup.spec.ts`, `journey-11-account.spec.ts`, `tests/e2e/pages/SignupPage.ts`, `AccountPage.ts` | Criar | Jornadas 10 e 11 |
| testes | `tests/e2e/journey-01-login.spec.ts`, `LoginPage.ts` | Alterar | Links novos; sem afrouxar as verificações atuais |
| scripts | `scripts/check-production.ts` (+ teste), `scripts/public-tables.ts` (+ teste) | Alterar | `consents` em `PERSONAL_TABLES`; CA-21, CA-25 |
| scripts | `scripts/create-test-user.ts` (+ testes) | Alterar | Usuário de teste com os aceites vigentes, para as jornadas existentes não pararem no portão |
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
export const OPEN_ROUTES: readonly string[] = ['/api/keepalive' /* SPEC-007 */, '/privacy', '/terms', '/auth/confirm'];
export function decideAccess(input: { path: string; authenticated: boolean }): AccessDecision; // CA-2

// src/modules/auth/domain/resend-wait.ts
export const RESEND_INTERVAL_SECONDS = 60;
export function resendWaitSeconds(lastSentAt: Date | null, now: Date): number; // 0..60
```

```ts
// src/modules/account/domain/legal-documents.ts
export const LEGAL_DOCUMENT_KINDS = ['privacy_policy', 'terms'] as const;   // = enum legal_document
export type LegalDocumentKind = (typeof LEGAL_DOCUMENT_KINDS)[number];
/** Version = publication date (YYYY-MM-DD). textSha256 pins the text to the version (CA-16). */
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
export const MIN_PASSWORD_LENGTH = 12;                  // Q-2; equals the Auth setting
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
/** Personal and child tables, with the column that orders the pages. A test compares it with public-tables.ts (CA-21). */
export const EXPORTED_TABLES: ReadonlyArray<{ table: PersonalOrChildTable; orderBy: string }>;

// src/modules/account/index.ts
export { getAccountGate, getAccountSummary, exportMyData, acceptConsents, deleteAccount };
export { ConsentForm, AccountSection, DeleteAccountForm, PrivacyPolicy, TermsOfUse };
export { decideConsentGate, LEGAL_DOCUMENTS } from './domain';
```

```ts
// scripts/check-production.ts (changes on top of SPEC-007)
const authSettingsSchema = z.object({
  disable_signup: z.boolean(),
  mailer_autoconfirm: z.boolean(),
  external: z.object({ email: z.boolean() }),
});
async function checkSignupOpen(input: Input, fetchFn: FetchFn): Promise<ProductionCheck[]>;   // replaces checkSignupDisabled
/** Password grant for a non-existent address, without a captcha token: captcha_failed proves the captcha is on.
 *  Neither outcome creates a user or sends an e-mail (unlike a signUp attempt, SPEC-002 § 5.2). */
async function checkCaptchaRequired(input: Input, fetchFn: FetchFn): Promise<ProductionCheck[]>;
async function checkSignupPage(appUrl: string, fetchFn: FetchFn): Promise<ProductionCheck[]>; // 200 + data-sitekey
// checkAnonymousWriteDenied (SPEC-007) stays.
```

**Variáveis de ambiente novas (servidor, sem `NEXT_PUBLIC_`):** `SITE_URL`, `TURNSTILE_SITE_KEY` (lida no servidor e passada como *prop* ao widget; é pública por natureza, mas assim o doc 06 § Segurança não muda). `CRON_SECRET` é da SPEC-007. A chave secreta do Turnstile fica só no painel do Supabase (P-6).

**Termos novos (glossário, antes do código):** consentimento = `consent` / `consents`; documento legal = `legal_document` (`terms`, `privacy_policy`); portão de consentimento = *consent gate*; conta = `account`; exportação = *data export*; rota só de visitante = *guest-only route*; rota aberta = *open route*; manter ativo = *keepalive*. (Exclusão de conta = `account_deletions` entra com a SPEC-007.)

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
**Migração nova:** `supabase/migrations/<timestamp>_consents.sql` (timestamp maior que o da SPEC-007 e das specs que tiverem entrado depois dela).

```sql
-- Consents for the public signup (SPEC-015, ADR-014 Part B). Depends on the user_id rules of SPEC-007.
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
-- The user appends; only account deletion removes.
create policy owner_consents_select on consents for select to authenticated using (user_id = auth.uid());
create policy owner_consents_insert on consents for insert to authenticated with check (user_id = auth.uid());
comment on table consents is
  'Acceptance of each version of the terms and privacy policy (SPEC-015). Append-only for the user; '
  'accepted_at is set by the database. Removed only with the account.';
```

- **Compatível com o código em produção:** a tabela é nova e o código da `main` não a conhece.
- **Teste de catálogo da SPEC-007:** `consents` tem `user_id`, política de dono e FK com cascata; entra em `PERSONAL_TABLES` e nas listas do `rls.test.sql`. A política de dono é dividida em `select` e `insert` (sem `update`/`delete`), o que o teste de catálogo da SPEC-007 já aceita (CA-3 de lá: uma ou mais políticas de dono).
- **Índice:** `consents` usa o índice da restrição `unique`, que começa por `user_id`.
- **Visões:** nenhuma muda.
- **Backup e restauração:** a política declara que exclusões feitas depois do último backup não podem ser reaplicadas se o banco antigo se perder (runbook da SPEC-007).
- **Auth local (`supabase/config.toml`):** `enable_signup = true`; `[auth.email] enable_confirmations = true`; `minimum_password_length = 12` (o `TEST_USER` local tem senha com mais de 12 caracteres); `site_url = "http://localhost:3000"`; `additional_redirect_urls` com `http://localhost:3000/auth/confirm`; `[auth.email.template.confirmation]` e `[auth.email.template.recovery]` apontando para `supabase/templates/*.html` (português, link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/`); `[auth.captcha]` **desligado** no local (testes sem rede; o CAPTCHA de produção é conferido pelo `check:prod`, CA-25).
- **Auth em produção (painel, checklist):** "Allow new users to sign up" (por último, § 5.5); "Confirm email" ligado; senha mínima 12; SMTP do provedor da Q-3 com remetente do domínio verificado; modelos de confirmação e recuperação colados dos arquivos versionados; Turnstile com a chave secreta; Site URL e URLs de redirecionamento só de produção; limites de envio conferidos (30 por hora no Supabase com SMTP próprio).
- **Tipos e docs:** `npm run db:types`; doc 03 (`consents`, `legal_document`).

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
- **Casca pública:** as páginas de visitante reaproveitam o *layout* do login (painel de marca a partir de 1024 px).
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
| Vazio | — | Sem aceites registrados (conta anterior ao portão): "Nenhum aceite registrado." |
| Erro de validação | Resumo focado + erro por campo, valores mantidos (exceto senhas) | Idem |
| Erro do serviço | Mensagens de § 5.2, sem detalhe técnico | CA-24 |
| Sucesso | "Enviamos um link…", "Senha alterada." | Download; redireciona com "Sua conta e seus dados foram excluídos." |

**Teclado e leitor de tela:** ordem natural; `Enter` envia; a contagem do reenvio usa `aria-live="polite"` só ao começar e ao terminar; o foco vai para o resumo de erro ou para a mensagem de sucesso. **Sem JavaScript:** formulários são `<form>` com Server Action (padrão do doc 06), mas com o Turnstile ligado o envio exige JavaScript, e um `<noscript>` explica (P-6). Exportação, páginas legais e logout funcionam sem JavaScript.

### 5.5 Ordem de implantação (cadastro por último)
0. **Pré-requisitos:** SPEC-007 em produção; Q-3 respondida e conta no provedor de SMTP criada; texto da política e dos termos com a conferência jurídica (Q-4, P-2, P-4); decisão sobre quando divulgar (P-5).
1. **PR com migração, código, testes e docs.** Local verde: `lint`, `typecheck`, `test`, `db:test`, `test:int`, `test:e2e`.
2. **Antes do `db:push`:** `npm run backup`.
3. `npm run db:push` (só a migração nova na lista do *dry-run*). A produção continua com o código da `main`, que não percebe a mudança.
4. `npm run db:test:remote` com os testes da branch.
5. `npm run check:prod` **da branch, ainda com o cadastro desligado:** as checagens de escrita e leitura anônimas negadas passam; as de cadastro ligado e CAPTCHA falham, como esperado nesta etapa.
6. **Merge** (a Vercel publica). Com o cadastro desligado no painel, `/signup` mostra "O cadastro está fechado no momento." O dono entra, passa pelo portão de consentimento (CA-18) e confere a seção Conta e a exportação.
7. **Configurar o Auth no painel** (SMTP, modelos, Turnstile, Site URL, redirecionamentos, senha 12, "Confirm email"), variáveis da Vercel (`SITE_URL`, `TURNSTILE_SITE_KEY`) e redeploy. O dono testa a recuperação de senha com a própria conta.
8. **Ligar o cadastro** no painel e rodar `npm run check:prod`: todas as checagens passam.
9. Cadastro real com um e-mail secundário do dono: confirmar, aceitar, exportar, excluir pela interface (CA-29).
10. Runbooks atualizados (checklist do painel, `check:prod` novo, rotina de capacidade a 70%).

**Reverter:** desligar o cadastro no painel (efeito imediato) e, se preciso, "Promote" da implantação anterior. A migração não é revertida. Remover algo dela exige migração nova.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `decideAccess`, `resendWaitSeconds`, `consentStatus`, `decideConsentGate`, `buildExportFile`, integridade dos textos legais, esquemas Zod, `EXPORTED_TABLES` contra a classificação, `check-production` com `fetch` simulado, espião de `console.error` | CA-1 a CA-5, CA-16, CA-21, CA-25, CA-28 |
| Componente | `SignupForm`, `ResendConfirmation`, `LoginForm`, `ForgotPasswordForm`, `ResetPasswordForm`, `TurnstileWidget` (com e sem chave), `ConsentForm`, `AccountSection`, `DeleteAccountForm`, páginas legais e de visitante | CA-8, CA-10, CA-11, CA-13 a CA-15, CA-19, CA-22 |
| Integração | Cadastro real no Supabase local com leitura do e-mail local, confirmação, login não confirmado, e-mail repetido, recuperação, consentimentos do cadastro gravados no primeiro login, portão, exportação de A sem dados de B e com mais de 1.000 linhas, exclusão real, falhas simuladas | CA-7, CA-9, CA-12, CA-17, CA-18, CA-20, CA-23, CA-24 |
| pgTAP | `account.test.sql` e `rls.test.sql` com `consents` | CA-6 |
| E2E | **Jornada 10 (nova)**, cadastro → e-mail local → confirmação → `/` → recuperação de senha → páginas legais → portão de consentimento com versão nova (fixture); **jornada 11 (nova)**, seção Conta → exportação → exclusão → login falha → recadastro; ambas com usuários descartáveis, axe nos dois temas e 360 px; **jornada 1** com os links novos | CA-8, CA-9, CA-12, CA-13, CA-15, CA-17, CA-19, CA-20, CA-23, CA-27 |
| Manual | Checklist de implantação no PR | CA-18, CA-29 |

Casos-limite: senha com exatamente 12 caracteres e com 11; senha com acentos perto de 72 bytes; e-mail com maiúsculas e espaços; reenvio aos 59 s e aos 60 s; link de confirmação reutilizado e adulterado; aceite de versão futura; usuário sem nenhum aceite (dono e conta de teste); tabela com 1.001 linhas na exportação; exclusão com e-mail digitado em maiúsculas; usuário B não vê nem baixa dado de A (CA-6, CA-20).

## 7. Riscos e alternativas descartadas
**Riscos**
- **Ordem das checagens do Auth no `check:prod`:** a checagem de CAPTCHA supõe que o Auth confere o CAPTCHA antes das credenciais no login por senha (assim ele devolve `captcha_failed` sem chegar a `invalid_credentials`). Confirmar no passo 8; se o comportamento for outro, trocar o método antes de fechar a spec, sem nunca criar conta em produção.
- **Usuários novos sem pesos personalizados antes da SPEC-009** (C-5): se o cadastro abrir antes da SPEC-009, o mapa mostra a prioridade com os pesos do seed. Mitigação: só abrir ou divulgar depois da SPEC-009 (P-5).
- **Limite de e-mails** (R-5): 30 por hora no Supabase e 100 por dia no provedor recomendado. Mitigação: mensagem própria (CA-10), reenvio com espera, Turnstile.
- **Dependência da Cloudflare:** se o Turnstile cair, ninguém entra. Mitigação: o dono pode desligar o CAPTCHA no painel temporariamente (o `check:prod` acusa).
- **Prova do aceite com `accepted_at` do primeiro login:** o cadastro não tem sessão, então o aceite é gravado no primeiro login a partir de `user_metadata` (que o próprio usuário pode alterar). Aceito: o aceite é declaração do próprio titular; a alternativa com gatilho em `auth.users` foi descartada na SPEC-001 e continua descartada abaixo.
- **Exclusões posteriores ao último backup** não podem ser reaplicadas se o banco antigo se perder. Mitigação: política declara; SPEC-003 com prioridade (R-3).
- **Números envelhecem enquanto a spec está adiada:** limites do Supabase, da Vercel e do provedor de SMTP, preços e o texto da Resolução CD/ANPD nº 2/2022 são conferidos de novo quando a spec sair do adiamento.

**Alternativas descartadas**
- **Exportação e exclusão pela interface já na SPEC-007:** ver SPEC-007 § 3; com o cadastro fechado, o painel e o atendimento direto do dono bastam.
- **Exclusão com `service_role` no servidor Next.js:** ADR-014, ADR-008, doc 06.
- **Gatilho em `auth.users` para gravar `consents` e `settings` no cadastro:** grava na hora certa, mas acopla o schema interno do Supabase às migrações (SPEC-001 § 7). O primeiro login já cria `settings`; os aceites seguem o mesmo caminho.
- **Verificar o CAPTCHA no `check:prod` por `signUp`:** criaria conta e mandaria e-mail se o CAPTCHA estivesse desligado (SPEC-002 § 5.2).
- **CAPTCHA ligado também no Supabase local com as chaves de teste da Cloudflare:** os testes de integração e E2E passariam a depender de rede; o comportamento de produção é conferido pelo `check:prod`.
- **Exportação por Server Action que devolve o JSON para o cliente montar o arquivo:** exige JavaScript; o *route handler* é um download comum.
- **Aceite separado por documento no cadastro (duas caixas):** mais cliques sem ganho; o registro continua por documento.
- **Confirmação da exclusão só com o e-mail digitado:** protege contra clique acidental, mas não contra sessão esquecida aberta num computador compartilhado; a senha resolve.
- **Guardar IP e agente do navegador no aceite:** mais prova, mais dado pessoal; contraria o dado mínimo do ADR-014.

## 8. Perguntas em aberto
Os identificadores são os mesmos da versão anterior da SPEC-007 e da análise (§ 5), para manter o rastro. A spec está adiada; nenhuma pergunta precisa de resposta até o dono decidir abrir o cadastro.

| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| **Abertura** (bloqueante) | Quando abrir o cadastro? | Só depois da SPEC-009 (pesos zerados e onboarding) e com os gatilhos do ADR-014 § B.1 cumpridos. | |
| **Q-18 revista** (bloqueante) | O banco de questões continua com texto integral (ADR-018, opção A) quando outras pessoas puderem se cadastrar? | Rever o ADR-018 com conferência jurídica e as verificações pendentes dele antes de abrir; alternativa de menor risco: opção (C), questão por referência. | |
| Q-2 (análise § 5) | Modelo de login. | — | **Respondida (2026-12-03):** só e-mail e senha, senha mínima de 12, administração pelo repositório sem tela. |
| **Q-3** (bloqueante; análise § 5) | Provedor de SMTP gratuito. | Resend com domínio próprio (o domínio é custo fora do "custo zero"); alternativas sem domínio no ADR-014. | Adiada pelo dono (2026-12-03): decidir nesta spec, quando o cadastro for aberto. |
| **Q-4** (bloqueante para publicar a política; análise § 5) | Quem é o controlador dos dados, com qual e-mail de contato? | — | **Respondida em parte (2026-12-03):** o dono, pessoa física, por enquanto, com o e-mail de contato do dono, definido quando a política for publicada. Falta a conferência jurídica das bases legais, do regime de pequeno porte e da transferência internacional (ADR-014 § B.4). |
| Q-5 (análise § 5) | Conta inativa: apagar depois de quanto tempo? | 12 meses sem login, aviso 30 dias antes. Aqui só entra o texto da política; a rotina é outra spec. | |
| **P-1** (bloqueante) | Rotas em inglês (`/signup`, `/privacy`, `/terms`, ADR-007, como `/login` e `/settings`) ou em português (`/cadastro`, `/privacidade`, `/termos`, como na análise)? | **Inglês**, pelo ADR-007. Se preferir português nas páginas públicas, é preciso registrar a exceção no ADR-007 (ou num ADR novo) antes do código. | |
| P-2 | Guardar a prova do aceite depois da exclusão da conta? | **Não**: apagar com a conta. Guardar exigiria manter vínculo com uma pessoa que pediu exclusão; conferir com a orientação jurídica da Q-4. | |
| P-4 | Idade mínima nos termos de uso? | **18 anos**, evitando o tratamento de dados de crianças e adolescentes (LGPD art. 14); confirmar com a orientação jurídica. | |
| P-5 | Abrir antes ou depois da SPEC-009? | **Depois.** Se abrir antes, não divulgar até a SPEC-009. O risco de § 7 é de experiência, não de segurança. | |
| P-6 | Aceita que cadastro, login, recuperação e exclusão exijam JavaScript em produção (Turnstile) e que a chave do site seja lida no servidor (sem `NEXT_PUBLIC_`)? | **Sim** para os dois. | |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação, a partir da divisão da SPEC-007 depois das respostas Q-2 a Q-4 do dono: reúne cadastro, confirmação, SMTP, Turnstile, termos e privacidade, consentimento, exportação e exclusão pela interface, ping diário e `check:prod` invertido, com o texto da versão anterior da SPEC-007. Adiada até o dono decidir abrir o cadastro. CAs renumerados de CA-1 a CA-29. |
| 2026-12-03 | O ping diário (P-8, respondida pelo dono) foi para a SPEC-007: saem daqui o escopo, o CA-26 (agora "movido para a SPEC-007, CA-14", sem renumerar), a rota e o `vercel.json`, a variável `CRON_SECRET` e o item de runbook. `OPEN_ROUTES` passa a nascer na SPEC-007 com `/api/keepalive`; esta spec só acrescenta `/privacy`, `/terms` e `/auth/confirm`. |
