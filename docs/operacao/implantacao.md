# Runbook de implantação

Procedimentos para colocar o Gabarita no ar e mantê-lo. Origem: [SPEC-002](../specs/SPEC-002-implantacao.md) e [ADR-008](../adr/ADR-008-implantacao-e-backup-locais.md). Backup e restauração ficam em [backup-e-restauracao.md](backup-e-restauracao.md).

Convenções:
- **URL de produção** é a que aparece no painel da Vercel. Neste repositório público, o valor real aparece só no `README.md`, junto da conta de demonstração (exceção à P-15 da SPEC-002); os runbooks não o repetem. No mais, ele fica nos painéis e no seu `.env.production.local` (já ignorado pelo git).
- `<ref>` é o identificador do projeto Supabase (painel do Supabase, em Project Settings).
- Todos os comandos rodam na raiz do repositório, na sua máquina (WSL), com Node 26 (`nvm use`) e **Docker em execução** (a CLI usa a imagem do Postgres).
- Nenhuma senha ou chave entra em arquivo versionado, `.env*` ou segredo do GitHub Actions. A senha do banco remoto vive no gerenciador de senhas.

## 1. Senha do banco só na sessão

`db:push`, `db:test:remote` e `backup` exigem `SUPABASE_DB_PASSWORD` na sessão do terminal. Sem ela, os scripts terminam com erro dizendo qual variável falta. Defina-a sem deixar rastro no histórico:

```bash
read -s SUPABASE_DB_PASSWORD   # cole a senha do gerenciador e tecle Enter
export SUPABASE_DB_PASSWORD
```

Ela vale só para aquela sessão do terminal. Nunca a coloque em `.env*`, em arquivo versionado nem em segredo do GitHub.

## 2. Primeira implantação

Faça na ordem. Cada passo cita o critério de aceite da SPEC-002 que ele cobre.

### 2.1 Contas (CA-16)
- [ ] 2FA ligado no GitHub, na Vercel e no Supabase.
- [ ] Regra (ruleset) da `main` no GitHub: exige pull request e o check `verify` verde antes do merge; não aceita push direto nem force push.

### 2.2 Projeto Supabase (CA-13)
Antes de criar, confira se o plano Hobby da Vercel permite escolher a região das funções (P-1): a região do Supabase não muda depois de criado.

1. Criar o projeto na região `sa-east-1` (São Paulo), com a senha do banco gerada pelo gerenciador de senhas.
2. Conferir a versão do Postgres: precisa ser a 17 (`major_version = 17` do `supabase/config.toml`). Se vier outra, pare e decida antes de mudar o `config.toml`.
3. Ajustes no painel (o `config.toml` só vale para o local):
   - [ ] Auth: cadastro por e-mail **desligado**.
   - [ ] Auth: login anônimo **desligado**.
   - [ ] Auth: comprimento mínimo de senha **12**.
   - [ ] Database: SSL obrigatório **ligado**.
   - [ ] Site URL e URLs de redirecionamento: ficam para o passo 2.5 (precisam da URL da Vercel).

### 2.3 Banco: migrações, seed e pgTAP (CA-8, CA-9)
```bash
npm run db:link -- <ref>     # liga este repositório ao projeto remoto (vínculo em supabase/.temp/, ignorado pelo git)
# defina SUPABASE_DB_PASSWORD (seção 1)
npm run db:push              # verificações, dry-run, confirmação, aplicação
npm run db:test:remote       # pgTAP contra o remoto
```

O `db:push` só aplica se, nesta ordem: a árvore de trabalho estiver limpa; o `HEAD` for igual ao upstream (branch publicada); nenhuma migração que já existe em `origin/main` tiver sido alterada, renomeada ou apagada; as migrações novas tiverem timestamp maior que o da última de `origin/main` e nome no padrão `AAAAMMDDHHmmss_snake_case.sql`. Todos os motivos de recusa são listados. Depois ele mostra o projeto ligado e a saída de `supabase db push --remote --dry-run --include-seed`, e pede que você **digite o identificador do projeto**; qualquer outra resposta aborta sem aplicar.

> **Confira a linha `Target:` do dry-run.** Na CLI 3.2.0 os comandos `db push`, `db dump` e `test db` apontam para o banco **local** por padrão; os scripts do repositório passam `--remote` para mirar o projeto ligado. Mesmo assim, se a saída do dry-run mostrar `Target: local stack (127.0.0.1:54322)`, **não confirme**: o alvo não é o remoto. Ver seção 9.

