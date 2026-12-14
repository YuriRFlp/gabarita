# SPEC-023 — Revisão espaçada (módulo 3): cartões dos erros e fila diária com FSRS

**Status:** concluida · **Criada:** 2026-12-14 · **Atualizada:** 2026-12-14
**Módulo:** `src/modules/review` (novo); alterações em `src/modules/questions` (criação do cartão ao responder, aviso na correção) e `src/modules/topics` (retenção média no domínio) · **ADRs relacionados:** ADR-003, ADR-007, ADR-014, ADR-021, ADR-024

## 1. Objetivo
Transformar os erros, chutes e dúvidas da prática em cartões e revisá-los numa fila diária agendada pelo FSRS, para o dono reter até o dia da prova o que errou (doc 01, módulo 3). A entrega fecha três pendências já delegadas ao módulo 3: o cartão automático (SPEC-006, decisão n), os cartões pendentes de prova com gabarito preliminar (SPEC-006, E2) e a retenção média do domínio (SPEC-004, P-4). O desenho deixa prontos os encaixes da SPEC-018 (cartões `concept`), da SPEC-019 (teto pela data da prova), da SPEC-021 (fila offline) e da SPEC-010 (planejador).

## 2. Regras de origem
| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| Quando nasce um cartão `question` (errada; certa com chute ou dúvida; nunca com certeza, desatualizada, anulada, preliminar ou resultado externo) | `docs/04-regras-de-estudo.md` § Criação automática de cartões | A regra fica em `review/domain/card-creation.ts`. Resposta em branco não está na tabela: pergunta Q4. Respostas de simulado entram pelo mesmo caminho quando o módulo 5 existir (doc 04 § Simulados), sem código a mais. |
| No máximo um cartão por questão por usuário | doc 03 § `cards`; índice `uq_cards_question` | Reforçado por restrição única gravável pelo PostgREST (§ 5.3). |
| Módulo 3 cria **uma vez** os cartões das respostas já gravadas, sem duplicar | SPEC-006, decisão n (§ 8) e CA-33 | Já decidido pelo dono em 2026-11-20. Implementado pela reconciliação idempotente (§ 5.2). Q1 só confirma. |
| Preliminar não gera cartão; quando a prova passar a definitiva, o módulo 3 cria os pendentes | doc 04 § Questões desatualizadas e gabarito preliminar; SPEC-006 E2 | A troca de estado é feita pelo dono do banco (carga, SPEC-022 fase 2, ou SQL). Quem cria os pendentes é a mesma reconciliação, ao abrir `/review`: não depende de quem nem de como a prova virou definitiva. |
| Cartão de questão desatualizada sai da fila por regra (suspensão derivada), sem gravar `suspended` | doc 04 § Questões desatualizadas; SPEC-006 E3 (b) | `isCardReviewable` no domínio. Anulada com cartão existente não está escrita: pergunta Q2. |
| Limite de cartões novos por dia [20] vale para a fila, não para a criação | doc 04 § Criação automática de cartões; `settings.new_cards_per_day` | "Novo introduzido hoje" = linha de `review_logs` do dia (Brasília) com `state = 0`, isto é, o estado **antes** da avaliação, como grava o `ReviewLog` da `ts-fsrs`. |
| `ts-fsrs`, retenção desejada [0,90], notas 1 Errei, 2 Difícil, 3 Bom, 4 Fácil; cada revisão atualiza `cards` e grava `review_logs` | doc 04 § Revisão (FSRS); ADR-003 | `request_retention` = `settings.desired_retention`. A `ts-fsrs` entra como dependência com versão exata (o `package.json` fixa versões). |
| Revisões vencidas = cartões com `due` até agora | doc 04 § Sessão diária | **Divergência** com a SPEC-010 ("até o fim do dia local") e com a forma como a `ts-fsrs` grava `due` (hora exata). Proposta e pergunta Q5. |
| Teto de 40% do dia para revisões | doc 04 § Sessão diária | É regra da sessão do módulo 4 (SPEC-010). Sem o módulo 4, o que fazer: pergunta Q3. |
| Domínio = 0,5 × acerto firme + 0,5 × retenção média; com cartões, vale a fórmula mesmo com retenção 0 | doc 04 § Domínio; SPEC-004 P-3 e P-4 | Retenção média passa a ser calculada (`averageRetentionByTopic`). Cartão `question` conta para cada assunto da questão (`question_topics`); `concept`, para o assunto do subtópico. Cartão nunca revisado: pergunta Q7. |
| Dias do calendário em `America/Sao_Paulo` | doc 04 § Volume; SPEC-006; SPEC-019 CA-1 | Reaproveita `calendarDate` e `calendarDayStart` de `@/modules/questions/domain`. |
| Escrita atômica em várias linhas por função `security invoker` que só escreve | ADR-021 | Avaliar = atualizar `cards` e inserir `review_logs`: função `apply_review_events`, a mesma que a SPEC-021 previu, criada aqui e reaproveitada pelo offline. |
| Referência e conteúdo só leitura; RLS de dono em `cards`, filha em `review_logs` | ADR-014 § A.2; SPEC-007 | Nenhuma escrita em `questions` ou `papers`. Nenhuma tabela nova. Visão nova com `security_invoker`. |
| Teto pela data da prova | SPEC-019 (aprovada, não implementada) | **Fica para a entrega seguinte** (§ 3 e § 7). Ponto de encaixe: `scheduleReview` e `rateCard`. |
| Fila offline reusa domínio e tela | SPEC-021; ADR-024 | Domínio da fila e do agendamento sem dependência de servidor; componentes da tela recebem dados prontos. |

## 3. Escopo
**Dentro:**
- **Criação do cartão ao responder.** `answerQuestion` (prática) grava a resposta e, se o domínio decidir, cria o cartão `question` (inserção idempotente). Falha na criação não desfaz a resposta: a reconciliação cria depois.
- **Reconciliação de cartões pendentes** (`syncPendingCards`), idempotente, ao abrir `/review`: cria os cartões das respostas já gravadas (decisão n), os das provas que passaram a definitivas (E2) e os de questões que deixaram de ser desatualizadas.
- **Aviso na correção da prática:** "Cartão criado para revisão", "Esta questão já tem cartão na revisão" ou "O cartão desta questão será criado quando o gabarito for definitivo".
- **Fila diária em `/review`** com cartões `question` e `concept` (os `concept` chegam pela SPEC-018; aqui a fila já os mostra), contadores, limite de novos por dia, ordem, suspensão derivada (desatualizada e, conforme Q2, anulada), "Mostrar resposta" e as quatro notas com o próximo intervalo de cada uma.
- **Agendamento com `ts-fsrs`** no domínio (`scheduleReview`), com `now` injetado, `request_retention` do usuário, *fuzz* ligado e passos curtos de aprendizagem conforme Q6.
- **Gravação atômica e idempotente** da avaliação por `apply_review_events` (evento com `id` gerado ao mostrar o cartão; recusa de avaliação sobre estado já mudado).
- **Retenção média por assunto** no mapa do edital e no detalhe do assunto (SPEC-004 P-4), conforme Q7 e Q8.
- Item "Revisão" na barra lateral.
- Migração: restrição única `(user_id, question_id)` em `cards`, visão `v_question_card_candidates`, função `apply_review_events`, índice `answers (user_id, question_id)`.
- Dependência `ts-fsrs` (gratuita, prevista no doc 02).

