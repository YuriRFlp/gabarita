# SPEC-019 — Data da prova e reta final

**Status:** concluida · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-17
**Módulo:** `src/modules/settings` (campo, validação, fase e avisos), `src/modules/review` (vencimento na reta final ao avaliar, antecipação dos cartões já agendados, retrato offline) · **ADRs relacionados:** ADR-003, ADR-011, ADR-014, ADR-021, ADR-024, ADR-027

> **Revisão de 2026-12-17.** A versão aprovada em 2026-11-30 foi escrita antes do módulo 3 (SPEC-023, concluída) e da fila offline (SPEC-021, concluída com as Emendas 1 e 2). Ela entregava só o campo e funções de domínio, e deixava "para o módulo 3" o teto ao avaliar, a antecipação dos cartões já agendados e a data no retrato offline. Esta revisão traz esses três pontos para o escopo, ajusta o desenho ao código real (`scheduleReview`, `reconcileReviewEvents`, `apply_review_events`, retrato versionado) e reabre quatro decisões que o código e as specs posteriores tornaram conflitantes (Q6 a Q9). Por isso a spec volta a `rascunho` para nova aprovação. Critérios renumerados: CA-1 a CA-26 substituem os antigos CA-1 a CA-10. **Aprovada pelo dono em 2026-12-17 com as recomendações de Q6 a Q12.**

## 1. Objetivo
Registrar a data da prova do concurso-alvo e usá-la na revisão espaçada: todo cartão já em estudo passa por pelo menos uma revisão na reta final, e as últimas semanas aparecem como fase na página inicial e em Configurações. A regra vale na revisão online, na fila offline e na sincronização, com o mesmo domínio. O uso da fase pelo ciclo (módulo 4) e pelos simulados (módulo 5) continua fora, porque esses módulos não existem.

## 2. Regras de origem
| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| A data da prova entra como campo agora; o uso no ciclo fica com o módulo 4 | SPEC-005 P-3, revista pelo dono nesta spec (2026-11-30, Q5) | Continua. |
| Preferência pessoal que não sobrepõe referência fica em `settings` | ADR-011 | `settings.target_exam_date`, com `check` que exige concurso-alvo, igual a `target_notice_published`. |
| FSRS com `ts-fsrs`, retenção desejada, um só lugar monta o agendador | ADR-003; doc 04 § Revisão (FSRS); SPEC-023 § 5.2 | `ts-fsrs` **já está instalada** (5.4.2, fixada pela SPEC-023). A regra da reta final entra **dentro** de `scheduleReview`, como a SPEC-023 § 5.2 previu. Assim a prévia dos botões, a nota online, a fila offline (`replayPendingReviews`, `settleSnapshot`) e a sincronização (`reconcileReviewEvents`) a aplicam sem código a mais. |
| Revisão (`state` 2) vence no **dia** de `due` em Brasília; aprendizado, no instante | doc 04 § Revisão (FSRS); SPEC-023 Q5 | Muda o efeito da decisão Q3 de 2026-11-30 ("limite = início do dia da prova"): um cartão cortado para 00h00 do dia da prova só aparece **no dia da prova**. Reaberta em Q8. |
| Fila sem teto de quantidade até o módulo 4 | doc 04 § Revisão (FSRS); SPEC-023 Q3 | Continua. A carga extra da reta final é espalhada por dias (Q6), não cortada. |
| Avaliação offline vale como as demais; o servidor recalcula a partir do estado gravado, com as configurações atuais, e encadeia os eventos do mesmo cartão pela base | doc 04 § Revisão (FSRS); SPEC-021 CA-8; ADR-027 item 2; `reconcileReviewEvents` | A data usada na sincronização é a **atual** do servidor; o dia de referência é o `reviewedAt` do evento, não o instante do envio. |
| O retrato leva as configurações que o servidor usa; mudança de forma sobe a versão | SPEC-021 § 5.5; `OFFLINE_SNAPSHOT_VERSION` | `settings.examDate` entra no retrato e a versão vai a 2. |
| A antecipação muda `due`, não `last_review`, e por isso não torna `stale` um evento offline | SPEC-021 § 5.5 (4); `apply_review_events` (trava por `last_review`) | Confirmado no código. A `ts-fsrs` 5.4.2 calcula o próximo estado pelos dias desde `last_review` e não lê `due` (conferido em `dist/index.mjs`), então mudar `due` não altera estabilidade, dificuldade nem intervalos. |
| Escrita atômica em várias linhas por função `security invoker` que só escreve | ADR-021 | Função nova `set_card_dues` para a antecipação (§ 5.3). |
| Escrita idempotente durante a leitura da página, só quando há pendência | SPEC-023 § 5.2 (`syncPendingCards` ao abrir `/review`); SPEC-010 (`ensurePlan`) | A antecipação roda ao abrir `/review`, com o mesmo padrão (§ 5.2, fluxo). |
| Dias do calendário em `America/Sao_Paulo` | SPEC-006; SPEC-023 CA-10 e CA-11; `calendarDate`, `calendarDayStart`, `addDays` de `@/modules/questions/domain` | "Hoje", "dias até a prova", primeiro e último dia da reta final e o instante de cada dia de destino. |
| Reta final: duração | SPEC-019 Q1 (4 semanas, 2026-11-30) × SPEC-010 Q-14 (14 dias, respondida em 2026-12-03) | **Duas respostas do dono que se contradizem.** Pergunta Q9. |
| Antecipar cartões já agendados para depois da prova | SPEC-019 (aprovada: `pullCardsBeforeExam`) × SPEC-023 Q10 (c) (respondida: teto por avaliação, **sem** antecipação até a SPEC-010 decidir a P-6) × SPEC-010 P-6 (a) (rascunho: não mexer) | O pedido atual traz a antecipação para o escopo, o que revê a decisão Q10 (c) da SPEC-023. Pergunta Q7. |
| Sessão diária com 60% de revisões na reta final; 2 simulados por semana | SPEC-019 Q2 e Q4; SPEC-010 CA-34 | Regras do módulo 4 e do módulo 5. Só o texto do doc 04 (§ 5.5). |

### 2.1 Fronteira com a SPEC-010 e com o doc 04
| Assunto | Fica na SPEC-019 (esta) | Fica na SPEC-010 (planejador, rascunho) |
|---|---|---|
| Fonte da data | Uma data, do concurso-alvo, em `settings.target_exam_date` | Vários alvos (SPEC-009), cada um com data do catálogo ou estimativa; "prova relevante" por cartão |
| Regra de vencimento na reta final | `review/domain/exam-schedule.ts`, chamada por `scheduleReview`, recebendo **uma** data | Passa a alimentar a mesma função com a data relevante de cada cartão. `computeMaximumInterval` e `buildFsrsParameters` (§ 5.2.6 de lá) deixam de ser necessários e saem quando ela for revista |
| Antecipação dos já agendados (P-6 de lá) | Decidida aqui (Q7) | Herda a decisão |
| Fase (`examPhase`), avisos na página inicial e em Configurações | Aqui | Usa `examPhase` para "Reta final" e "Dia de prova" no plano |
| Duração da reta final | Constante única `FINAL_STRETCH_WEEKS` (Q9) | Usa a mesma constante; CA-34 de lá muda se Q9 ≠ 14 dias |
| Teto de 60% de revisões, nada novo no ciclo, dia de prova sem estudo | Só o texto do doc 04 | Implementa |
| Simulados por semana | Só o texto do doc 04 | Módulo 5 |

