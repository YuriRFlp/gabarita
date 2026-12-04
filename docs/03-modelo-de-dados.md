# 03 — Modelo de dados

Migrações (em ordem):
- `supabase/migrations/20261116000000_initial_schema.sql` — schema do MVP.
- `supabase/migrations/20261117000000_settings_theme.sql` — preferência de tema em `settings` (SPEC-001).
- `supabase/migrations/20261117010000_essay_type_questions_and_case_study.sql` — valor `technical_questions_and_case_study` no enum `essay_type`, para a discursiva da Vunesp no TJSP (questões dissertativas e estudo de caso na mesma etapa).
- `supabase/migrations/20261119000000_exam_weights_and_target_notice.sql` — tabela `exam_weights` (peso de cada concurso definido pelo usuário) e coluna `settings.target_notice_published` (SPEC-005, ADR-011).
- `supabase/migrations/20261203000000_reference_read_only_and_user_fks.sql` — estrutura multiusuário (SPEC-007, ADR-014 § A.2 e A.3): referência e conteúdo só leitura (`read_<tabela>` e escrita revogada de `anon` e `authenticated`), FK `user_id → auth.users(id) on delete cascade` nas 10 tabelas pessoais (com checagem de órfãos), `truncate` revogado de `anon` e `authenticated` em todas as tabelas, índices de `user_id`, tabela interna `account_deletions` e funções `delete_my_account()` e `keepalive()`.

Validação: `npm run db:test` (pgTAP em `supabase/tests/`) após `supabase db reset`. `rls.test.sql` (SPEC-001, SPEC-005, SPEC-007) tem o teste de catálogo (toda tabela de `public` em exatamente uma das listas pessoal, filha, referência e interna, que são as mesmas de `scripts/public-tables.ts`; RLS em todas; tabela com `user_id` só com política de dono e FK validada para `auth.users` com `on delete cascade`; referência só com `select` para `authenticated` e sem privilégio de escrita para `anon` e `authenticated`; nenhuma tabela com `truncate` para esses papéis; interna sem política e sem privilégio), a escrita negada em referência (inserir, atualizar, apagar e truncar falham com `42501` e as tabelas ficam iguais, conferido como dono), o isolamento entre usuários em todas as pessoais e filhas, o anônimo sem acesso e o `security_invoker` das 2 visões; `account.test.sql` (SPEC-007) cobre `delete_my_account()` (cascata em todas as pessoais e filhas, outro usuário e referência intactos, registro em `account_deletions`, `security definer` com `search_path` vazio, sem `execute` para `public` e `anon`, recusa sem `auth.uid()`) e `account_deletions` (RLS sem política e sem privilégio); `keepalive.test.sql` (SPEC-007) cobre `keepalive()` para `anon` e `authenticated`; `settings_theme.test.sql` cobre o enum `theme_preference` e a coluna `settings.theme`; `schema_constraints.test.sql` cobre os valores dos enums, as restrições `check` e o formato do seed; `exam_weights.test.sql` (SPEC-005) cobre a estrutura de `exam_weights` (chave, `on delete cascade`, tipo `numeric(4,3)`), o `check` de faixa 0 a 1, o gatilho de `updated_at`, a RLS de dono (isolamento entre usuários e anônimo sem acesso) e a coluna `settings.target_notice_published` com o `check` que a exige com concurso-alvo; `topic_views.test.sql` (SPEC-004) cobre `v_topic_priority` (prioridade dos 38 assuntos do seed, como `pdpj_stack` = 1,000, efeito de desativar um concurso, assunto sem incidência) e `v_topic_performance` (janela de 60 dias com o limite exato, chute fora da taxa firme, resposta em branco, isolamento entre usuários e acesso anônimo vazio). Como as tabelas pessoais têm FK para `auth.users`, todo pgTAP que grava linha pessoal cria antes, dentro da transação, os usuários fictícios em `auth.users` (`id`, `email`, `aud`, `role`, `instance_id`).

## Visão geral

São 23 tabelas: 22 em 6 blocos, mais a tabela interna `account_deletions`; e 2 visões.