**Fora (fica para depois):**
- **Teto de intervalo pela data da prova (SPEC-019).** Entra na entrega seguinte, depois de resolvida a divergência SPEC-019 × SPEC-010 (Q10). Justificativa na § 7.
- Teto de 40% do tempo do dia e registro em `study_sessions` (módulo 4, SPEC-010).
- Fila offline, manifesto e sincronização (SPEC-021), que reaproveita o domínio, a tela e `apply_review_events` daqui.
- Gerar cartões `concept` (SPEC-018 pelo tutor; resumo pela SPEC-012).
- Criar, editar, excluir ou suspender cartão à mão; desfazer a última nota (Q11).
- Seção de Configurações para retenção desejada e novos por dia (Q12); valem os padrões da tabela (0,90 e 20).
- Atalhos de uma tecla (Espaço, 1 a 4): a WCAG 2.1.4 exige que possam ser desligados; a tela é toda operável por Tab e Enter.
- Otimização dos parâmetros do FSRS pelo histórico (ADR-003, futuro).
- Resumo da fila na página inicial.

## 4. Critérios de aceite
Instante de referência nos exemplos: **`now` = 2026-12-15 12h00 UTC (09h00 em Brasília)**. O dia de hoje em Brasília vai de 2026-12-15 03h00 UTC a 2026-12-16 02h59:59 UTC.

### 4.1 Criação de cartões
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `decideQuestionCard` com questão válida (não anulada, não desatualizada, prova definitiva ou sem prova) e sem cartão: resposta errada → cria; certa com `guess` → cria; certa com `doubt` → cria; certa com `certain` → não cria (`no_trigger`); várias respostas, uma delas errada e as demais certas com certeza → cria; resposta em branco → conforme Q4 (recomendação: cria). | unitário |
| CA-2 | `decideQuestionCard` com resposta errada: questão anulada → `annulled`; desatualizada → `outdated`; prova com gabarito preliminar → `preliminary_key`; questão já com cartão → `card_exists`. Anulada e desatualizada ao mesmo tempo → `annulled`. | unitário |
| CA-3 | Dado uma questão de prova definitiva, quando o usuário a erra na prática, então existe **um** cartão com `type = 'question'`, `question_id` da questão, `source` igual ao `source` da questão, `state = 0`, `reps = 0` e `user_id` do usuário. Errar de novo, ou responder com dúvida depois, não cria outro cartão nem dá erro. | integração |
| CA-4 | Dado que a inserção do cartão falha (cliente falso devolvendo erro), quando o usuário responde errado, então a resposta fica gravada, a correção aparece normalmente e o erro é registrado no log do servidor; ao abrir `/review` depois, a reconciliação cria o cartão. | integração |
| CA-5 | Dado uma questão de prova com gabarito preliminar, quando o usuário a erra, então nenhum cartão é criado e a correção mostra "O cartão desta questão será criado quando o gabarito for definitivo." Quando o dono do banco muda a prova para `final` (fábrica, como `postgres`) e o usuário abre `/review`, então o cartão é criado e aparece como novo na fila. | integração · E2E (jornada 2) |
| CA-6 | Reconciliação (decisão n): dado um usuário com respostas anteriores à entrega a 9 questões sem cartão (3 erradas, 1 certa com chute, 1 certa com dúvida, 2 certas com certeza, 1 errada de questão desatualizada, 1 errada de prova preliminar), quando abre `/review`, então são criados exatamente 5 cartões; abrir de novo não cria nenhum. Desmarcar a desatualizada (fábrica) e abrir de novo cria o 6º. | integração |
| CA-7 | `planPendingCards` devolve os cartões a criar em ordem estável (`last_answered_at` crescente, desempate por `question_id`), para que os novos entrem na fila na ordem em que os erros aconteceram. Lista vazia → nada a gravar e nenhuma escrita. | unitário · integração |
| CA-8 | Correção da prática: errar mostra `Notice` informativo "Cartão criado para revisão" com link para `/review`; errar questão que já tinha cartão mostra "Esta questão já tem cartão na revisão"; acertar com certeza não mostra aviso de cartão. Texto, não só cor. | componente · E2E (jornada 2) |

### 4.2 Fila do dia
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-9 | `isCardReviewable`: cartão com `suspended = true` → não; cartão `question` de questão desatualizada → não; de questão anulada → conforme Q2 (recomendação: não); `concept` sem suspensão → sim. Desmarcar a desatualizada devolve o cartão à fila com o estado FSRS intacto. | unitário · integração |
| CA-10 | Vencimento (proposta de Q5): cartão em revisão (`state = 2`) entra se o dia de `due` em Brasília for hoje ou antes: `due` = 2026-12-16 02h59 UTC (15/12 às 23h59 em Brasília) entra; `due` = 2026-12-16 03h00 UTC (16/12 às 00h00) não entra. Cartão em aprendizado ou reaprendizado (`state` 1 ou 3) entra só com `due ≤ now`: `due = now` entra; `due = now + 1 s` não entra (salvo CA-13). | unitário |
| CA-11 | Novos por dia: com `new_cards_per_day = 20`, 30 cartões novos e 5 logs de hoje com `state = 0`, a fila oferece 15 novos e informa "15 novos aguardam os próximos dias". Log com `state = 0` às 2026-12-15 02h59 UTC (14/12 às 23h59 em Brasília) não conta para hoje; às 03h00 UTC, conta. Com limite 0, nenhum novo. Log de cartão em revisão (`state = 2`) não conta. | unitário |
| CA-12 | Ordem: primeiro aprendizado e reaprendizado vencidos (`due` crescente), depois revisões (`due` crescente), depois novos (`created_at` crescente); desempate sempre por `id`. Mesma entrada → mesma ordem. | unitário |
| CA-13 | Aprender adiante (proposta de Q6): quando não há mais nada na fila, o cartão em aprendizado com `due` até `now + 20 min` aparece; com `due = now + 21 min`, não aparece e a fila informa "1 cartão volta às 09h21". O limite de 20 minutos é parâmetro com padrão. | unitário |
| CA-14 | Resumo da fila: contagens de aprendizado, revisão e novos de hoje; novos aguardando; próximo vencimento (dia, ou hora quando é aprendizado de hoje); `hasCards` falso quando o usuário não tem nenhum cartão revisável. Cartão em revisão com dia de `due` anterior a hoje é marcado atrasado. | unitário |