O doc 04 ainda **não** tem a seção "Data da prova e reta final": o texto da versão aprovada era para "depois da aprovação" e não foi aplicado, porque nada foi implementado. O texto novo está na § 5.5.

## 3. Escopo
**Dentro:**
- Coluna `settings.target_exam_date` (anulável) com `check` de concurso-alvo; migração, RLS existente, pgTAP.
- Campo "Data da prova (opcional)" no formulário do concurso-alvo (`StudyTargetForm`), com validação no servidor, limpeza ao trocar de concurso (Q11) e funcionamento sem JavaScript.
- Fase da prova (`examPhase`) e avisos na página inicial e em Configurações.
- **Vencimento na reta final ao avaliar** (regra de Q6), dentro de `scheduleReview`: vale para a nota online, a prévia dos botões, a fila offline e a sincronização.
- **Antecipação dos cartões já agendados** (Q7) ao abrir `/review`, idempotente, gravada por `set_card_dues` com trava pelo estado lido.
- **Data no retrato offline:** `ReviewSettings.examDate` no retrato, versão 2.
- Textos do doc 04, doc 03, doc 07 e doc 08 (§ 5.5).

**Fora (fica para depois):**
- Módulo 4 (SPEC-010): usar `examPhase` no ciclo (nada novo na reta final, 60% de revisões, dia de prova sem estudo).
- Módulo 5: frequência de simulados na reta final.
- Vários alvos com datas (SPEC-009 e SPEC-010).
- Guardar o vencimento original dos cartões antecipados (Q10, recomendação: não guardar).
- Seção "Revisão" em Configurações para retenção desejada e novos por dia (Q12).
- Resumo da fila na página inicial (SPEC-023 § 3, fora).

## 4. Critérios de aceite
Data da prova de exemplo: **10/03/2027**. Com a recomendação de Q6, Q8 e Q9, a reta final vai de **10/02/2027 a 09/03/2027** (28 dias: `examDate − 28` até a véspera). Brasília está em UTC−3 em todas as datas dos exemplos (sem horário de verão desde 2019; `calendarDayStart` trata os dois deslocamentos).

### 4.1 Data e fase (`settings/domain/exam-date.ts`)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `daysUntilExam(examDate, now)` conta dias do calendário em Brasília: `now` = 01/03/2027 15h00 UTC → 9; 10/03/2027 02h30 UTC (09/03 às 23h30 em Brasília) → 1; 10/03/2027 03h00 UTC (10/03 às 00h00) → 0; 11/03/2027 12h00 UTC → −1. | unitário |
| CA-2 | `examPhase`: sem data → `no_date`; dias ≥ 29 → `regular`; 1 a 28 → `final_stretch` (limite exato em 28 e 29); 0 → `exam_day`; negativo → `after_exam`. Com `finalStretchWeeks = 2`, o limite passa a 14 e 15 sem mudar o código. | unitário |
| CA-3 | `finalStretchDays('2027-03-10')` → `{ first: '2027-02-10', last: '2027-03-09' }`; com 2 semanas → `{ first: '2027-02-24', last: '2027-03-09' }`. Virada de mês e de ano: prova em 05/01/2028 → `first` = 08/12/2027. | unitário |
| CA-4 | `validateExamDate`: data nula → aceita (sem data); hoje e datas futuras até 5 anos aceitas; com `now` = 17/12/2026 12h00 UTC, 17/12/2031 aceita e 18/12/2031 → `too_far`; data passada → `past_date`; texto que não é data real (`2027-02-30`, `10/03/2027`) → `invalid_date`; data com concurso-alvo nulo → `requires_target`. Fuso: com `now` = 10/03/2027 02h30 UTC (09/03 às 23h30 em Brasília), 09/03/2027 é aceita; com `now` = 10/03/2027 03h00 UTC, 09/03/2027 é `past_date` e 10/03/2027 é aceita. | unitário |
| CA-5 | `resolveExamDateOnSave` (proposta de Q11): concurso igual → vale a data enviada; concurso trocado e data enviada igual à salva → `null` com `clearedByTargetChange = true`; concurso trocado e data enviada diferente da salva (o usuário digitou a nova) → vale a enviada, sem aviso; concurso trocado para "Nenhum" → `null` (com aviso só se havia data). | unitário |

### 4.2 Vencimento na reta final ao avaliar (`review/domain/exam-schedule.ts`, via `scheduleReview`)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-6 | Sem data (`examDate = null`), `scheduleReview` devolve exatamente o que devolvia antes (os casos do CA-15 da SPEC-023 continuam verdes sem mudança). | unitário (com `ts-fsrs`) |
| CA-7 | Avaliação **antes** da reta final cujo vencimento natural cai **depois** do último dia dela: cartão em revisão avaliado em 09/02/2027 12h00 UTC com "Bom", vencimento natural depois de 09/03/2027 → `due` = 00h00 de Brasília de um dia entre 10/02 e 09/03/2027, inclusive, ou o vencimento natural de uma nota menor que continue até a véspera, se for mais tarde (o piso da ordem dos botões); `scheduledDays` = dias de calendário entre o dia da avaliação e esse dia; estabilidade, dificuldade, `state`, `reps`, `lapses` e `learningSteps` iguais aos da `ts-fsrs`. Vale para as quatro notas quando o natural passa do último dia, inclusive "Fácil" acima de "Bom" pelo desempate da biblioteca e intervalos com *fuzz*. **Ordem dos botões:** o dia de destino nunca fica antes do vencimento natural de uma nota menor que continue até a véspera, para que o `due` não decresça com a nota (Difícil ≤ Bom ≤ Fácil); várias notas podem cair no mesmo dia. Exemplo: prova 10/03/2027, avaliação 20/01/2027, em que Difícil fica em 03/03 e Bom e Fácil passam da véspera → Bom e Fácil vão para 03/03 ou depois. | unitário (com `ts-fsrs`) |
| CA-8 | Sem mudança quando: (a) o vencimento natural cai até 09/03/2027; (b) a avaliação é **na** reta final: em 10/02/2027 03h00 UTC (10/02 às 00h00) com natural depois da prova, o `due` é o da `ts-fsrs`; em 10/02/2027 02h59 UTC (09/02 às 23h59) ele é antecipado (CA-7); (c) a avaliação é no dia da prova ou depois; (d) o resultado é aprendizado ou reaprendizado em minutos ("Errei" num cartão em revisão → `state` 3, 10 min). | unitário (com `ts-fsrs`) |
| CA-9 | Espalhamento determinístico: o dia de destino vem de `finalPassDayIndex(cardId, reps, 28)` (hash FNV-1a de `id:reps`, sem aleatoriedade). Mesmo cartão, mesma nota e mesmo instante → mesmo dia. Com 280 ids diferentes, todos caem nos 28 dias, cada dia recebe pelo menos 1 e nenhum recebe mais que 25. | unitário |
| CA-10 | `previewIntervals` mostra o intervalo já antecipado (por exemplo, "Bom · 19 dias" em vez de "Bom · 2,1 meses") e coincide com o que `rateCard` grava no mesmo dia. | unitário (com `ts-fsrs`) |

