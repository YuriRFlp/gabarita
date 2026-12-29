# 08 — Glossário PT → EN

Tradução fixa dos termos usados no código, no banco e no design system (ADR-007). A documentação continua em português; os identificadores seguem esta tabela. Termo novo entra aqui antes de entrar no código.

## Domínio

| Português | Inglês (singular / tabela) | Observação |
|---|---|---|
| assunto | topic / `topics` | |
| subtópico | subtopic / `subtopics` | |
| incidência | incidence / `incidences` | Valor 0, 0,5 ou 1 por assunto × concurso |
| prioridade | priority | |
| domínio (de um assunto) | mastery | Não confundir com a camada `domain/` |
| urgência | urgency | |
| banca | exam board / `exam_boards` | |
| concurso (edital analisado) | exam / `exams` | |
| tribunal | court / `courts` | Em `exams.court` é texto, até a contração da SPEC-008 |
| catálogo | catalog | Módulo `catalog`: tribunais, concursos e cargos (SPEC-008, ADR-015) |
| esfera (federal, estadual) | sphere (`federal`, `state`) | |
| ramo da Justiça | justice branch (`superior`, `federal`, `labor`, `electoral`, `military`, `state`) | Coluna `courts.branch` |
| região judiciária | judicial region (`judicial_region`) | Ex.: TRT da 3ª Região |
| macrorregião | macro region (`macro_region`: `north`, `northeast`, `midwest`, `southeast`, `south`) | |
| sede | seat (`seat_city`, `seat_state`) | |
| UFs abrangidas, abrangência nacional | `states`, `national` | Tribunal nacional não lista UFs |
| cargo (nível e especialidade) | position / `positions` | Em `exams.position` é texto, até a contração |
| nível do cargo (técnico, analista) | position level (`technician`, `analyst`) | |
| especialidade, família da especialidade | specialty, specialty family (`development`, `infrastructure`, `data`, `security`, `general_it`) | ADR-016 |
| cargo no concurso | exam position / `exam_positions` | Unidade de incidência e de alvo |
| título do cargo no edital | notice title (`notice_title`) | |
| situação do concurso | exam status (`expected`, `authorized`, `board_defined`, `notice_published`, `exam_taken`, `result_published`) | A ordem importa: as restrições comparam por ela |
| turno da prova | exam shift (`morning`, `afternoon`, `evening`, `full_day`) | |
| data de conferência | `verified_at` | Quando o administrador conferiu a fonte |
| revisão do catálogo | `revision` | Sobe a cada edital novo ou retificado; não confundir com revisão FSRS |
| sem edital de TI conhecido | no known IT notice (`none_known`) | Tribunal sem concurso no catálogo |
| base da incidência | incidence basis (`own_notice`, `previous_notice`) | |
| programa não lido | not read (`not_read`) | Cargo no concurso sem incidência |
| alvo (do usuário) | target / `user_targets` | Cargo no concurso que o usuário estuda |
| peso relativo, fatia | relative weight, share | Inteiro de 0 a 10; a fatia é o peso sobre a soma |
| inscrito | enrolled | |
| data estimada da prova (do alvo) | `estimated_exam_date` | Não confundir com `target_exam_date` (SPEC-019) |
| chave do subtópico | subtopic key (`subtopics.key`) | Estável; sobrevive à mudança de nome (SPEC-012 D-3) |
| edital | notice | Fases `pre_notice` e `post_notice` |
| prova (de origem de questões) | paper / `papers` | |
| questão | question / `questions` | |
| alternativa | option | |
| gabarito | answer key (`answer_key`) | Valores `A`–`E`, `C`/`E` são dados da prova e não mudam |
| enunciado | statement | |
| texto-base | base text | |
| resposta | answer / `answers` | |
| confiança (chute, dúvida, certeza) | confidence (`guess`, `doubt`, `certain`) | |
| cartão | card / `cards` | |
| revisão (log FSRS) | review log / `review_logs` | Módulo de revisão: `review` |
| fila de revisão | review queue | |
| conceito | concept | |
| nota de revisão (Errei, Difícil, Bom, Fácil) | `rating` | Valores `1`–`4`; não confundir com "nota" = `score` (SPEC-023) |
| aprendizado, reaprendizado | learning, relearning | Estados 1 e 3 de `cards.state` |
| aprender adiante | learn ahead | `LEARN_AHEAD_MINUTES`: mostra o cartão em aprendizado antes da hora quando a fila acaba |
| cartão novo, cartão atrasado | new card, overdue card | |
| cartão pendente | pending card | Resposta que pede cartão ainda não criado (`planPendingCards`, `syncPendingCards`) |
| candidata a cartão | card candidate (`v_question_card_candidates`) | |
| suspensão derivada | derived suspension | Cartão fora da fila por regra, sem gravar `suspended` (`isCardReviewable`) |
| probabilidade de lembrar | retrievability | |
| mostrar resposta | reveal | Parâmetro `?reveal=1` |
| evento de revisão | review event | Uma avaliação enviada a `apply_review_events` |
| trava pela última revisão | expected last review (`expected_last_review`) | |
| retrato offline | offline snapshot (`OfflineSnapshot`, `selectSnapshotCards`) | Cartões baixados para revisar sem conexão até o fim de amanhã em Brasília, limite `SNAPSHOT_CARD_LIMIT` (SPEC-021) |
| casca offline | offline shell | Página `/review/offline`, sem dado pessoal no HTML, guardada pelo service worker (ADR-027) |
| revisão pendente | pending review (`PendingReview`) | Nota dada sem conexão, guardada no aparelho até a sincronização; não confundir com "cartão pendente" |
| fila local de pendentes | pending queue (`offline-queue.ts`) | Lista de revisões pendentes em ordem de `reviewedAt`, de um só `userId` (`addPending`, `settle`, `pendingForUser`, lotes `syncBatches`) |
| reaplicar pendentes | replay (`replayPendingReviews`) | Recalcula no aparelho, só para a tela, o estado dos cartões do retrato com as revisões pendentes |
| fila offline | offline review queue (`buildOfflineReviewQueue`) | `buildReviewQueue` sobre os cartões reaplicados |
| sincronização | sync (`reconcileReviewEvents`, `SyncPlan`, rota `/api/review/sync`) | Envio das revisões pendentes ao servidor, que decide o status de cada uma (`SyncStatus`) |
| revisão não enviada | unsent review (`UnsentReviews`, `sendBeforeLogout`) | Pendente que continua na fila depois do envio feito ao tocar "Sair" (sem rede, erro, sessão expirada ou prazo esgotado); só é apagada com a confirmação do dono (SPEC-021, Emenda 1) |
| revisão ignorada | ignored review | Pendente retirada da fila sem gravar: `stale` (avaliada em outro lugar), `removed` (saiu da revisão), `rejected` (relógio adiantado), `not_found` |
| tolerância do relógio adiantado | future tolerance (`FUTURE_TOLERANCE_MINUTES`) | `reviewedAt` mais de 5 min depois do `now` do servidor é `rejected` |
| service worker | service worker (`public/sw.js`) | |
| manifesto (do app instalável) | manifest (`src/app/manifest.ts`) | |
| frente / verso | front / back | |
| material, resumo, anotação | material / `materials`, summary, note | |
| ciclo, etapa | cycle, stage | |
| cronograma, item do cronograma | schedule, schedule item / `schedule_items` | |
| sessão de estudo | study session / `study_sessions` | |
| simulado | mock exam / `mock_exams` | |
| disciplina (de simulado) | subject | |
| discursiva | essay / `essays` | |
| tema de discursiva | essay prompt / `essay_prompts` | |
| rubrica | rubric / `rubrics` | |
| nota, nota por critério | score, scores | |
| configurações | settings / `settings` | Uma linha por usuário |
| preferência de tema (sistema, claro, escuro) | theme preference (`system`, `light`, `dark`) | |
| modo de IA (desligado, manual, api) | AI mode (`off`, `manual`, `api`) | |
| solicitação de IA | AI request / `ai_requests` | |
| exclusão de conta | account deletion / `account_deletions` | Tabela interna com o `uuid` e a hora de cada conta que a própria pessoa apagou com `delete_my_account()`; serve para reaplicar exclusões depois de restaurar um backup (SPEC-007, ADR-014) |
| manter ativo (ping diário) | keepalive / `keepalive()` | Função do banco e rota `/api/keepalive`, chamada uma vez por dia pelo cron da Vercel para o Supabase Free não pausar o projeto por 7 dias sem uso (SPEC-007) |
| rota aberta | open route / `OPEN_ROUTES` | Rota acessível com ou sem sessão, sem redirecionamento; hoje só `/api/keepalive` (`decide-access.ts`, SPEC-007) |
| tabela pessoal | personal table | Tem `user_id`, política `owner_<table>` e FK para `auth.users` com `on delete cascade`; lista `PERSONAL_TABLES` em `scripts/public-tables.ts` |
| tabela filha | child table | Sem `user_id`; chega ao usuário por uma tabela pessoal pai (`review_logs`, `mock_exam_questions`); lista `CHILD_TABLES` |
| tabela de referência | reference table | Taxonomia, concursos e banco de questões: só `select` para `authenticated`, gravada só pelo seed (política `read_<table>`); lista `REFERENCE_TABLES` |
| tabela interna | internal table | Sem política e sem privilégio para `anon` e `authenticated` (`account_deletions`); lista `INTERNAL_TABLES` |
| cota de infraestrutura | infra quota | |
| retenção desejada | desired retention | |
| peso do concurso (do usuário) | exam weight / `exam_weights` | Quanto o concurso pesa na prioridade; uma linha por usuário e concurso (SPEC-005, ADR-011) |
| peso padrão | default weight | `exams.target_weight`, regravado pelo seed |
| peso efetivo | effective weight | O que entra na prioridade: o peso padrão, ou o do usuário no modo personalizado (concurso ativo sem linha pesa 0) |
| pesos personalizados | custom weights | `mode: 'custom'` de `ExamWeightsSummary`; `'default'` quando não há linhas em `exam_weights` |
| restaurar padrão | restore defaults | Apaga as linhas de `exam_weights` (`restoreDefaultWeights`) |
| ajustar os demais (redistribuir) | rebalance | `rebalanceWeights`: mantém os pesos alterados e escala os outros até somar 100% |
| edital do concurso-alvo publicado | `target_notice_published` | Coluna de `settings`; exige concurso-alvo (`target_exam_id`) |
| data da prova | `target_exam_date` (`examDate` em `ReviewSettings`) | Coluna de `settings`, dia `'YYYY-MM-DD'` em Brasília; exige concurso-alvo (SPEC-019) |
| reta final | final stretch (`FINAL_STRETCH_WEEKS`, `finalStretchDays`) | Da data da prova menos 28 dias até a véspera |
| fase da prova | exam phase (`examPhase`: `no_date`, `regular`, `final_stretch`, `exam_day`, `after_exam`) | |
| revisão na reta final | final pass (`placeForFinalPass`, `finalPassDayIndex`) | A revisão garantida de cada cartão já estudado na reta final |
| antecipar para a reta final | pull for the final stretch (`planFinalPassPull`, `pullCardsForFinalStretch`) | Traz para a reta final os cartões já agendados para depois da véspera; muda só `due` |
| dia da reta final | final-stretch day | |
| vencimento da reta final | final-pass due | |
| impressão digital dos pesos | `weightsFingerprint` | Identidade curta de um conjunto de pesos; mantém fechado o aviso já dispensado |
| mapa do edital | topic map | Tela e módulo `topics` (rotas `/topics`); na interface, "Mapa do edital" (SPEC-004) |
| matriz de incidência | incidence matrix | Assuntos × concursos (SPEC-004); componente `IncidenceMatrix` |
| contribuição (de um concurso para a prioridade) | contribution | peso_alvo × incidência (SPEC-004) |
| taxa de acerto firme | firm correct rate | `firm_correct` / `answered` (SPEC-004) |
| retenção média | average retention | Média da retrievability dos cartões do assunto (SPEC-004); `null` quando o assunto não tem cartões |
| tipo do órgão | agency kind (`agency_kind`: `court`, `other`) | `court` = órgão do Poder Judiciário, inclusive conselhos (CNJ, CJF, CSJT); `other` = demais órgãos; tribunal de contas é `other` (SPEC-006, ADR-020) |
| banco de questões | question bank | Módulo `questions`; rota `/questions` (SPEC-006) |
| extração de prova | paper extraction (`paper_extraction`) | Valor de `ai_request_type` |
| carga do banco de questões | question bank load (`questions:load`) | Só pelo dono, por script local (SPEC-022) |
| chave de origem da prova | `source_key` | `id` do arquivo de prova |
| plano de carga | load plan (`PaperLoadPlan`) | O que fazer com cada prova |
| fonte oficial | official source | Domínio da banca ou do órgão (ADR-018) |
| questão inédita | generated question | Descartada ([ADR-018](adr/ADR-018-licenca-do-banco-de-questoes.md), SPEC-006 Emenda 2); os valores continuam no banco |
| revisada (inédita conferida pelo dono) | `reviewed_at` | Não confundir com `review_logs` (revisão FSRS) |
| amostra de conferência | check sample | `sampleSize`, `pickCheckSample` |
| questão pulada | skipped question (`skipped`) | Motivos `figure`, `general_topic` (questão de assunto geral pulada), `other` |
| lote de importação | import batch | `PaperBatch`, `GeneratedBatch` |
| prova importada já existente | `paper_exists` | |
| cobertura, lacuna, meta de cobertura | coverage, coverage gap, coverage target | `buildCoverage`; meta padrão 30 |
| prioridade por banca | board priority | Σ peso efetivo × incidência nos concursos ativos da banca (`computeBoardPriority`) |
| assunto exclusivo de tribunal | `court_only` | Coluna de `topics` |
| janela de recência | `recency_window_years` | Coluna de `topics` |
| origem do comentário | `commentary_source` | Coluna de `questions` (enum `content_source`) |
| prática (por assunto) | practice | Rota `/questions/practice` |
| camada da prática (tribunais; tribunais e outros órgãos) | practice layer (`PracticeLayer`: `courts`, `all_agencies`) | |
| deixar em branco | blank | Só em Certo/Errado |
| resultado externo | external result (`external_results`) | Questões resolvidas em outras plataformas, lançadas por assunto, sem enunciado |
| plataforma | `platform` | Texto livre do resultado externo |
| acertos no chute | `guessed_correct_count` | |
| data da resolução | `answered_on` | Dia do calendário de Brasília |
| volume de questões | question volume | `summarizeVolume` (7 e 30 dias) |
| questão desatualizada | outdated question (`outdated_at`, `outdated_reason`, `outdated_replaced_by`) | Marca do dono, independente de anulada (SPEC-006 § 10) |
| norma que substitui | replaced by (`outdated_replaced_by`, `replacedBy`) | |
| estado do gabarito | answer key status (`answer_key_status`: `preliminary`, `final`) | Coluna de `papers` |
| gabarito preliminar / definitivo | preliminary / final answer key | |
| detalhe da prova | paper detail | Rota `/questions/papers/[paperId]` |
| auditoria de desatualizadas | outdated audit | `npm run bank:audit-outdated` |
| candidata (a desatualizada) | outdated candidate | `findOutdatedCandidates` |
| padrão de norma | outdated pattern | `OUTDATED_PATTERNS` |
| tutor de erros | error tutor (módulo `error-tutor`, skill `error-tutor`, tipo `error_tutoring` de `ai_request_type`) | Explica questões erradas, em branco ou acertadas no chute ou na dúvida e cria cartões `concept` (SPEC-018) |
| tutoria | tutoring (`ErrorTutoring`, `validateErrorTutoring`) | Uma solicitação do tutor, com até `MAX_TUTORING_QUESTIONS` questões |
| pacote de entrada | input pack (`buildErrorTutoringInput`, `PackedQuestion`) | Texto que a plataforma gera e o usuário cola no Claude com a skill; sem dado pessoal |
| desfecho da resposta | tutoring outcome (`TutoringOutcome`: `wrong`, `blank`, `correct_guess`, `correct_doubt`) | `tutoringOutcome` |
| candidata à tutoria | tutoring candidate (`selectTutoringCandidates`) | Questão com resposta qualificada nos últimos `TUTORING_WINDOW_DAYS` dias (Brasília), ainda sem tutoria importada |
| ponto exato (Certo/Errado) | exact point (`exact_point`) | O que torna o item certo ou errado |
| fonte confirmada / não confirmada | `confirmed` / `uncertain` (`certainty`) | Certeza de cada fonte; `source_unknown` quando a IA não indica fonte |
| citação | citation (`citation`) | Norma com versão e artigo; no cartão, igual à de uma fonte do item |
| sugestão de desatualizada | outdated suggestion (`outdated_suggestion`, `composeOutdatedSnippet`) | A skill só sugere; a marca continua sendo do dono, pelo arquivo da prova |
| skill de extração de provas | `exam-extractor` | Modos `conferir` e `classificar`; prepara o arquivo, não carrega (SPEC-016) |
| conferir manualmente | `needs_manual_check` | Bloqueia a carga da prova até ser resolvido |
| confiança da classificação | classification confidence (`topics[].confidence`: `high`, `medium`, `low`) | Diferente da confiança da resposta (`guess`, `doubt`, `certain`) |
| guarda de conteúdo | content guard (`comparePaperContent`, `bank:compare`) | Lista fechada de campos que cada modo pode mudar |