### 4.3 Agendamento e gravação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | `scheduleReview` com `now` fixo e retenção 0,90 devolve, para cada nota de 1 a 4 num cartão novo e num cartão em revisão, exatamente o estado e o log que a `ts-fsrs` devolve com os mesmos parâmetros (mesmos `due`, `stability`, `difficulty`, `state`, `reps`, `lapses`, `learning_steps`); o log traz o estado **anterior** (`state = 0` para o novo). "Errei" num cartão em revisão soma 1 em `lapses` e o leva a `state = 3`. Mesma entrada → mesma saída, com *fuzz* ligado. | unitário (com `ts-fsrs`) |
| CA-16 | Com retenção desejada 0,80, o intervalo de "Bom" num cartão em revisão é maior que com 0,90 (mesmo cartão, mesmo `now`). | unitário (com `ts-fsrs`) |
| CA-17 | `previewIntervals` dá o rótulo de cada botão em português a partir de `due − now`: menos de 1 hora em minutos ("10 min"); menos de 1 dia em horas ("5 h"); até 30 dias em dias ("1 dia", "3 dias"); acima disso em meses com uma casa ("1,5 mês", "4 meses"); acima de 365 dias em anos ("1,2 ano"). | unitário |
| CA-18 | `rateCardSchema` rejeita `rating` fora de 1 a 4 ou não inteiro, `cardId` ou `eventId` que não são uuid, `expectedLastReview` que não é data ISO nem vazio, e campo extra; a ação devolve "Não foi possível registrar a nota. Recarregue a página." e nada é gravado. | unitário |
| CA-19 | Avaliar: dado um cartão vencido, quando o usuário escolhe "Bom", então `cards` fica com o estado calculado no servidor, `review_logs` ganha **uma** linha com `id = eventId`, `rating = 3` e `reviewed_at` = instante da ação, e a página mostra o próximo cartão. | integração · E2E (jornada 3) |
| CA-20 | Idempotência: enviar duas vezes o mesmo formulário (mesmo `eventId`) grava um único log e não muda o cartão na segunda; a resposta da função é `already_applied` e o usuário vê o próximo cartão, sem erro. | integração · pgTAP |
| CA-21 | Conflito: dado o cartão mostrado com `last_review` = T, quando outra aba o avalia antes (agora `last_review` = T2) e esta aba envia a nota, então nada é gravado (`stale`) e a página mostra "Este cartão já foi avaliado em outra aba ou aparelho." com o próximo cartão. | integração · pgTAP |
| CA-22 | Cartão de outro usuário ou inexistente → "Cartão não encontrado." sem escrita (`not_found`; a RLS o esconde). Cartão que saiu da fila entre mostrar e avaliar (questão marcada desatualizada) → "Este cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada." sem escrita. | integração |
| CA-23 | `apply_review_events`: `execute` só para `authenticated` (não `public` nem `anon`); `security invoker`; `search_path` fixo; com dois eventos em que o segundo viola um `check` (ex.: `rating = 5`), nada do primeiro fica gravado; evento de cartão alheio → `not_found`; `id` já existente → `already_applied`; `expected_last_review` diferente do gravado → `stale`; entrada que não é lista não vazia → `22023`. | pgTAP |

### 4.4 Retenção média e domínio
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-24 | `averageRetentionByTopic`: cartão `question` cuja questão tem os assuntos X e Y conta nos dois; `concept` conta no assunto do subtópico; cartão novo (nunca revisado) não entra (proposta de Q7); suspenso e suspenso derivado não entram; assunto sem cartão revisado → ausente do mapa (vira `null`); valor de cada cartão igual a `get_retrievability` da `ts-fsrs` no mesmo `now`. | unitário (com `ts-fsrs`) |
| CA-25 | Mapa e detalhe do assunto: com respostas e cartões revisados, domínio = 0,5 × acerto firme + 0,5 × retenção média, e o detalhe mostra "Retenção média: 87%" no lugar de "ainda não calculada"; sem cartão revisado, continua o texto atual da SPEC-004 (CA-26 de lá). | unitário · componente · E2E (jornada 8) |

### 4.5 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-26 | `cards` tem a restrição única `cards_user_id_question_id_key (user_id, question_id)`; o índice parcial `uq_cards_question` deixou de existir; inserir o mesmo par falha com `23505`; dois usuários com cartão da mesma questão e vários cartões `concept` (`question_id` nulo) do mesmo usuário são aceitos. `insert … on conflict (user_id, question_id) do nothing` funciona (é o que o `upsert` do PostgREST gera). | pgTAP · integração |
| CA-27 | `v_question_card_candidates`: uma linha por (usuário, questão) respondida **sem** cartão, com as contagens de erradas, em branco, certas com chute, com dúvida e com certeza, `last_answered_at`, `annulled`, `outdated`, `answer_key_status` (nulo sem prova) e `source`; questão com cartão some da visão; usuário B não vê linhas de A; anônimo não vê nada; `security_invoker = true`. | pgTAP |
| CA-28 | Teste de catálogo e isolamento continuam verdes (nenhuma tabela nova; a lista de visões com `security_invoker` passa a ter 4). | pgTAP |

