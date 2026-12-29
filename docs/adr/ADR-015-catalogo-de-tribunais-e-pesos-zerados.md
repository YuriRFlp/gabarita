# ADR-015 — Catálogo de tribunais e concursos mantido pelo administrador, com pesos do usuário começando em zero

**Status:** aceito (dono, 2026-12-28) · **Data:** 2026-12-03 · **Origem:** [análise da nova visão](../estudos/nova-visao-analise.md) (C-5, C-6, C-7, C-16, Q-6 a Q-11, Q-17, Q-22, R-2, R-8, R-11) · **Estende:** [ADR-004](ADR-004-taxonomia-json-como-fonte.md) (o catálogo segue o mesmo princípio de JSON versionado) · **Substitui em parte:** [ADR-011](ADR-011-valores-do-usuario-sobre-dados-de-referencia.md) (só "dado de referência continua sendo o padrão" aplicado ao peso e "Restaurar padrão apaga as linhas de sobreposição"; o padrão de sobreposição pessoal com RLS de dono e regra no `domain/` continua) · **Revê:** [SPEC-005](../specs/SPEC-005-configuracoes-e-pesos-dos-concursos.md) (pesos padrão do seed, pesos absolutos somando 100%, concurso-alvo único e edital publicado marcado pelo usuário)

> **Notas da aceitação (2026-12-28).** (1) Com a P-1 da SPEC-008 respondida "sim", o perfil do dono (§ 6) é mapeado para o cargo da **próxima edição** de cada tribunal, não para o do lote 0, cuja prova já passou (exceção: TRT-4 2026, com prova em 31/01/2027, visto ao montar o lote 0). (2) O JSON atual é o `court_it_taxonomy_v0.3.json`; onde este texto cita a v0.2, os pesos e as faixas são os mesmos. (3) A SPEC-019, posterior a este ADR, criou `settings.target_exam_date`, que depende de `settings.target_exam_id`: a contração da § 6 precisa tratar as duas colunas, o que fica para a revisão da SPEC-009.

## Contexto
Hoje o Gabarita conhece 14 editais de analista de TI, escolhidos pelo dono, e o peso de cada um é um **padrão de produto** gravado no seed:

- `data/seed/court_it_taxonomy_v0.2.json` traz `meta.target_weights` (TRT-3 0,28; TRF-6 0,18; TJMG 0,14…), `meta.priority_tiers` (faixas MG, federais do Sudeste, federais do Sul, estaduais do Sudeste, estaduais do Sul) e, em cada assunto, um campo `priority` já calculado com esses pesos. O `scripts/generate_seed.py` grava os pesos em `exams.target_weight` (`on conflict … do update`), e a visão `v_topic_priority` calcula com eles.
- A SPEC-005 criou `exam_weights` (ADR-011) como sobreposição do usuário sobre esse padrão, com pesos absolutos que somam 100% na gravação (P-1, CA-4, CA-22), "Restaurar padrão", um concurso-alvo único (`settings.target_exam_id`) e a marcação "edital publicado" feita pelo usuário (`settings.target_notice_published`).
- `exams` mistura tribunal (`court` em texto), edital e cargo (`position` em texto): uma linha é um edital lido para um cargo de analista. As bancas vêm de uma constante Python (`EXAM_BOARDS`), não do JSON.

Na visão multiusuário isso não se sustenta: os pesos atuais refletem a geografia e as preferências do dono (MG primeiro), não as de qualquer usuário (C-5); com vários alvos, somar 100% a cada inclusão é atrito (C-6); a publicação do edital é fato do catálogo, não escolha do usuário (C-7, C-16); e o catálogo precisa cobrir todos os tribunais com cargos de TI, com fonte e data de conferência, porque ele envelhece (R-8). O repositório é público, então o perfil de pesos do dono não deve continuar como dado de produto (R-2).

## Decisão

### 1. Catálogo como JSON versionado, mantido só pelo administrador
O princípio do ADR-004 vale para o catálogo: o JSON no Git é a fonte da verdade, o `supabase/seed.sql` é gerado e idempotente, e só o administrador (o dono, pelo repositório e `npm run db:push`, ADR-014) altera. O usuário nunca grava em tabela de catálogo (ADR-014, RLS só leitura). O arquivo único é dividido:

