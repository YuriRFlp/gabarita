# SPEC-022 — Carga do banco de questões por script local

**Status:** concluida · **Criada:** 2026-12-11 · **Atualizada:** 2026-12-11
**Módulo:** `scripts/question-bank/` (novo), `src/modules/questions` (domínio e esquema do arquivo), `supabase/` (migração e pgTAP) · **ADRs relacionados:** ADR-008, ADR-014, ADR-018, ADR-021, ADR-023, ADR-025, [ADR-026](../adr/ADR-026-carga-do-banco-de-questoes-pela-conexao-do-dono.md) (aceito)

## 1. Objetivo
Levar as provas oficiais do banco local (`data/question-bank/`, fora do Git) para o Postgres de produção, já que a aplicação não grava mais nas tabelas de referência (SPEC-006, Emenda 2). O dono roda um script na própria máquina, que valida cada arquivo de prova com as regras do domínio, mostra um resumo e grava uma prova por vez, tudo ou nada. É o que falta para o dono ter questões reais no banco (e, depois, a conta de teste do recrutador).

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Referência só leitura para a aplicação; carga como dono do banco | ADR-014 § A.2 e A.5; SPEC-006 § 11 | O script grava como `postgres`, nunca pela sessão de um usuário. |
| Só provas oficiais, com atribuição e link para o PDF original; nada de agregador; inéditas por IA fora; banco fora do repositório público | ADR-018 (opção A); ADR-025 | `source_url` oficial é obrigatório na carga (ver Q1). Fixtures e exemplos só fictícios. |
| Carga pelo dono, da máquina local, com a senha do banco só na sessão | ADR-018 § Onde fica o banco; ADR-008 § Segredos | Detalhado no ADR-026 (proposto). |
| Arquivo de prova como área de preparação; esquema Zod como fonte; conversão pura para o `PaperBatch` | ADR-023; SPEC-016 § 5.2 | Reaproveitados sem mudança de forma. O item 3 do ADR-023 (importador da aplicação) é substituído pelo ADR-026. |
| Validação do lote, `content_hash`, duplicatas, uma prova por lote, atomicidade | SPEC-006 § 4.1, § 4.2; ADR-021 | Mesmo `validatePaperBatch` e mesma normalização do hash; a prévia da tela vira resumo no terminal. |
| Assuntos gerais e questões com figura ficam fora | SPEC-006 (decisão o); SPEC-016 § 2 | Vão para `skipped` (`general_topic`, `figure`). |
| Estado do gabarito e marca de desatualizada na carga; `marked_on` como meia-noite de Brasília | SPEC-006 § 10 (CA-62); § 11.3 | `outdatedAt = calendarDayStart(markedOn)` (já em `domain/calendar.ts`). |
| Mapeamento de `source` e `commentary_source` | SPEC-006 § 11.3 | Prova real: `source = 'past_paper'`, `commentary_md = null`, `commentary_source = null` (ADR-018: sem comentário de terceiros). |
| Troca de gabarito preliminar por definitivo com recorreção de `answers.correct` | SPEC-006 § 10.3 (Fora); SPEC-016 § 4.3 | Fase 2 desta spec (§ 3, Fora). |
| `command` junto do texto-base; `position – specialty`; `trt4-2022-tecnico-administrativa` fora | SPEC-016 Q4, Q5, Q3 | Valem como decididas. |
| Testes de scripts com executor injetado; integração contra o Supabase local | doc 07 § Comandos | `load.test.ts` no `npm test`; `load.int.test.ts` no `npm run test:int`. |

### 2.1 Relação com a SPEC-016
A SPEC-016 (aprovada em 2026-11-30) previa importar o arquivo de prova **pela aplicação**. Esta spec substitui essa parte e assume o que o script precisa para funcionar; a skill continua lá. A SPEC-016 foi revista em 2026-12-21: modos conferir e classificar, sem o JSON Schema gerado (ADR-028).

| Item da SPEC-016 | Fica com | Observação |
|---|---|---|
| Importador em `/questions/import`, upload, prévia na tela, `ai_requests` da importação (CA-9 a CA-11) | **SPEC-022** (substitui) | Vira `npm run questions:load`; a carga não grava `ai_requests` (ADR-026). |
| Atualização por reimportação na aplicação, `apply_paper_update` para `authenticated` (CA-12 a CA-15) | **SPEC-022, fase 2** (substitui) | Mesma lista fechada de mudanças, executada pelo dono do banco. |
| `papers.source_key` e a migração `paper_source_key_and_update` (§ 5.3) | **SPEC-022** | Coluna igual; a função passa a ser `load_exam_paper`. |
| `examPaperFileSchema` 1.1, `bank:migrate-schema`, `examPaperToBatch` (CA-1, CA-3, CA-6 a CA-8) | **SPEC-022** (assume, mesma forma) | O script depende deles. Critérios reescritos em § 4.1. |
| `bank:validate` (CA-4) | **SPEC-022** | Vira `npm run questions:load -- --check`, contra o Supabase local. |
| Skill `exam-extractor` (modos extrair e classificar, relatório, CA-16, CA-17), JSON Schema gerado para o `flatten.py` (CA-2), teste do exemplo da skill (CA-5), mudança dos scripts Python para `tools/question-bank/` (Q8), discursiva para a SPEC-017 (Q7) | **SPEC-016** | A skill passa a terminar com `questions:load -- --check` no lugar de `bank:validate`. |