| Bloco | Tabelas | Natureza |
|---|---|---|
| Referência | `exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences` | Carregadas pelo seed; mudam a cada novo edital |
| Conteúdo | `materials`, `papers`, `questions`, `question_topics` | Cresce com importações |
| Estudo | `settings`, `exam_weights`, `study_sessions`, `schedule_items`, `mock_exams`, `mock_exam_questions`, `answers` | Atividade do usuário |
| Memorização | `cards`, `review_logs` | Estado e histórico FSRS |
| Discursivas | `essay_prompts`, `essays` | Temas e tentativas corrigidas |
| IA | `ai_requests` | Registro de prompts e respostas |

## Diagrama

```mermaid
erDiagram
  exam_boards ||--o{ rubrics : define
  exam_boards ||--o{ exams : organiza
  rubrics ||--o{ exams : "corrige discursiva de"
  exams ||--o{ incidences : tem
  topics ||--o{ incidences : "aparece em"
  topics ||--o{ subtopics : contem
  subtopics ||--o{ materials : "tem material"
  exam_boards ||--o{ papers : aplicou
  papers ||--o{ questions : contem
  questions ||--o{ question_topics : classificada
  topics ||--o{ question_topics : classifica
  questions ||--o{ answers : respondida
  study_sessions ||--o{ answers : agrupa
  mock_exams ||--o{ mock_exam_questions : contem
  mock_exams ||--o{ answers : agrupa
  exams ||--o{ mock_exams : "formato de"
  questions ||--o| cards : "gera (erro ou duvida)"
  subtopics ||--o{ cards : "conceito de"
  cards ||--o{ review_logs : historico
  essay_prompts ||--o{ essays : tentativa
  rubrics ||--o{ essays : "nota por"
  topics ||--o{ schedule_items : agenda
  study_sessions ||--o| schedule_items : executa
```

## Tabelas

### Referência

**`exam_boards`** — Fumarc, FCC, IBFC, Cebraspe, Vunesp, FGV e Instituto AOCP. `wrong_answer_penalty` guarda quanto um erro desconta (Cebraspe = 1).

**`rubrics`** — critérios de correção da discursiva em `definition` (JSON), extraídos dos editais. Formatos diferentes por banca:
- Fumarc: critérios com faixas (0 a 15) e desconto de 1 ponto por erro.
- FCC: critérios com pontuação máxima fracionada (total 10).
- IBFC: estrutura 10, conteúdo 20, expressão 10.
- Cebraspe: fórmula `NPD = NC − 4 × NE / TL` (e variante técnica `− 6 × NE / TL`).
- FCC, redação do TRT-2: conteúdo 4, estrutura 3, expressão 3 (total 10).
- FCC, estudo de caso (TRT-1, TRT-15, TRF-4): nota de 0 a 10 por questão; número de questões e limite de linhas ficam no concurso.
- Vunesp (TJSP): 6 questões dissertativas de 0,36 e 1 estudo de caso de 0,84 (total 3; tipo `technical_questions_and_case_study`).
- FGV (TJRJ): 1 questão discursiva de 20 pontos (tipo `technical_question`).
- Instituto AOCP (TRF-2): por estudo de caso, conhecimento técnico 6, argumentação 2, língua 2 (total 10).

Concursos sem discursiva (TJRS, TJSC, TRT-12) têm `essay` e `rubric_id` nulos.

**`exams`** — um registro por edital analisado (14 na v0.2). `objective` e `essay` em JSON porque o formato varia muito entre bancas (distribuição por disciplina, pesos, itens C/E, notas mínimas). `target_weight` define a importância do concurso na prioridade; os pesos são atribuídos por faixa (MG, federais do Sudeste, federais do Sul, estaduais do Sudeste, estaduais do Sul), conforme `docs/01-visao-e-escopo.md`.

**`topics`** — a taxonomia (chave textual estável, ex.: `pdpj_stack`). `profile` (`systems`, `infra`, `common`) separa a lacuna de infraestrutura; `phase` (`pre_notice`, `post_notice`) separa o que se estuda antes e depois do edital.

**`subtopics`** — divisão de cada assunto; é a unidade a que se prendem materiais e cartões de conceito.

**`incidences`** — matriz assunto × concurso, com valor 0, 0,5 ou 1.

### Conteúdo

**`materials`** — resumo (Markdown), link ou anotação por subtópico. `verified` indica se foi conferido com a fonte oficial; `version` sobe a cada correção.

**`papers`** — metadados da prova de origem. Uma prova pode não pertencer a um concurso-alvo (ex.: prova de TI de outro órgão usada para treino).

