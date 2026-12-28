# SPEC-010 — Planejador e calendário

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-28
**Módulo:** `src/modules/planner` (novo), `src/modules/settings` (seção de preferências do plano), `src/shared/ui`, `design/` · **ADRs relacionados:** ADR-003 (FSRS), ADR-006, ADR-007, ADR-014 (multiusuário; RLS de dono e FK para `auth.users`), ADR-015 (alvos com peso relativo), ADR-017 (material curado ou "sem material"), ADR-019 (prática externa sem acesso automatizado)

## 1. Objetivo
Transformar perfil, alvos, catálogo e histórico de cada usuário num **plano diário e semanal determinístico**: o que estudar em cada dia, em que ordem e por quanto tempo, seguindo o método reverso (questões primeiro, teoria só para fechar lacuna). O plano respeita a data da prova: nenhuma revisão é agendada depois dela, e a reta final muda as regras. Os 14 dias seguintes ficam gravados como calendário. Depois deles, uma projeção calculada mostra quanto do programa estará coberto até a prova. A spec é para qualquer usuário cadastrado que tenha pelo menos um alvo com peso maior que 0 (SPEC-009).

## 2. Regras de origem

| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Prioridade = Σ fatia(c) × incidência(a, c) sobre os cargos-alvo com peso > 0 e prova ainda não realizada; soma dos pesos 0 → sem prioridade | `docs/estudos/nova-visao-analise.md` § 3.3 (proposta para o doc 04 § Prioridade); ADR-015; SPEC-009 | A fatia é `peso / Σ pesos` em milésimos inteiros pelo maior resto, o mesmo método de `rebalanceWeights` (`src/modules/topics/domain/exam-weights.ts`). Assim `computeTopicPriority` (`priority.ts`) continua exato: milésimos × meios. **A prioridade é calculada por dia:** um alvo cuja prova é hoje ou já passou não entra na fatia dos dias a partir da data da prova. Isso faz o alvo "sair da prioridade" sem nenhuma regra extra. |
| Domínio = 0,5 × acerto firme + 0,5 × retenção média; sem respostas = 0 | `docs/04-regras-de-estudo.md` § Domínio; `mastery.ts`; SPEC-009 (domínio inicial); SPEC-014 e `viabilidade-tec-concursos.md` § 8 (dado externo com λ) | O planejador **recebe** o domínio pronto por assunto. Ele vem de `computeMastery`, já com o domínio inicial da SPEC-009 e, quando houver, o dado externo da SPEC-014. O planejador não recalcula retenção nem chama a `ts-fsrs` para isso. |
| Urgência = prioridade × (1 − domínio) | `docs/04` § Escolha do assunto da vez; `urgency.ts` | Continua sendo o critério que ordena assuntos **dentro de cada classe** de unidade (§ 5.2.4). A classe vem antes da urgência. Motivo: no método reverso, um assunto recém-aberto ganha domínio e a urgência dele cai. Com urgência pura, o ciclo pularia sempre para o próximo assunto não aberto e nunca terminaria de cobrir nenhum. A ordem das classes é a inversa da ordem de sacrifício da SPEC-011, para as duas specs usarem a mesma escala. |
| Exceção 1: pós-edital só com edital publicado | `docs/04` § Escolha do assunto, exceção 1; nova visão § 3.3 | Revista: um assunto de fase `post_notice` só é elegível se **algum alvo com peso > 0 tiver edital publicado no catálogo (SPEC-008) e inscrição marcada pelo usuário** (C-16, Q-8). `settings.target_notice_published` deixa de ser lido (contração na SPEC-009). |
| Exceção 2: cota de infra | `docs/04` exceção 2; nova visão C-11, Q-15 | Vira **cota opcional do perfil mais fraco**, desligada por padrão: perfil (`systems`, `infra` ou `common`) e minutos por semana escolhidos pelo usuário. Semana de segunda a domingo no fuso do usuário. "Faltam até 2 dias" = o dia atual e os seguintes até domingo somam no máximo 2 dias (sábado e domingo). Na sexta são 3 e a regra não dispara (`docs/07` pede os dois casos). |
| Exceção 3: não repetir em dias seguidos | `docs/04` exceção 3 | Vale para toda unidade de ciclo (abertura, lote, teoria, manutenção). Um assunto com unidade de ciclo em D−1, feita no histórico ou planejada no plano, não recebe unidade em D, **salvo se for o único candidato do dia com urgência > 0,2**. O texto do pedido ("salvo urgência > 0,2") foi lido conforme o doc 04 ("o único com urgência acima de 0,2"). |
| Sessão diária: revisões vencidas até 40%; sobra volta ao ciclo | `docs/04` § Sessão diária | Continua. "Vencidas" = cartões com `due` até o fim do dia local, mais cartões novos até o limite diário (`settings.new_cards_per_day`, doc 04 § Criação automática de cartões). Revisão nunca é cortada pelo ciclo. O que passa do teto fica como **atrasadas: N** e volta no dia seguinte (a SPEC-011 detalha). |
| Leitura [15 min] → questões | `docs/04` § Sessão diária; nova visão C-10 | **Substituída** pelo método reverso (§ 5.2.2). O doc 04 é revisto na implementação. |
| Disponibilidade [3 h por dia] | `docs/04` § Sessão diária; nova visão C-12 | Substituída pelos **minutos por dia da semana**, pela **sessão típica** e pelos **períodos de folga** do perfil (SPEC-009, `unavailability_periods`). A janela preferida (hora do dia) não entra no cálculo, porque o plano trabalha com o dia inteiro. |
| Cartões dos erros | `docs/04` § Criação automática de cartões | Não muda: errada, ou certa com `guess`/`doubt`, cria cartão `question`. Isso vale **só para resposta dada no Gabarita**. Resultado externo agregado não cria cartão, porque não há questão a que o cartão aponte (ADR-019). O item do plano diz isso. |
| Cartões de conceito por IA | `docs/04` § Criação automática de cartões; ADR-017; nova visão C-9, Q-13 | Fora do escopo do código desta spec. A redação do doc 04 muda para "só a partir de resumo **aprovado** na curadoria (SPEC-012), com a referência" se o dono responder Q-13 (a). |
| FSRS com retenção desejada | ADR-003; `docs/04` § Revisão | `maximum_interval` passa a ser limitado pela prova relevante (§ 5.2.6). `request_retention` continua vindo de `settings.desired_retention`. |
| Calendário de 14 dias materializado; o resto calculado | nova visão R-4 (cota de 500 MB) e R-12 (determinismo) | Só os 14 dias a partir de hoje viram linhas em `schedule_items`. A projeção até a prova é calculada a cada leitura e não é gravada, exceto um resumo na revisão do plano. |
| Fuso e virada do dia | nova visão R-13; `docs/06` § Regras de dependência | O domínio recebe `today` como data local (`YYYY-MM-DD`), calculada em `actions/` com o fuso do perfil (SPEC-009, padrão `America/Sao_Paulo`). Nada de `Date.now()` no domínio. |
| Prática fora do Gabarita entra agregada | ADR-019; `viabilidade-tec-concursos.md` § 7 (item 2) e § 8; SPEC-014 | Um item "faça 20 questões de X" pode ser cumprido fora. O usuário registra feitas, acertos, acertos com dúvida ou chute (opcional) e subtópicos com erro (opcional). Até a SPEC-014 existir, esse registro fica no próprio `schedule_items` (§ 5.3). Depois, a SPEC-014 o trata como prática externa **provisória**, substituída por uma importação que cubra o mesmo dia e assunto (§ 7 do relatório). O planejador lê as duas origens sem contar duas vezes. |
| Material da teoria | ADR-017; SPEC-012 | O bloco de teoria mostra o material **aprovado** da SPEC-012 para o assunto ou subtópico. Se não houver, mostra explicitamente **"Sem material curado para este assunto"**. O bloco continua no plano. |
| Reta final | nova visão A-2 e Q-14 | **Não existe regra "B2" nem nenhuma regra de reta final anterior** no repositório (A-2). A regra mínima da § 5.2.7 nasceu aqui (Q-14); a duração passou a ser a da SPEC-019 (Q9): 28 dias. |
| Sem peso > 0, sem plano | nova visão § 3.3; ADR-015 | `generatePlan` devolve `{ ok: false, reason: 'no_weighted_target' }`. A interface orienta a dar peso a um alvo e leva às Configurações (SPEC-009). As revisões vencidas continuam visíveis, porque não dependem do plano. |
| Domínio puro, resultado tipado, tempo injetado | `docs/06` § Regras de dependência e § TypeScript | Toda regra desta spec é função pura em `src/modules/planner/domain/`, com `today` e parâmetros por argumento. A aleatoriedade não é usada: empates são resolvidos por `sort_order` e `id`. |
| Termos novos no glossário antes do código | ADR-007; nova visão § 3.4 | Termos da § 3.4 (método reverso, abertura, taxa de erro ou dúvida, coberto, manutenção, revisão do plano, dia travado, reta final) mais os desta spec, listados em § 3. |

## 3. Escopo
**Dentro:**
- **Módulo novo `planner`**, com domínio puro primeiro e testes, depois `data/`, `actions/`, componentes e rotas.
- **Método reverso** (§ 5.2.2): estado de cada assunto derivado do histórico (não aberto, em abertura, com teoria pendente, em continuação, coberto), taxa de erro ou dúvida por lote, faixas de teoria, cobertura, manutenção com intervalo pela prioridade.
- **Ciclo** (§ 5.2.4): classes de unidade, urgência dentro da classe, exceções 1 a 3 revistas.
- **Distribuição diária** (§ 5.2.5): capacidade do dia pelo perfil menos folgas, revisões até o teto, unidades do tamanho da sessão típica, sobra para manutenção antecipada, tempo livre explícito.
- **Calendário**: horizonte de 14 dias materializado em `schedule_items`; projeção de cobertura até a prova (calculada).
- **Data da prova** (§ 5.2.6): teto do FSRS (`computeMaximumInterval`, `buildFsrsParameters`), alvo com prova passada sai da prioridade, dia de prova sem estudo (P-1).
- **Reta final mínima** (§ 5.2.7, Q-14).
- **Banco** (§ 5.3): colunas novas em `schedule_items`, tabelas `plan_revisions` e `day_locks`, função `replace_plan_horizon`, colunas da cota opcional em `settings`.
- **Gravação idempotente**: o plano só é regravado quando a impressão digital da entrada muda. Cada gravação cria uma `plan_revisions` com gatilho, parâmetros e diff resumido. Os gatilhos desta spec são `initial`, `daily_roll`, `result_recorded` e `inputs_changed`; a SPEC-011 refina os eventos.
- **Interface**: rota `/plan` com o plano do dia e da semana, cartão de dia, itens com o que fazer, registro de resultado de bloco (externo agora; Gabarita quando o módulo de questões existir), teoria feita ou pulada, projeção de cobertura, estado "sem plano". Seção "Plano de estudos" em Configurações, com a cota opcional (Q-15).
- **Documentação na implementação**: doc 04 (seções "Método reverso", "Cobertura de assunto", "Calendário e horizonte", "Data da prova e teto do FSRS", "Reta final"; exceções revistas; sessão diária), doc 03 (tabelas e colunas), doc 06 (módulo `planner` na lista; ver divergência D-1), doc 07 (casos obrigatórios e jornada 4), doc 08 (termos abaixo), doc 01 (módulo 4), `CHANGELOG.md`.
- **Termos novos para o glossário**: planejador → `planner`; unidade do plano → plan unit; classe da unidade → unit class; regra de origem do item → origin rule (`plan_rule`); lote de continuação → follow-up batch; teoria completa → full theory; teoria dirigida → targeted theory; manutenção antecipada → early maintenance; tempo livre → free time; capacidade do dia → day capacity; teto de revisões → review cap; revisões atrasadas → overdue reviews; horizonte → horizon; projeção de cobertura → coverage projection; impressão digital da entrada → input fingerprint; prova relevante → relevant exam; dia de prova → exam day; origem da prática (Gabarita, externa) → practice source (`gabarita`, `external`).

