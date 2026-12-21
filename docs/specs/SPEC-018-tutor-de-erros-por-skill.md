# SPEC-018 — Tutor de erros por skill

**Status:** concluida · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-21
**Módulo:** `src/modules/error-tutor` (novo), `ai/skills/error-tutor/` (nova), `src/modules/ai` (tipo novo e `reference` com listas), `src/modules/questions` (link na correção), `scripts/pack-skills.ts` (conforme Q8) · **ADRs relacionados:** ADR-002, ADR-003, ADR-014 (substitui o ADR-005), ADR-017 (proposto), ADR-018, ADR-021, [ADR-022](../adr/ADR-022-skills-de-estudo-no-modo-manual.md) (aceito), ADR-024, ADR-025, ADR-026

> **Revisão de 2026-12-21.** A versão aprovada em 2026-11-30 foi escrita antes da SPEC-006 com as Emendas 2 e 3, da SPEC-007 (referência só de leitura), da SPEC-022 (carga pelo dono do banco), da SPEC-023 (módulo 3), da SPEC-021 (fila offline, retrato versão 2) e da SPEC-019 (data da prova). Conferida contra as migrações e o código da `main` (até `20261217000000_exam_date_and_card_dues.sql`), ela tinha duas premissas que deixaram de valer: (1) gravar a explicação em `questions.commentary_md`, tabela que desde a migração `20261203000000` só aceita `select` para `authenticated`; (2) o link "Marcar como desatualizada" para `/questions/papers/<id>?mark=`, retirado pela Emenda 2 da SPEC-006. Também esbarra na regra proposta "cartão de conceito por IA só a partir de resumo aprovado" (ADR-017 § 6, SPEC-010 Q-13), que o dono ainda não respondeu. Esta revisão ajusta o desenho ao código real, reabre a Q2, abre as perguntas Q5 a Q13 e reescreve os critérios (CA-1 a CA-24 substituem os antigos CA-1 a CA-10). Por isso a spec volta a `rascunho` para nova aprovação. Divergências na § 8.3; mudanças na § 9.

## 1. Objetivo
Explicar, com fonte, as questões que o usuário errou, deixou em branco (conforme Q9) ou acertou no chute ou na dúvida, e transformar cada uma em 1 a 3 cartões de conceito curtos, que entram na revisão espaçada já existente. A explicação vem de uma skill do Claude (aplicativo e celular). A plataforma monta o pacote com as questões e as respostas, valida a saída, mostra a explicação e grava os cartões **na conta de quem pediu**. Nada é escrito nas tabelas de referência.

## 2. Regras de origem
| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| Cartão `concept` com frente e verso livres, ligado a subtópico | doc 03 § `cards`; doc 04 § Criação automática de cartões | O tutor cria só cartões `concept`, com `question_id` nulo (a restrição `cards_user_id_question_id_key` já reserva o par usuário × questão ao cartão `question` da SPEC-023). O cartão `question` automático continua com o módulo 3, sem mudança. |
| Referência e conteúdo só de leitura para `authenticated`: `questions`, `papers`, `question_topics`, `subtopics` | ADR-014 § A.2; SPEC-007; migração `20261203000000_reference_read_only_and_user_fks.sql` | **A aplicação não grava `questions.commentary_md`.** A explicação fica na conta do usuário (Q5). |
| O que a IA de um usuário produz é dado pessoal dele; só a curadoria leva texto à referência | ADR-017 § 7 (proposto); ADR-018, Consequências ("comentário da IA só com fonte") | Coerente com Q5 (a). |
| Cartão de conceito por IA só a partir de resumo aprovado, com a referência em cada cartão | ADR-017 § 6 (proposto); SPEC-010 Q-13 (rascunho, sem resposta) | **Conflito com o objetivo desta spec.** Pergunta Q6 (bloqueante). |
| Conteúdo de IA guardado e reutilizado | ADR-002, com o alcance reduzido pelo ADR-017 § 7 à conta do usuário | A resposta colada fica em `ai_requests.raw_response` e é a fonte da explicação mostrada depois. |
| Skill é forma do modo `manual`; pacote gerado pela plataforma em `ai_requests.prompt`; `reference` com `skill` e `skill_version`; saída validada pelo Zod do importador; exemplo fictício testado; `error_tutoring` como tipo novo; no modo `off` as telas ficam ocultas | ADR-022 itens 1, 2, 4, 5, 6 e 7 | CA-1, CA-6, CA-12, CA-13. |
| Desatualizada é marca do dono do banco; a aplicação não marca nem desmarca | SPEC-006 Emenda 2 (§ 11.2) e Emenda 3 (CA-67 só leitura); SPEC-022 (carga e atualização pelo script, fase 2) | A skill só **sugere**; a prévia mostra a sugestão e (Q7) oferece um trecho para o dono copiar para o arquivo da prova. Item com sugestão de desatualizada não gera cartão. |
| Fora da criação de cartão: desatualizada, anulada, gabarito preliminar; em branco cria cartão `question` | doc 04 § Criação automática de cartões; SPEC-023 Q4 | Candidatas do tutor: anulada e desatualizada fora; branco (Q9) e preliminar (Q10) a decidir. |
| Fila: novos limitados por dia [20], ordem por criação; retrato offline com cartões `concept`; revisão na reta final dentro de `scheduleReview`; retenção do `concept` no assunto do subtópico | doc 04 § Revisão (FSRS) e § Data da prova; SPEC-023 CA-24; SPEC-021 § 5.5; SPEC-019 | Os cartões do tutor entram como novos e seguem tudo isso **sem código novo** no módulo `review` (CA-21). Ordem na fila: Q11. |
| Sem edição, suspensão manual nem exclusão de cartão | SPEC-023 Q11 (a) | A versão aprovada deixava a edição "para o módulo 3", que não a fez. Pergunta Q12. |
| Escrita em várias linhas por função SQL `security invoker` que só escreve | ADR-021 | `import_error_tutoring` (§ 5.3). |
| Repositório público: exemplos e instruções sem questão real nem dado pessoal | ADR-022 Consequências; ADR-025 | Exemplos da skill fictícios (CA-6). |
| Dias do calendário em `America/Sao_Paulo`; janela "hoje e os 29 anteriores" | doc 04 § Volume de questões; `calendarDate` de `@/modules/questions/domain` | Janela de 30 dias da seleção (CA-8). |

## 3. Escopo
**Dentro:**
- **Skill `error-tutor`** em `ai/skills/error-tutor/` (`SKILL.md` em português com frontmatter `name`, `description`, `version`; `examples/input.example.md`; `examples/tutoring.example.json`; tudo fictício). Regras da skill: por que a correta está correta e por que **cada** errada está errada (em Certo/Errado, o ponto exato que torna o item certo ou errado); fontes com artigo, item e versão da norma (ex.: "ISO/IEC 27002:2022, 5.15"), cada uma com `certainty` explícita, e `source_unknown: true` quando não houver fonte, nunca artigo inventado; assunto e subtópico só da lista recebida; 1 a 3 cartões curtos, atômicos, uma ideia por cartão, cada um com a citação de onde veio (conforme Q6); se a questão parecer desatualizada por mudança de norma, preencher `outdated_suggestion` e **não** gerar cartão.
- **Empacotamento** `npm run skills:pack`, se esta spec vier antes da SPEC-017 (Q8).
- **Seleção** em `/questions/tutor`: questões com resposta na janela de 30 dias que se qualificam (CA-8), ainda sem tutoria importada; o usuário marca até 10 e gera o pacote. Pré-seleção por `?q=<questionId>` a partir da correção da prática.
- **Página da tutoria** `/questions/tutor/[requestId]`: pacote com "Copiar", colar o JSON, conferir, prévia (explicação, fontes com o selo "Fonte não confirmada", cartões com caixa para desmarcar, sugestão de desatualizada), "Importar", "Descartar". Depois de importada, a mesma página mostra a explicação só para leitura.
- **Importação** atômica dos cartões e fechamento da solicitação (`import_error_tutoring`).
- **Link "Explicar com o tutor"** na correção da prática (CA-22).
- Listas "Pacotes em aberto" e "Tutorias importadas" na página de seleção.
- Tipo `error_tutoring` em `ai_request_type`; `AIRequestInput.reference` aceita listas.