## Banco

### Tabelas e visões
| Antes | Depois |
|---|---|
| `bancas` | `exam_boards` |
| `rubricas` | `rubrics` |
| `concursos` | `exams` |
| `assuntos` | `topics` |
| `subtopicos` | `subtopics` |
| `incidencias` | `incidences` |
| `materiais` | `materials` |
| `provas` | `papers` |
| `questoes` | `questions` |
| `questao_assuntos` | `question_topics` |
| `configuracoes` | `settings` |
| (nova, SPEC-005) | `exam_weights` |
| (nova, SPEC-006) | `external_results` |
| (nova, SPEC-006) | `v_question_coverage` |
| `sessoes_estudo` | `study_sessions` |
| `itens_cronograma` | `schedule_items` |
| `simulados` | `mock_exams` |
| `simulado_questoes` | `mock_exam_questions` |
| `respostas` | `answers` |
| `cartoes` | `cards` |
| `revisoes` | `review_logs` |
| `temas_discursiva` | `essay_prompts` |
| `discursivas` | `essays` |
| `ia_solicitacoes` | `ai_requests` |
| `v_prioridade_assunto` | `v_topic_priority` |
| `v_desempenho_assunto` | `v_topic_performance` |

Políticas: `dono_<tabela>` → `owner_<table>` (tabelas pessoais e filhas); `autenticado_<tabela>` → `read_<table>` (tabelas de referência, só `select`; era `authenticated_<table>`, com escrita, até a SPEC-007). Índices e gatilhos seguem o nome novo da tabela.