**Fora (fica para depois):**
- Eventos de replanejamento, orçamento de atraso, ordem de sacrifício explícita, "o que mudou e por quê", travar e desfazer pela interface, modo recuperação, reabertura de assunto por queda de desempenho: **SPEC-011**. Esta spec cria a tabela `day_locks` e faz o domínio respeitar dias travados. A ação de travar fica na SPEC-011.
- Tela de responder questões no Gabarita e o vínculo das respostas ao item pela sessão. Depende da reescrita da SPEC-006 e do ADR-018. Aqui só fica o contrato: o item mostra "Responder no Gabarita" quando o banco tiver questões suficientes do assunto.
- Fila de revisão (módulo `review`) e o agendamento FSRS em si. Esta spec entrega a função do teto e os parâmetros. Quem chama a `ts-fsrs` ao avaliar um cartão é a spec do módulo de revisão.
- Importação de prática externa e receita de caderno: SPEC-014. Painel e cumprimento: SPEC-013.
- Distribuição dentro do dia por horário (janela preferida), notificações, sincronia com agenda externa.
- Otimização dos parâmetros do FSRS com o histórico (ADR-003, consequência 2).
- Simulados e discursivas no plano (módulos 5 e 6). `session_type` já tem os valores, mas o planejador não os agenda nesta spec.

## 4. Critérios de aceite

**Fixture F**, usada nos critérios desta spec e nos cenários da SPEC-011. Hoje = **2026-12-07 (segunda)**.
- **Perfil P180:** 180 min em todos os dias; sessão típica 60 min; sem folgas; cota opcional desligada; parâmetros padrão da § 5.2.1. Os principais: 3 min por questão, 1 min por cartão, teoria completa 30 min, teoria dirigida 10 min por subtópico (até 3), teto de revisões 40%, bloco mínimo 15 min.
- **Alvos:** T1 = TRT-3 · Analista Judiciário · TI, peso 6, edital não publicado, sem data, não inscrito; T2 = TRF-6 · Analista Judiciário · TI, peso 4, sem data. Fatias: 600 e 400 milésimos.
- **Revisões:** 30 cartões vencidos hoje; para os dias seguintes, 30 por dia (entrada `reviewQueue` da fixture).
- **Banco de questões vazio** (situação real, nova visão A-1): todo item de questões é externo.
- **Assuntos** (domínio dado como entrada; a projeção mantém o domínio de hoje):

| Assunto | Inc. T1 | Inc. T2 | Prioridade | Estado em 07/12 | Domínio | Urgência |
|---|---|---|---|---|---|---|
| `banco_dados` | 1 | 1 | 1,000 | coberto desde 20/11; última prática 03/12 | 0,80 | 0,200 |
| `eng_software` | 1 | 0,5 | 0,800 | 30 respostas; último lote de 10 com 2 erradas e 1 certa com dúvida (30%), uma em cada subtópico: Requisitos, UML, Padrões; acerto firme nas últimas 20: 13 | 0,65 | 0,280 |
| `redes` | 0,5 | 1 | 0,700 | abertura de 20: 8 erradas, 1 certa com chute (45%); acerto firme 11 | 0,40 | 0,420 |
| `seg_infra` | 1 | 0 | 0,600 | não aberto | 0 | 0,600 |
| `portugues` | 0,5 | 0,5 | 0,500 | não aberto | 0 | 0,500 |
| `governanca_ti` | 0 | 1 | 0,400 | não aberto | 0 | 0,400 |
| `sist_operacionais` | 0,5 | 0 | 0,300 | não aberto | 0 | 0,300 |
| `legislacao_tribunal` (`post_notice`) | 1 | 0 | 0,600 | bloqueado pela exceção 1 | 0 | — |

### 4.1 Método reverso (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado um assunto sem nenhuma prática, quando calculo a próxima ação, então ela é **abertura de 20 questões** (`topic_opening`, 60 min). Dado `banco_dados` com 8 subtópicos no programa e questões classificadas por subtópico, então a distribuição pelo maior resto, desempatada por `sort_order`, é 3, 3, 3, 3, 2, 2, 2, 2. Dado um assunto sem classificação por subtópico, então `subtopicAllocation` é vazio e o item diz "20 questões de <assunto>". | unitário |
| CA-2 | Dado um lote de 20 com 9 erradas, 2 certas com `guess`, 1 certa com `doubt` e 8 certas com `certain`, quando calculo a taxa de erro ou dúvida, então ela é (9 + 3) / 20 = **60%**. Uma resposta em branco conta como respondida e como erro. Certa com confiança nula conta como sem dúvida (P-7). | unitário |
| CA-3 | Dado o lote do CA-2 (60% ≥ 40%), então a próxima ação é **teoria completa de 30 min + lote de 10** (`full_theory` + `follow_up_batch`). A teoria aponta para o material aprovado do assunto ou traz `material: 'none'`. | unitário |
| CA-4 | Dado um lote de 20 com 6 erros ou dúvidas (30%), sendo 3 em "Normalização", 2 em "SQL" e 1 em "Transações", quando calculo a próxima ação, então ela é **teoria dirigida** de 30 min (3 subtópicos × 10 min, ordenados por número de erros e depois por `sort_order`) + lote de 10. Com 4 subtópicos com erro, só os 3 primeiros entram. Sem classificação por subtópico, a teoria dirigida não existe e a ação é só o lote de 10. | unitário |
| CA-5 | Dado um lote de 20 com 3 erros (15% < 20%), então a próxima ação é **só o lote de 10**, sem teoria, até o assunto ficar coberto. | unitário |
| CA-6 | Limites das faixas: 8/20 (exatamente 40%) → teoria completa; 7/20 (35%) → teoria dirigida; 4/20 (exatamente 20%) → teoria dirigida; 2/10 (20%) → teoria dirigida; 1/10 (10%) → sem teoria. As comparações usam inteiros (`misses × 100 ≥ limite × answered`), sem ponto flutuante. | unitário |
| CA-7 | Dado uma abertura feita em duas partes (12 questões num dia e 8 no outro), então o lote só fecha com as 20, e a faixa é calculada sobre as 20. Dado um registro que passa do lote (30 questões numa abertura de 20), então o registro inteiro entra no lote. | unitário |
| CA-8 | Cobertura, com hoje = 07/12 e janela de 60 dias: 30 respostas na janela e acerto firme 14/20 nas últimas 20 (70%) → **coberto**; 29 respostas → não coberto; 13/20 (65%) → não coberto. Uma resposta de 08/10 (dia 60) conta e uma de 07/10 (dia 61) não conta. Acerto firme segue o doc 04: só `guess` deixa de ser firme. | unitário |
| CA-9 | Dado um assunto coberto, quando as respostas saem da janela de 60 dias e o volume cai abaixo de 30, então ele **continua coberto**. A cobertura é permanente nesta spec; só a regra de queda da SPEC-011 reabre o assunto. | unitário |
| CA-10 | Intervalo de manutenção = `clamp(round(7 × pmax / p), 7, 28)` dias, em milésimos inteiros, com pmax = a maior prioridade entre os assuntos elegíveis no dia. Com pmax = 1,000: p = 1,000 → 7; 0,800 → 9; 0,700 → 10; 0,500 → 14; 0,400 → 18; 0,300 → 23; 0,200 → 28 (35 limitado a 28); p = 0 → sem manutenção. | unitário |
| CA-11 | Dado `banco_dados` coberto com última prática em 03/12 e intervalo 7, então ele é candidato a manutenção (`maintenance`, lote de 10) a partir de **10/12**, e não em 07/12 nem em 09/12. Qualquer prática do assunto, inclusive manutenção antecipada, reinicia a contagem. | unitário |
| CA-12 | Dado um resultado externo de "20 questões de Redes" com 20 feitas, 14 acertos e 2 acertos com dúvida ou chute, então a taxa é (6 + 2) / 20 = **40%** → teoria completa. Com o campo de dúvida vazio, a taxa é 6/20 = 30% → teoria dirigida, se o usuário marcou subtópicos com erro; senão, só o lote de 10. | unitário |
| CA-13 | Dado prática interna e externa no mesmo assunto, a cobertura e o acerto firme usam a combinação com λ (padrão 0,5, Q-20 e relatório § 8): `(firme_int + λ × firme_ext) / (n_int + λ × n_ext)` sobre as últimas 20 unidades. A unidade é uma questão. As unidades de um lote externo ficam no fim do último dia do período. Um lote parcial entra pro rata. O volume de 30 conta as questões sem desconto. Firme externo = acertos − acertos com dúvida ou chute (P-5). | unitário |

