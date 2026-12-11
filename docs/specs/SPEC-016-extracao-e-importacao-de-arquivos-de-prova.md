# SPEC-016 — Extração de provas por skill e importação dos arquivos de prova

**Status:** aprovada · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-11
**Módulo:** `.claude/skills/exam-extractor/` (nova), `src/modules/questions` (importador), `scripts/`, `tools/question-bank/` (scripts genéricos, ADR-025) · **ADRs relacionados:** ADR-002, ADR-007, ADR-021, [ADR-022](../adr/ADR-022-skills-de-estudo-no-modo-manual.md), [ADR-023](../adr/ADR-023-arquivos-de-prova-como-area-de-preparacao.md), [ADR-025](../adr/ADR-025-banco-de-questoes-fora-do-repositorio-publico.md) (propostos)

> **Relação com a [SPEC-022](SPEC-022-carga-do-banco-de-questoes.md) (aprovada em 2026-12-11).** A importação pela aplicação (CA-9 a CA-11) e a atualização por reimportação na aplicação (CA-12 a CA-15) deixaram de valer com a Emenda 2 da SPEC-006 e passam a ser substituídas pela carga por script local (`npm run questions:load`), feita pelo dono do banco (ADR-026, proposto). Quando a SPEC-022 for aprovada, ela também assume `examPaperFileSchema`, `bank:migrate-schema`, `examPaperToBatch` e `papers.source_key` (mesma forma), e o `bank:validate` vira `questions:load -- --check`. Continuam aqui: a skill `exam-extractor` (modos extrair e classificar, relatório), o JSON Schema gerado para o `flatten.py`, o teste do exemplo da skill e a mudança dos scripts Python para `tools/question-bank/`. A Q1 abaixo (fonte não oficial com aviso) é anterior ao ADR-018, que exige fonte oficial; ver a Q1 da SPEC-022.

## 1. Objetivo
Transformar em skill do Claude Code o fluxo que gerou as 900 questões de `data/question-bank` (configs por prova, `layout.py`, `build_mc.py`, `build_cebraspe.py`, `keys.py`, `check_fidelity.py`, `flatten.py`) e criar o caminho que falta: do arquivo de prova até o banco, pela mesma validação, prévia, amostra e função de importação da SPEC-006. Inclui classificar por assunto as provas já extraídas (hoje com `topic_ids` vazio) e levar ao banco as mudanças oficiais posteriores (gabarito definitivo, anulação, desatualizada).

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Importação manual e assistida, uma prova por lote; validação, amostra, atomicidade | SPEC-006 § 3, § 4.1, § 4.2; ADR-021 | O arquivo de prova é convertido no mesmo `PaperBatch` e passa pelas mesmas funções (ADR-023). |
| Questões só no banco depois de importadas (P3) | SPEC-006 § 2.1 | O arquivo é área de preparação (ADR-023). |
| Assuntos gerais e questões com figura ficam fora | SPEC-006 § 2, decisão o | O conversor manda essas questões para `skipped` (`general_topic`, `figure`). |
| Só provas oficiais, gravando `source_url` https; não copiar de agregadores | SPEC-006 § 5.6; Zod de § 5.2 | **Conflito com os arquivos atuais** (pergunta Q1). |
| Só cargos de TI | SPEC-006 § 5.5; ADR-020 | **Conflito** com `trt4-2022-tecnico-administrativa` (pergunta Q3). |
| Estado do gabarito, desatualizada | SPEC-006 § 10 (Emenda 1) | O arquivo já tem `answer_key.status`; ganha `outdated` por questão. |
| Skills no modo manual; saída validada pelo Zod do importador; exemplo testado | ADR-022 | A1 registra `ai_requests` na importação. |
| Conteúdo fictício em exemplos e fixtures; caminho do banco por argumento | ADR-025 | A skill nunca escreve no repositório público. |

