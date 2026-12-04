# SPEC-013 — Painel de desempenho unificado

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/dashboard` (novo); regras de sinal em `src/modules/replanning/domain/signals/` (módulo da SPEC-011, nome provisório); `design/` · **ADRs relacionados:** ADR-003, ADR-006, ADR-007, ADR-010, ADR-011, ADR-012, ADR-014 (proposto), ADR-015 (proposto), ADR-019 (proposto)

## 1. Objetivo
Entregar o módulo 7 da nova visão: um painel que mostra o desempenho real do usuário juntando o que ele respondeu no Gabarita (`answers`) e o que praticou fora (`external_practice`, SPEC-014), cada origem separada e as duas combinadas com o peso λ. Além de mostrar, o painel define as regras puras e testadas que transformam esses números em **sinais para o replanejamento** (SPEC-011): cumprimento baixo do plano, fila de revisão acima do teto e cobertura insuficiente até a prova. A regra de queda de desempenho é a mesma da SPEC-011, numa implementação só.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Painel: acerto por assunto e banca, assuntos em queda, cumprimento do cronograma | `docs/01-visao-e-escopo.md` § Módulos do MVP, módulo 7; análise § 3.1 ("o módulo 7 inclui o dado externo") | Amplia com cargo, tendência semanal, erros frequentes, revisões em dia e cobertura até a prova. |
| Taxa de acerto firme: acerto com `guess` não conta; janela de 60 dias | `docs/04-regras-de-estudo.md` § Domínio; `v_topic_performance` | O painel usa a mesma definição para a origem Gabarita. Resposta em branco conta como respondida e não como acerto nem como erro (comportamento da visão; SPEC-004 P-7). |
| Taxa combinada `(firme_int + λ × acertos_ext) / (respondidas_int + λ × feitas_ext)`, λ = 0,5; janela de 60 dias pelo fim do período | `docs/estudos/viabilidade-tec-concursos.md` § 8; SPEC-014; Q-20 | A função é uma só, no domínio de `topics` (onde a SPEC-014 a coloca, junto com `computeMastery`). O painel a importa por `@/modules/topics/domain`; não reimplementa. |
| Painel mostra as duas origens separadas e a combinada | Relatório da TEC § 8 | Em toda métrica de acerto há três números: Gabarita (acerto firme), externa (acerto, sem confiança) e combinada. |
| Gabarita × TEC não se sobrepõem | Relatório da TEC § 7.3 | Nenhuma deduplicação entre `answers` e `external_practice`. Provisórias substituídas por importação seguem a regra da SPEC-014 (`resolveExternalPractice`), aplicada antes de qualquer métrica. |
| Queda de desempenho; só dispara com pelo menos 10 respostas **internas** no período | SPEC-011; relatório da TEC § 8 | Uma implementação só, no domínio do replanejamento (SPEC-011). O painel marca "em queda" exatamente os assuntos que essa função aponta. Parâmetros, janela e limiar são os da SPEC-011; esta spec não os repete. |
| Urgência, prioridade com pesos relativos normalizados; "nenhum peso > 0 → sem prioridade" | `docs/04` § Prioridade; ADR-015; análise § 3.3 | A cobertura ponderada usa a prioridade do usuário. Sem prioridade, a métrica de cobertura mostra o estado "configure seus alvos" (§ 5.4). |
| Assunto coberto; método reverso; calendário, horizonte, data da prova; reta final | SPEC-010; análise Q-14, Q-16 | O painel usa `isTopicCovered` e a capacidade do calendário da SPEC-010. Não redefine "coberto". |
| Ordem de sacrifício; revisões nunca somem; eventos de replanejamento; modo recuperação | SPEC-011 | Os sinais desta spec só **propõem**; quem cria o evento, mostra "o que mudou e por quê" e aplica é a SPEC-011. Se a SPEC-011 não definir "modo recuperação", ver Q-D3. |
| Teto de 40% do tempo do dia para revisões | `docs/04` § Sessão diária | É o teto da regra de fila (60% na reta final, se a Q-14 for aceita). |
| Fuso do usuário; o domínio recebe a data local | Análise R-13; doc 06 (tempo injetado) | Semana de segunda a domingo no fuso do perfil (padrão `America/Sao_Paulo`, SPEC-009). O domínio recebe `today` (data local) e `now`. |
| Sem copiar questões de terceiros | Relatório da TEC § 2 (cláusula 20.1) e § 5 | "Erros mais frequentes" é agregado por assunto e subtópico. O painel nunca mostra enunciado, nem do Gabarita (o painel não é tela de revisão) nem de fora. |
| Componente novo entra em `design/` antes do código; AA; ícone + texto; 360 px | `docs/05-identidade-visual.md`; doc 06 § Interface | Gráficos em SVG desenhado pelo próprio componente, cada um com tabela alternativa. |
| Regra de negócio só em `domain/`; agregação simples em visão com `security_invoker` | doc 06; ADR-011; `v_topic_performance` como precedente | Visões só somam por dia (sem regra). Janelas, combinação com λ, limiares e sinais ficam no domínio. |

## 3. Escopo
**Dentro:**
1. **Rota `/dashboard`** ("Painel"), item na barra lateral (ADR-012), com seções: Resumo, Acerto, Tendência, Assuntos em queda e erros frequentes, Plano, Revisões, Cobertura até a prova.
2. **Métricas** (tabela de § 5.2, com janela e comportamento sem dados de cada uma):
   - acerto por assunto, por banca e por cargo, em três colunas (Gabarita, externa, combinada); banca e cargo ausentes no dado externo ficam em "não informada" e "não informado";
   - tendência semanal (12 semanas);
   - assuntos em queda (regra da SPEC-011) e erros mais frequentes por assunto e subtópico;
   - cumprimento do plano por semana (planejado × realizado, em minutos e em questões);
   - revisões em dia: vencidas, atrasadas, taxa de retenção, fila × teto nos últimos 14 dias;
   - cobertura até a prova: cobertura ponderada pela prioridade, capacidade restante, ritmo necessário e o que fica de fora.
3. **Regras de sinal** (puras, testadas), entregues por esta spec no domínio do replanejamento e consumidas pela SPEC-011:
   - S-1 queda de desempenho: a função da SPEC-011, só reaproveitada;
   - S-2 cumprimento < [60%] em [2] semanas fechadas seguidas → propor reduzir a disponibilidade declarada;
   - S-3 fila de revisão acima do teto em [3] dias seguidos → propor modo recuperação;
   - S-4 projeção de cobertura insuficiente → avisar e listar o que fica de fora pela ordem de sacrifício.
4. **Banco:** visões agregadas por dia (`v_answer_daily_stats`, `v_review_daily_stats`) e a tabela pessoal `review_queue_snapshots` (§ 5.3).
5. **Design system:** `StatTile`, `ChartFigure` (gráfico + tabela alternativa), `TrendChart`, `PlanBars`, `CoverageMeter`, registrados em `design/` e no doc 05 antes do código.
6. Documentação na implementação: doc 01 (módulo 7), doc 03 (visões e tabela), doc 04 (seção nova "Sinais do painel"), doc 05, doc 07 (jornada nova), doc 08 (termos novos, § 7), `CHANGELOG.md`.

**Fora (fica para depois):**
- Desempenho em simulados e discursivas (dependem dos módulos 5 e 6 e do banco de questões, análise A-1).
- Comparação com outros usuários ou ranking (dado de terceiros; fora da visão).
- Exportar o painel (a exportação de dados da conta é da SPEC-015).
- Notificação por e-mail dos sinais (cota de e-mail, análise R-5).
- Otimização dos parâmetros do FSRS com o histórico (ADR-003, futuro).

**Dependências:** SPEC-010 (calendário, capacidade, `isTopicCovered`, itens com quantidade planejada de questões) e SPEC-011 (eventos, ordem de sacrifício, regra de queda) em produção. Sem a SPEC-014, a origem externa fica vazia e o painel mostra só o Gabarita, sem quebrar. Pela análise A-1, o banco de questões pode não existir: a origem Gabarita pode ficar vazia por muito tempo, e todas as métricas tratam isso.

## 4. Critérios de aceite

Valores entre colchetes são parâmetros (Q-D1). Datas de exemplo: `today = 2026-12-03` (quinta-feira), semana atual de 2026-11-30 a 2026-12-06.

### 4.1 Métricas de acerto (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado no assunto `redes`, nos últimos 60 dias, 20 respostas internas com 12 acertos firmes (e 2 acertos com `guess`) e um lote externo de 120 feitas e 84 acertos com fim do período em 2026-11-30, quando calculo `buildAccuracyByTopic` com λ = 0,5, então Gabarita = 60% (12/20), externa = 70% (84/120) e combinada = 67,5% ((12 + 42) / (20 + 60)). | unitário |
| CA-2 | Dado um lote externo com fim do período em 2026-10-04, quando calculo com `today = 2026-12-03`, então ele entra (dia 60); com fim em 2026-10-03, não entra (dia 61); uma resposta interna com `answered_at` exatamente 60 dias antes de `now` entra e uma de 60 dias e 1 segundo, não. | unitário |
| CA-3 | Dado respostas internas da banca `fcc` e um lote externo **sem banca**, quando calculo `buildAccuracyByBoard`, então a linha FCC tem Gabarita preenchida, externa "—" e combinada igual à Gabarita; o lote externo aparece na linha "Banca não informada", só na coluna externa e na combinada; nenhuma banca recebe dado externo sem banca. | unitário |
| CA-4 | Dado respostas internas de questões cuja prova está ligada a um cargo de nível `analyst` e outras sem cargo conhecido, e lotes externos (sempre sem cargo), quando calculo `buildAccuracyByPosition`, então há as linhas "Analista", "Cargo não informado (Gabarita)" e "Cargo não informado (externa)"; a combinada só existe na linha de cargo conhecido quando houver dado das duas origens. | unitário |
| CA-5 | Dado um assunto com 7 respostas efetivas (`respondidas_int + λ × feitas_ext`), abaixo do mínimo de [10], quando monto a linha, então o percentual vem como `{ kind: 'insufficient', answered: 7 }` e a tela mostra "Poucos dados (7)" em vez do número; com 10, mostra o percentual. | unitário + componente |
| CA-6 | Dado uma prática provisória de 20 questões em `redes` no dia 2026-11-20 e uma importação de `redes` cobrindo 2026-11-01 a 2026-11-30, quando as métricas são calculadas, então a provisória não entra em nenhuma métrica (substituída pela importação, SPEC-014); apagada a importação, a provisória volta a contar. | unitário |
| CA-7 | Dado um lote externo cujo rótulo está "sem assunto" (sem mapeamento, SPEC-014), quando calculo o acerto por assunto, então ele não entra em nenhum assunto, mas entra no total externo e numa linha "Sem assunto" com o número de questões e o link "Mapear rótulos" para a SPEC-014. | unitário + componente |

### 4.2 Tendência, queda e erros
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-8 | Dado respostas internas em 2026-11-23 (domingo, 23h50 no fuso `America/Sao_Paulo`, 02h50 UTC de segunda) e em 2026-11-24 (segunda), quando calculo `buildWeeklyTrend`, então a primeira fica na semana de 2026-11-17 e a segunda na de 2026-11-24; são 12 semanas fechadas mais a atual, marcada "parcial". | unitário |
| CA-9 | Dado lotes externos com período de 7 dias (2026-11-16 a 2026-11-22) e de 30 dias (2026-11-01 a 2026-11-30), quando calculo a tendência, então o de 7 dias entra inteiro na semana do fim do período; o de 30 dias (mais que [14] dias) fica fora da série semanal e a tela informa "1 lote longo fora da tendência" (ele continua contando nos 60 dias de CA-1). | unitário + componente |
| CA-10 | Dado uma semana sem nenhuma resposta, quando monto a tendência, então o ponto é `null` (lacuna na linha, "sem respostas" na tabela), nunca 0%. | unitário + componente |
| CA-11 | Dado as entradas de desempenho de 3 assuntos, quando o painel monta "Assuntos em queda", então a lista é exatamente a devolvida pela função de queda da SPEC-011 com as mesmas entradas (teste com as fixtures da própria SPEC-011); nenhum outro código decide queda (o teste de arquitetura confere que `dashboard/domain` não define função de queda). | unitário |
| CA-12 | Dado nos últimos 60 dias 9 erros internos e 30 erros externos (λ = 0,5) no subtópico "IPv6" e 20 erros internos sem subtópico no assunto `seg_infra`, quando calculo `buildFrequentErrors`, então a ordem é "IPv6" (peso 9 + 0,5 × 30 = 24) e depois `seg_infra` (20); cada linha traz erros por origem e a taxa de erro combinada; no máximo [10] linhas; nenhuma linha contém texto de questão. | unitário |

### 4.3 Plano e revisões
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-13 | Dado na semana de 2026-11-23 itens do plano somando 600 min (360 `done`, 120 `skipped`, 120 `pending` em dias passados) e 300 questões planejadas com 180 registradas, quando calculo `computeWeeklyCompliance`, então minutos = 60% (360/600) e questões = 60% (180/300); itens da semana atual com data de hoje em diante não entram. | unitário |
| CA-14 | Dado uma semana fechada sem nenhum item planejado, quando calculo, então o resultado é `{ kind: 'no_plan' }` (a tela mostra "Sem plano"), não 0% nem 100%. | unitário |
| CA-15 | Dado 80 cartões não suspensos com `due ≤ now`, dos quais 30 com `due` antes de 00h00 de hoje no fuso do usuário, quando o painel lê as revisões, então mostra "80 para hoje" e "30 atrasadas desde dias anteriores". | integração |
| CA-16 | Dado nos últimos [30] dias 200 revisões de cartões em estado Review, 170 com nota ≥ 2, e 50 revisões de cartões em aprendizagem, quando calculo `computeRetentionRate`, então é 85% (170/200; as de aprendizagem não entram); com menos de [20] revisões no estado Review, é `insufficient`. | unitário |

### 4.4 Sinais para o replanejamento (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-17 | **S-2.** Dado as duas últimas semanas fechadas com cumprimento de 55% e 50% em minutos, quando chamo `detectLowCompliance`, então devolve `{ fire: true, weeks: [...], proposal: { kind: 'reduce_availability', minutesByWeekday } }`, em que cada dia da semana recebe a média realizada nesse dia nas duas semanas, arredondada para cima a múltiplo de 15 min, nunca acima do valor atual e nunca abaixo de [30] min num dia que hoje tem disponibilidade. | unitário |
| CA-18 | **S-2, limites.** Dado 60% e 50%, não dispara (60% não é < 60%); dado 59,9% e 59,9%, dispara; dado 50% e depois uma semana `no_plan`, não dispara (não há duas semanas avaliáveis seguidas); a semana atual (parcial) nunca entra. | unitário |
| CA-19 | **S-3.** Dado disponibilidade de 180 min no dia (teto de 40% = 72 min), [30] s por cartão e fotografias da fila de 3 dias seguidos com 160, 170 e 150 cartões vencidos (80, 85 e 75 min estimados), quando chamo `detectReviewBacklog`, então devolve `{ fire: true, days: 3, proposal: { kind: 'recovery_mode' } }`. | unitário |
| CA-20 | **S-3, limites.** Dado 144 cartões (72 min, igual ao teto), não conta como acima; dado acima, acima, abaixo, acima, não dispara (não são 3 seguidos); dado um dia sem fotografia entre dois acima, a sequência é interrompida; na reta final (SPEC-010), o teto é [60%] (108 min com 180 min). | unitário |
| CA-21 | **S-4.** Dado a prova em 2027-02-11 (10 semanas a partir de `today`), capacidade para assunto novo de 360 min por semana (3.600 min no total, já descontada a reserva de revisão) e assuntos não cobertos com esforço estimado de 2.000, 1.500, 1.000 e 500 min (5.000 no total), quando chamo `projectCoverage`, então `{ sufficient: false, requiredMinutesPerWeek: 500, availableMinutesPerWeek: 360, leftOut }`, em que `leftOut` é o que a função de ordem de sacrifício da SPEC-011 tira, nessa ordem, até o restante caber em 3.600 min. | unitário |
| CA-22 | **S-4, limites.** Dado esforço total igual à capacidade, `sufficient: true` e `leftOut` vazio; dado nenhum alvo com data de prova, `{ kind: 'no_exam_date' }`; dado nenhum peso > 0, `{ kind: 'no_priority' }`; dado data da prova hoje ou no passado, `{ kind: 'exam_passed' }`; dado todos os assuntos com prioridade > 0 cobertos, `sufficient: true` com cobertura 100%. | unitário |
| CA-23 | Dado as prioridades 0,5 (coberto), 0,3 (não coberto) e 0,2 (coberto), quando calculo `computeWeightedCoverage`, então é 70% ((0,5 + 0,2) / 1,0); assuntos com prioridade 0 não entram nem no numerador nem no denominador. | unitário |
| CA-24 | Dado as mesmas entradas, quando chamo cada sinal duas vezes, então o resultado é idêntico (sem `Date.now()` nem aleatoriedade; `today`, `now` e o fuso entram por parâmetro); os sinais não gravam nada e não criam evento (isso é da SPEC-011). | unitário |
| CA-25 | Dado um sinal que dispara, quando a SPEC-011 o consome, então o evento de replanejamento traz o motivo em português gerado por `describeSignal` (ex.: "Você cumpriu 55% e 50% do plano nas duas últimas semanas. Proposta: reduzir a disponibilidade para 120 min às segundas…"), testado aqui; a criação e a confirmação do evento são testadas na SPEC-011. | unitário |

### 4.5 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-26 | Dado respostas de A e B, quando A consulta `v_answer_daily_stats` e `v_review_daily_stats`, então só vê as próprias linhas (`security_invoker = true`); o anônimo não vê nada; uma questão com dois assuntos conta nos dois; o dia é calculado no fuso de `settings` de cada usuário. | pgTAP |
| CA-27 | Dado `review_queue_snapshots`, então a chave é `(user_id, date)`, `user_id` tem FK para `auth.users` com `on delete cascade`, contagens negativas falham com `23514`, RLS de dono isola A de B e o anônimo não lê nada; gravar duas vezes no mesmo dia atualiza a linha (upsert). | pgTAP |
| CA-28 | Dado um usuário com mais de 1.000 linhas no período em `v_answer_daily_stats`, quando o repositório lê, então pagina até o fim (ou até o limite de [20.000] linhas, com `load_failed` explícito acima disso), nunca trunca em silêncio. | integração |

### 4.6 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-29 | Dado um usuário novo, sem respostas, sem prática externa, sem plano e sem cartões, quando abre `/dashboard`, então cada seção mostra o próprio estado vazio (textos em § 5.4), sem gráfico vazio, sem "0%" e sem erro; o aviso do topo orienta "Responda questões, registre prática externa ou siga o plano do dia para o painel começar a mostrar números." | E2E + componente |
| CA-30 | Dado um usuário com dados nas duas origens (fábricas), quando abre `/dashboard`, então vê as três colunas de acerto, a tendência com duas séries distinguidas por traço (contínuo e tracejado) **e** marcador (círculo e quadrado) e legenda em texto, e cada gráfico tem o botão "Ver tabela" que mostra a tabela com os mesmos números. | E2E + componente |
| CA-31 | Dado um sinal S-2, S-3 ou S-4 disparado, quando o painel carrega, então mostra um `Notice` `info` com o motivo (CA-25) e o link "Ver proposta no plano" para a tela de replanejamento da SPEC-011; o painel não aplica nada sozinho. | componente + E2E |
| CA-32 | Dado a cobertura insuficiente (CA-21), quando o painel carrega, então a seção Cobertura mostra a cobertura ponderada, "Ritmo necessário: 8 h 20 min de assunto novo por semana. Seu plano tem 6 h." e a lista "Ficam de fora, se nada mudar" com os assuntos de `leftOut` na ordem de sacrifício. | componente |
| CA-33 | Dado falha em uma das leituras (cliente simulado), quando o painel carrega, então só a seção afetada mostra "Não foi possível carregar esta parte do painel. Tente de novo em instantes." e as demais aparecem. | componente + integração |
| CA-34 | Dado `/dashboard` em 360 px, então não há rolagem horizontal da página; gráficos se ajustam à largura (SVG com `viewBox`), tabelas largas rolam dentro de região com `role="region"`, nome acessível e `tabindex="0"`; alvos de toque com 44 px. | E2E (projeto `mobile`) |
| CA-35 | Dado `/dashboard` nos temas claro e escuro, quando o axe analisa (inclusive com as tabelas abertas), então não há violação séria nem crítica; séries e barras atingem 3:1 contra o fundo; variação "subiu/caiu" tem ícone e texto, nunca só cor; o SVG tem `role="img"` e `aria-labelledby` apontando para o título do gráfico, e a tabela é o conteúdo equivalente. | E2E + unitário de contraste (`tests/design/`) |
| CA-36 | Dado o teclado, quando navego, então alcanço em ordem os links de seção, os botões "Ver tabela" (`aria-expanded`) e as regiões roláveis, com foco visível. Sem JavaScript, as tabelas ficam acessíveis (o "Ver tabela" é um `<details>`). | E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/dashboard/domain/accuracy.ts` (+ `.test.ts`) | Criar | `buildAccuracyByTopic`, `buildAccuracyByBoard`, `buildAccuracyByPosition` (CA-1 a CA-7) |
| domain | `src/modules/dashboard/domain/trend.ts` (+ `.test.ts`) | Criar | `buildWeeklyTrend`, `weekStartOf` (CA-8 a CA-10) |
| domain | `src/modules/dashboard/domain/errors.ts` (+ `.test.ts`) | Criar | `buildFrequentErrors` (CA-12) |
| domain | `src/modules/dashboard/domain/reviews.ts` (+ `.test.ts`) | Criar | `computeRetentionRate`, `buildReviewQueueHistory` (CA-16) |
| domain | `src/modules/dashboard/domain/build-dashboard.ts` (+ `.test.ts`) | Criar | Junta tudo num `DashboardView` com estados por seção |
| domain | `src/modules/replanning/domain/signals/compliance.ts` (+ `.test.ts`) | Criar | `computeWeeklyCompliance`, `detectLowCompliance` (CA-13, CA-14, CA-17, CA-18) |
| domain | `src/modules/replanning/domain/signals/review-backlog.ts` (+ `.test.ts`) | Criar | `estimateReviewMinutes`, `detectReviewBacklog` (CA-19, CA-20) |
| domain | `src/modules/replanning/domain/signals/coverage.ts` (+ `.test.ts`) | Criar | `computeWeightedCoverage`, `projectCoverage` (CA-21 a CA-23) |
| domain | `src/modules/replanning/domain/signals/describe.ts` (+ `.test.ts`) | Criar | `describeSignal` (CA-25) |
| domain | `src/modules/replanning/domain/index.ts` | Alterar | Reexporta os sinais |
| data | `src/modules/dashboard/data/dashboard-repository.ts` (+ `.int.test.ts`) | Criar | Leituras paginadas das visões, de `external_practice` (pelo `index.ts` de `external-practice`, quando existir), contagens de cartões, fotografias da fila, itens do plano (CA-15, CA-28) |
| data | `src/modules/dashboard/data/review-snapshot-repository.ts` (+ `.int.test.ts`) | Criar | `upsertTodaySnapshot` |
| actions | `src/modules/dashboard/actions/get-dashboard.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor sem `'use server'`: lê, grava a fotografia do dia, chama domínio e sinais |
| components | `src/modules/dashboard/components/DashboardView.tsx`, `AccuracySection.tsx`, `TrendSection.tsx`, `ErrorsSection.tsx`, `PlanSection.tsx`, `ReviewsSection.tsx`, `CoverageSection.tsx` (+ testes) | Criar | Seções e estados |
| shared/ui | `StatTile.tsx`, `ChartFigure.tsx`, `TrendChart.tsx`, `PlanBars.tsx`, `CoverageMeter.tsx` (+ testes) | Criar | Componentes do design system |
| módulo | `src/modules/dashboard/index.ts` | Criar | `getDashboard`, `DashboardView`, tipos |
| app | `src/app/(app)/dashboard/page.tsx`; `src/app/(app)/navigation.tsx` | Criar/Alterar | Rota e item "Painel" (ícone Lucide `ChartLine`) |
| design | `design/components.css`, `design/tokens.json` (se precisar de tokens de série), `docs/05-identidade-visual.md` | Alterar | `gb-stat`, `gb-chart`, `gb-chart__svg`, `gb-chart__table`, `gb-trend`, `gb-plan-bars`, `gb-coverage` |
| banco | `supabase/migrations/<timestamp>_dashboard_stats_and_review_snapshots.sql` | Criar | § 5.3 |
| testes | `supabase/tests/dashboard.test.sql`; `rls.test.sql` | Criar/Alterar | CA-26, CA-27 |
| testes | `tests/factories/dashboard.ts`; `tests/e2e/journey-NN-dashboard.spec.ts`, `tests/e2e/pages/DashboardPage.ts` | Criar | Fábricas e jornada |
| testes | `tests/design/contrast.test.ts` | Alterar | Pares das séries e barras (CA-35) |
| testes | `tests/lint/` | Alterar | Regra: `dashboard/domain` não define função de queda (CA-11) e só importa `replanning`, `topics` e `schedule` pelo `domain/index.ts` deles |

**Onde moram os sinais (decisão D-1).** As três regras novas e os cálculos de que elas dependem ficam no domínio do replanejamento, ao lado da regra de queda da SPEC-011, e não no painel. O replanejamento (fase 4) é construído antes do painel (fase 6) e precisa avaliar os sinais mesmo para quem nunca abre o painel. Assim a dependência tem uma direção só: `dashboard/domain` → `replanning/domain` → `topics/domain` e `schedule/domain`. O painel guarda só as métricas de exibição (acerto, tendência, erros, retenção). A alternativa, sinais em `dashboard/domain`, criaria um ciclo `replanning` ↔ `dashboard` ou duplicaria a regra de queda.

### 5.2 Contratos

**Janelas e comportamento sem dados:**

| Métrica | Janela | Origem dos dados | Sem dados |
|---|---|---|---|
| Acerto por assunto, banca, cargo | 60 dias: interno por `answered_at`, externo por fim do período | `v_answer_daily_stats`, `external_practice` | "Sem respostas nos últimos 60 dias"; abaixo de [10] respostas efetivas, "Poucos dados (n)" |
| Tendência semanal | 12 semanas fechadas + atual (parcial); lote externo > [14] dias fora | idem | Semana sem respostas = lacuna; menos de 2 semanas com dado: "A tendência aparece depois de duas semanas com respostas." |
| Assuntos em queda | A da SPEC-011 | Função da SPEC-011 | "Nenhum assunto em queda." (inclusive quando falta amostra; a nota explica o mínimo de 10 respostas internas) |
| Erros mais frequentes | 60 dias | idem | "Nenhum erro registrado nos últimos 60 dias." |
| Cumprimento do plano | 8 semanas fechadas + atual (até ontem) | `schedule_items` (SPEC-010/011) | Sem plano gerado: "Gere seu plano para acompanhar o cumprimento." com link; semana sem itens: "Sem plano" |
| Revisões em dia | Agora (vencidas e atrasadas); retenção em 30 dias; fila × teto em 14 dias | `cards`, `v_review_daily_stats`, `review_queue_snapshots` | Sem cartões: "Você ainda não tem cartões. Eles nascem dos erros e dúvidas nas questões."; retenção com menos de [20] revisões: "Poucas revisões para medir" |
| Cobertura até a prova | De hoje até a data da prova do alvo mais próximo com peso > 0 | Prioridade (ADR-015), `isTopicCovered` e capacidade (SPEC-010) | Sem alvo com peso > 0: "Configure seus alvos e pesos"; sem data: "Informe a data estimada da prova no alvo"; prova passada: "A prova deste alvo já passou." |

```ts
// src/modules/dashboard/domain/accuracy.ts
export type Origin = 'internal' | 'external' | 'combined';
export type Rate = { kind: 'value'; value: number; answered: number } | { kind: 'insufficient'; answered: number } | { kind: 'none' };
export type AccuracyRow = { key: string; label: string; internal: Rate; external: Rate; combined: Rate };