### 4.2 Ciclo e prioridade (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-14 | Dado os pesos 6 e 4 da fixture, então as fatias são 600 e 400 e as prioridades são as da tabela da fixture (`eng_software` = 0,800 exatos). Dado pesos 10 e 4, então as fatias são 714 e 286 (maior resto) e `eng_software` = 0,857. | unitário |
| CA-15 | Dado nenhum alvo com peso > 0 (todos 0, ou nenhum alvo), quando gero o plano, então o resultado é `{ ok: false, reason: 'no_weighted_target' }`. Dado alvos com peso > 0 e todas as provas com data ≤ hoje, então é `{ ok: false, reason: 'all_exams_past' }`. | unitário |
| CA-16 | Exceção 1: com a fixture (T1 sem edital), `legislacao_tribunal` não é candidato em nenhum dia. Com T1 publicado e inscrito, ele é candidato com prioridade 0,600. Com T1 publicado e **não** inscrito, continua bloqueado. | unitário |
| CA-17 | Ordem das classes no preenchimento: (1) teoria completa + lote; (2) lote de continuação e abertura em andamento com o lote já iniciado; (3) teoria dirigida, presa ao lote do mesmo assunto no mesmo dia; (4) manutenção vencida; (5) abertura; (6) manutenção antecipada, usada como enchimento. Dentro da classe, a ordem é urgência decrescente (prioridade decrescente nas manutenções), depois `sort_order` e `id`. Com a fixture em 07/12, a ordem dos candidatos é: `redes` (1), `eng_software` (2 e 3), `seg_infra`, `portugues`, `governanca_ti`, `sist_operacionais` (5). | unitário |
| CA-18 | Exceção 2 desligada (padrão): nenhum efeito. Ligada com perfil `infra` e 180 min por semana: num **sábado** com 120 min de `infra` feitos na semana, a primeira unidade de ciclo do dia vai para o candidato `infra` de maior classe e urgência. Numa **sexta** com os mesmos 120 min (3 dias restantes), a regra não dispara. Com 180 min já feitos, também não dispara. | unitário |
| CA-19 | Exceção 3: na fixture, `redes`, `eng_software` e `seg_infra` têm unidade em 07/12 e não recebem unidade em 08/12. Dado um dia em que o único candidato com urgência > 0,2 é um assunto que teve unidade ontem, então esse assunto é escolhido. | unitário |

### 4.3 Distribuição do dia (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-20 | **Fixture F em 07/12:** capacidade 180; revisões 30 min (30 ≤ teto 72); ciclo 150. Itens, nesta ordem: revisões 30; `redes` teoria completa 30 + 10 questões (30); `eng_software` teoria dirigida 30 (Requisitos, UML, Padrões) + 10 questões (30); `seg_infra` abertura com **10 de 20** questões (30). Tempo livre 0. Soma 180. | unitário |
| CA-21 | **Fixture F em 08/12 (projeção):** exceção 3 tira `redes`, `eng_software` e `seg_infra`; itens: revisões 30; `portugues` abertura 20 (60); `governanca_ti` abertura 20 (60); `sist_operacionais` abertura 10 de 20 (30). | unitário |
| CA-22 | Fila acima do teto: capacidade 180, 100 cartões vencidos → revisões **72** (40%), **atrasadas: 28**, ciclo 108. Fila abaixo do teto: 10 vencidos → revisões 10 e ciclo 170 (a sobra volta ao ciclo). Teto com fração: capacidade 75 → teto `floor(75 × 40 / 100)` = 30. | unitário |
| CA-23 | Dia com 0 min, seja por perfil (domingo = 0) ou por período de folga: o dia sai com `kind: 'off'`, sem itens, e as revisões vencidas passam para o dia seguinte. O total de vencidos do dia seguinte inclui os do dia de folga. | unitário |
| CA-24 | Sessão maior que o dia: sessão 90, capacidade 60, nenhuma revisão → uma única unidade de até 60 min (`min(sessão, sobra)`). Com abertura como única candidata: 20 questões (60 min). | unitário |
| CA-25 | Bloco mínimo: quando a sobra do ciclo fica abaixo de 15 min, nenhuma unidade é criada e o dia mostra **tempo livre: N min**. Exemplo: ciclo 108 com `redes` (60) e `eng_software` lote (30) → sobra 18 → teoria dirigida de 1 subtópico (10 min) → sobra 8 → tempo livre 8. | unitário |
| CA-26 | Enchimento: quando todos os candidatos das classes 1 a 5 do dia já foram usados e ainda sobram ≥ 15 min, entram manutenções antecipadas de assuntos cobertos, por prioridade decrescente, respeitando a exceção 3. Sem coberto disponível, a sobra vira tempo livre. | unitário |
| CA-27 | Assunto sem questões no Gabarita (banco vazio): o item de questões tem `practice: 'external_only'` e o texto "Faça 20 questões de Redes de computadores fora do Gabarita e registre o resultado". Com ≥ N questões do assunto não respondidas nos últimos 30 dias, o item tem `practice: 'gabarita_or_external'`. Teoria de assunto sem material aprovado: `material: 'none'` e o texto "Sem material curado para este assunto". | unitário · componente |
| CA-28 | Uma unidade nunca passa da sessão típica: com sessão 50, uma abertura de 20 vira 16 questões (48 min) no dia, e as 4 restantes continuam como abertura em andamento num dia seguinte. | unitário |

### 4.4 Data da prova, teto do FSRS e reta final (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-29 | Revisão em 2026-12-07 de um cartão de `seg_infra` (só T1), com T1 em 2027-02-05 → `computeMaximumInterval` = **60**. Com `fsrs(buildFsrsParameters(settings, 60))` da `ts-fsrs`, nenhuma nota (1 a 4) produz `due` depois de 2027-02-05. | unitário (com a biblioteca) |
| CA-30 | Vários alvos: um cartão de assunto com incidência > 0 em T1 (2027-02-05) e em T3 (2027-05-10, peso 2) → teto pela **última** prova, 154 dias. Um cartão de assunto em T1 e em T2 (sem data) → **sem teto** (`null`; vale o padrão da biblioteca). Um alvo com peso 0 não conta. Um cartão `question` cuja questão tem dois assuntos usa a regra sobre a união dos alvos dos dois. Um cartão `concept` usa o assunto do subtópico. | unitário |
| CA-31 | Prova amanhã: revisão em 2027-02-04, prova em 2027-02-05 → teto **1**; o próximo `due` cai no máximo no dia da prova. Prova hoje: a prova de hoje não é futura, então o alvo não conta. Sem outra prova futura, o teto é `null`. `computeMaximumInterval` **nunca devolve 0**, porque a `ts-fsrs` troca 0 pelo padrão de 36.500 dias (`props?.maximum_interval \|\| default_maximum_interval`). | unitário |
| CA-32 | Prova passada: em 2027-02-06, T1 (prova em 05/02) não entra nas fatias. Com T2 sozinho, a fatia de T2 é 1000 e `seg_infra` (só T1) tem prioridade 0 e sai do ciclo. As revisões dos cartões dele continuam na fila. | unitário |
| CA-33 | Dia de prova (P-1, padrão "folga automática"): 2027-02-05 sai com `kind: 'exam_day'`, capacidade 0 e nenhum item. As revisões vencidas continuam contadas e passam para o dia seguinte. | unitário |
| CA-34 | Reta final (Q-14), com T1 de fatia 600 ≥ 250 e prova em 2027-02-05: **2027-01-08** (28 dias antes) está na reta final e 2027-01-07 (29 dias) não está. Na reta final: nenhuma unidade da classe 5 (abertura de assunto não aberto); uma abertura em andamento continua; o teto de revisões é **60%** (180 → 108); a sobra vai para manutenção antecipada, primeiro dos assuntos do programa de T1 por prioridade e depois dos demais. | unitário |
| CA-35 | Reta final por alvo de fatia pequena: T3 com fatia 125 < 250 não ativa a reta final, nem nos 28 dias antes da prova dele. | unitário |

### 4.5 Calendário, projeção e determinismo (domínio e dados)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-36 | `generatePlan` devolve exatamente 14 dias, de `today` a `today + 13`. Dias passados nunca são gerados. Um dia travado vem igual ao recebido em `lockedDays`, mas com as revisões atrasadas recalculadas (a contagem continua viva). | unitário |
| CA-37 | **Determinismo:** a mesma entrada gera dois planos profundamente iguais e a mesma `inputFingerprint`. A mesma entrada com os arrays embaralhados (alvos, assuntos, prática, histórico, em 50 permutações geradas com semente fixa) gera o mesmo plano. | unitário (propriedade) |
| CA-38 | Projeção: com 2 assuntos A (prioridade 1,0) e B (0,6) não abertos, capacidade 60 por dia, sem revisões, sessão 60 e premissa de projeção de 30% de erro, hoje 07/12: 07/12 abertura A; 08/12 abertura B (A barrado pela exceção 3); 09/12 lote de 10 de A, A **coberto em 09/12** (30 respostas, firme 14/20), tempo livre 30; 10/12 lote de B, **B coberto em 10/12**. A projeção mostra "2 de 2 assuntos cobertos" e a data de cada um. | unitário |
| CA-39 | Projeção até a prova: com um alvo com data, a projeção vai até a véspera da prova e lista, por alvo, os assuntos com incidência > 0 cobertos até lá ("N de M; X% da prioridade") e os não alcançados. Sem data em nenhum alvo, ela vai até `today + 120` com o aviso "Sem data de prova: projeção de 120 dias". | unitário |
| CA-40 | Gravação idempotente: na primeira leitura do dia, `ensurePlan` grava uma `plan_revisions` (`daily_roll`, ou `initial` se não houver revisão anterior) e os itens dos 14 dias. Uma segunda leitura com a mesma entrada não grava nada (mesma impressão digital). Duas leituras simultâneas geram uma só revisão (trava consultiva por usuário em `replace_plan_horizon`). | integração |
| CA-41 | Estabilidade do dia de hoje: depois da geração do dia, registrar um resultado regrava só os dias depois de hoje (`result_recorded`), e os itens pendentes de hoje não mudam. Mudança de entrada (pesos, perfil, catálogo) regrava os pendentes de hoje também (`inputs_changed`). Itens `done` e `skipped` nunca são apagados. Dias travados (`day_locks`) nunca são regravados. | integração |
| CA-42 | Itens de dias passados nunca são alterados pela geração. Ao rolar o dia, o item de revisão de um dia passado recebe `result_answered` = revisões feitas naquele dia (de `review_logs`) e `status = 'done'` se isso cobriu o planejado. | integração |