## 3. Escopo
**Dentro (fase 1, mínimo para pôr questões em produção):**
- **Migração aditiva:** `papers.source_key` e a função `load_exam_paper`, só do dono do banco (§ 5.3).
- **Formato `exam_paper` 1.1** em Zod (`examPaperFileSchema`) e `npm run bank:migrate-schema -- --bank <dir>` (1.0 → 1.1, só acrescenta campos nulos).
- **Conversão e plano de carga no domínio:** `examPaperToBatch` (SPEC-016 § 5.2, com o mapeamento de banca, fonte, texto-base, gabarito e desatualizada) e `planPaperLoad`, que decide por prova: carregar, já carregada, nada a carregar ou bloqueada.
- **Script `npm run questions:load -- --bank <dir> [--paper <id>]… [--check] [--remote]`:**
  - alvo local por padrão (Supabase local); `--remote` só com senha na sessão e confirmação digitando o identificador do projeto;
  - `--check` só lê e relata (código de saída 1 se houver bloqueio);
  - resumo por prova no terminal, **sem texto de questão**;
  - idempotente: prova com o mesmo `source_key` já no banco é pulada.
- **Runbook** `docs/operacao/carga-do-banco-de-questoes.md`: migrar o esquema, classificar, `--check` local, carga local, backup, carga remota, conferência.

**Fora (fica para depois):**
- **Fase 2 — atualização de prova já carregada** (lista fechada da SPEC-016 § 4.3: estado do gabarito, gabarito e anulação por questão, marca de desatualizada), com recorreção de `answers.correct` das respostas não em branco de **todos** os usuários nas questões cujo gabarito mudou, por função só do dono (`apply_paper_update`). Hoje nenhuma prova tem gabarito definitivo novo a aplicar, e as marcas de desatualizada podem entrar no arquivo antes da primeira carga (ver Q5).
- Marcar ou desmarcar desatualizada depois da carga (depende da fase 2).
- Classificar as questões por assunto (skill, SPEC-016; ver Q2). Esta spec só exige e confere a classificação.
- Figuras (`assets/`), discursivas (`essay`, SPEC-017), correção de enunciado de questão já carregada (SPEC-006, decisão p).
- Desfazer uma carga por comando (procedimento manual no runbook, só enquanto ninguém respondeu às questões).
- Remover `import_question_batch` (migração de contração futura, ADR-026).
- Telas de prática e de banco (SPEC-006, em implementação). **Sem elas, as questões carregadas ainda não aparecem para o dono** (§ 7).

### 3.1 Dimensão do banco local (leitura de 2026-12-11, só contagens)
`data/question-bank/`: 11 arquivos em `papers/`, todos com `schema_version: "1.0"` (o `index.json` também); 900 questões (850 distintas: 50 itens comuns às duas provas do STJ, com `duplicate_of`); 40 textos-base; 11 figuras; 33 candidatas a desatualizada no relatório da auditoria (4 de relevância alta).

| Prova (`id`) | Banca | Gabarito | Questões de TI | Com figura | Anuladas (TI) | Fonte do caderno |
|---|---|---|---|---|---|---|
| `stj-2024-analista-sistemas` | Cebraspe | definitivo | 70 | 0 | 1 | site da banca |
| `stj-2024-analista-suporte-ti` | Cebraspe | definitivo | 70 | 0 | 0 | site da banca |
| `tse-2024-analista-ti` | Cebraspe | definitivo | 70 | 0 | 2 | site da banca |
| `trf6-2024-analista-sistemas` | Cebraspe | definitivo | 70 | 0 | 2 | site da banca |
| `tjmg-2022-analista-ti` | IBFC | definitivo | 20 | 1 | 1 | site do tribunal (endereço de homologação) |
| `trt3-2022-analista-ti` | Fumarc | **preliminar** | 30 | 4 | 0 | **agregador** |
| `trt4-2015-analista-ti` | FCC | definitivo (sem indicação) | 30 | 1 | 0 | **agregador**; gabarito sem URL |
| `trt4-2022-analista-ti` | FCC | definitivo (presumido) | 30 | 0 | 0 | **sem URL** |
| `trt4-2022-tecnico-ti` | FCC | definitivo (presumido) | 30 | 0 | 0 | **sem URL** |
| `tst-2023-tecnico-programacao` | Cebraspe | definitivo | 30 | 2 | 1 | **sem URL** (nenhuma fonte com URL) |
| `trt4-2022-tecnico-administrativa` | FCC | definitivo (presumido) | 0 | — | — | fora (SPEC-016 Q3) |
| **Total** | | | **450** | **8** | **7** | |