### 4.3 Antecipação dos já agendados (`planFinalPassPull`)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-11 | Com `now` = 06/03/2027 15h00 UTC e 6 cartões em revisão com vencimento depois de 09/03/2027 e última revisão antes de 10/02/2027, o plano os distribui em ordem de `due` (desempate por `id`) pelos dias 07/03, 07/03, 08/03, 08/03, 09/03, 09/03, às 00h00 de Brasília (03h00 UTC); cada movimento leva `expectedLastReview` e `expectedDue` lidos. | unitário |
| CA-12 | Ficam fora do plano: cartão novo (`state` 0); vencimento até 09/03/2027; última revisão em 10/02/2027 ou depois (já revisto na reta final); sem data; no dia da prova ou depois; véspera da prova (não há dia disponível entre amanhã e a véspera). Cartão suspenso (inclusive suspensão derivada) **entra**: se voltar à fila, já está antes da prova. | unitário |
| CA-13 | Prova distante: com `now` = 17/12/2026 12h00 UTC e 56 cartões elegíveis, o plano usa os 28 dias de 10/02 a 09/03/2027, 2 por dia; com 30 cartões, nenhum dia recebe mais que 2. Aplicar o plano e planejar de novo → plano vazio (idempotente). | unitário |
| CA-14 | Ao abrir `/review` com data gravada e cartões elegíveis, os cartões ficam com o `due` do plano, `review_logs` não ganha linha e a fila do dia já reflete os novos vencimentos. Abrir de novo não chama `set_card_dues`. Falha na antecipação (cliente falso devolvendo erro) não derruba a página: a fila abre com os vencimentos lidos e o erro vai para o log do servidor. | integração |
| CA-15 | Corrida: dado o plano lido com `last_review` = T, quando outra aba avalia o cartão antes da gravação, então `set_card_dues` devolve `skipped` para ele, o estado da nota permanece e os demais movimentos são gravados. | integração · pgTAP |

### 4.4 Nota online, fila offline e sincronização
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-16 | `rateCard` com data gravada e avaliação antes da reta final grava em `cards` o estado antecipado do CA-7 e em `review_logs` o registro que o `scheduleReview` devolve (o estado anterior à nota, como a `ts-fsrs` o preenche); sem data, grava o mesmo que antes. | integração |
| CA-17 | `readFsrsSettings` devolve `examDate` (`'YYYY-MM-DD'` ou `null`); usuário sem linha em `settings` → `DEFAULT_REVIEW_SETTINGS` com `examDate: null`. | integração |
| CA-18 | Retrato: `GET /api/review/snapshot` devolve `version: 2` e `settings.examDate`; o esquema aceita `null` e data válida e rejeita outro formato; retrato de versão 1 guardado no aparelho é descartado e baixado de novo (comportamento existente da SPEC-021). | unitário · integração |
| CA-19 | Fila offline: `replayPendingReviews` e `reconcileReviewEvents` com a mesma data, os mesmos eventos e o mesmo estado de partida dão o mesmo `due` para cada cartão (a prévia offline e a gravação coincidem). | unitário |
| CA-20 | Sincronização com data mudada depois do retrato: evento offline com `reviewedAt` = 09/02/2027 12h00 UTC, calculado no aparelho com `examDate = null`, enviado depois de o dono gravar 10/03/2027 → `applied`, e o servidor grava o `due` antecipado (data atual, dia do `reviewedAt`). Evento com `reviewedAt` antes da reta final enviado já dentro dela → antecipado para um dia que pode estar no passado, e o cartão aparece como atrasado (regra pelo `reviewedAt`, § 7). | integração |
| CA-21 | Idempotência e ordem: dois eventos offline do mesmo cartão, o segundo calculado sobre o resultado do primeiro (já antecipado), são aplicados em ordem de `reviewedAt` com status `applied`, `applied`; reenviar o lote devolve `already_applied` nos dois e não muda o cartão. Um evento calculado antes de uma antecipação gravada no servidor (só `due` mudou) → `applied`, não `stale`. | integração |

### 4.5 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-22 | `settings.target_exam_date date` anulável; `check` `settings_exam_date_requires_target` falha com `23514` com data e sem concurso-alvo; RLS de dono inalterada (outro usuário não lê nem grava a data; anônimo não vê nada). | pgTAP |
| CA-23 | `set_card_dues(p_moves jsonb)`: `security invoker`; `search_path` fixo; `execute` só para `authenticated` (não `public`, `anon` nem `service_role`); movimento com `expected_last_review` e `expected_due` iguais aos gravados (comparação em milissegundos) → `moved` e só `due` muda; divergente → `skipped`; cartão de outro usuário ou inexistente → `skipped` sem escrita; `review_logs` intacta; entrada que não é lista não vazia ou movimento malformado → `22023` (um `card_id` que não é uuid dá `22P02` da conversão, como documentado no doc 03); `due` nulo num movimento desfaz todos (`23502`). Teste de catálogo e isolamento continuam verdes (nenhuma tabela nova). | pgTAP |

