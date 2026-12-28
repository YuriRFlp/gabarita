# SPEC-011 — Replanejamento

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-28
**Módulo:** `src/modules/planner` (o mesmo da SPEC-010; regras desta spec em `src/modules/planner/domain/replanning/`), `src/shared/ui`, `design/` · **ADRs relacionados:** ADR-003, ADR-006, ADR-007, ADR-014 (RLS de dono e FK para `auth.users`), ADR-015 (pesos relativos; edital vem do catálogo), ADR-019 (prática externa agregada)

## 1. Objetivo
Fazer o plano da SPEC-010 se reajustar quando a vida real diverge dele, de forma **previsível e explicável**. Os gatilhos são dias não cumpridos, disponibilidade que muda, pesos que mudam, edital publicado, queda de desempenho num assunto e troca de cargo. O usuário vê sempre "o que mudou e por quê" em linguagem simples. Revisões vencidas nunca somem. Ele pode travar um dia e desfazer o último replanejamento que ele mesmo causou.

## 2. Regras de origem

| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Plano = função pura de (perfil, alvos, catálogo, histórico, hoje, travas) | nova visão R-12; SPEC-010 § 5.2.8 (`generatePlan`) | O replanejamento **não guarda estado escondido**. O plano anterior não é entrada do gerador. As únicas memórias são o histórico (prática, itens passados e o status deles), os dias travados e as respostas do usuário às propostas. Replanejar = gerar de novo com a entrada atual, comparar com a última revisão gravada (`diffPlans`, SPEC-010), descobrir **por que** mudou (eventos) e explicar. |
| Revisões vencidas até o teto; o que passa fica como "atrasadas: N" | `docs/04` § Sessão diária; SPEC-010 § 5.2.5 | Revisão nunca entra na ordem de sacrifício. O teto só limita quanto do dia ela ocupa. O excedente continua contado e visível em todo dia, travado ou não, e com ou sem plano. |
| Classes de unidade e ordem de preenchimento | SPEC-010 § 5.2.4 | A **ordem de sacrifício** desta spec é exatamente a inversa da ordem de preenchimento da SPEC-010: `6 → 5 → 4 → 3 → 2 → 1`. Uma escala só, nas duas specs e no painel (SPEC-013 S-4). |
| Edital publicado vem do catálogo; inscrição é do usuário; o peso não muda sozinho | ADR-015; nova visão C-16, Q-8, Q-17 | Data, programa e banca entram no plano assim que o catálogo (SPEC-008) os publica, porque são fatos. Com o alvo publicado **e** inscrito, o plano **propõe** subir o peso e o usuário confirma (Q-17 (a)). |
| Queda de desempenho só com ≥ 10 respostas internas | `viabilidade-tec-concursos.md` § 8 | Um lote externo grosso (um mês numa linha) não reabre o assunto sozinho. |
| Dado externo com λ | relatório da TEC § 8; SPEC-010 CA-13 | O acerto firme combinado da regra de queda usa o mesmo cálculo e as mesmas unidades da cobertura da SPEC-010. |
| Sinais do painel | SPEC-013 § 3 (S-1 a S-4), D-1, Q-D2, Q-D3 | A SPEC-013 propõe que as regras de sinal morem no domínio do replanejamento, para a dependência ter uma direção só (`dashboard/domain` → domínio do replanejamento → `topics/domain`). Aqui o domínio do replanejamento é a pasta `src/modules/planner/domain/replanning/`, exportada por `@/modules/planner/domain`. Não existe um módulo `replanning` separado (ver divergências). Esta spec **entrega** S-1 (queda) e a regra de fila acima do teto (S-3), porque precisa delas na fase 4, antes do painel (fase 6). S-2 (cumprimento) e S-4 (cobertura insuficiente) são da SPEC-013. Esta spec só define como elas viram proposta (§ 5.2.6). |
| Modo recuperação | pedido; SPEC-013 Q-D3 (a) | Definido aqui (§ 5.2.5): por escolha do usuário, teto de revisão de [60%] e nenhuma abertura de assunto novo, por até [7] dias ou até a fila caber no teto normal. |
| Atraso não acumula sem limite | pedido | **Orçamento de atraso** de [20%] da capacidade dos próximos [7] dias (§ 5.2.3). O que não cabe é liberado para a fila normal e explicado, nunca acumulado. |
| Fuso, `today` injetado, sem aleatoriedade | `docs/06`; nova visão R-13 | Como na SPEC-010. |
| Comentário, nomes e textos | `docs/06`; ADR-007 | As frases em português ficam nos componentes. O domínio devolve notas estruturadas (`ChangeNote`). |

## 3. Escopo
**Dentro:**
- **Detecção de eventos** pela comparação do resumo da entrada atual com o da última revisão (`input_summary`, SPEC-010): dias não cumpridos (total ou parcial), disponibilidade, pesos (inclusive alvo que sai do zero ou volta a zero), edital publicado, inscrição marcada, retificação de catálogo (data ou programa), queda de desempenho, troca de cargo, modo recuperação, desfazer, destravar dia.
- **Orçamento de atraso** e **unidades recuperadas** (colocadas primeiro), com as liberadas listadas.
- **Ordem de sacrifício** explícita e diff agrupado por ela.
- **Fila de revisão:** contagem "atrasadas: N" em toda parte; regra de 3 dias acima do teto (S-3); **modo recuperação** por escolha do usuário.
- **Reabertura de assunto coberto** pela regra de queda (S-1). Isso estende `deriveTopicStage` da SPEC-010.
- **Propostas** confirmadas pelo usuário: subir o peso no edital publicado (Q-17), modo recuperação e, quando a SPEC-013 existir, reduzir a disponibilidade (S-2).
- **Travar e destravar um dia**, que grava em `day_locks`, a tabela da SPEC-010.
- **Desfazer o último replanejamento causado pelo usuário.**
- **"O que mudou e por quê"**: aviso no plano e linha do tempo em `/plan/changes`.
- **Banco:** valores novos de `plan_trigger`, colunas novas em `plan_revisions` e a tabela `plan_proposals`.
- **Testes de domínio obrigatórios:** os 4 cenários da § 4.5.
- **Documentação na implementação:** doc 04 § Replanejamento (eventos, orçamento de atraso, ordem de sacrifício, revisões nunca somem, trava e desfazer, modo recuperação), doc 03, doc 07 (casos obrigatórios e jornada nova), doc 08 e `CHANGELOG.md`.
- **Termos novos para o glossário:** evento de replanejamento → replanning event; orçamento de atraso → carryover budget; unidade recuperada → carried unit; unidade liberada → released unit; ordem de sacrifício → sacrifice order; dia não cumprido (total, parcial) → missed day (`full`, `partial`); modo recuperação → recovery mode; proposta do plano → plan proposal / `plan_proposals`; nota de mudança → change note; queda de desempenho → performance drop; reabrir assunto → reopen topic; desfazer → undo; destravar → unlock.

**Fora (fica para depois):**
- Cálculo de cumprimento semanal (S-2), cobertura ponderada e projeção por esforço (S-4) e telas do painel: SPEC-013.
- Importação de prática externa e a substituição do registro provisório: SPEC-014.
- Desfazer eventos automáticos (dia perdido, edital, queda): são fatos. O usuário pode travar dias ou mudar a entrada.
- Refazer (desfazer o desfazer), histórico com mais de um nível de desfazer, edição manual de item (mover ou trocar assunto).
- Notificação por e-mail de replanejamento.

## 4. Critérios de aceite

Todos usam a **Fixture F** da SPEC-010 § 4: perfil P180, sessão 60, alvos T1 (peso 6) e T2 (peso 4), os 8 assuntos com prioridade, estado e domínio dados, 30 cartões vencendo por dia e banco de questões vazio. Parâmetros desta spec na § 5.2.1. Orçamento de atraso com P180: 20% × 7 × 180 = **252 min**. Teto de revisão: 72 min (108 na reta final).