**Fora (fica para depois):**
- Gravar a explicação como comentário global da questão (Q5).
- Marcar ou desmarcar desatualizada pela aplicação (Emenda 2 da SPEC-006; o dono faz pela carga, SPEC-022 fase 2).
- Editar, suspender ou excluir cartão depois de importado (Q12; SPEC-023 Q11).
- Tutoria de resultados externos (não há questão guardada).
- Tutoria sem conexão: as telas do tutor são só online; o service worker e o retrato offline não mudam (ADR-024).
- Modo `api` (ADR-002; o provedor devolve `api_not_available`).
- Seção de IA em Configurações para trocar o modo (hoje não existe tela; o padrão é `manual`).

## 4. Critérios de aceite
Fixtures fictícias: **Q1** (múltipla escolha, `banco_dados`, errada), **Q2** (Certo/Errado, `seg_gestao`, certa com `guess`), **Q3** (múltipla escolha, `governanca_ti`, errada, que a skill julga desatualizada), **Q4** (Certo/Errado, em branco), **Q5** (múltipla escolha de prova com gabarito preliminar, errada), **Q6** (questão com assunto `linguagens_poo`, para o subtópico "Java", que também existe em `pdpj_stack`). Saída **K1** válida para Q1 a Q3. Os critérios marcados com "(Q*n*)" seguem a recomendação da pergunta e mudam se a resposta for outra.

### 4.1 Esquema, validação e skill
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `errorTutoringSchema` aceita K1 e rejeita: chave extra em qualquer nível; campo faltando; `schema_version` diferente de 1; `question_id` que não é uuid; `certainty` fora de `confirmed`/`uncertain`; mais de 5 fontes; cartão com frente acima de 200 ou verso acima de 400 caracteres (depois de `trim`); frente ou verso só com espaços; mais de 3 cartões por item; mais de 10 itens; lista de itens vazia. | unitário |
| CA-2 | `validateErrorTutoring(k, pack)` rejeita, com mensagem em português citando o número da questão no pacote: `question_id` fora do pacote ou repetido; questão do pacote sem item; em múltipla escolha, `options` nulo, sem **todas** as letras da questão, com letra que a questão não tem, ou com veredito que contradiz o gabarito (a correta `wrong`, ou outra `correct`); em múltipla escolha, `true_false` preenchido; em Certo/Errado, `true_false` nulo, `options` preenchido ou `key` diferente do gabarito; cartão cujo `topic_id` não está entre os assuntos da questão; cartão cujo `subtopic` não existe nesse assunto ("Questão 1: o subtópico 'X' não existe em Banco de dados. Válidos: …"); item com `outdated_suggestion` e cartões ("Questão 3: sugerida como desatualizada; não gere cartões"); item sem `outdated_suggestion` e sem cartões. Devolve todos os problemas, não só o primeiro. | unitário |
| CA-3 | Fontes: `sources` vazio exige `source_unknown: true`; `sources` com itens exige `source_unknown: false`. (Q6) A `citation` de cada cartão é nula ou igual, sem diferença de espaços nas pontas, à `citation` de uma fonte do mesmo item; outra citação é rejeitada. | unitário |
| CA-4 | `toConceptCardDrafts(result, subtopics)`: resolve o subtópico por **(assunto, nome)**; para Q6, "Java" em `linguagens_poo` resolve para o id de `linguagens_poo`, nunca o de `pdpj_stack`; `source = 'ai_manual'`; frente sem mudança; (Q6) verso com a fonte no fim, na mesma linha: fonte `confirmed` → "… (Fonte: ISO/IEC 27002:2022, 5.15)"; `uncertain` → "… (Fonte não confirmada: …)"; citação nula → "… (Fonte não confirmada)". Só os cartões marcados na prévia viram rascunho (Q12). | unitário |
| CA-5 | `parseErrorTutoring(raw)`: texto vazio, JSON inválido e resposta acima de 1 MB (`MAX_RAW_RESPONSE_BYTES`) são rejeitados com mensagem em português; JSON dentro de um único bloco de código com três crases (com ou sem `json`), sem texto fora dele além de espaços, é aceito, porque o Claude costuma devolver assim; o tamanho e a mensagem de JSON inválido seguem `parseRaw` de `questions/actions/import-payload-schema.ts`, que hoje não aceita o bloco (comportamento novo, só no tutor). | unitário |
| CA-6 | `ai/skills/error-tutor/examples/tutoring.example.json` passa em `errorTutoringSchema` e em `validateErrorTutoring` com o pacote de `examples/input.example.md` (o mesmo pacote que `buildErrorTutoringInput` gera para as questões fictícias do teste); o `SKILL.md` tem frontmatter válido, `version` igual a `ERROR_TUTOR_SKILL_VERSION` e as seções Entradas, Explicação (correta e cada errada), Fontes (sem invenção), Desatualizada, Cartões, Saída. Nenhum arquivo da skill contém texto de questão real (conferência manual na revisão de código). | unitário |
| CA-7 | (Q8) `npm run skills:pack` gera `dist/skills/<nome>.zip` para cada pasta de `ai/skills/`, com `<nome>/SKILL.md` e `<nome>/examples/`; falha com mensagem se a pasta não tiver `SKILL.md` ou se o frontmatter for inválido. É o CA-12 da SPEC-017; quem implementar primeiro o entrega. | unitário (pasta temporária) |