Checklist de CA-8 e CA-9:
- [ ] No painel (Database, Migrations) ou no SQL Editor, o histórico remoto tem exatamente as migrações de `supabase/migrations/`, com a mesma última.
- [ ] `npm run db:test:remote` passa todos os testes pgTAP (RLS das 30 tabelas, `security_invoker` das visões, tema, `exam_weights` e `target_notice_published`, restrições e contagens do seed: 7 bancas, 9 rubricas, 27 concursos, 38 assuntos, 218 subtópicos, 532 incidências na tabela antiga e 1.026 por cargo).
- [ ] CA-9: as tabelas pessoais têm as mesmas contagens de antes do teste (os testes rodam em transação com `rollback` e não deixam dados nem a extensão `pgtap`). Confira no SQL Editor.

Se `db:test:remote` falhar nos testes de leitura e gravação de `authenticated`, o projeto remoto pode ter vindo sem o padrão de grants do Supabase; a correção seria uma migração nova com `grant`, em spec própria.

### 2.4 Vercel (CA-14)
1. Importar o repositório pela integração Vercel–GitHub.
2. Variáveis no ambiente **Production**: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, com os valores do projeto remoto (Project Settings, API), e `CRON_SECRET` (valor gerado pelo gerenciador de senhas; ver a seção 6). Nenhuma outra, e a chave secreta do Supabase não entra em lugar nenhum.
3. Build com Node 26 (o `engines` do `package.json` exige `>=26 <27`). Se a Vercel não oferecer Node 26, pare e decida (P-14); não afrouxe o `engines` em silêncio.
4. A região das funções (`gru1`) e a implantação só da `main` vêm do `vercel.json` versionado.

Checklist de CA-14:
- [ ] Só as três variáveis existem, em Production: as duas do Supabase com os valores do projeto remoto, e `CRON_SECRET`.
- [ ] O build usa Node 26.
- [ ] A proteção de implantação da Vercel não bloqueia a produção.
- [ ] Push na `main` gera implantação de produção; push em outra branch não gera implantação.
- [ ] A primeira implantação da `main` terminou verde.

Se a Vercel não aceitar o curinga `"**": false` em `git.deploymentEnabled`, a alternativa equivalente é o *Ignored Build Step* do painel com `[ "$VERCEL_GIT_COMMIT_REF" != "main" ]` (e a escolha é registrada na SPEC-002).

### 2.5 Auth com a URL da Vercel e usuário real (CA-13)
- [ ] Supabase, Auth: Site URL = URL de produção; URLs de redirecionamento = só a de produção.
- [ ] Criar o usuário real pelo painel (Authentication, Users, "Create new user"), com "Auto Confirm User" marcado e a senha gerada pelo gerenciador (12 caracteres ou mais). Não há chave secreta nem script envolvidos.
- [ ] Existe exatamente 1 usuário, com e-mail confirmado.
- [ ] Database: versão do Postgres 17 e SSL obrigatório ligado (conferir de novo).

### 2.6 Checagem de produção e login real (CA-10 a CA-12, CA-15)
Defina `PRODUCTION_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` na linha de comando ou em `.env.production.local` (o script lê esse arquivo se existir; todos os valores são públicos) e rode:

```bash
npm run check:prod
```

Ele roda sem credenciais e imprime `OK`/`FALHA` por checagem (sai com código 1 se alguma falhar):
- `/` sem sessão redireciona (307) para `/login?next=%2F`; `/login` responde 200;
- cabeçalhos de segurança, `Strict-Transport-Security` presente e sem `X-Powered-By` em `/login`;
- `GET /auth/v1/settings` com `disable_signup` igual a `true`;
- leitura anônima de cada uma das 30 tabelas de `public` devolve lista vazia ou erro de permissão (401/403), nunca linha;
- escrita anônima negada nas 15 tabelas de referência: um `POST` com corpo `{}` e a chave publicável deve dar 401 ou 403 (o corpo vazio não grava nada, mesmo que os privilégios estivessem errados; 200 ou 201 é falha).

Checklist de CA-15 (login real, no computador e no celular a 360 px):
- [ ] O login leva à casca do app e a linha de `settings` é criada.
- [ ] Escolher "Escuro" em Configurações > Aparência, no computador, aparece no celular no próximo carregamento completo.
- [ ] "Sair" encerra só o aparelho atual.
- [ ] Senha errada mostra "E-mail ou senha incorretos."