### 4.1 Detecção, eventos e revisões
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado uma entrada, quando gero o plano duas vezes, ou uma vez a partir do histórico gravado e outra pelo caminho incremental (gerar, registrar resultado, gerar), então o plano final é o mesmo. O gerador não recebe o plano anterior. | unitário (propriedade) |
| CA-2 | Dia não cumprido: com última revisão em 07/12 e hoje 08/12, um dia 07/12 com todos os itens de ciclo `pending` gera `days_missed` com `{ date: '2026-12-07', kind: 'full' }`. Com 1 de 3 itens feitos, gera `kind: 'partial'`. Dia de folga ou dia sem itens de ciclo nunca é "não cumprido". Item `skipped` conta como não cumprido, com motivo "pulado". | unitário |
| CA-3 | Disponibilidade: mudança em minutos por dia, sessão típica ou folgas que tocam o horizonte gera `availability_changed` com antes e depois por dia da semana. Uma folga fora do horizonte não gera evento. | unitário |
| CA-4 | Pesos: T1 de 6 para 10 gera `weights_changed` com a mudança e as fatias novas (714 e 286). T2 de 4 para 0 gera também `target_deactivated`. Todos os pesos chegando a 0 geram `plan_suspended`: os itens pendentes dos dias não travados são apagados, os dias travados ficam, e a interface mostra o estado "sem plano" com as revisões vencidas visíveis. O primeiro peso > 0 depois disso gera `plan_enabled` e um plano completo. | unitário · integração |
| CA-5 | Edital: T1 passando a `noticePublished` no catálogo gera `notice_published` com data, banca e mudanças de incidência. Marcar inscrição gera `enrollment_changed` e, se o peso de T1 for < [10], uma proposta aberta `notice_weight_increase` (peso proposto 10, fatia resultante). Uma proposta recusada não volta para o mesmo alvo e edital. Data ou programa retificados num edital já publicado geram `catalog_changed`. | unitário · integração |
| CA-6 | Queda de desempenho (S-1), em assunto coberto, com λ = 1/2 e aritmética exata: (a) janela anterior 16/20 (80%) e últimas 20, todas internas, com 13 firmes (65%): a queda é de 15 pontos → **reabre**. (b) Últimas 20 com 11 firmes (55%) e só 35 unidades no total (sem janela anterior completa): fica abaixo de 60% → **reabre**. (c) De 80% para 66%, queda de 14, ≥ 60% → não reabre. (d) O caso (a) com só 9 respostas internas nas últimas 20 → não reabre, qualquer que seja a taxa. Ao reabrir, a próxima ação segue a faixa do lote mais recente (SPEC-010 § 5.2.2). O assunto pode voltar a ficar coberto pela regra normal. | unitário |
| CA-7 | Troca de cargo: T1 trocado de Analista para Técnico do mesmo concurso gera `position_changed`. Assuntos que saem de todos os programas (incidência 0 em todos os alvos ativos) somem do ciclo. A situação de coberto e os cartões continuam. As revisões deles continuam na fila, sem teto pela prova desse cargo. | unitário |
| CA-8 | Vários eventos na mesma leitura (dia perdido + edital + queda) geram **uma** revisão, com gatilho principal pela precedência da § 5.2.2 (`notice_published`) e todas as notas em `notes`. | unitário |
| CA-9 | Cada replanejamento grava `plan_revisions` com `trigger`, `notes`, `diff`, `carryover` e `input_change` (quando a mudança é do usuário). Revisões de rotina (`daily_roll` sem evento, `result_recorded` sem queda, `inputs_changed`) não geram aviso na interface. | integração |

### 4.2 Orçamento de atraso e ordem de sacrifício
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-10 | Orçamento = `floor(20 × Σ capacidade dos próximos 7 dias / 100)`, sem contar dias travados. P180 sem travas → 252. Com 2 desses dias travados → `floor(0,2 × 900)` = 180. Com um dia de prova (capacidade 0) entre os 7 → `floor(0,2 × 1080)` = 216. | unitário |
| CA-11 | Recuperáveis: só itens não cumpridos dos últimos [7] dias **cuja ação ainda é a próxima ação do assunto**, um por assunto, com minutos = `min(minutos não cumpridos do assunto, minutos da ação atual)`. Item projetado que dependia de algo não feito (o lote de Redes que viria depois da teoria não feita) é **invalidado**, não recuperado. | unitário |
| CA-12 | Seleção: os recuperáveis são ordenados pela ordem de preenchimento (classe, depois urgência; prioridade nas manutenções) e entram enquanto o acumulado cabe no orçamento. O primeiro que não cabe encerra a seleção. Os demais são **liberados**: voltam para a fila normal e aparecem numa nota. | unitário |
| CA-13 | Colocação: as unidades recuperadas vão **antes** de qualquer outra, nos primeiros dias com espaço, respeitando a sessão, o bloco mínimo e a exceção 3 (o dia passado só conta o que foi feito). Teoria dirigida só entra no mesmo dia do lote dela. O que não cabe nesse dia é sacrificado e entra na nota. Uma recuperada que não cabe em 7 dias é liberada. | unitário |
| CA-14 | **Dia parcial.** Em 07/12 da fixture, o usuário fez as revisões e Redes, mas não Engenharia de software (60) nem as 10 questões de Segurança de infraestrutura (30). Em 08/12: recuperáveis 90 ≤ 252, ambos recuperados. Itens de 08/12: revisões 30; `eng_software` teoria dirigida 30 + 10 questões 30; `seg_infra` 10 questões (30); `portugues` abertura 20 (60). Saem de 08/12 (vão para depois): aberturas de `governanca_ti` e `sist_operacionais`. | unitário |
| CA-15 | `SACRIFICE_ORDER = [6, 5, 4, 3, 2, 1]`. No diff, as unidades removidas do horizonte aparecem agrupadas nessa ordem, por urgência crescente dentro do grupo. `sacrificeOrderForTopics` (usada pela SPEC-013 S-4) devolve os assuntos não cobertos na mesma ordem: abertura de não aberto primeiro, por urgência crescente; depois em andamento, por classe da ação e urgência crescente. | unitário |
| CA-16 | **Revisão nunca é sacrificada** (propriedade sobre 200 sequências de eventos geradas com semente fixa): em todo dia de todo plano, `reviewMinutes = min(vencidos × 1, teto)`; nenhum diff lista item de revisão como removido; `overdueReviews` > 0 sempre aparece na visão do dia; com plano suspenso, a contagem de vencidos continua na tela. | unitário (propriedade) · componente |

### 4.3 Fila de revisão e modo recuperação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-17 | S-3, com a semântica da SPEC-013 CA-19 e CA-20. A fotografia do dia é o `due_cards` do item de revisão gerado **no próprio dia** (a `plan_revisions.plan_date` do item é igual à data dele). Três dias seguidos com fotografia acima do teto (estritamente maior) → proposta `recovery_mode`. Igual ao teto não conta. Acima, acima, abaixo, acima não dispara. Um dia sem fotografia (sem visita, ou de capacidade 0) interrompe a sequência. | unitário |
| CA-18 | Modo recuperação aceito em D: de D a D+6, teto [60%] e nenhuma unidade da classe 5. Ele termina antes no primeiro dia em que os vencidos cabem no teto normal (o fim grava `recovery_mode` com `ended`), ou quando o usuário encerra. Ele não é proposto na reta final, onde o teto já é 60% e não há abertura. Uma proposta recusada volta só depois de [7] dias, se a condição ainda valer. | unitário · integração |

### 4.4 Travar e desfazer
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-19 | Dia travado nunca muda por evento. Com 08/12 travado e a disponibilidade caindo de 180 para 90, 08/12 continua com os itens do R1 (`portugues` 60, `governanca_ti` 60, `sist_operacionais` 30, revisões 30), e o cartão diz "Dia travado: mantido como estava (180 min planejados; sua disponibilidade agora é 90 min)". As atrasadas desse dia são recalculadas ao vivo. | unitário · componente |
| CA-20 | Travar é permitido de hoje a hoje+13 e não gera revisão, porque nada muda. Uma data fora disso é recusada com mensagem. Destravar gera `day_unlocked` só se o dia mudar na nova geração. Travar mais de [7] dias do horizonte mostra o aviso "Com muitos dias travados, o plano tem pouco espaço para se ajustar". | unitário · integração · componente |
| CA-21 | Desfazer a última revisão de mudança feita pelo usuário (`weights_changed`, `availability_changed`, `position_changed` e `recovery_mode` com `started`, de qualquer origem: Configurações ou proposta) regrava os valores "antes" de `input_change` pelo módulo dono e grava `undo` com `undo_of_revision_id`. Sem outra mudança de entrada no meio, os itens dos dias não travados ficam **iguais** aos da revisão anterior à desfeita. | unitário · integração |
| CA-22 | Desfazer não é oferecido: para eventos automáticos (`days_missed`, `notice_published`, `enrollment_changed`, `catalog_changed`, `performance_drop`); quando existe revisão não rotineira mais nova que a candidata; para uma revisão `undo`; quando os campos de `input_change` já não têm o valor "depois" (o usuário mudou de novo). A ação devolve um erro tipado com mensagem em português. | unitário |