## 3. Escopo
**Dentro:**
- **Skill `exam-extractor`** (`.claude/skills/exam-extractor/SKILL.md`, instruções em português, frontmatter com `name`, `description` e `version`), com dois modos:
  - **extrair**: entrada = PDF do caderno e do gabarito (e, se houver, gabarito preliminar e documento de recursos), caminho do banco (`--bank` ou `GABARITA_QUESTION_BANK_DIR`); cria ou ajusta `tools/config/<id>.json` no banco, roda os scripts, confere fidelidade, classifica, roda `flatten.py` e `npm run bank:validate`, e escreve `papers/<id>.json`.
  - **classificar**: entrada = arquivo de prova existente; preenche `topics` de cada questão sem tocar no texto.
  - Nos dois modos, termina com o **relatório obrigatório** (§ 5.4): estado do gabarito, anuladas, questões com `answer_changed_from`, candidatas a desatualizada (padrões da Emenda 1, só sugeridas), classificação com grau de confiança e a lista "Conferir manualmente". Nunca inventa gabarito: o que não leu fica `answer: null` com `needs_manual_check`, e `validate` recusa importar enquanto houver pendência.
- **Formato `exam_paper` 1.1** em Zod (`examPaperFileSchema`), fonte do JSON Schema gerado (`npm run bank:schema -- --bank <dir>`) e script de migração 1.0 → 1.1 (`npm run bank:migrate-schema -- --bank <dir>`), que só acrescenta campos nulos.
- **Validação do banco em lote:** `npm run bank:validate -- --bank <dir>` roda o Zod e as regras do domínio que não dependem do banco de dados (numeração, formato × gabarito, assuntos conhecidos da taxonomia em `data/seed/`).
- **Importador do arquivo de prova** na aplicação: em `/questions/import`, opção "Importar arquivo de prova (.json)"; conversão `examPaperToBatch`; mesma prévia, amostra e confirmação da SPEC-006 (CA-15 a CA-22).
- **Atualização por reimportação:** arquivo cuja prova já existe (`papers.source_key`) mostra a prévia de **mudanças permitidas** (estado do gabarito, gabarito e anulação de questão, marca de desatualizada) e as aplica numa função atômica, que também regrava `answers.correct` do usuário nas questões cujo gabarito mudou.
- Teste unitário do exemplo da skill contra o esquema (ADR-022).

**Fora:**
- Rodar a extração dentro da aplicação ou na Vercel (só no Claude Code local).
- Questões com figura e de assunto geral (seguem a SPEC-006).
- Importar a discursiva do arquivo (`essay`) em `essay_prompts`: vai para a SPEC-017 (pergunta Q7).
- Corrigir enunciado ou alternativa de questão já importada (SPEC-006, p).
- Mover os arquivos de `data/question-bank` e reescrever o histórico (Etapa 0, ADR-025), que é pré-requisito, não entrega desta spec.

## 4. Critérios de aceite
Fixtures: banco fictício `tests/fixtures/question-bank/` com a prova **P1** (banca `fcc`, órgão "TRT-99", 2024, 6 questões múltipla escolha: 1 e 2 de assunto geral, 3 anulada, 4 com figura, 5 e 6 técnicas; um texto-base com comando) e **P2** (Cebraspe C/E, 4 itens, dois cargos com caderno comum: 2 itens com `duplicate_of`).