### 4.6 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-29 | `/review` com cartão `question`: frente com cabeçalho (banca, órgão, ano), texto-base quando houver, enunciado e alternativas só para leitura, e o botão "Mostrar resposta". Depois de mostrar: gabarito destacado com ícone e texto ("Gabarito: B" / "Gabarito: Certo"), comentário quando houver, "Sua última resposta: D, errada, com dúvida, em 12/12/2026" e os quatro botões "Errei", "Difícil", "Bom" e "Fácil", cada um com o próximo intervalo ("Bom · 3 dias"). Cartão `concept`: frente; depois, o verso e os mesmos botões. Funciona sem JavaScript. | componente · E2E (jornada 3) |
| CA-30 | Cabeçalho da fila: "Aprendendo N · Para revisar N · Novos N" e, no cartão, a etiqueta "Novo" (`Tag` `new`) ou "Atrasado" (`Tag` `overdue`) quando couber, com texto. | componente |
| CA-31 | Estados: (a) sem nenhum cartão: "Você ainda não tem cartões. Eles nascem dos erros, chutes e dúvidas da prática." com link para a prática; (b) fila concluída: "Revisão de hoje concluída." com o próximo vencimento e, se houver, "N novos aguardam os próximos dias"; (c) só aprendizado fora da janela: "1 cartão volta às 09h21" com o link "Atualizar"; (d) erro de leitura: `Notice` de erro "Não foi possível carregar a revisão." com "Tentar de novo"; (e) falha só na reconciliação: a fila abre normalmente, sem aviso, e o erro vai para o log do servidor. Resultado da avaliação em `role="status"`; erros em `role="alert"`. | componente |
| CA-32 | Barra lateral com o item "Revisão" (ícone e texto) entre "Questões" e "Configurações"; página com um único `h1` "Revisão"; operável só por teclado (Tab até "Mostrar resposta", Enter, Tab até a nota, Enter); foco vai para o início do verso ao mostrar a resposta; axe sem violações sérias nos dois temas; 360 px sem rolagem lateral, botões de nota em grade 2 × 2 com alvos de 44 px. | E2E (jornada 3) |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/review/domain/card-types.ts` | Criar | Tipos do cartão, estado FSRS, nota, item da fila; inclui `ConceptCardDraft` (encaixe da SPEC-018) |
| domain | `src/modules/review/domain/card-creation.ts` (+ teste) | Criar | `decideQuestionCard`, `planPendingCards` (CA-1, CA-2, CA-7) |
| domain | `src/modules/review/domain/queue.ts` (+ teste) | Criar | `isCardReviewable`, `countNewIntroducedToday`, `buildReviewQueue` (CA-9 a CA-14) |
| domain | `src/modules/review/domain/scheduling.ts` (+ teste) | Criar | `scheduleReview`, `previewIntervals`, `formatInterval`, conversão entre as colunas e o `Card`/`ReviewLog` da `ts-fsrs` (CA-15 a CA-17). Único arquivo que monta o agendador |
| domain | `src/modules/review/domain/retention.ts` (+ teste) | Criar | `averageRetentionByTopic` (CA-24) |
| domain | `src/modules/review/domain/index.ts` | Criar | Reexporta só funções e tipos puros (usado por `topics/domain` e, depois, pela SPEC-021 no cliente) |
| data | `src/modules/review/data/review-repository.ts` (+ `.int.test.ts`) | Criar | `readReviewableCards`, `readTodayNewLogs`, `readFsrsSettings`, `readCardContent`, `readCardCandidates`, `insertQuestionCards`, `applyReviewEvents` (`rpc`), `readRetentionCards` |
| actions | `src/modules/review/actions/rate-card-schema.ts` (+ teste), `review-query-schema.ts` (+ teste) | Criar | Zod do formulário de nota e dos parâmetros de `/review` |
| actions | `src/modules/review/actions/sync-pending-cards.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor sem `'use server'`: lê candidatas, decide no domínio, grava (CA-4 a CA-6) |
| actions | `src/modules/review/actions/create-card-for-answer.ts` (+ `.int.test.ts`) | Criar | Sem `'use server'`; chamado por `answerQuestion` pelo `index.ts` (CA-3) |
| actions | `src/modules/review/actions/get-review.ts` (+ `.int.test.ts`) | Criar | Leitor de `/review`: reconcilia, monta a fila, carrega o cartão atual e as prévias de intervalo |
| actions | `src/modules/review/actions/rate-card.ts` (+ `.int.test.ts`) | Criar | `'use server'`: valida, recalcula com `ts-fsrs` a partir do estado gravado, grava por `apply_review_events` (CA-18 a CA-22) |
| actions | `src/modules/review/actions/get-retention-by-topic.ts` (+ `.int.test.ts`) | Criar | Leitor para `topics` (CA-25) |
| actions | `src/modules/review/actions/get-question-card-status.ts` | Criar | Estado do cartão para o aviso da correção (CA-5, CA-8) |
| components | `src/modules/review/components/ReviewView.tsx`, `ReviewCard.tsx`, `ReviewRatingForm.tsx`, `ReviewQueueSummary.tsx`, `ReviewEmptyState.tsx` (+ testes) | Criar | Tela (CA-29 a CA-31). Recebem dados prontos, sem leitura, para a SPEC-021 reusar com o retrato offline |
| módulo | `src/modules/review/index.ts` | Criar | API pública (§ 5.2) |
| questions | `actions/answer-question.ts` | Alterar | Depois de `insertAnswer`, chama `createCardForAnswer`; o comentário "no card (module 3)" sai |
| questions | `actions/get-practice.ts`, `components/AnswerFeedback.tsx` (+ testes) | Alterar | Aviso de cartão na correção (CA-5, CA-8) |
| questions | `index.ts` | Alterar | Passa a exportar `QuestionSheet` e `CommentaryMarkdown` (o calendário e os tipos `ContentSource` e `AnswerKeyStatus` já saem por `@/modules/questions/domain`) |
| topics | `actions/get-topic-map.ts`, `domain/topic-map.ts`, `components/TopicDetailView.tsx` (+ testes) | Alterar | Recebe o mapa de retenção e o passa a `computeMastery` (remove o comentário "not computed until module 3") |
| app | `src/app/(app)/review/page.tsx`, `src/app/(app)/navigation.tsx` | Criar/Alterar | Página fina; item "Revisão" |
| design | `design/components.css` (classe `gb-rating`) | Alterar | Grupo de botões de nota antes do código (doc 05) |
| banco | `supabase/migrations/<timestamp>_review_queue.sql`, `supabase/tests/review.test.sql`; `supabase/tests/rls.test.sql` | Criar/Alterar | § 5.3 (CA-23, CA-26 a CA-28) |
| deps | `package.json` | Alterar | `ts-fsrs` com versão exata |
| testes | `tests/factories/cards.ts`; `tests/e2e/journey-03-review.spec.ts`, `tests/e2e/pages/ReviewPage.ts`; `journey-02-practice.spec.ts`, `journey-08-topic-map.spec.ts` | Criar/Alterar | § 6 |

Dependências entre módulos: `questions/actions` → `review` (`index.ts`); `topics/actions` → `review` (`index.ts`); `review/domain` → `@/modules/questions/domain` (calendário e tipos). `review` não importa o `index.ts` de `questions` fora de `components/`, então não há ciclo entre as camadas `actions/` em si. Há ciclo entre os dois `index.ts`: `questions/index.ts` → `questions/actions` → `review/index.ts` → `review/components` → `questions/index.ts`. Ele é seguro porque os valores importados só são usados em tempo de execução das funções, nunca na avaliação do módulo (testes e build passam); código novo nos dois módulos não pode usar uma importação do outro no nível do módulo.

### 5.2 Contratos

```ts
// review/domain/card-types.ts
export type CardType = 'question' | 'concept';
export type FsrsState = 0 | 1 | 2 | 3; // New, Learning, Review, Relearning (cards.state)
export type Rating = 1 | 2 | 3 | 4;   // Errei, Difícil, Bom, Fácil
export type FsrsCardState = {
  due: Date; stability: number; difficulty: number; elapsedDays: number; scheduledDays: number;
  learningSteps: number; reps: number; lapses: number; state: FsrsState; lastReview: Date | null;
};
export type ReviewLogEntry = {
  rating: Rating; state: FsrsState; due: Date; stability: number; difficulty: number;
  elapsedDays: number; lastElapsedDays: number; scheduledDays: number; learningSteps: number;
  reviewedAt: Date;
};
export type StoredCard = {
  id: string; type: CardType; questionId: string | null; subtopicId: string | null;
  suspended: boolean; createdAt: Date; fsrs: FsrsCardState;
  /** null for concept cards. */
  question: { annulled: boolean; outdated: boolean } | null;
};
export type ConceptCardDraft = { subtopicId: string; front: string; back: string; source: ContentSource };

// review/domain/card-creation.ts
export type QuestionCardFacts = {
  questionId: string; source: ContentSource; annulled: boolean; outdated: boolean;
  /** null when the question has no paper. */
  answerKeyStatus: AnswerKeyStatus | null;
  hasCard: boolean; lastAnsweredAt: Date;
  wrongCount: number; blankCount: number;
  correctGuessCount: number; correctDoubtCount: number; correctCertainCount: number;
};
export type CardDecision =
  | { create: true }
  | { create: false; reason: 'no_trigger' | 'annulled' | 'outdated' | 'preliminary_key' | 'card_exists' };
export function decideQuestionCard(facts: QuestionCardFacts): CardDecision;
export type NewQuestionCard = { questionId: string; source: ContentSource };
/** Stable order: lastAnsweredAt ascending, then questionId. */
export function planPendingCards(candidates: ReadonlyArray<QuestionCardFacts>): ReadonlyArray<NewQuestionCard>;

// review/domain/queue.ts
export const LEARN_AHEAD_MINUTES = 20;
export function isCardReviewable(card: StoredCard): boolean;
/** Logs whose pre-review state is New on the current America/Sao_Paulo day. */
export function countNewIntroducedToday(
  logs: ReadonlyArray<{ state: FsrsState; reviewedAt: Date }>, now: Date,
): number;
export type QueueItem = { cardId: string; kind: 'learning' | 'review' | 'new'; overdue: boolean };
export type ReviewQueue = {
  items: ReadonlyArray<QueueItem>;
  counts: { learning: number; review: number; new: number };
  newWaiting: number;
  /** Next learning due today, or the first calendar day with a review due. */
  next: { kind: 'learning'; at: Date } | { kind: 'day'; date: string } | null;
  hasCards: boolean;
};
export function buildReviewQueue(input: {
  cards: ReadonlyArray<StoredCard>; newIntroducedToday: number; newCardsPerDay: number;
  now: Date; learnAheadMinutes?: number;
}): ReviewQueue;

// review/domain/scheduling.ts
export type FsrsSettings = { desiredRetention: number };
export type ScheduledReview = { card: FsrsCardState; log: ReviewLogEntry };
export function scheduleReview(
  cardId: string, card: FsrsCardState, rating: Rating, now: Date, settings: FsrsSettings,
): ScheduledReview;
export function previewIntervals(
  cardId: string, card: FsrsCardState, now: Date, settings: FsrsSettings,
): Record<Rating, { due: Date; label: string }>;
export function formatInterval(from: Date, to: Date): string;

// review/domain/retention.ts
export type RetentionCard = Pick<StoredCard, 'suspended' | 'question' | 'fsrs'> & {
  topicIds: ReadonlyArray<string>;
};
/** Mean retrievability per topic; topics without a reviewed, reviewable card are absent. */
export function averageRetentionByTopic(
  cards: ReadonlyArray<RetentionCard>, now: Date,
): ReadonlyMap<string, number>;
```