### 4.5 Cenários obrigatórios (domínio)

Cada cenário é um teste de `replan` (§ 5.2.7) com entrada, saída e notas conferidas.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-23 | **Semana perdida.** Ver § 4.5.1. | unitário |
| CA-24 | **Dois dias perdidos a 5 dias da prova.** Ver § 4.5.2. | unitário |
| CA-25 | **Edital publicado com 60 dias até a prova.** Ver § 4.5.3. | unitário |
| CA-26 | **Disponibilidade reduzida pela metade.** Ver § 4.5.4. | unitário |

#### 4.5.1 Cenário 1: semana perdida
**Entrada.**
- Fixture F; hoje **2026-12-14 (segunda)**.
- Nada foi feito de 07 a 13/12, e o usuário não abriu o app nesses dias.
- Não cumprido por assunto (itens pendentes do R1, em minutos): `redes` 90, `eng_software` 90, `seg_infra` 60, `portugues` 90, `governanca_ti` 90, `sist_operacionais` 60, `banco_dados` 60.
- Fila: 240 cartões vencidos hoje (30 por dia de 07 a 14/12); 30 novos por dia na projeção.
- Sem travas e sem modo recuperação.

**Cálculo.**
- Orçamento: 252.
- Recuperáveis, na ordem de preenchimento (ação atual, minutos):

| # | Assunto | Classe | Ação | Minutos | Acumulado |
|---|---|---|---|---|---|
| 1 | `redes` | 1 | teoria completa + 10 | 60 | 60 |
| 2 | `eng_software` | 2 | lote de 10 | 30 | 90 |
| 3 | `eng_software` | 3 | teoria dirigida | 30 | 120 |
| 4 | `banco_dados` | 4 | manutenção, vencida desde 10/12 | 30 | 150 |
| 5 | `seg_infra` | 5 | abertura | 60 | 210 |
| 6 | `portugues` | 5 | abertura | 60 | 270 > 252, para |

Recuperados: 210 min. **Liberados:** aberturas de `portugues`, `governanca_ti` e `sist_operacionais` (180 min). As unidades de Redes e Engenharia de software projetadas para 09/12 no R1 estão invalidadas.

**Saída.**
- **14/12:** revisões 72 (teto), **atrasadas: 168**; ciclo 108: `redes` teoria 30 + 10 questões (30) → sobra 48; `eng_software` 10 questões (30) → 18; teoria dirigida de **1** subtópico, Requisitos (10) → 8; tempo livre 8. UML e Padrões (20 min de teoria dirigida) são **sacrificados**: não cabem no dia do lote.
- **15/12:** revisões 72 (vencidos 198), atrasadas 126; exceção 3 tira `redes` e `eng_software`; `banco_dados` manutenção 30; `seg_infra` abertura 20 (60); a sobra de 18 vai para a fila normal: `portugues` abertura com 6 questões (18).
- **Mantido:** todas as revisões (240 contadas, 72 cabem hoje); nada travado.
- **Modo recuperação:** não é proposto hoje. De 07 a 13/12 não há fotografia, e 14/12 é o 1º dia acima do teto. Se o usuário fizer as 72 revisões por dia, 15/12 (198) e 16/12 (156) completam 3 dias, e a proposta aparece em **16/12**.
- **Notas (frases do componente):** "Você ficou 7 dias sem estudar (7 a 13/12). Recuperamos 190 min do que ficou para trás nos próximos 2 dias, dentro do limite de 252 min (20% do seu tempo na semana): hoje, Redes (teoria e 10 questões) e Engenharia de software (teoria de Requisitos e 10 questões); amanhã, manutenção de Banco de dados e abertura de Segurança de infraestrutura." / "Não couberam e voltaram para a fila: aberturas de Língua Portuguesa, Governança de TI e Sistemas operacionais; teoria de UML e Padrões em Engenharia de software." / "Revisões: 240 vencidas; 72 cabem hoje (40% do dia); atrasadas: 168. Elas continuam na fila e voltam amanhã."

#### 4.5.2 Cenário 2: dois dias perdidos a 5 dias da prova
**Entrada.**
- Fixture F com T1 publicado e inscrito, prova em **2027-02-05 (sexta)**, peso 6 (fatia 600 → reta final desde 08/01); T2 sem data. Hoje **2027-01-31 (domingo)**.
- Não cumpridos, sem visita nesses dias:
  - 29/01: `seg_infra` lote (30, cl. 2), `banco_dados` manutenção (30, cl. 4), `legislacao_tribunal` teoria completa + 10 (60, cl. 1);
  - 30/01: `portugues` lote (30, cl. 2), `eng_software` manutenção (30, cl. 4), `redes` manutenção (30, cl. 4), `governanca_ti` lote (30, cl. 2).
- Domínio de hoje: `legislacao_tribunal` 0,30, `seg_infra` 0,60, `portugues` 0,50, `governanca_ti` 0,60. Urgências: 0,42, 0,24, 0,25 e 0,16.
- Fila: 160 vencidos hoje; 30 novos por dia.

**Cálculo.**
- Capacidade de 31/01 a 06/02: 5 × 180 + 0 (05/02, dia de prova) + 180 = 1.080 → orçamento **216**.
- Seleção, na ordem:
  - `legislacao_tribunal` 60 → acumulado 60;
  - `portugues` 30 → 90;
  - `seg_infra` 30 → 120;
  - `governanca_ti` 30 → 150;
  - `banco_dados` 30 → 180;
  - `eng_software` 30 → 210;
  - `redes` 30 → 240 > 216, para.
- Recuperados: 210. **Liberada:** manutenção de Redes (30).

**Saída.**
- **31/01:** teto de reta final 108; revisões 108, **atrasadas: 52**; ciclo 72: `legislacao_tribunal` teoria 30 + 10 questões (30) → 12, tempo livre 12.
- **01/02:** vencidos 82 → revisões 82; ciclo 98; exceção 3 tira `legislacao_tribunal`; `portugues` 30, `seg_infra` 30, `governanca_ti` 30; tempo livre 8.
- **02/02:** revisões 30; `banco_dados` e `eng_software` manutenção (30 + 30); o resto é o preenchimento normal da reta final (sem classe 5, enchimento por prioridade com os assuntos de T1 primeiro).
- **05/02:** dia de prova (SPEC-010 P-1). A partir de **06/02**, T1 sai da prioridade, a fatia de T2 é 1000, e `seg_infra` e `legislacao_tribunal` deixam o ciclo. As revisões deles continuam na fila.
- **Teto do FSRS:** cartões de `legislacao_tribunal` e `seg_infra` (só T1) avaliados em 31/01 → `maximum_interval` 5. `banco_dados` (T1 e T2 sem data) → sem teto.
- **Modo recuperação:** não é proposto, porque é reta final.
- **Notas:** "Faltam 5 dias para a prova do TRT-3 (sexta, 5/2). Você não estudou na sexta nem no sábado. Recuperamos 210 min até terça: hoje, Legislação do tribunal (teoria e 10 questões); segunda, 10 questões de Língua Portuguesa, Segurança de infraestrutura e Governança de TI; terça, manutenção de Banco de dados e Engenharia de software." / "A manutenção de Redes não coube e voltou para a fila." / "Na reta final as revisões podem ocupar até 60% do dia: hoje 108 min; atrasadas: 52."

#### 4.5.3 Cenário 3: edital publicado com 60 dias até a prova
**Entrada.**
- Fixture F; hoje **2026-12-07**, antes de qualquer resultado.
- O catálogo (SPEC-008) publica T1: edital publicado, prova **2027-02-05**, banca definida, incidências do edital próprio com duas mudanças: `seg_infra` de 1 para 0,5 e `governanca_ti` de 0 para 1.
- No mesmo dia, o usuário marca a inscrição (SPEC-009) e depois confirma a proposta de peso.

**Saída, em três revisões.**