O que falta nos arquivos para carregar:
- **Classificação:** 0 de 900 questões têm assunto (`topic_ids` vazio em todas; `topics` nem existe na 1.0). Sem assunto, a questão não entra na prática, que é por assunto.
- **Versão do esquema:** todas em 1.0; o script só aceita 1.1 (migração automática, sem mudar conteúdo).
- **Fonte oficial:** só 5 provas têm o caderno em domínio oficial; 5 dependem de Q1.
- **Gabarito:** 1 prova preliminar (`trt3`, a do concurso-alvo principal; o definitivo não foi obtido); 4 provas tratadas como definitivas sem confirmação no arquivo; 9 questões com `answer_changed_from` (3 de TI).
- Campos que o banco não usa e a carga ignora: `stimuli[].title` (vai para o texto-base), `figures`, `page`, `review`, `has_code`, `has_table`, `language`, `essay`, `booklets`, `notice`, `notes`.

Se tudo carregar: 442 questões gravadas (450 − 8 com figura), 435 elegíveis para a prática (− 7 anuladas), 26 delas com gabarito preliminar. Com Q1 na recomendação, a primeira carga tem 5 provas, 299 questões gravadas e 293 elegíveis.

## 4. Critérios de aceite
Fixtures fictícias em `tests/fixtures/question-bank/papers/` (ADR-025): **P1** (`trt-99-2024-analista-ti`, banca "FCC", 1.1, 8 questões múltipla escolha: 1 e 2 de assunto geral, 3 anulada, 4 com figura, 5 a 8 técnicas classificadas, 7 com assunto de confiança `low`, 8 com `outdated`; um texto-base com comando; caderno em `https://www.trt99.jus.br/…`) e **P2** (`trf-99-2024-analista-ti`, "Cebraspe", 4 itens C/E, gabarito `preliminar`, item 4 com o mesmo enunciado da questão 6 de P1; como o `content_hash` inclui banca, formato e alternativas, o caso "já no banco" é provocado no teste com uma questão gravada antes). Relógio fixo em `2026-12-11T12:00:00-03:00`.

### 4.1 Arquivo de prova e conversão (domínio e esquema)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `examPaperFileSchema` aceita P1 e P2 e rejeita: chave desconhecida, `schema_version` diferente de `"1.1"`, `answer` fora de `A`–`E`/`null`, `topics[].confidence` fora de `high`/`medium`/`low`, mais de 3 assuntos, `outdated` sem `reason`, texto acima dos limites da SPEC-006 (`statement` 10.000, texto-base 20.000, alternativa 2.000). A mensagem traz o caminho (`questions[2].topics[0].confidence`). | unitário |
| CA-2 | `bank:migrate-schema` converte um arquivo 1.0 em 1.1 sem mudar nenhum valor existente (comparação campo a campo) e acrescenta `topics: []`, `needs_manual_check: null`, `outdated: null` e `agency_kind: "court"`; rodar de novo não muda nada (hash igual). Sem `--bank`, ou com `--bank` apontando para pasta versionada no Git, sai com erro e não grava. | unitário (sistema de arquivos e `git` injetados) |
| CA-3 | `examPaperToBatch(P1, ctx)` produz `exam_board_id = 'fcc'` (nome desconhecido → `unknown_exam_board`), `agency` = órgão do arquivo, `agency_kind` do arquivo, `position = "<position> – <specialty>"`, `exam_id` = `court_id` só quando `taxonomy_edition` é verdadeiro e o concurso existe com a mesma banca e ano, `answer_key_status` (`definitivo` → `final`, `preliminar` → `preliminary`); 1 e 2 em `skipped` com `general_topic`, 4 em `skipped` com `figure`, 3 anulada sem gabarito em `questions`. | unitário |
| CA-4 | Texto-base = título e texto do estímulo, linha em branco e `command`; só `command` sem estímulo; `null` sem os dois. `{key, text}` vira `{letter, text}`. `topics[].subtopic` vai como nome e é resolvido pelo `validatePaperBatch`. O `content_hash` não muda entre `\r\n` e `\n` nem entre formas Unicode NFC e NFD do mesmo texto. | unitário |
| CA-5 | Fonte: `paper.sourceUrl` = primeira URL `https` de fonte do tipo `caderno` cujo domínio está em `OFFICIAL_SOURCE_HOSTS`; sem ela, problema bloqueante `missing_official_source` ("Prova trt-99-2024-analista-ti: falta o link oficial do caderno"); URL de domínio fora da lista é `unofficial_source` com o domínio na mensagem. Toda questão sai com `source = 'past_paper'`, `commentaryMd = null`, `commentarySource = null`. | unitário |
| CA-6 | Desatualizada: a questão 8 de P1 com `marked_on: "2026-11-30"` sai com `outdatedAt = 2026-11-30T03:00:00Z` (meia-noite de Brasília). `marked_on` igual a `2026-12-12` com o relógio em `2026-12-11T23:30:00-03:00` é rejeitado (data futura em Brasília); `2026-12-11` é aceito. | unitário |
| CA-7 | Questão sem nenhum assunto é bloqueante ("Questão 5: sem assunto; classifique antes de carregar"), inclusive as de conhecimentos gerais, que recebem o assunto geral correspondente e vão para `skipped`. Assunto com confiança `low` vira aviso e aparece na lista "Conferir classificação" do resumo. Questão com `needs_manual_check` preenchido é bloqueante. | unitário |