**`questions`** — enunciado (`statement`), alternativas (`options`, JSON), gabarito (`answer_key`) e comentário. Restrição garante coerência entre formato e gabarito. `content_hash` impede importação duplicada. `base_text` comporta itens Cebraspe que compartilham um mesmo cenário.

**`question_topics`** — uma questão pode cobrir mais de um assunto.

### Estudo

**`settings`** — uma linha por usuário: concurso-alvo (`target_exam_id`) e a marcação `target_notice_published` (o edital do concurso-alvo foi publicado; o `check` `settings_notice_requires_target` exige concurso-alvo para marcá-la), horas por dia da semana, cota semanal mínima de infraestrutura, novos cartões por dia, retenção desejada do FSRS, modo de IA e tema da interface. `theme` (`theme_preference`: `system`, `light`, `dark`; padrão `system`) é sincronizado entre aparelhos pelo banco; a aplicação guarda uma cópia em cookie só como cache para pintar a página sem consultar o banco.

**`exam_weights`** — o peso que o usuário dá a cada concurso na prioridade dos assuntos, sobre o padrão `exams.target_weight` (SPEC-005, ADR-011). Chave `(user_id, exam_id)`; `weight` é `numeric(4,3)` com `check` entre 0 e 1; `exam_id` tem `on delete cascade`; o gatilho `trg_exam_weights_updated` mantém `updated_at`. RLS `owner_exam_weights` (`user_id = auth.uid()`). Qualquer linha põe o usuário no modo personalizado: concurso ativo sem linha pesa 0; sem linhas, valem os pesos padrão. O total de 100% é verificado pela aplicação, não pelo banco.

**`schedule_items`** — o plano do dia, gerado pela aplicação. Quando executado, aponta para a `study_sessions` correspondente.

**`study_sessions`** — o que de fato foi estudado, com início e fim (base para "planejado × realizado").

**`mock_exams`** e **`mock_exam_questions`** — a montagem segue a distribuição do concurso; `subject` permite calcular nota por disciplina.

**`answers`** — cada resposta, com `confidence` (`guess`, `doubt`, `certain`) e tempo. Resposta em branco: `answer` e `correct` nulos (relevante no Cebraspe).

### Memorização

**`cards`** — dois tipos: `question` (aponta para uma questão) e `concept` (frente e verso livres, ligados a um subtópico). As colunas de estado espelham o `Card` da `ts-fsrs` para gravação direta. Índice parcial acelera a fila diária (`due` dos cartões não suspensos). Há no máximo um cartão por questão por usuário.

**`review_logs`** — log de cada revisão (espelha o `ReviewLog` da `ts-fsrs`). Guardar o histórico completo permite, no futuro, otimizar os parâmetros do FSRS com os dados do próprio usuário.

### Discursivas

**`essay_prompts`** — enunciado, textos de apoio e, quando houver, padrão de resposta da banca.

**`essays`** — cada texto escrito, com número de linhas, tempo e nota por critério da rubrica usada.

### IA

**`ai_requests`** — registra o prompt gerado, a resposta colada (modo manual) e o status da importação. Serve de trilha de auditoria para conteúdo gerado por IA.

### Interno

**`account_deletions`** — `deleted_user_id` (chave primária, sem FK, para sobreviver à exclusão) e `deleted_at`. Uma linha por conta apagada pela própria pessoa com `delete_my_account()`. Serve para reaplicar as exclusões depois de restaurar um backup anterior a elas (runbook de backup) e é purgada quando passa da retenção dos backups (8 semanas). RLS ativa, nenhuma política e nenhum privilégio para `anon` e `authenticated`: só o dono do banco lê (SPEC-007, ADR-014 § A.3). Exclusão pelo painel do Supabase não grava aqui.

## Segurança: RLS, contas e funções

Regra por bloco (ADR-014 § A.2, que substitui o ADR-005; SPEC-007):

