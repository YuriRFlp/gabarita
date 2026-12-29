# 03 — Modelo de dados

Migrações (em ordem):
- `supabase/migrations/20261116000000_initial_schema.sql` — schema do MVP.
- `supabase/migrations/20261117000000_settings_theme.sql` — preferência de tema em `settings` (SPEC-001).
- `supabase/migrations/20261117010000_essay_type_questions_and_case_study.sql` — valor `technical_questions_and_case_study` no enum `essay_type`, para a discursiva da Vunesp no TJSP (questões dissertativas e estudo de caso na mesma etapa).
- `supabase/migrations/20261119000000_exam_weights_and_target_notice.sql` — tabela `exam_weights` (peso de cada concurso definido pelo usuário) e coluna `settings.target_notice_published` (SPEC-005, ADR-011).
- `supabase/migrations/20261123000000_question_bank.sql` — banco de questões (SPEC-006, ADR-020, ADR-021): `papers.agency_kind`, `questions.commentary_source` e `reviewed_at`, `answer_key` nulo só em anulada, `topics.court_only` e `recency_window_years`, índice `idx_questions_board`, valor `paper_extraction` em `ai_request_type`, tabela `external_results`, visão `v_question_coverage`, `v_topic_performance` somando resultados externos e a função `import_question_batch`.
- `supabase/migrations/20261130000000_outdated_questions_and_answer_key_status.sql` — questões desatualizadas e estado do gabarito (SPEC-006, Emenda 1, § 10.6), aditiva: enum `answer_key_status` e `papers.answer_key_status`, `questions.outdated_reason`, `outdated_replaced_by` e `outdated_at` com o `check` `questions_outdated_complete`, coluna `outdated` no fim de `v_question_coverage`, `v_topic_performance` sem as respostas a questões desatualizadas e `import_question_batch` (mesma assinatura) aceitando os campos novos.
- `supabase/migrations/20261203000000_reference_read_only_and_user_fks.sql` — estrutura multiusuário (SPEC-007, ADR-014 § A.2 e A.3): referência e conteúdo só leitura (`read_<tabela>` e escrita revogada de `anon` e `authenticated`), FK `user_id → auth.users(id) on delete cascade` nas 11 tabelas pessoais (com checagem de órfãos), `truncate` revogado de `anon` e `authenticated` em todas as tabelas, índices de `user_id`, tabela interna `account_deletions` e funções `delete_my_account()` e `keepalive()`.
- `supabase/migrations/20261211000000_paper_source_key_and_load_function.sql` — carga do banco de questões (SPEC-022, ADR-026), aditiva: `papers.source_key` (anulável, única, `check` de formato) e a função `load_exam_paper`, executada só pelo dono do banco.
- `supabase/migrations/20261214000000_review_queue.sql` — revisão espaçada (SPEC-023, ADR-021), aditiva para a aplicação: restrição única `cards_user_id_question_id_key (user_id, question_id)` no lugar do índice parcial `uq_cards_question`, índice `idx_answers_user_question`, visão `v_question_card_candidates` e a função `apply_review_events`.
- `supabase/migrations/20261217000000_exam_date_and_card_dues.sql` — data da prova (SPEC-019, ADR-011, ADR-021), aditiva para a aplicação: coluna `settings.target_exam_date` com o `check` `settings_exam_date_requires_target` e a função `set_card_dues`.
- `supabase/migrations/20261221000000_error_tutoring.sql` — tutor de erros (SPEC-018, ADR-021, ADR-022), aditiva: valor `error_tutoring` em `ai_request_type` e a função `import_error_tutoring`.
- `supabase/migrations/20261228000000_catalog_expansion.sql` — catálogo de tribunais, concursos e cargos (SPEC-008, ADR-015, ADR-016), só expansão: 8 enums, tabelas `courts`, `positions`, `exam_courts`, `exam_positions`, `position_incidences` (referência) e `user_targets` (pessoal), colunas `status`, `notice_url`, `source_url`, `verified_at` e `revision` em `exams` (com `exam_board_id`, `year`, `court`, `position`, `duration_min` e `objective` anuláveis) e `subtopics.key` anulável.