Parâmetros da `ts-fsrs` montados só em `scheduling.ts`: `request_retention` do usuário, `enable_fuzz: true` com a semente `GenSeedStrategyWithCardId` (id do cartão + `reps`). A semente padrão da `ts-fsrs` 5.4.2 usa o instante da revisão, e o intervalo gravado sairia diferente do mostrado no botão (CA-29). Com o id, a prévia e a gravação coincidem enquanto o número de dias decorridos for o mesmo (a biblioteca conta os dias em UTC: a exceção é uma nota dada depois da virada de um cartão mostrado antes dela, às 21h em Brasília), `enable_short_term` conforme Q6 (padrão da biblioteca: passos de 1 e 10 min, reaprendizado de 10 min), `maximum_interval` no padrão da biblioteca até a SPEC-019. **Encaixe da SPEC-019:** ela acrescenta a `FsrsSettings` o teto (`maximum_interval`, nunca 0, porque a biblioteca troca 0 por 36.500) e passa o `due` por `capDueBeforeExam` dentro de `scheduleReview`; nenhuma outra função muda.

```ts
// review/actions/rate-card-schema.ts
export const rateCardSchema = z.strictObject({
  cardId: z.uuid(),
  eventId: z.uuid(),
  rating: z.coerce.number().int().min(1).max(4),
  /** '' when the card was never reviewed. */
  expectedLastReview: z.union([z.literal(''), z.iso.datetime({ offset: true })]),
});

// review/actions/review-query-schema.ts
export const reviewQuerySchema = z.object({
  card: z.uuid().optional(),
  reveal: z.literal('1').optional(),
});

// review/data/review-repository.ts (rpc)
export type ReviewEventRow = {
  id: string; cardId: string; expectedLastReview: Date | null;
  card: FsrsCardState; log: ReviewLogEntry;
};
export type ReviewEventStatus = 'applied' | 'already_applied' | 'stale' | 'not_found';
export function applyReviewEvents(
  client: DbClient, events: ReadonlyArray<ReviewEventRow>,
): Promise<LoadResult<ReadonlyArray<{ id: string; status: ReviewEventStatus }>>>;
```

**Fluxo de `rateCard`:** valida com Zod → `requireUser` → lê o cartão (com a questão) e as configurações → `isCardReviewable` → `scheduleReview(cartão gravado, nota, now)` → `applyReviewEvents([evento])` → `applied`/`already_applied`: `revalidatePath('/topics', 'layout')` e `redirect('/review')`; `stale`, `not_found` ou não revisável: `formError` com a mensagem do CA-21 ou CA-22. O `eventId` é gerado no servidor (`crypto.randomUUID()`) ao renderizar o verso e vai num campo oculto; repetir o envio repete o `id` (CA-20). A aleatoriedade fica em `actions/`, fora do domínio.

**Fluxo de `getReview`:** `syncPendingCards` (falha só registra no log, CA-31 e) → lê cartões revisáveis, logs de hoje e configurações → `buildReviewQueue` → cartão atual = `?card=` se ainda estiver na fila, senão o primeiro item → conteúdo do cartão e, com `?reveal=1`, verso, última resposta e `previewIntervals`. A escrita durante a leitura da página é idempotente e só acontece quando há pendente; mesma escolha da SPEC-010 (`ensurePlan`).

**`index.ts` do módulo exporta:** leitores `getReview`, `getRetentionByTopic`, `getQuestionCardStatus`, `createCardForAnswer`; ação `rateCard`; componente `ReviewView`; tipos `ReviewQueue`, `QueueItem`, `Rating`, `CardType`, `ConceptCardDraft`. O `domain/index.ts` exporta as funções e tipos da § 5.2.

### 5.3 Banco
Migração `supabase/migrations/<timestamp>_review_queue.sql` (aditiva; compatível com o código em produção):

```sql
-- Review queue (SPEC-023): upsertable one-card-per-question key, card candidates view and the atomic review write.

-- A plain unique constraint behaves like the partial index (NULL question_id never conflicts) and,
-- unlike it, is usable by PostgREST upsert, which cannot send the partial index predicate.
alter table cards add constraint cards_user_id_question_id_key unique (user_id, question_id);
drop index uq_cards_question;

create index idx_answers_user_question on answers (user_id, question_id);

create view v_question_card_candidates with (security_invoker = true) as
select a.user_id, a.question_id,
       count(*) filter (where a.correct is false)                              as wrong_count,
       count(*) filter (where a.correct is null)                               as blank_count,
       count(*) filter (where a.correct and a.confidence = 'guess')            as correct_guess_count,
       count(*) filter (where a.correct and a.confidence = 'doubt')            as correct_doubt_count,
       count(*) filter (where a.correct and a.confidence = 'certain')          as correct_certain_count,
       max(a.answered_at)                                                      as last_answered_at,
       q.annulled, q.outdated_at is not null as outdated, p.answer_key_status, q.source
from answers a
join questions q on q.id = a.question_id
left join papers p on p.id = q.paper_id
where not exists (select 1 from cards c where c.user_id = a.user_id and c.question_id = a.question_id)
group by a.user_id, a.question_id, q.annulled, q.outdated_at, p.answer_key_status, q.source;
```

A visão só agrupa fatos; quem decide se nasce cartão é `decideQuestionCard` (mesma divisão de `v_question_coverage`). Ela cobre também respostas de simulado, quando o módulo 5 existir.