### 4.6 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-24 | Configurações: o formulário do concurso-alvo ganha `Field` `type="date"` "Data da prova (opcional)", com a ajuda "Com a data, todo cartão passa por uma revisão nas 4 semanas antes da prova." Salvar grava; limpar grava nulo; com JavaScript, trocar o concurso limpa o campo; sem JavaScript, trocar o concurso e salvar com a data antiga apaga a data com "Concurso-alvo salvo. A data da prova foi apagada porque o concurso-alvo mudou." Erros no campo (`gb-field__error`, ligado por `aria-describedby`): "A data da prova já passou.", "A data da prova pode estar no máximo 5 anos à frente.", "Escolha o concurso-alvo antes da data.", "Informe uma data válida." Funciona sem JavaScript; teclado; axe nos dois temas; 360 px. | componente · integração · E2E (jornada 9) |
| CA-25 | Avisos (`ExamDateNotice`, `Notice` `info`) na página inicial e no topo da seção do concurso-alvo: `final_stretch` → "Reta final: faltam 9 dias para a prova de 10/03/2027." ("falta 1 dia" na véspera); `exam_day` → "Boa prova!"; `after_exam` → "A prova de 10/03/2027 já passou. Atualize o concurso-alvo ou a data." com o link "Ir para Configurações" (só na página inicial); `regular` e `no_date` → nada. Falha ao ler a data na página inicial → nenhum aviso, erro no log (a página inicial não depende dele). | componente · E2E (jornada 9) |
| CA-26 | E2E da antecipação: usuário descartável com data a 3 dias de hoje e um cartão em revisão (fábrica) com `due` daqui a 60 dias e última revisão há 40 dias; ao abrir `/review`, o `due` lido pela fábrica é o início de amanhã em Brasília (único cartão, primeiro dos 2 dias disponíveis), e a fila concluída mostra o próximo vencimento amanhã. A jornada 3 continua verde sem data. | E2E (jornada 3) |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/settings/domain/exam-date.ts` (+ teste), `index.ts` | Criar/Alterar | `FINAL_STRETCH_WEEKS`, `MAX_EXAM_DATE_YEARS_AHEAD`, `daysUntilExam`, `examPhase`, `finalStretchDays`, `validateExamDate`, `resolveExamDateOnSave` (CA-1 a CA-5). Importa o calendário de `@/modules/questions/domain` |
| domain | `src/modules/settings/domain/study-target.ts` | Alterar | `StudyTarget` ganha `targetExamDate: string \| null` |
| domain | `src/modules/review/domain/exam-schedule.ts` (+ teste), `index.ts` | Criar/Alterar | `finalPassDayIndex`, `placeForFinalPass`, `planFinalPassPull`, `applyFinalPassMoves` (CA-7 a CA-13). Importa `finalStretchDays` e `daysUntilExam` de `@/modules/settings/domain` |
| domain | `src/modules/review/domain/card-types.ts` | Alterar | `ReviewSettings` e `DEFAULT_REVIEW_SETTINGS` ganham `examDate` |
| domain | `src/modules/review/domain/scheduling.ts` (+ teste) | Alterar | `FsrsSettings` ganha `examDate`; `scheduleReview` faz um só `repeat` da `ts-fsrs` e passa o resultado por `placeForFinalPass`, com os estados das notas menores como piso (CA-6, CA-7, CA-10); `offline.ts` herda a regra (CA-19) |
| data | `src/modules/settings/data/settings-repository.ts` (+ `.int.test.ts`) | Alterar | Ler e gravar `target_exam_date` em `readStudyTarget` e `saveStudyTarget` |
| data | `src/modules/review/data/review-repository.ts` (+ `.int.test.ts`) | Alterar | `readFsrsSettings` lê `target_exam_date` (CA-17); `setCardDues` (`rpc`, blocos de 500, `WRITE_BLOCK`) |
| actions | `src/modules/settings/actions/study-target-schema.ts`, `save-study-target.ts` (+ testes) | Alterar | Campo `targetExamDate`; lê o alvo salvo, valida, resolve a limpeza, grava; mensagens; `revalidatePath('/')`, `/settings` e `/review` |
| actions | `src/modules/settings/actions/get-exam-date-notice.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor sem `'use server'` para a página inicial: `{ phase, examDate, daysLeft }` ou `null` |
| actions | `src/modules/review/actions/pull-cards-for-final-stretch.ts` (+ `.int.test.ts`) | Criar | Sem `'use server'`: planeja no domínio, grava por `setCardDues`, devolve os cartões com os vencimentos gravados; falha só registra no log (CA-14, CA-15) |
| actions | `src/modules/review/actions/get-review.ts` (+ `.int.test.ts`) | Alterar | Depois da leitura, chama a antecipação e monta a fila sobre o resultado |
| actions | `src/modules/review/actions/offline-snapshot-schema.ts` (+ teste) | Alterar | `OFFLINE_SNAPSHOT_VERSION = 2`; `settings.examDate` (CA-18) |
| actions | `rate-card.ts`, `sync-review-events.ts`, `get-offline-snapshot.ts` | Sem mudança de código | Recebem `examDate` por `readFsrsSettings`; ganham casos nos testes de integração (CA-16, CA-20, CA-21) |
| components | `src/modules/settings/components/StudyTargetForm.tsx`, `ExamDateNotice.tsx` (+ testes) | Alterar/Criar | CA-24, CA-25 |
| módulo | `src/modules/settings/index.ts` | Alterar | Exporta `ExamDateNotice` e `getExamDateNotice` |
| app | `src/app/(app)/page.tsx`, `src/app/(app)/settings/page.tsx` | Alterar | Aviso da fase |
| banco | `supabase/migrations/<timestamp>_exam_date_and_card_dues.sql`; `supabase/tests/exam_date.test.sql` | Criar | § 5.3 (CA-22, CA-23) |
| tipos | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `tests/factories/cards.ts`, `tests/e2e/data/exam-weights.ts` (data da prova), `journey-09-settings.spec.ts`, `journey-03-review.spec.ts`, `tests/e2e/pages/SettingsPage.ts` | Alterar | § 6 |

Dependências entre módulos: `review/domain` → `@/modules/settings/domain` e `@/modules/questions/domain` (permitido pelo doc 06, só pelos `domain/index.ts`). `settings/domain` → `@/modules/questions/domain` (calendário). `settings` não importa `review`: salvar a data não mexe em cartões (§ 7, atomicidade). O `settings/domain` é puro e seguro para o navegador, então a casca offline o carrega pelo `review/client.ts` sem regra nova de ESLint (conferir na implementação que o `client.ts` não puxa nada além de `domain/`).

### 5.2 Contratos
```ts
// settings/domain/exam-date.ts
export const FINAL_STRETCH_WEEKS = 4; // Q9
export const MAX_EXAM_DATE_YEARS_AHEAD = 5;
export type ExamPhase = 'no_date' | 'regular' | 'final_stretch' | 'exam_day' | 'after_exam';
/** Calendar days in America/Sao_Paulo; examDate is 'YYYY-MM-DD'. */
export function daysUntilExam(examDate: string, now: Date): number;
export function examPhase(examDate: string | null, now: Date, finalStretchWeeks?: number): ExamPhase;
/** First and last calendar day of the final stretch: examDate − 7 × weeks up to the eve. */
/** Whole calendar days between two 'YYYY-MM-DD' days (helper of scheduledDays). */
export function calendarDaysBetween(from: string, to: string): number;
/** Earliest and latest day the date field accepts: today and today + 5 years (Brasília). */
export function examDateRange(now: Date): { earliest: string; latest: string };
export function finalStretchDays(
  examDate: string, finalStretchWeeks?: number,
): { first: string; last: string };
export type ExamDateError = 'invalid_date' | 'past_date' | 'too_far' | 'requires_target';
export function validateExamDate(
  input: { examDate: string | null; targetExamId: string | null }, now: Date,
): { ok: true; value: string | null } | { ok: false; error: ExamDateError };
export function resolveExamDateOnSave(input: {
  saved: { targetExamId: string | null; targetExamDate: string | null };
  submitted: { targetExamId: string | null; targetExamDate: string | null };
}): { targetExamDate: string | null; clearedByTargetChange: boolean };

// review/domain/card-types.ts
export type ReviewSettings = { desiredRetention: number; newCardsPerDay: number; examDate: string | null };

// review/domain/scheduling.ts
export type FsrsSettings = { desiredRetention: number; examDate: string | null };

// review/domain/exam-schedule.ts
/** Day offset in [0, length) from the card id and its reps (FNV-1a); no randomness. */
export function finalPassDayIndex(cardId: string, reps: number, length: number): number;
/**
 * The library's next state, unless the review is before the final stretch and the natural due falls
 * after its last day: then due = start (America/Sao_Paulo) of a final-stretch day picked by
 * finalPassDayIndex, raised to the latest natural due of a lower rating that stays before the eve
 * (so higher ratings never come earlier), and scheduledDays follows it. Stability and difficulty
 * are never touched.
 */
export function placeForFinalPass(
  cardId: string, next: FsrsCardState, reviewedAt: Date, examDate: string | null,
  lowerRatings?: ReadonlyArray<FsrsCardState>,
): FsrsCardState;
export type FinalPassMove = {
  cardId: string; expectedLastReview: Date | null; expectedDue: Date; due: Date;
};
/**
 * Non-new cards due after the last final-stretch day and last reviewed before its first day, spread
 * in due order (then id) over the days from max(tomorrow, first) to last. Empty when no day is left.
 */
export function planFinalPassPull(
  cards: ReadonlyArray<StoredCard>, examDate: string | null, now: Date,
): ReadonlyArray<FinalPassMove>;
export function applyFinalPassMoves(
  cards: ReadonlyArray<StoredCard>, moves: ReadonlyArray<FinalPassMove>,
): ReadonlyArray<StoredCard>;
```