### 4.1 Esquema e validação dos arquivos
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `examPaperFileSchema` aceita P1 e P2 em 1.1 e rejeita: chave desconhecida, `schema_version` diferente de `"1.1"`, `answer` fora de `A`–`E`/`null`, `topics[].confidence` fora de `high`/`medium`/`low`, mais de 3 assuntos, `outdated` sem `reason`. Mensagens com o caminho (`questions[2].topics[0].confidence`). | unitário |
| CA-2 | O JSON Schema gerado por `z.toJSONSchema(examPaperFileSchema)` é determinístico (duas gerações iguais) e aceita os mesmos exemplos; o `flatten.py` valida P1 com ele. | unitário · manual (Python) |
| CA-3 | `bank:migrate-schema` converte um arquivo 1.0 em 1.1 sem mudar nenhum valor existente (comparação campo a campo), acrescentando `topics: []`, `needs_manual_check: null`, `outdated: null` e `agency_kind: "court"`; rodar de novo não muda nada. | unitário |
| CA-4 | `bank:validate`: para cada arquivo, lista os problemas (Zod e coerência: numeração contínua por seção, formato × gabarito, anulada sem gabarito, `topic_id` inexistente ou geral numa questão de seção técnica, `needs_manual_check` pendente, questão válida sem gabarito); código de saída 1 se houver problema; sem `--bank`, erro com instrução. | unitário (executor injetado) |
| CA-5 | O exemplo `.claude/skills/exam-extractor/examples/paper.example.json` (fictício) passa no `examPaperFileSchema` e em `examPaperToBatch` sem problema. | unitário |

### 4.2 Conversão e importação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-6 | `examPaperToBatch(P1, ctx)` produz um `PaperBatch` com `exam_board_id = 'fcc'` (nome da banca mapeado para o id; nome desconhecido é problema `unknown_exam_board`), `agency = "TRT-99"`, `agency_kind` do arquivo, `position = "<position> – <specialty>"`, `exam_id` = `court_id` quando `taxonomy_edition` é verdadeiro e o concurso existe, `answer_key_status` do arquivo, questões 5 e 6 em `questions`, 1 e 2 em `skipped` com `general_topic`, 4 em `skipped` com `figure`, 3 em `questions` anulada sem gabarito. | unitário |
| CA-7 | Texto-base: `base_text` = texto do estímulo (com título, se houver) seguido de linha em branco e do `command`, quando houver; sem estímulo, só o `command`; sem os dois, `null`. Alternativas `{key, text}` viram `{letter, text}`. `topics[].subtopic` vai como nome. | unitário |
| CA-8 | Questão técnica sem nenhum assunto em `topics` é problema bloqueante ("Questão 5: sem assunto; rode a skill no modo classificar"); assunto com confiança `low` vira aviso e a questão entra obrigatoriamente na amostra de conferência. | unitário |
| CA-9 | Na tela `/questions/import`, enviar P1 (arquivo de até 1 MB, `application/json`) cria `ai_requests` com `type = 'paper_extraction'`, `mode = 'manual'`, `prompt = "skill exam-extractor <versão>; arquivo <id>.json; sha256 <hash>"`, `reference = {skill, skill_version, source_key, sha256}`, `raw_response` = conteúdo; e leva à prévia da SPEC-006 (contagens, avisos, amostra). Modo `off`: a opção não aparece. | integração · E2E |
| CA-10 | Confirmar grava como CA-19 da SPEC-006 e preenche `papers.source_key` com o `id` do arquivo. Importar P2 grava os itens sem `duplicate_of` e mostra os 2 duplicados como "Já no banco (prova X, questão Y)" (CA-17 da SPEC-006). | integração · pgTAP |
| CA-11 | Arquivo maior que 1 MB, que não é JSON ou que falha no Zod: mensagem clara, nada gravado além do `raw_response` (como CA-1 da SPEC-006). | integração |