**Função `apply_review_events(p_events jsonb) returns table (event_id uuid, status text)`** (ADR-021): `security invoker`, `search_path` fixo, `execute` revogado de `public` e `anon`, concedido a `authenticated`. Recebe uma lista não vazia de `{id, card_id, expected_last_review, card: {colunas FSRS}, log: {colunas de review_logs}}`, processada na ordem recebida, numa transação:
1. Se já existe `review_logs.id = id` visível → `already_applied`.
2. `update cards set <colunas FSRS> where id = card_id and last_review is not distinct from expected_last_review`.
3. Atualizou → `insert into review_logs (id, card_id, …)` → `applied`. Não atualizou: cartão invisível pela RLS → `not_found`; visível → `stale`.
4. Entrada que não é lista não vazia → `22023`; violação de `check` desfaz tudo.

A trava otimista por `expected_last_review` é mais estrita que a regra `reviewed_at > last_review` descrita na SPEC-021 § 5.3: evita gravar um estado calculado sobre uma base que já mudou (duas abas avaliando o mesmo cartão com instantes crescentes). Para a sincronização offline, o servidor encadeia os eventos do mesmo cartão (a base do 2º é o resultado do 1º), e a regra do ADR-024 (recusar o evento anterior ao `last_review` gravado) continua valendo. A SPEC-021 precisa ser ajustada para usar esta função em vez de criá-la (§ 8, D-5).

**RLS:** nada muda. `cards` (`owner_cards`) e `review_logs` (`owner_review_logs`, pelo cartão) já cobrem; a visão respeita a RLS de `answers`, `questions`, `papers` e `cards` de quem consulta. **Catálogo:** sem tabela nova; o teste de `security_invoker` passa de 3 para 4 visões. **Docs:** doc 03 (restrição, índice, visão, função, migração na lista).

**pgTAP** (`supabase/tests/review.test.sql`): CA-23, CA-26, CA-27; usuários fictícios em `auth.users`, como os demais.

### 5.4 Interface
- **Rota `/review`** (Server Component): `?card=<uuid>` fixa o cartão mostrado e `?reveal=1` mostra o verso. "Mostrar resposta" é um link (GET) para `?card=<id>&reveal=1`, então funciona sem JavaScript. As notas são um formulário por botão (`useActionState` com a ação recebida como *prop*, doc 06 § Interface).
- **Cabeçalho:** `PageHeader` "Revisão" e o `ReviewQueueSummary` com as três contagens (CA-30).
- **Cartão `question`:** `QuestionSheet` em modo leitura (alternativas `Option` `static`, sem seleção); no verso, a alternativa do gabarito com `result="correct"` (ícone e texto), `CommentaryMarkdown` (sanitizado), "Sua última resposta" e o grupo de notas.
- **Cartão `concept`:** frente e verso como texto simples (sem Markdown nesta entrega; o tutor da SPEC-018 grava texto curto).
- **Notas:** componente novo `ReviewRatingForm` com a classe `gb-rating` (desenhada em `design/` antes do código): quatro botões com rótulo e intervalo; "Errei" com o tom de erro e ícone, os outros neutros; grade 2 × 2 até 1023 px e uma linha a partir de 1024 px; alvos de 44 px.
- **Etiquetas:** `Tag` `new` ("Novo") e `overdue` ("Atrasado"), já no design system.
- **Estados:** sem cartões, fila concluída, aprendizado aguardando, erro de leitura (`Notice` de erro com "Tentar de novo"), conflito e não encontrado (`Notice` com `role="alert"`), sucesso implícito (próximo cartão; `role="status"` anuncia "Nota registrada"). Sem `loading.tsx`: a página é pequena e responde completa, como no mapa do edital.
- **Foco:** ao mostrar a resposta, o foco vai para o título do verso ("Resposta"); depois de avaliar, para o início do próximo cartão.
- **Barra lateral:** item "Revisão" entre "Questões" e "Configurações"; ícone a definir em `design/` (sugestão: `Layers` do `lucide-react`).
- **Correção da prática:** `Notice` informativo com o estado do cartão (CA-5, CA-8).
- **Mapa do edital:** detalhe do assunto mostra a retenção média quando houver (CA-25).

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `decideQuestionCard`, `planPendingCards`, `isCardReviewable`, `countNewIntroducedToday` (virada do dia em Brasília), `buildReviewQueue` (limites exatos de dia e instante, novos, ordem, aprender adiante, resumo), `scheduleReview` e `previewIntervals` contra a `ts-fsrs` com `now` fixo, `formatInterval`, `averageRetentionByTopic`, esquemas Zod | CA-1, CA-2, CA-7, CA-9 a CA-18, CA-24 |
| Componente | `ReviewView`, `ReviewCard` (frente e verso, `question` e `concept`), `ReviewRatingForm` (`asServerAction`), `ReviewQueueSummary`, `ReviewEmptyState`, `AnswerFeedback` com aviso de cartão, `TopicDetailView` com retenção | CA-8, CA-25, CA-29 a CA-31 |
| Integração | `createCardForAnswer` e `answerQuestion` (cria, não duplica, falha não derruba a resposta), `syncPendingCards` (retroativo, preliminar → definitivo, desmarcar desatualizada), `rateCard` (aplica, idempotente, conflito, alheio, saiu da fila), `getRetentionByTopic`, upsert pelo PostgREST | CA-3 a CA-6, CA-9, CA-19 a CA-22, CA-25, CA-26 |
| pgTAP | `review.test.sql` (restrição, visão, função); `rls.test.sql` (4 visões) | CA-20, CA-21, CA-23, CA-26 a CA-28 |
| E2E | **Jornada 3** (`journey-03-review.spec.ts`, usuário descartável, cartões por fábrica com `due` no passado): fila com contagens, mostrar resposta, avaliar "Bom" e ver o próximo, fila concluída, sem cartões, teclado, axe nos dois temas, 360 px. **Jornada 2** ganha "errar → aviso de cartão → abrir `/review` → o cartão está lá" e a faixa de preliminar sem cartão. **Jornada 8** ganha a retenção média no detalhe do assunto | CA-5, CA-8, CA-19, CA-25, CA-29, CA-32 |

**Casos obrigatórios para o doc 07 § Domínio** (entram na implementação): branco conforme Q4; cartão já existente não duplica; anulada, desatualizada e preliminar; novos por dia na virada do dia em Brasília; vencimento de revisão no último instante do dia e no primeiro do seguinte; aprendizado no instante exato; aprender adiante no limite de 20 min; nota 1 a 4 contra a `ts-fsrs` com `now` injetado; retenção sem cartão revisado.

O E2E não muda o relógio: os cartões são gravados pela fábrica com `due` relativo ao instante do teste, e as bordas de horário ficam nos unitários.