### 4.2 Plano de carga (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-8 | `planPaperLoad`: prova cujo `source_key` já está no banco → `already_loaded` com a data da carga, nada a gravar; prova cuja chave natural (banca, órgão, ano, cargo) existe com outro `source_key` ou sem ele → `blocked` (`paper_exists_without_source_key`); questão cujo `content_hash` já existe → vai para `alreadyInBank` com prova e número da existente, e não é gravada; prova sem nenhuma questão a gravar → `nothing_to_load`. | unitário |
| CA-9 | O plano `ready` de P1 traz: 5 questões a gravar (3 anulada, 5 a 8), 1 desatualizada, 3 puladas (2 gerais, 1 figura), aviso de confiança baixa na 7, e o `payload` de `load_exam_paper` com `source_key`, `answer_key_status`, `outdated_*` e `topics` com `subtopic_id` resolvido. | unitário |

### 4.3 Script
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-10 | Sem `--bank`: mensagem de uso e saída 1. `--paper` com `id` inexistente: erro com a lista de ids disponíveis. Arquivo que não é JSON ou falha no Zod: aparece no resumo como bloqueado, com as mensagens, e as demais provas seguem. | unitário (dependências injetadas) |
| CA-11 | Resumo por prova, em português: `id`, banca, órgão, ano, cargo, estado do gabarito, "N a carregar (A anuladas, D desatualizadas)", puladas por motivo, "já no banco" com a prova de origem, avisos, bloqueios, e o total no fim. **Nenhum enunciado, alternativa ou texto-base aparece na saída** (o teste procura cada texto das fixtures no log). | unitário |
| CA-12 | `--check`: usa transação só de leitura, não chama `load_exam_paper`, termina com código 1 se alguma prova estiver bloqueada e 0 caso contrário. | unitário · integração |
| CA-13 | Alvo local (padrão): conecta em `127.0.0.1:54322`, recusa endereço que não seja local, não pede confirmação. `--remote`: sem `SUPABASE_DB_PASSWORD` → mensagem de `requireDbPassword` e saída 1; sem `supabase/.temp/project-ref` ou `pooler-url` → instrução de `npm run db:link`; mostra o resumo e pede o identificador do projeto; resposta diferente → "Nada foi gravado", saída 1. A senha nunca aparece na saída nem em erro (`scrubSecret`). | unitário |
| CA-14 | Gravação: uma chamada a `load_exam_paper` por prova `ready`, na ordem dos arquivos; falha numa prova (ex.: `23505`) interrompe a execução com a mensagem traduzida, as provas anteriores ficam gravadas e a que falhou não deixa nenhuma linha. Rodar de novo pula as já carregadas. | integração |

### 4.4 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | `papers.source_key` existe, é anulável, único e tem `check` de formato `^[a-z0-9]+(-[a-z0-9]+)*$` (valor inválido → `23514`; repetido → `23505`). | pgTAP |
| CA-16 | `load_exam_paper(p_paper, p_questions)`: como `postgres`, grava a prova com `source_key`, as questões e os `question_topics` e devolve `(paper_id, loaded_count)`; `p_paper` nulo ou `p_questions` vazio → `22023`; hash repetido na 3ª questão → `23505` e nenhuma linha gravada (prova e questões 1 e 2 desfeitas); não lê nem escreve `ai_requests`. | pgTAP |
| CA-17 | `anon`, `authenticated` e `service_role` não têm `execute` em `load_exam_paper` (`has_function_privilege` falso; chamada como `authenticated` → `42501`). Depois da carga, `authenticated` lê as questões e os assuntos; `anon` não lê nada. O teste de catálogo de `rls.test.sql` continua verde (nenhuma tabela nova). | pgTAP |

