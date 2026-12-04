# SPEC-009 — Perfil e onboarding

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/targets` (novo: alvos, pesos relativos, fatias, inscrição, prontidão do plano), `src/modules/settings` (disponibilidade, ponto de partida, preferências, estado do onboarding), `src/modules/topics` (prioridade por cargos-alvo, domínio inicial, mapa do programa), `src/modules/account` (portão), `src/shared/ui` · **ADRs relacionados:** [ADR-015](../adr/ADR-015-catalogo-de-tribunais-e-pesos-zerados.md) (proposto; revê a SPEC-005 e parte do ADR-011), [ADR-016](../adr/ADR-016-tecnico-e-analista-na-taxonomia.md) (proposto), [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (proposto), ADR-011, ADR-012, ADR-013

## 1. Objetivo
Cada usuário diz ao Gabarita **para que** estuda, **quanto tempo** tem e **de onde parte**, num onboarding de 4 etapas no primeiro acesso, tudo editável depois em Configurações. Os alvos são cargos do catálogo (SPEC-008) com peso relativo de 0 a 10, todos começando em 0; não existe peso padrão de produto. A prioridade dos assuntos passa a ser calculada sobre os alvos do usuário, e enquanto nenhum alvo tiver peso o Gabarita orienta em vez de mostrar prioridade ou plano genéricos. Esta spec também retira o modelo da SPEC-005 (pesos absolutos, "Restaurar padrão", concurso-alvo único).

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Alvo = cargo no concurso; peso inteiro de 0 a 10, começando em 0; sem padrão de produto | ADR-015 § 4; análise C-5, C-6 | `user_targets` já existe (criada pela SPEC-008). Alvo novo entra com peso 0. |
| Fatia = peso / Σ pesos dos alvos elegíveis; prioridade = Σ fatia × incidência; aritmética exata | ADR-015 § 4; análise § 3.3; doc 04 § Prioridade (a reescrever) | Elegível: peso > 0, prova não realizada e com programa (próprio ou anterior, ADR-016). A prioridade é `Σ peso(c) × 2·incidência(a,c)` sobre `2 · Σ peso(c)`; as comparações usam os numeradores inteiros. |
| Nenhum peso > 0 (ou nenhum alvo elegível) → sem prioridade e sem plano; a interface orienta | ADR-015 § 4 | `planReadiness` distingue: sem alvos, sem pesos, todas as provas já passaram, nenhum alvo com programa. Cada caso tem texto próprio (§ 5.2). O plano é da SPEC-010; aqui a orientação aparece no Início e no mapa. |
| Fatias em % com uma casa, somando exatamente 100,0%, pelo maior resto | ADR-015 § 4; SPEC-005 (`rebalanceWeights`) | A repartição sai de `exam-weights.ts` para `targets/domain/largest-remainder.ts`; desempate pela ordem de inclusão do alvo (`created_at`, depois `id`). |
| Inscrição só com edital publicado; data estimada só antes; data da prova do catálogo prevalece | ADR-015 § 5; análise C-16, Q-8 | Regra no `domain/` e na ação (depende de outra tabela). Antes da publicação o alvo é "pretendido". Depois da publicação, a data estimada fica guardada, mas é ignorada. |
| Prova realizada sai da prioridade e a soma é refeita | ADR-015 § 5 | `isExamOver` (SPEC-008, CA-1) com a data local de hoje no fuso do usuário. |
| Técnico e analista do mesmo concurso: soma das contribuições; conflito de dia e turno é apontado, sem impedir | ADR-016 § 3 | `scheduleConflicts` (§ 5.2). |
| "Restaurar padrão" sai; entram "Distribuir igualmente" e "Remover alvo" | ADR-015 § 4; Q-7 | "Distribuir igualmente" dá peso 5 a todos os alvos cuja prova não passou (qualquer valor igual dá fatias iguais; 5 deixa espaço para subir e descer). |
| Disponibilidade por dia, janela, sessão, folgas, fuso | análise C-12, § 3.3, R-13 | Guardados aqui; quem usa é o planejador (SPEC-010). Dia com 0 minutos é dia sem estudo (não há campo separado). |
| Domínio inicial pela autoavaliação, como k respostas virtuais [k = 10] que se diluem | análise § 3.3 (Doc 04 § Domínio, proposto) | Tabela 0 a 4 → valor e regra de diluição propostas em § 5.2 (P-1, P-2). Sem autoavaliação, o domínio continua como hoje (`docs/04` § Domínio). |
| Área de experiência ajusta o domínio inicial do perfil correspondente; nunca inventa conteúdo | análise § 1.2 (`topics.profile`), § 3.3 | Só muda números do ponto de partida dos assuntos já existentes, pelo `profile` de cada um (P-2). |
| Diagnóstico com questões reais fica fora | Q-21; ADR-018 | Depende do banco de questões. |
| Exceção 1 do doc 04 lê "algum cargo-alvo com edital publicado e inscrição" | ADR-015 § 5; análise § 3.3 | Esta spec expõe `hasEnrolledPublishedTarget`; quem aplica a exceção é a SPEC-010. |
| Sobreposição pessoal com RLS de dono e regra no `domain/` | ADR-011 (continua); ADR-014 § A.2 | Tabelas novas com `owner_<t>` e FK para `auth.users`; o teste de catálogo da SPEC-007 cobre. |
| Página de Configurações em seções; cada módulo traz a sua | SPEC-005; doc 06 § Regras de dependência | Reaproveita `PageSection`. Seções: Objetivos, Disponibilidade, Ponto de partida, Preferências, Conta (SPEC-015, quando existir), Aparência. |
| Expandir e contrair | doc 06 § Banco | Contração de `exam_weights`, `settings.target_exam_id`, `settings.target_notice_published`, `settings.hours_per_day` e `exams.target_weight` depois do código em produção, na mesma migração da fase C da SPEC-008 (a visão `v_topic_priority` depende de `target_weight`). |
| Domínio puro; data e fuso injetados | doc 06 § Regras de dependência | O domínio recebe `today` (data local no fuso do usuário), nunca `Date.now()`. |
| AA, teclado, 360 px, componente novo em `design/` antes | doc 05; doc 06 § Interface | § 5.4. O assistente em etapas é componente novo do design system (análise § 1.3). |

## 3. Escopo
**Dentro:**
- **Onboarding em 4 etapas** no primeiro acesso (depois do portão de consentimento da SPEC-015, quando ela existir), em `/onboarding/<etapa>`: **Objetivos**, **Disponibilidade**, **Ponto de partida**, **Preferências**. Cada etapa salva ao avançar; cada uma pode ser pulada; "Pular configuração" conclui o onboarding de uma vez; ao voltar, o assistente retoma da primeira etapa não vista.
- **Objetivos:** escolher cargos no catálogo (busca por tribunal, filtros de nível, UF e situação; até 20 alvos), peso relativo de 0 a 10 por alvo (todos começam em 0), fatia em % ao vivo pelo maior resto, "Inscrito" só com edital publicado, data estimada da prova opcional antes do edital, aviso de conflito de dia e turno, "Distribuir igualmente" e "Remover alvo".
- **Disponibilidade:** minutos por dia da semana (0 = sem estudo), total semanal calculado, janela preferida, duração típica da sessão, períodos de folga (`unavailability_periods`) e fuso horário.
- **Ponto de partida:** autoavaliação de 0 a 4 por área (`self_assessments`: desenvolvimento e sistemas, infraestrutura, específicas comuns, conhecimentos gerais) e área de experiência.
- **Preferências:** formato de material (`pdf`, `video`, `both`) e meta de questões por dia.
- **Configurações:** as mesmas quatro partes como seções editáveis (`PageSection`); a seção "Concursos e pesos" da SPEC-005 sai; o editor de pesos (`ExamWeightsForm`) vira o editor de alvos (`TargetsForm`).
- **Prioridade por cargos-alvo** (domínio) e **mapa do programa**: o mapa do edital passa a calcular com os alvos do usuário e a mostrar só os alvos dele como colunas da matriz; sem alvo elegível, orientação no lugar da prioridade.
- **Domínio inicial** (domínio puro): autoavaliação e área de experiência → domínio inicial por assunto, diluído pelas respostas reais (k = 10); o mapa mostra a origem ("Autoavaliação").
- **Prontidão do plano** (`planReadiness`) com orientação no Início e no mapa; a SPEC-010 usa a mesma função na tela do plano.
- **Portão de onboarding** no *layout* do aplicativo, depois do portão de consentimento, pelo mesmo leitor `getAccountGate` (SPEC-015). **Pendente de revisão:** a SPEC-015 está adiada; se esta spec for implementada antes, ela cria o leitor só com o estado do onboarding e a SPEC-015 acrescenta o consentimento.
- **Banco:** migração de expansão (colunas novas em `settings`, `unavailability_periods`, `self_assessments`) e migração de contração (com a fase C da SPEC-008).
- **Saem** (código e testes): `validateWeightSet`, `isDefaultWeightSet`, `applyExamWeights`, `buildExamWeightsSettings`, `rebalanceWeights` (a repartição vira `largestRemainder`), `RestoreDefaultWeights`, `StudyTargetForm`, `WeightsNotice`, `dismissWeightsNotice` e o cookie `gb-weights-notice`, `exam_weights.test.sql`, a parte de `v_topic_priority` em `topic_views.test.sql`.
- **Documentação** (na implementação): doc 01 (usuário, alvos e pesos, módulo 0), doc 03 (tabelas e colunas, saídas), doc 04 (Prioridade, Domínio, exceção 1, Sessão diária lendo o perfil), doc 05 (assistente, editor de alvos), doc 06 (módulo `targets`; seções de Configurações), doc 07 (jornadas 9 reescrita e 13, casos obrigatórios novos), glossário, notas de histórico na SPEC-004 e na SPEC-005, `CHANGELOG.md`.

**Fora (fica para depois):**
- Diagnóstico com questões reais no ponto de partida (Q-21, ADR-018).
- Geração do plano, calendário, cota por perfil fraco, reta final (SPEC-010); o uso da disponibilidade, da janela, da sessão, das folgas e da meta de questões é dela.
- Aviso de edital novo e proposta de mudança de peso (SPEC-011, Q-17).
- Uso do formato de material na escolha de materiais (SPEC-012).
- Autoavaliação por assunto (aqui é por área).
- Mudar `settings.infra_quota_min_per_week` (fica até a SPEC-010 decidir a Q-15).
- Converter os pesos de `exam_weights` de outros usuários em alvos (P-4).

## 4. Critérios de aceite
Exemplos usados em vários critérios (fixtures de catálogo, ADR-016 § 3): **concurso X** em `notice_published`, com prova em 2027-03-14, cargos `x__technician_it` e `x__analyst_it`, ambos com programa próprio; assuntos A (técnico 1, analista 0,5), B (0, 1), C (1, 0) e D (0, 0). **Concurso Y** em `exam_taken`, cargo `y__analyst_it`. **Concurso Z** em `expected`, cargo `z__analyst_it` sem programa (P-1 da SPEC-008, sem edital anterior). Hoje = 2026-12-03 no fuso do usuário.

### 4.1 Regras de domínio
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado os alvos técnico X peso 4 e analista X peso 6, quando calculo a prioridade, então A = 0,7 (`14/20`), B = 0,6, C = 0,4 e D = 0 exatamente, e as contribuições por alvo são técnico 0,4 e analista 0,3 em A; a ordem por prioridade compara os numeradores inteiros (sem erro de ponto flutuante). | unitário |
| CA-2 | Dado **um único alvo** com peso (analista X peso 3) e os demais com 0, então a fatia dele é 100,0% e a prioridade de cada assunto é a incidência dele (A 0,5, B 1, C 0, D 0). | unitário |
| CA-3 | Dado **todos os alvos com peso 0**, então `computeTargetShares` devolve `{ kind: 'no_weights' }`, a prioridade não é calculada (`buildTopicMap` devolve o estado `needs_weights`, sem nenhum número de prioridade ou urgência) e `planReadiness` devolve `no_weights`; dado nenhum alvo, `no_targets`. | unitário |
| CA-4 | Dado técnico X peso 4, analista X peso 6 e analista Y peso 10 (**prova já realizada**), então Y fica fora da soma (fatias 40,0% e 60,0%, Y "Prova realizada", sem fatia), as prioridades são as do CA-1; dado só Y com peso, `planReadiness` devolve `all_exams_over`. Dado um alvo cuja `exam_date` é hoje, ele continua elegível; com `exam_date` ontem, sai. | unitário |
| CA-5 | Dado analista Z (sem programa) peso 5 e técnico X peso 5, então Z fica fora da soma com a marca "Programa não lido" e o técnico X tem fatia 100,0%; dado só Z com peso, `planReadiness` devolve `no_program`. | unitário |
| CA-6 | Dado pesos 1, 1 e 1, então as fatias exibidas são 33,4%, 33,3% e 33,3% (o milésimo que sobra vai para o alvo incluído primeiro); dado 2 e 1, 66,7% e 33,3%; dado 10, 6, 5, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1 e 1, a soma exibida é exatamente 100,0% e a ordem de desempate é estável em execuções repetidas. | unitário |
| CA-7 | Dado `canMarkEnrolled`, então é falso para `expected`, `authorized` e `board_defined` e verdadeiro a partir de `notice_published`; dado `canSetEstimatedDate`, então é verdadeiro só antes de `notice_published` e com data igual ou posterior a hoje; dado `effectiveExamDate`, então devolve a data do catálogo quando existir, senão a estimada (só antes da publicação), senão `null`. | unitário |
| CA-8 | Dado técnico X e analista X com a mesma data e turno, então `scheduleConflicts` devolve um conflito com os dois ids; com turnos diferentes, nenhum; com turno nulo num deles, nenhum (não se presume conflito). | unitário |
| CA-9 | Dado `distributeEvenly` com alvos de prova futura, realizada e sem programa, então todos os de prova não realizada recebem peso 5 (inclusive o sem programa) e o de prova realizada mantém o peso. | unitário |
| CA-10 | Dado `hasEnrolledPublishedTarget`, então é verdadeiro só se algum alvo com peso > 0 e prova não realizada estiver `enrolled` com concurso a partir de `notice_published`. | unitário |
| CA-11 | Dado a tabela de domínio inicial (0 → 0; 1 → 0,15; 2 → 0,35; 3 → 0,55; 4 → 0,75) e k = 10, quando calculo o domínio de um assunto: com autoavaliação 3 e sem respostas → 0,55, tipo `prior`; com 3, 10 respostas e domínio medido 0,9 → 0,725; com 3, 30 respostas e medido 0,2 → 0,2875; sem autoavaliação → exatamente o resultado atual de `computeMastery` (os testes da SPEC-004 seguem passando). | unitário |
| CA-12 | Dado a área de experiência `infra` e autoavaliação de infraestrutura 1, então os assuntos de perfil `infra` partem do nível 2 (0,35); com autoavaliação 4, continuam em 0,75; assuntos `systems`, `common` e da categoria `general` não mudam; com `both`, `systems` e `infra` recebem o piso; com `none` ou sem área, nada muda; sem autoavaliação de infraestrutura e com área `infra`, os assuntos `infra` partem de 0,35. | unitário |
| CA-13 | Dado os esquemas Zod: peso aceita "0" a "10" e rejeita "", "11", "-1", "2,5", "abc" com "Use um número inteiro de 0 a 10."; minutos por dia aceitam 0 a 960 e rejeitam 961 e "1,5"; sessão aceita 15 a 240; meta de questões aceita vazio e 0 a 500; fuso aceita só identificadores IANA conhecidos (`America/Sao_Paulo`, `America/Manaus`) e rejeita "GMT-3"; período de folga exige fim ≥ início e fim ≥ hoje; motivo com até 120 caracteres; `exam_position_id` fora de `^[a-z0-9_]{1,64}$` é rejeitado sem tocar o banco. | unitário |
| CA-14 | Dado `toLocalDate(now, timeZone)`, então `2026-12-04T02:30:00Z` é `2026-12-03` em `America/Sao_Paulo` e `2026-12-04` em `UTC`. | unitário |

### 4.2 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | Dado a migração de expansão, então `settings` tem `minutes_per_day smallint[]` (7 posições, segunda a domingo, cada uma de 0 a 960, anulável), `preferred_window`, `session_minutes` (15 a 240), `time_zone` (`not null default 'America/Sao_Paulo'`), `experience_area`, `material_format`, `daily_question_target` (0 a 500), `onboarding_step` (0 a 4, padrão 0) e `onboarding_completed_at`, com comentários; valores fora da faixa falham com `23514`; linhas existentes ficam com os padrões. | pgTAP (`profile.test.sql`) |
| CA-16 | Dado `unavailability_periods` e `self_assessments`, então têm as colunas, chaves e `check` de § 5.3, FK para `auth.users` com `on delete cascade`, política `owner_<t>`; A não lê nem grava período ou autoavaliação de B; `ends_on < starts_on` falha; `level` 5 falha; duas autoavaliações da mesma área para o mesmo usuário falham (chave). O teste de catálogo da SPEC-007 passa com as duas tabelas. | pgTAP (`profile.test.sql`, `rls.test.sql`) |
| CA-17 | Dado A com alvos e B sem, quando A lê o mapa, então vê só os próprios alvos como colunas; B vê o estado `needs_targets`; nenhum leitor devolve alvo, período, autoavaliação ou preferência de A para B. | integração |
| CA-18 | Dado a migração de contração (com a fase C da SPEC-008), então `exam_weights` não existe; `settings` não tem `target_exam_id`, `target_notice_published`, `hours_per_day` nem o `check` `settings_notice_requires_target`; `exams` não tem `target_weight`; o seed gerado não grava essas colunas; e nenhum código as lê (tipos regenerados, `typecheck` e busca no código). | pgTAP + revisão |

### 4.3 Onboarding
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-19 | Dado um usuário com consentimento em dia e `onboarding_completed_at` nulo, quando abre qualquer rota do aplicativo, então vai para `/onboarding/objectives` (ou para a etapa seguinte à última vista, `onboarding_step`); `/settings/account/*` e `/consent` continuam acessíveis; com o onboarding concluído, `/onboarding/<etapa>` continua acessível (para revisar) e não redireciona. | unitário (`decideOnboardingGate`) + E2E (jornada 13) |
| CA-20 | Dado o assistente, então cada etapa mostra "Etapa N de 4" e o nome dela num indicador de progresso (`aria-current="step"`), o `h1` da etapa, "Salvar e continuar" (primário), "Pular esta etapa" e, a partir da 2, "Voltar"; no topo, "Pular configuração" conclui o onboarding e vai para `/` com a orientação de `planReadiness`. | componente + E2E (jornada 13) |
| CA-21 | Dado a etapa Objetivos sem alvos, então aparece "Escolha os cargos para os quais você estuda. Você pode mudar depois em Configurações." e a busca no catálogo; ao adicionar técnico X e analista X, eles entram com peso 0 e fatia "—"; digitar 4 e 6 mostra 40,0% e 60,0% ao vivo numa região `aria-live="polite"`; com tudo em 0, a orientação "Dê um peso de 1 a 10 a pelo menos um alvo para o Gabarita montar a prioridade." | componente + E2E (jornada 13) |
| CA-22 | Dado a busca do catálogo na etapa Objetivos, então ela mostra só cargos cuja prova não passou, com tribunal, cargo, ano (ou "Ano a definir"), situação e programa ("Programa do edital de 2022", "Programa não lido: não entra na prioridade até o edital"); cargos já escolhidos aparecem como "Já é seu alvo"; com 20 alvos, "Adicionar" fica indisponível com "Você já tem 20 alvos. Remova um para adicionar outro." | componente + integração |
| CA-23 | Dado um alvo de concurso antes de `notice_published`, então a caixa "Inscrito" não aparece e, no lugar, "Inscrição disponível quando o edital for publicado." e o campo "Data estimada da prova (opcional)"; dado um alvo em `notice_published`, a caixa "Inscrito" aparece e a data mostrada é a do catálogo ("Prova em 14/03/2027, manhã"); um envio forjado com inscrição antes do edital é recusado com "Só dá para marcar inscrição depois que o edital for publicado." e nada é gravado. | componente + integração |
| CA-24 | Dado técnico X e analista X com prova no mesmo dia e turno, então os dois mostram o aviso "Prova no mesmo dia e turno de {outro cargo}." (informativo; não impede salvar). | componente |
| CA-25 | Dado a etapa Disponibilidade, então há um campo de minutos por dia da semana (segunda a domingo, com rótulo "Minutos na segunda-feira" e a dica "0 = não estudo neste dia"), o total "Total na semana: 10 h 30 min" ao vivo, "Janela preferida" (Manhã, Tarde, Noite, Madrugada, Sem preferência), "Duração típica da sessão (minutos)", "Fuso horário" (padrão "Horário de Brasília") e a lista de períodos de folga com "Adicionar período" (início, fim, motivo opcional) e "Remover"; ao salvar, os valores persistem. | componente + E2E (jornada 13) |
| CA-26 | Dado a etapa Ponto de partida, então há quatro grupos de opções (`fieldset` com `legend`): "Desenvolvimento e sistemas", "Infraestrutura", "Específicas comuns", "Conhecimentos gerais", cada um com 0 "Nunca estudei", 1 "Já ouvi falar", 2 "Estudei, mas esqueci boa parte", 3 "Sei o básico", 4 "Domino bem", e "Sua área de experiência" (Desenvolvimento, Infraestrutura, As duas, Nenhuma); o texto "Isso só define o ponto de partida. Suas respostas corrigem com o tempo."; área sem resposta não grava linha. | componente + E2E (jornada 13) |
| CA-27 | Dado a etapa Preferências, então há "Formato de material" (PDF, Vídeo, Os dois) e "Meta de questões por dia (opcional)"; "Concluir" grava, marca `onboarding_completed_at` e leva a `/`. | componente + E2E (jornada 13) |
| CA-28 | Dado uma etapa pulada, então nada daquela etapa é gravado (valores anteriores, se houver, ficam), `onboarding_step` avança e o assistente segue; dado "Voltar", os valores já salvos aparecem preenchidos. | integração + E2E (jornada 13) |

### 4.4 Configurações
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-29 | Dado `/settings`, então as seções aparecem nesta ordem, cada uma com `h2` e âncora: "Objetivos", "Disponibilidade", "Ponto de partida", "Preferências", "Conta", "Aparência"; não existem "Concursos e pesos", "Restaurar padrão", "Concurso-alvo" nem "O edital do concurso-alvo foi publicado". | componente + E2E (jornada 9, reescrita) |
| CA-30 | Dado a seção Objetivos, então ela tem a mesma tabela do onboarding (cargo, peso, fatia, inscrição ou data estimada, remover), "Salvar", "Distribuir igualmente", "Adicionar alvo" (abre a busca do catálogo em `/settings/targets/add`) e "Ver o mapa do programa"; alvos de prova realizada ficam no fim, com a etiqueta "Prova realizada" e o convite "Remova ou troque pela próxima edição."; ao salvar, aparece "Alvos salvos. A prioridade dos assuntos já usa os novos pesos." | componente + E2E (jornada 9) |
| CA-31 | Dado as seções Disponibilidade, Ponto de partida e Preferências, então editam os mesmos dados das etapas, com os mesmos componentes e mensagens, cada uma com seu "Salvar" e sua confirmação. | componente + E2E (jornada 9) |
| CA-32 | Dado falha ao carregar ou gravar (cliente simulado), então a página mostra "Não foi possível carregar as configurações. Tente de novo em instantes." e as ações mostram "Não foi possível salvar. Tente de novo.", sem detalhe técnico e sem lançar exceção; atualização que afeta 0 linhas conta como falha. | integração (cliente simulado) |

### 4.5 Mapa do programa e prontidão do plano
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-33 | Dado um usuário com técnico X peso 4 e analista X peso 6 e sem respostas, quando abre `/topics`, então A mostra "70%", B "60%", C "40%", D "0%"; a matriz tem duas colunas ("X · Técnico 40%", "X · Analista 60%"); o detalhe de A mostra as contribuições 40% e 30%; não aparece nenhum concurso que não seja alvo do usuário. | E2E (jornada 8, atualizada) + componente |
| CA-34 | Dado um usuário **sem alvos**, **com todos os pesos 0**, **só com alvos de prova realizada** ou **só com alvos sem programa**, quando abre `/` ou `/topics`, então vê a orientação de `planReadiness` (textos de § 5.2) com o link "Ir para Objetivos" e, no mapa, a lista de assuntos em ordem da taxonomia sem coluna de prioridade nem urgência e sem matriz; nunca um plano ou prioridade vazios. | componente + E2E (jornadas 8 e 13) |
| CA-35 | Dado autoavaliação 3 em "Desenvolvimento e sistemas" e nenhuma resposta, então os assuntos `systems` mostram domínio "55%" com a etiqueta "Autoavaliação" (no lugar de "Sem respostas") e a urgência usa esse valor; depois de responder, o domínio passa a misturar as respostas (CA-11). | componente + integração |
| CA-36 | Dado o usuário B logado, quando abre `/topics`, `/settings` e `/onboarding/objectives`, então não vê nenhum alvo, peso, período, autoavaliação ou preferência do usuário A. | E2E (jornada 13, dois usuários descartáveis) |

### 4.6 Acessibilidade, celular e implantação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-37 | Dado as quatro etapas, `/settings` e `/settings/targets/add`, só com teclado, então alcanço tudo em ordem lógica com foco visível; `Enter` num campo aciona o botão primário; campos inválidos têm `aria-invalid` e `aria-describedby`; após erro o foco vai ao resumo; após salvar a confirmação é anunciada (`role="status"`); ao avançar de etapa, o foco vai para o `h1` da nova etapa. | E2E (jornadas 9 e 13) + componente |
| CA-38 | Dado as mesmas telas nos temas claro e escuro e em 360 px, então o axe não acha violação séria nem crítica; não há rolagem horizontal (a tabela de alvos vira cartões empilhados); campos numéricos usam `inputmode="numeric"`; alvos de toque têm 44 × 44 px; o indicador de progresso cabe numa linha ("Etapa 2 de 4 · Disponibilidade"). | E2E (jornadas 9 e 13) |
| CA-39 | Dado a implantação (§ 5.6), então: a migração de expansão foi aplicada antes do merge; o perfil do dono já estava em `user_targets` (script da SPEC-008); depois do merge, o dono passou pelo onboarding com os alvos preenchidos e o mapa mostrou a prioridade pelos alvos; a contração (com a fase C da SPEC-008) só foi aplicada depois, com `db:test:remote` e `check:prod` verdes. | manual (checklist no PR) + pgTAP remoto |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar/Remover | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/targets/domain/largest-remainder.ts` (+ teste) | Criar | `largestRemainder` extraída de `rebalanceWeights` (CA-6) |
| domain | `src/modules/targets/domain/target-shares.ts` (+ teste) | Criar | `targetEligibility`, `computeTargetShares`, `planReadiness` (CA-3 a CA-6) |
| domain | `src/modules/targets/domain/target-rules.ts` (+ teste) | Criar | `canMarkEnrolled`, `canSetEstimatedDate`, `effectiveExamDate`, `scheduleConflicts`, `distributeEvenly`, `hasEnrolledPublishedTarget`, `MAX_TARGETS` (CA-7 a CA-10) |
| domain | `src/modules/targets/domain/index.ts` | Criar | API pura (usada por `topics` e pela SPEC-010) |
| data | `src/modules/targets/data/targets-repository.ts` (+ `.int.test.ts`) | Criar | `readTargets` (com cargo, concurso e programa), `upsertTargets` (uma instrução), `insertTarget`, `deleteTarget` |
| actions | `src/modules/targets/actions/targets-schema.ts` (+ teste) | Criar | Zod, leitura do `FormData`, `computeLiveShares` para o componente, estados e mensagens (CA-13) |
| actions | `src/modules/targets/actions/save-targets.ts`, `add-target.ts`, `remove-target.ts` (+ `.int.test.ts`) | Criar | `'use server'`; intents `save` e `distribute` em `saveTargets` (CA-21, CA-23, CA-30) |
| actions | `src/modules/targets/actions/get-targets-settings.ts`, `get-target-picker.ts` | Criar | Leitores de servidor (CA-22, CA-30) |
| components | `src/modules/targets/components/TargetsForm.tsx` (evolução de `ExamWeightsForm`), `TargetsSection.tsx`, `TargetPicker.tsx`, `PlanReadinessNotice.tsx` (+ testes) | Criar | CA-21 a CA-24, CA-30, CA-34 |
| módulo | `src/modules/targets/index.ts` | Criar | API pública (§ 5.2) |
| domain | `src/modules/settings/domain/profile.ts`, `local-date.ts`, `onboarding.ts` (+ testes) | Criar | Tipos do perfil, `weeklyMinutes`, `toLocalDate`, `decideOnboardingGate`, `nextOnboardingStep` (CA-14, CA-19) |
| data | `src/modules/settings/data/profile-repository.ts` (+ `.int.test.ts`) | Criar | Leitura e gravação de disponibilidade, preferências, autoavaliação, períodos e estado do onboarding |
| actions | `src/modules/settings/actions/profile-schema.ts` (+ teste); `save-availability.ts`, `save-starting-point.ts`, `save-preferences.ts`, `add-unavailability.ts`, `remove-unavailability.ts`, `advance-onboarding.ts` (+ `.int.test.ts`); `get-profile.ts` | Criar | CA-13, CA-25 a CA-28, CA-31 |
| components | `src/modules/settings/components/AvailabilityForm.tsx`, `StartingPointForm.tsx`, `PreferencesForm.tsx`, `UnavailabilityList.tsx`, `ProfileSections.tsx` (+ testes) | Criar | CA-25 a CA-27, CA-31 |
| components | `src/modules/settings/components/StudyTargetForm.tsx` (+ teste) | Remover | Alvo único sai |
| actions/data/domain | `src/modules/settings/actions/*study-target*`, `domain/study-target.ts`, `readStudyTarget`, `saveStudyTarget`, `readActiveExamOptions` | Remover | Idem |
| domain | `src/modules/topics/domain/priority.ts` (+ testes) | Alterar | `computeTopicPriority` sobre alvos elegíveis com fatia exata; contribuições por alvo (CA-1, CA-2, CA-4, CA-5) |
| domain | `src/modules/topics/domain/prior-mastery.ts` (+ teste); `mastery.ts` (+ teste) | Criar; Alterar | `priorMasteryByTopic`, `blendWithPrior`; tipo `Mastery` com `kind: 'prior'` (CA-11, CA-12) |
| domain | `src/modules/topics/domain/topic-map.ts`, `topic-map-types.ts`, `index.ts` (+ testes) | Alterar | `TopicMapSource` com alvos, programa e autoavaliação; estados `needs_targets`, `needs_weights`, `all_exams_over`, `no_program`, `ready` (CA-3, CA-33 a CA-35) |
| domain | `src/modules/topics/domain/exam-weights.ts` (+ teste) | Remover | Substituído por `targets` |
| data | `src/modules/topics/data/topics-repository.ts` (+ teste); `exam-catalog.ts`, `exam-weights-repository.ts`, `weights-notice-cookie.ts` | Alterar; Remover | Lê alvos, `position_incidences` só dos cargos-alvo, autoavaliação e área de experiência (CA-17) |
| actions/components | `src/modules/topics/actions/*exam-weights*`, `restore-default-weights*`, `dismiss-weights-notice*`; `components/ExamWeights*`, `RestoreDefaultWeights*`, `WeightsNotice*` | Remover | SPEC-005 revista (ADR-015) |
| components | `src/modules/topics/components/TopicMapView.tsx`, `IncidenceMatrix.tsx`, `TopicDetailView.tsx`, `TopicList.tsx` (+ testes) | Alterar | Colunas por alvo, orientação, etiqueta "Autoavaliação" (CA-33 a CA-35) |
| domain | `src/modules/account/domain/consent-gate.ts` → `account-gate.ts` (+ teste); `actions/get-account-gate.ts` | Alterar | O mesmo leitor devolve consentimento e onboarding; consentimento vem antes (CA-19) |
| shared/ui | `src/shared/ui/StepIndicator.tsx`, `RadioGroupField.tsx` (+ testes) | Criar | Indicador de etapas e grupo de opções com `fieldset`/`legend` (CA-20, CA-26) |
| app | `src/app/(onboarding)/onboarding/layout.tsx`, `onboarding/[step]/page.tsx` (+ testes) | Criar | Assistente fora da casca principal, com o portão de consentimento (CA-19, CA-20) |
| app | `src/app/(app)/settings/page.tsx`, `settings/targets/add/page.tsx` | Alterar; Criar | Seções novas (CA-29); busca de alvos (CA-30) |
| app | `src/app/(app)/page.tsx` | Alterar | Início com `PlanReadinessNotice` (CA-34) |
| app | `src/app/(app)/layout.tsx` | Alterar | Portão de onboarding depois do de consentimento (CA-19) |
| banco | `supabase/migrations/<timestamp>_profile_and_onboarding.sql` | Criar | Expansão (§ 5.3) |
| banco | `supabase/migrations/<timestamp>_contract_legacy_targets.sql` | Criar (PR de fechamento) | Contração com a fase C da SPEC-008 (CA-18) |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | |
| scripts | `scripts/generate-seed.ts`, `data/catalog/legacy/` | Alterar; Remover (contração) | O gerador deixa de gravar `target_weight` e as linhas antigas |
| scripts | `scripts/create-test-user.ts` (+ testes) | Alterar | Usuário de teste com aceites (SPEC-015, se já implementada), onboarding concluído e alvos de fixture, para as jornadas 1 e 8 |
| testes | `supabase/tests/profile.test.sql` | Criar | CA-15, CA-16 |
| testes | `supabase/tests/exam_weights.test.sql`, parte de `topic_views.test.sql` | Remover (contração) | CA-18 |
| testes | `supabase/tests/rls.test.sql`, `scripts/public-tables.ts` | Alterar | Tabelas novas e saídas |
| testes | `tests/factories/targets.ts`, `tests/factories/catalog-fixtures.ts` | Criar | Concursos X, Y, Z e alvos |
| testes | `tests/e2e/journey-09-settings.spec.ts`, `journey-08-topic-map.spec.ts`, `journey-13-onboarding.spec.ts`, *page objects* | Reescrever; Alterar; Criar | Jornadas 9, 8 e 13 |
| design | `design/components.css`, doc 05 | Alterar | `gb-step-indicator`, `gb-radio-group`, `gb-target-table` (com variante em cartões), `gb-week-minutes`, antes do código |
| docs | ver § 3 | Alterar | |

**Por que um módulo `targets` (e não `topics`):** alvos e pesos são lidos pela prioridade (`topics`), pelo planejador e pelo calendário (SPEC-010), pelo replanejamento (SPEC-011) e pelo painel (SPEC-013). Em `topics`, todos esses módulos dependeriam de `topics` para saber a fatia de um alvo ou se a inscrição vale; e o `topics` ganharia regras de catálogo (situação, inscrição, data estimada) que não são de assunto. `targets` depende só do domínio de `catalog`; `topics` depende do domínio de `targets` para a prioridade. Disponibilidade, ponto de partida e preferências ficam em `settings`, porque são colunas de `settings` e tabelas pessoais simples sem regra de outro módulo; a regra do domínio inicial fica em `topics`, junto de `mastery.ts`, porque é uma regra de domínio de assunto.

### 5.2 Contratos

```ts
// src/modules/targets/domain/largest-remainder.ts
/** Splits `total` units in proportion to integer weights; remainders go first to the earliest in `order` on ties. */
export function largestRemainder(
  weights: ReadonlyArray<{ id: string; weight: number }>,   // in display order (created_at, then id)
  total: number,                                             // 1000 = 100.0%
): ReadonlyMap<string, number>;