| Revisão | Gatilho | Prioridades que mudam | Efeito no plano |
|---|---|---|---|
| R2 | `notice_published` (fatos) | Pesos 6/4: `governanca_ti` 0,4 → **1,000**; `seg_infra` 0,6 → **0,300** | 07/12: a abertura de 10 questões vai para `governanca_ti` no lugar de `seg_infra`. Teto do FSRS de 60 dias para os assuntos só de T1. Reta final de 22/01 a 04/02. 05/02 vira dia de prova |
| R3 | `enrollment_changed` | `legislacao_tribunal` passa a elegível (0,600) | Proposta aberta: "Subir o peso de 6 para 10". 07/12 não muda (`governanca_ti` continua primeiro na classe 5) |
| R4 | `weights_changed` (origem: proposta) | Fatias 714/286: `banco_dados` 1,000; `governanca_ti` 1,000; `eng_software` 0,857; `legislacao_tribunal` 0,714; `redes` 0,643; `portugues` 0,500; `seg_infra` 0,357; `sist_operacionais` 0,357 | 07/12 igual ao R3. **08/12:** antes, `portugues` 60 + `governanca_ti` 60 + `sist_operacionais` 30; agora, `legislacao_tribunal` 60 + `portugues` 60 + `seg_infra` 30 (empate em 0,357 com `sist_operacionais`, resolvido por `sort_order`) |

- **Mantido:** revisões; classes 1 a 3 de hoje (`redes`, `eng_software`).
- **Desfazer:** só R4 (o peso volta a 6). R2 e R3 não, porque são fatos ou inscrição, que o usuário edita nas Configurações.
- **Notas:** "O edital do TRT-3 foi publicado: prova em 5/2/2027, daqui a 60 dias. O plano passou a usar o programa do edital novo: Governança de TI subiu de prioridade e Segurança de infraestrutura caiu. Nenhuma revisão será marcada para depois da prova." / "Você marcou a inscrição no TRT-3. Legislação do tribunal entrou no plano. Quer subir o peso do TRT-3 de 6 para 10? Com 10, ele passa a ter 71,4% do seu plano. [Subir para 10] [Manter 6]" / "Peso do TRT-3: 6 → 10. Amanhã: aberturas de Legislação do tribunal e Língua Portuguesa e 10 questões de Segurança de infraestrutura, no lugar de Governança de TI (que veio para hoje) e Sistemas operacionais. [Desfazer]"

#### 4.5.4 Cenário 4: disponibilidade reduzida pela metade
**Entrada.**
- Fixture F; hoje **2026-12-07**, antes de qualquer resultado.
- O usuário muda todos os dias de 180 para **90 min**.
- Revisões projetadas: 30 por dia. Teto novo: `floor(0,4 × 90)` = 36.

**Saída** (R1 → R2, dias 07 a 10/12, minutos de ciclo):

| Dia | Antes (R1, ciclo 150) | Depois (R2, ciclo 60) |
|---|---|---|
| 07/12 | `redes` teoria + 10 (60); `eng_software` teoria dirigida + 10 (60); `seg_infra` abertura 10 q (30) | `redes` teoria + 10 (60) |
| 08/12 | `portugues` abertura (60); `governanca_ti` abertura (60); `sist_operacionais` abertura 10 q (30) | `eng_software` teoria dirigida + 10 (60) |
| 09/12 | `seg_infra` 10 q (30); `redes` lote (30); manutenção antecipada de `banco_dados` (30) e `eng_software` (30); livre 30 | `redes` lote (30); `seg_infra` abertura 10 q (30) |
| 10/12 | `portugues` lote (30); `governanca_ti` lote (30); `sist_operacionais` 10 q (30); livre 60 | `banco_dados` manutenção (30); `portugues` abertura 10 q (30) |

- **Ciclo nos 4 dias:** 510 → 240 min.
- **Mantido:** revisões (30 min por dia; teto 36); classes 1, 2 e 3 dos assuntos em andamento, que mudam de dia; a manutenção vencida de `banco_dados` (classe 4).
- **Sacrificado, na ordem de sacrifício:**
  - classe 6, as manutenções antecipadas;
  - classe 5, de menor urgência: aberturas de `sist_operacionais` (0,30) e `governanca_ti` (0,40);
  - os lotes que dependiam delas.
- **Desacelerado:** `seg_infra` e `portugues` abrem com 10 questões por vez.
- **Variante da fila:** com 45 vencidos por dia em vez de 30, os dias 07/12 (45), 08/12 (54) e 09/12 (63) ficam acima de 36. A proposta de modo recuperação aparece em **09/12**, se houver visita nos 3 dias. Aceita em 09/12: teto `floor(0,6 × 90)` = 54, revisões 54, atrasadas 9, sem classe 5 (sai a abertura de `seg_infra`), ciclo 36: `redes` lote (30), livre 6.
- **Variante da trava:** CA-19.
- **Desfazer:** volta para 180 min. Os itens de 07 a 20/12 ficam iguais aos do R1 (CA-21).
- **Notas:** "Sua disponibilidade passou de 180 para 90 minutos por dia a partir de hoje (7/12). As revisões continuam iguais: 30 min por dia." / "Hoje fica só Redes (teoria e 10 questões). Engenharia de software passou para amanhã." / "Para caber, saíram primeiro as manutenções antecipadas e as aberturas de Governança de TI e Sistemas operacionais. Segurança de infraestrutura e Língua Portuguesa vão abrir com 10 questões por vez." / "[Desfazer]"

### 4.6 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-27 | `plan_trigger` tem os valores novos da § 5.3. `plan_revisions` tem `undo_of_revision_id` (FK para a própria tabela, `on delete set null`), `input_change`, `notes`, `carryover` e `seen_at`. Inserir `notes` que não seja array falha. | pgTAP |
| CA-28 | `plan_proposals` tem RLS de dono, isolamento entre A e B, nenhum acesso para `anon` e FK para `auth.users` com cascata. No máximo uma proposta `open` por (usuário, tipo, assunto da proposta), por índice único parcial. | pgTAP |
| CA-29 | `day_locks`: o usuário A trava e destrava os próprios dias e não grava nem apaga os de B. Um dia travado não é apagado por `replace_plan_horizon` (SPEC-010 CA-45). | pgTAP |