### 4.5 Ponta a ponta
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-18 | Supabase local com o seed: carregar P1 e P2 grava 2 provas e 8 questões (5 de P1, 3 de P2; o item 4 de P2 fica em "já no banco"); `v_question_coverage` conta as questões por assunto sem a desatualizada; a leitura de candidatas da prática como usuário de teste devolve as questões elegíveis de P1 e P2 (sem anulada e sem desatualizada), e a de P2 com `answerKeyStatus = 'preliminary'`. Rodar de novo: "2 já carregadas", contagens iguais. | integração |
| CA-19 | Ensaio com o banco real: `bank:migrate-schema`, `questions:load -- --check` local, carga local e conferência das contagens do resumo contra `select count(*)` por `source_key`; depois, pelo runbook, backup, carga remota, `npm run check:prod` verde. | manual (checklist do PR e do runbook) |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/questions/domain/exam-paper-file.ts` (+ teste) | Criar | Tipo `ExamPaperFile`, `EXAM_BOARD_NAME_TO_ID`, `OFFICIAL_SOURCE_HOSTS`, `examPaperToBatch` (CA-3 a CA-7) |
| domain | `src/modules/questions/domain/load-plan.ts` (+ teste) | Criar | `planPaperLoad`, `describeLoadIssue` (mensagens em português) (CA-8, CA-9) |
| domain | `question-types.ts`, `import-validation.ts`, `content-hash.ts`, `calendar.ts` | Alterar | Importações relativas com extensão `.ts`, para o Node executar o script sem empacotador (como `outdated.ts`); sem mudança de comportamento |
| actions | `src/modules/questions/actions/exam-paper-file-schema.ts` (+ teste) | Criar | `examPaperFileSchema` e `parseExamPaperFile` (CA-1); limites de texto iguais aos de `import-payload-schema.ts` |
| data | `src/modules/questions/data/import-batch.ts` | Alterar | Extrair `toQuestionRows` (o mapeamento hoje em `questionJson`) como função pura exportada, usada também pelo script; `importQuestionBatch` continua igual |
| scripts | `scripts/question-bank/load.ts` (+ `load.test.ts`) | Criar | Argumentos, guardas, orquestração, resumo, confirmação (CA-10 a CA-13) |
| scripts | `scripts/question-bank/load-target.ts` (+ `load.int.test.ts`) | Criar | Conexão `pg` local ou remota; leitura do catálogo; busca por `source_key`, chave natural e hashes; chamada de `load_exam_paper` (CA-12, CA-14, CA-18) |
| scripts | `scripts/question-bank/migrate-schema.ts` (+ teste) | Criar | 1.0 → 1.1 (CA-2) |
| scripts | `scripts/question-bank/bank-path.ts` (+ teste) | Criar | Guarda "pasta não versionada", extraída de `audit-outdated.ts` e reaproveitada pelos três scripts |
| scripts | `scripts/remote-env.ts` (+ teste) | Alterar | `readPoolerUrl(repoRoot)` (lê `supabase/.temp/pooler-url`) |
| raiz | `package.json` | Alterar | `questions:load`, `bank:migrate-schema`; `pg` e `@types/pg` em `devDependencies` |
| banco | `supabase/migrations/<timestamp>_paper_source_key_and_load_function.sql`, `supabase/tests/question_load.test.sql` | Criar | § 5.3 (CA-15 a CA-17) |
| testes | `tests/fixtures/question-bank/papers/trt-99-2024-analista-ti.json`, `trf-99-2024-analista-ti.json` | Criar | Fixtures fictícias |
| docs | `docs/operacao/carga-do-banco-de-questoes.md`; docs 02, 03, 06, 07, 08; `CHANGELOG.md` | Criar/Alterar | § 5.5 |

### 5.2 Contratos
```ts
// domain/exam-paper-file.ts
export type FileTopic = { topicId: string; subtopic: string | null; confidence: 'high' | 'medium' | 'low' };
export type ExamPaperFile = {
  schemaVersion: '1.1'; id: string; agencyKind: AgencyKind;
  courtId: string | null; court: string; year: number; examBoard: string;
  position: string; specialty: string | null; format: QuestionFormat; taxonomyEdition: boolean;
  answerKey: { status: 'definitivo' | 'preliminar' };
  sources: ReadonlyArray<{ kind: string; url: string | null }>;
  stimuli: ReadonlyArray<{ id: string; title: string | null; text: string }>;
  questions: ReadonlyArray<{
    id: string; number: number; section: string; stimulusId: string | null; command: string | null;
    statement: string; options: ReadonlyArray<{ key: OptionLetter; text: string }> | null;
    answer: string | null; status: 'valida' | 'anulada'; hasFigure: boolean;
    topics: ReadonlyArray<FileTopic>; needsManualCheck: string | null;
    outdated: { reason: string; replacedBy: string; markedOn: string } | null;
  }>;
};
export const EXAM_BOARD_NAME_TO_ID: Readonly<Record<string, string>>; // 'Cebraspe' → 'cebraspe', 'FCC' → 'fcc', 'IBFC' → 'ibfc', 'Fumarc' → 'fumarc'…
export const OFFICIAL_SOURCE_HOSTS: ReadonlyArray<string>; // sufixos: '.jus.br', '.gov.br', 'cebraspe.org.br', 'concursosfcc.com.br', 'ibfc.org.br', 'fumarc.com.br'…
export type FileIssue =
  | { kind: 'unknown_exam_board'; name: string }
  | { kind: 'missing_official_source' }
  | { kind: 'unofficial_source'; host: string }
  | { kind: 'unclassified' | 'needs_manual_check'; number: number };
export function examPaperToBatch(file: ExamPaperFile, ctx: ImportContext):
  | { ok: true; batch: PaperBatch; sourceKey: string; lowConfidence: ReadonlyArray<{ number: number; topicId: string }> }
  | { ok: false; issues: ReadonlyArray<FileIssue> };