### 4.3 Atualização por reimportação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-12 | Dado P1 importado com `answer_key_status = 'preliminary'`, quando envio P1' (mesmo `id`, estado `final`, questão 5 com gabarito trocado de B para C e `answer_changed_from: "B"`, questão 6 marcada desatualizada), então a prévia mostra "Atualização de prova já importada" com a lista: estado do gabarito Preliminar → Definitivo; questão 5: gabarito B → C; questão 6: marcada como desatualizada (motivo). | unitário (`diffPaperUpdate`) · integração |
| CA-13 | Qualquer mudança fora da lista permitida (enunciado, alternativa, texto-base, assunto, número, questão nova ou removida) bloqueia com "O conteúdo da questão 5 mudou; corrija pelo procedimento do runbook" e nada é aplicado. Arquivo idêntico ao importado: "Nada a atualizar". | unitário · integração |
| CA-14 | Confirmar a atualização chama `apply_paper_update` numa transação: atualiza `papers.answer_key_status`, `questions.answer_key`/`annulled`/`outdated_*` das questões listadas, regrava `answers.correct = (answer = novo gabarito)` nas respostas **do usuário** (não em branco) dessas questões, e fecha a `ai_requests`. Falha em qualquer passo desfaz tudo. Resposta a questão que passou a anulada fica com `correct` inalterado e a questão sai da prática (CA-28 da SPEC-006). | pgTAP · integração |
| CA-15 | Depois da atualização de CA-14, `v_topic_performance` reflete os acertos regravados. | integração |