Validação: `npm run db:test` (pgTAP em `supabase/tests/`) após `supabase db reset`. `rls.test.sql` (SPEC-001, SPEC-005, SPEC-007) tem o teste de catálogo (toda tabela de `public` em exatamente uma das listas pessoal, filha, referência e interna, que são as mesmas de `scripts/public-tables.ts`; RLS em todas; tabela com `user_id` só com política de dono e FK validada para `auth.users` com `on delete cascade`; referência só com `select` para `authenticated` e sem privilégio de escrita para `anon` e `authenticated`; nenhuma tabela com `truncate` para esses papéis; interna sem política e sem privilégio), a escrita negada em referência (inserir, atualizar, apagar e truncar falham com `42501` e as tabelas ficam iguais, conferido como dono), o isolamento entre usuários em todas as pessoais e filhas, o anônimo sem acesso e o `security_invoker` das 4 visões; `account.test.sql` (SPEC-007) cobre `delete_my_account()` (cascata em todas as pessoais e filhas, outro usuário e referência intactos, registro em `account_deletions`, `security definer` com `search_path` vazio, sem `execute` para `public` e `anon`, recusa sem `auth.uid()`) e `account_deletions` (RLS sem política e sem privilégio); `keepalive.test.sql` (SPEC-007) cobre `keepalive()` para `anon` e `authenticated`; `settings_theme.test.sql` cobre o enum `theme_preference` e a coluna `settings.theme`; `schema_constraints.test.sql` cobre os valores dos enums, as restrições `check` e o formato do seed; `exam_weights.test.sql` (SPEC-005) cobre a estrutura de `exam_weights` (chave, `on delete cascade`, tipo `numeric(4,3)`), o `check` de faixa 0 a 1, o gatilho de `updated_at`, a RLS de dono (isolamento entre usuários e anônimo sem acesso) e a coluna `settings.target_notice_published` com o `check` que a exige com concurso-alvo; `topic_views.test.sql` (SPEC-004) cobre `v_topic_priority` (prioridade dos 38 assuntos do seed, como `pdpj_stack` = 1,000, efeito de desativar um concurso, assunto sem incidência) e `v_topic_performance` (janela de 60 dias com o limite exato, chute fora da taxa firme, resposta em branco, isolamento entre usuários e acesso anônimo vazio). `question_bank.test.sql` (SPEC-006) cobre as colunas, os `check` e o índice novos, o gabarito nulo só em anulada, os valores de `court_only` e `recency_window_years` do seed, a função `import_question_batch` (permissão, recusa da sessão autenticada, lote com e sem prova, desfazer tudo em falha, solicitação fechada ou inexistente), `v_question_coverage`, os `check`, chaves estrangeiras e RLS de `external_results` e `v_topic_performance` com resultados externos (mesmas colunas e tipos, borda de 60 dias); `question_status.test.sql` (SPEC-006, Emenda 1: CA-62, CA-66, CA-69) cobre o enum `answer_key_status`, o padrão `final`, as colunas de desatualizada com o `check` `questions_outdated_complete` (preenchimento parcial falha com `23514`) e os limites de tamanho, anulada e desatualizada ao mesmo tempo, `import_question_batch` com o lote L2 (preliminar e questão 42 desatualizada), sem os campos novos e com marca parcial (desfaz tudo), a coluna `outdated` no fim de `v_question_coverage` e `v_topic_performance` ignorando as respostas a questão desatualizada sem apagá-las e voltando a contá-las ao desmarcar; `question_load.test.sql` (SPEC-022: CA-15 a CA-17) cobre `papers.source_key` (anulável, única, formato inválido `23514`, repetida `23505`) e `load_exam_paper` (sem `execute` para `public`, `anon`, `authenticated` e `service_role`, chamada desses papéis `42501`, argumentos inválidos `22023`, carga com `source_key`, `answer_key_status`, desatualizada e subtópico, hash repetido na 3ª questão desfazendo prova e questões anteriores, `source_key` repetida, `ai_requests` intocada, leitura pós-carga por `authenticated` e nada para `anon`); `review.test.sql` (SPEC-023: CA-20, CA-21, CA-23, CA-26 e CA-27) cobre a restrição `cards_user_id_question_id_key` (não parcial, par repetido `23505`, mesmo par em dois usuários, vários cartões `concept`, `insert … on conflict (user_id, question_id) do nothing` como `authenticated`), a ausência de `uq_cards_question`, o índice `idx_answers_user_question`, `v_question_card_candidates` (colunas e tipos, contagens com errada, em branco, chute, dúvida e certeza, anulada, desatualizada, preliminar e sem prova, questão com cartão fora da visão, isolamento entre usuários, anônimo vazio) e `apply_review_events` (`security invoker`, `search_path` fixo, `execute` só para `authenticated`, `applied`, `already_applied` com o mesmo `id` e outro estado, `stale`, `not_found` para cartão alheio ou inexistente, cartão nunca revisado com `expected_last_review` nulo, comparação em milissegundos, dois eventos encadeados do mesmo cartão, violação de `check` no 2º evento desfazendo o 1º e entradas malformadas `22023`); `exam_date.test.sql` (SPEC-019: CA-15, CA-22 e CA-23) cobre `settings.target_exam_date` (tipo `date`, anulável, sem padrão, comentário, `check` `settings_exam_date_requires_target` com `23514` em `update` e `upsert` sem concurso-alvo e ao limpar o concurso com data gravada, RLS de dono com outro usuário e anônimo) e `set_card_dues` (`security invoker`, `search_path` fixo, `execute` só para `authenticated`, lote com `moved` e `skipped` na ordem recebida, comparação em milissegundos, cartão nunca revisado com `expected_last_review` nulo, só `due` muda, `review_logs` intacta, repetir um movimento já gravado dá `skipped`, corrida com `apply_review_events` de outra aba em que a nota vence e o resto do lote é gravado, `due` nulo no 2º movimento desfazendo o 1º com `23502`, entradas malformadas `22023`, cartão alheio intacto); `error_tutoring.test.sql` (SPEC-018: CA-16 e CA-17) cobre o valor `error_tutoring` de `ai_request_type` e `import_error_tutoring` (`security invoker`, `search_path` fixo, comentário, `execute` só para `authenticated` e `42501` para `anon`, `GB001` para solicitação inexistente, de outro tipo, importada, descartada, de outro usuário ou com `id` nulo, `22023` para `p_cards` que não é lista e cartão malformado, subtópico inexistente `23503` e `uuid` inválido `22P02` desfazendo o cartão anterior e deixando a solicitação aberta, importação de 3 cartões com tipo, origem, dono, estado FSRS de novo e `created_at` de 1 em 1 ms na ordem recebida, segunda importação `GB001`, lista vazia fechando a solicitação, isolamento entre usuários, anônimo vazio e `questions`, `papers`, `question_topics` e `subtopics` intactas), sem depender de o banco ter só os dados do teste (um usuário fictício C com data, cartão e log fica fora de toda comparação). Como as tabelas pessoais têm FK para `auth.users`, todo pgTAP que grava linha pessoal cria antes, dentro da transação, os usuários fictícios em `auth.users` (`id`, `email`, `aud`, `role`, `instance_id`).