### Enums
| Antes | Depois | Valores |
|---|---|---|
| `grupo_assunto` | `topic_category` | `especificos`→`specific`, `gerais`→`general` |
| `perfil_assunto` | `topic_profile` | `sistemas`→`systems`, `infra`, `comum`→`common` |
| `fase_estudo` | `study_phase` | `pre_edital`→`pre_notice`, `pos_edital`→`post_notice` |
| `formato_questao` | `question_format` | `multipla_escolha`→`multiple_choice`, `certo_errado`→`true_false` |
| `origem_conteudo` | `content_source` | `prova_real`→`past_paper`, `ia_manual`→`ai_manual`, `ia_api`→`ai_api`, `usuario`→`user`, `oficial`→`official` |
| `nivel_confianca` | `confidence_level` | `chute`→`guess`, `duvida`→`doubt`, `certeza`→`certain` |
| `tipo_material` | `material_type` | `resumo`→`summary`, `link`, `anotacao`→`note` |
| `tipo_cartao` | `card_type` | `questao`→`question`, `conceito`→`concept` |
| `tipo_sessao` | `session_type` | `ciclo`→`cycle`, `revisao`→`review`, `simulado`→`mock_exam`, `discursiva`→`essay` |
| `etapa_ciclo` | `cycle_stage` | `leitura`→`reading`, `questoes`→`questions`, `revisao`→`review` |
| `status_item` | `item_status` | `pendente`→`pending`, `concluido`→`done`, `pulado`→`skipped` |
| `tipo_discursiva` | `essay_type` | `redacao_tema_geral`→`general_essay`, `estudo_de_caso_tecnico`→`technical_case_study`, `questao_tecnica`→`technical_question`, `questoes_dissertativas_e_estudo_de_caso`→`technical_questions_and_case_study` |
| `modo_ia` | `ai_mode` | `desligado`→`off`, `manual`, `api` |
| `tipo_solicitacao_ia` | `ai_request_type` | `resumo`→`summary`, `questoes`→`questions`, `correcao_discursiva`→`essay_grading`, `classificacao`→`classification`, `cartoes`→`cards` |
| `status_solicitacao_ia` | `ai_request_status` | `aguardando_resposta`→`awaiting_response`, `importada`→`imported`, `descartada`→`discarded` |
| `preferencia_tema` | `theme_preference` | `sistema`→`system`, `claro`→`light`, `escuro`→`dark` |
| (novo, SPEC-006) | `agency_kind` | `court`, `other` |
| (novo, SPEC-006 § 10) | `answer_key_status` | `preliminary`, `final` |
| `tipo_solicitacao_ia` (valor novo, SPEC-006) | `ai_request_type` | `paper_extraction` |