export type InternalDailyStat = {
  day: string; topicId: string; subtopicId: string | null; examBoardId: string;
  positionLevel: 'technician' | 'analyst' | null;
  answered: number; correct: number; firmCorrect: number; wrong: number;
};
export type EffectiveExternalPractice = {   // after resolveExternalPractice (SPEC-014)
  topicId: string | null; subtopicId: string | null; examBoardId: string | null;
  periodStart: string; periodEnd: string; done: number; correct: number; wrong: number;
};
export type AccuracyParams = { today: string; now: Date; lambda: number; windowDays: 60; minEffectiveAnswers: number };

export function buildAccuracyByTopic(internal: readonly InternalDailyStat[], external: readonly EffectiveExternalPractice[], params: AccuracyParams): AccuracyRow[];
export function buildAccuracyByBoard(...same): AccuracyRow[];
export function buildAccuracyByPosition(...same): AccuracyRow[];

// src/modules/dashboard/domain/trend.ts
export type WeekPoint = { weekStart: string; partial: boolean; internal: number | null; external: number | null; combined: number | null };
export function weekStartOf(day: string): string; // Monday, local date
export function buildWeeklyTrend(internal: readonly InternalDailyStat[], external: readonly EffectiveExternalPractice[],
  params: { today: string; lambda: number; weeks: 12; maxExternalPeriodDays: number }): { points: WeekPoint[]; longLotsExcluded: number };