### 4.4 Skill
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-16 | O `SKILL.md` tem frontmatter válido (`name: exam-extractor`, `description`, `version` semver), instruções em português e as seções obrigatórias: Entradas, Passos, Regras (nunca inventar gabarito; o que não leu vai para `needs_manual_check`; classificar só com ids da taxonomia; não marcar desatualizada sem confirmação), Relatório final, Exemplo. | unitário (lê o arquivo) |
| CA-17 | Ensaio manual: rodar a skill no modo **classificar** em uma prova real do banco local produz o arquivo 1.1 que passa em `bank:validate`, com o relatório de § 5.4. | manual (checklist do PR) |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| skill | `.claude/skills/exam-extractor/SKILL.md`, `examples/paper.example.json`, `reference/report-template.md` | Criar | Instruções, exemplo fictício, modelo do relatório |
| domain | `src/modules/questions/domain/exam-paper-file.ts` (+ teste) | Criar | Tipos do arquivo; `examPaperToBatch`, `diffPaperUpdate`, `EXAM_BOARD_NAME_TO_ID` (CA-6 a CA-8, CA-12, CA-13) |
| domain | `src/modules/questions/domain/bank-validation.ts` (+ teste) | Criar | Regras de `bank:validate` sem banco de dados (CA-4) |
| actions | `src/modules/questions/actions/exam-paper-file-schema.ts` (+ teste) | Criar | `examPaperFileSchema` (CA-1, CA-2, CA-5) |
| actions | `start-paper-file-import.ts`, `confirm-paper-update.ts` (+ `.int.test.ts`); `get-import-preview.ts` | Criar/Alterar | Upload, prévia de importação ou de atualização, confirmação (CA-9 a CA-15) |
| data | `import-batch.ts`, `questions-repository.ts` (+ `.int.test.ts`) | Alterar | `source_key` no lote; `findPaperBySourceKey`; `applyPaperUpdate` (`rpc`) |
| components | `ImportStartView.tsx`, `ImportPreview.tsx`, `PaperUpdatePreview.tsx` (+ testes) | Alterar/Criar | Campo de arquivo; prévia de atualização |
| scripts | `scripts/question-bank/validate.ts`, `generate-schema.ts`, `migrate-schema.ts` (+ testes); `package.json` (`bank:validate`, `bank:schema`, `bank:migrate-schema`) | Criar | CA-2 a CA-4 |
| tools | `tools/question-bank/*.py` | Mover (ADR-025) | Scripts genéricos; recebem `--bank` |
| banco | `supabase/migrations/<timestamp>_paper_source_key_and_update.sql`, `supabase/tests/paper_update.test.sql` | Criar | § 5.3 |
| testes | `tests/fixtures/question-bank/` (P1, P2, P1'), `tests/skills/skill-examples.test.ts` | Criar | Fixtures fictícias; exemplo × esquema |

### 5.2 Contratos
```ts
// exam-paper-file-schema.ts (Zod is the source; JSON Schema is generated)
const confidence = z.enum(['high', 'medium', 'low']);
const fileTopic = z.strictObject({ topic_id: z.string().min(1).max(60), subtopic: z.string().min(1).max(200).nullable(), confidence });
const fileQuestion = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+-q\d{3}$/), number: z.number().int().positive(),
  section: z.string(), subject: z.string().nullable().optional(),
  stimulus_id: z.string().nullable().optional(), command: z.string().nullable().optional(),
  statement: z.string().min(1), options: z.array(z.strictObject({ key: z.enum(['A','B','C','D','E']), text: z.string() })).nullable().optional(),
  answer: z.enum(['A','B','C','D','E']).nullable(), status: z.enum(['valida', 'anulada']),
  status_note: z.string().nullable().optional(), answer_changed_from: z.string().nullable().optional(),
  // ...demais campos 1.0 sem mudança (language, has_table, has_code, has_figure, figures, page, review, duplicate_of)
  topic_ids: z.array(z.string()).optional(),          // 1.0, kept empty; superseded by topics
  topics: z.array(fileTopic).max(3),                  // new in 1.1
  needs_manual_check: z.string().min(1).max(500).nullable(), // new in 1.1
  outdated: z.strictObject({ reason: z.string().min(1).max(500), replaced_by: z.string().min(1).max(200), marked_on: z.iso.date() }).nullable(),
});
export const examPaperFileSchema = z.strictObject({
  schema_version: z.literal('1.1'),
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  agency_kind: z.enum(['court', 'other']),            // new in 1.1
  // ...campos de prova 1.0 sem mudança (court_id, court, year, exam_board, level, position, specialty, format,
  //    answer_key {status: 'definitivo' | 'preliminar', ...}, sources, stimuli, essay, notes...)
  questions: z.array(fileQuestion).min(1).max(200),
});

// exam-paper-file.ts
export type ExamPaperFile = /* z.infer, re-declared as a domain type */;
export const EXAM_BOARD_NAME_TO_ID: Readonly<Record<string, string>>; // 'FCC' → 'fcc', 'Cebraspe' → 'cebraspe', 'Fumarc' → 'fumarc'...
export function examPaperToBatch(file: ExamPaperFile, ctx: ImportContext):
  { ok: true; batch: PaperBatch; sourceKey: string; lowConfidence: ReadonlyArray<number> }
| { ok: false; issues: ReadonlyArray<ImportIssue> };
export type PaperUpdateChange =
  | { kind: 'answer_key_status'; from: AnswerKeyStatus; to: AnswerKeyStatus }
  | { kind: 'answer_key'; number: number; from: string | null; to: string | null }
  | { kind: 'annulled'; number: number; to: boolean }
  | { kind: 'outdated'; number: number; to: { reason: string; replacedBy: string; markedOn: string } | null };
export function diffPaperUpdate(stored: StoredPaper, incoming: PaperBatch):
  { ok: true; changes: ReadonlyArray<PaperUpdateChange> } | { ok: false; blocked: ReadonlyArray<{ number: number; field: string }> };
```
Os valores `valida`/`anulada`/`definitivo`/`preliminar` do formato 1.0 ficam como estão (compatibilidade com 900 questões); os campos novos usam valores em inglês (ADR-007). O conversor faz o mapeamento.

### 5.3 Banco
Migração nova `<timestamp>_paper_source_key_and_update.sql` (depois da Emenda 1):
- `alter table papers add column source_key text unique` (anulável; `check (source_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`), comentário "id do arquivo de prova (ADR-023)".
- `import_question_batch`: `create or replace` com a mesma assinatura, lendo `p_paper ->> 'source_key'` (opcional).
- Função nova `apply_paper_update(p_ai_request_id uuid, p_paper_id uuid, p_changes jsonb) returns int` (`security invoker`, `search_path` fixo, `execute` só para `authenticated`, ADR-021): trava a `ai_requests` aberta, aplica as mudanças da lista fechada, regrava `answers.correct` das respostas não em branco do chamador nas questões com gabarito novo (a RLS de `answers` limita ao dono), fecha a solicitação. Erros `GB001` (solicitação), `GB002` (mudança fora da lista), `23514`.
- RLS: nenhuma tabela nova. pgTAP: coluna e `check`, função (permissão, sucesso, desfazer, só respostas do chamador, anulada).
- Implantação aditiva (coluna anulável, função nova, função com mesma assinatura).

### 5.4 Interface e relatório
- `/questions/import`: dois cartões de ação, "Colar resposta do Claude" (fluxo da SPEC-006) e "Importar arquivo de prova (.json)" com `Field` de arquivo (`accept="application/json"`) e botão "Enviar arquivo"; funciona sem JavaScript (formulário `multipart`).
- Prévia de atualização (`PaperUpdatePreview`): `Notice` informativo "Esta prova já foi importada em <data>; veja o que muda", lista de mudanças em texto, botão "Aplicar atualização" e "Descartar"; bloqueio em `Notice` de erro.
- **Relatório final da skill** (no terminal do Claude Code, em português): (1) prova e caminho do arquivo; (2) gabarito: preliminar/definitivo, data, fonte; (3) anuladas (números e justificativa); (4) `answer_changed_from` (número: antes → depois); (5) candidatas a desatualizada (número, padrão, relevância), **sem marcar**; (6) classificação: por questão, assunto/subtópico e confiança, com as de confiança baixa no topo; (7) "Conferir manualmente": tudo com `needs_manual_check`, reconstrução manual e fidelidade abaixo de 100%; (8) comando para importar.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 03:** `papers.source_key` ("id do arquivo de prova de origem, único; casa o arquivo com a prova na reimportação, ADR-023"); função `apply_paper_update` (parâmetros, lista fechada de mudanças, regravação de `answers.correct` do chamador, erros `GB001`, `GB002`); a migração nova na lista; em "Carga inicial", a frase "O seed não escreve em `papers`…" ganha "As provas entram pela importação da aplicação, a partir do JSON colado (SPEC-006) ou do arquivo de prova (SPEC-016)".
- **Doc 04:** nenhuma regra nova; § Questões desatualizadas (Emenda 1 da SPEC-006) ganha: "Quando o gabarito definitivo chega, a reimportação do arquivo da prova atualiza o estado, os gabaritos e as anulações, e recorrige as respostas já gravadas."
- **Doc 08:** arquivo de prova → paper file (`exam_paper`); chave de origem da prova → `source_key`; atualização por reimportação → paper update; conferir manualmente → `needs_manual_check`; confiança da classificação → classification confidence (`high`, `medium`, `low`); comando (do bloco de questões) → command; skill de extração → `exam-extractor`.
- **Doc 07:** casos "arquivo de prova convertido no mesmo lote", "reimportação só aplica a lista fechada", "regravação das respostas"; comandos `bank:*` na tabela de comandos (não rodam no CI os que exigem `--bank`).
- **Doc 02:** § Modos de IA, conforme ADR-022.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod do arquivo, geração do JSON Schema, migração 1.0 → 1.1, `bank:validate`, `examPaperToBatch`, `diffPaperUpdate`, exemplo da skill, frontmatter e seções do `SKILL.md` | CA-1 a CA-8, CA-12, CA-13, CA-16 |
| Integração | Upload, prévia, importação de P1 e P2, reimportação P1', atualização, efeito no domínio, erros de arquivo | CA-9 a CA-15 |
| pgTAP | `paper_update.test.sql` | CA-10, CA-14 |
| E2E | Jornada 10 ganha "importar arquivo de prova" com P1 e a atualização P1' | CA-9, CA-12 |
| Manual | Rodar a skill nos dois modos numa prova do banco local; `flatten.py` com o esquema gerado | CA-2, CA-17 |

## 7. Riscos e alternativas descartadas
- **Classificação da IA errada** nas 450 questões técnicas: confiança por assunto, baixa confiança vai para a amostra, e o dono confere; reclassificar depois da importação não é possível sem edição (SPEC-006, p) — classificar **antes** de importar.
- **Configs com caminhos absolutos** de outro ambiente (`/home/claude/...`): a skill reescreve os caminhos relativos ao `--bank`.
- **Dependências Python** (`pdfplumber`, `jsonschema`, `poppler-utils`) só na máquina do dono; fora do CI. O CI testa só a parte TypeScript.
- **Mapeamento de banca por nome** quebra com grafia nova: problema bloqueante explícito, não palpite.
- **Regravar `answers.correct`** muda o domínio passado: é o comportamento certo (a resposta foi corrigida contra o gabarito errado), mas fica visível na prévia ("N respostas suas serão recorrigidas").
- Descartadas: dois esquemas à mão; importar `questions.jsonl` por script; skill gerando o JSON da SPEC-006 direto (ADR-023). Atualização por edição na interface: contraria a decisão p e duplicaria o caminho do arquivo.

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-11-30.** Q1 e Q3 a Q8: vale a recomendação. Q2: **não haverá repositório novo**; o banco fica numa pasta local ignorada pelo Git ([ADR-025](../adr/ADR-025-banco-de-questoes-fora-do-repositorio-publico.md)).
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Fontes não oficiais e ausentes: cadernos de `trt3-2022` e `trt4-2015` vêm de agregador (pciconcursos); `trt4-2022` (3 provas) sem link do caderno; `tst-2023` sem nenhuma URL. A SPEC-006 exige fonte oficial e `source_url` https. | (a) buscar os links oficiais antes de importar; (b) aceitar `source_url` do agregador com nota; (c) tornar `source_url` opcional no arquivo e na prévia, com aviso "Fonte não oficial" | **(a)** onde existir (sites da banca e do tribunal); para o que não existir mais, **(c)** com aviso, registrado como exceção à SPEC-006 § 5.6 | **Sim** |
| Q2 | Onde fica o banco (Etapa 0, ADR-025)? | Ver ADR-025 | Decidido: pasta local ignorada pelo Git + histórico reescrito antes desta spec, sem repositório novo | **Sim** |
| Q3 | `trt4-2022-tecnico-administrativa` (cargo não é de TI) entra? | (a) não importar; (b) importar só as questões técnicas (Noções de Informática) | **(a)**, coerente com "só cargos de TI" (ADR-020) | Não |
| Q4 | Mapear `command` (547 questões) para `base_text` junto com o estímulo (CA-7)? | (a) juntar; (b) prefixar ao enunciado; (c) coluna nova | **(a)**: o comando é contexto comum, como o texto-base; muda o `content_hash` de forma estável | Não |
| Q5 | `position` com especialidade (CA-6)? Sem isso, as duas provas do STJ colidem na chave única de `papers`. | (a) `position – specialty`; (b) coluna `specialty` | **(a)**, sem migração | Não |
| Q6 | Confiança baixa na classificação bloqueia ou só avisa? | (a) bloqueia até confirmar; (b) aviso + amostra obrigatória | **(b)** (CA-8) | Não |
| Q7 | A discursiva dos arquivos (`essay.prompt`, `answer_standard`) vira `essay_prompts`? | (a) aqui; (b) na SPEC-017; (c) depois | **(b)**: a SPEC-017 já cria temas; reaproveita o arquivo | Não |
| Q8 | Scripts Python genéricos vão para `tools/question-bank/` no repositório público? | (a) sim; (b) ficam na pasta local | **(a)** (ADR-025): não têm texto de prova e versionam junto com a skill | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-11 | Nota de relação com a SPEC-022: a importação e a atualização pela aplicação serão substituídas pela carga por script local; a skill continua nesta spec. |