### 4.7 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-30 | Depois de uma revisão não rotineira ainda não vista, `/plan` mostra no topo `Notice kind="info"` "O plano mudou", com até 3 frases, "Ver o que mudou" (link para `/plan/changes#<id>`), "Desfazer" (quando permitido) e o botão de fechar, que grava `seen_at`. Uma revisão de rotina não mostra aviso. | componente · E2E |
| CA-31 | `/plan/changes` mostra a linha do tempo das últimas 30 revisões não rotineiras. Cada uma tem data e hora, título pelo gatilho ("Você ficou dias sem estudar", "Disponibilidade mudou", "Pesos mudaram", "Edital publicado", "Assunto voltou para estudo", "Cargo mudou", "Modo recuperação", "Desfeito"), as frases e um detalhe recolhível por dia (antes → depois em minutos; o que entrou, saiu e mudou de dia). "Desfazer" aparece só na revisão permitida. | componente · E2E |
| CA-32 | As frases dos 4 cenários (§ 4.5) são renderizadas exatamente a partir das `ChangeNote` do domínio, com datas curtas ("terça, 8/12"), nomes dos assuntos do catálogo e números sem casas decimais desnecessárias. | componente |
| CA-33 | Propostas: `Notice` com a frase e dois botões ("Subir para 10" / "Manter 6"; "Ativar modo recuperação" / "Agora não"). Aceitar grava a mudança pelo módulo dono e gera a revisão. Recusar grava `dismissed`. Os dois funcionam sem JavaScript. | componente · integração · E2E |
| CA-34 | Cartão de dia: botão "Travar dia" com `aria-pressed`, ícone de cadeado **e** texto ("Travado"); o dia travado mostra a etiqueta "Travado". | componente · E2E |
| CA-35 | Em todo cartão de dia com atrasadas > 0: "atrasadas: N" com ícone e texto, inclusive em dia travado e no estado "sem plano". | componente · E2E |
| CA-36 | Acessibilidade: axe sem violações sérias em `/plan` com aviso e em `/plan/changes`, nos dois temas; teclado com foco visível; o aviso usa `role="status"` (não rouba o foco); 360 px sem rolagem lateral; alvos de 44 px. | E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/planner/domain/replanning/params.ts` (+ teste) | Criar | `ReplanParams`, `DEFAULT_REPLAN_PARAMS` (§ 5.2.1) |
| domain | `src/modules/planner/domain/replanning/input-summary.ts` (+ teste) | Criar | `summarizeInput`, validação Zod do `input_summary` lido (o tipo fica no domínio, e o esquema em `actions/`) |
| domain | `src/modules/planner/domain/replanning/events.ts` (+ teste) | Criar | `detectEvents`, `primaryTrigger` (CA-2 a CA-8) |
| domain | `src/modules/planner/domain/replanning/carryover.ts` (+ teste) | Criar | `findMissedUnits`, `computeCarryover` (CA-10 a CA-14) |
| domain | `src/modules/planner/domain/replanning/sacrifice.ts` (+ teste) | Criar | `SACRIFICE_ORDER`, `groupRemovedBySacrifice`, `sacrificeOrderForTopics` (CA-15; SPEC-013 S-4) |
| domain | `src/modules/planner/domain/replanning/performance-drop.ts` (+ teste) | Criar | `detectPerformanceDrop` (S-1, CA-6) |
| domain | `src/modules/planner/domain/replanning/review-backlog.ts` (+ teste) | Criar | `detectReviewBacklog` (S-3, CA-17), `recoveryModeStatus` (CA-18) |
| domain | `src/modules/planner/domain/replanning/undo.ts` (+ teste) | Criar | `planUndo` (CA-21, CA-22) |
| domain | `src/modules/planner/domain/replanning/change-notes.ts` (+ teste) | Criar | `buildChangeNotes` (CA-32) |
| domain | `src/modules/planner/domain/replanning/replan.ts` (+ teste, + `scenarios.test.ts`, + `replan.property.test.ts`) | Criar | `replan`: compõe tudo; os 4 cenários (CA-23 a CA-26); propriedades (CA-1, CA-16) |
| domain | `src/modules/planner/domain/reverse-method.ts`, `generate-plan.ts`, `types.ts` (SPEC-010) | Alterar | `deriveTopicStage` ganha a transição coberto → reaberto (S-1); `PlannerInput` ganha `carried` (unidades recuperadas, colocadas primeiro) e passa a usar `reviewCapOverride` com classe 5 suspensa no modo recuperação |
| domain | `src/modules/planner/domain/index.ts` | Alterar | Exporta `detectPerformanceDrop`, `detectReviewBacklog`, `sacrificeOrderForTopics`, `SACRIFICE_ORDER` e tipos (consumidos pela SPEC-013) |
| data | `src/modules/planner/data/planner-repository.ts` (+ `.int.test.ts`) | Alterar | Lê a última revisão completa, as fotografias (itens de revisão do próprio dia), as propostas e as travas; grava propostas, travas e `seen_at` |
| actions | `src/modules/planner/actions/ensure-plan.ts` | Alterar | Usa `replan` no lugar da escolha simples de gatilho da SPEC-010 |
| actions | `lock-day.ts`, `unlock-day.ts`, `undo-last-replan.ts`, `resolve-proposal.ts`, `end-recovery-mode.ts`, `mark-changes-seen.ts` (+ `.int.test.ts`), `replan-schemas.ts` (+ teste) | Criar | `'use server'` com Zod. Desfazer e aceitar proposta gravam pelo `index.ts` do módulo dono (alvos e perfil da SPEC-009) |
| components | `ChangeNotice.tsx`, `ChangeTimeline.tsx`, `ChangeNoteText.tsx`, `ProposalNotice.tsx`, `DayLockToggle.tsx`, `OverdueCount.tsx` (+ testes); `DayCard.tsx`, `PlanDayView.tsx` (SPEC-010) | Criar/Alterar | § 5.4 |
| app | `src/app/(app)/plan/changes/page.tsx` | Criar | Linha do tempo; `metadata` "O que mudou no plano" |
| design | `design/components.css`, doc 05 | Alterar | `gb-change-timeline`, `gb-lock-toggle`, `gb-overdue` (antes do código) |
| banco | `supabase/migrations/<timestamp>_replanning.sql`; `database.types.ts` | Criar/Regenerar | § 5.3 |
| testes | `supabase/tests/replanning.test.sql`; `rls.test.sql` e teste de catálogo | Criar/Alterar | CA-27 a CA-29 |
| testes | `tests/factories/planner.ts` (SPEC-010) | Alterar | Históricos dos 4 cenários |
| testes | `tests/e2e/journey-10-replanning.spec.ts` (+ `PlanPage.ts`) | Criar | Dia perdido → aviso → detalhes → travar → reduzir disponibilidade → desfazer → proposta de edital (catálogo alterado por fábrica) |
| docs | docs 03, 04, 05, 07, 08, `CHANGELOG.md` | Alterar | § 3 |

### 5.2 Contratos

#### 5.2.1 Parâmetros
```ts
export type ReplanParams = {
  carryoverBudgetPercent: number;     // [20]
  carryoverWindowDays: number;        // [7]
  dropRecentUnits: number;            // [20]
  dropPoints: number;                 // [15]  percentage points versus the previous 20 units
  dropFloorPercent: number;           // [60]
  dropMinInternal: number;            // [10]  internal answers in the recent window (relatório TEC § 8)
  backlogConsecutiveDays: number;     // [3]   SPEC-013 S-3
  recoveryCapPercent: number;         // [60]
  recoveryMaxDays: number;            // [7]
  recoveryReproposeDays: number;      // [7]
  noticeProposalWeight: number;       // [10]
  lockWarningDays: number;            // [7]
  timelineLimit: number;              // [30]
};
export const DEFAULT_REPLAN_PARAMS: ReplanParams;
```

#### 5.2.2 Eventos
```ts
export type MissedDay = { date: LocalDate; kind: 'full' | 'partial'; skippedItemIds: ReadonlyArray<string> };

export type ReplanEvent =
  | { kind: 'days_missed'; days: ReadonlyArray<MissedDay> }
  | { kind: 'availability_changed'; before: AvailabilitySummary; after: AvailabilitySummary; origin: InputOrigin }
  | { kind: 'weights_changed'; changes: ReadonlyArray<{ targetId: string; before: number; after: number }>;
      sharesAfter: ReadonlyArray<{ targetId: string; permille: number }>; origin: InputOrigin;
      flags: ReadonlyArray<'target_activated' | 'target_deactivated' | 'plan_enabled' | 'plan_suspended'> }
  | { kind: 'notice_published'; targetId: string; examDate: LocalDate | null; boardChanged: boolean;
      incidenceChanges: ReadonlyArray<{ topicId: string; before: number; after: number }> }
  | { kind: 'enrollment_changed'; targetId: string; enrolled: boolean }
  | { kind: 'catalog_changed'; targetId: string; examDate?: { before: LocalDate | null; after: LocalDate | null };
      incidenceChanges: ReadonlyArray<{ topicId: string; before: number; after: number }> }
  | { kind: 'performance_drop'; drop: PerformanceDrop }
  | { kind: 'position_changed'; removedTargetIds: ReadonlyArray<string>; addedTargetIds: ReadonlyArray<string>;
      topicsLeavingProgram: ReadonlyArray<string> }
  | { kind: 'recovery_mode'; action: 'started' | 'ended'; until: LocalDate; reason?: 'queue_fits' | 'max_days' | 'user' }
  | { kind: 'undo'; undoneRevisionId: string }
  | { kind: 'day_unlocked'; date: LocalDate };

export type InputOrigin = 'settings' | 'proposal' | 'undo';

export type PlanInputSummary = {
  planDate: LocalDate;
  dailyMinutes: Readonly<Record<Weekday, number>>; sessionMinutes: number;
  unavailableDatesInHorizon: ReadonlyArray<LocalDate>;
  targets: ReadonlyArray<{ id: string; positionId: string; examId: string; weight: number; enrolled: boolean;
    noticePublished: boolean; examDate: LocalDate | null; boardId: string | null;
    incidences: Readonly<Record<string, number>> }>;
  coveredTopicIds: ReadonlyArray<string>;
  reviewCapOverride: { percent: number; until: LocalDate } | null;
  lockedDates: ReadonlyArray<LocalDate>;
};

export function summarizeInput(input: PlannerInput): PlanInputSummary;
export function detectEvents(
  previous: PlanInputSummary | null, current: PlanInputSummary,
  history: ReadonlyArray<PastScheduleItem>, drops: ReadonlyArray<PerformanceDrop>,
  pendingUndoOf: string | null, today: LocalDate, params: ReplanParams,
): ReadonlyArray<ReplanEvent>;

/** Precedence: undo > position_changed > weights_changed > availability_changed > notice_published >
 *  enrollment_changed > catalog_changed > performance_drop > days_missed > recovery_mode > day_unlocked;
 *  no event → daily_roll (new day) | result_recorded | inputs_changed. */
