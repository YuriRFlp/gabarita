# ADR-014 — Estrutura multiusuário agora, cadastro aberto depois: RLS de referência só leitura, isolamento e LGPD

**Status:** aceito (dono, 2026-12-03) · **Data:** 2026-12-03 (revisto em 2026-12-03 com as respostas Q-2 a Q-4) · **Origem:** [análise da nova visão](../estudos/nova-visao-analise.md) (A-4, A-5, C-1, C-3, C-4, C-14, Q-1 a Q-5, R-1, R-3 a R-7, R-9, R-10, R-14) · **Substitui:** [ADR-005](ADR-005-rls-uso-pessoal.md) · **Substitui em parte:** [ADR-008](ADR-008-implantacao-e-backup-locais.md) (só a premissa de "um único usuário", que passa a ser "o dono e no máximo uma conta de teste, sobre uma estrutura multiusuário"; o cadastro desligado verificado pelo `check:prod`, a aplicação de migrações, os segredos, a homologação, a configuração de Auth pelo painel e a rotina de backup continuam valendo)

> **Nota de status (2026-12-30):** no § A.2, a frase que diz que o seed grava como dono do banco é substituída pelo [ADR-030](ADR-030-implantacao-automatica-com-ambiente-protegido.md) a partir da fase 4 da SPEC-025, quando o seed passa a usar um papel limitado.

## Contexto
A nova visão transforma o Gabarita em planejador multiusuário. O dono decidiu (respostas de 2026-12-03, análise § 5) fazer isso em duas etapas: **a estrutura multiusuário entra agora; o cadastro público continua desligado** e só abre numa etapa futura, quando ele decidir. Até lá, existem só a conta do dono e, no máximo, uma conta de teste criada por ele para alguém avaliar o portfólio.

O ADR-005 foi escrito para um único usuário e já previa a revisão ("se o projeto virar multiusuário, restringir escrita nas tabelas de referência"). O que existe hoje impede tanto a conta de teste segura quanto, no futuro, o cadastro aberto:

- **Escrita aberta na referência (A-4).** Na migração inicial (§ 8), as 10 tabelas de referência e conteúdo (`exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences`, `papers`, `questions`, `question_topics`, `essay_prompts`) têm a política `authenticated_*` com `using (true) with check (true)`. Qualquer conta autenticada pode inserir, alterar e apagar a taxonomia, os concursos e as incidências de todos. **Basta uma segunda conta (a de teste) para isso virar risco real.**
- **Sem chave estrangeira para `auth.users` (A-5).** As colunas `user_id` têm só `default auth.uid()`. Apagar um usuário no Auth, inclusive pelo painel, deixa órfãos todos os dados dele. A frase do doc 03 "multiusuário possível sem migração grande" só vale em parte (C-14).
- **Cadastro desligado como requisito verificado.** O ADR-008 e a SPEC-002 (CA-7) tratam "cadastro desligado" como checagem de produção (`checkSignupDisabled` em `scripts/check-production.ts`, que lê `disable_signup` em `/auth/v1/settings`). Com o cadastro ainda fechado, essa checagem continua certa.
- **Módulo de questões fora do repositório (Q-1).** O banco e o módulo de questões estão no computador pessoal do dono, ainda não enviados. Até o merge desse módulo, a estrutura (colunas e FKs) de `questions`, `papers`, `question_topics`, `exams` e `subtopics` não pode mudar.
- **Para a etapa futura (cadastro aberto), o que foi pesquisado:**
  - **E-mail do Supabase.** O serviço de e-mail embutido manda no máximo 2 e-mails por hora e só para endereços da equipe do projeto ([auth-smtp](https://supabase.com/docs/guides/auth/auth-smtp)). Sem SMTP próprio, ninguém de fora recebe confirmação de cadastro nem recuperação de senha. Com SMTP próprio, o limite inicial do Supabase é de 30 e-mails por hora, ajustável no painel. Contas criadas pelo dono no painel ("Create new user", "Auto Confirm User") não precisam de e-mail, como na SPEC-002.
  - **Limites dos planos gratuitos (ADR-001).** Supabase Free: banco de 500 MB para todos os usuários somados; ao passar disso o projeto devolve HTTP 402 e para de atender, não fica em modo só leitura ([database-size](https://supabase.com/docs/guides/platform/database-size)); 50.000 usuários ativos por mês; 5 GB de tráfego de saída; pausa após 7 dias sem uso; sem backup automático. Vercel Hobby: "You shall only use the Services under a Hobby plan for your personal or non-commercial use" ([termos, seção 4](https://vercel.com/legal/terms)); 1 milhão de invocações, 100 GB de transferência e cron no máximo 1 vez por dia.
  - **LGPD.** Com cadastro aberto, o serviço passa a tratar dados pessoais de terceiros (e-mail, histórico de estudo, endereço IP nos logs dos provedores). A lei se aplica mesmo sem fim econômico, porque o serviço é oferecido ao público.
  - **Proteção contra senha vazada** (verificação no Have I Been Pwned) é recurso do plano Pro do Supabase e não está disponível no Free (R-9).

## Decisão

### Respostas do dono que fundamentam esta decisão (2026-12-03)
- **Q-2:** só e-mail e senha; senha mínima de **12 caracteres**, como já está em produção (SPEC-002, P-13). Administração do catálogo, dos editais e do banco de questões feita pelo dono, pelo Claude Code no repositório e `npm run db:push`, **sem tela de administração**.
- **Q-3:** o cadastro público **continua desligado** por enquanto. Contas só criadas pelo dono (a dele e no máximo uma de teste). A plataforma fica estruturada para receber cadastros no futuro; SMTP próprio, Turnstile e o provedor de e-mail ficam para a spec que abrir o cadastro ([SPEC-015](../specs/SPEC-015-abertura-do-cadastro.md)).
- **Q-4:** por enquanto, o controlador é o dono, pessoa física, com o e-mail de contato do dono, definido quando a política for publicada.
- **Q-1 (efeito aqui):** até o merge do módulo de questões, nenhuma mudança de estrutura em `questions`, `papers`, `question_topics`, `exams` e `subtopics`.

### Parte A — Agora: estrutura multiusuário com cadastro desligado ([SPEC-007](../specs/SPEC-007-estrutura-multiusuario-e-isolamento.md))

#### A.1 Contas
- **Cadastro público desligado**, como hoje, e verificado pelo `check:prod` (`disable_signup` verdadeiro). O teste `public-signup.int.test.ts` continua como está.
- **Contas criadas só pelo dono**, no painel do Supabase ("Create new user", "Auto Confirm User"), como na SPEC-002: a dele e, no máximo, **uma conta de teste** para avaliação do portfólio. Não há SMTP próprio nem CAPTCHA nesta etapa: nenhum fluxo manda e-mail para fora.
- **Login só por e-mail e senha**, senha mínima de 12 caracteres no painel do remoto (SPEC-002, P-13). Login social e link mágico ficam fora (Q-2).

#### A.2 RLS: separação entre referência e dados do usuário
- **RLS ativa em todas as tabelas**, como no ADR-005.
- **Referência e conteúdo** (hoje `exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences`, `papers`, `questions`, `question_topics`, `essay_prompts`; depois as novas dos ADRs 015 e 016, como `courts`, `exam_courts`, `positions`, `exam_positions`, `position_incidences`, e `materials` reestruturada pelo ADR-017): uma única política `read_<tabela>` **só de `select` para `authenticated`**, e **nenhuma política de `insert`, `update` ou `delete`**. Sem política, o Postgres nega a escrita. Como segunda camada, a migração revoga `insert`, `update`, `delete` e `truncate` dessas tabelas para `anon` e `authenticated`. O seed grava como dono do banco (`postgres`, que ignora a RLS), pelo `db:push` do administrador. O anônimo continua sem acesso a nada. O que de `questions` e `papers` pode ser mostrado a outros usuários é decidido pelo ADR-018.
- **Política e privilégio não são estrutura:** trocar a política e revogar a escrita nas cinco tabelas do módulo de questões não muda colunas nem FKs, e por isso é feito agora (Q-1). Ponto de atenção registrado na SPEC-007: se o módulo de questões que está fora do repositório importar questões **pela aplicação** (com a sessão de um usuário autenticado), essa importação deixa de funcionar e, no merge, precisa passar a gravar como o seed (`db:push` ou script local com a senha do banco só na sessão, ADR-008).
- **Tabelas do usuário** (`settings`, `study_sessions`, `schedule_items`, `mock_exams`, `answers`, `cards`, `essays`, `ai_requests`, `exam_weights`, `materials` enquanto for pessoal, e as novas, como `user_targets`, `notes`, `plan_revisions` e, na Parte B, `consents`): política `owner_<tabela>` com `using (user_id = auth.uid()) with check (user_id = auth.uid())`, como hoje, e **chave estrangeira `user_id references auth.users(id) on delete cascade`** (A-5), com índice em `user_id` onde a chave primária não começar por ele. A migração confere antes que não há linha órfã (em produção, todas são do dono).
- **Tabelas filhas sem `user_id`** (`review_logs`, `mock_exam_questions` e as que vierem): acesso pela existência do pai do próprio usuário (`exists (select 1 from <pai> where … and user_id = auth.uid())`), como hoje; a exclusão chega a elas pelo `on delete cascade` do pai.
- **Visões** continuam com `security_invoker = true`.
- **pgTAP** (base: `supabase/tests/rls.test.sql`) passa a provar, para **toda** tabela pessoal e filha, que o usuário A não lê, não altera e não apaga linhas do usuário B, nem grava linha em nome de B; e, para **toda** tabela de referência e conteúdo, que nenhum usuário autenticado consegue `insert`, `update` ou `delete`. Para nenhuma tabela nova escapar, um **teste de catálogo** percorre `pg_tables` e `pg_policies` e falha se: alguma tabela de `public` estiver sem RLS; alguma tabela com coluna `user_id` não tiver política de dono e FK para `auth.users` com `on delete cascade`; ou alguma tabela de referência tiver política que não seja só de `select`.

#### A.3 Exclusão de conta como estrutura
- **Função `delete_my_account()`**, `security definer`, `set search_path = ''`, com `execute` revogado de `public` e `anon` e concedido só a `authenticated`, que falha se `auth.uid()` for nulo, registra o `uuid` e a data numa tabela interna `account_deletions` (sem política, para reaplicar exclusões ao restaurar um backup) e executa `delete from auth.users where id = auth.uid()`. As FKs com `on delete cascade` apagam todos os dados do usuário. **Sem `service_role` no aplicativo.** A SPEC-007 confirma no projeto remoto que o dono da função tem `delete` em `auth.users`; se não tiver, a alternativa é decidida lá, sem levar a chave secreta ao Next.js.
- **Sem tela nesta etapa.** Com só duas contas conhecidas, o dono apaga a conta de teste pelo painel (a cascata das FKs vale igual) e atende pedidos de exportação ou exclusão do avaliador diretamente. A tela de exclusão e a exportação em JSON entram com a abertura do cadastro (Parte B; a justificativa está na SPEC-007 § 3).

#### A.4 Verificação em produção (`check:prod`)
Continua verificando **cadastro desligado** e a leitura anônima negada. Ganha a checagem de **escrita anônima negada** (tenta `insert` em cada tabela de referência com a chave publicável e espera 401 ou 403). A escrita autenticada negada é provada pelo pgTAP local e por `npm run db:test:remote`.

#### A.5 Administrador
- **Administrador é o dono do projeto**, atuando pelo repositório com o Claude Code: edita o JSON de catálogo, taxonomia e editais (ADR-004, ADR-015) e, quando o módulo de questões entrar, o banco de questões; regenera o seed e aplica com `npm run db:push`, como no ADR-008. **Não há papel de administrador dentro do aplicativo** nem tela de administração (Q-2).
- **Evolução registrada (não implementar agora):** se um dia houver tela de administração, a autorização usa uma função `is_admin()` (`security definer`, `stable`) que lê `auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'`. O `app_metadata` só é alterável com privilégio de servidor, nunca pelo próprio usuário (ao contrário do `user_metadata`). As políticas de escrita na referência passam a ser `with check (is_admin())`. Essa mudança exige spec e ADR próprios.

#### A.6 Vercel Hobby e custo
O Gabarita continua gratuito e sem monetização (sem anúncio, doação com contrapartida ou venda), dentro do uso não comercial da Vercel Hobby (R-7). Qualquer monetização exige ADR novo com plano pago.

#### A.7 Pausa de 7 dias do Supabase Free (R-6)
Um cron diário da Vercel (o único permitido no Hobby) chama `/api/keepalive`, protegido por `CRON_SECRET`. A rota faz uma consulta real ao banco, por uma função sem dado e a chave publicável (sem `service_role`), para o avaliador do portfólio nunca encontrar o projeto pausado. Decisão do dono (P-8, 2026-12-03); detalhe na [SPEC-007](../specs/SPEC-007-estrutura-multiusuario-e-isolamento.md).

### Parte B — Depois: abertura do cadastro ([SPEC-015](../specs/SPEC-015-abertura-do-cadastro.md), adiada)
Esta parte registra a direção já pesquisada para quando o dono decidir abrir o cadastro. **Não é implementada agora.** Abrir o cadastro exige a SPEC-015 aprovada com todos os gatilhos abaixo cumpridos. Se, na hora, alguma escolha mudar (provedor de e-mail, base legal, regime de pequeno porte), um ADR novo substitui esta parte, sem editar a Parte A.

#### B.1 Gatilhos para abrir o cadastro
1. **SMTP próprio** configurado e testado (confirmação e recuperação de senha).
2. **CAPTCHA (Cloudflare Turnstile)** ligado no Auth.
3. **Termos de uso e política de privacidade publicados**, com a **conferência jurídica** das bases legais, do regime de pequeno porte e da transferência internacional.
4. **Consentimento versionado** registrado em `consents`.
5. **Exportação dos próprios dados e exclusão de conta pela interface.**
6. **Monitoramento de capacidade** (tamanho do banco) com a ação a 70% definida.
7. **`check:prod` invertido** (cadastro ligado, confirmação exigida, CAPTCHA ligado).
8. A Parte A em produção (RLS de referência só leitura, FKs e pgTAP), que é pré-requisito de tudo.

#### B.2 Cadastro e login
- **E-mail e senha, com confirmação de e-mail obrigatória** (`Confirm email` ligado no painel). Senha mínima de 12 caracteres (Q-2), com orientação de boa prática na tela, já que a verificação de senha vazada não existe no Free.
- **SMTP próprio obrigatório.** Recomendação da análise: Resend Free, 3.000 e-mails por mês e 100 por dia ([preços](https://resend.com/pricing)), com domínio próprio verificado. O teto efetivo passa a ser o menor dos dois limites: 30 por hora no Supabase e 100 por dia no Resend, contando confirmações, reenvios e recuperações de senha. A tela de cadastro avisa quando o envio falhar por limite (R-5). A escolha do provedor fica para a SPEC-015 (Q-3).
- **CAPTCHA com Cloudflare Turnstile**, integração nativa do Supabase Auth ([auth-captcha](https://supabase.com/docs/guides/auth/auth-captcha)), gratuito e sem teto de uso citado na documentação do Supabase. O widget fica nas telas de cadastro, login e recuperação de senha. A chave do site é pública; a chave secreta fica só no painel do Supabase.
- **Limites do Auth** ([rate-limits](https://supabase.com/docs/guides/auth/rate-limits)): 30 requisições a cada 5 minutos por IP em `/signup` e `/recover`; reenvio de confirmação no máximo 1 a cada 60 segundos. Ficam nos valores padrão; a interface mostra o tempo de espera em vez de um erro genérico.
- **Aceite dos termos e da política de privacidade** no cadastro, registrado em `consents` (B.4).

#### B.3 Limites e capacidade
- **Estimativa de ~5 MB por usuário ativo por ano** (respostas, cartões, logs de revisão, sessões, plano), a confirmar com o uso real do dono. Com a referência ocupando uma fração pequena, o Free comporta da ordem de 80 a 90 usuários ativos por ano antes dos 500 MB; o limite que aperta é o tamanho do banco, não os 50.000 MAU.
- **Medidas:** o calendário guarda só os próximos **14 dias** materializados em `schedule_items`; o resto é calculado no `domain/` (vale já, pela SPEC-010). Contas inativas são apagadas depois de um prazo com aviso por e-mail (Q-5; recomendação: 12 meses sem login, aviso 30 dias antes), por rotina do administrador na máquina local, com a senha do banco só na sessão (ADR-008), sem `service_role` no aplicativo. O tamanho do banco é medido pela mesma rotina local; ao passar de **70% (350 MB)**, o administrador desliga o cadastro no painel até decidir (limpeza, plano pago ou ADR novo). Limites por usuário contra abuso (R-14): tamanho máximo por importação, teto de linhas por usuário em tabelas de texto livre (`notes`, `external_practice`) e validação Zod em toda entrada; os números ficam nas specs donas (esses limites valem já, porque protegem também contra a conta de teste).

#### B.4 LGPD
- **Controlador:** o dono do projeto, pessoa física, com o e-mail de contato do dono, definido quando a política for publicada (Q-4). Supabase, Vercel, o provedor de SMTP e a Cloudflare atuam como operadores e são listados na política, com a região do projeto do Supabase e a transferência internacional de dados, se houver (**conferir com orientação jurídica**).
- **Agente de tratamento de pequeno porte:** a Resolução CD/ANPD nº 2/2022 prevê regime simplificado (inclusive para pessoa natural que atua como controlador), com flexibilização do encarregado, desde que haja canal de comunicação com o titular, e prazos diferenciados, salvo tratamento de alto risco. **Conferir o texto da resolução** antes de publicar a política e registrar o enquadramento na SPEC-015.
- **Base legal:** execução de contrato (art. 7º, V) para a conta e o serviço de estudo; legítimo interesse (art. 7º, IX) para segurança e prevenção de abuso (CAPTCHA, limites, logs dos provedores); consentimento (art. 7º, I) só para o que for opcional, se vier a existir. **Pendente de confirmação jurídica.**
- **Dado mínimo:** só o e-mail é obrigatório (mais a senha, guardada como hash pelo Supabase Auth). Nada de nome, CPF, telefone ou data de nascimento. Dado pessoal não vai para logs da aplicação (vale já).
- **Política de privacidade e termos de uso** públicos, versionados no repositório (texto e identificador de versão). A política declara a retenção nos backups e não promete o que não existe (por exemplo, backup automático).
- **Consentimento registrado:** tabela pessoal `consents (user_id, document, version, accepted_at)`, com `document` em `privacy_policy | terms`. Versão nova de um documento pede novo aceite no próximo acesso, antes de qualquer outra tela.
- **Exportação dos próprios dados** em JSON com a sessão do usuário. A RLS garante o recorte; a lista de tabelas vem dos tipos gerados (como o `check:prod`), e um teste falha se uma tabela pessoal ficar fora da exportação.
- **Exclusão de conta pela interface**, que chama a `delete_my_account()` da Parte A. O registro em `consents` é apagado com a conta (**conferir** se é preciso guardar prova do aceite após a exclusão).
- **Retenção nos backups:** o backup semanal (ADR-008, 8 cópias) passa a conter dados de terceiros. Uma conta excluída some dos backups quando a última cópia anterior à exclusão sai da retenção, em até cerca de 8 semanas; a política declara esse prazo. Ao restaurar um backup, as exclusões feitas depois dele são reaplicadas a partir de `account_deletions` (Parte A). A SPEC-003 ganha prioridade (R-3).
- **Canal do titular:** o e-mail de contato atende pedidos de acesso, correção e exclusão; correção do e-mail é feita pelo próprio usuário na conta.

#### B.5 Abuso no cadastro
Turnstile, confirmação de e-mail, limites do Auth por IP e de reenvio, e limites por usuário no banco (R-14). Sem fila, serviço pago ou listas de bloqueio próprias.

#### B.6 `check:prod` invertido
A checagem `signup disabled` é invertida. O `check:prod` passa a verificar, pelos endpoints públicos: cadastro ligado (`disable_signup` falso), confirmação de e-mail exigida (`mailer_autoconfirm` falso) e CAPTCHA ligado, além da escrita e da leitura anônimas negadas que já existem desde a Parte A. O teste `public-signup.int.test.ts` muda no mesmo sentido. Como o `/auth/v1/settings` pode não expor o estado do CAPTCHA, a SPEC-015 define como verificá-lo sem criar conta real em produção. Nesse momento, o ADR-008 é substituído também no ponto do cadastro desligado verificado e no conteúdo do backup.

## Alternativas consideradas
- **Abrir o cadastro já, com tudo junto (versão anterior deste ADR):** entrega a visão completa de uma vez, mas obriga a escolher provedor de SMTP e domínio, publicar política com conferência jurídica e assumir dados de terceiros antes de haver produto que justifique (SPEC-008 a SPEC-010). O dono preferiu adiar (Q-3). A pesquisa foi mantida na Parte B.
- **Continuar pessoal, sem mudar a RLS nem as FKs, até decidir abrir:** menos trabalho agora, mas a conta de teste já seria uma segunda conta com escrita em toda a referência (A-4), apagar a conta de teste deixaria órfãos (A-5), e as SPECs 008 em diante criariam tabelas sem a regra nova, para corrigir tudo depois. Descartada.
- **Contas por convite com e-mail (cadastro desligado, "Invite user" no painel):** o convite também exige SMTP próprio. Com só uma conta de teste, criar pelo painel com "Auto Confirm User" basta. Pode voltar como etapa intermediária na SPEC-015.
- **Administrador por tabela `admins` com RLS:** dá papel dentro do app já agora, mas acrescenta tabela, política que consulta a si mesma (risco de recursão e de erro de configuração) e uma tela que ninguém usa nesta fase. Se um dia houver tela de admin, `app_metadata` é mais simples e não é editável pelo usuário. Descartada agora.
- **Supabase Pro (US$ 25 por mês):** traz backup diário, proteção contra senha vazada, 8 GB de banco e sem pausa. Quebra o custo zero (ADR-001). Fica como saída se o banco passar de 70% ou se o número de usuários justificar.
- **Só login social (Google):** dispensa SMTP para confirmação e senha, mas exige conta Google, amarra a identidade a um terceiro e não elimina e-mail para avisos. Fica como complemento futuro (Q-2, opção b).
- **Link mágico:** cada login gasta um e-mail, e o teto de 100 por dia do Resend acabaria com poucos usuários. Descartada.
- **SMTP sem domínio próprio** (Gmail com senha de app ou remetente único verificado no Brevo): evita o custo do domínio, mas usa a conta pessoal do dono como remetente ou sofre com entrega (SPF/DMARC do domínio do remetente). Fica como alternativa na SPEC-015; limites a conferir na hora da escolha.
- **Exclusão de conta com `service_role` no servidor Next.js:** funciona, mas leva a chave que ignora toda a RLS para a Vercel, contra o ADR-008. Descartada.
- **Escrita na referência para autenticados com revisão posterior:** é o estado atual (A-4). Descartada.
- **Adiar a troca de política nas tabelas do módulo de questões até o merge dele:** evitaria quebrar uma eventual importação pela aplicação, mas deixaria `questions`, `papers`, `question_topics`, `exams` e `subtopics` com escrita aberta para a conta de teste, e o teste de catálogo teria de abrir exceção. Descartada: política não é estrutura (Q-1), e o merge confere a importação.

## Consequências
- A primeira migração do plano (SPEC-007) remove as políticas `authenticated_*`, cria as `read_*`, revoga a escrita, acrescenta as FKs, `account_deletions` e `delete_my_account()`, sem mudar colunas nem FKs das cinco tabelas do módulo de questões.
- `rls.test.sql` muda de "escrita autenticada nas de referência" para "nenhuma escrita"; entra o teste de catálogo. O `especialista-banco` e o `revisor-codigo` passam a conferir: isolamento por usuário, nenhuma escrita em referência, FK para `auth.users` em toda tabela pessoal e dado pessoal fora de logs. As SPECs 008 em diante já nascem com a regra.
- O merge do módulo de questões passa a ter um ponto de conferência: nenhuma escrita em referência pela aplicação, e os testes dele criam os usuários fictícios em `auth.users` (exigência das FKs).
- O `check:prod` continua exigindo cadastro desligado e ganha a escrita anônima negada. O dono pode criar a conta de teste pelo painel sem nenhuma outra mudança.
- O ADR-001 continua sem ressalva nesta etapa: nada de domínio nem SMTP pago. A ressalva do domínio próprio só aparece com a SPEC-015.
- Enquanto o cadastro estiver desligado, o dono é controlador apenas dos dados da conta de teste (Q-4); usando para ela um e-mail que pertença ao próprio dono, nenhum e-mail de terceiro entra no banco nem nos backups. A política, os termos e o canal de contato continuam pré-requisitos para abrir o cadastro (R-10).
- O backup manual semanal (R-3) só passa a proteger dados de terceiros com a Parte B.
- O doc 03 corrige a decisão de modelagem sobre `user_id` e passa a descrever a regra de RLS por bloco. `CLAUDE.md`, `README.md`, doc 01 e os agentes passam a dizer "estrutura multiusuário, cadastro fechado (uso do dono e de uma conta de teste)" quando a SPEC-007 for implementada, e deixam de falar em uso pessoal só com a SPEC-015.