### 4.6 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-43 | `schedule_items` tem as colunas novas da § 5.3 com as restrições: `result_correct` entre 0 e `result_answered`; `result_doubtful` entre 0 e `result_correct`; resultado só com `status = 'done'`; `planned_questions` só com `stage = 'questions'`; `due_cards` só com `type = 'review'`. Inserir uma linha que viole qualquer uma falha. | pgTAP |
| CA-44 | `plan_revisions` e `day_locks` têm RLS ativa com política `owner_*`. O usuário A não lê, não altera, não apaga e não grava em nome de B. `anon` não lê nada. A FK de `user_id` para `auth.users` tem `on delete cascade`. Apagar uma revisão deixa `schedule_items.plan_revision_id` nulo. | pgTAP |
| CA-45 | `replace_plan_horizon` é `security invoker`, com `search_path = ''`. Ela grava a revisão e os itens numa transação, apaga só itens `pending` do próprio usuário no intervalo pedido, fora de dias travados, e é no-op quando a impressão digital é igual à da última revisão. Chamada por B sobre os dados de A, não afeta nada. | pgTAP |
| CA-46 | `settings.weak_profile_quota_profile` e `weak_profile_quota_minutes` são ambos nulos (cota desligada) ou ambos preenchidos, com minutos entre 30 e 1.200. | pgTAP |

### 4.7 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-47 | `/plan` mostra o plano de hoje: cabeçalho com a data por extenso; capacidade ("180 min hoje"); bloco de revisões ("Revisões: 30 min · 30 cartões" ou, acima do teto, "Revisões: 72 min · atrasadas: 28"); os itens na ordem, cada um com ícone **e** texto do tipo (Revisão, Questões, Teoria, Manutenção); tempo livre quando houver; etiqueta "Reta final" ou "Dia de prova" quando couber. | componente · E2E |
| CA-48 | `/plan?view=week` mostra 7 cartões de dia a partir de hoje, com um link para os dias 8 a 14. Cada cartão traz a data, a capacidade, os minutos de revisão, a lista curta dos itens, o tempo livre e as etiquetas "Folga", "Dia de prova", "Reta final" e "Travado" (ícone de cadeado com texto). Até 1023 px, os cartões ficam empilhados. A partir de 1024 px, ficam numa grade de 7 colunas sem rolagem lateral. | componente · E2E |
| CA-49 | Registrar resultado externo de um item de questões: o formulário pede "Questões feitas" (preenchido com o planejado), "Acertos", "Acertos com dúvida ou chute (opcional)" e, se o item tem subtópicos, "Subtópicos em que errou (opcional)". Valores inválidos (acertos > feitas, dúvida > acertos, fora de 1 a 200) mostram erro no campo em português, sem perder o que foi digitado. O envio funciona sem JavaScript. Depois de gravar, o item fica "Feito" (ícone + texto), aparece a taxa ("Erro ou dúvida: 40%") e o próximo passo do assunto ("Próximo passo em Redes: teoria completa e 10 questões"). | componente · integração · E2E |
| CA-50 | Item de teoria: "Marcar como feita" e "Pular"; mostra os links do material aprovado ou "Sem material curado para este assunto". Item de questões: "Pular". Pular grava `status = 'skipped'`. | componente · E2E |
| CA-51 | Sem alvo com peso > 0: `/plan` mostra `EmptyState` com "Seu plano começa quando um alvo tiver peso" e o link "Definir pesos" para as Configurações (SPEC-009). Se houver revisões vencidas, a contagem continua visível ("Revisões vencidas: 12"). Com todas as provas passadas: "Suas provas já passaram. Atualize seus alvos." | componente · E2E |
| CA-52 | Projeção: o bloco "Até a prova" mostra, por alvo com data, "TRT-3 · 05/02/2027: 6 de 9 assuntos cobertos (78% da prioridade)" e a lista recolhível dos não alcançados. Sem data: "Sem data de prova: projeção de 120 dias". O texto deixa claro que é estimativa: "Estimativa com o ritmo atual". | componente |
| CA-53 | Configurações › "Plano de estudos": caixa "Reservar tempo semanal para um perfil" (desmarcada por padrão); ao marcar, aparecem "Perfil" (Sistemas, Infraestrutura, Comum) e "Minutos por semana". A gravação valida com Zod. | componente · integração · E2E |
| CA-54 | Acessibilidade: axe sem violações sérias em `/plan` (dia e semana) nos dois temas; tudo operável por teclado com foco visível; cada dia é uma região com título (`h2`); os itens ficam em lista ordenada; alvos de toque de 44 px; a 360 px, nada rola na horizontal. | E2E |
| CA-55 | Estados: carregando (esqueleto do cartão de dia), erro de leitura (`Notice` de erro com "Tentar de novo") e sucesso da gravação (mensagem com `role="status"`). | componente |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/planner/domain/params.ts` (+ teste) | Criar | `PlannerParams`, `DEFAULT_PLANNER_PARAMS` (§ 5.2.1) |
| domain | `src/modules/planner/domain/types.ts` | Criar | Tipos de entrada e saída (§ 5.2) |
| domain | `src/modules/planner/domain/dates.ts` (+ teste) | Criar | Aritmética de `LocalDate` (dias entre datas, dia da semana, semana de segunda a domingo), sem fuso |
| domain | `src/modules/planner/domain/shares-and-priority.ts` (+ teste) | Criar | Alvos ativos por dia, fatias em milésimos (maior resto) e prioridade por dia via `computeTopicPriority` de `@/modules/topics/domain` (CA-14, CA-15, CA-32) |
| domain | `src/modules/planner/domain/reverse-method.ts` (+ teste) | Criar | Lotes, taxa de erro ou dúvida, faixas, cobertura, estado do assunto, próxima ação, distribuição pelos subtópicos (CA-1 a CA-13) |
| domain | `src/modules/planner/domain/maintenance.ts` (+ teste) | Criar | Intervalo de manutenção e vencimento (CA-10, CA-11) |
| domain | `src/modules/planner/domain/cycle.ts` (+ teste) | Criar | Candidatos, classes, ordem, exceções 1 a 3 (CA-16 a CA-19) |
| domain | `src/modules/planner/domain/day-allocation.ts` (+ teste) | Criar | Capacidade, teto de revisões, preenchimento, enchimento, tempo livre (CA-20 a CA-28) |
| domain | `src/modules/planner/domain/exam-date.ts` (+ teste) | Criar | `computeMaximumInterval`, `buildFsrsParameters`, dia de prova, reta final (CA-29 a CA-35) |
| domain | `src/modules/planner/domain/generate-plan.ts` (+ teste, + `generate-plan.property.test.ts`) | Criar | `generatePlan`: horizonte, projeção dia a dia, travas (CA-36 a CA-39) |
| domain | `src/modules/planner/domain/fingerprint.ts` (+ teste) | Criar | JSON canônico e FNV-1a de 64 bits (CA-37, CA-40) |
| domain | `src/modules/planner/domain/plan-diff.ts` (+ teste) | Criar | Diff resumido entre dois planos (unidades adicionadas, removidas e movidas por data). A SPEC-011 reaproveita |
| domain | `src/modules/planner/domain/index.ts` | Criar | Reexporta funções e tipos puros (o módulo `review` importa `computeMaximumInterval` e `buildFsrsParameters` por aqui) |
| data | `src/modules/planner/data/planner-repository.ts` (+ `.int.test.ts`) | Criar | Leitura da entrada (perfil e alvos via SPEC-009, catálogo via SPEC-008, `answers` + `question_topics`, resultados de `schedule_items`, `cards` vencidos, `review_logs` do dia, `day_locks`, última `plan_revisions`); chamada de `replace_plan_horizon`; gravação de resultado |
| actions | `src/modules/planner/actions/ensure-plan.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor **sem** `'use server'`: calcula `today` com o fuso, monta a entrada, gera, compara a impressão digital, grava e devolve a visão (CA-40 a CA-42) |
| actions | `src/modules/planner/actions/plan-schemas.ts` (+ teste) | Criar | Zod de consulta (`view`, `date`) e dos formulários de resultado, teoria e pular (CA-49) |
| actions | `src/modules/planner/actions/record-item-result.ts`, `complete-theory.ts`, `skip-item.ts` (+ `.int.test.ts`) | Criar | `'use server'`: validam, gravam e regravam os dias depois de hoje (`result_recorded`) |
| actions | `src/modules/planner/actions/save-planner-preferences.ts` (+ `.int.test.ts`) | Criar | `'use server'`: cota opcional (CA-53) |
| components | `src/modules/planner/components/PlanDayView.tsx`, `PlanWeekView.tsx`, `DayCard.tsx`, `PlanItemRow.tsx`, `ItemResultForm.tsx`, `CoverageProjection.tsx`, `NoPlanState.tsx`, `PlannerPreferencesSection.tsx` (+ testes) | Criar | Telas e estados da § 5.4 |
| módulo | `src/modules/planner/index.ts` | Criar | Exporta `ensurePlan`, as Server Actions, `PlanDayView`, `PlanWeekView`, `PlannerPreferencesSection` |
| app | `src/app/(app)/plan/page.tsx`, `loading.tsx`, `error.tsx` | Criar | Lê `?view=&date=`, chama `ensurePlan`, compõe; `metadata` "Plano" |
| app | `src/app/(app)/settings/page.tsx`, `navigation.tsx` | Alterar | Seção "Plano de estudos"; item "Plano" (ícone Lucide `CalendarDays`) |
| shared/ui | — | — | Reusa `PageSection`, `Field`, `SelectField`, `CheckboxField`, `Notice`, `EmptyState`, `Tag`, `Button` |
| design | `design/components.css`, doc 05 | Alterar | `gb-day-card`, `gb-plan-item`, `gb-week-grid`, `gb-coverage` (antes do código, doc 05) |
| banco | `supabase/migrations/<timestamp>_planner_calendar.sql` | Criar | § 5.3 |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `supabase/tests/planner.test.sql`; `supabase/tests/rls.test.sql` e `scripts/public-tables.test.ts` | Criar/Alterar | CA-43 a CA-46; tabelas novas no teste de catálogo do ADR-014 |
| testes | `tests/factories/planner.ts` | Criar | Fixture F (perfil, alvos, assuntos, prática) para unitário, integração e E2E |
| testes | `tests/e2e/journey-04-plan.spec.ts`, `tests/e2e/pages/PlanPage.ts` | Criar | Jornada 4 revista (doc 07): plano gerado → registrar resultado externo → próximo passo → semana → celular e axe |
| dependência | `package.json` | Alterar | `ts-fsrs` em versão exata (6.0.1 era a `latest` em 2026-12-03; ver D-2) |
| docs | docs 01, 03, 04, 05, 06, 07, 08, `CHANGELOG.md` | Alterar | § 3 |

### 5.2 Contratos

#### 5.2.1 Parâmetros (padrões entre colchetes, estilo doc 04)