## 7. Riscos e alternativas descartadas
- **Teto pela data da prova fora desta entrega.** Motivos: (1) depende de `settings.target_exam_date` e do campo em Configurações, que ainda não existem (SPEC-019 não implementada); (2) sem data, o teto é nulo e o comportamento é idêntico ao desta entrega, então nada é refeito, só acrescentado em `scheduleReview`; (3) a SPEC-019 (aprovada) e a SPEC-010 (rascunho) desenham o teto de modos diferentes (D-3, Q10), e implementá-lo antes de reconciliar as duas arrisca retrabalho; (4) os primeiros intervalos de cartões novos são de minutos a poucos dias, e a SPEC-010 § 5.2.6 mostra que um `due` posterior à prova ainda garante retenção ≥ 0,90 no dia dela. Risco: se a prova do concurso-alvo estiver a poucas semanas, a ordem se inverte (Q10).
- **Reconciliação a cada abertura de `/review`.** Lê da visão as questões respondidas sem cartão, que crescem com os acertos com certeza (alguns milhares de linhas por ano por usuário). Para poucos usuários, é barato; se pesar, filtrar na visão as linhas só com acertos com certeza (o que move parte da regra para o SQL) ou guardar a última reconciliação. Alternativas descartadas: *cron* (no Hobby, 1 por dia para todos e gravaria para quem não abriu o app); gatilho no banco ao inserir em `answers` (regra de negócio em SQL, contra o doc 06); só o evento da resposta (perderia o retroativo e o preliminar → definitivo, que acontece fora da sessão do usuário).
- **Cartão criado fora de transação com a resposta.** Aceito: a reconciliação repara. Função SQL `record_answer` atômica foi descartada: mais uma função para um caso que se corrige sozinho.
- **Partial index e upsert.** O PostgREST não envia o predicado do índice parcial no `on conflict`, e o Postgres recusa; por isso a restrição única simples (equivalente, porque `NULL` não conflita). Conferir no teste de integração (CA-26).
- **`ts-fsrs` muda colunas entre versões** (`elapsed_days` e `last_elapsed_days` estão marcados como obsoletos na série 5). As colunas são `not null`: gravar o valor que a biblioteca devolver ou 0; o mapeamento fica só em `scheduling.ts`, coberto pelo CA-15.
- **Revisão em data de calendário × instante.** A `ts-fsrs` grava `due` com hora; cartão avaliado às 21h com intervalo de 1 dia venceria às 21h do dia seguinte e não apareceria para quem estuda de manhã. Por isso a proposta da Q5.
- **Retroativo enche a fila de novos** no primeiro dia. O limite de 20 novos por dia distribui.
- **`review_logs` aceita `update` e `delete` do dono** (política `for all`, padrão das filhas). A aplicação só insere. Revogar exigiria mudar o teste de catálogo da SPEC-007; descartado por ora.
- Descartadas também: SM-2 (ADR-003); guardar a decisão de criar cartão em coluna de `answers`; fila calculada em SQL (a regra é do domínio e a SPEC-021 precisa dela no cliente).

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-12-14.** Vale a recomendação em todas (Q1 a Q12).

Bloqueavam a aprovação: **Q2, Q3, Q4 e Q5**.

| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | As respostas já dadas viram cartões retroativamente? | (a) sim, todas, uma vez, sem duplicar; (b) só respostas a partir da entrega; (c) só dos últimos 60 dias | **(a)**: já é a decisão n da SPEC-006 ("cria uma vez os cartões das respostas já gravadas"); os erros antigos são justamente o que falta reter, e o limite de 20 novos por dia espalha o volume. (b) e (c) exigem guardar uma data de corte | Não (confirmação) |
| Q2 | Cartão de questão que **passou a anulada** depois de criado | (a) suspensão derivada, como a desatualizada: sai da fila e da retenção enquanto anulada; (b) fica na fila com a etiqueta "Anulada"; (c) apagar o cartão | **(a)**: questão anulada fica sem gabarito (`answer_key` nulo), então o verso não teria resposta; o efeito é o mesmo da desatualizada, sem coluna nova, e é reversível | **Sim** (regra nova no doc 04) |
| Q3 | Teto de revisões diárias enquanto o módulo 4 não existe | (a) sem teto: todos os vencidos aparecem, e só os novos são limitados (20/dia); (b) teto fixo de cartões por dia, configurável; (c) 40% das horas do dia ÷ 1 min por cartão (72 com 3 h) | **(a)**: o FSRS supõe revisar no vencimento; parar no meio não perde nada (o que sobra continua vencido); o teto de 40% é da sessão do dia e chega com o planejador (SPEC-010), que distribui tempo em vez de esconder cartões | **Sim** |
| Q4 | Resposta **em branco** (Certo/Errado) gera cartão? | (a) sim, como erro; (b) não | **(a)**: deixar em branco é não saber, e a resposta em branco já conta como não acerto no domínio (SPEC-004 P-7) | **Sim** (lacuna no doc 04) |
| Q5 | O que é "vencido" na fila | (a) revisão (`state` 2) vence no **dia** de `due` em Brasília; aprendizado e reaprendizado vencem no **instante**; (b) tudo pelo instante (`due` até agora, texto literal do doc 04) | **(a)**: com (b), o cartão de intervalo "1 dia" avaliado à noite só aparece na noite seguinte; (a) é o que a SPEC-010 já supõe ("até o fim do dia local") e o que o Anki faz. Muda o texto do doc 04 § Sessão diária | **Sim** (muda regra do doc 04) |
| Q6 | Passos curtos de aprendizagem | (a) padrão da `ts-fsrs` (1 e 10 min; reaprendizado 10 min) com "aprender adiante" de [20] min quando a fila acaba; (b) sem passos curtos (`enable_short_term: false`): todo intervalo em dias | **(a)**: rever o erro minutos depois consolida na mesma sessão; o aprender adiante evita esperar a tela | Não |
| Q7 | Cartão **nunca revisado** entra na retenção média? | (a) não: a média é só dos cartões já revisados; assunto só com cartões novos fica com retenção `null` (domínio = acerto firme); (b) sim, como 0 (a `ts-fsrs` devolve 0 para cartão novo) | **(a)**: o cartão novo não tem estabilidade, então "probabilidade de lembrar" não está definida; com (b), cada erro derrubaria o domínio pela metade até a primeira revisão, e a carga retroativa derrubaria todos os assuntos de uma vez. Acrescenta uma frase no doc 04 § Domínio | Não |
| Q8 | Retenção média do domínio entra nesta entrega? | (a) sim; (b) numa entrega seguinte | **(a)**: a SPEC-004 P-4 a deixou para o módulo 3; com cartões existindo e a retenção "ainda não calculada", o mapa contraria o doc 04 ("com cartões, vale a fórmula") | Não |
| Q9 | Cartão `question` na revisão: como se responde | (a) lê o enunciado, "Mostrar resposta", dá a nota; (b) marca uma alternativa antes, vê se acertou e dá a nota (sem gravar em `answers`); (c) como (b), gravando em `answers` | **(a)** nesta entrega: funciona sem JavaScript e sem regra nova; (c) contaria revisão como prática no domínio e no volume, o que o doc 04 não prevê. (b) pode vir depois | Não |
| Q10 | Teto pela data da prova: quando e qual modelo | (a) SPEC-019 como aprovada, logo depois desta; (b) esperar a SPEC-010 e usar o modelo dela (vários alvos, última prova, sem redistribuir); (c) logo depois desta, com o teto por avaliação da SPEC-019 (`examIntervalCap` e `capDueBeforeExam`), sem `pullCardsBeforeExam` até a SPEC-010 decidir a P-6 | **(c)**: o teto por avaliação é igual nos dois modelos quando há um só alvo; a redistribuição é o ponto em que eles discordam. **Se a prova do concurso-alvo estiver a menos de ~8 semanas**, inverter a ordem e fazer o teto antes desta | Não para esta spec; sim para implementar a SPEC-019 |
| Q11 | Suspender, excluir ou editar cartão à mão e desfazer a última nota | (a) fora desta entrega; (b) suspender e desfazer agora | **(a)**: nenhum doc pede; a suspensão derivada cobre o caso da questão ruim (marcar desatualizada). Reavaliar com uso | Não |
| Q12 | Configurar retenção desejada e novos por dia pela interface | (a) fora, valendo 0,90 e 20; (b) seção "Revisão" em Configurações agora | **(a)**: os padrões do doc 04 servem para começar; a seção é pequena e pode vir com a SPEC-019 | Não |