| Classe | Tabelas | Política | Privilégio de `anon` e `authenticated` |
|---|---|---|---|
| Pessoal | `materials`, `settings`, `study_sessions`, `schedule_items`, `mock_exams`, `answers`, `cards`, `essays`, `ai_requests`, `exam_weights` | `owner_<tabela>`: `for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())` | Padrão do Supabase menos `truncate` (que ignora a RLS); a RLS recorta |
| Filha | `review_logs`, `mock_exam_questions` | `owner_<tabela>`: o pai (`cards`, `mock_exams`) precisa ser do usuário | Padrão do Supabase menos `truncate`; a RLS recorta |
| Referência e conteúdo | `exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences`, `papers`, `questions`, `question_topics`, `essay_prompts` | `read_<tabela>`: só `select` para `authenticated` | Sem `insert`, `update`, `delete` e `truncate`; só o seed grava, como `postgres` |
| Interna | `account_deletions` | Nenhuma | Nenhum |

- Toda tabela pessoal tem `user_id uuid not null default auth.uid()` com FK `references auth.users(id) on delete cascade` (`<tabela>_user_id_fkey`) e um índice que começa por `user_id` (para a cascata e o filtro da RLS). As filhas somem pela cascata do pai. A migração recusa rodar se houver linha órfã (`orphan rows in <tabela>`).
- Tabela nova entra em exatamente uma classe, no `rls.test.sql` e em `scripts/public-tables.ts`; o teste de catálogo falha se faltar RLS, política, FK ou se houver escrita em referência.
- O anônimo não lê nem grava nenhuma tabela. Nenhuma tabela de `public` dá `truncate` a `anon` ou `authenticated`, porque o `truncate` ignora a RLS.

| Função | Modo | Quem executa | O que faz |
|---|---|---|---|
| `delete_my_account()` | `security definer`, `search_path` vazio | `authenticated` (sem `public` e `anon`) | Recusa `auth.uid()` nulo com `42501`; grava o `uuid` em `account_deletions` e apaga a linha de `auth.users`, e as FKs apagam todos os dados pessoais. Ainda sem tela (a interface vem com a SPEC-015) |
| `keepalive()` | `security invoker`, `search_path` vazio, `stable` | `anon` e `authenticated` (sem `public`) | Devolve `true` sem ler tabela. Chamada uma vez por dia por `/api/keepalive` para o projeto do Supabase Free registrar atividade e não pausar |

## Visões

| Visão | O que calcula |
|---|---|
| `v_topic_priority` | Soma de `target_weight × incidence` nos concursos ativos, com o peso padrão do seed. Serve de conferência dos pesos padrão; a prioridade que o usuário vê usa o peso efetivo, calculado em `domain/` (`exam_weights` sobre o padrão) |
| `v_topic_performance` | Taxa de domínio dos últimos 60 dias por assunto; acerto com confiança `guess` não conta |

As duas usam `security_invoker = true`, para respeitar a RLS de quem consulta.

A **retenção estimada** (retrievability do FSRS) não é calculada em SQL: depende da fórmula da `ts-fsrs` e é calculada na aplicação.

## Carga inicial

1. A fonte da verdade é `data/seed/court_it_taxonomy_v0.2.json`.
2. `python scripts/generate_seed.py` gera `supabase/seed.sql` (idempotente: pode rodar de novo sem duplicar). Para assuntos e subtópicos, o `on conflict` atualiza as colunas em vez de ignorar: `topics` regrava `category`, `name`, `profile`, `phase` e `sort_order`, e `subtopics` regrava `sort_order`, de modo que mudar a ordem ou o perfil no JSON chega a um banco já semeado.
3. Resultado: 7 bancas, 9 rubricas, 14 concursos, 38 assuntos, 218 subtópicos, 532 incidências.

Para alterar a taxonomia, edite o JSON e gere o seed de novo; não edite o `seed.sql` à mão.

## Decisões de modelagem

| Decisão | Motivo |
|---|---|
| Chaves textuais em tabelas de referência (`trt3`, `pdpj_stack`) | Legíveis, estáveis e usadas no JSON de origem |
| UUID nas tabelas de atividade | Padrão do Supabase; sem colisão em importações |
| JSON para formato de prova e rubricas | Formatos muito diferentes entre bancas; evita dezenas de colunas opcionais |
| `user_id` com padrão `auth.uid()` e FK para `auth.users` com `on delete cascade` | RLS simples e estrutura multiusuário com cadastro fechado (SPEC-007): apagar a conta apaga todos os dados pessoais, sem linha órfã |
| Estado FSRS como colunas, não JSON | Permite índice na data de vencimento e consultas de fila eficientes |