```ts
// src/modules/planner/domain/params.ts
/** Percentages are integers (40 = 40%) so every threshold is compared without floating point. */
export type PlannerParams = {
  openingQuestions: number;                 // [20]
  followUpQuestions: number;                // [10]  also the maintenance batch
  fullTheoryMissPercent: number;            // [40]  miss rate ≥ this → full theory
  targetedTheoryMissPercent: number;        // [20]  miss rate ≥ this (and < full) → targeted theory
  fullTheoryMinutes: number;                // [30]
  targetedTheoryMinutesPerSubtopic: number; // [10]
  targetedTheoryMaxSubtopics: number;       // [3]
  coveredMinAnswers: number;                // [30]  in the mastery window
  coveredRecentAnswers: number;             // [20]
  coveredFirmPercent: number;               // [70]
  masteryWindowDays: number;                // [60]  docs/04 § Domínio
  externalWeight: number;                   // [0.5] λ, Q-20
  maintenanceBaseDays: number;              // [7]
  maintenanceMaxDays: number;               // [28]
  minutesPerQuestion: number;               // [3]
  minutesPerReviewCard: number;             // [1]
  minBlockMinutes: number;                  // [15]
  reviewCapPercent: number;                 // [40]  docs/04 § Sessão diária
  finalStretchDays: number;                 // [28]  SPEC-019 Q9
  finalStretchReviewCapPercent: number;     // [60]  Q-14
  finalStretchMinSharePermille: number;     // [250] P-2
  horizonDays: number;                      // [14]  R-4
  projectionMissPercent: number;            // [30]  P-3
  projectionDaysWithoutExam: number;        // [120]
  repeatUrgencyThreshold: number;           // [0.2] docs/04 exceção 3
  quotaTriggerDaysLeft: number;             // [2]   docs/04 exceção 2
  examDayOff: boolean;                      // [true] P-1
  gabaritaRecentDays: number;               // [30]  questions answered in this window do not count as available
};
export const DEFAULT_PLANNER_PARAMS: PlannerParams;
```

Os parâmetros não são editáveis pelo usuário nesta spec: só a cota opcional é. Eles ficam num único objeto para os testes variarem os valores, para cada revisão do plano gravar os valores usados (`plan_revisions.params`) e para uma mudança futura de padrão ser explicável.

#### 5.2.2 Método reverso

```ts
// src/modules/planner/domain/types.ts
export type LocalDate = string; // 'YYYY-MM-DD' in the user's time zone (R-13)
export type Confidence = 'guess' | 'doubt' | 'certain';

export type PracticeRecord =
  | {
      kind: 'internal';               // one answer given in Gabarita (answers + question_topics)
      id: string;
      topicId: string;
      subtopicId: string | null;
      date: LocalDate;
      answeredAt: string;             // ISO, only for ordering within the day
      correct: boolean | null;        // null = blank
      confidence: Confidence | null;
      scheduleItemId: string | null;
    }
  | {
      kind: 'external';               // aggregate: plan item result now, SPEC-014 import later
      id: string;
      topicId: string;
      endDate: LocalDate;             // units are placed at the end of this day
      answered: number;
      correct: number;
      doubtful: number | null;        // correct with doubt or guess; null = not informed
      missedSubtopicIds: ReadonlyArray<string>;
      scheduleItemId: string | null;
      provisional: boolean;           // true for a plan item result (relatório TEC § 7, item 2)
    };

export type BatchOutcome = {
  answered: number;
  misses: number;                     // wrong + blank + correct with guess/doubt (CA-2)
  missesBySubtopic: ReadonlyMap<string, number>; // empty when not classified
};

export type MissBand = 'full_theory' | 'targeted_theory' | 'none';

export type TopicStage =
  | { kind: 'unopened' }
  | { kind: 'opening'; answeredSoFar: number }                          // < openingQuestions
  | { kind: 'theory_pending'; band: 'full_theory' | 'targeted_theory';
      subtopicIds: ReadonlyArray<string>; batchSoFar: number }          // after a batch above a limit
  | { kind: 'follow_up'; batchSoFar: number }                           // band none, not covered
  | { kind: 'covered'; coveredOn: LocalDate; lastPracticeDate: LocalDate };

export type TopicAction =
  | { kind: 'opening'; questions: number; subtopicAllocation: SubtopicAllocation }
  | { kind: 'full_theory_and_batch'; theoryMinutes: number; questions: number }
  | { kind: 'batch'; questions: number; targetedTheory: { subtopicIds: ReadonlyArray<string>; minutes: number } | null }
  | { kind: 'maintenance'; questions: number; dueOn: LocalDate }
  | { kind: 'none' };

export type SubtopicAllocation = ReadonlyArray<{ subtopicId: string; questions: number }>;

// src/modules/planner/domain/reverse-method.ts
export function missRate(outcome: BatchOutcome): { misses: number; answered: number };
export function missBand(outcome: BatchOutcome, params: PlannerParams): MissBand;
/** Replays the topic history in date order; deterministic, no I/O. Theory completion comes from done theory items. */
export function deriveTopicStage(
  topicId: string,
  practice: ReadonlyArray<PracticeRecord>,
  theoryDone: ReadonlyArray<{ topicId: string; date: LocalDate }>,
  today: LocalDate,
  params: PlannerParams,
): TopicStage;
export function isCovered(
  topicId: string, practice: ReadonlyArray<PracticeRecord>, asOf: LocalDate, params: PlannerParams,
): boolean;
export function nextTopicAction(
  stage: TopicStage, topic: PlannerTopic, programSubtopicIds: ReadonlySet<string> | null,
  maintenanceIntervalDays: number | null, date: LocalDate, params: PlannerParams,
): TopicAction;
export function allocateBySubtopic(questions: number, subtopics: ReadonlyArray<{ id: string; sortOrder: number }>): SubtopicAllocation;
```

Regras (em ordem de avaliação, por assunto):
1. **Lote.** Os registros de prática se acumulam até o tamanho do lote corrente: [20] na abertura e [10] nas continuações. Um registro nunca é partido (CA-7). Respostas internas fora de item do plano também contam.
2. **Faixa.** Quando o lote fecha, `missBand` decide: `misses × 100 ≥ 40 × answered` → `full_theory`; senão, `≥ 20 × answered` → `targeted_theory`; senão, `none` (CA-6).
3. **Teoria pendente.** Com `full_theory`, a próxima ação é teoria completa + lote. Com `targeted_theory` e subtópicos com erro (por classificação interna ou marcados pelo usuário no resultado externo), é lote + teoria dirigida dos até 3 subtópicos com mais erros. Sem subtópicos conhecidos, é só o lote. A teoria deixa de estar pendente quando o item de teoria é marcado como feito **ou** quando o lote seguinte fecha sem ela, porque a faixa nova decide.
4. **Cobertura.** Depois de cada lote, e a cada data na projeção: volume na janela ≥ [30] **e** firme nas últimas [20] unidades ≥ [70%] (CA-8, CA-13) → `covered`, que é permanente nesta spec (CA-9).
5. **Manutenção.** Um coberto volta como lote de [10] quando `lastPracticeDate + intervalo ≤ data` (§ 5.2.3).

#### 5.2.3 Manutenção: fórmula proposta

```
intervalo(a) = clamp( round( base × pmax / p(a) ), base, máximo )   base = [7], máximo = [28]
```

O cálculo usa milésimos inteiros: `round` é `floor((2 × 7 × pmax + p) / (2 × p))`. `pmax` é a maior prioridade entre os assuntos elegíveis no dia, e p = 0 → sem manutenção.

**Por quê:** o intervalo é inversamente proporcional à prioridade, como pedido. A normalização por `pmax` garante que o assunto mais importante volte toda semana, qualquer que seja a escala dos pesos. O piso de 7 dias impede que a manutenção concorra com o assunto em andamento. O teto de 28 dias garante pelo menos duas manutenções na janela de 60 dias do domínio, para o domínio não envelhecer. Alternativas descartadas na § 7.

#### 5.2.4 Ciclo: candidatos e ordem

```ts
export type UnitClass =
  | 1 // full theory + batch
  | 2 // follow-up batch, or an opening already started
  | 3 // targeted theory (attached to its class-2 batch, same day only)
  | 4 // due maintenance
  | 5 // opening of an unopened topic
  | 6; // early maintenance (filler)

export type PlanRule =
  | 'due_reviews' | 'topic_opening' | 'follow_up_batch' | 'full_theory'
  | 'targeted_theory' | 'maintenance' | 'early_maintenance';

export type Candidate = {
  topicId: string;
  unitClass: UnitClass;
  urgency: number;          // priority × (1 − mastery), mastery frozen at generation time
  priority: number;
  action: TopicAction;
  sortOrder: number;
};

export function eligibleTopics(input: PlannerInput, date: LocalDate, priorities: ReadonlyMap<string, number>): ReadonlyArray<string>; // exceção 1, prioridade > 0
export function orderCandidates(candidates: ReadonlyArray<Candidate>): ReadonlyArray<Candidate>; // classe, urgência (ou prioridade nas manutenções), sortOrder, id
export function applyRepeatRule(ordered: ReadonlyArray<Candidate>, yesterdayTopicIds: ReadonlySet<string>, params: PlannerParams): ReadonlyArray<Candidate>; // exceção 3
export function applyWeakProfileQuota(ordered: ReadonlyArray<Candidate>, quota: WeakProfileQuota | null, minutesDoneThisWeek: number, date: LocalDate, params: PlannerParams): ReadonlyArray<Candidate>; // exceção 2
```

A ordem das classes é a inversa da ordem de sacrifício da SPEC-011: o que entra por último é o que sai primeiro. Revisões não têm classe. Elas saem de um orçamento separado (o teto) e nunca são cortadas.

#### 5.2.5 Distribuição do dia