```ts
// settings/actions/study-target-schema.ts (campo novo)
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const studyTargetSchema = z.object({
  targetExamId: /* como hoje */,
  targetNoticePublished: /* como hoje */,
  targetExamDate: z.union([z.literal('').transform(() => null), z.string().regex(ISO_DATE)]),
});
export type StudyTargetFormState =
  | { status: 'idle' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string; fieldErrors?: { targetExamDate?: string } };

// review/actions/offline-snapshot-schema.ts
export const OFFLINE_SNAPSHOT_VERSION = 2;
// settings: z.strictObject({ desiredRetention, newCardsPerDay, examDate: z.string().regex(ISO_DATE).nullable() })

// review/data/review-repository.ts
export type CardDueStatus = 'moved' | 'skipped';
export function setCardDues(
  client: DbClient, moves: ReadonlyArray<FinalPassMove>,
): Promise<WriteResult<ReadonlyArray<{ cardId: string; status: CardDueStatus }>>>;

// review/actions/pull-cards-for-final-stretch.ts
/** Writes the plan and returns the cards with the dues as stored; on failure, logs and returns them unchanged. */
export function pullCardsForFinalStretch(
  client: DbClient, cards: ReadonlyArray<StoredCard>, examDate: string | null, now: Date,
): Promise<ReadonlyArray<StoredCard>>;

// settings/actions/get-exam-date-notice.ts
export type ExamDateNoticeData = { phase: Exclude<ExamPhase, 'no_date' | 'regular'>; examDate: string; daysLeft: number };
export function getExamDateNotice(client: DbClient, userId: string, now: Date): Promise<ExamDateNoticeData | null>;
```

**Fluxo de `getReview`:** `syncPendingCards` (como hoje) → lê cartões, logs de hoje e configurações (com `examDate`) → `pullCardsForFinalStretch` (só escreve se o plano não for vazio; aplica em memória o que foi `moved`) → `buildReviewQueue` sobre o resultado → resto como hoje. O retrato offline é baixado por `/review` depois da renderização (`OfflineSync`), então já lê os vencimentos antecipados; `getOfflineSnapshot` continua só de leitura.

**Fluxo de `saveStudyTarget`:** Zod → `requireUser` → lê o alvo salvo (`readStudyTarget`) → `validateStudyTarget` (edital) → `resolveExamDateOnSave` → `validateExamDate` (com `now`), só quando a data resolvida é nova ou editada (diferente da salva): a data já gravada e mantida não é validada de novo, para que salvar o edital depois da prova não falhe → confere que o concurso está ativo (como hoje) → `saveStudyTarget` (uma linha de `settings`, um `update`) → mensagem de sucesso, com o complemento da limpeza quando houver.

**Onde a data entra na sincronização:** `syncReviewEvents` já lê `readFsrsSettings` a cada lote e passa o resultado a `reconcileReviewEvents`, que chama `scheduleReview(cardId, base, rating, event.reviewedAt, settings)`. Com `examDate` em `FsrsSettings`, o servidor usa a data atual e o dia do `reviewedAt`, sem mudar a ordem (`sortPending`), o encadeamento por cartão nem a idempotência (`already_applied` por `review_logs.id`).

**`index.ts` dos módulos:** `settings` passa a exportar `ExamDateNotice`, `getExamDateNotice` e o tipo `ExamDateNoticeData`; `settings/domain/index.ts` exporta as funções da § 5.2. `review` não muda a API pública; `review/domain/index.ts` exporta as funções de `exam-schedule.ts`.

### 5.3 Banco
Migração `supabase/migrations/<timestamp>_exam_date_and_card_dues.sql` (aditiva; compatível com o código em produção, que não lê a coluna nem chama a função):

```sql
-- Exam date of the target exam and the write that brings card dues into the final stretch (SPEC-019).
alter table settings add column target_exam_date date;
alter table settings add constraint settings_exam_date_requires_target
  check (target_exam_id is not null or target_exam_date is null);
comment on column settings.target_exam_date is
  'Calendar day (America/Sao_Paulo) of the target exam; drives the final stretch of the review (docs/04).';
```

**Função `set_card_dues(p_moves jsonb) returns table (target_card_id uuid, status text)`** (ADR-021): `security invoker`, `search_path = public, pg_temp`, `execute` revogado de `public`, `anon` e `service_role` e concedido a `authenticated`. Recebe uma lista não vazia de `{card_id, expected_last_review, expected_due, due}`, na ordem recebida, numa transação:
1. `update cards set due = <due> where id = card_id and date_trunc('milliseconds', last_review) is not distinct from date_trunc('milliseconds', expected_last_review) and date_trunc('milliseconds', due) = date_trunc('milliseconds', expected_due)`, mesma comparação em milissegundos de `apply_review_events`.
2. Atualizou → `moved`; não atualizou (cartão mudou, alheio ou inexistente) → `skipped`. Não distingue alheio de mudado: a antecipação não informa nada ao usuário.
3. Entrada que não é lista não vazia ou movimento sem as quatro chaves → `22023`; violação de restrição desfaz tudo.

Não escreve em `review_logs` (antecipar não é revisão) nem em outras colunas de `cards`. **RLS:** nada muda (`owner_settings`, `owner_cards`). **Índices:** nenhum; a leitura de `/review` já lê todos os cartões do usuário. **Visões:** nenhuma muda. **Catálogo:** sem tabela nova. **pgTAP:** `supabase/tests/exam_date.test.sql` (CA-22, CA-23), com usuários fictícios em `auth.users`, como os demais.