### 2.7 Primeiro backup e ensaio (CA-18, CA-25)
Siga [backup-e-restauracao.md](backup-e-restauracao.md): primeiro `npm run backup`, depois o ensaio com `npm run backup:verify -- <diretório>` e o login local com o usuário real. Registre a data na tabela de ensaios.

Registre no PR da implementação cada CA do checklist marcado e com a data (SPEC-002 § 6).

## 3. Implantação de rotina

**Só código**
1. PR aprovado e CI verde (`verify`).
2. Merge na `main`: a Vercel implanta sozinha.
3. O `check:prod` roda sozinho depois da publicação (seção 3.1).

**Com migração** (a migração é aplicada antes do merge, P-5)
1. CI verde no PR (`verify`), que inclui pgTAP, integração e E2E. Se o GitHub Actions estiver fora do ar, espere: a regra da `main` não deixa fazer o merge sem ele. Para uma emergência em produção, a reversão da seção 4 não depende do CI.
2. Branch do PR publicada (`git push`) e árvore limpa.
3. `npm run backup` (cópia antes de alterar o banco; ver o runbook de backup). Faça-o **com a `main` em checkout**, e volte à branch depois: o script exige no dump todas as tabelas do código local, e a tabela que a migração vai criar ainda não existe no remoto.
4. Só para migração que acrescenta FK em `user_id` (SPEC-007): no SQL Editor do remoto, conferir que não há linha órfã. O resultado precisa ser 0 em todas as linhas; se não for, a migração falha com `orphan rows in <tabela>` e não aplica nada.
   ```sql
   select 'materials' as tabela, count(*) as orfas from public.materials x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'settings', count(*) from public.settings x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'study_sessions', count(*) from public.study_sessions x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'schedule_items', count(*) from public.schedule_items x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'mock_exams', count(*) from public.mock_exams x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'answers', count(*) from public.answers x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'cards', count(*) from public.cards x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'essays', count(*) from public.essays x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'ai_requests', count(*) from public.ai_requests x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'exam_weights', count(*) from public.exam_weights x where not exists (select 1 from auth.users u where u.id = x.user_id)
   union all select 'external_results', count(*) from public.external_results x where not exists (select 1 from auth.users u where u.id = x.user_id);
   ```
5. `npm run db:push`: leia o dry-run, confira o alvo e digite o identificador do projeto.
   - **Se o `supabase/seed.sql` mudou desde a última implantação**, o `db:push` pode não executá-lo de novo (ver a seção 9). Depois do push, cole o arquivo inteiro no SQL Editor do remoto e execute. Ele só insere e atualiza.
6. `npm run db:test:remote`.
7. `npm run check:prod` **da branch**, antes do merge, quando a migração mudar o que o anônimo pode fazer (ele confere a escrita anônima nas tabelas de referência).
8. Merge do PR (dispara a implantação da Vercel).
9. O `check:prod` roda sozinho depois da publicação (seção 3.1).

Como a migração chega ao remoto **antes** do código novo, toda migração precisa ser compatível com o código que está em produção: aditiva (tabela, coluna anulável ou com padrão, valor novo de enum, índice). Mudança que quebra o código antigo (renomear, apagar, `not null` sem padrão) é feita em duas etapas (specs ou PRs): expandir e, depois, contrair.

### 3.1 Checagem automática (SPEC-025, fase 1)
Quando publica, a Vercel marca o commit com o status "Vercel", e o workflow "Check production" roda o `check:prod` no commit publicado. Se falhar, abre a issue **"Falha em produção"**, atribuída ao dono, ou comenta na que já estiver aberta. O texto é só o link da execução.