| Arquivo | Conteúdo |
|---|---|
| `data/catalog/courts.json` | Tribunais |
| `data/catalog/exams/<id>.json` | Um arquivo por concurso, para o diff de um edital novo ou retificado ser revisável sozinho |
| `data/catalog/exam_boards.json` e `data/catalog/rubrics.json` | Bancas (saem da constante `EXAM_BOARDS`) e rubricas |
| `data/taxonomy/topics.json` | Assuntos e subtópicos, sem `priority` calculada |

O gerador valida o catálogo (esquema, referências entre arquivos, campos obrigatórios) e falha em vez de gerar um seed incompleto. O detalhe do esquema fica na SPEC-008.

**Tribunal** (`courts`): sigla, nome, esfera (`federal | state`), ramo (`labor | federal | electoral | military | state | superior`), região judiciária (quando houver, ex.: 3ª Região), macrorregião (Norte, Nordeste, Centro-Oeste, Sudeste, Sul), UF da sede e cidade-sede. Tribunais cuja jurisdição cobre mais de uma UF (TRFs, alguns TRTs) podem listar as UFs abrangidas; os casos de fronteira (TJDFT, tribunais superiores, TJMs) são resolvidos na SPEC-008.

**Concurso** (`exams`): tribunal ou tribunais, pela tabela `exam_courts` (o concurso unificado da Justiça Eleitoral cobre vários TREs); ano; banca **anulável** (antes da contratação ela não existe; a partir de `board_defined` passa a ser obrigatória); situação; link oficial do edital (quando publicado); `source_url` (de onde veio a informação) e `verified_at` (data da última conferência), **ambos obrigatórios**. Cargos pela tabela `exam_positions` (ADR-016), cada um com a **remuneração inicial do edital e o ano dela** (Q-22, opção a: sem atualização por lei de reajuste) e a data da prova.

**Situação do concurso** (`exam_status`): `expected` (previsto, sem ato oficial) → `authorized` (autorizado) → `board_defined` (banca definida) → `notice_published` (edital publicado) → `exam_taken` (prova realizada) → `result_published` (resultado publicado).

**Tribunal sem edital de TI localizado:** fica no catálogo como registro de tribunal sem concurso, marcado como "sem edital de TI conhecido", e não tem incidência. É um estado válido: o catálogo pode estar parcial e o produto funciona (R-11).

**Abrangência (Q-10):** recomendação de só tribunais, inclusive STF e os TJMs de MG, SP e RS; conselhos (CNJ, CJF, CSJT) ficam para depois, se o dono quiser.

### 2. Lotes do catálogo (Q-11)
| Lote | Conteúdo |
|---|---|
| 0 | Os 14 editais já lidos, remodelados para tribunal, concurso e cargo, mais o técnico de TI dos mesmos editais quando existir (ADR-016) |
| 1 | Concursos `authorized` ou `board_defined` com prova prevista em 2026–2027 |
| 2 | TRTs e TRFs restantes |
| 3 | Justiça Eleitoral: concurso unificado de 2024 e TREs |
| 4 | Tribunais superiores, TJDFT, TJs e TJMs |

**Critério de pronto de cada lote:** todos os tribunais do lote estão em `courts.json`, com concurso ou com a marca "sem edital de TI conhecido"; todo concurso tem `source_url` e `verified_at`; todo cargo com edital lido tem a matriz de incidência completa (ADR-016); o gerador e o `catalog:check` passam; o dono conferiu uma amostra do lote contra as fontes; a versão do catálogo subiu e o seed foi aplicado.