### 5.4 Interface
- **Configurações, bloco "Concurso-alvo":** `Field` `type="date"` depois da caixa do edital, com `min` = hoje em Brasília e `max` = hoje + 5 anos (só ajuda do navegador; quem valida é o servidor), ajuda e erro no campo; com JavaScript, desabilitado sem concurso-alvo (como a caixa do edital) e limpo ao trocar de concurso; sem JavaScript, habilitado, e o servidor responde com a mensagem. Botão continua "Salvar concurso-alvo". `ExamDateNotice` acima do formulário quando a fase pede.
- **Página inicial:** `ExamDateNotice` antes do parágrafo atual; o `h1` "Início" não muda.
- **Revisão:** nenhuma mudança visual; os intervalos dos botões já mostram o antecipado (CA-10).
- **Estados:** sucesso e erro do formulário como hoje (`Notice` `success`/`error`, erro no campo); aviso de fase em `Notice` `info`, com texto (não só cor); falha ao ler a fase na página inicial → sem aviso.
- Nenhum componente novo no design system: `Field`, `Notice` e `PageSection` existentes.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
**Doc 04 — seção nova "Data da prova e reta final"** (texto com as recomendações de Q6 a Q11):
> - A data da prova é opcional e exige concurso-alvo. Trocar o concurso-alvo apaga a data, salvo se uma data nova for informada junto.
> - **Reta final:** são as últimas [4] semanas antes da prova, da data menos 28 dias até a véspera.
> - **Revisão na reta final:** todo cartão já estudado passa por pelo menos uma revisão na reta final. Se uma revisão feita antes da reta final marcaria o próximo vencimento para depois da véspera da prova, o vencimento vai para um dia da reta final, escolhido de forma fixa pelo cartão para espalhar a carga. Revisões feitas na reta final, no dia da prova ou depois seguem o FSRS sem mudança. Os cartões já agendados para depois da véspera, ao definir ou antecipar a data, são distribuídos em ordem de vencimento pelos dias da reta final que faltam. O vencimento original não é guardado.
> - **Reta final no estudo do dia (módulo 4):** (1) o ciclo não escolhe assunto sem nenhuma resposta e sem cartões; entre os já estudados, a escolha segue a urgência; (2) o teto de revisões sobe de 40% para [60%] do tempo do dia; o que sobrar volta para questões do assunto da vez; (3) o limite de cartões novos por dia continua valendo. **Simulados (módulo 5):** [2] por semana no formato da banca do concurso-alvo, contra [1] fora da reta final.
> - **Depois da prova:** a aplicação avisa que a data passou e pede para atualizar o concurso-alvo ou a data.

**Doc 04 — § Sessão diária:** "Na reta final, o teto de revisões passa a [60%] (ver Data da prova e reta final)." **§ Revisão (FSRS):** "Revisões feitas sem conexão seguem a regra da reta final com a data atual do servidor e o dia em que foram feitas."
**Doc 03:** `settings.target_exam_date`, o `check` `settings_exam_date_requires_target`, a função `set_card_dues` e a migração na lista; a descrição de `exam_date.test.sql`.
**Doc 07 § Casos obrigatórios:** "Data da prova (SPEC-019): dias até a prova na virada do dia em Brasília; fase em 28/29 dias, dia da prova e depois; validação (hoje, passada, 5 anos, sem concurso); vencimento na reta final antes, no primeiro instante e dentro dela, com as quatro notas e *fuzz*; sem data igual à `ts-fsrs`; espalhamento determinístico; antecipação idempotente, sem dia disponível e com cartão novo, suspenso e já revisto; offline com data mudada depois do retrato." Jornadas 3 e 9 com o acréscimo.
**Doc 08:** data da prova → `target_exam_date`; reta final → final stretch; fase da prova → exam phase (`no_date`, `regular`, `final_stretch`, `exam_day`, `after_exam`); revisão na reta final → final pass; antecipar para a reta final → pull for the final stretch; dia da reta final → final-stretch day; vencimento da reta final → final-pass due.
**SPEC-010:** nota na § 5.2.6 e na P-6 apontando esta spec (o teto passa a ser a regra daqui, alimentada pela data relevante de cada cartão), feita quando a SPEC-010 for revista.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `exam-date` (bordas de fuso, 28/29 dias, validação, limpeza), `exam-schedule` com `ts-fsrs` real (antes, no primeiro instante e dentro da reta final; quatro notas; *fuzz*; aprendizado em minutos; espalhamento; antecipação), `scheduleReview` sem data (regressão), `replayPendingReviews` × `reconcileReviewEvents`, esquemas Zod do formulário e do retrato | CA-1 a CA-13, CA-18, CA-19 |
| Componente | `StudyTargetForm` com data (com e sem JavaScript por `asServerAction`), `ExamDateNotice` nas fases | CA-24, CA-25 |
| Integração | `saveStudyTarget` (gravar, limpar, trocar concurso), `getExamDateNotice`, `readFsrsSettings`, `getReview` com antecipação (escrita, idempotência, falha silenciosa), corrida com nota, `rateCard`, `syncReviewEvents` (data mudada, evento antigo, ordem, reenvio, antecipação entre retrato e envio), rota do retrato | CA-5, CA-14 a CA-18, CA-20, CA-21, CA-24 |
| pgTAP | `exam_date.test.sql`: coluna, `check`, RLS, `set_card_dues` | CA-15, CA-22, CA-23 |
| E2E | **Jornada 9:** data da prova salva, limpa, apagada ao trocar o concurso (com e sem JavaScript), erros no campo e aviso depois da prova (data gravada no passado pela fábrica, porque o relógio do navegador não muda), teclado, axe, 360 px. **Jornada 3:** antecipação ao abrir `/review` (CA-26) e regressão sem data. **Jornada 11:** continua verde (o retrato sobe de versão) | CA-24 a CA-26 |

O E2E não muda o relógio: datas e vencimentos são relativos ao instante do teste, e as bordas de horário ficam nos unitários.

## 7. Plano de implantação e riscos

### 7.1 Implantação (a migração em produção é feita pelo dono)
1. Banco local: migração, `npm run db:reset`, `npm run db:test`, `npm run db:types`.
2. Domínio, `data/`, `actions/` e interface, com os testes da § 6; revisão de código.
3. **Antes do merge, o dono aplica a migração no remoto** (`npm run db:push`, `docs/operacao/implantacao.md`) e roda `npm run db:test:remote`. A migração é aditiva: coluna anulável, `check` que vale para todas as linhas atuais (todas sem data) e função nova; o código em produção continua funcionando.
4. Merge → implantação na Vercel. Depois, o dono grava a data em Configurações e abre `/review` uma vez com rede; a antecipação roda nesse momento.
5. Retrato: aparelhos com retrato de versão 1 descartam e baixam de novo na próxima abertura de `/review` com rede. As revisões pendentes (fila separada no IndexedDB) não se perdem.