// src/modules/targets/domain/target-shares.ts
export const TARGET_WEIGHT_MAX = 10;
export const MAX_TARGETS = 20;                              // R-14
export type Target = {
  examPositionId: string;
  weight: number;                                           // 0..10
  enrolled: boolean;
  estimatedExamDate: string | null;
  createdAt: string;
  exam: Pick<CatalogExam, 'id' | 'status' | 'year' | 'courtIds'>;
  position: Pick<ExamPosition, 'examDate' | 'examShift' | 'noticeTitle' | 'program'> & { level: PositionLevel };
};
export type TargetEligibility = 'eligible' | 'zero_weight' | 'exam_over' | 'no_program';
export function targetEligibility(target: Target, today: string): TargetEligibility;
export type TargetShares =
  | { kind: 'no_targets' }
  | { kind: 'no_weights' }                                  // targets exist, but no eligible one has weight > 0
  | { kind: 'all_exams_over' }
  | { kind: 'no_program' }
  | {
      kind: 'shares';
      weightTotal: number;                                  // Σ eligible weights (common denominator, × 2 with incidence)
      eligible: ReadonlyArray<{ examPositionId: string; weight: number }>;
      displayShares: ReadonlyMap<string, number>;           // thousandths summing to exactly 1000
    };
export function computeTargetShares(targets: ReadonlyArray<Target>, today: string): TargetShares;
export type PlanReadiness = 'no_targets' | 'no_weights' | 'all_exams_over' | 'no_program' | 'ready';
export function planReadiness(targets: ReadonlyArray<Target>, today: string): PlanReadiness;