### Colunas
Colunas com o mesmo nome em várias tabelas usam sempre a mesma tradução. `id`, `user_id`, `url`, `prompt`, `status` e as colunas FSRS (`due`, `stability`…) não mudam.

| Antes | Depois | | Antes | Depois |
|---|---|---|---|---|
| `nome` | `name` | | `tipo` | `type` |
| `ordem` | `sort_order` | | `grupo` | `category` |
| `perfil` | `profile` | | `fase` | `phase` |
| `valor` | `value` | | `ano` | `year` |
| `tribunal` | `court` | | `cargo` | `position` |
| `banca_id` | `exam_board_id` | | `concurso_id` | `exam_id` |
| `assunto_id` | `topic_id` | | `subtopico_id` | `subtopic_id` |
| `questao_id` | `question_id` | | `prova_id` | `paper_id` |
| `rubrica_id` | `rubric_id` | | `cartao_id` | `card_id` |
| `simulado_id` | `mock_exam_id` | | `sessao_id` | `session_id` |
| `tema_id` | `prompt_id` | | `formato_padrao` | `default_format` |
| `penalidade_erro` | `wrong_answer_penalty` | | `definicao` | `definition` |
| `duracao_min` | `duration_min` | | `objetiva` | `objective` |
| `discursiva` | `essay` | | `peso_alvo` | `target_weight` |
| `ativo` | `active` | | `titulo` | `title` |
| `conteudo_md` | `content_md` | | `origem` | `source` |
| `verificado` | `verified` | | `versao` | `version` |
| `orgao` | `agency` | | `fonte_url` | `source_url` |
| `numero` | `number` | | `formato` | `format` |
| `texto_base` | `base_text` | | `enunciado` | `statement` |
| `alternativas` | `options` | | `gabarito` | `answer_key` |
| `comentario_md` | `commentary_md` | | `anulada` | `annulled` |
| `hash_conteudo` | `content_hash` | | `concurso_alvo` | `target_exam_id` |
| `horas_por_dia` | `hours_per_day` (chaves `mon`…`sun`) | | `cota_infra_min_semana` | `infra_quota_min_per_week` |
| `novos_cartoes_por_dia` | `new_cards_per_day` | | `retencao_desejada` | `desired_retention` |
| `modo_ia` | `ai_mode` | | `tema` | `theme` |
| `etapa` | `stage` | | `minutos_planejados` | `planned_minutes` |
| `inicio` / `fim` | `started_at` / `ended_at` | | `data` | `date` |
| `minutos` | `minutes` | | `gerado_em` | `generated_at` |
| `limite_min` | `time_limit_min` | | `iniciado_em` / `finalizado_em` | `started_at` / `finished_at` |
| `resultado` | `result` | | `aprovado` | `passed` |
| `disciplina` | `subject` | | `resposta` | `answer` |
| `correta` | `correct` | | `confianca` | `confidence` |
| `tempo_seg` | `time_sec` | | `respondida_em` | `answered_at` |
| `frente` / `verso` | `front` / `back` | | `suspenso` | `suspended` |
| `revisado_em` | `reviewed_at` | | `textos_apoio` | `support_texts` |
| `padrao_resposta_md` | `model_answer_md` | | `texto` | `text` |
| `linhas` | `lines` | | `notas` | `scores` |
| `nota_total` | `total_score` | | `feedback_md` | `feedback_md` |
| `escrita_em` / `corrigida_em` | `written_at` / `graded_at` | | `modo` | `mode` |
| `referencia` | `reference` | | `resposta_bruta` | `raw_response` |
| `importada_em` | `imported_at` | | `prioridade` (visão) | `priority` |
| `respondidas` / `acertos_firmes` / `taxa_dominio` (visão) | `answered` / `firm_correct` / `mastery_rate` | | | |