// domain/load-plan.ts
export type StoredPaperRef = { id: string; sourceKey: string | null; createdAt: Date };
export type HashedValidQuestion = ValidQuestion & { contentHash: string };
export type LoadIssue = FileIssue | ImportIssue | { kind: 'paper_exists_without_source_key'; paperId: string };
export type PaperLoadPlan =
  | { kind: 'already_loaded'; sourceKey: string; loadedAt: Date }
  | { kind: 'blocked'; sourceKey: string; issues: ReadonlyArray<LoadIssue> }
  | { kind: 'nothing_to_load'; sourceKey: string; skipped: ReadonlyArray<SkippedQuestion>;
      alreadyInBank: ReadonlyArray<{ number: number; existingSourceKey: string | null; existingNumber: number | null }> }
  | {
      kind: 'ready'; sourceKey: string; paper: BatchPaper;
      questions: ReadonlyArray<HashedValidQuestion & { outdatedAt: Date | null }>;
      alreadyInBank: ReadonlyArray<{ number: number; existingSourceKey: string | null; existingNumber: number | null }>;
      skipped: ReadonlyArray<SkippedQuestion>; warnings: ReadonlyArray<ImportWarning>;
      lowConfidence: ReadonlyArray<{ number: number; topicId: string }>;
    };
// Pura: o hash (Web Crypto, assíncrono) é calculado antes, sobre canonicalContent.
export function planPaperLoad(input: {
  sourceKey: string; batch: PaperBatch; validation: BatchValidation;
  hashes: ReadonlyMap<number, string>;                      // número da questão → content_hash
  storedBySourceKey: StoredPaperRef | null; storedByNaturalKey: StoredPaperRef | null;
  existingHashes: ReadonlyMap<string, { sourceKey: string | null; number: number | null }>;
  lowConfidence: ReadonlyArray<{ number: number; topicId: string }>;
}): PaperLoadPlan;
export function describeLoadIssue(issue: LoadIssue): string;

// data/import-batch.ts (pura, exportada)
export function toQuestionRows(questions: ReadonlyArray<ImportBatchQuestion>): Json[];
export function toPaperRow(paper: BatchPaper, sourceKey: string | null): Json;

// scripts/question-bank/load-target.ts
export type LoadTarget = {
  readCatalog(): Promise<ImportContext>;
  findPaperBySourceKey(key: string): Promise<StoredPaperRef | null>;
  findPaperByNaturalKey(paper: BatchPaper): Promise<StoredPaperRef | null>;
  findExistingHashes(hashes: ReadonlyArray<string>): Promise<Map<string, { sourceKey: string | null; number: number | null }>>;
  loadPaper(paperRow: Json, questionRows: Json[]): Promise<{ ok: true; paperId: string; loadedCount: number } | { ok: false; code: string; message: string }>;
  close(): Promise<void>;
};
export function openLoadTarget(options: { kind: 'local' } | { kind: 'remote'; poolerUrl: string; password: string; readOnly: boolean }): Promise<LoadTarget>;