// src/modules/targets/domain/target-rules.ts
export function canMarkEnrolled(status: ExamStatus): boolean;
export function canSetEstimatedDate(status: ExamStatus, date: string, today: string): boolean;
export function effectiveExamDate(target: Target): string | null;
export function scheduleConflicts(targets: ReadonlyArray<Target>): ReadonlyArray<{ examPositionIds: readonly [string, string]; date: string; shift: ExamShift }>;
export function distributeEvenly(targets: ReadonlyArray<Target>, today: string): ReadonlyMap<string, number>; // 5 for every target whose exam is not over
export function hasEnrolledPublishedTarget(targets: ReadonlyArray<Target>, today: string): boolean;          // docs/04 exception 1 (SPEC-010)
```

```ts
// src/modules/topics/domain/priority.ts (replaces the exam-based version)
export type TargetIncidence = { examPositionId: string; topicId: string; value: IncidenceValue };
export type PriorityContribution = { examPositionId: string; incidence: IncidenceValue; contribution: number }; // share × incidence
export type TopicPriority = {
  topicId: string;
  /** Exact fraction: numerator / (2 × weightTotal). Sort by numerator; priority is for display. */
  numerator: number;
  priority: number;                                         // 0..1
  contributions: ReadonlyArray<PriorityContribution>;       // eligible targets, by share descending, then inclusion order
};
export function computeTopicPriority(
  topicId: string,
  shares: Extract<TargetShares, { kind: 'shares' }>,
  incidences: ReadonlyArray<TargetIncidence>,
): TopicPriority;