### 4.2 Seleção e pacote
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-8 | `selectTutoringCandidates(answers, alreadyTutored, now)`, com `now` = 10/03/2027 15h00 UTC: a janela vai de 09/02/2027 a 10/03/2027 em Brasília (hoje e os 29 dias anteriores); resposta em 09/02/2027 03h00 UTC (00h00 em Brasília) entra; em 09/02/2027 02h59 UTC (23h59 de 08/02) fica fora. Entram: errada; certa com `guess`; certa com `doubt`; (Q9) em branco. Ficam fora: certa com `certain`; certa com confiança nula; questão anulada; desatualizada; (Q10) de prova com gabarito preliminar; questão em `alreadyTutored`. Uma linha por questão, com a resposta qualificada mais recente e o desfecho dela (`wrong`, `blank`, `correct_guess`, `correct_doubt`); ordem da mais recente para a mais antiga, desempate pelo id da questão. | unitário |
| CA-9 | `validateTutoringSelection(ids, candidates)`: nenhuma → "Escolha pelo menos 1 questão."; 11 → "Escolha até 10 questões."; id que não é candidata (outra conta, já tutorada, fora da janela) → "Uma das questões escolhidas não está mais disponível. Atualize a lista."; ids repetidos contam uma vez. | unitário |
| CA-10 | `getTutoringSelection`: lista só respostas do próprio usuário (respostas de B não aparecem para A); considera já tutoradas as questões de `ai_requests` do usuário com `type = 'error_tutoring'` e `status = 'imported'` (de `reference.question_ids`); solicitações abertas ou descartadas não excluem a questão; lista também os pacotes abertos (`listOpenAIRequests`) e as últimas 20 tutorias importadas. | integração |
| CA-11 | `buildErrorTutoringInput(pack, version)` gera, por questão, na ordem escolhida: número no pacote, id, banca, órgão, ano, cargo, texto-base, enunciado, alternativas, gabarito, a resposta do usuário ("marcou B", "deixou em branco", "acertou no chute", "acertou com dúvida") e, por assunto, o id, o nome, o subtópico já classificado (quando houver) e a lista de subtópicos; mais o esquema de saída e a versão da skill. A saída é determinística para a mesma entrada. **Não** contém id, e-mail ou nome do usuário, nem a data da resposta. | unitário |
| CA-12 | `startErrorTutoring` com Q1 a Q3 cria `ai_requests` com `type = 'error_tutoring'`, `mode = 'manual'`, `prompt` = o pacote e `reference = {skill: 'error-tutor', skill_version, question_ids: [3 ids na ordem], answer_ids: [3 ids]}`, e redireciona para `/questions/tutor/<id>`. Seleção inválida volta com o erro do CA-9 sem criar linha. | integração |
| CA-13 | Modo `off` (`settings.ai_mode` gravado pela fábrica): o link do CA-22 e os links para o tutor não aparecem; `/questions/tutor` e `/questions/tutor/<id>` mostram `Notice` "A IA está desligada. O tutor de erros não está disponível." sem formulário; `startErrorTutoring` recusa sem gravar. Modo `api`: mesma tela com "O modo API ainda não está disponível." | integração · componente |

### 4.3 Colar, conferir e importar
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-14 | Colar K1 e "Conferir": grava `raw_response` (`saveManualResponse`), valida (CA-1 a CA-5) e mostra a prévia; com erros, mostra a lista em `role="alert"` e mantém o texto colado; colar de novo substitui `raw_response`. Solicitação já importada ou descartada → "Esta tutoria já foi importada ou descartada." sem gravar. Solicitação de outro usuário ou inexistente → 404 em português. | integração |
| CA-15 | "Importar": relê `raw_response`, revalida no domínio (não confia na prévia), recalcula as já tutoradas e recusa questão que ganhou tutoria importada desde a prévia ("A questão 2 já foi explicada em outra tutoria."); depois chama `import_error_tutoring`. Para Q1 e Q2, grava em `cards` só os cartões marcados: `type = 'concept'`, `question_id` nulo, `subtopic_id` do CA-4, `front`, `back` composto, `source = 'ai_manual'`, `user_id` do usuário, estado FSRS = padrões da tabela (`state` 0) e `created_at` crescente na ordem das questões e dos cartões. Q3 não ganha cartão. A solicitação fica `imported` com `imported_at`. **Nenhuma linha de `questions`, `papers` ou `question_topics` muda.** | integração |
| CA-16 | Atomicidade: se um cartão falha (ex.: `subtopic_id` inexistente, 23503), nenhum cartão é gravado e a solicitação continua `awaiting_response`; a tela mostra "Não foi possível importar. Nada foi gravado." Importar duas vezes a mesma solicitação: a segunda recebe GB001 e a tela mostra a mensagem do CA-14. | integração · pgTAP |
| CA-17 | `import_error_tutoring(p_ai_request_id uuid, p_cards jsonb)`: `security invoker`; `search_path` fixo; `execute` só para `authenticated` (não `public`, `anon` nem `service_role`); solicitação inexistente, de outro usuário, de outro tipo ou fechada → GB001; `p_cards` que não é lista, ou cartão sem as chaves `subtopic_id`, `front`, `back` → 22023; lista vazia aceita (só fecha a solicitação; caso de todos os itens com sugestão de desatualizada ou todos os cartões desmarcados); devolve a quantidade gravada; os cartões gravados por A são invisíveis para B; `ai_request_type` tem o valor `error_tutoring`. Teste de catálogo e isolamento continuam verdes (nenhuma tabela nova). | pgTAP |
| CA-18 | "Descartar" leva a solicitação a `discarded` (`discardAIRequest`); as questões dela voltam a ser candidatas; descartar uma já importada → mensagem do CA-14. | integração |

### 4.4 Telas
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-19 | Prévia (`TutoringPreview`): uma seção `<details>` por questão, aberta na primeira, com explicação da correta; em múltipla escolha, cada alternativa com veredito em ícone **e** texto ("Correta" / "Errada") e o porquê; em Certo/Errado, o gabarito e o ponto exato; fontes em lista, com a etiqueta "Fonte não confirmada" nas `uncertain` e o aviso "A IA não indicou fonte" quando `source_unknown`; cartões em lista frente/verso, cada um com caixa marcada por padrão (Q12) e o verso já com a fonte do CA-4; botão "Importar N cartões" com N = marcados. Explicação em Markdown pelo `CommentaryMarkdown` existente (sanitizado). | componente |
| CA-20 | Sugestão de desatualizada (Q7): Q3 mostra `Notice` `info` (o design system não tem `warning`) "Possivelmente desatualizada: <motivo> · substituída por <norma>" e "Nenhum cartão será criado para esta questão"; com o botão "Copiar para o arquivo da prova" (`CopyButton`), que copia um trecho com `source_key` da prova, número da questão e `"outdated": {"reason", "replaced_by", "marked_on": <hoje em Brasília>}`. Questão sem prova (`paper_id` nulo) mostra só o aviso. **Não** há link para marcar no detalhe da prova. | componente |
| CA-21 | Depois de importar, a página mostra "N cartões criados" com o link "Ir para a revisão" e, abaixo, a explicação de cada questão só para leitura, relida de `raw_response`. Em `/review`, os cartões aparecem como novos, depois dos novos mais antigos (Q11), dentro do limite diário; entram no retrato offline (versão 2, sem mudança); depois da primeira revisão contam na retenção média do assunto do subtópico; com data da prova gravada e primeira revisão antes da reta final, o vencimento segue `placeForFinalPass` como qualquer cartão. Nenhum arquivo de `review/` muda para isso. | integração |
| CA-22 | Correção da prática (`AnswerFeedback`): resposta errada, (Q9) em branco, ou certa com `guess`/`doubt`, de questão não anulada, não desatualizada e (Q10) sem gabarito preliminar, com modo `manual` → link "Explicar com o tutor" para `/questions/tutor?q=<questionId>`; certa com `certain` ou modo `off` → sem link. Em `/questions/tutor?q=`, a questão vem marcada se for candidata; se já tiver tutoria importada, aparece "Esta questão já foi explicada em <data>." com link para a tutoria. | componente · integração |
| CA-23 | `/questions/tutor`: `h1` "Tutor de erros"; lista com `CheckboxField` (início do enunciado até 160 caracteres, assunto, desfecho com ícone e texto: "Errou", "Deixou em branco", "Acertou no chute", "Acertou com dúvida", e a data), contador "3 de 10 escolhidas" (`aria-live="polite"`), botão "Gerar pacote"; vazio: `EmptyState` "Nada para explicar nos últimos 30 dias". Página da tutoria: passos numerados, pacote em `<pre>` com "Copiar", `TextareaField` "Resposta do Claude", "Conferir". Funciona sem JavaScript (formulários com `POST`; o contador fica estático e o limite de 10 é conferido no servidor); teclado; axe sem violações sérias nos dois temas; 360 px sem rolagem lateral. | componente · E2E |
| CA-24 | Jornada 12: usuário descartável com Q1 e Q2 respondidas pela fábrica → correção mostra "Explicar com o tutor" → seleção com Q1 marcada → marcar Q2 → "Gerar pacote" → colar K1 (adaptada aos ids da fábrica) → "Conferir" → desmarcar um cartão → "Importar" → "N−1 cartões criados" → `/review` mostra os cartões novos; variante sem JavaScript até a importação; axe e 360 px na seleção, na prévia e na tela importada. | E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
Módulo novo `error-tutor`, porque o tutor depende do domínio de `questions` (questão, gabarito, calendário) e de `review` (`ConceptCardDraft`), e `review/domain` já importa `questions/domain`: pôr o tutor dentro de `questions` criaria dependência circular entre domínios (`questions` → `review` → `questions`).

| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| skill | `ai/skills/error-tutor/SKILL.md`, `examples/input.example.md`, `examples/tutoring.example.json` | Criar | Instruções e exemplos fictícios (CA-6) |
| scripts | `scripts/pack-skills.ts` (+ teste), `package.json` (`skills:pack`, `fflate` em `devDependencies`) | Criar (Q8) | CA-7 |
| domain | `src/modules/error-tutor/domain/candidates.ts` (+ teste) | Criar | `selectTutoringCandidates`, `validateTutoringSelection` (CA-8, CA-9) |
| domain | `src/modules/error-tutor/domain/input-pack.ts` (+ teste) | Criar | `buildErrorTutoringInput`, `ERROR_TUTOR_SKILL_VERSION` (CA-11) |
| domain | `src/modules/error-tutor/domain/validation.ts` (+ teste) | Criar | `validateErrorTutoring`, `toConceptCardDrafts`, `composeOutdatedSnippet`, mensagens (CA-2 a CA-4, CA-20) |
| domain | `src/modules/error-tutor/domain/index.ts` | Criar | Reexporta tipos e funções puras |
| domain | `src/modules/ai/domain/ai-provider.ts` (+ teste) | Alterar | `AI_REQUEST_TYPES` ganha `error_tutoring`; `AIRequestInput.reference` aceita listas de texto (`AIRequestReferenceValue`) |
| data | `src/modules/ai/data/ai-requests-repository.ts` (+ `.int.test.ts`) | Alterar | `insertAIRequest` com o tipo novo de `reference`; `listImportedAIRequests(client, userId, type, limit)` |
| data | `src/modules/error-tutor/data/tutoring-repository.ts` (+ `.int.test.ts`) | Criar | `readTutoringAnswers` (respostas da janela com fatos da questão e da prova), `readTutoredQuestionIds`, `readPackQuestions`, `readSubtopicIndex`, `importErrorTutoring` (`rpc`) |
| actions | `src/modules/error-tutor/actions/error-tutoring-schema.ts` (+ teste) | Criar | `errorTutoringSchema`, `parseErrorTutoring` (CA-1, CA-5) |
| actions | `start-error-tutoring.ts`, `submit-error-tutoring.ts`, `confirm-error-tutoring.ts`, `discard-error-tutoring.ts` (`'use server'`, + `.int.test.ts`) | Criar | Mutações dos formulários (CA-12, CA-14 a CA-16, CA-18) |
| actions | `get-tutoring-selection.ts`, `get-tutoring.ts`, `get-tutor-availability.ts` (sem `'use server'`, + `.int.test.ts`) | Criar | Leitores de servidor (CA-10, CA-13, CA-19 a CA-22) |
| actions | `src/modules/error-tutor/actions/routes.ts` | Criar | `tutorHref(questionId?)`, `tutoringHref(requestId)` |
| components | `TutoringSelection.tsx`, `TutoringRequestView.tsx`, `TutoringPreview.tsx`, `TutoringExplanation.tsx` (+ testes) | Criar | Telas (CA-19, CA-20, CA-23) |
| módulo | `src/modules/error-tutor/index.ts` | Criar | API pública (§ 5.2) |
| components | `src/modules/questions/components/AnswerFeedback.tsx`, `PracticeView.tsx` (+ testes) | Alterar | Prop opcional `tutorHref` (o link do CA-22); `questions` não importa `error-tutor` |
| actions | `src/modules/questions/actions/get-practice.ts` (ou a página) | Alterar | Calcula se a resposta se qualifica (função pura do domínio do tutor, via página) e passa `tutorHref` |
| app | `src/app/(app)/questions/tutor/page.tsx`, `src/app/(app)/questions/tutor/[requestId]/page.tsx` | Criar | Rotas finas |
| app | `src/app/(app)/questions/page.tsx`, `src/app/(app)/questions/practice/page.tsx` | Alterar | Link "Tutor de erros" no banco (oculto no modo `off`); `tutorHref` na correção |
| banco | `supabase/migrations/<timestamp>_error_tutoring.sql`, `supabase/tests/error_tutoring.test.sql` | Criar | § 5.3 (CA-16, CA-17) |
| tipos | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `tests/skills/skill-examples.test.ts` (Q8), `tests/factories/` (respostas, solicitações), `tests/e2e/journey-12-error-tutor.spec.ts`, `tests/e2e/pages/ErrorTutorPage.ts` | Criar/Alterar | CA-6, CA-24 |

Dependências: `error-tutor/domain` → `@/modules/questions/domain` (tipos de questão, `calendarDate`, `addDays`) e `@/modules/review/domain` (`ConceptCardDraft`). Nenhum módulo existente passa a importar `error-tutor`; as páginas compõem. O link da correção entra por prop, para `questions` não depender do tutor.