```ts
export type PlannerProfile = {
  dailyMinutes: Readonly<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', number>>; // 0..1440, SPEC-009
  sessionMinutes: number;                                     // 15..240, SPEC-009
  unavailability: ReadonlyArray<{ start: LocalDate; end: LocalDate }>; // inclusive, SPEC-009
  weakProfileQuota: WeakProfileQuota | null;                  // Q-15
  newCardsPerDay: number;                                     // settings.new_cards_per_day
};
export type WeakProfileQuota = { profile: 'systems' | 'infra' | 'common'; minutesPerWeek: number };

export type ReviewQueue = {
  dueToday: number;                                  // due until end of today + new cards within the daily limit
  dueOn: ReadonlyMap<LocalDate, number>;             // cards whose current due falls on each future day
};

export type PlanItem = {
  topicId: string | null;                            // null for reviews
  rule: PlanRule;
  stage: 'review' | 'reading' | 'questions';         // cycle_stage: 'reading' = theory block
  minutes: number;
  plannedQuestions: number | null;
  subtopicAllocation: SubtopicAllocation;            // questions per subtopic, or theory subtopics with 0
  dueCards: number | null;                           // review item only
  practice: 'gabarita_or_external' | 'external_only' | null;
  material: 'available' | 'none' | null;             // theory only
  unitClass: UnitClass | null;
};

export type PlanDay = {
  date: LocalDate;
  kind: 'study' | 'off' | 'exam_day';
  locked: boolean;
  capacityMinutes: number;
  reviewCapMinutes: number;
  reviewMinutes: number;
  overdueReviews: number;                            // due cards that do not fit the cap ("atrasadas: N")
  items: ReadonlyArray<PlanItem>;
  freeMinutes: number;
  finalStretchTargetIds: ReadonlyArray<string>;
};

export function dayCapacity(profile: PlannerProfile, date: LocalDate, examDates: ReadonlyArray<LocalDate>, params: PlannerParams): { kind: PlanDay['kind']; minutes: number };
export function reviewBudget(capacity: number, dueCards: number, capPercent: number, params: PlannerParams): { minutes: number; overdue: number; capMinutes: number };
export function fillDay(capacityForCycle: number, ordered: ReadonlyArray<Candidate>, profile: PlannerProfile, params: PlannerParams): { items: PlanItem[]; freeMinutes: number; usedTopicIds: string[] };
```

Algoritmo de um dia D, para cada data do horizonte em ordem:
1. `dayCapacity`: 0 se D estiver num período de folga ou for dia de prova de um alvo com peso > 0 (P-1); senão, os minutos do dia da semana.
2. Revisões: `capMinutes = floor(capacidade × teto / 100)`, com teto [40] ou [60] na reta final; `minutes = min(vencidos × minutesPerReviewCard, capMinutes)`; `overdue` = vencidos que não couberam. Os vencidos de D+1 são `overdue(D) + dueOn(D+1)`.
3. Ciclo = capacidade − revisões. Candidatos elegíveis em D: prioridade do dia > 0 e exceção 1. A ordem segue a § 5.2.4, depois as exceções 3 e 2.
4. Preenchimento: enquanto `sobra ≥ minBlockMinutes` e houver candidato, o próximo candidato recebe uma unidade de até `min(sessão, sobra)` minutos. Um assunto recebe no máximo uma unidade de classe 1, 2, 4, 5 ou 6 por dia.
   - Classe 1: teoria `min(30, tamanho)` e depois questões `floor((tamanho − teoria) / 3)`.
   - Classes 2, 4, 5 e 6: questões `min(restantes do lote, floor(tamanho / 3))`.
   - Classe 3: só se o lote do mesmo assunto já entrou no dia. São tantos subtópicos de 10 min quantos couberem (CA-25). O que não cabe no dia é descartado (a SPEC-011 registra isso como sacrifício).
   - Uma unidade com 0 questões e 0 teoria não é criada.
5. Enchimento (classe 6) e tempo livre (CA-26).
6. Na projeção (D > hoje), o resultado de cada unidade planejada é presumido com a premissa de [30%] de erro, sem teoria dirigida. As questões firmes são `round(0,7 × n)`. Com isso, o estado do assunto avança para a data seguinte (P-3). O domínio e a urgência ficam congelados nos valores de hoje.

#### 5.2.6 Data da prova e teto do FSRS

```ts
export type PlannerTarget = {
  id: string;                                       // exam_position_id (SPEC-008)
  label: string;                                    // e.g. 'TRT-3 · Analista Judiciário · TI'
  weight: number;                                   // 0..10 (SPEC-009, ADR-015)
  enrolled: boolean;
  noticePublished: boolean;                         // from the catalog
  examDate: LocalDate | null;                       // catalog date, else the user's estimate, else null
  incidences: ReadonlyMap<string, 0 | 0.5 | 1>;     // topicId → incidence for this exam position
  programSubtopicIds: ReadonlySet<string> | null;   // null when the catalog has no subtopic-level program
};

/**
 * Days from reviewDate to the relevant exam: the latest future exam (examDate > reviewDate) among
 * targets with weight > 0 whose program includes any of the card's topics. null = no cap: some such
 * target has no date, or none is future. Never 0: ts-fsrs replaces a falsy maximum_interval with 36500.
 */
export function computeMaximumInterval(
  cardTopicIds: ReadonlyArray<string>, targets: ReadonlyArray<PlannerTarget>, reviewDate: LocalDate,
): number | null;

/** Partial<FSRSParameters> for fsrs(): request_retention from settings, maximum_interval only when capped. */
export function buildFsrsParameters(
  settings: { desiredRetention: number }, maximumInterval: number | null,
): { request_retention: number; maximum_interval?: number };
```

**Como a `ts-fsrs` recebe o teto** (conferido no pacote publicado, nas versões 5.4.2 e 6.0.1, em `dist/index.d.ts`/`index.d.mts` e no README § Usage › Custom parameters): `FSRSParameters` tem `maximum_interval: number` (padrão `default_maximum_interval = 36500`), e o agendador recebe um objeto parcial, `fsrs({ request_retention: 0.9, maximum_interval: 60 })`, ou um completo, `fsrs(generatorParameters({ maximum_interval: 60 }))`. O README diz que "`maximum_interval` caps how far into the future a card can be scheduled". No código, `next_interval` aplica `Math.min(Math.max(1, Math.round(s × modificador)), maximum_interval)`, e a faixa de *fuzz* também respeita o teto. **Cuidado verificado no código:** `generatorParameters` faz `props?.maximum_interval || default_maximum_interval`, então passar 0 vira 36.500. Por isso o teto mínimo é 1 e "sem teto" é ausência da chave, nunca 0 (CA-31). Como os parâmetros são fixos por instância, o módulo de revisão cria um agendador por avaliação com o teto daquele cartão. O objeto é leve, e isso não pede cache.

**Por que a última prova futura que inclui o assunto, e não a primeira:** o FSRS agenda o próximo `due` para quando a probabilidade de lembrar cair à retenção desejada [0,90]. Antes do `due`, ela é maior que isso. Então qualquer prova antes do `due` já está coberta com pelo menos a retenção desejada, sem revisão extra. Limitar o intervalo pela **primeira** prova encurtaria todos os intervalos seguintes e multiplicaria revisões sem ganho além da retenção pedida. Limitar pela **última** satisfaz "nenhuma revisão agendada depois da prova" para o único limite que importa: depois da última prova que cobra o assunto, o cartão não serve a nenhum alvo. E se algum alvo que inclui o assunto **não tem data**, a última prova é desconhecida e não há teto (`null`). Inventar uma data seria pior.

**Cartões já agendados para depois de uma prova que surgiu ou foi antecipada:** são antecipados para os dias da reta final que faltam, ao abrir `/review` (SPEC-019 Q7, já implementada; decide a P-6).

> **A rever antes da aprovação (SPEC-019 § 2.1 e D-6):** a regra da data da prova já existe em `src/modules/review/domain/exam-schedule.ts`, com uma revisão garantida na reta final no lugar do teto por `maximum_interval`. `computeMaximumInterval` e `buildFsrsParameters` saem desta spec: o planejador só passa a data relevante de cada cartão à função existente. Faltam reescrever os CA-29 a CA-31 e os trechos que descrevem o desenho anterior (§§ 1, 3, 5.1, 5.2, 6 e 7). A `ts-fsrs` já está instalada, em 5.4.2.

#### 5.2.7 Reta final mínima (Q-14)

Para cada alvo com peso > 0, data definida e fatia ≥ [250] milésimos, a reta final vale nos [28] dias antes da prova, a mesma duração da SPEC-019 (Q9): `0 < examDate − D ≤ 28`. Em D com pelo menos um alvo em reta final:
1. Nenhuma unidade da classe 5. Assunto não aberto não é aberto; abertura em andamento continua.
2. Teto de revisões [60%].
3. Enchimento (classe 6) primeiro com os cobertos com incidência > 0 nos alvos em reta final, por prioridade, e depois os demais.

Não existe regra anterior a respeitar. O pedido falava em "B2", mas nada disso existe no repositório (nova visão A-2). O limite de fatia evita que um alvo secundário, de 10% do peso, congele por quatro semanas o estudo para o alvo principal (P-2).

#### 5.2.8 Entrada, saída e gravação

```ts
export type PlannerTopic = {
  id: string; name: string;
  profile: 'systems' | 'infra' | 'common' | null; phase: 'pre_notice' | 'post_notice';
  sortOrder: number;
  subtopics: ReadonlyArray<{ id: string; name: string; sortOrder: number }>;
  hasApprovedMaterial: boolean;          // SPEC-012; false until it exists
  availableGabaritaQuestions: number;    // classified, not answered in the last 30 days; 0 while the bank is empty
};

export type PastScheduleItem = {
  id: string; date: LocalDate; topicId: string | null; rule: PlanRule | null;
  stage: 'review' | 'reading' | 'questions' | null; status: 'pending' | 'done' | 'skipped';
  minutes: number; plannedQuestions: number | null;
};

export type PlannerInput = {
  today: LocalDate;
  profile: PlannerProfile;
  targets: ReadonlyArray<PlannerTarget>;
  topics: ReadonlyArray<PlannerTopic>;
  masteryByTopic: ReadonlyMap<string, number>;              // 0..1, computeMastery (+ SPEC-009/014)
  practice: ReadonlyArray<PracticeRecord>;
  scheduleHistory: ReadonlyArray<PastScheduleItem>;         // items with date < today, plus today's done/skipped
  reviewQueue: ReviewQueue;
  weakProfileMinutesThisWeek: number;
  lockedDays: ReadonlyMap<LocalDate, ReadonlyArray<PlanItem>>; // SPEC-011 writes day_locks
  reviewCapOverride: { percent: number; until: LocalDate } | null; // SPEC-011 recovery mode; null here
  params: PlannerParams;
};

export type CoverageProjection = {
  until: LocalDate;
  basis: 'exam_date' | 'default_days';
  byTarget: ReadonlyArray<{
    targetId: string; examDate: LocalDate | null;
    coveredTopicIds: ReadonlyArray<string>; missingTopicIds: ReadonlyArray<string>;
    coveredPriorityPermille: number;                       // Σ incidence-weighted priority covered / total
  }>;
  coveredOn: ReadonlyMap<string, LocalDate>;
};

export type Plan = {
  today: LocalDate;
  days: ReadonlyArray<PlanDay>;                            // exactly params.horizonDays
  projection: CoverageProjection;
  inputFingerprint: string;
};

export type PlanResult =
  | { ok: true; value: Plan }
  | { ok: false; error: { kind: 'no_weighted_target' } | { kind: 'all_exams_past' } };

export function generatePlan(input: PlannerInput): PlanResult;
export function planInputFingerprint(input: PlannerInput): string; // FNV-1a 64 bits over canonical JSON (sorted keys, sorted arrays)

export type PlanDiff = {
  added: ReadonlyArray<UnitRef>; removed: ReadonlyArray<UnitRef>;
  moved: ReadonlyArray<{ unit: UnitRef; from: LocalDate; to: LocalDate }>;
  minutesByDate: ReadonlyArray<{ date: LocalDate; before: number; after: number }>;
};
export type UnitRef = { topicId: string | null; rule: PlanRule; date: LocalDate; minutes: number };
export function diffPlans(previous: ReadonlyArray<PlanDay> | null, next: ReadonlyArray<PlanDay>): PlanDiff;
```