// src/modules/dashboard/domain/errors.ts
export type ErrorRow = { topicId: string; subtopicId: string | null; label: string; internalWrong: number; externalWrong: number; weighted: number; combinedErrorRate: Rate };
export function buildFrequentErrors(internal: readonly InternalDailyStat[], external: readonly EffectiveExternalPractice[],
  params: { today: string; now: Date; lambda: number; limit: number }): ErrorRow[];

// src/modules/dashboard/domain/reviews.ts
export function computeRetentionRate(days: readonly { day: string; reviewStateReviews: number; passed: number }[],
  params: { today: string; windowDays: 30; minReviews: number }): Rate;
```

```ts
// src/modules/replanning/domain/signals/compliance.ts
export type PlanItemForCompliance = { date: string; minutes: number; status: 'pending' | 'done' | 'skipped'; plannedQuestions: number | null; recordedQuestions: number | null };
export type WeeklyCompliance =
  | { kind: 'no_plan'; weekStart: string }
  | { kind: 'measured'; weekStart: string; partial: boolean; plannedMinutes: number; doneMinutes: number; minutesRate: number; questionsRate: number | null; doneMinutesByWeekday: Record<Weekday, number> };
export function computeWeeklyCompliance(items: readonly PlanItemForCompliance[], params: { today: string; weeks: number }): WeeklyCompliance[];