### Divergências entre documento e código encontradas
| # | Onde | Divergência | Encaminhamento proposto |
|---|---|---|---|
| D-1 | ADR-003 | Diz que cada revisão é registrada em `revisoes`; a tabela é `review_logs` desde a renomeação do ADR-007 (glossário: `revisoes` → `review_logs`). | Nota no ADR-003 apontando o ADR-007 (texto, sem mudar a decisão); decisão do dono. |
| D-2 | doc 04 § Sessão diária × SPEC-010 § 2 | Doc 04: "cartões com `due` até agora"; SPEC-010: "`due` até o fim do dia local". | Q5. |
| D-3 | SPEC-019 (aprovada) × SPEC-010 (rascunho) | Teto: SPEC-019 usa uma data em `settings`, corta no início do dia da prova e redistribui cartões (`pullCardsBeforeExam`, em `review/domain`); SPEC-010 usa vários alvos, a **última** prova que cobra o assunto, não redistribui (P-6 a) e põe `computeMaximumInterval` em `planner/domain`. Reta final de 4 semanas (SPEC-019 Q1) × 14 dias (SPEC-010 § 5.2.7). | Q10; reconciliar antes de implementar qualquer das duas. |
| D-4 | SPEC-006 CA-33 e `src/modules/questions/actions/answer-question.ts` | O CA-33 diz "Nenhum cartão é criado (n: módulo 3)" e o código comenta "no card (module 3)". | Esta spec substitui essa frase do CA-33; o código muda com ela (§ 5.1). |
| D-5 | SPEC-021 § 5.3 | A SPEC-021 cria `apply_review_events` na migração `_review_sync.sql`, com a condição `reviewed_at > last_review`; aqui a função nasce antes, com trava por `expected_last_review`. | Ajustar a SPEC-021 quando ela for implementada: reutilizar a função, sem migração própria para ela. |
| D-6 | doc 04 § Criação automática de cartões | Sem linha para resposta em branco; sem regra para cartão existente de questão que passa a anulada (só para desatualizada). | Q4 e Q2. |
| D-7 | doc 04 § Domínio × `ts-fsrs` | "Com cartões, vale a fórmula, mesmo que a retenção média seja 0", mas a biblioteca dá retrievability 0 a cartão nunca revisado. | Q7. |
| D-8 | SPEC-004 CA-26 e `src/modules/topics/domain/topic-map.ts` | Texto "retenção média ainda não calculada" e comentário "not computed until module 3". | Mudam com esta spec (CA-25), conforme Q8. |
| D-9 | doc 03 § `cards` | Cita o índice parcial `uq_cards_question`, que esta migração troca pela restrição única. | Atualizar o doc 03 com a migração. |
| D-10 | SPEC-021 § 2 | Cita o ADR-005, substituído pelo ADR-014. | Corrigir a citação quando a SPEC-021 for retomada. |

### Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 04 § Criação automática de cartões:** linha "Resposta em branco → cria cartão `question`" (Q4); frase "As respostas gravadas antes do módulo 3 e as de provas que passaram a definitivas geram seus cartões na abertura da revisão, uma vez, sem duplicar."
- **Doc 04 § Revisão (FSRS):** "Cartões de questão desatualizada ou anulada saem da fila enquanto a marca existir" (Q2); "Um cartão em revisão vence no dia do vencimento (Brasília); em aprendizado, no horário" (Q5); limite de novos contado pelos cartões novos avaliados no dia; passos de aprendizagem e aprender adiante [20 min] (Q6); fila sem teto de quantidade até o módulo 4 (Q3).
- **Doc 04 § Domínio:** "A retenção média considera os cartões já revisados e revisáveis; sem nenhum, vale a regra de assunto sem cartões" (Q7).
- **Doc 03:** restrição `cards_user_id_question_id_key`, índice `idx_answers_user_question`, visão `v_question_card_candidates`, função `apply_review_events`, migração na lista, 4 visões.
- **Doc 07:** casos obrigatórios da § 6; jornada 3 com o arquivo e o que cobre; jornadas 2 e 8 com o acréscimo.
- **Doc 08:** nota (FSRS) → `rating` (Errei/Difícil/Bom/Fácil = `1`–`4`; não confundir com "nota" = `score`); aprendizado / reaprendizado → learning / relearning; aprender adiante → learn ahead; cartão novo → new card; cartão atrasado → overdue card; cartão pendente → pending card; candidata a cartão → card candidate (`v_question_card_candidates`); suspensão derivada → derived suspension; probabilidade de lembrar → retrievability; mostrar resposta → reveal; evento de revisão → review event; trava pela última revisão → expected last review.

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-14 | Criação (rascunho) pelo `arquiteto`, a partir do recorte proposto ao dono: cartão automático da prática, fila diária com `ts-fsrs` e decisão sobre o teto da SPEC-019 (fica para a entrega seguinte). |
| 2026-12-14 | Aprovada pelo dono com a recomendação em todas as perguntas (Q1 a Q12). Status `aprovada`. |
| 2026-12-14 | Implementação iniciada. `ts-fsrs` fixado em 5.4.2, e não na 6.0.1: a spec usa a série 5 (CA-24, `get_retrievability`); migrar para a 6 é decisão à parte. |
| 2026-12-14 | Ajustes da implementação da aplicação, sem mudar regra: (a) o sucesso da nota redireciona para `/review?rated=1`, porque o redirecionamento de uma Server Action remonta a árvore no Next, e o "Nota registrada" e o foco no próximo cartão dependem da URL; (b) `ReviewQueue.next` de aprendizado traz `count`, para a mensagem de CA-13 e CA-31c; (c) `questions` exporta também `QuestionChoices`, `spokenAnswer` e `originLabel`, para o cartão não repetir as alternativas e o cabeçalho; (d) o repositório ganhou `readCard`, `readLastAnswer` e `readQuestionCardCreatedAt`; `domain/` ganhou `answerCardFacts` e `studyDayStart`. |
| 2026-12-14 | Ajustes da revisão de código: (a) a semente do *fuzz* passa a ser o id do cartão + `reps`, e `scheduleReview` e `previewIntervals` recebem `cardId` (§ 5.2), para o intervalo gravado ser o mostrado (CA-29); (b) aceito: se a leitura da retenção falhar, o mapa do edital e o detalhe do assunto mostram o erro de leitura, em vez de um domínio sem retenção; (c) registrado o ciclo entre os `index.ts` de `questions` e `review` (§ 5.1); (d) `TopicMapSource.averageRetention` é obrigatório (mapa vazio quando não há cartão revisado). |
| 2026-12-14 | Revisão de código aprovada sem bloqueantes. Integração (276) e E2E (303 aprovados, 30 pulados) passaram depois das correções. Status `concluida`. Pendente só a implantação em produção (migração antes do merge), feita pelo dono. |