### 5.2 Contratos
```ts
// ai/domain/ai-provider.ts (mudança)
export const AI_REQUEST_TYPES = ['summary', 'questions', 'essay_grading', 'classification', 'cards',
  'paper_extraction', 'error_tutoring'] as const;
export type AIRequestReferenceValue = string | number | null | ReadonlyArray<string>;
export type AIRequestInput = {
  type: AIRequestType; prompt: string;
  reference: Readonly<Record<string, AIRequestReferenceValue>>;
};

// error-tutor/domain/candidates.ts
export const MAX_TUTORING_QUESTIONS = 10;
export const TUTORING_WINDOW_DAYS = 30;
export type TutoringOutcome = 'wrong' | 'blank' | 'correct_guess' | 'correct_doubt';
export type TutoringAnswer = {
  answerId: string; questionId: string; answeredAt: Date;
  correct: boolean | null; confidence: ConfidenceLevel | null;
  question: { annulled: boolean; outdated: boolean; preliminaryKey: boolean };
};
export type TutoringCandidate = { questionId: string; answerId: string; answeredAt: Date; outcome: TutoringOutcome };
/** Outcome that qualifies an answer for the tutor, or null (docs/04 § Criação automática de cartões; Q9, Q10). */
export function tutoringOutcome(answer: Pick<TutoringAnswer, 'correct' | 'confidence' | 'question'>): TutoringOutcome | null;
export function selectTutoringCandidates(
  answers: ReadonlyArray<TutoringAnswer>, alreadyTutored: ReadonlySet<string>, now: Date,
): ReadonlyArray<TutoringCandidate>;
export type SelectionError = 'empty' | 'too_many' | 'unavailable';
export function validateTutoringSelection(
  questionIds: ReadonlyArray<string>, candidates: ReadonlyArray<TutoringCandidate>,
): { ok: true; value: ReadonlyArray<TutoringCandidate> } | { ok: false; error: SelectionError };

// error-tutor/domain/input-pack.ts
export const ERROR_TUTOR_SKILL = 'error-tutor';
export const ERROR_TUTOR_SKILL_VERSION = '1.0.0'; // igual ao frontmatter do SKILL.md (CA-6)
export type PackedTopic = { topicId: string; topicName: string; classifiedSubtopic: string | null; subtopics: ReadonlyArray<string> };
export type PackedQuestion = {
  /** 1-based order in the pack, the "Questão N" of the messages. */
  order: number; id: string; examBoard: string; agency: string | null; year: number | null; position: string | null;
  format: QuestionFormat; baseText: string | null; statement: string; options: ReadonlyArray<QuestionOption> | null;
  answerKey: string; outcome: TutoringOutcome; answer: string | null; sourceKey: string | null; number: number | null;
  topics: ReadonlyArray<PackedTopic>;
};
export function buildErrorTutoringInput(pack: ReadonlyArray<PackedQuestion>, skillVersion: string): string;

// error-tutor/domain/validation.ts
export type ErrorTutoring = { /* espelha errorTutoringSchema */ };
export type TutoringIssue = { order: number | null; message: string };
export type SubtopicIndex = ReadonlyMap<string /* `${topicId}\u0000${name}` */, string /* subtopic id */>;
export type ValidatedTutoring = {
  items: ReadonlyArray<{ questionId: string; order: number; explanationMd: string;
    cards: ReadonlyArray<{ index: number; front: string; back: string; topicId: string; subtopic: string }>;
    outdated: { reason: string; replacedBy: string } | null }>;
};
export function validateErrorTutoring(
  k: ErrorTutoring, pack: ReadonlyArray<PackedQuestion>,
): { ok: true; value: ValidatedTutoring } | { ok: false; issues: ReadonlyArray<TutoringIssue> };
/** Only the checked cards (`${questionId}:${index}`); back gets the source suffix (Q6). */
export function toConceptCardDrafts(
  v: ValidatedTutoring, subtopics: SubtopicIndex, checked: ReadonlySet<string>,
): ReadonlyArray<ConceptCardDraft>;
export function composeOutdatedSnippet(
  q: Pick<PackedQuestion, 'sourceKey' | 'number'>, outdated: { reason: string; replacedBy: string }, now: Date,
): string | null;
```

```ts
// error-tutor/actions/error-tutoring-schema.ts
const text = (max: number) => z.string().trim().min(1).max(max);
const source = z.strictObject({ citation: text(200), certainty: z.enum(['confirmed', 'uncertain']) });
const conceptCard = z.strictObject({
  topic_id: text(60), subtopic: text(200), front: text(200), back: text(400),
  citation: text(200).nullable(), // Q6
});
export const errorTutoringSchema = z.strictObject({
  schema_version: z.literal(1),
  items: z.array(z.strictObject({
    question_id: z.uuid(),
    why_correct: text(3_000),
    options: z.array(z.strictObject({
      letter: z.enum(['A', 'B', 'C', 'D', 'E']), verdict: z.enum(['correct', 'wrong']), why: text(1_500),
    })).nullable(),
    true_false: z.strictObject({ key: z.enum(['C', 'E']), exact_point: text(1_500) }).nullable(),
    sources: z.array(source).max(5),
    source_unknown: z.boolean(),
    outdated_suggestion: z.strictObject({ reason: text(500), replaced_by: text(200) }).nullable(),
    cards: z.array(conceptCard).max(3),
  })).min(1).max(10),
});
export function parseErrorTutoring(raw: string): PayloadParse<ErrorTutoring>; // mesmo formato de parsePaperExtraction

// formulários
export type TutoringFormState =
  | { status: 'idle' }
  | { status: 'error'; message: string; issues?: ReadonlyArray<TutoringIssue> }
  | { status: 'imported'; created: number };
```

**`index.ts` do módulo `error-tutor`:** leitores `getTutoringSelection`, `getTutoring`, `getTutorAvailability`; ações `startErrorTutoring`, `submitErrorTutoring`, `confirmErrorTutoring`, `discardErrorTutoring`; componentes `TutoringSelection`, `TutoringRequestView`; `tutorHref`, `tutoringHref`; a função pura `tutoringOutcome` (para a página da prática decidir o link).

**Fluxos.** *Gerar:* Zod da seleção → `requireUser` → modo (`readAIMode`) → candidatas (leitura) → `validateTutoringSelection` → `readPackQuestions` → `buildErrorTutoringInput` → `createAIProvider(...).start` → `redirect`. *Conferir:* modo → `saveManualResponse` → `parseErrorTutoring` → `readPackQuestions` (ids de `reference.question_ids`) → `validateErrorTutoring` → estado com a prévia. *Importar:* modo → `readAIRequest` (aberta) → `parseErrorTutoring(raw_response)` → `validateErrorTutoring` → `readTutoredQuestionIds` (sobreposição) → `readSubtopicIndex` → `toConceptCardDrafts` (caixas marcadas do formulário) → `importErrorTutoring` → `revalidatePath('/review')`, `/questions/tutor`.

### 5.3 Banco
Migração `supabase/migrations/<timestamp>_error_tutoring.sql`, aditiva (o código em produção não usa o valor nem a função):

```sql
-- Error tutor (SPEC-018): request type and the atomic write of the concept cards it creates.
alter type ai_request_type add value 'error_tutoring';
```

**Função `import_error_tutoring(p_ai_request_id uuid, p_cards jsonb) returns int`** (ADR-021): `language plpgsql`, `security invoker`, `search_path = public, pg_temp`; `execute` revogado de `public`, `anon` e `service_role` e concedido a `authenticated`. Numa transação:
1. `select … from ai_requests where id = p_ai_request_id and status = 'awaiting_response' and type = 'error_tutoring' for update`; sem linha (inexistente, alheia pela RLS, outro tipo ou fechada) → `GB001`, como `import_question_batch`. A comparação com o valor novo do enum fica dentro do corpo da função, que só roda depois da migração (o valor não é usado na mesma transação em que é criado).
2. `p_cards` que não é lista → `22023`; cada elemento precisa ser objeto com `subtopic_id`, `front` e `back` em texto → `22023`. Lista vazia é aceita.
3. `insert into cards (type, subtopic_id, front, back, source, created_at)` com `type = 'concept'`, `source = 'ai_manual'`, `user_id` pelo padrão `auth.uid()`, demais colunas pelos padrões (cartão novo) e `created_at = now() + (n − 1) × 1 ms` pela ordem recebida, para a fila (ordem por criação) manter a ordem das questões e dos cartões.
4. `update ai_requests set status = 'imported', imported_at = now()`.
5. Devolve a quantidade inserida. Violação de FK ou de `check` desfaz tudo.

Sem regra de negócio na função (qual cartão, qual subtópico, qual verso: tudo vem do domínio). **RLS:** nada muda; `owner_cards` e `owner_ai_requests` recortam. **Índices:** nenhum; a leitura das já tutoradas filtra `ai_requests` por `user_id` (`idx_ai_requests_user`) e pelo tipo, poucas linhas por usuário. **Visões:** nenhuma muda. **Catálogo:** sem tabela nova; `rls.test.sql`, `public-tables.ts` e o `check:prod` não mudam. **pgTAP:** `supabase/tests/error_tutoring.test.sql` (CA-16, CA-17), com usuários fictícios em `auth.users`.