export type Signal<P> = { fire: false } | { fire: true; evidence: unknown; proposal: P };
export function detectLowCompliance(weeks: readonly WeeklyCompliance[], availability: Record<Weekday, number>,
  params: { threshold: number /* 0.60 */; consecutiveWeeks: number /* 2 */; roundToMinutes: 15; minDayMinutes: number /* 30 */ }):
  Signal<{ kind: 'reduce_availability'; minutesByWeekday: Record<Weekday, number> }>;

// src/modules/replanning/domain/signals/review-backlog.ts
export type QueueSnapshot = { date: string; dueCount: number; capMinutes: number };
export function estimateReviewMinutes(dueCount: number, secondsPerCard: number): number;
export function detectReviewBacklog(snapshots: readonly QueueSnapshot[],
  params: { today: string; consecutiveDays: number /* 3 */; secondsPerCard: number /* 30 */ }):
  Signal<{ kind: 'recovery_mode' }>;

// src/modules/replanning/domain/signals/coverage.ts
export type CoverageTopic = { topicId: string; priority: number; covered: boolean; estimatedMinutesToCover: number };
export function computeWeightedCoverage(topics: readonly CoverageTopic[]): number | null; // null = no priority
export type CoverageProjection =
  | { kind: 'no_priority' } | { kind: 'no_exam_date' } | { kind: 'exam_passed' }
  | { kind: 'projected'; weightedCoverage: number; weeksLeft: number; requiredMinutesPerWeek: number;
      availableMinutesPerWeek: number; sufficient: boolean; leftOut: readonly string[] };
