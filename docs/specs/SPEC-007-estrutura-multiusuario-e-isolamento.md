# SPEC-007 — Estrutura multiusuário e isolamento de dados

**Status:** concluida · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-14
**Módulo:** `supabase/` (migração, pgTAP), `scripts/` (`check:prod`, `public-tables`), `tests/factories`, `src/app/api/keepalive`, `src/modules/auth` (rota aberta), `vercel.json`, `docs/operacao/` · **ADRs relacionados:** [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (aceito; Parte A; substitui o ADR-005 e a premissa de usuário único do ADR-008), ADR-001, ADR-004, ADR-006, ADR-007, ADR-008, ADR-011, ADR-018

## 1. Objetivo
Deixar o banco do Gabarita pronto para mais de uma conta sem abrir o cadastro. Hoje qualquer usuário autenticado pode alterar a taxonomia e os concursos de todos (A-4), e apagar um usuário deixaria os dados dele órfãos (A-5). Esta spec torna a referência só leitura, liga cada linha pessoal à conta com exclusão em cascata, prova o isolamento entre contas no pgTAP e cria a exclusão de conta como estrutura no banco. O cadastro público **continua desligado** (Q-3): as únicas contas são a do dono e, no máximo, uma conta de teste criada por ele. Abrir o cadastro é da [SPEC-015](SPEC-015-abertura-do-cadastro.md), adiada.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Referência e conteúdo só com `select` para `authenticated`; nenhuma política de escrita; escrita revogada de `anon` e `authenticated` | ADR-014 § A.2; análise A-4, R-1 | As 10 tabelas atuais trocam `authenticated_<t>` por `read_<t>`. O seed continua gravando como `postgres` pelo `db:push` (ADR-008). As tabelas novas das SPECs 008 em diante seguem a mesma regra. |
| Nenhuma mudança de estrutura em `questions`, `papers`, `question_topics`, `exams` e `subtopics` até o merge do módulo de questões | Análise § 5, Q-1 (resposta do dono); ADR-014 § A.2 | A migração só troca política e revoga privilégio nessas cinco tabelas; nenhuma coluna, FK, índice, `check` ou tipo delas muda (CA-13). **Ponto de atenção (não bloqueia):** se o módulo de questões que está no computador do dono importar questões pela aplicação, com a sessão de um usuário autenticado, a importação passa a falhar com `42501`; o merge desse módulo precisa conferir isso e, se for o caso, gravar como o seed (§ 7). |
| Tabela pessoal com `owner_<t>` e FK `user_id → auth.users(id) on delete cascade`, com índice em `user_id` | ADR-014 § A.2; análise A-5, C-14 | Vale para as 11 tabelas com `user_id` que existem hoje (`materials`, `settings`, `study_sessions`, `schedule_items`, `mock_exams`, `answers`, `cards`, `essays`, `ai_requests`, `exam_weights`, `external_results`). As filhas (`review_logs`, `mock_exam_questions`) são apagadas pelo `on delete cascade` do pai, que já existe. A FK é em `user_id` das tabelas pessoais, não nas cinco tabelas do módulo de questões. |
| Teste de catálogo que impede tabela nova sem RLS, sem FK ou com escrita em referência | ADR-014 § A.2 | CA-3. É o que garante que as SPECs 008 em diante não esqueçam a regra. |
| Exclusão de conta por `delete_my_account()` `security definer`, sem `service_role` no aplicativo | ADR-014 § A.3; doc 06 § Banco ("`service_role` nunca no código da aplicação") | Nesta spec, a função é **estrutura**: existe, é provada no pgTAP local e remoto, e nenhuma tela a chama ainda (§ 3, justificativa). |
| Reaplicar exclusões ao restaurar backup | ADR-014 § A.3 e B.4 | Tabela interna `account_deletions` (só `uuid` e data), sem política, gravada pela função (§ 5.3). Exclusão pelo painel do Supabase não grava nela; o runbook trata a conta de teste à parte (§ 5.5). |
| Cadastro desligado continua verificado em produção; escrita anônima negada passa a ser verificada | ADR-014 § A.1 e A.4; SPEC-002 CA-12 | A checagem `signup disabled` **não muda**. Entra a checagem de escrita anônima em cada tabela de referência (CA-8). `public-signup.int.test.ts` continua como está. |
| Contas só criadas pelo dono, no painel, sem e-mail | ADR-014 § A.1; Q-3; SPEC-002 § 5.5 (passo 5) | "Create new user" com "Auto Confirm User", como o usuário real da SPEC-002. Nenhum SMTP, CAPTCHA ou modelo de e-mail nesta spec. |
| Senha mínima de 12 caracteres | ADR-014 § A.1; Q-2; SPEC-002 P-13 e CA-13 | Já é a configuração do remoto; nada muda. O local continua com 6, só para o usuário de teste (SPEC-002 P-13); a SPEC-015 sobe para 12 quando os testes de cadastro precisarem. |
| Administrador = dono pelo repositório, sem tela | ADR-014 § A.5; Q-2 | Nenhum papel `admin` no banco nem no app. |
| Expandir e contrair; migração aplicada antes do merge; RLS e pgTAP em toda tabela | doc 06 § Banco; ADR-008 | A migração é compatível com o código atual: nenhum código de produção escreve em referência, e todos os `user_id` existentes são do dono (CA-1 confere órfãos antes). |
| Ping diário contra a pausa de 7 dias do Supabase Free | ADR-014 § A.7 (R-6); P-8 (resposta do dono) | Cron da Vercel (1 por dia, o máximo no Hobby) chama `/api/keepalive`, protegido por `CRON_SECRET`. Existe para o avaliador do portfólio nunca encontrar o projeto pausado. Para contar como atividade, a rota faz uma consulta real ao Postgres (função `keepalive()`, § 5.3), com a chave publicável: sem `service_role` e sem devolver dado (CA-14). |

## 3. Escopo
**Dentro:**
- **Migração de segurança** (§ 5.3): troca das políticas de escrita das 10 tabelas de referência por `read_<t>` só de `select`; revogação de `insert`/`update`/`delete`/`truncate` para `anon` e `authenticated`; FKs `user_id → auth.users on delete cascade` nas 11 tabelas pessoais, com checagem de órfãos e `not valid` + `validate`; revogação de `truncate` para `anon` e `authenticated` nas tabelas pessoais e filhas; índices de `user_id` que faltam; tabela interna `account_deletions`; função `delete_my_account()`.
- **pgTAP:** `rls.test.sql` reescrito (escrita negada em referência, isolamento A/B em todas as pessoais e filhas, teste de catálogo, FKs); `account.test.sql` novo (função e `account_deletions`); os pgTAP existentes passam a criar os usuários fictícios em `auth.users`.
- **Classificação das tabelas** em `scripts/public-tables.ts` (pessoal, filha, referência, interna), com teste que obriga toda tabela nova a entrar em exatamente uma lista.
- **`check:prod`:** mantém cadastro desligado e leitura anônima negada; ganha escrita anônima negada nas tabelas de referência.
- **Fábricas de teste:** `deleteUser` passa a confiar na cascata; teste de integração prova que apagar o usuário pelo Auth (o mesmo caminho do painel) não deixa linha pessoal.
- **Ping diário** (P-8): rota `/api/keepalive`, agendamento em `vercel.json`, função `keepalive()` no banco, `CRON_SECRET` e rota aberta em `decideAccess`.
- **Runbooks:** ping diário (conferência no painel da Vercel e uso do botão "Run" do cron) na seção "Projeto Supabase pausado"; criar e apagar a conta de teste pelo painel; restauração com reaplicação de `account_deletions`; consulta de órfãos antes do `db:push`.
- **Documentação** (na implementação): doc 03 (regra de RLS por bloco, FKs, `account_deletions`, a função, a decisão de modelagem sobre `user_id` corrigida), doc 06 (tabela nova precisa de classificação em `public-tables`), doc 07 (teste de catálogo, `account.test.sql`, `check:prod`), doc 08 (exclusão de conta, tabela interna), runbooks de implantação e de backup, `README.md`, `CLAUDE.md`, doc 01 e agentes `especialista-banco` e `revisor-codigo` ("uso pessoal" passa a "estrutura multiusuário com cadastro fechado"; as conferências do ADR-014), `CHANGELOG.md`.

**Fora (vai para a [SPEC-015](SPEC-015-abertura-do-cadastro.md), adiada até o dono decidir abrir o cadastro):**
- Cadastro, confirmação de e-mail, recuperação de senha, SMTP próprio, Turnstile, modelos de e-mail e mudanças no login.
- Termos de uso, política de privacidade, tabela `consents` e portão de consentimento.
- **Exportação dos dados e exclusão de conta pela interface.** Justificativa, com a conta de teste em mente: (1) existem só duas contas, ambas criadas pelo dono; ele apaga a conta de teste pelo painel ("Delete user"), e as FKs desta spec garantem que nada fica para trás (CA-10); (2) um pedido de exportação ou exclusão do avaliador é atendido pelo dono, que é o controlador (Q-4), sem tela; (3) a tela de exclusão pede reautenticação e CAPTCHA, e a de exportação só faz sentido junto com a política que a promete; construí-las agora traria duas jornadas E2E, um módulo `account` e textos de interface sem usuário que precise deles; (4) o que é caro mudar depois, a estrutura (FKs, cascata, função e `account_deletions`), fica pronto aqui, e a SPEC-015 só acrescenta a interface por cima.
- `check:prod` invertido (cadastro ligado, confirmação, CAPTCHA) e reescrita de `public-signup.int.test.ts`.
- Exclusão automática de contas inativas (Q-5), medição do tamanho do banco a 70%.
- Login com Google e link mágico (Q-2); tela de administração e papel `admin` (ADR-014 § A.5).
- Qualquer mudança de estrutura em `questions`, `papers`, `question_topics`, `exams` e `subtopics` (Q-1).

## 4. Critérios de aceite

### 4.1 Regras de domínio
Esta spec não cria regra de negócio em `domain/`: tudo é banco, script de verificação e teste. As regras de domínio que estavam aqui (consentimento, rotas de visitante, reenvio, esquemas de cadastro e exclusão) foram para a SPEC-015.

### 4.2 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado um banco com uma linha em `answers` cujo `user_id` não existe em `auth.users`, quando a migração roda, então ela falha com a mensagem `orphan rows in answers` e nada é aplicado; dado um banco sem órfãos, então as 11 FKs são criadas `not valid`, validadas, e cada uma é `on delete cascade` para `auth.users(id)`. | pgTAP (estrutura) + ensaio manual no passo 2 de § 5.5 |
| CA-2 | Dado o usuário A autenticado, quando tenta `insert`, `update` e `delete` em cada uma das 10 tabelas de referência e conteúdo, então o `insert` falha com `42501` e `update`/`delete` não alteram nenhuma linha (conferido como dono depois); `select` continua devolvendo as linhas do seed; o anônimo não lê nem grava nada. | pgTAP (`rls.test.sql`) |
| CA-3 | Dado o catálogo do banco, quando o teste percorre `pg_tables` e `pg_policies`, então falha se: alguma tabela de `public` estiver sem RLS; alguma tabela com coluna `user_id` não tiver política de dono (uma ou mais políticas para `authenticated` cujo `using` e `with check` exigem `user_id = auth.uid()`, sem nenhuma outra política na tabela) **e** FK para `auth.users` com `on delete cascade`; alguma tabela de referência tiver política que não seja só `select` para `authenticated`; `anon` ou `authenticated` tiverem privilégio de `insert`, `update`, `delete` ou `truncate` numa tabela de referência; `anon` ou `authenticated` tiverem `truncate` em qualquer tabela de `public` (o `truncate` ignora a RLS); alguma tabela não estiver em exatamente uma das listas (pessoal, filha, referência, interna). | pgTAP (`rls.test.sql`) |
| CA-4 | Dado os usuários A e B com linhas em **todas** as tabelas pessoais e filhas, quando A consulta, insere, atualiza e apaga, então A só enxerga e altera as próprias linhas, não grava linha com `user_id` de B nem filha de pai de B. | pgTAP (`rls.test.sql`) |
| CA-5 | Dado A com linhas em todas as tabelas pessoais e filhas e B com as mesmas, quando A chama `delete_my_account()`, então: a linha de A em `auth.users` some; nenhuma linha de A sobra em nenhuma tabela pessoal ou filha; as linhas de B e as de referência continuam iguais; `account_deletions` ganha uma linha com o `uuid` de A e a data. | pgTAP (`account.test.sql`) |
| CA-6 | Dado `delete_my_account()`, então: o anônimo não tem `execute` (`42501`); `public` não tem `execute`; chamada com `auth.uid()` nulo como `authenticated` falha com `42501`; a função é `security definer` com `search_path` vazio; `account_deletions` tem RLS ativa, nenhuma política e nenhum privilégio para `anon` e `authenticated`. | pgTAP (`account.test.sql`) |

### 4.3 Classificação, produção e testes
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-7 | Dado a lista de tabelas de `database.types.ts`, quando o teste de `scripts/public-tables.ts` roda, então a união de `PERSONAL_TABLES`, `CHILD_TABLES`, `REFERENCE_TABLES` e `INTERNAL_TABLES` é igual à lista do arquivo de tipos, nenhuma tabela aparece em duas listas, e uma tabela nova sem classificação faz o teste falhar com o nome dela. As listas batem com as do teste de catálogo (CA-3). | unitário (`public-tables.test.ts`) |
| CA-8 | Dado `checkProduction` com `fetch` simulado, então passa só quando: `/auth/v1/settings` tem `disable_signup: true` (como hoje); `POST /rest/v1/<t>` com corpo `{}` e a chave publicável devolve 401 ou 403 para **cada** tabela de `REFERENCE_TABLES` (com 201 ou 200 a checagem falha com "escrita anônima aceita em <t>"); a leitura anônima de cada tabela continua negada ou vazia. Os detalhes de falha não trazem a chave nem o corpo da requisição. | unitário (`check-production.test.ts`) |
| CA-9 | Dado os pgTAP existentes (`exam_weights`, `topic_views`, `settings_theme`, `schema_constraints`) e as fábricas de teste, quando `npm run db:test` e `npm run test:int` rodam depois da migração, então passam com os usuários fictícios criados em `auth.users` dentro da transação; `deleteUser` da fábrica não apaga `settings` antes de apagar o usuário. | pgTAP + integração |
| CA-10 | Dado um usuário local com linhas em todas as tabelas pessoais e filhas, quando ele é apagado pela API de administração do Auth (o mesmo caminho do "Delete user" do painel), então nenhuma linha dele sobra em nenhuma dessas tabelas e as de outro usuário continuam iguais. | integração (`tests/integration/user-cascade.int.test.ts`) |
| CA-11 | Dado o painel do Supabase em produção, quando confiro Auth, então: cadastro por e-mail desligado; login anônimo desligado; senha mínima 12; existem no máximo duas contas (a do dono e, se houver, a de teste), ambas com e-mail confirmado e criadas pelo painel; e `npm run check:prod` passa. | manual (checklist) + `check:prod` |
| CA-12 | Dado a implantação (§ 5.5), então: o backup foi feito e a consulta de órfãos deu 0 antes do `db:push`; a migração foi aplicada antes do merge; `npm run db:test:remote` passou (inclui `account.test.sql`, que prova o `delete` em `auth.users` sob `rollback`); `npm run check:prod` da branch passou; o dono usou o aplicativo normalmente depois do merge. | manual (checklist no PR) + pgTAP remoto |
| CA-13 | Dado a migração desta spec, quando o revisor lê o arquivo, então as únicas instruções sobre `questions`, `papers`, `question_topics`, `exams` e `subtopics` são `drop policy`, `create policy … for select` e `revoke`; nenhuma coluna, FK, índice, `check`, tipo ou gatilho dessas tabelas muda; o PR registra o ponto de atenção para o merge do módulo de questões (§ 7). | revisão + pgTAP (`schema_constraints.test.sql` inalterado para essas tabelas) |
| CA-14 | Dado `/api/keepalive`, então: sem `Authorization: Bearer <CRON_SECRET>` (ausente, errado ou `CRON_SECRET` indefinido) → `401` sem consultar o banco; com o segredo → chama `rpc('keepalive')` do PostgREST com a chave publicável (consulta real ao Postgres, sem `service_role`) e devolve `200 { ok: true }`; com falha do banco → `503 { ok: false }`; nenhuma resposta traz dado do banco nem detalhe técnico, e o erro não vai para o log com o segredo. `decideAccess` deixa `/api/keepalive` seguir para visitante e autenticado, sem redirecionar, e `/api/keepaliveX` continua protegido (comparação por segmento). `vercel.json` agenda a rota uma vez por dia. Dado o banco local, `keepalive()` executa como `anon` e como `authenticated` e devolve `true`. | unitário (`decide-access.test.ts`, rota com cliente simulado) + integração (rota contra o Supabase local) + pgTAP |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | — | — | Nenhuma regra de negócio nova |
| data | — | — | Nenhum repositório novo: nenhuma tela chama `delete_my_account()` nesta spec |
| banco | `supabase/migrations/<timestamp>_reference_read_only_and_user_fks.sql` | Criar | § 5.3 |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` (entram `account_deletions` e a função) |
| testes | `supabase/tests/rls.test.sql` | Alterar | Escrita negada em referência, catálogo, FKs, isolamento em todas as pessoais e filhas (CA-1 a CA-4) |
| testes | `supabase/tests/account.test.sql` | Criar | CA-5, CA-6 |
| testes | `supabase/tests/exam_weights.test.sql`, `topic_views.test.sql`, `settings_theme.test.sql`, `schema_constraints.test.sql` | Alterar | Criar os usuários fictícios em `auth.users` antes de inserir dados (CA-9) |
| testes | `tests/factories/users.ts` | Alterar | `deleteUser` sem apagar `settings` antes (cascata) (CA-9) |
| testes | `tests/integration/user-cascade.int.test.ts` | Criar | CA-10 |
| scripts | `scripts/public-tables.ts` (+ teste) | Alterar | Listas de classificação (CA-7) |
| scripts | `scripts/check-production.ts` (+ teste) | Alterar | `checkAnonymousWriteDenied` (CA-8) |
| auth (domain) | `src/modules/auth/domain/decide-access.ts` (+ teste) | Alterar | `OPEN_ROUTES = ['/api/keepalive']`: segue sem redirecionar, com ou sem sessão (CA-14) |
| shared | `src/shared/supabase/public.ts` (`createSupabasePublicClient`: chave publicável, sem cookies nem sessão persistida), `src/shared/supabase/keepalive.ts` (`pingDatabase(client)`: chama `rpc('keepalive')`), `index.ts` | Criar / Alterar | Cliente e consulta fora da rota, conforme o doc 06 (CA-14) |
| app | `src/app/api/keepalive/route.ts` (+ teste e `.int.test.ts`) | Criar | Só compõe: autoriza pelo `CRON_SECRET`, usa `createSupabasePublicClient()` e `pingDatabase()` (CA-14) |
| config | `vercel.json` | Alterar | `crons`: `/api/keepalive`, uma vez por dia (CA-14) |
| testes | `supabase/tests/keepalive.test.sql` | Criar | `keepalive()` para `anon` e `authenticated` (CA-14) |
| docs | ver § 3 | Alterar | Runbooks e documentos |

Fora o ping e a rota aberta (linhas acima), não há mudança em `src/modules`, `src/app`, `supabase/config.toml` nem `design/`. O `src/proxy.ts` não muda: só consome o `decideAccess`; sem a rota aberta, o proxy redirecionaria o cron para `/login`.

### 5.2 Contratos

```ts
// scripts/public-tables.ts (changes)
/** Tables with user_id: owner policy and FK to auth.users with on delete cascade. */
export const PERSONAL_TABLES: readonly string[];   // the 11 current ones; SPEC-008 onwards add theirs
/** Tables without user_id reached through a personal parent. */
export const CHILD_TABLES: readonly string[];      // review_logs, mock_exam_questions
/** Read-only for authenticated users; written only by the seed. */
export const REFERENCE_TABLES: readonly string[];  // the 10 current ones; SPEC-008 adds its own
/** No policy and no grant for anon or authenticated. */
export const INTERNAL_TABLES: readonly string[];   // account_deletions
export function classifyTables(tables: readonly string[]):
  | { ok: true }
  | { ok: false; unclassified: string[]; duplicated: string[]; unknown: string[] };
// Test: classifyTables(readPublicTables()) is ok (CA-7).

// scripts/check-production.ts (changes)
type Input = {
  appUrl: string;
  supabaseUrl: string;
  publishableKey: string;
  tables: readonly string[];
  referenceTables: readonly string[];   // REFERENCE_TABLES
};
/** POST {} to a reference table with the publishable key: 401/403 expected. The empty row would also
 *  break NOT NULL columns, so nothing is written even if the grants were wrong. */
async function checkAnonymousWriteDenied(input: Input, table: string, fetchFn: FetchFn): Promise<ProductionCheck[]>;
// checkSignupDisabled stays as is.
```

```ts
// tests/factories/users.ts (changes)
/** Deleting the auth user is enough: every personal row goes away through on delete cascade (SPEC-007). */
export async function deleteUser(admin: DbClient, userId: string): Promise<void>;
```

Nenhum módulo exporta nada novo além da constante `OPEN_ROUTES` do `decide-access.ts`. A função `delete_my_account()` fica disponível para a interface da SPEC-015.

```ts
// src/modules/auth/domain/decide-access.ts (change)
/** For everyone, with or without a session; never redirected. */
export const OPEN_ROUTES: readonly string[] = ['/api/keepalive'];   // SPEC-015 adds /privacy, /terms, /auth/confirm

// src/app/api/keepalive/route.ts
export async function GET(request: Request): Promise<Response>;
// Authorization must equal `Bearer ${process.env.CRON_SECRET}` (constant-time comparison; undefined CRON_SECRET → 401).
// Then supabase.rpc('keepalive') with the publishable key (no cookies, no service_role) → 200 { ok: true } | 503 { ok: false }.
```

**Variável de ambiente nova (servidor, sem `NEXT_PUBLIC_`):** `CRON_SECRET`. A Vercel envia `Authorization: Bearer <CRON_SECRET>` nas chamadas do cron quando a variável existe.

**Termos novos (glossário, antes do código):** exclusão de conta = *account deletion* / `account_deletions`; manter ativo = *keepalive*; rota aberta = *open route*; tabela interna = *internal table*; tabela filha = *child table*; tabela de referência = *reference table*.

### 5.3 Banco
**Migração nova:** `supabase/migrations/<timestamp>_reference_read_only_and_user_fks.sql` (timestamp maior que `20261119000000`).

```sql
-- Multi-user structure: read-only reference tables, user_id foreign keys and account deletion (SPEC-007, ADR-014).
-- Policies and grants only on the question tables: no structural change to them here.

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
                           'answers','cards','essays','ai_requests','exam_weights','external_results'] loop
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