### 3. Manutenção do catálogo
- **Radar mensal** no runbook: conferir notícias de autorização, contratação de banca e editais publicados dos tribunais do catálogo.
- **`npm run catalog:check`** (script local, fora do check `verify` do CI, porque depende de sites de terceiros): confere se o link do edital e o `source_url` respondem, e lista os concursos com `verified_at` há mais de 90 dias.
- **Edital novo ou retificado:** PDF do edital → mapeamento do conteúdo programático nos assuntos → incidência por cargo (ADR-016) → nova versão do JSON do concurso → seed regenerado e aplicado com `db:push`. Os usuários que têm aquele cargo como alvo veem um aviso e o planejador registra um evento de replanejamento (SPEC-011). O aviso é calculado na leitura (comparando a versão do catálogo do cargo com a da última revisão do plano do usuário), sem fila nem e-mail. O peso do usuário **não muda sozinho** (Q-17): o plano propõe e o usuário confirma.

### 4. Pesos: alvo = cargo no concurso, padrão zero, relativos
- **Não existe peso padrão de produto.** O alvo do usuário é um **cargo no concurso**: `user_targets (user_id, exam_position_id, weight smallint check (weight between 0 and 10), enrolled boolean, estimated_exam_date date)`, chave `(user_id, exam_position_id)`, RLS de dono e FK para `auth.users` com `on delete cascade` (ADR-014). Peso inicial **0**.
- **Pesos relativos, normalizados no cálculo (Q-6, opção a):** a fatia de um alvo é `fatia(c) = peso(c) / Σ peso` sobre os alvos elegíveis, e `prioridade(a) = Σ_c fatia(c) × incidência(a, c)`. Alvo elegível: peso > 0, prova ainda não realizada e com incidência (ADR-016). A aritmética continua exata: com pesos inteiros e incidência em meios, a prioridade é a fração `Σ peso(c) × 2·incidência(a, c)` sobre `2 · Σ peso(c)`, de denominador comum para todos os assuntos; a ordenação compara numeradores inteiros e o arredondamento só acontece na exibição.
- **Todos os pesos zero (ou nenhum alvo elegível):** não há prioridade e o planejador não gera plano. A interface orienta a definir os pesos. É um caso explícito do `domain/`, testado.
- **Peso 0** tira o alvo da prioridade e do plano, mas ele continua na lista do usuário.
- **Exibição:** as fatias aparecem em porcentagem com uma casa decimal, somando exatamente 100,0%, pela repartição do maior resto já implementada em `rebalanceWeights` (SPEC-005), extraída numa função própria. Saem `validateWeightSet` (soma de 100% na gravação) e `isDefaultWeightSet`.
- **"Restaurar padrão" sai (Q-7):** não há padrão para restaurar. Recomendação: entram "Distribuir igualmente entre os alvos" e "Remover alvo".

### 5. Situação, inscrição e data da prova
- **A publicação do edital vem do catálogo** (`exams.status`); **a inscrição é do usuário** (`user_targets.enrolled`) e só pode ser marcada quando o concurso estiver em `notice_published` ou depois (C-16, Q-8). Antes disso o alvo é "pretendido". A regra fica no `domain/` e na ação, não num `check` (depende de outra tabela). A exceção 1 do doc 04 passa a ler "algum cargo-alvo com edital publicado e inscrição", no lugar de `settings.target_notice_published`.
- **Data da prova:** a do catálogo (`exam_positions`, ADR-016) quando existir; antes disso, a estimada pelo usuário (`estimated_exam_date`); senão, nenhuma.
- **Concurso cuja prova já passou** (situação `exam_taken` ou posterior, ou data da prova anterior à data local de hoje, injetada no domínio) sai da prioridade e do plano; a soma dos pesos é refeita entre os alvos que restam.