### 7.2 Riscos e alternativas descartadas
- **Botões iguais ou no mesmo dia.** Quando o vencimento natural de várias notas passa da véspera, elas mostram o mesmo intervalo (a estabilidade gravada continua diferente). A primeira versão deixava o dia sorteado cair antes do vencimento natural de uma nota menor ("Fácil" antes de "Difícil"); a revisão de código achou o caso e o dia de destino passou a respeitar esse piso (CA-7).
- **Acúmulo na véspera (motivo de Q6).** Com o teto da versão aprovada (vencimento natural depois da prova → corte no limite), toda revisão de cartão maduro feita nos meses antes da prova cai no mesmo dia. Com alguns milhares de cartões e a fila sem teto (SPEC-023 Q3), a véspera teria centenas de revisões. A proposta espalha pelos 28 dias pelo id do cartão e deixa as revisões feitas dentro da reta final seguirem o FSRS: como a `ts-fsrs` agenda o vencimento para quando a retenção cai à desejada [0,90], um cartão revisto na reta final e com vencimento depois da prova ainda chega à prova com retenção ≥ 0,90 (o argumento da SPEC-010 § 5.2.6).
- **Atomicidade entre salvar a data e antecipar.** Descartado gravar as duas coisas numa só função (`settings` + `cards`): exigiria que `settings` dependesse de `review` e calcular os movimentos no formulário. A antecipação é idempotente e roda ao abrir `/review` (antes de montar a fila e antes de o retrato ser baixado), então uma falha se corrige na abertura seguinte, como a reconciliação de cartões pendentes. Enquanto ela não roda, nada se perde: os cartões afetados só venceriam depois da reta final. Cada bloco de 500 movimentos é atômico; blocos já gravados não precisam ser desfeitos.
- **Corrida entre antecipação e nota.** A trava por `last_review` e `due` lidos faz a nota vencer (CA-15); a nota já sai com a regra da reta final, então o cartão não fica depois da véspera.
- **Mudança da data depois da antecipação: o vencimento original se perde.** Adiar ou remover a data deixa os cartões antecipados mais cedo do que o FSRS marcaria: custa uma revisão adiantada por cartão; a estabilidade não é prejudicada, porque o FSRS a atualiza pelo intervalo real. Antecipar a data roda de novo o plano com a reta final nova. Guardar o vencimento original (coluna `cards.due_before_final_stretch` e restauração ao adiar) foi descartado na recomendação de Q10: estado novo para desfazer algo cujo custo é pequeno e que se corrige na revisão seguinte.
- **Evento offline com data antiga.** A regra usa o dia do `reviewedAt` (determinismo e igualdade entre prévia e gravação), não o instante do envio. Um evento feito antes da reta final e enviado depois pode ganhar um vencimento no passado e aparecer como atrasado (CA-20); feito antes da prova e enviado depois dela, cai num dia antes da prova e aparece logo. Aceito: é raro e não perde a revisão. A prévia offline usa a data do retrato; se o dono mudar a data depois, o intervalo mostrado no aparelho pode diferir do gravado até o próximo retrato. A sincronização continua idempotente e encadeada por cartão, porque a regra fica dentro de `scheduleReview`.
- **Retrato de versão 2.** Um aparelho cuja casca antiga ainda está no cache e que recebe um retrato novo (ou o contrário) descarta o retrato e fica sem cartões offline até abrir `/review` com rede. As revisões pendentes não se perdem. Alternativa descartada: campo opcional sem subir a versão, que contraria a regra da SPEC-021 § 5.5 e tem o mesmo problema com o `strictObject` da casca antiga.
- **`ts-fsrs` muda entre versões.** A regra não usa `maximum_interval` (que troca 0 por 36.500 e é passado pelo desempate Bom/Fácil); mexe só em `due` e `scheduledDays` do resultado. O teste com a biblioteca real (CA-7, CA-8) pega mudança de comportamento numa atualização.
- **`scheduledDays` depois da antecipação.** A antecipação muda só `due`; `scheduled_days` fica com o intervalo da última nota. A `ts-fsrs` 5.4.2 não usa esse campo para calcular o próximo estado (só o copia no log); conferir de novo se a biblioteca for atualizada.
- **Fuso.** "Hoje", dias até a prova, primeiro e último dia da reta final e o instante 00h00 de cada dia de destino usam `calendarDate`/`calendarDayStart` de Brasília; o servidor roda em UTC. A data da prova é `date` (sem hora) no banco e `'YYYY-MM-DD'` no código, nunca convertida para instante sem `calendarDayStart`.
- Descartadas também: guardar a data em `exams` (referência global; ADR-011); data por concurso em tabela pessoal (só o concurso-alvo importa até a SPEC-009); a antecipação no envio do formulário de Configurações (acoplaria `settings` a `review` sem ganho, ver atomicidade).

## 8. Perguntas em aberto

### 8.1 Respondidas pelo dono em 2026-11-30 (versão aprovada)
| # | Pergunta | Resposta | Situação nesta revisão |
|---|---|---|---|
| Q1 | Duração da reta final | 4 semanas | Reaberta em Q9 (conflito com a SPEC-010 Q-14) |
| Q2 | Teto de revisões na reta final | 60% | Mantida (módulo 4) |
| Q3 | Limite do vencimento | Início do dia da prova | Reaberta em Q8 (efeito novo com a SPEC-023 Q5) |
| Q4 | Simulados por semana na reta final | 2 | Mantida (módulo 5) |
| Q5 | Implementar agora ou com o módulo 4 | Agora | Mantida |