### Chaves do JSON de origem (`data/catalog/`, `data/taxonomy/`) e das colunas jsonb
Chaves que já constam da tabela de colunas (`nome`, `tipo`, `grupo`, `perfil`, `fase`, `ano`, `tribunal`, `cargo`, `objetiva`, `discursiva`, `formato`, `alternativas`, `linhas`, `versao`, `gerado_em`→`generated_at`, `subtopicos`, `rubricas`) usam a mesma tradução. Valores de enum dentro do JSON (`grupo`, `perfil`, `fase`, `formato`, `tipo` da discursiva) usam os valores em inglês da tabela de enums. Continuam como estão, por serem dados: ids de concurso (`trt3`), de rubrica (`fumarc_redacao`), de critério (`AI`, `recorte`), as chaves da escala de incidência (`1`, `0.5`, `0`), os símbolos da fórmula Cebraspe (`NC`, `NE`, `TL`, `NC_max`) e as chaves de disciplina da distribuição (`portugues`, `informatica`, `legislacao`, `nocoes_direito`, `ingles`, `raciocinio_logico` e as da v0.2, como `direitos_humanos` e `legislacao_pjsc`), exceto `especificos`/`gerais`, que são o enum `topic_category` (`specific`/`general`).

| Antes | Depois | | Antes | Depois |
|---|---|---|---|---|
| `concursos` (lista) | `exams` | | `taxonomia` | `taxonomy` |
| `banca` (nome da banca) | `exam_board` | | `duracao_h` | `duration_h` |
| `escala_incidencia` | `incidence_scale` | | `pesos_alvo` | `target_weights` |
| `formula_prioridade` | `priority_formula` | | `observacoes` | `notes` |
| `distribuicao` | `distribution` | | `aprovacao` | `passing_rule` |
| `pesos` | `weights` | | `itens` | `items` |
| `pontuacao` (`acerto`, `erro`, `branco`) | `scoring` (`correct`, `wrong`, `blank`) | | `minimos` / `minimo` | `minimums` / `minimum` |
| `pontos` | `points` | | `rubrica` (dentro de `essay`) | `rubric` |
| `criterios` | `criteria` | | `faixas` (`ruim`, `regular`, `bom`, `muito_bom`) | `bands` (`poor`, `fair`, `good`, `very_good`) |
| `desconto_por_erro` | `deduction_per_error` | | `zera_se` | `zeroed_if` |
| `legenda` | `legend` | | `variante_tecnica` (`uso`) | `technical_variant` (`usage`) |
| `incidencia` (por assunto) | `incidence` | | `prioridade` (por assunto) | `priority` |
| `letra` / `texto` (itens de `questions.options`) | `letter` / `text` | | `subtopico_id` (em `ai_requests.reference`) | `subtopic_id` |
| `faixas_prioridade` (`descricao`, `peso_total`) | `priority_tiers` (`description`, `total_weight`) | | `edital` | `notice` |
| `pontuacao_maxima` | `max_score` | | `observacao` | `note` |
| `distribuicao_detalhada` | `detailed_distribution` | | `questoes` / `estudos_de_caso` (na discursiva) | `questions` / `case_studies` |
| `tema` (assunto cobrado na discursiva) | `subject` | | `titulos` (prova de títulos) | `credentials` |
| `linhas_por` / `por` (valor `questao`) | `lines_per` / `per` (valor `question`) | | `quantidade` | `quantity` |
| `aspectos_avaliados` | `assessed_aspects` | | `elimina_se` / `penaliza` | `eliminated_if` / `penalized_if` |
| `limite_linhas` | `line_limit` | | | |