### 6. O que acontece com os pesos atuais
- `exams.target_weight`, `meta.target_weights`, `meta.priority_tiers` e o `priority` calculado em cada assunto do JSON **deixam de ser dado de produto**. Os valores viram o **perfil de pesos do dono**, gravados como `user_targets` da conta dele por um **script local executado uma vez**, fora do seed (o seed não grava dado de nenhum usuário). O script lê os valores de um arquivo local não versionado ou da linha de comando, mapeia cada concurso antigo para o cargo correspondente do lote 0 e grava com a sessão do dono (RLS aplicada), sem `service_role`.
- **Conversão para a escala 0 a 10:** os pesos atuais variam de 0,015 a 0,28 (razão de quase 19 para 1) e não cabem exatamente em inteiros de 0 a 10. Dividindo pelo maior e arredondando, o perfil fica TRT-3 10; TRF-6 6; TJMG 5; TRT-1, TRT-2, TRT-15 e TRF-2 2; os demais 1 (fatias de 27,8%, 16,7%, 13,9%, 5,6% e 2,8%). A ordem entre as faixas se perde em parte (federais do Sul empatam com os estaduais). O dono decide se aceita a aproximação ou se a escala muda (Q-6; ver Alternativas).
- **Contração (doc 06 § Banco: expandir e depois contrair):** depois que o código passar a ler `user_targets` e o catálogo novo, saem `exams.target_weight`, a visão `v_topic_priority` (e a parte dela em `topic_views.test.sql`), a tabela `exam_weights` (e `exam_weights.test.sql`), `settings.target_exam_id`, `settings.target_notice_published` (com o `check` `settings_notice_requires_target`), e as chaves `target_weights`, `priority_tiers`, `priority_formula` e `priority` do JSON. Até lá, o dono continua usando a versão atual em produção entre os PRs.

## Alternativas consideradas
- **Manter pesos absolutos somando 100% (SPEC-005, Q-6 opção b):** já implementado e testado, mas cada alvo novo obriga a redistribuir os demais, e a soma pode deixar de fechar quando um concurso sai da prioridade (prova realizada). A normalização no cálculo resolve os dois casos. Descartada.
- **Peso padrão de produto por região ou por situação do concurso:** dá um ponto de partida sem esforço, mas impõe uma preferência (geográfica ou de calendário) que o produto não conhece e reabre o "restaurar padrão". O onboarding (SPEC-009) pede os pesos de forma explícita. Descartada.
- **Escala de 0 a 100 (ou porcentagem livre):** representaria o perfil atual do dono quase sem perda, mas a escala fina é atrito para quem tem 2 ou 3 alvos e convida a falsa precisão. Fica registrada como alternativa se o dono não aceitar a aproximação da § 6.
- **Catálogo editado por tela de administração no banco:** dispensa editar JSON, mas perde o diff revisável no Git, exige papel de administrador no app (adiado pelo ADR-014) e cria duas fontes da verdade. Descartada nesta fase.
- **Manter um arquivo JSON único:** mais simples de carregar, mas com ~100 tribunais e dezenas de concursos o diff de um edital novo se perde num arquivo enorme. Descartada.
- **Gravar o perfil do dono pelo seed:** o seed é público e reaplicado a cada implantação; poria dado de um usuário no repositório (R-2) e no banco de qualquer ambiente. Descartada.
- **Inscrição livre, sem depender da publicação:** mais simples, mas "inscrito" antes do edital não tem significado e confundiria a exceção 1. Descartada.

## Consequências
- O ADR-011 continua como padrão para sobreposições pessoais (`user_targets` é uma tabela pessoal que aponta para uma linha de referência, com RLS de dono e regra no `domain/`); deixa de valer só a ideia de "padrão do seed" para o peso e o "restaurar padrão".
- A SPEC-005 fica revista nos CA de pesos padrão, soma de 100%, restaurar padrão, concurso-alvo e edital publicado; a nova tela de alvos e pesos entra na SPEC-009, e o catálogo na SPEC-008.
- `computeTopicPriority` muda de unidade (cargos-alvo, fatia normalizada) e ganha o caso "nenhum peso > 0"; o mapa do edital passa a mostrar só os alvos do usuário, não o catálogo inteiro.
- Os valores dos pesos do dono continuam no histórico do Git (JSON v0.2); este ADR só deixa de perpetuá-los como dado de produto.
- O trabalho de pesquisa do catálogo é grande (R-11); os lotes com critério de pronto permitem publicar aos poucos.
- Termos novos no glossário antes do código (análise § 3.4): tribunal, esfera, ramo, região judiciária, sede, situação do concurso, sem edital de TI conhecido, alvo, peso relativo, fatia, inscrito, data estimada da prova; mais macrorregião (`macro_region`), que não está na tabela da análise.