### 8.2 Novas (respondidas pelo dono em 2026-12-17: a recomendação de todas)
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q6 | Qual é a regra da data da prova na revisão? | (a) **como aprovada:** nenhum vencimento depois do limite; toda revisão cujo próximo vencimento passaria dele é cortada no limite; (b) **uma revisão garantida na reta final:** revisão feita antes da reta final que marcaria o próximo vencimento para depois da véspera vai para um dia da reta final, espalhado pelo cartão; revisões dentro da reta final seguem o FSRS; (c) nenhuma regra na revisão (só a fase e os avisos) | **(b)**: com (a), todos os cartões maduros revistos nos meses anteriores se acumulam no mesmo dia (centenas de revisões na véspera, sem teto na fila); com (b), a carga se espalha pelos 28 dias, cada cartão tem uma revisão perto da prova e quem já revisou na reta final chega à prova com retenção ≥ 90%; (c) desperdiça a data | **Sim** |
| Q7 | Antecipar os cartões já agendados para depois da véspera quando a data é definida ou antecipada? | (a) sim, distribuindo pelos dias da reta final que faltam; (b) não; vale só para as revisões seguintes (SPEC-023 Q10 c e SPEC-010 P-6 a) | **(a)**: sem ela, cartões com vencimento distante (meses) nunca passam pela reta final, o que contraria Q6 (b); o custo é só tempo de revisão. **Revê a sua resposta à Q10 da SPEC-023** ("sem antecipação até a SPEC-010 decidir a P-6") e decide a P-6 da SPEC-010 | **Sim** |
| Q8 | Último dia em que uma revisão pode cair antes da prova | (a) o dia da prova (a resposta de Q3): o cartão aparece na manhã da prova; (b) a véspera; quem revisa na véspera segue o FSRS | **(b)**: com a regra atual da fila (revisão vence no **dia**, SPEC-023 Q5), o corte em 00h00 do dia da prova faz o cartão aparecer só no dia da prova, que a SPEC-010 (P-1) trata como dia sem estudo | **Sim** |
| Q9 | Duração da reta final | (a) 4 semanas (sua resposta na SPEC-019 Q1); (b) 14 dias (sua resposta na SPEC-010 Q-14); (c) as duas: 4 semanas para a revisão, 14 dias para o ciclo | **(a)**, uma só constante para a revisão, o ciclo e os avisos: 28 dias espalham melhor a revisão garantida (cerca de metade das revisões por dia em relação a 14) e um ciclo inteiro dos assuntos de maior urgência cabe em 4 semanas; (c) teria duas "retas finais" com o mesmo nome. A SPEC-010 CA-34 muda de 14 para 28 dias | **Sim** |
| Q10 | Guardar o vencimento original dos cartões antecipados para devolvê-lo se a data for adiada ou removida? | (a) não guardar; (b) guardar numa coluna nova e devolver se o cartão não tiver sido revisto | **(a)**: o custo de não devolver é uma revisão adiantada por cartão, e a estabilidade não piora; (b) acrescenta coluna, regra e teste para um caso raro | Não, salvo se (b) (muda a migração) |
| Q11 | Trocar o concurso-alvo apaga a data (resposta de 2026-11-30). E se uma data nova vier junto? | (a) apaga só se a data enviada for a mesma já salva (não editada); com JavaScript, o campo é limpo ao trocar; (b) apaga sempre e exige salvar de novo com a data nova | **(a)**: evita salvar duas vezes e, sem JavaScript, ainda impede que a data do concurso antigo fique no novo | Não |
| Q12 | Seção "Revisão" em Configurações (retenção desejada e novos por dia), que a SPEC-023 Q12 deixou para "a SPEC-019"? | (a) fora, numa spec própria; (b) junto desta | **(a)**: nenhuma regra desta spec depende dela, e a revisão já tem os padrões 0,90 e 20 | Não |

### 8.3 Divergências entre documento e código
| # | Onde | Divergência | Encaminhamento |
|---|---|---|---|
| D-1 | Versão aprovada § 2 e § 5.1 | Dizia que a `ts-fsrs` não estava instalada; está, em 5.4.2 (`package.json`). | Corrigido nesta revisão. |
| D-2 | SPEC-019 Q1 × SPEC-010 Q-14 | 4 semanas × 14 dias, ambas respondidas pelo dono. | Q9. |
| D-3 | SPEC-019 (aprovada) × SPEC-023 Q10 (c) × SPEC-010 P-6 (a) | Antecipar × não antecipar. | Q7. |
| D-4 | SPEC-019 Q3 × SPEC-023 Q5 e doc 04 § Revisão (FSRS) | Limite em 00h00 do dia da prova × revisão que vence no dia: o cartão cortado aparece só no dia da prova. | Q8. |
| D-5 | SPEC-023 § 5.2 e SPEC-021 § 5.5 | Descrevem o encaixe como `maximum_interval` + `capDueBeforeExam`. O desenho novo mexe só no resultado (`placeForFinalPass`), no mesmo ponto (`scheduleReview`). | Nenhuma mudança de código nelas; a SPEC-021 § 5.5 continua válida (versão do retrato, data atual na sincronização, antecipação sem `stale`). |
| D-6 | SPEC-010 § 5.2.6 | `computeMaximumInterval` e `buildFsrsParameters` em `planner/domain`; esta spec põe a regra em `review/domain`. | Revisar a SPEC-010 quando ela for retomada (§ 2.1). |
| D-7 | doc 04 | Não tem a seção "Data da prova e reta final"; o texto aprovado em 2026-11-30 não foi aplicado (nada implementado). | Aplicar o texto da § 5.5 com a implementação. |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. Revê a SPEC-005 P-3 a pedido do dono (campo agora; uso com os módulos 3, 4 e 5). |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-17 | Revisão pelo `arquiteto` depois da SPEC-023 e da SPEC-021 (Emendas 1 e 2) concluídas; volta a `rascunho`. (1) Escopo: entram a regra ao avaliar (dentro de `scheduleReview`, valendo online, offline e na sincronização), a antecipação dos já agendados ao abrir `/review` (função `set_card_dues`, trava por `last_review` e `due`) e a data no retrato (versão 2). (2) Regra proposta: uma revisão garantida na reta final, espalhada pelo cartão, no lugar do corte no limite (Q6), terminando na véspera (Q8). (3) Perguntas novas Q6 a Q12; Q1 e Q3 reabertas por conflito com a SPEC-010 Q-14 e a SPEC-023 Q5; Q7 revê a SPEC-023 Q10 (c). (4) Fronteira com a SPEC-010 e o doc 04 (§ 2.1); divergências D-1 a D-7. (5) `validateExamDate` recebe o concurso; `resolveExamDateOnSave` novo (Q11); `finalStretchDays` novo; `capDueBeforeExam`, `examIntervalCap` e `pullCardsBeforeExam` substituídos por `placeForFinalPass`, `finalPassDayIndex` e `planFinalPassPull`. (6) Plano de implantação (migração no remoto pelo dono antes do merge). (7) CA-1 a CA-26 substituem os antigos CA-1 a CA-10. |
| 2026-12-17 | O dono aprova a revisão com as recomendações de Q6 a Q12 (Q6 b, Q7 a, Q8 b, Q9 a, Q10 a, Q11 a, Q12 a). Implementação iniciada. |
| 2026-12-17 | Correções na implementação: (1) o exemplo de fuso do CA-4 contradizia o CA-1; (2) no fluxo de `saveStudyTarget`, a data é resolvida antes de validada e só a data nova ou editada é validada, senão o CA-5 e a Q11 falhariam sem JavaScript. |
| 2026-12-17 | CA-16 reescrito: `review_logs` guarda o estado anterior à nota, não o antecipado. |
| 2026-12-18 | Revisão de código: CA-7 ganha a ordem dos botões (o dia de destino respeita o vencimento natural das notas menores); CA-23 documenta `22P02`; contrato ganha `calendarDaysBetween` e `examDateRange`; § 7.2 registra o caso dos botões iguais. |
| 2026-12-18 | Segunda revisão (aprovada com ressalvas de documentação, aplicadas): `placeForFinalPass` ganha o 5º parâmetro `lowerRatings` (piso pelo vencimento natural das notas menores, no instante exato); `scheduleReview` usa um só `repeat`; CA-7 ajustado. Spec concluída. |