## Código

| Português | Inglês |
|---|---|
| `src/compartilhado/` (`ui`, `supabase`, `utilitarios`) | `src/shared/` (`ui`, `supabase`, `utils`) |
| `src/modulos/<modulo>/` | `src/modules/<module>/` |
| camadas `dominio/`, `dados/`, `acoes/`, `componentes/` | `domain/`, `data/`, `actions/`, `components/` |
| módulos `autenticacao`, `configuracoes`, `questoes`, `revisao`, `cronograma`, `simulados`, `discursivas`, `materiais`, `ia` | `auth`, `settings`, `questions`, `review`, `schedule`, `mock-exams`, `essays`, `materials`, `ai` |
| rotas `/entrar` | `/login` |
| componentes `Botao`, `Campo`, `Aviso`, `Casca`, `Alternativa`, `MedidorDominio`, `Etiqueta` | `Button`, `Field`, `Notice`, `Shell`, `Option`, `MasteryMeter`, `Tag` |
| `FormularioEntrar`, `BotaoSair`, `AlternadorTema` | `LoginForm`, `LogoutButton`, `ThemeToggle` |
| cookie `gb-tema` | `gb-theme` |
| (novo, SPEC-005) cookie do aviso de pesos fechado | `gb-weights-notice` |
| `data-theme="claro"` / `"escuro"` | `data-theme="light"` / `"dark"` |