-- truncate ignores RLS: one user could wipe every user's rows in a personal or child table.
do $$
declare t text;
begin
  foreach t in array array['materials','settings','study_sessions','schedule_items','mock_exams',
                           'answers','cards','essays','ai_requests','exam_weights','external_results',
                           'review_logs','mock_exam_questions'] loop
    execute format('revoke truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- Cascade deletes and RLS filter by user_id; these tables had no index starting with it.
create index idx_materials_user   on materials (user_id);
create index idx_mock_exams_user  on mock_exams (user_id);
create index idx_cards_user       on cards (user_id);
create index idx_essays_user      on essays (user_id);
create index idx_ai_requests_user on ai_requests (user_id);

-- 3. Deleted accounts, to re-apply deletions after restoring a backup (runbook). No policy: only the owner role reads it.
create table account_deletions (
  deleted_user_id uuid primary key,
  deleted_at      timestamptz not null default now()
);
alter table account_deletions enable row level security;
revoke all on account_deletions from anon, authenticated;
comment on table account_deletions is
  'UUID and time of each self-deleted account. Read only by the administrator to re-apply deletions after a restore; '
  'rows older than the backup retention (8 weeks) are purged by the runbook (SPEC-007).';

-- 4. Self-service account deletion without service_role in the app (the interface comes with SPEC-015).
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

-- 5. Daily keepalive against the Supabase Free 7-day pause (SPEC-007, P-8). A real query, no data returned.
create function keepalive() returns boolean
language sql stable security invoker set search_path = '' as $$ select true $$;
revoke all on function keepalive() from public;
grant execute on function keepalive() to anon, authenticated;
comment on function keepalive() is 'Called daily by /api/keepalive so the project registers database activity (SPEC-007).';
```

- **Compatível com o código em produção:** o código da `main` não escreve em referência (só o seed, como `postgres`), grava `user_id` sempre do usuário logado e não conhece `account_deletions` nem a função. A checagem de órfãos impede a migração se algo inesperado existir; em produção todos os `user_id` são do dono.
- **Tabelas do módulo de questões (Q-1):** em `questions`, `papers`, `question_topics`, `exams` e `subtopics` só mudam política e privilégio (bloco 1). As FKs novas são em `user_id` das tabelas pessoais; `answers`, `cards`, `mock_exams` e `mock_exam_questions` continuam apontando para `questions` e `exams` exatamente como hoje (CA-13).
- **Índices:** os cinco novos atendem a cascata e o filtro da RLS. As demais tabelas já têm índice que começa por `user_id` (`settings` e `exam_weights` pela chave primária; `study_sessions`, `schedule_items` e `answers` pelos índices compostos).
- **`delete from auth.users` pela função:** depende de o dono da função (o papel que aplica a migração) ter `delete` em `auth.users`. O pgTAP local prova; no remoto, o passo 4 de § 5.5 roda `account.test.sql` com `db:test:remote` (em transação com `rollback`). Se faltar o privilégio no remoto, a implementação para e o dono decide a alternativa sem `service_role` no Next.js (ADR-014 § A.3).
- **`keepalive()`:** a rota usa a chave publicável e executa uma consulta no Postgres sem tocar em tabela, então não expõe dado nem depende de RLS; `/auth/v1/health` não serve, porque só testa o serviço de Auth. `execute` para `anon` é intencional (a rota roda sem sessão) e a função não lê nada. Ela não é tabela, então o teste de catálogo (CA-3) não muda.
- **Chamada direta pela API:** como `authenticated` tem `execute`, a conta de teste pode apagar a si mesma chamando a função pelo PostgREST com a própria sessão. É o comportamento pretendido (só apaga a própria conta) e não exige tela.
- **pgTAP e as FKs:** os testes existentes usam `uuid` fictícios sem linha em `auth.users` (SPEC-001 § 5.3 apostava nisso). Com as FKs, cada teste insere antes os usuários fictícios em `auth.users` (`id`, `email`, `aud`, `role`, `instance_id`), como dono, dentro da transação.
- **Teste de catálogo:** as listas pessoal, filha, referência e interna ficam no próprio `rls.test.sql` e são as mesmas de `scripts/public-tables.ts` (CA-3, CA-7). Uma spec que cria tabela atualiza as duas.
- **Visões:** nenhuma muda.
- **Backup e restauração:** o `backup:verify` passa a restaurar dados com FKs entre `public` e `auth`; o ensaio de restauração é refeito na implantação. O runbook ganha: depois de restaurar, rodar `delete from auth.users where id in (<uuids de account_deletions do banco antigo posteriores ao backup>)` quando o banco antigo estiver acessível. Purga mensal de `account_deletions` com mais de 8 semanas.
- **Auth:** nenhuma mudança no `supabase/config.toml` nem no painel. Cadastro continua desligado; senha mínima 12 no remoto (SPEC-002).
- **Tipos e docs:** `npm run db:types`; doc 03 (regra de RLS por bloco, FKs, `account_deletions`, a função, a decisão de modelagem corrigida).

### 5.4 Interface
Nenhuma mudança visível (a rota `/api/keepalive` não tem tela). O dono e a conta de teste usam o aplicativo como hoje; a conta de teste vê a mesma referência e só os próprios dados pessoais (com os pesos padrão do seed até a SPEC-009). Não há tela de conta, exportação ou exclusão (SPEC-015).

### 5.5 Ordem de implantação
1. **PR com migração, testes, scripts e docs.** Local verde: `lint`, `typecheck`, `test`, `db:test`, `test:int`, `test:e2e`.
2. **Antes do `db:push`:** `npm run backup` **com a `main` em checkout** (o script exige no dump todas as tabelas do código local, e `account_deletions` ainda não existe no remoto); no SQL Editor do remoto, a consulta de órfãos (mesma da migração) para as 11 tabelas deve dar 0. Ensaiar a migração com `backup:verify` no Supabase local a partir do backup recém-feito.
3. `npm run db:push` (só a migração nova na lista do *dry-run*). A produção continua com o código da `main`, que não percebe a mudança.
4. `npm run db:test:remote` com os testes da branch (inclui `account.test.sql`, que prova o `delete` em `auth.users` sob `rollback`). Se falhar por privilégio, parar (§ 5.3).
5. `npm run check:prod` **da branch**: cadastro desligado, escrita anônima negada e leitura anônima negada passam.
6. **Merge** (a Vercel publica). O dono confere o mapa e as Configurações com a própria conta.
7. **Conta de teste (quando o dono quiser):** criar no painel ("Create new user", "Auto Confirm User", senha de 12 ou mais caracteres gerada pelo gerenciador, e-mail conforme P-7) e entrar com ela para conferir que o mapa abre e que os pesos do dono não aparecem. Ao fim da avaliação, apagar no painel ("Delete user") e conferir no SQL Editor que nenhuma tabela pessoal tem linha com aquele `uuid`. Se um backup anterior à exclusão for restaurado, apagar a conta de teste de novo (o painel não grava em `account_deletions`).
8. Runbooks atualizados (consulta de órfãos, conta de teste, restauração com `account_deletions`, `check:prod` com a checagem nova, ping diário e `CRON_SECRET`).

**Ping:** definir `CRON_SECRET` na Vercel (valor gerado pelo gerenciador de senhas) antes do merge, porque o cron só passa a existir no deploy de produção que contém o `vercel.json`. Depois do merge, no painel da Vercel (Cron Jobs) acionar "Run" uma vez e conferir `200`; o agendamento do Hobby tem precisão de uma hora.

**Reverter:** "Promote" da implantação anterior, se o código novo der problema. A migração não é revertida: ela só restringe. Remover algo dela exige migração nova.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Classificação de `public-tables`; `check-production` com `fetch` simulado (cadastro desligado, escrita e leitura anônimas negadas); `decideAccess` com a rota aberta; rota de *keepalive* com cliente simulado | CA-7, CA-8, CA-14 |
| Componente | — (nenhuma tela muda) | — |
| Integração | Fábricas com cascata; exclusão pela API de administração do Auth sem sobra de linha; rota de *keepalive* contra o Supabase local | CA-9, CA-10, CA-14 |
| pgTAP | `rls.test.sql` (escrita negada em referência, isolamento em todas as pessoais e filhas, catálogo, FKs), `account.test.sql` (função e `account_deletions`); demais arquivos com usuários em `auth.users`; `keepalive.test.sql`; `schema_constraints.test.sql` sem mudança nas cinco tabelas do módulo de questões | CA-1 a CA-6, CA-9, CA-13, CA-14 |
| E2E | Nenhuma jornada nova; as existentes continuam verdes (sem afrouxar verificações) | — |
| Manual | Checklist do painel e de implantação no PR; revisão da migração; "Run" do cron no painel da Vercel | CA-11, CA-12, CA-13, CA-14 |

Casos-limite: linha órfã numa única tabela (a migração inteira falha); usuário B não vê, não altera e não apaga dado de A em nenhuma tabela pessoal ou filha (CA-4); B não grava filha sob pai de A (CA-4); `auth.uid()` nulo chamando a função (CA-6); exclusão de A com B tendo linhas em todas as tabelas (CA-5, CA-10); tabela nova sem classificação (CA-7) ou sem FK (CA-3); `POST` anônimo aceito em uma única tabela de referência (CA-8); `/api/keepalive` sem cabeçalho, com segredo errado ou com `CRON_SECRET` indefinido (CA-14).

## 7. Riscos e alternativas descartadas
**Riscos**
- **Importação de questões pela aplicação no módulo que ainda não foi enviado (Q-1):** depois desta migração, nenhuma conta autenticada grava em `questions`, `papers`, `question_topics`, `exams` ou `subtopics`. Se o módulo do computador do dono importar pela aplicação, a importação quebra. **Ponto de atenção, não bloqueio:** o merge do módulo confere isso e, se preciso, passa a gravar como o seed (`db:push` ou script local com a senha do banco só na sessão, ADR-008), nunca reabrindo a escrita para `authenticated` nem levando `service_role` à Vercel.
- **Testes do módulo de questões com `uuid` fictícios:** se os testes desse módulo inserirem `answers`, `cards` ou `mock_exams` com `user_id` sem linha em `auth.users`, eles passam a falhar pelas FKs. O merge cria os usuários fictícios em `auth.users`, como em § 5.3.
- **Privilégio de `delete` em `auth.users` no remoto:** se o papel que aplica a migração não tiver, a função falha. Mitigação: prova no `db:test:remote` antes do merge; parada explícita (§ 5.5, passo 4).
- **Exclusão pelo painel não grava em `account_deletions`:** uma restauração de backup anterior traria a conta de teste de volta. Aceito: só há uma conta assim e o runbook manda apagá-la de novo; a exclusão pela interface (SPEC-015) usa a função e grava.
- **Conta de teste vê os pesos padrão do seed até a SPEC-009** (C-5): é experiência, não segurança; os pesos do dono ficam em `exam_weights` dele, isolados pela RLS.
- **Mudança das FKs quebra testes que usam `uuid` fictícios:** previsto em § 5.1 (CA-9).

**Alternativas descartadas**
- **Fazer tudo junto com a abertura do cadastro (versão anterior desta spec):** o dono adiou o cadastro (Q-3); a estrutura sozinha protege a conta de teste e evita que as SPECs 008 em diante criem tabelas sem a regra. O restante foi para a SPEC-015.
- **Adiar a troca de política nas tabelas do módulo de questões até o merge dele:** deixaria escrita aberta para a conta de teste e exigiria exceção no teste de catálogo (ADR-014, alternativas).
- **Exportação e exclusão pela interface já nesta spec:** ver a justificativa em § 3.
- **Exclusão com `service_role` no servidor Next.js:** ADR-014, ADR-008, doc 06.
- **Apagar órfãos na migração em vez de falhar:** apagaria linhas sem explicação; a falha obriga a olhar.
- **Gatilho em `auth.users` para criar `settings`:** acopla o schema interno do Supabase às migrações (SPEC-001 § 7); o primeiro login já cria `settings`.

## 8. Perguntas em aberto
Os identificadores Q-n vêm da análise (§ 5); P-n são desta spec. As perguntas que saíram com o escopo da SPEC-015 continuam lá com o mesmo identificador.

| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| Q-2 (análise § 5) | Aceita o modelo do ADR-014: e-mail e senha com confirmação, Turnstile, administrador = repositório + `db:push`, sem tela de admin? | (a) só e-mail e senha agora; Google numa spec futura. | **Respondida (2026-12-03):** só e-mail e senha; senha mínima de 12; administração do catálogo, dos editais e do banco de questões pelo dono, pelo Claude Code no repositório e `db:push`, sem tela de administração. |
| Q-3 (análise § 5) | Provedor de SMTP gratuito. | Resend com domínio próprio. | **Respondida (2026-12-03):** o cadastro continua desligado; contas só criadas pelo dono (a dele e no máximo uma de teste). SMTP, Turnstile e provedor ficam para a SPEC-015, onde a escolha do provedor volta como pergunta. |
| Q-4 (análise § 5) | Quem é o controlador dos dados, com qual e-mail de contato? | Você, pessoa física, com e-mail de contato. | **Respondida (2026-12-03):** o dono, pessoa física, por enquanto, com o e-mail de contato do dono, definido quando a política for publicada. Nesta spec, afeta só a conta de teste (P-7); a política é da SPEC-015. |
| Q-5 (análise § 5) | Conta inativa: apagar depois de quanto tempo? | 12 meses sem login, aviso 30 dias antes. | **Movida para a SPEC-015:** sem cadastro aberto, não há conta inativa de terceiros. |
| P-1 | Rotas em inglês ou em português para cadastro e páginas legais? | Inglês, pelo ADR-007. | **Obsoleta nesta spec:** nenhuma rota nova. Continua como P-1 da SPEC-015. |
| P-2 | Guardar a prova do aceite depois da exclusão da conta? | Não. | **Movida para a SPEC-015** (não há `consents` aqui). |
| P-3 | Senha mínima: 10 (ADR-014) ou 12 (produção hoje, SPEC-002 P-13)? | 12. | **Respondida (2026-12-03, Q-2):** 12, como em produção. |
| P-4 | Idade mínima nos termos de uso? | 18 anos. | **Movida para a SPEC-015.** |
| P-5 | Abrir o cadastro no fim desta spec ou só depois da SPEC-009? | Ligar no fim, divulgar depois da SPEC-009. | **Obsoleta:** o cadastro não abre nesta spec (Q-3). Quando abrir é decisão da SPEC-015, que continua recomendando não divulgar antes da SPEC-009. |
| P-6 | JavaScript obrigatório por causa do Turnstile e chave do site lida no servidor? | Sim. | **Movida para a SPEC-015.** |
| P-7 | Que e-mail usar na conta de teste? | Um endereço que pertença ao próprio dono (por exemplo, um apelido da caixa dele), com a senha entregue ao avaliador: assim nenhum e-mail de terceiro entra no banco nem nos backups, e a recuperação de senha, se um dia existir, chega ao dono. Apagar a conta ao fim da avaliação. | |
| P-8 | Ping diário contra a pausa de 7 dias já agora, por causa do avaliador? | Fica aqui, para o avaliador do portfólio nunca encontrar o projeto pausado. | **Respondida (dono, 2026-12-03): fica na SPEC-007.** |

Nenhuma pergunta bloqueante em aberto.

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação, a partir da análise da nova visão e do ADR-014 (proposto), como "Conta multiusuário e LGPD". |
| 2026-12-03 | Revisão com as respostas Q-2 a Q-4 e a nota da Q-1: a spec passa a ser só a estrutura multiusuário ("Estrutura multiusuário e isolamento de dados"; arquivo renomeado de `SPEC-007-conta-multiusuario-e-lgpd.md`). Cadastro, confirmação, SMTP, Turnstile, termos, privacidade, consentimento, exportação e exclusão pela interface, ping diário e `check:prod` invertido foram para a SPEC-015 (adiada). Cadastro desligado continua verificado; `check:prod` ganha escrita anônima negada; tabela `consents` sai desta migração. Restrição de não mudar a estrutura de `questions`, `papers`, `question_topics`, `exams` e `subtopics` (CA-13) e ponto de atenção sobre importação pela aplicação no merge do módulo de questões. CAs renumerados de CA-1 a CA-13. § 8: Q-2, Q-3, Q-4 e P-3 respondidas; P-1 e P-5 obsoletas; Q-5, P-2, P-4 e P-6 movidas; P-7 e P-8 novas. |
| 2026-12-03 | Aprovada pelo dono com a P-8 respondida (o ping diário fica nesta spec); ADR-014 aceito. Status `em-implementacao`. Entra o ping vindo da SPEC-015 (CA-26 de lá vira CA-14 aqui): rota `/api/keepalive`, `vercel.json`, `CRON_SECRET`, item de runbook. Mudanças em relação ao texto da SPEC-015: a rota chama a função `keepalive()` do banco (consulta real ao Postgres, chave publicável, sem dado devolvido) em vez de `/auth/v1/health`, que só testa o Auth; `decideAccess` ganha `OPEN_ROUTES` com `/api/keepalive`, porque o proxy redirecionaria o cron ao login; a migração ganha o bloco 5. |
| 2026-12-03 | Revogação de `truncate` aprovada pelo dono: a migração revoga `truncate` de `anon` e `authenticated` também nas tabelas pessoais e filhas (o `truncate` ignora a RLS), e o teste de catálogo do CA-3 passa a exigir que nenhuma tabela de `public` tenha `truncate` para esses papéis. |
| 2026-12-03 | Revisão de código: a consulta do ping saiu da rota para `shared/supabase` (`createSupabasePublicClient`, `pingDatabase`); `rls.test.sql` passa a exigir `auth.uid()` nas políticas das filhas, `security_invoker` nas visões e `search_path` fixo nas funções `security definer`; `account.test.sql` compara as tabelas com linhas à lista do catálogo. Sem mudança de comportamento. |
| 2026-12-10 | Merge com a SPEC-006: `external_results` entra como tabela pessoal (11 no total); o ponto de atenção da Q-1 está resolvido pela [Emenda 2 da SPEC-006](SPEC-006-banco-de-questoes.md#11-emenda-2--banco-somente-leitura-para-a-aplicação-2026-12-10) (a aplicação não grava mais no banco de questões); `execute` de `import_question_batch` revogado de `authenticated`; backup anterior ao `db:push` feito pela `main`. |
| 2026-12-11 | Implantada: migração no remoto, PR #11 mesclado, `db:test:remote` e `check:prod` da branch aprovados (o seed precisou ser executado à mão no remoto) e `/api/keepalive` respondendo `200` em produção. O dono confirmou o `check:prod` e o uso depois do merge (CA-12), o checklist do painel (CA-11) e o ensaio de restauração. Continua `em-implementacao` até conferir a execução agendada do cron ([runbook de implantação](../operacao/implantacao.md), seção 9). |
| 2026-12-14 | Execução agendada do cron confirmada pelo dono nos logs do Supabase (`POST /rest/v1/rpc/keepalive`, `200`, às 06:22 de Brasília). Era a última pendência. Status `concluida`. |