Com Q5 (b) ou (c), esta seção muda (função `security definer` ou tabela nova); ver a pergunta.

### 5.4 Interface
- **`/questions/tutor`** (`PageSection`s): "Escolher questões" (formulário `POST` com `CheckboxField`s, contador, "Gerar pacote"; `?q=` pré-marca); "Pacotes em aberto" (lista com link e data); "Tutorias importadas" (últimas 20, com data e quantidade de questões). Estados: vazio (`EmptyState`), modo `off`/`api` (`Notice` `info`, sem formulário), erro de leitura (`Notice` `error` "Não foi possível carregar suas respostas."), erro de seleção no topo do formulário em `role="alert"`.
- **`/questions/tutor/[requestId]`**, aberta: (1) "Use a skill error-tutor no Claude e cole este pacote" com o pacote em `<pre>` e `CopyButton`; (2) `TextareaField` "Resposta do Claude" e "Conferir"; (3) prévia (CA-19, CA-20) com "Importar N cartões" (primário) e "Descartar" (secundário, com `ConfirmDialog` quando há JavaScript e `?confirm=discard` sem ele). Importada: resumo e explicação só para leitura (CA-21). Descartada: `Notice` "Esta tutoria foi descartada." com link para a seleção. Inexistente ou alheia: 404.
- **Correção da prática:** link de texto "Explicar com o tutor" depois do aviso de cartão (CA-22).
- **Banco (`/questions`):** link "Tutor de erros" ao lado de "Praticar" (secundário), oculto no modo `off`.
- Nenhum componente novo no design system: `PageSection`, `CheckboxField`, `TextareaField`, `CopyButton`, `Notice`, `Tag`, `EmptyState`, `ConfirmDialog`, `Button`, `CommentaryMarkdown` (já exportado pelo `index.ts` de `questions`). Ícones com texto ao lado (não só cor). 360 px: o pacote e a explicação rolam dentro do próprio bloco.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 04, § Criação automática de cartões:** linha nova "Tutor de erros (questão errada, em branco ou certa com chute ou dúvida, a pedido do usuário, via skill) → 1 a 3 cartões `concept` por questão, com a fonte no verso; nenhum quando a skill sugere que a questão está desatualizada". E: "A explicação do tutor fica na conta de quem pediu; não vira comentário da questão." (texto final conforme Q5, Q6, Q9 e Q10).
- **Doc 03:** valor `error_tutoring` em `ai_request_type`; função `import_error_tutoring`; migração na lista; `ai_requests.reference` do tutor (`skill`, `skill_version`, `question_ids`, `answer_ids`).
- **Doc 02, § Modos de IA:** a linha do ADR-022 ("no modo manual, as instruções podem vir de uma skill versionada; a plataforma gera o pacote de entrada e importa a saída"), pendente desde 2026-11-30.
- **Doc 06:** `error-tutor` na lista de módulos.
- **Doc 07:** casos do domínio (janela de 30 dias na virada em Brasília, desfechos que entram e saem, limite de 10, subtópico pelo par assunto e nome, cada alternativa explicada, desatualizada sem cartão, citação do cartão entre as fontes, verso com a fonte) e a jornada 12.
- **Doc 08:** tutor de erros → error tutor (`error-tutor`, `error_tutoring`); tutoria → tutoring; pacote de entrada → input pack; desfecho da resposta → tutoring outcome; ponto exato (C/E) → exact point; fonte confirmada / não confirmada → `confirmed` / `uncertain`; citação → citation; sugestão de desatualizada → outdated suggestion; candidata à tutoria → tutoring candidate.
- **ADR-017 § 6** (se Q6 = a): acrescentar "Exceção: o tutor de erros (SPEC-018) cria cartões pessoais a partir de uma questão oficial respondida pelo próprio usuário, com a fonte declarada em cada cartão e o selo de fonte não confirmada quando for o caso; esses cartões nunca viram referência." Como o ADR-017 está `proposto`, o texto entra antes da aceitação; se ele já estiver aceito, um ADR novo o emenda.
- **ADR-022:** nota no cabeçalho de que o item 3 (registro em `ai_requests` na importação do arquivo da prova) foi substituído pelo ADR-026 item 5 (§ 8.3, D-7). Decisão do dono.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod e `parseErrorTutoring`; `validateErrorTutoring` (cada errada explicada, C/E, assunto e subtópico pelo par, desatualizada sem cartão, fontes e citação); `toConceptCardDrafts` (subtópico "Java", verso com fonte, só marcados); `selectTutoringCandidates` (bordas da janela em Brasília, desfechos, exclusões, uma linha por questão); `validateTutoringSelection`; `buildErrorTutoringInput` (determinismo, sem dado pessoal); exemplo e frontmatter da skill; `skills:pack` (Q8) | CA-1 a CA-9, CA-11 |
| Componente | `TutoringSelection` (contador, limite, `?q=`, vazio, modo `off`), `TutoringPreview` (vereditos com texto, selo de fonte, caixas dos cartões, sugestão com cópia), `TutoringRequestView` (estados aberta, importada, descartada), `AnswerFeedback` com e sem `tutorHref` | CA-13, CA-19, CA-20, CA-22, CA-23 |
| Integração | Seleção (isolamento, já tutoradas), gerar, conferir, importar (nenhuma escrita em referência, ordem, sobreposição), falha atômica, descartar, modo `off`, cartões na fila, no retrato e na retenção | CA-10, CA-12 a CA-16, CA-18, CA-21, CA-22 |
| pgTAP | `error_tutoring.test.sql`: enum, privilégios, GB001, 22023, lista vazia, desfazer, isolamento | CA-16, CA-17 |
| E2E | **Jornada 12** (`journey-12-error-tutor.spec.ts`, usuário descartável, respostas por fábrica); a jornada 2 só confere o link na correção; jornadas 3 e 11 continuam verdes | CA-23, CA-24 |

## 7. Plano de implantação e riscos

### 7.1 Implantação
1. Banco local: migração, `npm run db:reset`, `npm run db:test`, `npm run db:types`.
2. Domínio, `data/`, `actions/`, interface e skill, com os testes da § 6; revisão de código.
3. **Antes do merge, o dono aplica a migração no remoto** (`npm run db:push`) e roda `npm run db:test:remote`. A migração é aditiva (valor de enum e função nova).
4. Merge → Vercel. O dono roda `npm run skills:pack` e instala `dist/skills/error-tutor.zip` no Claude.