## Design system

| Tokens antes | Depois | | Antes | Depois |
|---|---|---|---|---|
| `papel`, `papel-2` | `paper`, `paper-2` | | `borda`, `borda-controle` | `border`, `control-border` |
| `grafite`, `grafite-suave` | `graphite`, `graphite-soft` | | `tinta`, `tinta-forte`, `tinta-clara` | `ink`, `ink-strong`, `ink-light` |
| `texto-sobre-tinta` | `on-ink` | | `grade`, `grade-clara` | `grid`, `grid-light` |
| `marca-texto`, `texto-sobre-marca` | `highlighter`, `on-highlighter` | | `acerto`, `acerto-fundo` | `correct`, `correct-bg` |
| `erro`, `erro-vivo`, `erro-fundo` | `error`, `error-vivid`, `error-bg` | | `espaco-N` | `space-N` |
| `raio-sm/md/lg`, `raio-bolha` | `radius-sm/md/lg`, `radius-bubble` | | `sombra-foco` | `focus-shadow` |
| famílias `display`, `texto`, `codigo` | `display`, `text`, `code` | | temas `claro`, `escuro` | `light`, `dark` |

| Classes antes | Depois |
|---|---|
| `gb-raiz` | `gb-root` |
| `gb-botao` (`--primario`, `--secundario`, `--texto`) | `gb-button` (`--primary`, `--secondary`, `--text`) |
| `gb-bolha` (`--marcada`, `--pequena`) | `gb-bubble` (`--filled`, `--small`) |
| `gb-alternativa` (`--correta`, `--errada`, `__texto`, `__status`) | `gb-option` (`--correct`, `--wrong`, `__text`, `__status`) |
| `gb-dominio` (`__bolhas`, `.cheia`) | `gb-mastery` (`__bubbles`, `.filled`) |
| `gb-etiqueta` (`--nova`, `--vencida`) | `gb-tag` (`--new`, `--overdue`) |
| `gb-campo` (`__rotulo`, `__entrada`, `__erro`) | `gb-field` (`__label`, `__input`, `__error`) |
| `gb-aviso` (`--erro`, `--sucesso`) | `gb-notice` (`--error`, `--success`) |
| `gb-casca` (`__pular`, `__cabecalho`, `__logo`, `__menu-botao`, `__menu`, `--aberto`, `__lista`, `__link`, `__acoes`, `__conteudo`) | `gb-shell` (`__skip`, `__rail`, `__timing-marks`, `__logo`, `__menu-button`, `__menu`, `__menu--open`, `__list`, `__link`, `__actions`, `__content`); o antigo `__cabecalho` virou `__rail` com a SPEC-004 (ADR-010) |
| `gb-segmentado` (`__opcao`), `gb-alternador-tema` | `gb-segmented` (`__option`), `gb-theme-toggle` |
| `gb-formulario`, `gb-entrar` (`__cartao`), `gb-pagina-erro` | `gb-form`, `gb-login` (`__panel`, `__promise`, `__sheet-rows`, `__row-number`, `__row-bubbles`, `__form`; o antigo `__cartao` deixou de existir com a SPEC-004), `gb-error-page` |
| `gb-logo--tema-claro`, `gb-logo--tema-escuro`, `gb-visualmente-oculto` | `gb-logo--light-theme`, `gb-logo--dark-theme`, `gb-visually-hidden` |
| `design/componentes.css` | `design/components.css` |

Termos novos da direção visual "Folha de prova" e do mapa do edital (SPEC-004 e ADR-010; não há nome anterior em português no código):