// src/modules/topics/domain/prior-mastery.ts
export const SELF_ASSESSMENT_AREAS = ['systems', 'infra', 'common', 'general'] as const;   // = enum self_assessment_area
export type SelfAssessmentArea = (typeof SELF_ASSESSMENT_AREAS)[number];
export type SelfAssessmentLevel = 0 | 1 | 2 | 3 | 4;
export const EXPERIENCE_AREAS = ['systems', 'infra', 'both', 'none'] as const;
/** P-1: 0 never studied … 4 know it well. Capped at 0.75: an unchecked self-assessment never reads as mastery. */
export const PRIOR_MASTERY_BY_LEVEL: Readonly<Record<SelfAssessmentLevel, number>> = { 0: 0, 1: 0.15, 2: 0.35, 3: 0.55, 4: 0.75 };
export const PRIOR_VIRTUAL_ANSWERS = 10;                   // k (analysis § 3.3)
/** P-2: experience in a profile sets a floor of level 2 for its topics; general and common topics never change. */
export const EXPERIENCE_FLOOR_LEVEL: SelfAssessmentLevel = 2;
export type PriorMastery = { value: number; level: SelfAssessmentLevel; source: 'self_assessment' | 'experience' };
export function areaOfTopic(topic: Pick<Topic, 'category' | 'profile'>): SelfAssessmentArea; // general category → 'general'; else profile
export function priorMasteryByTopic(
  topics: ReadonlyArray<Pick<Topic, 'id' | 'category' | 'profile'>>,
  assessments: ReadonlyMap<SelfAssessmentArea, SelfAssessmentLevel>,
  experience: ExperienceArea | null,
): ReadonlyMap<string, PriorMastery>;                       // topics without prior are absent