// scripts/question-bank/load.ts
export async function loadQuestionBank(deps: {
  args: readonly string[]; repoRoot: string; env: Record<string, string | undefined>; now: Date;
  readBank: (dir: string) => Promise<ReadonlyArray<{ fileName: string; raw: string }>>;
  isVersioned: (path: string) => Promise<boolean>;
  linkedRef: () => Promise<string | null>; poolerUrl: () => Promise<string | null>;
  openTarget: typeof openLoadTarget; sha256Hex: (text: string) => Promise<string>;
  confirm: (prompt: string) => Promise<string>; log: (line: string) => void;
}): Promise<0 | 1>;
```
`examPaperFileSchema` segue a SPEC-016 § 5.2 (campos 1.0 sem mudança; novos: `agency_kind`, `topics`, `needs_manual_check`, `outdated`), com os limites de texto do `paperExtractionSchema`. Os valores `valida`/`anulada`/`definitivo`/`preliminar` ficam no arquivo e são mapeados na conversão (ADR-007). O módulo não exporta nada novo pelo `index.ts` para a aplicação: só o script consome esses contratos.

### 5.3 Banco
Migração nova `supabase/migrations/<timestamp>_paper_source_key_and_load_function.sql`, aditiva:
```sql
-- Owner-run load of exam paper files (SPEC-022, ADR-026). The application never writes here (ADR-014).
alter table papers add column source_key text unique
  check (source_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
comment on column papers.source_key is 'id of the exam paper file the paper was loaded from (ADR-023, SPEC-022).';

create function load_exam_paper(p_paper jsonb, p_questions jsonb)
returns table (paper_id uuid, loaded_count int)
language plpgsql security invoker set search_path = public, pg_temp as $$ … $$;
-- Body: same inserts as import_question_batch (papers + source_key, questions, question_topics),
-- without ai_requests; 22023 when p_paper is null or p_questions is not a non-empty array.
revoke execute on function load_exam_paper(jsonb, jsonb) from public, anon, authenticated, service_role;
```
- **RLS:** nenhuma tabela nova; `papers`, `questions` e `question_topics` seguem só com `read_*` para `authenticated` (SPEC-007). O papel `postgres`, dono das tabelas, grava sem política.
- **Índices:** a unicidade de `source_key` já cria o índice da busca; nenhum outro.
- **Visões:** nenhuma mudança.
- **Implantação:** `npm run db:push` antes do merge, como sempre (coluna anulável e função nova). A carga só depois do merge, pelo runbook.
- **pgTAP** (`question_load.test.sql`): coluna, `check` e unicidade; privilégios por papel; sucesso; desfazer tudo em falha; `ai_requests` intocada; leitura pós-carga por `authenticated` e bloqueio de `anon`.

### 5.4 Interface
Nenhuma tela. A interface é o terminal, em português:
- Resumo por prova (CA-11), com marcadores de texto (`Carregar`, `Já carregada`, `Nada a carregar`, `Bloqueada`), nunca só cor.
- `--remote`: antes da confirmação, a linha "Alvo: produção (<ref>). Fez o backup de hoje (`npm run backup`)?" e o pedido do identificador.
- Fim: "N provas carregadas, M questões gravadas; K bloqueadas" e o próximo passo do runbook.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 02 § Segurança:** trocar "Chave `service_role` … usada somente em scripts locais de carga" por "A senha do banco é usada só na sessão do terminal, por scripts locais (migração, backup, carga do banco de questões); a chave `service_role` não é usada" (ADR-008, ADR-026).
- **Doc 03:** `papers.source_key`; função `load_exam_paper` (parâmetros, só dono do banco, erros); `import_question_batch` marcada "sem uso, sai em contração futura"; migração nova na lista; em "Carga inicial", "As provas entram por `npm run questions:load` a partir dos arquivos de prova (SPEC-022)".
- **Doc 06:** função que grava referência é executada só pelo dono do banco (exceção ao ADR-021 registrada no ADR-026); código do domínio usado por script importa com extensão `.ts`.
- **Doc 07:** comandos `questions:load` e `bank:migrate-schema` (não rodam no CI com o banco real); casos "carga idempotente por `source_key`", "nenhum texto de questão na saída", "`marked_on` em Brasília".
- **Doc 08:** carga do banco → question bank load (`questions:load`); chave de origem da prova → `source_key`; plano de carga → load plan; fonte oficial → official source.
- **SPEC-016:** nota de relação (feita junto com este rascunho).

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod do arquivo; migração 1.0 → 1.1; `examPaperToBatch` (banca, fonte oficial, texto-base, gabarito, desatualizada em Brasília, classificação); `planPaperLoad`; script com dependências injetadas (argumentos, guardas, `--check`, confirmação, resumo sem texto, senha fora da saída) | CA-1 a CA-13 |
| Integração (`npm run test:int`) | `load-target.ts` contra o Supabase local; carga de P1 e P2; repetição idempotente; falha no meio; leitura da prática pelo usuário de teste | CA-12, CA-14, CA-18 |
| pgTAP | `question_load.test.sql` | CA-15 a CA-17 |
| Manual | Ensaio com o banco real, local e depois remoto, pelo runbook | CA-19 |
| E2E | Nenhum: não há tela nesta spec. A jornada da prática (SPEC-006) usa questões fictícias do Supabase local. | — |

## 7. Riscos e alternativas descartadas
- **Questões carregadas sem tela de prática.** O app ainda não tem rotas de questões (só `/`, `/topics`, `/settings`); a SPEC-006 está em implementação. A carga não depende das telas, mas o dono só pratica quando elas existirem.
- **Conteúdo de prova vazando no repositório ou em log.** Fixtures fictícias, saída sem texto (CA-11), nenhum arquivo temporário com texto (o `pg` manda parâmetros, sem SQL montado em disco), guarda de pasta não versionada.
- **Carga errada em produção.** Uma prova por transação, `--check` e carga local antes, backup antes da remota, confirmação pelo identificador. Desfazer: procedimento do runbook (apagar `question_topics`, `questions` e `papers` da `source_key`), só enquanto não houver resposta; com resposta, a correção é a fase 2.
- **Conexão remota:** a direta do plano gratuito é só IPv6; o *pooler* de sessão (IPv4) vem de `supabase/.temp/pooler-url`. Se o `pg` não conectar, o plano B é `supabase db query --remote` (ADR-026).
- **Classificação errada pela IA:** confiança por assunto, lista "Conferir classificação" no resumo, e o dono confere antes de carregar; reclassificar depois da carga não é possível sem a fase 2 ampliada.
- **Gabarito "definitivo" presumido** em 4 provas (README do banco): é a melhor informação disponível; a fase 2 corrige se aparecer documento oficial diferente.
- **Divergência de docs:** o doc 02 cita `service_role` para scripts de carga, contra o ADR-008; corrigido em § 5.5.
- **Descartadas:** chave secreta na máquina do dono; `import_question_batch` com `ai_requests` "de mentira"; inserções sem função; tela de administração (todas no ADR-026). Carga a partir de `questions.jsonl` (perde estímulos, fontes e o `id` do arquivo, e pula o esquema 1.1). Regenerar o banco a partir dos arquivos (ADR-023: respostas apontam para `questions.id`).

## 8. Perguntas em aberto
> **Respondidas pelo dono em 2026-12-11:** vale a recomendação em Q1 a Q6.

| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Provas sem caderno de fonte oficial: `trt3-2022` e `trt4-2015` foram transcritas de cadernos de agregador; as 2 de TI do `trt4-2022` e a `tst-2023` não têm URL; a `tjmg-2022` aponta para um endereço de homologação do tribunal. A SPEC-016 (Q1, 2026-11-30) aceitava fonte não oficial com aviso; o ADR-018 (2026-12-03, posterior) exige fonte oficial e manda deixar de fora o que veio de agregador. | (a) carregar só com link oficial do caderno (domínio da banca ou do órgão): as 5 com link já servem; as outras entram quando o dono achar o PDF oficial e a fidelidade for conferida contra ele; (b) aceitar sem link oficial, com aviso (exige novo ADR revendo o ADR-018) | **(a)**: segue o ADR-018 aceito. Primeira carga com 5 provas (299 questões). A `trt3` (concurso-alvo) fica para quando o caderno oficial for encontrado. Trocar o link da `tjmg` pelo endereço de produção. | **Sim** |
| Q2 | Quem classifica as 442 questões de TI (e marca o assunto geral das demais), e em que ordem com esta spec? | (a) implementar antes a skill `exam-extractor` (modo classificar, SPEC-016); (b) implementar esta spec primeiro e classificar prova a prova numa sessão do Claude Code, conferida por `questions:load -- --check`; a skill formaliza o processo depois; (c) carregar sem assunto | **(b)**: é o caminho mais curto até a produção; o `--check` é a guarda e o dono confere a lista de confiança baixa. (c) não serve: a prática é por assunto. | **Sim** |
| Q3 | Como o script grava no remoto? | (a) `pg` com a senha na sessão e o *pooler* do `supabase link`; (b) `supabase db query --remote --file`; (c) chave secreta só na máquina do dono, com `supabase-js` | **(a)** (ADR-026): mesma senha e mesmo modelo do `db:push` e do backup, parâmetros sem SQL montado, transação real, teste de integração com o mesmo código. (c) contraria o ADR-008. | **Sim** (aprova o ADR-026) |
| Q4 | Função de gravação: nova (`load_exam_paper`, sem `ai_requests`) ou reaproveitar `import_question_batch` criando uma `ai_requests` na conta do dono? | (a) função nova, só do dono do banco; (b) reaproveitar | **(a)**: dado de referência não fica preso a linha pessoal; uma migração pequena. | **Sim** |
| Q5 | A fase 2 (atualizar prova já carregada e recorrigir respostas) pode ficar fora desta entrega? | (a) fora; marcas de desatualizada entram no arquivo antes da primeira carga; (b) dentro | **(a)**: nenhuma prova tem gabarito novo hoje (o definitivo da `trt3` não foi obtido). Consequência: marcar desatualizada depois da carga só com a fase 2. Antes da primeira carga, revisar as 4 candidatas de relevância alta. | Não |
| Q6 | Backup antes da carga remota: guarda no script ou passo do runbook? | (a) runbook e lembrete na confirmação; (b) o script recusa se não houver backup em `~/gabarita-backups/` com menos de 24 h | **(a)**: a carga é aditiva e reversível enquanto ninguém respondeu; (b) acopla o script ao formato do backup. | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-11 | Criação (rascunho) pelo `arquiteto`, a pedido do dono. Substitui a importação pela aplicação da SPEC-016 e propõe o ADR-026. |
| 2026-12-11 | Aprovada pelo dono com as recomendações de Q1 a Q6; ADR-026 aceito. |
| 2026-12-11 | Implementação, três ajustes: o alvo remoto exige o certificado raiz do Supabase em `supabase/prod-ca-2021.crt` para verificar o servidor; o código de saída é 1 se alguma prova ficar bloqueada, também fora do `--check`; `load_exam_paper` exige `source_key` (`22023`). |
| 2026-12-11 | Correção da fixture P2 (§ 4): provas de bancas diferentes não geram o mesmo `content_hash`. O plano `nothing_to_load` passou a levar `alreadyInBank`. |
| 2026-12-11 | Concluída. Primeira carga (CA-19), no local e em produção, pelo runbook: 5 provas e 304 questões (STJ Sistemas 71, STJ Suporte 59, TJMG 26 com 2 desatualizadas, TRF-6 78, TSE 70), contagens conferidas no SQL Editor; conexão remota com o certificado verificado. As outras 6 provas ficam para quando tiverem fonte oficial (Q1) ou, no caso da técnico-administrativa, fora (SPEC-016 Q3). |