### 7.2 Riscos e alternativas descartadas
- **Fonte inventada pela IA.** O esquema obriga a certeza por fonte e a citação por cartão; a incerta aparece marcada no verso e na prévia; ninguém verifica a fonte automaticamente. Mitigação parcial, a aceitar com Q6.
- **Cartão ruim sem saída.** Não há edição nem exclusão de cartão (SPEC-023 Q11). A caixa por cartão na prévia (Q12) é a defesa barata; um cartão ruim importado fica na fila até existir a exclusão.
- **Cartão de questão que vira desatualizada depois.** O cartão `concept` não guarda a questão de origem (o `question_id` está reservado ao cartão `question`), então a suspensão derivada não o alcança. O verso traz a norma citada com versão, o que limita o dano. Ligação só pela trilha (`ai_requests.reference`). Q13.
- **Fila de novos com acúmulo.** Com a carga retroativa da SPEC-023 (Q1 de lá), pode haver muitos novos à frente; os cartões do tutor, criados depois, esperam a vez (Q11). Cada tutoria cria até 30 cartões, e o cartão `question` da mesma resposta já existe: a mesma dúvida rende de 2 a 4 cartões.
- **Retenção média e domínio.** Os cartões do tutor contam no assunto do subtópico depois da primeira revisão (regra existente). Um assunto com muitos cartões do tutor tem o domínio mais influenciado pela retenção desses cartões. Aceito: é a regra do doc 04.
- **Subtópico com o mesmo nome em dois assuntos** ("Java" em `pdpj_stack` e `linguagens_poo`): resolvido pelo par assunto e nome (CA-4). Renomear um subtópico no seed cria linha nova e deixa a antiga (o seed casa por `(topic_id, name)` e não apaga): o cartão continua apontando para a antiga, que segue existindo (ADR-017, Consequências).
- **Pacote enviado a serviço externo.** O pacote leva texto de prova oficial e as respostas do usuário; não leva identificação (CA-11). Quem cola no Claude é o próprio usuário.
- **Valor de enum novo.** `alter type … add value` não pode ser desfeito sem recriar o tipo; é aditivo e não quebra o código em produção.
- Descartadas: reaproveitar o tipo `cards` em `ai_request_type` (a saída é mais que cartões; a auditoria quer distinguir, ADR-022 item 7); gravar a explicação como comentário global (Q5 b); tabela nova de explicações (Q5 c); assunto e subtópico no nível do item (a versão aprovada os pedia, mas sem uso depois de Q5: o que importa é o subtópico de cada cartão); pôr o tutor dentro de `questions` (dependência circular entre domínios) ou de `review` (o módulo da fila offline cresceria com telas e regras que não são de revisão).

## 8. Perguntas em aberto

### 8.1 Respondidas pelo dono em 2026-11-30 (versão aprovada)
| # | Pergunta | Resposta | Situação nesta revisão |
|---|---|---|---|
| Q1 | Implementar antes ou depois do módulo 3 | Depois | **Cumprida**: a SPEC-023 está concluída e a fila já mostra cartões `concept`. |
| Q2 | A explicação preenche `questions.commentary_md` vazio? | Sim, só se vazio | **Reaberta em Q5**: a aplicação não grava mais em `questions` (SPEC-007). |
| Q3 | Janela de 30 dias e máximo de 10 questões | 30 e 10 | Mantida. |
| Q4 | Cartão com fonte `uncertain` é importado? | Sim, com a ressalva no verso | Mantida; o formato da ressalva vai para Q6. |

### 8.2 Novas
| # | Pergunta | Opções | Recomendação e consequência | Bloqueia? |
|---|---|---|---|---|
| Q5 | Onde fica a explicação do tutor? | (a) **Na conta de quem pediu**: guardada na resposta colada (`ai_requests`), mostrada na página da tutoria, com link a partir da correção. (b) **Como comentário da questão, para todos**, como na versão aprovada: exige ADR novo que reveja o ADR-014 § A.2 e o ADR-017 § 7, e gravação por função `security definer` ou pela carga do dono (SPEC-022 fase 2). (c) **Tabela pessoal nova** de explicações por questão. | **(a)**: funciona com as regras atuais, sem tabela nova nem ADR; a conta de teste não vê texto da IA do dono. Consequência: a correção da prática não mostra a explicação no próprio corpo, só o link. (b) mexe em segurança para um ganho pequeno com dois usuários; (c) traz tabela, RLS e catálogo para algo que (a) já resolve. | **Sim** |
| Q6 | O tutor pode criar cartões de conceito pela IA, se a regra proposta diz "só a partir de resumo aprovado" (ADR-017 § 6, SPEC-010 Q-13, ainda sem resposta)? | (a) **Sim, como exceção pessoal**: cada cartão leva a fonte no verso ("(Fonte: …)" ou "(Fonte não confirmada)") e o ADR-017 ganha a exceção (§ 5.5). (b) **Só cartões com fonte confirmada**; os demais ficam fora. (c) **Tutor sem cartões**: só explicação. (d) **Esperar** o ADR-017 e a SPEC-012. | **(a)**: os cartões são do usuário, nascem de questão oficial que ele errou e nunca viram referência; a fonte em cada cartão aproxima a regra da Q-13. (b) perde a maior parte dos cartões no começo, porque a IA marca muita fonte como incerta; (c) tira metade do valor da spec; (d) adia sem prazo. **Responder também a Q-13 da SPEC-010**, que hoje está em aberto. | **Sim** |
| Q7 | O que fazer com a sugestão de desatualizada, já que a aplicação não marca mais? | (a) Mostrar o aviso e o botão "Copiar para o arquivo da prova", com o trecho pronto (`source_key`, número, motivo, norma, data). (b) Só o aviso. | **(a)**: o dono atualiza o arquivo na pasta privada e recarrega pelo script (quando a SPEC-022 fase 2 existir); custa um `CopyButton`. A conta de teste também vê o botão, sem efeito. | Não |
| Q8 | `skills:pack`, a pasta `ai/skills/` e o teste dos exemplos são da SPEC-017, que não foi implementada. Quem cria? | (a) Quem for implementado primeiro cria a base; a outra só acrescenta a própria skill. (b) Implementar a SPEC-017 antes desta. | **(a)**: nenhuma regra da SPEC-018 depende da correção de discursivas; o script é o mesmo. | Não |
| Q9 | Resposta **em branco** entra no tutor? | (a) Sim, como erro. (b) Não (versão aprovada). | **(a)**: a SPEC-023 (Q4) já trata o branco como "não sei" e cria cartão; é onde a explicação mais ajuda. | Não |
| Q10 | Questão de prova com **gabarito preliminar** entra no tutor? | (a) Não, até a prova ficar definitiva. (b) Sim, com o aviso "Gabarito preliminar" no pacote e na prévia. | **(a)**: a explicação justificaria um gabarito que pode mudar; coerente com o doc 04 (sem cartão automático em preliminar). | Não |
| Q11 | Onde os cartões do tutor entram entre os novos da fila? | (a) Como hoje: por ordem de criação, atrás dos novos mais antigos. (b) Na frente dos novos. | **(a)**: nenhuma mudança na fila, no retrato offline nem na sincronização. Se houver muitos novos esperando (carga retroativa), os do tutor demoram a aparecer; (b) muda a regra da fila e o retrato. | Não |
| Q12 | Como evitar ou tirar um cartão ruim, se não há edição nem exclusão (SPEC-023 Q11)? | (a) Caixa por cartão na prévia, marcada por padrão; depois de importado, fica. (b) (a) mais "Excluir cartão" na revisão para cartões `concept`. (c) Nenhum controle. | **(a)**: evita a maior parte dos cartões ruins sem mexer na revisão online e offline; (b) exige regra nova na fila offline (cartão some entre retrato e envio) e fica melhor numa spec da revisão. | Não |
| Q13 | Cartão do tutor de questão que depois vira desatualizada ou anulada | (a) Continua na fila (ligação só pela trilha de `ai_requests`). (b) Sai da fila: exige guardar a questão de origem no cartão (coluna nova em `cards` e mudança na suspensão derivada). | **(a)**: o verso cita a norma com versão; o caso é raro e (b) mexe na tabela `cards` e no retrato offline. | Não |