// src/modules/topics/domain/mastery.ts (changes)
export type Mastery =
  | { kind: 'no_answers'; value: 0 }
  | { kind: 'prior'; value: number; prior: PriorMastery }                    // no answers, prior present
  | { kind: 'measured'; value: number; answered: number; firmCorrect: number; firmCorrectRate: number;
      averageRetention: number | null; prior: PriorMastery | null };       // value already blended when prior is present
/** value = (k × prior + n × measured) / (k + n), n = answers in the last 60 days. Without prior, unchanged (docs/04). */
export function computeMastery(
  performance: TopicPerformance | undefined,
  averageRetention: number | null,
  prior?: PriorMastery,
): Mastery;
```

```ts
// src/modules/settings/domain/profile.ts
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;   // minutes_per_day index order
export const STUDY_WINDOWS = ['morning', 'afternoon', 'evening', 'night', 'flexible'] as const;
export const MATERIAL_FORMATS = ['pdf', 'video', 'both'] as const;
export type Availability = {
  minutesPerDay: Readonly<Record<Weekday, number>> | null;   // null = not answered
  preferredWindow: StudyWindow | null;
  sessionMinutes: number | null;
  timeZone: string;
  unavailability: ReadonlyArray<{ id: string; startsOn: string; endsOn: string; reason: string | null }>;
};
export function weeklyMinutes(minutesPerDay: Availability['minutesPerDay']): number;    // 0 when null