```ts
// src/modules/planner/actions/plan-schemas.ts
export const planQuerySchema = z.object({
  view: z.enum(['day', 'week']).default('day'),
  date: z.iso.date().optional(),              // must fall within the horizon; otherwise today
});

export const recordItemResultSchema = z
  .object({
    itemId: z.uuid(),
    answered: z.coerce.number().int().min(1).max(200),
    correct: z.coerce.number().int().min(0),
    doubtful: z.coerce.number().int().min(0).optional(),        // empty field → undefined
    missedSubtopicIds: z.array(z.uuid()).max(20).default([]),
  })
  .refine((v) => v.correct <= v.answered, { path: ['correct'], message: 'Os acertos não podem passar das questões feitas.' })
  .refine((v) => v.doubtful === undefined || v.doubtful <= v.correct, { path: ['doubtful'], message: 'Os acertos com dúvida não podem passar dos acertos.' });

export const itemActionSchema = z.object({ itemId: z.uuid() });   // complete theory, skip

export const plannerPreferencesSchema = z.discriminatedUnion('quotaEnabled', [
  z.object({ quotaEnabled: z.literal(false) }),
  z.object({ quotaEnabled: z.literal(true), profile: z.enum(['systems', 'infra', 'common']),
             minutesPerWeek: z.coerce.number().int().min(30).max(1200) }),
]);
```

`index.ts` do módulo exporta: `ensurePlan` (leitor de servidor), `recordItemResult`, `completeTheory`, `skipItem`, `savePlannerPreferences` (Server Actions), `PlanDayView`, `PlanWeekView`, `PlannerPreferencesSection`. O `domain/index.ts` exporta `computeMaximumInterval`, `buildFsrsParameters`, `generatePlan`, `diffPlans`, `planInputFingerprint` e os tipos.

**Fluxo de `ensurePlan`:**
1. Calcula `today` com o fuso do perfil.
2. Lê a entrada (uma ida em paralelo por tabela).
3. Roda `generatePlan`. Se der erro, devolve o estado "sem plano" com a contagem de revisões.
4. Compara a impressão digital com a da última revisão. Se for igual, lê os itens gravados.
5. Se for diferente, escolhe o gatilho: `initial`, `daily_roll` (a última revisão é de dia anterior) ou `inputs_changed`. Calcula `diffPlans` e chama `replace_plan_horizon` com `replaceFrom = today`.
6. As Server Actions de resultado chamam o mesmo caminho com o gatilho `result_recorded` e `replaceFrom = today + 1`.

### 5.3 Banco

Migração nova `supabase/migrations/<timestamp>_planner_calendar.sql` (timestamp maior que o último da `main`). Ela é aditiva (doc 06 § Banco) e depende das FKs para `auth.users` da SPEC-007, que já estarão em produção (fase 1).

**Tipos novos:** `plan_rule` (`due_reviews`, `topic_opening`, `follow_up_batch`, `full_theory`, `targeted_theory`, `maintenance`, `early_maintenance`), `plan_trigger` (`initial`, `daily_roll`, `result_recorded`, `inputs_changed`; a SPEC-011 acrescenta valores) e `practice_source` (`gabarita`, `external`).

**`plan_revisions`** (uma linha por gravação do plano):

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | `uuid` pk `default gen_random_uuid()` | |
| `user_id` | `uuid not null default auth.uid() references auth.users(id) on delete cascade` | ADR-014 |
| `created_at` | `timestamptz not null default now()` | |
| `plan_date` | `date not null` | O "hoje" local da geração |
| `trigger` | `plan_trigger not null` | |
| `input_fingerprint` | `text not null` | |
| `input_summary` | `jsonb not null` | Resumo compacto da entrada (pesos, datas e situação dos alvos, minutos por dia, folgas no horizonte, cobertos). A SPEC-011 detecta eventos comparando dois resumos. Validado por Zod ao ler |
| `params` | `jsonb not null` | Valores de `PlannerParams` usados |
| `horizon_start`, `horizon_end` | `date not null` | `check (horizon_end >= horizon_start)` |
| `diff` | `jsonb not null default '{}'` | `PlanDiff` resumido |
| `projection` | `jsonb` | Resumo de `CoverageProjection` por alvo, para o painel (SPEC-013) não recalcular |

Índice `idx_plan_revisions_user_created (user_id, created_at desc)`. RLS ativa e política `owner_plan_revisions` (`user_id = auth.uid()` em `using` e `with check`). `comment on table` explicando que "revisão do plano" não é revisão FSRS (glossário).

**`day_locks`:** `user_id uuid not null default auth.uid() references auth.users(id) on delete cascade`, `date date not null`, `created_at timestamptz not null default now()`, `primary key (user_id, date)`. RLS `owner_day_locks`. Nesta spec só o domínio e `replace_plan_horizon` leem a tabela. A escrita (travar e destravar) é da SPEC-011.

**`schedule_items`** (colunas novas, todas anuláveis, porque a tabela pode ter linhas antigas):

| Coluna | Tipo | Restrição |
|---|---|---|
| `origin_rule` | `plan_rule` | — |
| `plan_revision_id` | `uuid references plan_revisions(id) on delete set null` | — |
| `planned_questions` | `int` | `check (planned_questions between 1 and 200)`; `check (planned_questions is null or stage = 'questions')` |
| `subtopic_allocation` | `jsonb` | `check (subtopic_allocation is null or jsonb_typeof(subtopic_allocation) = 'array')` |
| `due_cards` | `int` | `check (due_cards >= 0)`; `check (due_cards is null or type = 'review')` |
| `practice_source` | `practice_source` | — |
| `result_answered` | `int` | `check (result_answered between 0 and 500)` (0 só em revisão de dia passado sem nenhuma feita) |
| `result_correct` | `int` | `check (result_correct between 0 and result_answered)` |
| `result_doubtful` | `int` | `check (result_doubtful between 0 and result_correct)` |
| `result_missed_subtopic_ids` | `uuid[]` | — |
| `recorded_at` | `timestamptz` | `check ((result_answered is null) = (recorded_at is null))`; `check (result_answered is null or status = 'done' or type = 'review')` |

`stage = 'reading'` passa a significar "bloco de teoria" (`comment on column`). Não entra valor novo em `cycle_stage`. Novo índice parcial `idx_schedule_items_user_result (user_id, date) where recorded_at is not null`, para a leitura da prática externa dos itens (os resultados entram em toda geração). O índice existente `(user_id, date)` serve ao horizonte.

**Função `replace_plan_horizon(p_revision jsonb, p_items jsonb, p_replace_from date) returns uuid`:** `language plpgsql`, `security invoker`, `set search_path = ''`. Passos:
1. `pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0))`.
2. Se a última revisão do usuário tem a mesma `input_fingerprint`, devolve o id dela e encerra.
3. Insere a revisão.
4. Apaga de `public.schedule_items` as linhas do usuário com `status = 'pending'`, `date between p_replace_from and horizon_end` e `date` fora de `public.day_locks` do usuário.
5. Insere os itens com `plan_revision_id` da nova revisão.

A RLS vale dentro da função. Ela não contém regra de negócio: recebe o que o domínio decidiu. `execute` é revogado de `public` e `anon` e concedido a `authenticated`.

**`settings`:** `weak_profile_quota_profile topic_profile`, `weak_profile_quota_minutes int check (weak_profile_quota_minutes between 30 and 1200)`, `check ((weak_profile_quota_profile is null) = (weak_profile_quota_minutes is null))`. Nenhum código lê `infra_quota_min_per_week` hoje. Ela sai na contração de `settings` da SPEC-009, ou aqui se a SPEC-009 não a listar (D-3). Para o dono, um script local único grava `infra`/180 se ele responder Q-15 (b) assim (nova visão Q-15), fora do seed (nova visão R-2).

**Visões:** nenhuma muda. **pgTAP:** `planner.test.sql` (CA-43 a CA-46) e as tabelas novas no teste de catálogo do ADR-014.

**Volume (R-4):** 14 dias × cerca de 6 itens = cerca de 84 linhas pendentes por usuário, mais o histórico (cerca de 2 mil linhas por ano) e uma revisão por dia de uso (cerca de 365 por ano, de 2 a 4 KB cada). Dá menos de 2 MB por usuário ativo por ano, dentro da estimativa de cerca de 5 MB da nova visão.

### 5.4 Interface

**Rota `/plan`** (item "Plano" na barra lateral, ícone `CalendarDays`). `PageHeader` só com o `h1` "Plano" (ADR-013).

- **Dia (padrão):** cartão do dia em destaque.
  - Topo: data por extenso ("segunda-feira, 7 de dezembro"), capacidade ("180 min"), etiquetas (`Tag`) "Reta final", "Dia de prova" ou "Folga".
  - Bloco de revisões: "Revisões · 30 min · 30 cartões". Acima do teto: "Revisões · 72 min · atrasadas: 28", com a frase "As atrasadas continuam na fila e voltam amanhã".
  - Itens em `ol`, cada um em `PlanItemRow`:
    - ícone e rótulo do tipo;
    - assunto, com link para `/topics/<id>`;
    - o que fazer, por exemplo "20 questões · distribuídas: Normalização 3, SQL 3, …" ou "Teoria · 30 min";
    - origem, por exemplo "Fora do Gabarita (banco ainda sem questões deste assunto)";
    - ações: "Registrar resultado" (abre `ItemResultForm` em `details`, funciona sem JavaScript), "Marcar como feita", "Pular";
    - estado "Feito" (ícone de visto + texto) com o resultado ("14 de 20 · erro ou dúvida: 40%").
  - Tempo livre: "Tempo livre: 8 min".