export function projectCoverage(topics: readonly CoverageTopic[],
  params: { today: string; examDate: string | null; capacityMinutesUntilExam: number;
            sacrificeOrder: (topics: readonly CoverageTopic[]) => readonly string[] /* SPEC-011 */ }): CoverageProjection;

// src/modules/replanning/domain/signals/describe.ts
export function describeSignal(signal: FiredSignal, locale: 'pt-BR'): string;
```

`estimatedMinutesToCover` vem da SPEC-010, se ela definir. Se não definir, esta spec propõe: (respostas que faltam para o critério de coberto, mínimo de 20 para assunto não aberto) × tempo médio por questão do usuário nos últimos 60 dias (mediana de `answers.time_sec`; padrão [3] min sem dados), mais [30] min de teoria quando a taxa de erro ou dúvida passa do limite da SPEC-010 (Q-D4). `capacityMinutesUntilExam` vem da capacidade do calendário da SPEC-010 (disponibilidade menos folgas), já descontada a reserva de revisão (40%, ou 60% na reta final).

**Exporta (`src/modules/dashboard/index.ts`):** `getDashboard`, `DashboardView` e os tipos `DashboardViewModel`, `AccuracyRow`, `WeekPoint`.

### 5.3 Banco
Migração `supabase/migrations/<timestamp>_dashboard_stats_and_review_snapshots.sql` (aditiva; depois das migrações das SPECs 008 a 011):

```sql
-- Daily answer aggregates per user, local day, topic, subtopic, board and position level (no business rule).
create view v_answer_daily_stats with (security_invoker = true) as
select a.user_id,
       (a.answered_at at time zone coalesce(s.timezone, 'America/Sao_Paulo'))::date as day,
       qt.topic_id, qt.subtopic_id, q.exam_board_id,
       pos.level as position_level,                       -- via paper → exam position (SPEC-008); null when unknown
       count(*) as answered,
       count(*) filter (where a.correct) as correct,
       count(*) filter (where a.correct and a.confidence is distinct from 'guess') as firm_correct,
       count(*) filter (where a.correct = false) as wrong