// src/modules/settings/domain/local-date.ts
/** The user's calendar date; the server runs in UTC (R-13). */
export function toLocalDate(now: Date, timeZone: string): string;                       // YYYY-MM-DD

// src/modules/settings/domain/onboarding.ts
export const ONBOARDING_STEPS = ['objectives', 'availability', 'starting-point', 'preferences'] as const;
export function nextOnboardingStep(lastSeenStep: number): OnboardingStep;              // 0..4 → slug
export function decideOnboardingGate(input: {
  path: string; completedAt: string | null; lastSeenStep: number;
}): { type: 'continue' } | { type: 'redirect'; destination: string };
```

```ts
// src/modules/targets/actions/targets-schema.ts (no 'use server')
import { z } from 'zod';
export const EXAM_POSITION_ID_PATTERN = /^[a-z0-9_]{1,64}$/;
export const WEIGHT_MESSAGE = 'Use um número inteiro de 0 a 10.';
export const targetWeightSchema = z.string().trim().regex(/^(?:10|\d)$/, WEIGHT_MESSAGE).transform(Number);
export const targetsFormSchema = z.object({
  intent: z.enum(['save', 'distribute']),
  weights: z.record(z.string().regex(EXAM_POSITION_ID_PATTERN), targetWeightSchema),        // weight.<id>
  enrolled: z.record(z.string().regex(EXAM_POSITION_ID_PATTERN), z.literal('on')).default({}),
  estimatedDates: z.record(z.string().regex(EXAM_POSITION_ID_PATTERN),
    z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])).default({}),
});
export function readTargetsForm(formData: FormData): ReturnType<typeof targetsFormSchema.safeParse>;
/** Live shares for the form; null when a field is invalid. Calls the domain, so the screen and the server agree. */
export function computeLiveShares(targets: ReadonlyArray<Target>, values: Readonly<Record<string, string>>, today: string):
  ReadonlyMap<string, number> | null;
export type TargetsFormState =
  | { status: 'idle' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string; fieldErrors: Readonly<Record<string, string>>; values: Readonly<Record<string, string>> };

// src/modules/targets/actions/save-targets.ts
'use server';
export async function saveTargets(previous: TargetsFormState, formData: FormData): Promise<TargetsFormState>;
// 1. Zod; 2. auth.getUser (no session → /login); 3. read targets with catalog data; today = toLocalDate(now, user's time zone);
// 4. every id must be a current target; enrolled → canMarkEnrolled; estimated date → canSetEstimatedDate (else field errors);
// 5. distribute → distributeEvenly; 6. one upsert; 7. revalidatePath('/settings'), ('/topics', 'layout'), ('/').
// add-target.ts: addTarget(previous, formData) → weight 0, refuses past exams and the 21st target.
// remove-target.ts: removeTarget(previous, formData) → deletes one row of the user.

// src/modules/settings/actions/profile-schema.ts
export const minutesSchema = z.string().trim().regex(/^\d{1,3}$/).transform(Number).refine((m) => m <= 960);
export const availabilitySchema = z.object({
  minutes: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, minutesSchema])) as Record<Weekday, typeof minutesSchema>),
  preferredWindow: z.union([z.literal(''), z.enum(STUDY_WINDOWS)]),
  sessionMinutes: z.union([z.literal(''), z.string().regex(/^\d{2,3}$/).transform(Number).refine((m) => m >= 15 && m <= 240)]),
  timeZone: z.string().refine((zone) => Intl.supportedValuesOf('timeZone').includes(zone)),
});
export const unavailabilitySchema = z.object({
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().max(120).optional(),
});                                                           // endsOn ≥ startsOn and ≥ today checked in the action (needs today)
export const startingPointSchema = z.object({
  assessments: z.object(Object.fromEntries(SELF_ASSESSMENT_AREAS.map((a) => [a, z.enum(['', '0', '1', '2', '3', '4'])]))),
  experienceArea: z.union([z.literal(''), z.enum(EXPERIENCE_AREAS)]),
});
export const preferencesSchema = z.object({
  materialFormat: z.union([z.literal(''), z.enum(MATERIAL_FORMATS)]),
  dailyQuestionTarget: z.union([z.literal(''), z.string().regex(/^\d{1,3}$/).transform(Number).refine((n) => n <= 500)]),
});
export const onboardingStepSchema = z.object({
  step: z.enum(ONBOARDING_STEPS),
  intent: z.enum(['save', 'skip', 'skip_all', 'finish']),
});

// src/modules/targets/index.ts
export { getTargetsSettings, getTargetPicker, saveTargets, addTarget, removeTarget };
export { TargetsSection, TargetsForm, TargetPicker, PlanReadinessNotice };
export type { Target, TargetShares, PlanReadiness } from './domain';
```

**Mensagens de prontidão (`PlanReadinessNotice`):**
| Estado | Texto |
|---|---|
| `no_targets` | "Escolha pelo menos um cargo-alvo para o Gabarita montar a prioridade dos assuntos e o seu plano." |
| `no_weights` | "Seus alvos estão com peso 0. Dê um peso de 1 a 10 a pelo menos um deles." |
| `all_exams_over` | "As provas dos seus alvos já passaram. Escolha a próxima edição ou outros cargos." |
| `no_program` | "Seus alvos com peso ainda não têm programa lido. Escolha um alvo com edital (ou com o programa do edital anterior)." |

**Termos novos (glossário, antes do código):** os da análise § 3.4 que esta spec usa (alvo, peso relativo, fatia, inscrito, data estimada da prova, disponibilidade, janela preferida, período de folga, autoavaliação, domínio inicial, área de experiência, onboarding) e mais: elegibilidade do alvo = *target eligibility*; prontidão do plano = *plan readiness*; distribuir igualmente = *distribute evenly*; maior resto = *largest remainder*; minutos por dia = `minutes_per_day`; duração da sessão = `session_minutes`; fuso horário = `time_zone`; formato de material = `material_format`; meta de questões por dia = `daily_question_target`; etapa do onboarding = `onboarding_step`; conflito de prova = *schedule conflict*; mapa do programa = *program map* (nome de tela; as rotas continuam `/topics`).

### 5.3 Banco
**Migração de expansão:** `supabase/migrations/<timestamp>_profile_and_onboarding.sql` (timestamp maior que o da SPEC-008).

```sql
-- User profile for planning: availability, starting point, preferences and onboarding state (SPEC-009). Expansion only.
create type study_window         as enum ('morning', 'afternoon', 'evening', 'night', 'flexible');
create type experience_area      as enum ('systems', 'infra', 'both', 'none');
create type material_format      as enum ('pdf', 'video', 'both');
create type self_assessment_area as enum ('systems', 'infra', 'common', 'general');

alter table settings
  add column minutes_per_day smallint[]
    check (minutes_per_day is null or (cardinality(minutes_per_day) = 7
           and 0 <= all(minutes_per_day) and 960 >= all(minutes_per_day))),
  add column preferred_window        study_window,
  add column session_minutes         smallint check (session_minutes between 15 and 240),
  add column time_zone               text not null default 'America/Sao_Paulo' check (length(time_zone) between 3 and 64),
  add column experience_area         experience_area,
  add column material_format         material_format,
  add column daily_question_target   smallint check (daily_question_target between 0 and 500),
  add column onboarding_step         smallint not null default 0 check (onboarding_step between 0 and 4),
  add column onboarding_completed_at timestamptz;
comment on column settings.minutes_per_day is
  'Study minutes per weekday, Monday first (7 items, 0 = no study that day). Null = not answered. Replaces hours_per_day (SPEC-009).';