- **Semana (`?view=week`):** 7 `DayCard` compactos e o link "Ver dias 8 a 14" (`?view=week&from=8`). Um clique no cartão leva a `?date=`.
- **Projeção (`CoverageProjection`):** seção "Até a prova", com uma linha por alvo e a lista recolhível dos não alcançados, mais o texto "Estimativa com o ritmo atual; muda quando você registra resultados".
- **Sem plano (`NoPlanState`):** `EmptyState` com título, explicação e botão-link "Definir pesos". A contagem de revisões vencidas fica abaixo, quando houver.
- **Estados:** `loading.tsx` com esqueleto de um cartão de dia; `error.tsx` com `Notice kind="error"` e "Tentar de novo"; o resultado das ações aparece em `role="status"`.
- **Celular (360 px):** tudo em uma coluna; ações dos itens com alvos de 44 px; o formulário de resultado ocupa a largura e usa `inputmode="numeric"`.
- **Teclado:** ordem natural; `details`/`summary` para o formulário; foco volta ao item depois de gravar.
- **Configurações › "Plano de estudos"** (`PlannerPreferencesSection` em `PageSection`): `CheckboxField` "Reservar tempo semanal para um perfil"; ao marcar, `SelectField` "Perfil" e `Field` "Minutos por semana" (sufixo "min"). Texto de ajuda: "Útil se a autoavaliação mostrou um perfil mais fraco. Desligado, o plano segue só a urgência."
- **Componentes novos do design system**, registrados em `design/` e no doc 05 antes do código: `DayCard`, `PlanItemRow`, grade semanal e `CoverageProjection`. A linha do tempo de mudanças é da SPEC-011.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `reverse-method`, `maintenance`, `cycle`, `day-allocation`, `exam-date` (inclui a `ts-fsrs` real para provar `due ≤ prova`), `shares-and-priority`, `generate-plan`, `fingerprint`, `plan-diff`, schemas Zod | CA-1 a CA-39, CA-49 (validação) |
| Unitário (propriedade) | Determinismo e independência da ordem da entrada (50 permutações com semente fixa, por um gerador simples dentro do teste, sem dependência nova); toda data do horizonte tem `reviewMinutes ≤ reviewCapMinutes` e `Σ minutos ≤ capacidade`; nenhuma unidade passa da sessão | CA-37, CA-22, CA-28 |
| Componente | `PlanDayView`, `PlanWeekView`, `DayCard`, `PlanItemRow`, `ItemResultForm` (erros, sem JavaScript com `serverFormActions`), `CoverageProjection`, `NoPlanState`, `PlannerPreferencesSection` | CA-47 a CA-53, CA-55 |
| pgTAP | Colunas e restrições de `schedule_items`; RLS, isolamento e cascata de `plan_revisions` e `day_locks`; `replace_plan_horizon` (no-op, travas, isolamento); colunas da cota | CA-43 a CA-46 |
| Integração | `ensurePlan` (primeira leitura, idempotência, concorrência), regravação a partir de amanhã depois de resultado, itens passados intocados, revisão de dia passado | CA-40 a CA-42, CA-49 |
| E2E | Jornada 4 revista (`journey-04-plan.spec.ts`, usuário descartável com a fixture F gravada por fábrica): plano do dia → registrar resultado externo → próximo passo → semana → sem plano (pesos zerados) → Configurações (cota) → teclado, axe nos dois temas, 360 px | CA-47 a CA-54 |

**Casos obrigatórios para o doc 07 § Domínio** (entram na implementação): faixas do método reverso nos limites exatos; cobertura no dia 60 e 61; intervalo de manutenção; teto do FSRS (amanhã, hoje, sem data, vários alvos, nunca 0); reta final no 28º e no 29º dia; dia com 0 min; fila acima do teto; sessão maior que o dia; determinismo.

## 7. Riscos e alternativas descartadas
- **Plano que "pula" quando o histórico muda (R-12).** A gravação é idempotente pela impressão digital, cada mudança vira uma `plan_revisions` com diff e o dia de hoje fica estável depois de gerado (CA-41). A explicação em linguagem simples é da SPEC-011.
- **Projeção otimista.** A premissa de 30% de erro e o domínio congelado são simplificações deliberadas. O texto da interface diz "estimativa", e ela se corrige a cada resultado. Alternativa descartada: simular desempenho por assunto com o histórico, que é mais complexa, difícil de explicar e não determinística sem semente.
- **Replay do histórico inteiro a cada geração.** Para uso realista (alguns milhares de respostas por usuário por ano), é linear e barato. Se ficar lento, a otimização é guardar um resumo do estado por assunto na `plan_revisions`, sem mudar a regra. Alternativa descartada: gravar o estado do assunto numa tabela. Seriam duas fontes da verdade, com risco de divergir do histórico.
- **Escrita durante a leitura da página.** `ensurePlan` grava ao renderizar `/plan`. É idempotente e serializado pela trava consultiva. Alternativa descartada: *cron* diário, que no Hobby da Vercel tem 1 por dia para todos os usuários (R-6) e gravaria planos de quem não abriu o app.
- **`ts-fsrs` com 0.** O tratamento de `maximum_interval` falso é um detalhe da biblioteca. O teste do CA-29/CA-31 usa a biblioteca real para pegar uma mudança de comportamento numa atualização de versão.
- **Classes antes da urgência** mudam a leitura literal do doc 04 ("o assunto com maior urgência entra"). A justificativa está na § 2. Alternativa descartada: urgência pura, que abre assuntos sem nunca cobrir nenhum. Outra alternativa descartada: um assunto por dia, como no doc 04 original, que desperdiça dias de 3 h com uma só abertura de 60 min.
- **Teto do FSRS pela primeira prova.** Descartado pela propriedade da § 5.2.6: custaria revisões sem ganho de retenção.
- **Manutenção com intervalo fixo ou pelo FSRS dos cartões.** O fixo ignora a prioridade. O dos cartões cobre memória de fatos, mas não a prática de questões, e assunto coberto sem erro recente pode não ter cartões.
- **Dependências entre specs em paralelo.** Esta spec lê alvos e perfil (SPEC-009), catálogo e incidência por cargo (SPEC-008) e material aprovado (SPEC-012, opcional: sem ela, todo bloco de teoria mostra "sem material"). A ordem de fases da nova visão § 4 garante 008 e 009 antes desta.

## 8. Perguntas em aberto

Do documento-mestre (nova visão § 5):

| # | Pergunta | Recomendação | Bloqueia |
|---|---|---|---|
| Q-13 | Cartões de conceito por IA: (a) só a partir de resumo aprovado na curadoria, com a referência da página; (b) saem | (a). Nesta spec só muda o texto do doc 04. **Respondida (dono, 2026-12-21, via Q6 da SPEC-018): (a), com a exceção do tutor de erros** | não |
| Q-14 | Aceita a reta final mínima da § 5.2.7 (14 dias, sem abrir assunto novo, teto de revisão 60%, tempo livre em manutenção dos de maior prioridade)? Não há regra "B2" anterior | Sim, com o limite de fatia da P-2 | **sim** — **Respondida (dono, 2026-12-03): sim**; a duração mudou para 28 dias (dono, 2026-12-17, via Q9 da SPEC-019) |
| Q-15 | Cota de infra: (a) sai; (b) vira cota opcional do perfil mais fraco | (b), desligada por padrão. Para o dono, `infra` com 180 min, como hoje | não |
| Q-16 | Parâmetros do método reverso: abertura [20]; teoria completa com erro ou dúvida ≥ [40%]; teoria dirigida de [20%] a [40%]; lote de continuação [10]; coberto com ≥ [30] respostas em 60 dias e firme ≥ [70%] nas últimas [20]; manutenção com lote de [10] e intervalo de 7 a 28 dias pela fórmula da § 5.2.3 | Como estão | **sim** — **Respondida (dono, 2026-12-03): sim, com os números propostos** |

Próprias desta spec:

| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| P-1 | Dia da prova | (a) folga automática, sem item, revisões passam para o dia seguinte; (b) dia normal; (c) só revisões leves | (a). Estudar no dia da prova não muda o resultado, e o dia costuma ser de deslocamento | não |
| P-2 | Reta final de alvo com fatia pequena | (a) só alvos com fatia ≥ 25%; (b) qualquer alvo; (c) só o de maior fatia | (a) | junto com Q-14 |
| P-3 | Premissa da projeção | (a) 30% de erro (o meio da faixa de teoria dirigida, o que cobre um assunto em abertura + 1 lote); (b) a taxa real de cada assunto; (c) a taxa média do usuário | (a) agora; (c) quando houver histórico suficiente, como ajuste numa spec futura | não |
| P-4 | Tempos de referência: [3 min] por questão, [1 min] por cartão, [30 min] de teoria completa, [10 min] por subtópico de teoria dirigida | ajustar os valores; medir pelo tempo real (`answers.time_sec`, duração das sessões) | Fixos agora; medidos numa spec futura, quando houver dado | não |
| P-5 | No resultado externo, "acertos com dúvida ou chute" é um campo só. Para o acerto firme (que no doc 04 só exclui `guess`), todo acerto com dúvida ou chute deixa de ser firme? | (a) sim, mais conservador; (b) conta metade | (a) | não |
| P-6 | Cartões com `due` depois de uma prova que surgiu ou foi antecipada | (a) não mexer (retenção ≥ desejada até o `due`); (b) antecipar para a reta final | (a) — **Respondida (dono, 2026-12-17, via Q7 da SPEC-019): (b)** | não |
| P-7 | Resposta certa sem confiança informada (`confidence` nulo) | (a) conta como sem dúvida; (b) conta como dúvida | (a), coerente com o acerto firme do doc 04 | não |
| P-8 | Nome do módulo: o doc 06 lista `schedule`; a nova visão e o pedido usam `planner` | (a) `planner`, e o doc 06 muda; (b) `schedule` | (a). O módulo faz mais que o cronograma (método reverso, projeção, teto do FSRS); a tabela continua `schedule_items` | não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação (rascunho), a partir da nova visão §§ 2, 3.3, 5 e 6 e do relatório da TEC §§ 7–8 |
| 2026-12-28 | Reta final alinhada à SPEC-019 (concluída): 28 dias no lugar de 14 (Q9) e cartões já agendados antecipados (Q7, decide a P-6). Registrado na § 5.2.6 o que falta rever do teto do FSRS antes da aprovação. |