export function primaryTrigger(events: ReadonlyArray<ReplanEvent>, fallback: 'daily_roll' | 'result_recorded' | 'inputs_changed'): PlanTrigger;
```

O resumo guarda as incidências de cada alvo. Para 38 assuntos × poucos alvos, isso cabe em poucos KB e permite dizer **quais** assuntos mudaram de incidência num edital. Uma impressão digital só diria que algo mudou.

#### 5.2.3 Orçamento de atraso
```ts
export type MissedUnit = { topicId: string; rule: PlanRule; unitClass: UnitClass; date: LocalDate; minutes: number; skipped: boolean };
export type CarriedUnit = { topicId: string; unitClass: UnitClass; minutes: number; action: TopicAction; urgency: number; priority: number };

export type Carryover = {
  budgetMinutes: number;
  selected: ReadonlyArray<CarriedUnit>;     // placed first by generatePlan (input.carried)
  released: ReadonlyArray<CarriedUnit>;     // back to the normal queue
  invalidated: ReadonlyArray<MissedUnit>;   // depended on something not done
};

export function findMissedUnits(history: ReadonlyArray<PastScheduleItem>, today: LocalDate, params: ReplanParams): ReadonlyArray<MissedUnit>;
export function computeCarryover(
  missed: ReadonlyArray<MissedUnit>, currentCandidates: ReadonlyArray<Candidate>,
  capacityNext7Days: ReadonlyArray<{ date: LocalDate; minutes: number; locked: boolean }>, params: ReplanParams,
): Carryover;
```

Regras:
1. Orçamento: `floor(20 × Σ capacidade dos dias não travados de today..today+6 / 100)`.
2. Recuperáveis: CA-11.
3. Seleção: prefixo na ordem de preenchimento (CA-12).
4. Colocação: dentro de `generatePlan`, antes dos candidatos normais (CA-13). O que a colocação descarta (teoria dirigida fora do dia do lote, unidade sem espaço em 7 dias) volta em `PlanDay` como `sacrificed` e entra nas notas.

O orçamento é recalculado a cada geração e só pode selecionar uma ação por assunto. Por isso o total recuperado nunca passa de 20% da semana seguinte, por mais dias que se percam. Uma unidade recuperada que é perdida de novo volta a concorrer no dia seguinte pela mesma regra, sem acumular.

#### 5.2.4 Ordem de sacrifício
```ts
/** Inverse of the SPEC-010 fill order: what is filled last is dropped first. Reviews have no class and are never dropped. */
export const SACRIFICE_ORDER: ReadonlyArray<UnitClass> = [6, 5, 4, 3, 2, 1];
export function groupRemovedBySacrifice(diff: PlanDiff, units: ReadonlyMap<string, UnitClass>): ReadonlyArray<{ unitClass: UnitClass; units: ReadonlyArray<UnitRef> }>;
/** For SPEC-013 S-4: uncovered topics in the order they would leave the plan. */
export function sacrificeOrderForTopics(topics: ReadonlyArray<{ topicId: string; stage: TopicStage; urgency: number; sortOrder: number }>): ReadonlyArray<string>;
```

| Ordem | Classe (SPEC-010) | O que sai | Desempate |
|---|---|---|---|
| 1º | 6 | Manutenção antecipada (enchimento) | Prioridade crescente |
| 2º | 5 | Abertura de assunto não aberto | Urgência crescente |
| 3º | 4 | Manutenção vencida de assunto coberto | Prioridade crescente |
| 4º | 3 | Teoria dirigida (taxa de erro entre 20% e 40%, abaixo do limite da teoria completa) | Urgência crescente |
| 5º | 2 | Lote de continuação e abertura em andamento | Urgência crescente |
| 6º | 1 | Teoria completa + lote (taxa ≥ 40%) | Urgência crescente |
| nunca | — | Revisões vencidas até o teto | — |

A manutenção antecipada vem antes da abertura porque só existe como enchimento de tempo livre. A abertura vem antes da manutenção vencida porque um assunto já coberto que fica sem revisão perde o que foi conquistado. Um assunto não aberto não perde nada ao esperar.

#### 5.2.5 Fila de revisão e modo recuperação
```ts
export type QueueSnapshot = { date: LocalDate; dueCards: number; capMinutes: number };  // same shape as SPEC-013
export function detectReviewBacklog(
  snapshots: ReadonlyArray<QueueSnapshot>, today: LocalDate, minutesPerReviewCard: number, params: ReplanParams,
): { fire: false } | { fire: true; days: ReadonlyArray<LocalDate> };

export type RecoveryMode = { acceptedOn: LocalDate; until: LocalDate };      // until = acceptedOn + recoveryMaxDays − 1
export function recoveryModeStatus(
  mode: RecoveryMode | null, today: LocalDate, dueCardsToday: number, normalCapMinutes: number,
  minutesPerReviewCard: number, inFinalStretch: boolean,
): { active: false; endedReason?: 'queue_fits' | 'max_days' } | { active: true; capPercent: number; suspendOpenings: true };
```

- **Fotografia:** o `schedule_items.due_cards` do item de revisão de D, gravado pela revisão cuja `plan_date` = D (SPEC-010). Não é preciso tabela nova. Isso diverge da SPEC-013, que propõe `review_queue_snapshots` (ver D-3 no relatório).
- **Proposta:** S-3 dispara → proposta `recovery_mode` aberta, salvo se há uma proposta recusada há menos de [7] dias ou se é reta final.
- **Aceite:** `plan_proposals` com `status = 'accepted'` e `valid_until` = D+6. `PlannerInput.reviewCapOverride = { percent: 60, until }`, e o gerador suspende a classe 5 enquanto o modo estiver ativo.
- **Fim:** no primeiro dia com `vencidos × minutos por cartão ≤ teto normal`, depois de `valid_until`, ou pela ação "Encerrar". A primeira leitura depois do fim grava `recovery_mode` com `ended`.

#### 5.2.6 Queda de desempenho (S-1) e outras propostas
```ts
export type PerformanceDrop = {
  topicId: string; asOf: LocalDate;
  recentFirmPercent: number;            // rounded to 1 decimal for display; the decision uses exact rationals
  previousFirmPercent: number | null;   // null when there are not 40 units yet
  reason: 'drop' | 'below_floor';
  recentInternalAnswers: number;
};
export function detectPerformanceDrop(
  topicId: string, practice: ReadonlyArray<PracticeRecord>, asOf: LocalDate,
  plannerParams: PlannerParams, params: ReplanParams,
): PerformanceDrop | null;   // only for topics covered as of asOf
```

- Janelas: as últimas [20] unidades (W1) e as 20 anteriores (W0), com a mesma ordenação, o mesmo pro rata e o mesmo λ da cobertura (SPEC-010 CA-13).
- Exige ≥ [10] respostas **internas** em W1.
- Reabre se `firme(W1) < 60%` ou, com W0 completa, `firme(W0) − firme(W1) ≥ 15` pontos.
- A comparação é exata: λ = 1/2 vira inteiros multiplicando por 2, e a diferença em pontos vira produto cruzado.
- `deriveTopicStage` (SPEC-010) aplica a reabertura no replay. O assunto sai de `covered` e volta a `theory_pending` ou `follow_up` pela faixa do lote mais recente.

**Propostas vindas da SPEC-013** (quando ela existir): S-2 `reduce_availability`, com os minutos por dia da semana calculados por ela, vira proposta `reduce_availability`. Ao ser aceita, grava o perfil pela SPEC-009 e gera `availability_changed` com `origin: 'proposal'`, que pode ser desfeito. S-4 (cobertura insuficiente) só gera aviso, sem proposta automática. A lista "fica de fora" usa `sacrificeOrderForTopics`.

```ts
export type PlanProposal =
  | { kind: 'notice_weight_increase'; targetId: string; examId: string; from: number; to: number; shareAfterPermille: number }
  | { kind: 'recovery_mode'; days: ReadonlyArray<LocalDate>; capPercent: number; maxDays: number }
  | { kind: 'reduce_availability'; minutesByWeekday: Readonly<Record<Weekday, number>> };   // SPEC-013 S-2