**Respostas do dono (2026-12-21):** aceitas todas as recomendações de Q5 a Q13, ou seja, a opção **(a)** em cada uma. As menções a "conforme Q…" nesta spec valem com essa opção. A resposta a Q6 também responde a Q-13 da SPEC-010: opção (a), cartão de conceito por IA só a partir de resumo aprovado, **com a exceção do tutor de erros**. Não restam perguntas em aberto.

### 8.3 Divergências entre documento e código
| # | Onde | Divergência | Encaminhamento |
|---|---|---|---|
| D-1 | Versão aprovada (CA-6, § 5.3) × migração `20261203000000` | Gravava `questions.commentary_md` e `commentary_source` com `security invoker`; `authenticated` não tem `update` em `questions`. | Q5. |
| D-2 | Versão aprovada (CA-8) × SPEC-006 Emendas 2 e 3 | Link para `/questions/papers/<id>?mark=` com formulário de marcação; o detalhe da prova é só leitura. | Q7; CA-20. |
| D-3 | Versão aprovada (§ 5.1) × `src/modules/ai` | Citava `submitAIResponse`, `discardImport` e `PromptBox` da SPEC-006; o código tem `createAIProvider`, `saveManualResponse`, `discardAIRequest`, `readAIRequest`, `listOpenAIRequests`, `readAIMode` e nenhum consumidor. | Desenho novo usa o que existe. |
| D-4 | `AIRequestInput.reference` (`Record<string, string \| number \| null>`) | Não aceita a lista `question_ids` que o ADR-022 e esta spec gravam. | Alterar o tipo (§ 5.2). |
| D-5 | `ai_request_type` e `AI_REQUEST_TYPES` | Não têm `error_tutoring` (só `paper_extraction` foi acrescentado). | Migração e constante (§ 5.3). |
| D-6 | SPEC-017 (aprovada, não implementada) | `skills:pack`, `ai/skills/`, `tests/skills/` e `fflate` não existem. | Q8. |
| D-7 | Cabeçalho da versão aprovada e da SPEC-017 × ADR-022 | As specs dizem "ADR-022 (proposto)"; o arquivo do ADR diz **aceito** desde 2026-11-30. O item 3 do ADR-022 (registro em `ai_requests` na importação da prova) foi substituído pelo ADR-026 item 5 (a carga não escreve em `ai_requests`), mas o ADR-026 só declara substituir partes do ADR-023 e do ADR-021. | Corrigido aqui; a nota no ADR-022 e o cabeçalho da SPEC-017 ficam para o dono (§ 5.5). O ADR-022 **não precisa ser aceito de novo** nem emendado para esta spec: os itens que ela usa (1, 2, 4 a 7) continuam valendo. |
| D-8 | Versão aprovada | Citava o ADR-005, substituído pelo ADR-014. | Corrigido. |
| D-9 | Versão aprovada (CA-6 "subtópico resolvido pelo nome") × seed | "Java" existe em `pdpj_stack` e em `linguagens_poo`; só `(topic_id, name)` é único. | Cartão leva `topic_id` (CA-4). |
| D-10 | Versão aprovada (módulo `review` "novo", `card-types.ts` a criar) | O módulo existe; `ConceptCardDraft` já está em `review/domain/card-types.ts`, com `source`. | Reaproveitado. |
| D-11 | Doc 04 § Criação automática de cartões × ADR-017 § 6 (proposto) | A tabela ainda tem "Botão 'gerar cartões' no resumo → cartões `concept` via IA manual", sem a condição de resumo aprovado. | Fora desta spec (SPEC-012); registrar junto com Q6. |
| D-12 | Doc 02 § Modos de IA | Sem a linha do ADR-022 (consequência pendente desde 2026-11-30). | § 5.5. |
| D-13 | Versão aprovada × SPEC-023 Q4 e doc 04 | Excluía respostas em branco; o branco cria cartão `question`. | Q9. |
| D-14 | Versão aprovada × doc 04 (preliminar) | Não tratava gabarito preliminar. | Q10. |
| D-15 | Versão aprovada ("Editar cartão … módulo 3") × SPEC-023 Q11 (a) | O módulo 3 deixou edição e exclusão de fora; ninguém as tem. | Q12. |
| D-16 | Versão aprovada ("Modo `off`: a tela mostra 'A IA está desligada'") × ADR-022 item 1 ("telas ocultas") | Leitura combinada: links ocultos; quem abre a rota direto vê o aviso. | CA-13. |
| D-17 | SPEC-006 § 10.3 e § 10.10 | Ainda dizem que o tutor "leva à tela de marcação" (CA-68), retirada pela Emenda 2. | Texto histórico da emenda; sem mudança aqui. |
| D-18 | Versão aprovada (CA-9 "como CA-21 da SPEC-006") | A parte de tela do CA-21 saiu com a Emenda 2. | Critérios descritos diretamente (CA-14, CA-15). |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-11 | Renumeração (era a SPEC-009 da linha de 2026-11-30; ADR-016 passou a ADR-022), sem mudança de conteúdo. |
| 2026-12-21 | Revisão pelo `arquiteto` antes de qualquer código, depois das SPEC-006 (Emendas 2 e 3), 007, 019, 021, 022 e 023; volta a `rascunho`. (1) A explicação deixa de ir para `questions.commentary_md` (referência só de leitura) e fica na conta do usuário (Q5). (2) Sai o link de marcação de desatualizada; entra o trecho para copiar ao arquivo da prova (Q7). (3) Conflito com o ADR-017 § 6 e a SPEC-010 Q-13 registrado (Q6); cada cartão passa a citar a fonte (`citation`). (4) Módulo novo `error-tutor`, para evitar dependência circular entre `questions` e `review`; reaproveita o módulo `ai` real e o `ConceptCardDraft` existente. (5) Esquema: cartão com `topic_id` e `citation`; saem `topic_id` e `subtopic` do item. (6) `import_error_tutoring` só grava `cards` e fecha a solicitação, com `created_at` em ordem e lista vazia aceita. (7) Interação com SPEC-023/021/019 conferida: nenhuma mudança em `review` (CA-21). (8) Perguntas Q5 a Q13; Q1 cumprida, Q2 reaberta. (9) Divergências D-1 a D-18. (10) CA-1 a CA-24 substituem os antigos CA-1 a CA-10; jornada E2E 12 nova. |
| 2026-12-21 | Perguntas Q5 a Q13 respondidas pelo dono (todas na opção (a)). Aguarda aprovação. |
| 2026-12-21 | Aprovada pelo dono; implementação iniciada. |
| 2026-12-21 | Ajustes de contrato na implementação do domínio, sem mudança de comportamento aprovado: `parseErrorTutoring` devolve `TutoringParse` (mensagens próprias; o erro de tamanho pede menos questões); `ValidatedTutoring` leva a explicação estruturada e a citação de cada cartão (CA-19), com `composeCardBack` à parte e índice de cartão a partir de 1. |
| 2026-12-21 | Ajustes da revisão de código, sem mudança de comportamento aprovado: a explicação importada usa os mesmos campos e o mesmo componente da prévia, com veredito em ícone e texto (sai `composeTutoringExplanation`); a regra do link da correção vai para `actions/get-correction-tutor-href.ts`, com teste. |
| 2026-12-21 | Concluída: unitários, integração, pgTAP e E2E com os critérios cobertos; revisão de código sem bloqueantes. |