**Configuração, uma vez:** no GitHub, Settings, Secrets and variables, Actions, aba **Variables**, crie `PRODUCTION_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, com os mesmos valores do `.env.production.local`. São públicos. Sem elas, a checagem falha com "Variáveis ausentes".

**Quando a issue aparecer:**
1. Abra o link e leia as linhas `FALHA`.
2. Se parecer falha de rede, use "Re-run failed jobs".
3. Se for real, corrija por PR ou reverta (seção 4). Nada é revertido sozinho. Não há garantia de que uma reversão pelo painel da Vercel acione a checagem: rode `npm run check:prod` à mão.
4. Feche a issue quando a checagem voltar a passar. Com ela aberta, uma falha nova vira comentário.

**Limite:** o GitHub lista no máximo 10 branches por commit. Com 11 ou mais contendo o commit publicado, a checagem pode não rodar. Nesse caso, rode `npm run check:prod` à mão.

## 4. Reverter

- **Código:** no painel da Vercel, "Promote" da implantação anterior (não gera build novo). Se a migração já aplicada era aditiva, o código antigo continua funcionando.
- **Migração:** não se reverte editando a migração aplicada. Corrige-se com uma migração nova ou, em último caso, restaura-se o backup tirado antes do `db:push` (ver [backup-e-restauracao.md](backup-e-restauracao.md)).

## 5. PR abandonado com migração já aplicada

Como a migração é aplicada antes do merge, um PR descartado pode deixar no remoto uma versão de migração que não existe mais nos arquivos do repositório. A CLI então recusa novos `db push`, porque o histórico remoto tem uma versão sem arquivo local. Saídas:
- **Trazer a migração para a `main`:** reabra o trabalho e leve o arquivo da migração para a `main` por um PR.
- **Desfazer:** crie uma migração nova que desfaça o efeito e repare o histórico com `supabase migration repair` (consulte `npx supabase migration repair --help` para a sintaxe da versão 3.2.0). Antes de qualquer reparo, faça `npm run backup`.

## 6. Projeto Supabase pausado

O plano gratuito pausa o projeto após 7 dias sem uso (em férias, por exemplo).
- **Sintoma:** o login mostra "Não foi possível entrar agora. Tente de novo em instantes." Esse é o aviso para verificar se o projeto está pausado.
- **Reativação:** painel do Supabase, abrir o projeto e usar o botão de restaurar/reativar (o projeto pausado é reativado pelo painel, sem perda de dados). Aguarde o projeto voltar ao estado ativo e tente o login de novo.
- **Prazo de restauração do plano gratuito:** 1 ano após a pausa. Depois disso o projeto não pode mais ser restaurado pelo painel; só resta recuperar os dados de um backup em um projeto novo (ver `backup-e-restauracao.md`). Fonte: documentação oficial do Supabase, "Project Pausing" (https://supabase.com/docs/guides/platform/free-project-pausing) e o guia de solução de problemas "How To Restore a Project Paused for More Than 1 Year" (https://supabase.com/docs/guides/troubleshooting/restore-project-after-90-days-pause), consultadas em 2026-11-18. Observação: uma versão antiga da documentação e o aviso do painel falam em 90 dias; confira o prazo exibido no painel do projeto. Faça um backup antes de qualquer período de ausência prolongada.
- O backup semanal e o estudo diário contam como uso, mas o Supabase não garante que o backup conte como atividade (P-9).

**Ping diário contra a pausa (SPEC-007, P-8).** O cron do `vercel.json` (`0 9 * * *`) chama `GET /api/keepalive` todo dia. A rota exige `Authorization: Bearer <CRON_SECRET>`, executa `keepalive()` no banco com a chave publicável e responde `200 {"ok":true}`; sem o cabeçalho certo responde 401. No plano Hobby o horário tem precisão de uma hora.
- **Preparação, antes do merge que traz o `vercel.json`:** crie `CRON_SECRET` na Vercel (Settings, Environment Variables, Production), com valor gerado pelo gerenciador de senhas e sem `NEXT_PUBLIC_`. O cron só passa a existir no deploy de produção que contém o `vercel.json`; sem a variável, a primeira chamada recebe 401. Guarde o valor também no gerenciador.
- **Conferência depois do merge:** no painel da Vercel, Cron Jobs, use o botão "Run" uma vez e confira que a chamada voltou `200`. Nos dias seguintes, o log do cron mostra a execução diária. Se vier 401, a variável não existe em Production ou o deploy é anterior a ela: crie a variável e reimplante.
- **Sem o botão "Run"** (a rota pode ser conferida pelo terminal; isso não prova que o agendamento está ativo):
  ```bash
  read -s CRON_SECRET
  curl -i -H "Authorization: Bearer $CRON_SECRET" "<PRODUCTION_URL>/api/keepalive"
  unset CRON_SECRET
  ```
- **Se vier 503:** o banco não respondeu; veja se o projeto está pausado (sintoma acima).
- **Trocar o segredo:** gere um valor novo, atualize `CRON_SECRET` na Vercel e reimplante; a Vercel passa a enviar o novo valor.

## 7. Rotação da senha do banco

Quando a senha vazar ou por higiene:
1. Painel do Supabase, Project Settings, Database: redefinir a senha do banco (gere uma nova no gerenciador de senhas).
2. Atualizar o gerenciador de senhas.
3. Fechar os terminais antigos (a variável `SUPABASE_DB_PASSWORD` só existe na sessão) e definir a nova ao precisar (seção 1).
4. A aplicação na Vercel não usa a senha do banco, então não há o que atualizar lá. A chave publicável é pública por natureza; a proteção é a RLS (ADR-014, que substitui o ADR-005).
5. Conferir com `npm run db:test:remote` que a conexão funciona com a senha nova.

## 8. Conexão por IPv6 e pooler

A conexão direta ao banco do plano gratuito é só IPv6, e o WSL costuma não ter IPv6. O `supabase link` usa o *pooler* por padrão (a opção `--skip-pooler` força a conexão direta; não use). Se `db push`, `db dump` ou `db test` falharem por rede:
- confira se o `link` foi feito sem `--skip-pooler`, refazendo `npm run db:link -- <ref>`;
- a CLI 3.2.0 aceita `--remote=<url>` com a URL do *session pooler* (porta 5432, copiada do painel em Connect). Os scripts npm deste repositório não repassam essa opção; use a CLI diretamente e registre o resultado aqui se precisar disso.

### Conta de teste (SPEC-007)

O cadastro continua desligado; a única conta além da do dono é uma conta de teste, criada por ele para o avaliador do portfólio. Tudo pelo painel, sem chave secreta nem script.

**Criar**
1. Painel do Supabase, Authentication, Users, "Create new user".
2. E-mail: um endereço que pertença ao próprio dono (por exemplo, um apelido da caixa dele), nunca o de terceiro, para nenhum e-mail alheio entrar no banco nem nos backups (SPEC-007, P-7). Senha de 12 ou mais caracteres gerada pelo gerenciador. Marque "Auto Confirm User".
3. Entre com a conta no aplicativo e confira que o mapa do edital abre e que os pesos do dono não aparecem (a conta vê só os próprios dados e os pesos padrão do seed).
4. Entregue a senha ao avaliador pelo meio que preferir; não a registre no repositório.

**Apagar ao fim da avaliação**
1. Painel do Supabase, Authentication, Users, "Delete user" na conta de teste. As FKs `on delete cascade` apagam todos os dados pessoais dela.
2. No SQL Editor, confira que nada sobrou, trocando `<uuid>` pelo `id` da conta (copiado do painel antes de apagar). Todas as contagens devem ser 0:
   ```sql
   select 'users' as tabela, count(*) from auth.users where id = '<uuid>'
   union all select 'materials', count(*) from public.materials where user_id = '<uuid>'
   union all select 'settings', count(*) from public.settings where user_id = '<uuid>'
   union all select 'study_sessions', count(*) from public.study_sessions where user_id = '<uuid>'
   union all select 'schedule_items', count(*) from public.schedule_items where user_id = '<uuid>'
   union all select 'mock_exams', count(*) from public.mock_exams where user_id = '<uuid>'
   union all select 'answers', count(*) from public.answers where user_id = '<uuid>'
   union all select 'cards', count(*) from public.cards where user_id = '<uuid>'
   union all select 'essays', count(*) from public.essays where user_id = '<uuid>'
   union all select 'ai_requests', count(*) from public.ai_requests where user_id = '<uuid>'
   union all select 'exam_weights', count(*) from public.exam_weights where user_id = '<uuid>'
   union all select 'external_results', count(*) from public.external_results where user_id = '<uuid>'
   union all select 'user_targets', count(*) from public.user_targets where user_id = '<uuid>';
   ```
3. A exclusão pelo painel **não** grava em `account_deletions`. Se um backup anterior à exclusão for restaurado, apague a conta de teste de novo (ver [backup-e-restauracao.md](backup-e-restauracao.md)).

## 9. A confirmar na primeira implantação

- **Alvo dos comandos na CLI 3.2.0.** Sem projeto ligado, `npx supabase db push --dry-run --include-seed` mostra `Target: local stack (127.0.0.1:54322)`: a CLI é "Local by default" e só usa o projeto ligado com `--remote` (`--linked` é obsoleto e some na v4). Os scripts `db:push`, `db:test:remote` e `backup` já passam `--remote`. Na primeira implantação, confirme que a linha `Target:` do dry-run aponta o projeto remoto.
- **O seed é reaplicado a cada push? Não se pode contar com isso (verificado em 2026-12-11).** Depois das migrações do banco de questões, o remoto estava sem `court_only` e `recency_window_years` nos assuntos, que vêm do seed: os testes 54 e 55 de `question_bank.test.sql` falharam no `db:test:remote`. Executar o `supabase/seed.sql` no SQL Editor resolveu. A causa provável é a CLI 3.2.0 só atualizar o registro de um seed já aplicado que mudou, sem executá-lo. Por isso, mudança no seed exige a execução manual (seção 3, passo 5). O seed é idempotente (ADR-004); a consequência aceita é que ele sobrescreve `exams.target_weight` e `rubrics.definition` no remoto (o JSON é a fonte da verdade).
- **Migração da SPEC-005 (`exam_weights`).** Ao aplicá-la, o `db:push` deve listar só `20261119000000_exam_weights_and_target_notice.sql` (e o seed); depois, `db:test:remote` com 22 tabelas e `check:prod` (o anônimo não lê `exam_weights`). Registrar aqui se a CLI 3.2.0 reaplicou o seed sem migração pendente. A SPEC-005 ainda não foi implantada.
- **Migração da SPEC-007 (estrutura multiusuário).** Ao aplicá-la, o `db:push` deve listar só `20261203000000_reference_read_only_and_user_fks.sql`. Conferir: a consulta de órfãos deu 0 antes; `db:test:remote` passou com 24 tabelas, incluindo `account.test.sql` (que prova o `delete` em `auth.users` com `rollback`; se faltar privilégio no remoto, parar e decidir a alternativa sem `service_role` no Next.js, ADR-014 § A.3) e `keepalive.test.sql`; `check:prod` da branch passou com a escrita anônima negada; `CRON_SECRET` criado na Vercel antes do merge; "Run" do cron deu `200` depois; o ensaio de restauração foi refeito com as FKs entre `public` e `auth` (backup-e-restauracao.md, seção 4).
  - **Resultado (2026-12-11):** migração aplicada antes do merge (a trava de linhas órfãs da própria migração passou). O primeiro `db:test:remote` falhou só nos testes 54 e 55, pelo seed (item acima); depois de executá-lo, passou, assim como o `check:prod` da branch. PR #11 mesclado (`4cea287`) e implantação da Vercel concluída. `/api/keepalive` chamada à mão com o `CRON_SECRET` respondeu `200`.
  - **Conferido pelo dono depois do merge:** `check:prod` e uso do aplicativo, configuração do Auth no painel (CA-11) e ensaio de restauração.
  - **Execução agendada do cron (2026-12-14):** confirmada nos logs do Supabase (`POST /rest/v1/rpc/keepalive`, `200`, às 06:22 de Brasília).
- **Região das funções no plano Hobby e Node 26 na Vercel** (seções 2.2 e 2.4): conferir no painel.

## 10. Identidade do agente (SPEC-025, fase 2)

O agente trabalha com um GitHub App seu, sem poder de administração, e não com a sua conta. O objetivo é que mudança em caminho do `.github/CODEOWNERS` (workflows, scripts, dependências, migrações, pgTAP) só entre na `main` com a sua aprovação, e que o resto só precise do `verify` verde. Isso só vale depois das provas da seção 10.4.

Faça na ordem. Os passos no GitHub e no Supabase são pelo navegador, e nenhum valor passa pelo chat.

### 10.1 Criar o App
1. No GitHub: foto do perfil, Settings, Developer settings, GitHub Apps, **New GitHub App**.
2. Nome: `gabarita-agent-<algo seu>` (precisa ser único no GitHub). Homepage URL: o endereço do repositório. Em Webhook, desmarque **Active**.
3. Em **Repository permissions**, marque só estas, e nenhuma em Organization ou Account:

   | Permissão | Acesso |
   |---|---|
   | Actions | Read-only |
   | Checks | Read-only |
   | Commit statuses | Read-only |
   | Contents | Read and write |
   | Pull requests | Read and write |

   Metadata (Read-only) entra sozinha. O `agent:login` recusa o App se algo diferir desta lista ou se ele estiver em todos os repositórios.
4. Em "Where can this GitHub App be installed?", escolha **Only on this account** e crie.
5. Na página do App, copie o **Client ID** e clique em **Generate a private key**. O navegador baixa um arquivo `.pem`.
6. No menu **Install App**, instale na sua conta com **Only select repositories** e só o `gabarita`.

### 10.2 Guardar a chave na máquina do agente
No terminal do WSL, com o caminho do arquivo baixado e o Client ID copiado:

```bash
mkdir -p -m 700 ~/.config/gabarita-agent
mv "/mnt/c/Users/<usuário>/Downloads/<arquivo>.pem" ~/.config/gabarita-agent/private-key.pem
chmod 600 ~/.config/gabarita-agent/private-key.pem
echo '<Client ID>' > ~/.config/gabarita-agent/client-id
```

Depois, o agente roda:

```bash
git remote set-url origin https://github.com/YuriRFlp/gabarita.git
npm run agent:login
gh auth status   # a conta ativa termina em [bot]
```

O token vale 1 hora. Quando o `gh` ou o `git` responderem 401, repita o `npm run agent:login`.

### 10.3 Alterar a regra da `main`
No repositório: Settings, Rules, Rulesets, **Protect main**.
1. Em **Bypass list**, adicione **Repository admin** e troque "Always" por **For pull requests only**. Sem isso, você não consegue fazer merge dos seus próprios PRs nesses caminhos, porque ninguém aprova o próprio PR. Não ponha o App do agente nesta lista. A exceção também deixa você fazer merge com o `verify` vermelho: confira antes.
2. Em **Require a pull request before merging**, mantenha **Required approvals** em 0 e marque **Dismiss stale pull request approvals when new commits are pushed** e **Require review from Code Owners**.
3. Salve.

### 10.4 Provar antes de confiar
Antes de cada prova, o agente confere com `gh auth status` que a conta ativa termina em `[bot]` e com `git remote -v` que o endereço é HTTPS: a sua conta ainda está no WSL, e com ela o teste alteraria a regra de verdade. As provas usam PRs temporários, e o resultado vai para a SPEC-025:
1. **CA-4:** alterar a regra da `main`, ler ou gravar segredo de ambiente, publicar um status e enviar um workflow. O GitHub tem de recusar os quatro por falta de permissão, e o código de cada recusa fica anotado. Um 404 não prova nada se o ambiente não existir: nesse caso, crie um ambiente de teste vazio, repita e apague-o.
2. **CA-5:** um PR num caminho do CODEOWNERS, com `verify` verde, fica bloqueado até você aprovar. Um commit novo bloqueia de novo.
3. **CA-6:** um PR fora desses caminhos, com `verify` verde, pode entrar sem aprovação.

**Se o CA-5 não bloquear, pare aqui.** O GitHub não documenta se a revisão de code owner vale com 0 aprovações exigidas. Sem o bloqueio, a proteção não existe, e a decisão volta para você antes de seguir.

### 10.5 Tirar as suas credenciais do WSL
Só depois das provas da seção 10.4.
1. `gh auth logout --hostname github.com --user YuriRFlp`.
2. No GitHub, Settings, Applications, Authorized OAuth Apps: revogue **GitHub CLI**. Em SSH and GPG keys, apague a chave do WSL.
3. No Supabase, Account, Access Tokens: revogue o token da CLI. No WSL, `npx supabase logout`.
4. Tire a pasta `secrets/` do alcance do agente: gerenciador de senhas ou mídia que fique desconectada. Uma pasta do Windows não serve, porque o WSL lê `/mnt/c`. Pelo mesmo motivo, confira que o `.pem` não ficou em Downloads.

Depois disso, use o navegador para aprovar e fazer merge. O `db:push` continua pedindo a senha na sessão (seção 1); faça-o num terminal seu, e não peça ao agente. Ainda não foi testado se ele funciona sem o login da CLI: se falhar, entre de novo com `npx supabase login`, saia ao terminar e revogue o token novo no site.

### 10.6 O que o agente deixa de fazer
- **Mudar `.github/workflows/`:** o GitHub recusa o envio. O agente entrega o arquivo pronto e você o publica pelo site, num PR seu.
- **Repetir um job do CI, mexer em issues e alterar variáveis ou regras:** fica com você, pelo site.

**Se a chave do App vazar:** na página do App, apague a chave e gere outra. Para cortar o acesso na hora, use **Suspend** na instalação.