```

#### 5.2.7 Composição, notas e desfazer
```ts
export type ReplanResult = {
  plan: PlanResult;                     // SPEC-010
  trigger: PlanTrigger;
  events: ReadonlyArray<ReplanEvent>;
  carryover: Carryover;
  diff: PlanDiff;
  notes: ReadonlyArray<ChangeNote>;
  proposalsToOpen: ReadonlyArray<PlanProposal>;
  inputChange: InputChange | null;      // only for user-made changes
  routine: boolean;                     // true → no notice in the UI
};
export function replan(args: {
  input: PlannerInput; previous: { summary: PlanInputSummary; days: ReadonlyArray<PlanDay>; planDate: LocalDate } | null;
  history: ReadonlyArray<PastScheduleItem>; snapshots: ReadonlyArray<QueueSnapshot>;
  proposals: ReadonlyArray<StoredProposal>; recoveryMode: RecoveryMode | null;
  fallback: 'daily_roll' | 'result_recorded' | 'inputs_changed'; pendingUndoOf: string | null;
  replanParams: ReplanParams;
}): ReplanResult;

export type ChangeNote =
  | { kind: 'missed_days'; from: LocalDate; to: LocalDate; count: number }
  | { kind: 'carried'; minutes: number; budget: number; byDate: ReadonlyArray<{ date: LocalDate; units: ReadonlyArray<UnitRef> }> }
  | { kind: 'released'; units: ReadonlyArray<UnitRef> }
  | { kind: 'sacrificed'; groups: ReadonlyArray<{ unitClass: UnitClass; units: ReadonlyArray<UnitRef> }> }
  | { kind: 'reviews'; due: number; fitToday: number; capPercent: number; overdue: number }
  | { kind: 'availability'; before: AvailabilitySummary; after: AvailabilitySummary; from: LocalDate }
  | { kind: 'weights'; changes: ReadonlyArray<{ targetId: string; before: number; after: number }> }
  | { kind: 'notice'; targetId: string; examDate: LocalDate | null; daysUntil: number | null; risen: ReadonlyArray<string>; fallen: ReadonlyArray<string> }
  | { kind: 'topic_reopened'; drop: PerformanceDrop; next: TopicAction; date: LocalDate | null }
  | { kind: 'final_stretch'; targetId: string; daysUntil: number }
  | { kind: 'locked_kept'; date: LocalDate; plannedMinutes: number; capacityNow: number }
  | { kind: 'plan_suspended' } | { kind: 'plan_enabled' };
export function buildChangeNotes(result: Omit<ReplanResult, 'notes' | 'routine'>): ReadonlyArray<ChangeNote>;

export type InputChange =
  | { kind: 'weights'; before: ReadonlyArray<{ targetId: string; weight: number }>; after: ReadonlyArray<{ targetId: string; weight: number }> }
  | { kind: 'availability'; before: AvailabilityInput; after: AvailabilityInput }
  | { kind: 'targets'; before: ReadonlyArray<TargetInput>; after: ReadonlyArray<TargetInput> }
  | { kind: 'recovery_mode'; proposalId: string };
export type UndoError =
  | { kind: 'nothing_to_undo' } | { kind: 'automatic_event' } | { kind: 'superseded' }
  | { kind: 'already_undo' } | { kind: 'inputs_changed_since' };