| Português | Inglês |
|---|---|
| régua (separador forte) | token `rule` |
| rótulo curto (caixa alta) | estilo `eyebrow`; classe `gb-eyebrow` (avulso). Substitui "sobretítulo", que deixou de existir (ADR-013) |
| cabeçalho de página | `gb-page-header` (`__title`, `__meta`) |
| barra lateral (itens com ícone, sem número) | `gb-shell__rail` |
| marcas de sincronismo | `gb-timing-marks` (base); `gb-shell__timing-marks` (posição na barra lateral) |
| textura de folha | `gb-sheet-texture` |
| painel de marca, promessa, linhas da folha (login) | `gb-login__panel`, `__promise`, `__sheet-rows`, `__row-number`, `__row-bubbles`, `__form` |
| bolha (cheia, meia, vazia) | `Bubble` (`fill`: `filled`, `half`, `empty`; `size`: `regular`, `small`); classes `gb-bubble--filled`, `gb-bubble--half`, `gb-bubble--small` |
| medidor de domínio | `MasteryMeter`; classes `gb-mastery`, `gb-mastery__bubbles` |
| etiqueta de fase | `Tag` (`variant`: `default`, `new`, `overdue`, `phase`); classe `gb-tag--phase` |
| aviso informativo | `Notice` com `kind="info"`; classe `gb-notice--info` |
| seção de página (Configurações) | `PageSection`; classes `gb-page-section`, `__header`, `__title`, `__description`, `__body`, `__block-title` |
| navegação secundária da barra lateral | `secondaryNavigation` (prop de `Shell`; classes `gb-shell__secondary`, `__secondary-link`) |
| estado vazio | `EmptyState`; classes `gb-empty-state`, `__title`, `__body` |
| grupo de filtros | `FilterGroup`; classes `gb-filter-group`, `gb-filter-group__label` (as opções reutilizam `gb-segmented`) |
| valor de prioridade | `PriorityValue`; classes `gb-priority`, `__bar`, `__fill` |
| matriz de incidência (estilos) | `gb-matrix-block`, `gb-matrix-legend`, `gb-matrix` (`__table`, `__caption`, `__corner`, `__exam`, `__weight`, `__topic`, `__cell`) |
| alternativa (componente, SPEC-006) | `Option` (`mode="review"`; `result`: `correct`, `wrong`); `gb-option__letter`, `gb-option--selected`, `--static` |
| campo de texto longo, botão de copiar, escolha de confiança | `TextareaField` (`gb-field__textarea`), `CopyButton` (`gb-copy-button`), `ConfidencePicker` (`gb-confidence`) |
| folha da questão, correção, filtros da prática, cobertura, lacunas, passos da importação (estilos) | `gb-question-sheet`, `gb-answer-feedback`, `gb-practice-filters`, `gb-coverage`, `gb-coverage-gaps`, `gb-import-steps` |
| diálogo de confirmação | `ConfirmDialog`; classes `gb-dialog`, `__title`, `__description`, `__actions` |
| notas da revisão, tela de revisão (estilos, SPEC-023) | `gb-rating` (`__button`, `__button--again`, `__interval`), `gb-review` (`__counts`, `__title`, `__tags`, `__back`, `__text`) |
| mapa do edital (estilos) | `gb-topic-map` (`__count`), `gb-topic-filters`, `gb-topic-list` (`__name`, `__count`, `__tags`), `gb-topic-detail__*`, `gb-subtopics`, `gb-contributions`, `gb-detail-mastery`, `gb-back-link` |

## Scripts e arquivos

| Antes | Depois |
|---|---|
| `public/brand/gabarita-logo-branco.svg`, `gabarita-simbolo(-branco).svg`, `gabarita-icone-app(-512).svg/png` | `gabarita-logo-white.svg`, `gabarita-symbol(-white).svg`, `gabarita-app-icon(-512).svg/png` |
| `scripts/gerar_seed.py` | `scripts/generate_seed.py` |
| `scripts/gerar-tokens-css.ts` | `scripts/generate-tokens-css.ts` |
| `scripts/criar-usuario-teste.ts` | `scripts/create-test-user.ts` |
| `data/seed/taxonomia_tribunais_ti_v0.1.json` | `data/seed/court_it_taxonomy_v0.1.json` |
| `supabase/migrations/20261116000000_schema_inicial.sql` | `20261116000000_initial_schema.sql` |
| `supabase/migrations/20261117000000_tema_configuracoes.sql` | `20261117000000_settings_theme.sql` |
| (novo, SPEC-016) | `bank:compare` (`scripts/question-bank/compare.ts`), `tools/question-bank/` |
| (novo, SPEC-006 § 10) npm | `bank:audit-outdated` (`scripts/audit-outdated.ts`) |
| npm `format:verificar`, `test:cobertura`, `db:iniciar`, `db:parar`, `e2e:usuario` | `format:check`, `test:coverage`, `db:start`, `db:stop`, `e2e:user` |