comment on column settings.time_zone is 'IANA time zone; the domain receives the local date computed with it (R-13).';
comment on column settings.onboarding_step is 'Last onboarding step seen (0 = none, 4 = all); the wizard resumes after it.';

create table unavailability_periods (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  reason     text check (length(reason) <= 120),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index idx_unavailability_user_start on unavailability_periods (user_id, starts_on);

create table self_assessments (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  area       self_assessment_area not null,
  level      smallint not null check (level between 0 and 4),
  updated_at timestamptz not null default now(),
  primary key (user_id, area)
);
create trigger trg_self_assessments_updated before update on self_assessments
  for each row execute function set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['unavailability_periods', 'self_assessments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for all to authenticated
                    using (user_id = auth.uid()) with check (user_id = auth.uid())', 'owner_' || t, t);
  end loop;
end $$;

comment on table unavailability_periods is 'Days off chosen by the user (vacation, travel); the planner skips them (SPEC-010).';
comment on table self_assessments is
  'Self-assessed level 0..4 per area; becomes prior mastery diluted by real answers (k = 10, SPEC-009).';
```

- **Compatível com o código em produção:** colunas novas com padrão ou anuláveis e duas tabelas novas; o código da `main` grava em `settings` só `user_id`, `theme`, `target_exam_id` e `target_notice_published`, que continuam existindo até a contração.
- **Índices:** `unavailability_periods (user_id, starts_on)` atende a leitura dos períodos futuros do usuário e a cascata; `self_assessments` pela chave primária. `user_targets` (SPEC-008) já lê por `user_id`.
- **Leitura do mapa:** `user_targets` do usuário → `exam_positions` e `exams` desses cargos → `position_incidences` só desses cargos (filtro por `exam_position_id in (...)`, coberto pela chave primária). Nunca o catálogo inteiro.
- **Contração (`<timestamp>_contract_legacy_targets.sql`, PR de fechamento, depois do código desta spec em produção, na mesma migração da fase C da SPEC-008):**
  ```sql
  -- Contraction after SPEC-009 and SPEC-008 phase C: per-exam weights and single target leave (ADR-015).
  drop view v_topic_priority;                 -- SPEC-008 phase C; depends on exams.target_weight
  drop table exam_weights;
  alter table settings drop constraint settings_notice_requires_target,
    drop column target_exam_id, drop column target_notice_published, drop column hours_per_day;
  alter table exams drop column target_weight;
  -- … followed by the rest of SPEC-008 phase C (incidences, legacy exam columns, not null on status/source_url/verified_at).
  ```
  O seed do mesmo PR é gerado sem essas colunas (o gerador muda junto) e `data/catalog/legacy/` sai.
- **Sem migração de dados de `exam_weights`:** o perfil do dono já foi gravado pelo script da SPEC-008; os demais usuários refazem os alvos no onboarding (P-4).
- **pgTAP:** `profile.test.sql` (CA-15, CA-16); `rls.test.sql` com as duas tabelas novas; na contração, saem `exam_weights.test.sql` e a parte de `v_topic_priority` de `topic_views.test.sql`.
- **Tipos e docs:** `npm run db:types`; doc 03 (bloco Usuário: `user_targets`, `unavailability_periods`, `self_assessments`; colunas novas de `settings`; saídas registradas na contração).

### 5.4 Interface

**Onboarding — Objetivos, celular (360 px)**
```
┌──────────────────────────────┐
│ Etapa 1 de 4 · Objetivos     │
│ ●───○───○───○                │
│ Para quais cargos você estuda?│
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ SEUS ALVOS                   │
│ ┌──────────────────────────┐ │
│ │ TRT-X · Técnico (TI)     │ │
│ │ Edital publicado · prova │ │
│ │ 14/03/2027, manhã        │ │
│ │ Peso [ 4 ] de 10   40,0% │ │
│ │ [ ] Inscrito             │ │
│ │ ⚠ Prova no mesmo dia e   │ │
│ │   turno de Analista (TI) │ │
│ │ Remover                  │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ TRT-X · Analista (TI)    │ │
│ │ Peso [ 6 ] de 10   60,0% │ │
│ └──────────────────────────┘ │
│ 40,0% + 60,0% = 100%         │
│ [Distribuir igualmente]      │
│ ADICIONAR ALVO               │
│ [Buscar tribunal… ] [Nível▾] │
│ TRT-Y · Analista · 2027 ⊕    │
│ [  Salvar e continuar  ]     │
│ Pular esta etapa             │
└──────────────────────────────┘
```
- **Assistente** (`gb-step-indicator`): lista ordenada com as 4 etapas, a atual com `aria-current="step"`, números e nomes (no celular, só a linha "Etapa N de 4 · Nome" e os marcadores); fora da casca principal, com o logotipo e "Pular configuração" no topo.
- **Editor de alvos** (`TargetsForm`, `gb-target-table`): tabela no desktop (cargo, peso, fatia, inscrição ou data, remover) e cartões no celular; peso com `Field` compacto (`inputmode="numeric"`, sufixo "de 10"); fatia ao vivo pelo `computeLiveShares` numa região `aria-live="polite"` abaixo da tabela, como na SPEC-005; "Remover" é um botão de formulário próprio (funciona sem JavaScript); situação com o `ExamStatusTag` da SPEC-008.
- **Busca de alvos** (`TargetPicker`): formulário `get` com busca por texto e filtros (nível, UF, situação), lista de cargos com "Adicionar" (formulário com `addTarget`), "Já é seu alvo" e "Programa não lido…" como texto, nunca só cor.
- **Disponibilidade** (`gb-week-minutes`): grade de 7 campos (2 colunas no celular), total semanal ao vivo; `RadioGroupField` para a janela; lista de períodos com `<ul>`, cada item com datas por extenso e "Remover".
- **Ponto de partida:** quatro `RadioGroupField` (`fieldset`/`legend`), opções 0 a 4 com rótulo completo; área de experiência no mesmo formato.
- **Início:** `PlanReadinessNotice` (`Notice kind="info"`, sem botão de fechar, porque é estado) com o link "Ir para Objetivos"; com `ready`, o texto atual do Início continua até a SPEC-010.
- **Mapa:** com `ready`, como hoje, mas colunas = alvos elegíveis ("TRT-X · Técnico 40%") e alvos não elegíveis fora da matriz; sem `ready`, `PlanReadinessNotice` acima da lista e a lista em ordem da taxonomia sem prioridade, urgência nem matriz; etiqueta "Autoavaliação" (`Tag`) onde o domínio vem do ponto de partida.

**Estados**
| Estado | Onboarding e Configurações | Mapa e Início |
|---|---|---|
| Carregando | Sem estado (página completa, como a SPEC-004); botões com `aria-busy` durante o envio | Idem |
| Vazio | Sem alvos: texto do CA-21; sem períodos: "Nenhum período de folga." | `PlanReadinessNotice` (CA-34) |
| Erro de validação | Resumo focado, erros por campo, valores mantidos | — |
| Erro de carga ou gravação | CA-32 | Mensagem de erro do mapa (SPEC-004) |
| Sucesso | `Notice kind="success"` com `role="status"`; no onboarding, avança de etapa e foca o `h1` | Prioridade pelos alvos (CA-33) |

**Sem JavaScript:** todos os formulários são `<form>` com Server Action recebida como *prop* de Server Component (doc 06 § Interface); a fatia ao vivo, o total semanal ao vivo e o aviso de conflito antes de salvar são melhorias com JavaScript (sem ele, aparecem depois de salvar).

### 5.5 Por que pesos relativos inteiros, começando em 0
Decisão do ADR-015 § 4 (Q-6). Com pesos relativos, incluir ou remover um alvo não obriga a redistribuir os demais, e um alvo cuja prova passou sai da soma sem quebrar nada; a fatia ao lado mostra o efeito real. Começar em 0 obriga uma escolha explícita: sem peso, não há prioridade, e a orientação diz o que falta, em vez de um plano montado sobre preferências de outra pessoa (C-5).

### 5.6 Plano de implantação
1. PR com a migração de expansão, código, testes e docs; local verde (`lint`, `typecheck`, `test`, `db:test`, `test:int`, `test:e2e`).
2. Conferir que o perfil do dono já está em `user_targets` (script da SPEC-008). `npm run backup`; `npm run db:push`; `npm run db:test:remote`.
3. Merge. O dono entra, passa pelo onboarding (alvos já preenchidos; completa disponibilidade, ponto de partida e preferências) e confere o mapa do programa (CA-39).
4. PR de fechamento: migração de contração com a fase C da SPEC-008, gerador e seed sem as linhas antigas, remoção dos testes que saem; `backup`, `db:push`, `db:test:remote`, merge, `check:prod`.

**Reverter:** até o passo 4, "Promote" da implantação anterior (as colunas e tabelas antigas continuam no banco). Depois da contração, só com migração nova.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `largestRemainder`, `computeTargetShares`, `planReadiness`, regras de inscrição, data estimada, conflito, distribuição, exceção 1; prioridade exata por alvos; domínio inicial e diluição; `toLocalDate`; `decideOnboardingGate`; esquemas Zod | CA-1 a CA-14, CA-19 |
| Componente | `TargetsForm` (fatia ao vivo, inscrição, data estimada, conflito, 20 alvos), `TargetPicker`, `PlanReadinessNotice`, `AvailabilityForm`, `UnavailabilityList`, `StartingPointForm`, `PreferencesForm`, `StepIndicator`, `RadioGroupField`, páginas do onboarding e de Configurações, `TopicMapView` com alvos e com orientação | CA-20 a CA-27, CA-29 a CA-31, CA-33 a CA-35 |
| Integração | Gravação e leitura de alvos, perfil, períodos e autoavaliação; recusa de inscrição forjada; leitura do mapa por alvos com isolamento A × B; etapas puladas; falhas simuladas | CA-17, CA-22, CA-23, CA-28, CA-32, CA-35 |
| pgTAP | `profile.test.sql`; `rls.test.sql` com as tabelas novas; contração | CA-15, CA-16, CA-18 |
| E2E | **Jornada 13 (nova)**: onboarding completo com usuário descartável (alvos técnico e analista do concurso X, pesos 4 e 6, disponibilidade, ponto de partida, preferências), etapas puladas, retomada, orientação sem pesos, segundo usuário sem acesso aos dados do primeiro; **jornada 9 (reescrita)**: Configurações com as seções novas; **jornada 8 (atualizada)**: mapa pelos alvos do usuário de teste e orientação para um usuário sem alvos; axe nos dois temas, 360 px e teclado em todas | CA-19 a CA-31, CA-33, CA-34, CA-36 a CA-38 |
| Manual | Implantação | CA-39 |

Casos-limite: todos os pesos 0 (CA-3); um único alvo com peso (CA-2); alvo com prova já realizada, inclusive pela data (CA-4); alvo sem programa (CA-5); prova hoje e ontem; empate no maior resto (CA-6); 20 e 21 alvos; inscrição forjada antes do edital (CA-23); data estimada no passado; minutos 960 e 961; período com fim antes do início; virada do dia no fuso (CA-14); autoavaliação no nível 4 com experiência (sem passar de 0,75); usuário B não vê dado de A (CA-17, CA-36).

## 7. Riscos e alternativas descartadas
**Riscos**
- **Mudança grande no mapa** (colunas por alvo, estados sem prioridade): as jornadas 8 e 9 mudam bastante. Mitigação: fixtures de catálogo próprias (concursos X, Y, Z) e o usuário de teste criado com alvos.
- **Autoavaliação otimista** distorce a urgência no começo: teto de 0,75 e diluição com k = 10 (depois de 10 respostas, a autoavaliação vale metade; depois de 30, um quarto).
- **Usuários entre a SPEC-007 e esta spec perdem pesos personalizados** (se existirem): P-4; poucos ou nenhum, porque o cadastro continua desligado até a SPEC-015 (análise § 5, Q-3).
- **Alvos do dono todos com prova realizada** se a P-1 da SPEC-008 for recusada: o mapa do dono mostraria `all_exams_over`. A implantação (§ 5.6, passo 2) confere antes.
- **Dois portões no *layout*** (consentimento e onboarding) a cada renderização: um único leitor (`getAccountGate`) com uma consulta a `settings` e uma a `consents`, ambas por chave.
- **`Intl.supportedValuesOf` no servidor:** disponível no Node atual; o teste do esquema cobre.

**Alternativas descartadas**
- **Alvos e pesos em `topics`:** ver § 5.1.
- **Onboarding como modal sobre o aplicativo:** pior no celular e no leitor de tela, e sem URL por etapa para retomar; páginas próprias funcionam sem JavaScript.
- **Onboarding obrigatório sem "pular":** contraria o pedido; o portão só leva ao assistente até ele ser concluído ou pulado.
- **Disponibilidade como `jsonb` (como `hours_per_day`):** o `smallint[]` de 7 posições permite `check` de faixa no banco sem função; o domínio converte para o registro por dia.
- **Campo separado "dias sem estudo":** duplicaria a informação de 0 minutos no dia.
- **Autoavaliação por assunto (38 perguntas):** onboarding longo demais; por área cobre o ponto de partida e o domínio real corrige.
- **Autoavaliação como domínio fixo até a primeira resposta, depois descartada:** o salto no primeiro acerto ou erro deixaria a urgência instável; a diluição é gradual.
- **"Distribuir igualmente" com peso 10:** deixaria o usuário sem margem para subir um alvo; 5 dá margem para os dois lados.
- **Manter "Restaurar padrão" como "Zerar pesos":** Q-7; zerar é o estado inicial e se consegue com "Distribuir igualmente" seguido de ajustes, ou removendo alvos.
- **Converter `exam_weights` em alvos por migração:** os concursos antigos já tiveram prova e virariam alvos inelegíveis; P-4.

## 8. Perguntas em aberto
| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| **Q-6** (bloqueante; análise § 5) | Pesos relativos ou absolutos? E aceita a escala inteira de 0 a 10 com a aproximação do seu perfil (ADR-015 § 6)? | (a) relativos de 0 a 10, inteiros, com a fatia em % ao lado e normalização no cálculo. || (a), escala inteira de 0 a 10; aproximação do perfil aceita (dono, 2026-12-03) |
| **Q-7** (bloqueante; análise § 5) | O que acontece com "Restaurar padrão"? | (a) sai; entram "Distribuir igualmente" e "Remover alvo". || (a) (dono, 2026-12-03) |
| **Q-8** (bloqueante; análise § 5) | "Inscrito": confirma a interpretação C-16 (publicação vem do catálogo; inscrição é do usuário e só aparece depois da publicação)? | Sim; antes disso o alvo é "pretendido" e aceita data estimada. || Confirmada (dono, 2026-12-03) |
| Q-21 (análise § 5) | Ponto de partida com diagnóstico de questões reais? | (a) só autoavaliação agora; diagnóstico depois do ADR-018. | |
| **P-1** (bloqueante) | Tabela da autoavaliação → domínio inicial: 0 → 0; 1 → 0,15; 2 → 0,35; 3 → 0,55; 4 → 0,75, diluída como 10 respostas virtuais. | **Aceitar.** O teto de 0,75 impede que uma autoavaliação tire um assunto da frente sem nenhuma resposta. | |
| **P-2** (bloqueante) | Regra da área de experiência: piso no nível 2 para os assuntos do perfil correspondente (`systems`, `infra` ou ambos), sem tocar `common` nem conhecimentos gerais. | **Aceitar.** Experiência profissional indica noção do assunto, não domínio de prova; o piso é modesto e a autoavaliação maior prevalece. | |
| P-3 | Áreas da autoavaliação: as quatro de § 5.2 (perfis `systems`, `infra`, `common` e a categoria `general`)? | **Sim**, porque são os agrupamentos que a taxonomia já tem; outro recorte exigiria marcar os 38 assuntos de novo. | |
| P-4 | Converter os pesos de `exam_weights` de usuários (além do dono) em alvos? | **Não.** Os concursos antigos já tiveram prova; quem tiver pesos refaz os alvos no onboarding. | |
| P-5 | Limite de 20 alvos por usuário e de 50 períodos de folga? | **Aceitar** (R-14); revisar se alguém precisar de mais. | |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação, a partir da análise da nova visão e dos ADRs 015 e 016 (propostos). |
| 2026-12-03 | Referências ajustadas depois da divisão da SPEC-007: consentimento, seção Conta e `getAccountGate` passam para a SPEC-015 (adiada); registrada a dependência pendente do portão de onboarding. |