from answers a
join questions q        on q.id = a.question_id
join question_topics qt on qt.question_id = a.question_id
left join settings s    on s.user_id = a.user_id
left join papers p      on p.id = q.paper_id
left join ... pos       on ...                              -- exact join defined after SPEC-008
where a.answered_at >= now() - interval '120 days'
group by 1, 2, 3, 4, 5, 6;

-- Daily review aggregates (retention rate input).
create view v_review_daily_stats with (security_invoker = true) as
select c.user_id,
       (r.reviewed_at at time zone coalesce(s.timezone, 'America/Sao_Paulo'))::date as day,
       count(*) as reviews,
       count(*) filter (where r.state = 2) as review_state_reviews,
       count(*) filter (where r.state = 2 and r.rating >= 2) as passed
from review_logs r
join cards c         on c.id = r.card_id
left join settings s on s.user_id = c.user_id
where r.reviewed_at >= now() - interval '45 days'
group by 1, 2;

create table review_queue_snapshots (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date         date not null,
  due_count    int not null check (due_count >= 0),
  overdue_count int not null check (overdue_count >= 0),
  cap_minutes  int not null check (cap_minutes >= 0),
  recorded_at  timestamptz not null default now(),
  primary key (user_id, date)
);
alter table review_queue_snapshots enable row level security;
create policy owner_review_queue_snapshots on review_queue_snapshots for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
comment on table review_queue_snapshots is 'One row per user and local day: review queue size when the day plan or the dashboard was computed (SPEC-013, signal S-3)';
```

- `settings.timezone` vem da SPEC-009 (análise R-13). Se ela não criar a coluna, a visão usa o fuso fixo `America/Sao_Paulo` até a SPEC-009 (Q-D5).
- A janela da visão (120 e 45 dias) só limita o volume. A janela da métrica (60 dias, 12 semanas, 30 dias) é aplicada no domínio.
- **Fotografia da fila:** gravada (upsert) pela ação que monta o plano do dia (SPEC-010) e pela ação do painel, o que acontecer primeiro no dia local. Dia sem visita fica sem fotografia e interrompe a sequência de S-3 (CA-20). Volume: 1 linha por usuário por dia de uso, cerca de 365 linhas pequenas por ano.
- Índices: `answers (user_id, answered_at desc)` e `review_logs (card_id, reviewed_at)` já existem. A chave primária de `review_queue_snapshots` serve à leitura dos últimos 14 dias. Sem índice novo, a conferir com `explain` na implementação.
- `rls.test.sql` ganha `review_queue_snapshots` (pessoal); o `check:prod` passa a cobri-la sozinho.

### 5.4 Interface
- **Rota `/dashboard`**, título "Painel" (`h1`), cabeçalho sem sobretítulo (ADR-013). No desktop, grade de duas colunas a partir de 1024 px; no celular, uma coluna na ordem: Resumo, Plano, Revisões, Cobertura, Acerto, Tendência, Queda e erros (o que pede ação primeiro).
- **Resumo:** quatro `StatTile`: acerto combinado em 60 dias; cumprimento da última semana fechada; revisões para hoje; cobertura ponderada. Cada um com rótulo, número, variação em relação ao período anterior (ícone de seta **e** texto "subiu 4 pontos") e estado vazio próprio.
- **Avisos de sinal:** `Notice` `info` no topo, um por sinal disparado, com o texto de `describeSignal` e o link "Ver proposta no plano" (SPEC-011). Fechável, segundo a regra do `Notice` (doc 05). Volta quando o sinal mudar (impressão digital do conteúdo, como o aviso de pesos da SPEC-005).
- **Acerto:** alternador `FilterGroup` (links, estado na URL `?by=topic|board|position`) e tabela com as colunas Gabarita (acerto firme), Externa e Combinada. "—" quando não há dado da origem; "Poucos dados (n)" abaixo do mínimo. Nota fixa: "Na prática externa não há registro de chute, então ela pesa metade (λ = 0,5)."
- **Tendência:** `ChartFigure` com `TrendChart` (SVG, linhas Gabarita contínua com círculo, Externa tracejada com quadrado, Combinada mais grossa com losango) e `<details>` "Ver tabela". Mostra "N lotes longos fora da tendência" quando houver.
- **Assuntos em queda e erros frequentes:** duas listas com link para `/topics/<id>`. Nenhum enunciado.
- **Plano:** `PlanBars`, com barras pareadas planejado × realizado por semana e o percentual escrito em cada par. Semana atual marcada "parcial"; semana sem plano, "Sem plano".
- **Revisões:** números "para hoje" e "atrasadas", retenção em 30 dias e uma linha de 14 dias da fila estimada (min) contra o teto (linha de referência tracejada, rotulada "Teto (40%)").
- **Cobertura:** `CoverageMeter` (barra de cobertura ponderada com o percentual escrito), data da prova e semanas restantes, "Ritmo necessário" × "Seu plano" e, se insuficiente, a lista "Ficam de fora, se nada mudar" na ordem de sacrifício, com link para a proposta (SPEC-011).
- **Gráficos sem biblioteca:** os componentes desenham SVG no servidor a partir de dados já agregados (no máximo 13 pontos por série). Isso evita dependência nova, mantém o tamanho do pacote e dá controle total sobre acessibilidade e tokens. Os eixos usam tokens de `design/`, e as séries usam `ink`, `graphite` e um terceiro token com contraste de 3:1 nos dois temas, a definir em `design/tokens.json` (CA-35).
- **Estados:** carregando, sem `loading.tsx` se a leitura total ficar abaixo de ~300 ms no local (medir; se passar, usar `Suspense` por seção com esqueleto); vazio por seção (§ 5.2); erro por seção (CA-33).
- **Teclado e leitor de tela:** `h2` por seção; SVG com `role="img"` e `aria-labelledby`; tabela com `caption`; "Ver tabela" como `<details>`/`<summary>`.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Métricas (λ, janelas, banca e cargo ausentes, mínimo de amostra, provisórias, sem assunto), tendência (semana, fuso, lotes longos), erros, retenção, cumprimento, os quatro sinais com limites exatos, determinismo, `describeSignal` | CA-1 a CA-14, CA-16 a CA-25 |
| Componente | Seções com estados vazio, poucos dados, erro e sucesso; `ChartFigure` com tabela equivalente; avisos de sinal | CA-5, CA-7, CA-9, CA-10, CA-29 a CA-33 |
| pgTAP | Visões com `security_invoker`, contagem por dia no fuso, questão com dois assuntos; tabela de fotografias (chave, FK, `check`, RLS) | CA-26, CA-27 |
| Integração | Contagem de vencidas e atrasadas; paginação acima de 1.000 linhas; `getDashboard` com o banco local; falha parcial | CA-15, CA-28, CA-33 |
| Design | Contraste das séries, barras e linha de teto nos dois temas | CA-35 |
| Lint | `dashboard/domain` sem função de queda e com importações só pelo `domain/index.ts` | CA-11 |
| E2E | Jornada nova "Painel": usuário novo (vazios); usuário com as duas origens, plano e cartões (fábricas); sinal de cumprimento visível com link; "Ver tabela"; teclado; axe nos dois temas; 360 px | CA-29 a CA-36 |

Casos-limite do doc 07 aplicáveis: janela de 60 dias com o limite exato do dia 60 e do dia 61 (CA-2); chute fora do acerto firme (CA-1); `now` e `today` injetados; isolamento entre usuários (CA-26, CA-27).

## 7. Riscos e alternativas descartadas
- **Origem Gabarita vazia por muito tempo** (análise A-1: não há banco de questões). O painel pode depender quase só do dado externo e do plano. Mitigação: estados vazios por seção; a regra de queda exige respostas internas e, portanto, fica muda, o que é o comportamento pretendido pelo relatório da TEC (§ 8).
- **Divergência de parâmetros com a SPEC-011 e a SPEC-010**, escritas em paralelo (nome do módulo, função de queda, `isTopicCovered`, capacidade, ordem de sacrifício, "modo recuperação"). Mitigação: esta spec só cita as funções; os nomes ficam provisórios até a aprovação conjunta (§ 8, Q-D2).
- **Fotografia da fila depende de visita.** Dias sem uso não geram dado, e S-3 fica cego nesses dias. Alternativa sem tabela, descartada como regra principal: disparar quando a fila atual exigir mais de 3 dias de teto para zerar. É mais simples, mas reage a um pico isolado (volta de folga) com uma proposta que a SPEC-011 já trata como "dias perdidos". Fica como opção em Q-D3.
- **Lote externo longo distorce a tendência.** Mitigação: fora da série semanal acima de [14] dias. Distribuir o lote pelos dias foi descartado, porque inventaria dado.
- **Tempo por cartão estimado** ([30] s), porque `review_logs` não guarda duração. Mitigação: parâmetro; uma spec futura pode gravar a duração da revisão.
- **Descartado:** biblioteca de gráficos (Recharts, Chart.js). Pesa no cliente, exige JavaScript para ver o gráfico e complica o contraste por tema. Com no máximo 13 pontos por série, SVG próprio basta.
- **Descartado:** calcular métricas em visões SQL com janelas e λ. É regra de negócio fora do `domain/` (doc 06, ADR-011).
- **Descartado:** tabela de métricas pré-calculadas por cron. Custo e complexidade sem necessidade com o volume de uso pessoal e de poucos usuários.

**Termos novos para o glossário (antes do código):** painel de desempenho → `dashboard`; cumprimento do plano → plan compliance; fila de revisão → review queue; fotografia da fila → review queue snapshot / `review_queue_snapshots`; teto de revisão → review cap; taxa de retenção → retention rate; ritmo necessário → required pace; cobertura ponderada → weighted coverage; sinal (do painel) → signal; modo recuperação → recovery mode (se a SPEC-011 não o nomear); lote longo → long lot; origem → origin (`internal`, `external`, `combined`).

## 8. Perguntas em aberto
| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| Q-D1 | Parâmetros | cumprimento < [60%] em [2] semanas; fila acima do teto em [3] dias; [30] s por cartão; mínimo de [10] respostas efetivas por percentual; lote externo > [14] dias fora da tendência; mínimo diário de [30] min na proposta; [20] revisões para a taxa de retenção; [10] linhas de erros | Os valores entre colchetes | **Sim** |
| Q-D2 | Aceita que as regras de sinal morem no domínio do replanejamento (D-1), com o painel só exibindo? | D-1; sinais no painel | D-1 (evita ciclo e regra duplicada) | **Sim** (coordenar com a SPEC-011) |
| Q-D3 | "Modo recuperação": a SPEC-011 o define? Se não: o que é? E a regra S-3 usa fotografias diárias ou a fila atual? | (a) suspende abertura de assunto novo e sobe o teto de revisão para [60%] até a fila caber no teto; (b) só avisa | (a), com fotografias diárias | **Sim** |
| Q-D4 | Esforço estimado para cobrir um assunto, se a SPEC-010 não definir | fórmula de § 5.2; valor fixo por assunto | A fórmula de § 5.2 | Não |
| Q-D5 | Fuso: a SPEC-009 cria `settings.timezone`? | sim; não | Sim, com padrão `America/Sao_Paulo` | Não |
| Q-D6 | Proposta de redução de disponibilidade: média realizada por dia da semana (CA-17) ou um percentual uniforme? | média por dia; uniforme | Média por dia, porque respeita o dia em que você de fato estuda menos | Não |
| Q-D7 | Com vários alvos, a cobertura usa a prova mais próxima ou mostra uma linha por alvo? | mais próxima; por alvo | Mais próxima (é o horizonte do planejador, SPEC-010); por alvo numa evolução | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação (rascunho), a partir de `docs/estudos/nova-visao-analise.md` e de `docs/estudos/viabilidade-tec-concursos.md` |
| 2026-12-03 | Referência ajustada: a exportação de dados da conta saiu da SPEC-007 para a SPEC-015. |