export function planUndo(
  revisions: ReadonlyArray<{ id: string; trigger: PlanTrigger; routine: boolean; inputChange: InputChange | null; createdAt: string }>,
  current: PlanInputSummary,
): { ok: true; value: { revisionId: string; restore: InputChange } } | { ok: false; error: UndoError };
```

**Fluxo de `ensurePlan` com esta spec:**
1. Lê a entrada, a última revisão, as fotografias, as propostas e o modo recuperação.
2. Calcula as quedas (S-1), que entram em `deriveTopicStage`, e o `carryover`, que entra em `input.carried`.
3. `replan`.
4. Grava pela `replace_plan_horizon` (SPEC-010) com `trigger`, `notes`, `diff`, `carryover` e `input_change`.
5. Abre as propostas novas.

A **ação de desfazer**:
1. `planUndo`.
2. Grava `restore` pelos módulos donos: pesos e alvos pela SPEC-009, disponibilidade pela SPEC-009, modo recuperação aqui.
3. Chama `ensurePlan` com `pendingUndoOf`.

Escritas em mais de uma tabela (perfil + folgas) não são atômicas entre módulos. Se a segunda falhar, a primeira fica, e a leitura seguinte mostra um `availability_changed` normal (risco na § 7).

```ts
// src/modules/planner/actions/replan-schemas.ts
export const lockDaySchema = z.object({ date: z.iso.date() });                 // horizon check in the action
export const undoSchema = z.object({ revisionId: z.uuid() });                  // must match planUndo's candidate
export const resolveProposalSchema = z.object({ proposalId: z.uuid(), decision: z.enum(['accept', 'dismiss']) });
export const markSeenSchema = z.object({ revisionId: z.uuid() });
export const storedInputSummarySchema: z.ZodType<PlanInputSummary>;            // validates plan_revisions.input_summary
export const storedNotesSchema: z.ZodType<ReadonlyArray<ChangeNote>>;
```

### 5.3 Banco

Migração `supabase/migrations/<timestamp>_replanning.sql`, aditiva, depois da migração da SPEC-010.

- **`plan_trigger`:** `alter type ... add value` para `days_missed`, `availability_changed`, `weights_changed`, `notice_published`, `enrollment_changed`, `catalog_changed`, `performance_drop`, `position_changed`, `recovery_mode`, `undo` e `day_unlocked`.
- **`plan_revisions`** (colunas novas):
  - `undo_of_revision_id uuid references plan_revisions(id) on delete set null`;
  - `input_change jsonb`;
  - `notes jsonb not null default '[]'`, com `check (jsonb_typeof(notes) = 'array')`;
  - `carryover jsonb`;
  - `routine boolean not null default true`;
  - `seen_at timestamptz`.
- **Índice parcial** `idx_plan_revisions_user_visible (user_id, created_at desc) where not routine`, para a linha do tempo e o aviso.
- **Tipos novos:** `plan_proposal_kind` (`notice_weight_increase`, `recovery_mode`, `reduce_availability`) e `plan_proposal_status` (`open`, `accepted`, `dismissed`, `expired`).
- **`plan_proposals`:**

| Coluna | Tipo | Nota |
|---|---|---|
| `id` | `uuid` pk | |
| `user_id` | `uuid not null default auth.uid() references auth.users(id) on delete cascade` | ADR-014 |
| `kind` | `plan_proposal_kind not null` | |
| `subject` | `text not null` | `exam_position_id` do alvo, `reviews` ou `availability` |
| `payload` | `jsonb not null` | `PlanProposal`, validado por Zod |
| `status` | `plan_proposal_status not null default 'open'` | |
| `valid_until` | `date` | Último dia do modo recuperação aceito |
| `created_at`, `resolved_at` | `timestamptz` | `check ((status = 'open') = (resolved_at is null))` |

  Índice único parcial `uq_plan_proposals_open (user_id, kind, subject) where status = 'open'`. RLS `owner_plan_proposals`. `comment on table`.

- **`day_locks`:** sem mudança de estrutura. A política `owner_day_locks` da SPEC-010 já permite `insert` e `delete` do dono.
- **Visões:** nenhuma.
- **pgTAP:** `replanning.test.sql` (CA-27 a CA-29) e o teste de catálogo do ADR-014 com `plan_proposals`.
- **Volume:** `notes` e `carryover` acrescentam cerca de 1 a 3 KB só nas revisões não rotineiras (poucas por semana). As propostas são poucas linhas por usuário.

### 5.4 Interface
- **Aviso "O plano mudou"** (`ChangeNotice`, `Notice kind="info"`, `role="status"`), no topo de `/plan`, para a revisão não rotineira mais recente sem `seen_at`. Traz as 3 primeiras frases das notas, "Ver o que mudou", "Desfazer" (formulário com `revisionId`, funciona sem JavaScript) e fechar (grava `seen_at`).
- **Propostas** (`ProposalNotice`): abaixo do aviso, uma por proposta aberta, com dois botões. O botão de aceite descreve o efeito ("Subir para 10 (71,4% do plano)").
- **Linha do tempo** (`/plan/changes`, `ChangeTimeline`, componente novo registrado em `design/`): uma lista (`ol`) com um item por revisão não rotineira, título, data e hora, frases e `details` "Ver por dia", com a tabela antes → depois, entrou, saiu e mudou de dia. Estado vazio: "Seu plano ainda não mudou."
- **Cartão de dia** (SPEC-010): `DayLockToggle` ("Travar dia" / "Travado", `aria-pressed`, ícone `Lock`/`LockOpen`) e `OverdueCount` ("atrasadas: 168", ícone `AlertCircle` + texto). Dia travado em folga: "Dia travado num período de folga."
- **Exemplos de frases** (rótulos de `ChangeNoteText`; os números vêm das notas):
  1. "Você não estudou ontem (segunda, 7/12). Engenharia de software e as 10 questões de Segurança de infraestrutura entram hoje."
  2. "Você ficou 7 dias sem estudar (7 a 13/12). Recuperamos 190 min nos próximos 2 dias, dentro do limite de 252 min (20% do seu tempo na semana)."
  3. "Não couberam e voltaram para a fila: aberturas de Língua Portuguesa, Governança de TI e Sistemas operacionais."
  4. "Revisões: 240 vencidas; 72 cabem hoje (40% do dia); atrasadas: 168. Elas continuam na fila e voltam amanhã."
  5. "A fila de revisões passou do limite por 3 dias seguidos (atrasadas: 84). Quer ativar o modo recuperação por até 7 dias? As revisões poderão ocupar até 60% do dia, e nenhum assunto novo será aberto nesse período."
  6. "Sua disponibilidade passou de 180 para 90 minutos por dia a partir de hoje (7/12). Para caber, saíram primeiro as manutenções antecipadas e as aberturas de Governança de TI e Sistemas operacionais."
  7. "Peso do TRT-3: 6 → 10. Ele passa a ter 71,4% do seu plano."
  8. "O edital do TRT-3 foi publicado: prova em 5/2/2027, daqui a 60 dias. Nenhuma revisão será marcada para depois da prova."
  9. "Seu acerto em Banco de dados e SQL caiu de 80% para 65% nas últimas 20 questões. O assunto voltou para estudo: teoria e 10 questões na quarta, 9/12."
  10. "Faltam 28 dias para a prova do TRT-3: começou a reta final. Nenhum assunto novo será aberto, e as revisões podem ocupar até 60% do dia."
  11. "Você trocou Analista por Técnico no TRT-3. Arquitetura de sistemas saiu do seu programa; as revisões dele continuam na fila."
  12. "Todos os seus pesos estão em 0, então o plano foi pausado. As revisões vencidas continuam aqui."
  13. "Dia travado: mantido como estava (180 min planejados; sua disponibilidade agora é 90 min)."
  14. "Desfeito: seus pesos voltaram ao que eram antes de 7/12, e o plano voltou ao anterior."
- **Celular (360 px):** os avisos ficam em uma coluna, com os botões empilhados e de largura total; a linha do tempo em lista simples.
- **Estados:** carregando (esqueleto), erro (`Notice kind="error"`), sucesso das ações (`role="status"`).

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Eventos e precedência, orçamento, seleção e colocação, ordem de sacrifício, queda (S-1), fila (S-3), modo recuperação, desfazer, notas | CA-2 a CA-22 |
| Unitário (cenários obrigatórios) | `scenarios.test.ts`: os 4 cenários da § 4.5, cada um com entrada da fábrica, plano esperado por dia, recuperados e liberados, sacrificados, atrasadas e notas | CA-23 a CA-26 |
| Unitário (propriedade) | Plano sem estado escondido (incremental = do zero); revisões nunca sacrificadas; dias travados idênticos depois de qualquer evento; recuperado ≤ orçamento; desfazer sem outra mudança devolve o plano anterior (sequências com semente fixa, gerador simples no teste) | CA-1, CA-16, CA-19, CA-21 |
| Componente | `ChangeNotice`, `ChangeTimeline`, `ChangeNoteText` (frases exatas dos cenários), `ProposalNotice` (sem JavaScript), `DayLockToggle`, `OverdueCount` | CA-30 a CA-35 |
| pgTAP | Enum, colunas e checagens de `plan_revisions`; `plan_proposals` (RLS, isolamento, cascata, índice único parcial); escrita em `day_locks` | CA-27 a CA-29 |
| Integração | `ensurePlan` com eventos reais no Supabase local; propostas (abrir, aceitar, recusar); desfazer pelos módulos donos; `seen_at`; plano suspenso | CA-4, CA-5, CA-9, CA-18, CA-20, CA-21, CA-33 |
| E2E | Jornada 10 (`journey-10-replanning.spec.ts`, usuário descartável): dia perdido (histórico por fábrica) → aviso → linha do tempo → travar → reduzir disponibilidade → dia travado mantido → desfazer → proposta de edital (catálogo por fábrica) → aceitar; teclado, axe nos dois temas, 360 px | CA-30 a CA-36 |

**Casos obrigatórios para o doc 07 § Domínio:** os 4 cenários; orçamento no limite (prefixo que fecha exatamente no orçamento e o seguinte liberado); queda com 9 e com 10 respostas internas; queda de exatamente 15 pontos e de 14; fila igual ao teto (não conta) e 3 dias seguidos; dia sem fotografia interrompendo; desfazer recusado em evento automático.

## 7. Riscos e alternativas descartadas
- **Notas demais cansam.** Só revisões não rotineiras geram aviso, com no máximo 3 frases e o resto na linha do tempo.
- **Desfazer não atômico entre módulos** (perfil + folgas). O risco é baixo: as duas escritas são do mesmo usuário e a falha aparece como mudança normal na leitura seguinte. Alternativa descartada: uma função SQL que grave em tabelas de vários módulos, que espalha a escrita dos módulos donos.
- **Plano anterior como entrada** ("mudança mínima"). Descartado: duas fontes da verdade, e a regravação diária da SPEC-010 desfaria o ajuste. Com o gerador puro, a estabilidade vem da ordem de preenchimento e do dia de hoje estável.
- **Recuperar tudo o que foi perdido.** Descartado: uma semana perdida empurraria semanas de atraso para a frente. O orçamento limita, e o que não cabe volta a concorrer por urgência.
- **Recuperação distribuída por dia** (20% de cada dia). Descartada: 20% de 180 são 36 min, menos que uma unidade de 60, e nada seria recuperado de verdade.
- **Fotografia em tabela própria** (`review_queue_snapshots`, SPEC-013). Descartada aqui em favor do `due_cards` do item de revisão do próprio dia, que já existe. A decisão final fica para a aprovação conjunta (Q-24).
- **Regra "excesso ≥ 3 × teto" como gatilho extra da proposta de recuperação** (para quem some vários dias). Descartada por coerência com a SPEC-013 (CA-20: dia sem fotografia interrompe). O cenário 1 mostra que a proposta chega no 3º dia de volta. Fica em Q-23.
- **Desfazer eventos automáticos.** Descartado: desfazer "dia perdido" ou "edital publicado" fingiria um fato. A trava cobre o caso "não mexa no meu dia".

## 8. Perguntas em aberto

| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| Q-17 | Edital publicado para alvo inscrito: o peso muda sozinho? | (a) o plano propõe e o usuário confirma com um clique; (b) automático | (a). Mudança silenciosa fere o "previsível" | **sim** — **Respondida (dono, 2026-12-03): (a)** |
| Q-23 | Gatilho do modo recuperação | (a) só 3 dias seguidos acima do teto, com fotografia; (b) (a) ou excesso de hoje ≥ 3 × teto | (a), igual à SPEC-013 | não |
| Q-24 | Fonte da fotografia da fila | (a) `schedule_items.due_cards` do item de revisão do próprio dia (SPEC-010); (b) tabela `review_queue_snapshots` (SPEC-013) | (a): sem tabela nova, mesma semântica | sim, junto com a SPEC-013 Q-D3 |
| Q-25 | Peso proposto no edital publicado | (a) sempre 10; (b) 10 só se a prova estiver a ≤ 120 dias, senão +3; (c) o que leva a fatia a ≥ 60% | (a), com a fatia resultante na frase | não |
| Q-26 | O modo recuperação suspende a abertura de assunto novo? | (a) sim (SPEC-013 Q-D3 (a)); (b) só sobe o teto | (a) | não |
| Q-27 | Orçamento de atraso: 20% da capacidade **total** dos 7 dias ou do tempo de ciclo (depois das revisões)? | total; ciclo | Total: mais simples de explicar ("20% do seu tempo na semana") | não |
| Q-28 | Desfazer: só o último replanejamento causado pelo usuário, sem limite de tempo? | (a) sim; (b) até 7 dias | (a) | não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação (rascunho), a partir da nova visão §§ 2, 5 e 6, do relatório da TEC § 8, da SPEC-010 e da SPEC-013 (S-1, S-3, sacrifício, modo recuperação) |
| 2026-12-28 | Reta final de 28 dias no lugar de 14 (SPEC-019 Q9), na fixture e no texto de exemplo. |