## Visão geral

São 30 tabelas: 29 em 6 blocos, mais a tabela interna `account_deletions`; e 4 visões e 5 funções (além da função de gatilho `set_updated_at`).

| Bloco | Tabelas | Natureza |
|---|---|---|
| Referência | `exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences`, `courts`, `positions`, `exam_courts`, `exam_positions`, `position_incidences` | Carregadas pelo seed; mudam a cada novo edital |
| Conteúdo | `materials`, `papers`, `questions`, `question_topics` | Cresce com importações |
| Estudo | `settings`, `exam_weights`, `study_sessions`, `schedule_items`, `mock_exams`, `mock_exam_questions`, `answers`, `external_results`, `user_targets` | Atividade do usuário |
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
  exams ||--o{ exam_courts : "realizado por"
  courts ||--o{ exam_courts : participa
  exams ||--o{ exam_positions : oferece
  positions ||--o{ exam_positions : "ofertado como"
  exam_positions ||--o{ position_incidences : tem
  topics ||--o{ position_incidences : "aparece em"
  exam_positions ||--o{ user_targets : "alvo de"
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
  topics ||--o{ external_results : "resultado externo de"
  exam_boards ||--o{ external_results : "banca de"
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

**`exams`** — um registro por concurso: os 14 editais analisados e as próximas edições ainda sem edital (SPEC-008). `objective` e `essay` em JSON porque o formato varia muito entre bancas (distribuição por disciplina, pesos, itens C/E, notas mínimas). `target_weight` define a importância do concurso na prioridade; os pesos são atribuídos por faixa (MG, federais do Sudeste, federais do Sul, estaduais do Sudeste, estaduais do Sul), conforme `docs/01-visao-e-escopo.md`.

Colunas do catálogo em `exams` (SPEC-008): `status` (`exam_status`, em ordem: `expected`, `authorized`, `board_defined`, `notice_published`, `exam_taken`, `result_published`), `notice_url`, `source_url`, `verified_at` (data de conferência) e `revision` (padrão 1, sobe a cada edital novo ou retificado). O seed preenche `status`; a coluna só vira `not null` na contração. Restrições: banca obrigatória a partir de `board_defined`; ano obrigatório, salvo em `expected`; `notice_url` só a partir de `notice_published` (e nunca com `status` nulo). As colunas antigas (`court`, `position`, `duration_min`, `objective`, `essay`, `rubric_id`) e `incidences` saem na contração, depois da SPEC-009.

**`courts`** — tribunais do catálogo: sigla e nome únicos, esfera, ramo, região judiciária, macrorregião, sede, UFs abrangidas (`states`) e data de conferência. `national = true` se e somente se `states` está vazia. Tribunal sem concurso é tribunal sem edital de TI conhecido.

**`positions`** — cargos de TI por nível e especialidade (par único), com a família da especialidade.

**`exam_courts`** — tribunais de um concurso; um concurso unificado tem vários.

**`exam_positions`** — cargo dentro de um concurso: a unidade da incidência e dos alvos do usuário. Traz o título literal do edital, remuneração sempre com o ano, data e turno da prova e o formato da prova. Único em `(exam_id, position_id)`.

**`position_incidences`** — matriz assunto × cargo no concurso: 0 = ausente do edital, 0,5 = parcial ou em nível de noções, 1 = cobrado com profundidade. `basis = 'own_notice'` é o edital próprio; `previous_notice` é cópia da matriz de outro cargo, declarada em `basis_exam_position_id`. Sem linhas, o programa não foi lido. Um concurso cuja matriz serve de base a outro não pode ser apagado (`23503`).

**`topics`** — a taxonomia (chave textual estável, ex.: `pdpj_stack`). `profile` (`systems`, `infra`, `common`) separa a lacuna de infraestrutura; `phase` (`pre_notice`, `post_notice`) separa o que se estuda antes e depois do edital. `court_only` (padrão `false`) marca assunto cobrado só por tribunais, em que a camada 2 da prática não se aplica; `recency_window_years` (anulável, `check > 0`) é o corte padrão de recência da prática em anos. As duas vêm do JSON da taxonomia (SPEC-006). Versões de normas mudam entre editais: estudar sempre a mais recente.

**`subtopics`** — divisão de cada assunto; é a unidade a que se prendem materiais e cartões de conceito. `key` (`^[a-z0-9_]{1,64}$`, única no assunto) é a chave estável que sobrevive à mudança de nome (SPEC-012 D-3); o seed a preenche, e ela vira `not null` na contração.

**`incidences`** — matriz assunto × concurso, com valor 0, 0,5 ou 1.

### Conteúdo

**`materials`** — resumo (Markdown), link ou anotação por subtópico. `verified` indica se foi conferido com a fonte oficial; `version` sobe a cada correção.

**`papers`** — metadados da prova de origem. Uma prova pode não pertencer a um concurso-alvo (ex.: prova de TI de outro órgão usada para treino). `agency_kind` (`court` = órgão do Judiciário, inclusive CNJ, CJF e CSJT; `other` = demais; padrão `court`) define a camada da prática (ADR-020). `answer_key_status` (enum `answer_key_status`: `preliminary` = gabarito preliminar, pode mudar após os recursos; `final` = definitivo; padrão `final`) é o estado do gabarito da prova inteira; questão de prova com gabarito preliminar entra na prática com aviso (SPEC-006 § 10). Única em `(exam_board_id, agency, year, position)`. `source_key` (texto anulável, único, `check` `^[a-z0-9]+(-[a-z0-9]+)*$`) é o `id` do arquivo de prova de onde a prova foi carregada (ADR-023, SPEC-022); torna a carga idempotente. Prova anterior à carga por arquivo fica sem ela.

**`questions`** — enunciado (`statement`), alternativas (`options`, JSON), gabarito definitivo (`answer_key`) e comentário. O `check` `questions_answer_key_matches_format` garante a coerência entre formato e gabarito e aceita gabarito nulo **só** em questão anulada. `commentary_source` diz quem escreveu o comentário (obrigatória quando há comentário, `check` `questions_commentary_has_source`); uma prova real fica com `source = 'past_paper'` e comentário `ai_manual`. `reviewed_at` marca a inédita revisada pelo dono (nula = não revisada; não confundir com `review_logs`). `content_hash` (`v1:` + SHA-256 do conteúdo canônico) impede importação duplicada. `base_text` comporta itens Cebraspe que compartilham um mesmo cenário. Índice parcial `idx_questions_board (exam_board_id) where not annulled` para prática e cobertura. **Desatualizada** (SPEC-006 § 10): `outdated_reason` (1 a 500 caracteres), `outdated_replaced_by` (norma que substitui, 1 a 200) e `outdated_at` (data da marcação) são preenchidas juntas ou ficam todas nulas (`check` `questions_outdated_complete`). É uma marca global do dono, independente de `annulled` (a anulação é ato da banca e tira o gabarito; a desatualização mantém o gabarito oficial para consulta); as duas podem coexistir. Questão desatualizada fica fora da prática e da cobertura (decidido no domínio) e suas respostas saem de `v_topic_performance`.

**`question_topics`** — uma questão pode cobrir mais de um assunto.

### Estudo

**`settings`** — uma linha por usuário: concurso-alvo (`target_exam_id`) e a marcação `target_notice_published` (o edital do concurso-alvo foi publicado; o `check` `settings_notice_requires_target` exige concurso-alvo para marcá-la), a data da prova do concurso-alvo (`target_exam_date`, `date` anulável, dia do calendário de Brasília; o `check` `settings_exam_date_requires_target` exige concurso-alvo, e trocar o concurso-alvo apaga a data por regra da aplicação, SPEC-019), horas por dia da semana, cota semanal mínima de infraestrutura, novos cartões por dia, retenção desejada do FSRS, modo de IA e tema da interface. `theme` (`theme_preference`: `system`, `light`, `dark`; padrão `system`) é sincronizado entre aparelhos pelo banco; a aplicação guarda uma cópia em cookie só como cache para pintar a página sem consultar o banco.

**`exam_weights`** — o peso que o usuário dá a cada concurso na prioridade dos assuntos, sobre o padrão `exams.target_weight` (SPEC-005, ADR-011). Chave `(user_id, exam_id)`; `weight` é `numeric(4,3)` com `check` entre 0 e 1; `exam_id` tem `on delete cascade`; o gatilho `trg_exam_weights_updated` mantém `updated_at`. RLS `owner_exam_weights` (`user_id = auth.uid()`). Qualquer linha põe o usuário no modo personalizado: concurso ativo sem linha pesa 0; sem linhas, valem os pesos padrão. O total de 100% é verificado pela aplicação, não pelo banco.

**`schedule_items`** — o plano do dia, gerado pela aplicação. Quando executado, aponta para a `study_sessions` correspondente.

**`study_sessions`** — o que de fato foi estudado, com início e fim (base para "planejado × realizado").

**`mock_exams`** e **`mock_exam_questions`** — a montagem segue a distribuição do concurso; `subject` permite calcular nota por disciplina.

**`answers`** — cada resposta, com `confidence` (`guess`, `doubt`, `certain`) e tempo. Resposta em branco: `answer` e `correct` nulos (relevante no Cebraspe). Índices `(user_id, answered_at desc)`, `(question_id)` e `idx_answers_user_question (user_id, question_id)`, este para a reconciliação de cartões (SPEC-023).

**`external_results`** — resultado agregado, por assunto, de questões resolvidas em outras plataformas (SPEC-006): `question_count` (1 a 500), `correct_count` (≤ quantidade), `guessed_correct_count` (≤ acertos, padrão 0), `answered_on` (dia do calendário em Brasília, desde 2000-01-01; data futura é barrada no domínio), `exam_board_id` e `platform` (até 80 caracteres) opcionais. Não guarda enunciado. Chaves estrangeiras com `on delete restrict`; índice `(user_id, answered_on desc)`; RLS `owner_external_results`.

**`user_targets`** — cargos em concurso que o usuário estuda: `weight` inteiro de 0 a 10 (relativo; a fatia é o peso sobre a soma), `enrolled` e `estimated_exam_date`. Chave `(user_id, exam_position_id)`; as duas FKs têm `on delete cascade`; o gatilho `trg_user_targets_updated` mantém `updated_at`. RLS `owner_user_targets`. Ainda sem uso no aplicativo: as regras e telas são da SPEC-009.

### Memorização

**`cards`** — dois tipos: `question` (aponta para uma questão) e `concept` (frente e verso livres, ligados a um subtópico). As colunas de estado espelham o `Card` da `ts-fsrs` para gravação direta (`state`: 0 novo, 1 aprendizado, 2 revisão, 3 reaprendizado). Índice parcial `idx_cards_queue (user_id, due) where not suspended` acelera a fila diária. Há no máximo um cartão por questão por usuário: restrição única `cards_user_id_question_id_key (user_id, question_id)` (SPEC-023). Ela substitui o índice parcial `uq_cards_question` com o mesmo efeito (`question_id` nulo nunca conflita, então os cartões `concept` não se limitam) e, ao contrário dele, serve de alvo ao `upsert` do PostgREST (`on conflict (user_id, question_id)`), que não envia o predicado de índice parcial. Cartão de questão desatualizada ou anulada sai da fila por regra do domínio (suspensão derivada), sem gravar `suspended`. Os cartões `concept` do tutor de erros (SPEC-018) entram pela função `import_error_tutoring`, com `question_id` nulo e `source = 'ai_manual'`. A aplicação só atualiza o estado FSRS pela função `apply_review_events`; a antecipação para a reta final (SPEC-019) muda só `due`, pela função `set_card_dues`, sem linha em `review_logs`.

**`review_logs`** — log de cada revisão (espelha o `ReviewLog` da `ts-fsrs`; `state` é o estado **antes** da avaliação, então `state = 0` marca um cartão novo introduzido naquele dia). O `id` é o do evento de revisão gerado pela aplicação, o que torna a gravação idempotente (SPEC-023). Guardar o histórico completo permite, no futuro, otimizar os parâmetros do FSRS com os dados do próprio usuário.

### Discursivas

**`essay_prompts`** — enunciado, textos de apoio e, quando houver, padrão de resposta da banca.

**`essays`** — cada texto escrito, com número de linhas, tempo e nota por critério da rubrica usada.

### IA

**`ai_requests`** — registra o prompt gerado, a resposta colada (modo manual) e o status da importação. Serve de trilha de auditoria para conteúdo gerado por IA. `type = 'paper_extraction'` é a extração de prova; `questions`, era a geração de inéditas, descartada. `error_tutoring` é o tutor de erros (SPEC-018): `prompt` guarda o pacote de entrada da skill, `raw_response` a resposta colada (de onde a explicação é relida depois; ela não vai para `questions.commentary_md`) e `reference` é `{"skill": "error-tutor", "skill_version": "1.0.0", "question_ids": [...], "answer_ids": [...]}`, com as listas na ordem do pacote. As questões já tutoradas são as de `reference.question_ids` das solicitações `error_tutoring` com `status = 'imported'` do usuário.

### Interno

**`account_deletions`** — `deleted_user_id` (chave primária, sem FK, para sobreviver à exclusão) e `deleted_at`. Uma linha por conta apagada pela própria pessoa com `delete_my_account()`. Serve para reaplicar as exclusões depois de restaurar um backup anterior a elas (runbook de backup) e é purgada quando passa da retenção dos backups (8 semanas). RLS ativa, nenhuma política e nenhum privilégio para `anon` e `authenticated`: só o dono do banco lê (SPEC-007, ADR-014 § A.3). Exclusão pelo painel do Supabase não grava aqui.

## Segurança: RLS, contas e funções

Regra por bloco (ADR-014 § A.2, que substitui o ADR-005; SPEC-007):

| Classe | Tabelas | Política | Privilégio de `anon` e `authenticated` |
|---|---|---|---|
| Pessoal | `materials`, `settings`, `study_sessions`, `schedule_items`, `mock_exams`, `answers`, `cards`, `essays`, `ai_requests`, `exam_weights`, `external_results`, `user_targets` | `owner_<tabela>`: `for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())` | Padrão do Supabase menos `truncate` (que ignora a RLS); a RLS recorta |
| Filha | `review_logs`, `mock_exam_questions` | `owner_<tabela>`: o pai (`cards`, `mock_exams`) precisa ser do usuário | Padrão do Supabase menos `truncate`; a RLS recorta |
| Referência e conteúdo | `exam_boards`, `rubrics`, `exams`, `topics`, `subtopics`, `incidences`, `papers`, `questions`, `question_topics`, `essay_prompts`, `courts`, `positions`, `exam_courts`, `exam_positions`, `position_incidences` | `read_<tabela>`: só `select` para `authenticated` | Sem `insert`, `update`, `delete` e `truncate`; só o seed grava, como `postgres` |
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
| `v_topic_performance` | Taxa de domínio dos últimos 60 dias por assunto: soma as respostas (`answered_at` nos últimos 60 dias; acerto com confiança `guess` não conta) e os resultados externos (`answered_on` desde hoje − 60 em Brasília; respondidas = `question_count`, firmes = `correct_count − guessed_correct_count`). Respostas a questões desatualizadas (`outdated_at` preenchido) não contam em `answered` nem em `firm_correct`; as linhas de `answers` são mantidas e voltam a contar quando a questão é desmarcada. Colunas `user_id`, `topic_id`, `answered`, `firm_correct`, `mastery_rate` |
| `v_question_coverage` | Contagem de questões por assunto, banca, tipo do órgão (nulo sem prova), origem, anulada, revisada e desatualizada (coluna `outdated`, a última). Só agrupa; a elegibilidade é decidida no domínio |
| `v_question_card_candidates` | Uma linha por (usuário, questão respondida) **sem** cartão (SPEC-023): `wrong_count`, `blank_count`, `correct_guess_count`, `correct_doubt_count` e `correct_certain_count` (inteiros), `last_answered_at`, `annulled`, `outdated`, `answer_key_status` (nulo sem prova) e `source`. Só agrupa fatos; quem decide se nasce cartão é `decideQuestionCard` no domínio. Usada pela reconciliação ao abrir `/review` (respostas anteriores ao módulo 3, provas que passaram a definitivas, questões desmarcadas como desatualizadas). Acerto sem `confidence` não entra em nenhuma das contagens de acerto |

As quatro usam `security_invoker = true`, para respeitar a RLS de quem consulta.

## Funções

**`load_exam_paper(p_paper jsonb, p_questions jsonb)`** → `table (paper_id uuid, loaded_count int)` (SPEC-022, ADR-026). `security invoker`, `search_path` fixo, sem `execute` para `public`, `anon`, `authenticated` e `service_role`: só o dono do banco (`postgres`) a executa, pelo `npm run questions:load`, uma chamada e uma transação por prova. Insere a prova com `source_key`, as questões e os `question_topics`; não lê nem escreve `ai_requests`. Não tem regra de negócio: recebe dados já validados pelo plano de carga.
- `p_paper`: as mesmas chaves de `import_question_batch` mais `source_key` (obrigatória): `{exam_board_id, agency, agency_kind, year, position, exam_id, source_url, answer_key_status?, source_key}`; sem `answer_key_status`, a prova fica `final`.
- `p_questions`: o mesmo formato de `import_question_batch` (abaixo), com `outdated_*` e `topics`.
- Erros: `22023` (`p_paper` não é objeto com `source_key` texto, ou `p_questions` não é lista não vazia), `23505` (`source_key` repetida, `papers_source_key_key`; prova repetida, `papers_exam_board_id_agency_year_position_key`; ou `content_hash` repetido, `questions_content_hash_key`), `23503`/`23514` (referência ou `check`), `42501` (papel sem `execute`). Qualquer erro desfaz a prova inteira.

**`import_question_batch(p_ai_request_id uuid, p_paper jsonb, p_questions jsonb)`** → `table (paper_id uuid, imported_count int)` (ADR-021). `security invoker`, `search_path` fixo, sem `execute` para `public`, `anon` e `authenticated` (SPEC-007): quem grava é o dono do banco ou o `service_role`. Numa transação: trava a `ai_requests` aberta (`awaiting_response`) visível a quem chama, insere a prova (se `p_paper` não for nulo), as questões e os `question_topics`, e marca a solicitação como `imported`. Não tem regra de negócio: recebe dados já validados. Sem uso desde a SPEC-022 (substituída por `load_exam_paper`); sai numa contração futura.
- `p_paper`: `{exam_board_id, agency, agency_kind, year, position, exam_id, source_url, answer_key_status?}`; sem `answer_key_status` (ou com `null`), a prova fica `final`.
- `p_questions`: lista não vazia de `{number, exam_board_id, format, base_text, statement, options, answer_key, annulled, commentary_md, commentary_source, source, content_hash, outdated_reason?, outdated_replaced_by?, outdated_at?, topics: [{topic_id, subtopic_id}]}`; as chaves sem `?` sempre presentes, `null` onde anulável. As três de desatualizada são opcionais (ausentes = nulas), para que lotes no formato original continuem válidos; `outdated_at` chega já convertida (meia-noite de `marked_on` em Brasília) e marca parcial falha no `check` (`23514`).
- Erros: `GB001` (solicitação inexistente, de outro usuário ou já concluída), `23505` (prova repetida, constraint `papers_exam_board_id_agency_year_position_key`, ou `content_hash` repetido, `questions_content_hash_key`), `23503`/`23514` (referência ou `check`), `22023` (`p_questions` não é lista não vazia). Qualquer erro desfaz tudo.

**`apply_review_events(p_events jsonb)`** → `table (event_id uuid, status text)` (SPEC-023, ADR-021). `security invoker` (a RLS de `cards` e `review_logs` recorta), `search_path` fixo, `execute` só para `authenticated` (revogado de `public`, `anon` e `service_role`). Grava avaliações de cartões já calculadas pela `ts-fsrs` na aplicação; não tem regra de negócio. Recebe uma lista não vazia de eventos `{id, card_id, expected_last_review, card: {due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review}, log: {rating, state, due, stability, difficulty, elapsed_days, last_elapsed_days, scheduled_days, learning_steps, reviewed_at}}`, processados na ordem recebida, numa transação. Por evento:
1. `review_logs.id = id` já existe (visível) → `already_applied`, sem tocar no cartão.
2. Atualiza o cartão `card_id` se `last_review` gravado for igual a `expected_last_review` (nulo = nunca revisado), comparados em milissegundos porque a aplicação guarda instantes como `Date` do JavaScript; então insere o log com `id` do evento → `applied`.
3. Não atualizou: o log apareceu enquanto esperava a trava da linha (chamada concorrente com o mesmo evento) → `already_applied`; cartão visível → `stale` (outra aba ou aparelho avaliou antes); invisível ou inexistente → `not_found`.
- Eventos do mesmo cartão se encadeiam: o `expected_last_review` do 2º é o `last_review` do 1º (sincronização offline, SPEC-021).
- Erros: `22023` (entrada que não é lista não vazia, ou evento que não é objeto com `id` e `card_id` texto, chave `expected_last_review` presente, `card` com `last_review` e `log`), `22P02` (`uuid` ou data inválidos), `23514`/`23502` (`check` ou coluna obrigatória). Qualquer erro desfaz todos os eventos da chamada.

**`set_card_dues(p_moves jsonb)`** → `table (target_card_id uuid, status text)` (SPEC-019, ADR-021). `security invoker` (a RLS de `cards` recorta), `search_path` fixo, `execute` só para `authenticated` (revogado de `public`, `anon` e `service_role`). Grava a antecipação dos cartões para a reta final, já planejada no domínio (`planFinalPassPull`); não tem regra de negócio. Recebe uma lista não vazia de movimentos `{card_id, expected_last_review, expected_due, due}`, processados na ordem recebida, numa transação. Por movimento:
1. Atualiza só `cards.due` do cartão `card_id` se `last_review` e `due` gravados forem iguais a `expected_last_review` (nulo = nunca revisado) e `expected_due`, comparados em milissegundos como em `apply_review_events` → `moved`.
2. Não atualizou → `skipped`: o cartão mudou (outra aba avaliou antes, e a nota vence), é de outro usuário ou não existe. Não distingue os casos: a antecipação não informa nada ao usuário. Repetir um movimento já gravado dá `skipped`, porque o `due` esperado mudou.
- Não escreve em `review_logs` (antecipar não é revisão) nem em outras colunas de `cards`; `last_review` não muda, então um evento offline calculado antes da antecipação não fica `stale`.
- Erros: `22023` (entrada que não é lista não vazia, ou movimento que não é objeto com `card_id` e `expected_due` texto e as chaves `expected_last_review` e `due` presentes), `22P02` (`uuid` ou data inválidos), `23502` (`due` nulo num movimento que casou com o cartão). Qualquer erro desfaz todos os movimentos da chamada.

**`import_error_tutoring(p_ai_request_id uuid, p_cards jsonb)`** → `int` (SPEC-018, ADR-021). `security invoker` (a RLS de `ai_requests` e `cards` recorta), `search_path` fixo, `execute` só para `authenticated` (revogado de `public`, `anon` e `service_role`). Grava os cartões de conceito de uma tutoria e fecha a solicitação; não tem regra de negócio (qual cartão, qual subtópico e o verso com a fonte vêm do domínio). Numa transação:
1. Trava a `ai_requests` de `id = p_ai_request_id` com `type = 'error_tutoring'` e `status = 'awaiting_response'` visível a quem chama; sem linha → `GB001`.
2. Recebe uma lista, **que pode ser vazia**, de `{subtopic_id, front, back}` (texto), na ordem da fila: insere cada um em `cards` com `type = 'concept'`, `source = 'ai_manual'`, `question_id` nulo, `user_id` pelo padrão `auth.uid()`, estado FSRS de cartão novo pelos padrões da tabela e `created_at = now() + (n − 1) ms`, para a fila de novos (ordem por criação) manter a ordem das questões e dos cartões.
3. Marca a solicitação como `imported` com `imported_at = now()` e devolve a quantidade de cartões gravados. Lista vazia só fecha a solicitação (todas as questões com sugestão de desatualizada ou todos os cartões desmarcados).
- Erros: `GB001` (solicitação inexistente, de outro usuário, de outro tipo, já importada ou descartada; a segunda importação da mesma solicitação cai aqui), `22023` (`p_cards` que não é lista, ou cartão que não é objeto com `subtopic_id`, `front` e `back` em texto), `22P02` (`subtopic_id` que não é `uuid`), `23503` (subtópico inexistente). Qualquer erro desfaz todos os cartões e deixa a solicitação aberta.

A **retenção estimada** (retrievability do FSRS) não é calculada em SQL: depende da fórmula da `ts-fsrs` e é calculada na aplicação.

## Carga inicial

1. A fonte da verdade são os JSON de `data/catalog/` (bancas, rubricas, tribunais, cargos e um arquivo por concurso em `exams/`) e `data/taxonomy/topics.json` (assuntos e subtópicos com chave). `data/catalog/legacy/exams.json` guarda, até a contração, o nome antigo do tribunal e o peso padrão dos 14 concursos originais. O esquema e as regras entre arquivos ficam em `scripts/catalog/` e rodam no `npm test`.
2. `npm run seed:generate` valida os arquivos e gera `supabase/seed.sql`; com qualquer problema, cita arquivo e campo e não grava nada. O seed é idempotente e nunca apaga: o `on conflict` regrava todas as colunas, de modo que qualquer mudança no JSON chega a um banco já semeado. `subtopics` ainda casa por `(topic_id, name)` e só preenche `key`; por isso, até a contração, subtópico não se renomeia.
3. Resultado: 7 bancas, 9 rubricas, 14 tribunais, 2 cargos, 27 concursos (14 com edital lido e 13 próximas edições), 27 cargos em concurso, 38 assuntos, 218 subtópicos, 1.026 incidências por cargo (532 do próprio edital e 494 copiadas do edital anterior) e 532 na tabela antiga, só dos 14 concursos com edital lido. O seed não escreve em `papers`, `questions`, `question_topics` nem `external_results` (o banco de questões vive só no banco, SPEC-006 P3).
4. As provas entram por `npm run questions:load` a partir dos arquivos de prova (SPEC-022), pela função `load_exam_paper`.

Para alterar a taxonomia, edite o JSON e gere o seed de novo; não edite o `seed.sql` à mão.

## Decisões de modelagem

| Decisão | Motivo |
|---|---|
| Chaves textuais em tabelas de referência (`trt3`, `pdpj_stack`) | Legíveis, estáveis e usadas no JSON de origem |
| UUID nas tabelas de atividade | Padrão do Supabase; sem colisão em importações |
| Concurso (`exams`) separado do cargo no concurso (`exam_positions`) | Um concurso tem cargos com programas e provas diferentes, e pode reunir vários tribunais (ADR-015, ADR-016) |
| Incidência com base declarada (`basis`, `basis_exam_position_id`) | Concurso sem edital novo usa o programa do anterior, e isso precisa ficar visível, nunca estimado (ADR-016) |
| JSON para formato de prova e rubricas | Formatos muito diferentes entre bancas; evita dezenas de colunas opcionais |
| `user_id` com padrão `auth.uid()` e FK para `auth.users` com `on delete cascade` | RLS simples e estrutura multiusuário com cadastro fechado (SPEC-007): apagar a conta apaga todos os dados pessoais, sem linha órfã |
| Estado FSRS como colunas, não JSON | Permite índice na data de vencimento e consultas de fila eficientes |
| Um cartão por questão por restrição única, não índice parcial | Mesmo efeito, e o `upsert` do PostgREST consegue usá-la como alvo do `on conflict` (SPEC-023) |
| Avaliação gravada por função com trava em `last_review`, idempotente pelo `id` do evento | Atualizar `cards` e inserir `review_logs` é uma escrita só (ADR-021); a trava recusa estado calculado sobre base que já mudou, e o `id` absorve envio repetido (SPEC-023) |
| Desatualizada em três colunas de `questions`, separada de `annulled` e global | A anulação é ato da banca e a desatualização é marca do dono; as duas coexistem. A marca é fato sobre a questão (como `reviewed_at`), não preferência pessoal; as respostas antigas são ignoradas pela visão, não apagadas (SPEC-006 § 10.10) |
