# SPEC-017 — Correção de discursivas por skill

**Status:** rascunho · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-28
**Módulo:** `ai/skills/essay-grader/` (nova), `src/modules/essays` (novo, fatia mínima do módulo 6), `src/modules/ai`, `scripts/pack-skills.ts` · **ADRs relacionados:** ADR-002, ADR-007, ADR-014, ADR-021, [ADR-022](../adr/ADR-022-skills-de-estudo-no-modo-manual.md) (aceito)

> **Revisar antes de implementar (2026-12-28).** A aprovação é anterior à SPEC-007 e à SPEC-018, e dois pontos não valem mais: (1) `essay_prompts` passou a ser referência só de leitura, então a aplicação não pode cadastrar tema como previsto nas §§ 3 e 5.3 (pergunta Q6, bloqueante); (2) `npm run skills:pack` e `ai/skills/` (CA-12) já foram entregues pela SPEC-018.

## 1. Objetivo
Corrigir a discursiva do dono pela rubrica da banca, sem nota inflada, usando uma skill do Claude (aplicativo e celular) que aceita a resposta digitada ou a foto da folha manuscrita. A plataforma gera o pacote de entrada (tema, rubrica, limites de linhas, texto), valida a saída com Zod e grava a correção em `essays`, no formato que o futuro painel de evolução por critério (módulo 7) vai ler. É a primeira fatia do módulo 6 (Discursivas).

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Escrita à mão, digitada depois; a plataforma conta linhas e compara com os limites | `docs/04-regras-de-estudo.md` § Discursivas | Com foto, a transcrição conferida pelo dono faz o papel do texto digitado; a contagem da plataforma (`countLines`) é a que vale (pergunta Q3). |
| Prompt de correção leva texto, tema e rubrica e pede nota em JSON por critério | doc 04 § Discursivas; ADR-002 | O pacote de entrada é o "prompt" da plataforma; as instruções ficam na skill (ADR-022). |
| Painel mostra a evolução por critério | doc 04 § Discursivas; módulo 7 | Fora: esta spec grava `essays.scores` por id de critério da rubrica, que é o que o painel vai somar. |
| Rubricas por banca | `docs/03-modelo-de-dados.md` § `rubrics`; seed | Dois tipos de rubrica: por critérios (com `max`, às vezes `deduction_per_error`) e por fórmula (Cebraspe, `NPD = NC − 4 × NE / TL`, variante `− 6`). |
| Limites de linhas e rubrica do concurso | `exams.essay` (`lines: [mín, máx]`, `rubric`) | Lidos do concurso escolhido. |
| Contagem de linhas × limites; JSON inválido, incompleto ou com extras rejeitado | `docs/07-estrategia-de-testes.md` § Casos obrigatórios | CA-2, CA-6. |
| OCR de redação manuscrita fora do MVP | `docs/01-visao-e-escopo.md` § Fora do MVP | **Contradição** com a foto (pergunta Q1, bloqueante). |

## 3. Escopo
**Dentro:**
- **Skill `essay-grader`** em `ai/skills/essay-grader/SKILL.md` (português; `name`, `description`, `version`), `examples/input.example.md` e `examples/grading.example.json` (fictícios). Fluxo da skill:
  1. Lê o pacote de entrada (tema, padrão de resposta se houver, rubrica, limites).
  2. Se veio **foto**: transcreve linha a linha, preservando as quebras da folha; mostra a transcrição e **para**, pedindo ao dono que confira e corrija. Só corrige depois do "confere".
  3. **Contra nota inflada:** para cada critério, primeiro lista os trechos que tiram ponto (com o trecho literal e o motivo), depois atribui a nota; havendo padrão de resposta oficial, compara item a item (o que o padrão pede, se o texto atende); entre duas notas possíveis, fica com a **menor** e registra por quê.
  4. Devolve só o JSON (§ 5.2), sem texto em volta.
- **`npm run skills:pack`**: gera `dist/skills/<nome>.zip` para cada pasta de `ai/skills/` (o `.zip` contém `<nome>/SKILL.md` e `<nome>/examples/`); `dist/` já é ignorado pelo Git.
- **Módulo `essays` mínimo:**
  - `/essays/new`: escolher o concurso (dá rubrica e limites), escolher um tema existente ou cadastrar um (título, enunciado, textos de apoio, padrão de resposta opcional), escolher "Digitada" (colar o texto) ou "Foto" (sem texto); "Gerar pacote para a skill" cria a `ai_requests` (`type = 'essay_grading'`) e leva à página da solicitação.
  - `/essays/requests/[requestId]`: pacote com "Copiar" (mesmo `PromptBox` da SPEC-006), instrução ("Abra o Claude com a skill essay-grader, cole o pacote e, se for foto, anexe a imagem"), colar o JSON, prévia (notas por critério, total, contagem de linhas × limites, trechos que tiraram ponto, reescrita, comparação com o padrão), "Gravar correção" e "Descartar".
  - `/essays`: lista das discursivas corrigidas (data, tema, concurso, total, nota por critério em tabela) e o detalhe de cada uma com o feedback.
- Teste do exemplo da skill contra o esquema (ADR-022).

**Fora:**
- Painel de evolução por critério com gráfico (módulo 7).
- Cronômetro, tempo de escrita (`essays.time_sec` fica nulo), catálogo de temas por banca, temas a partir dos arquivos de prova (pergunta Q5).
- Envio de foto para a plataforma (a imagem nunca sai do chat do Claude).
- Modo `api`.

## 4. Critérios de aceite
Fixtures fictícias: rubrica de critérios **R1** (`fcc_redacao` do seed), rubrica de fórmula **R2** (`cebraspe_redacao`), tema fictício **T1**, texto fictício de 24 linhas **X1**, saída **G1** válida para R1 e **G2** válida para R2.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `essayGradingSchema` (Zod estrito) aceita G1 e G2 e rejeita: não JSON, chave extra, campo faltando, `text_source` desconhecido, nota negativa, `weakest_paragraphs` vazio ou com mais de 3, `transcription` nulo com `text_source = 'photo'`, `transcription_confirmed` diferente de `true` com foto. Mensagens em português com o caminho. | unitário |
| CA-2 | `validateEssayGrading(g, rubric, ctx)` com R1: rejeita id de critério que não existe na rubrica, critério da rubrica ausente, nota acima do `max`, critério com nota abaixo do máximo sem nenhum item em `deductions` ("Critério Progressão textual: nota abaixo do máximo sem dizer o que tirou ponto"), `total_score` diferente da soma (tolerância 0,01); com `deduction_per_error`, exige `errors` e `score = max − errors` (mínimo 0). | unitário |
| CA-3 | Com R2: exige `formula = {content_score, language_errors, lines}`, calcula `NPD = NC − 4 × NE / TL` (ou `− 6` quando o tipo da discursiva é a variante técnica), arredonda a 2 casas e rejeita `total_score` diferente; `NC` acima de `NC_max` é rejeitado. | unitário |
| CA-4 | Com padrão de resposta no tema, `model_answer_comparison` é obrigatório (lista de `{expected, met: 'yes'|'partly'|'no', note}`); sem padrão, deve ser `null`. | unitário |
| CA-5 | `tie_breaks`: cada item cita um critério existente e tem `chosen < alternative`; `chosen` igual à nota do critério. Item com `chosen ≥ alternative` é rejeitado ("Entre duas notas, a skill deve ficar com a menor"). | unitário |
| CA-6 | `countLines(text)` conta linhas não vazias depois de normalizar `\r\n`; `checkLineLimits(n, [mín, máx])` devolve `below_minimum`, `within` ou `above_maximum` (limites exatos: 20 e 30 estão dentro de [20, 30]; 19 e 31, fora). Na prévia, divergência entre `line_count` da skill e `countLines` vira aviso ("A skill contou 25 linhas; a plataforma contou 24"), e vale a da plataforma. | unitário |
| CA-7 | Gerar o pacote com T1, R1, X1 digitado cria `ai_requests` com `type = 'essay_grading'`, `mode = 'manual'`, `reference = {skill: 'essay-grader', skill_version, exam_id, prompt_id, rubric_id, text_source}` e `prompt` com: tema, textos de apoio, padrão de resposta (ou "não há"), rubrica completa em JSON, limites de linhas, o texto (ou "a resposta virá como foto anexada") e o esquema de saída esperado. Modo `off`: `/essays/new` mostra "A IA está desligada" e não cria solicitação. | unitário (pacote) · integração |
| CA-8 | Gravar G1: uma linha em `essays` (`prompt_id`, `rubric_id`, `text` = X1 ou a transcrição, `lines` = `countLines`, `scores` = `{<criterion_id>: score}`, `total_score`, `feedback_md` montado com justificativas, trechos e reescritas, `graded_at = now`) e a `ai_requests` passa a `imported`, numa transação (função `import_essay_grading`). Volta para `/essays/<id>` com "Correção gravada: 7,40". | integração · pgTAP |
| CA-9 | A gravação revalida a partir do `raw_response` gravado (como CA-21 da SPEC-006); solicitação já concluída é recusada. | integração |
| CA-10 | `/essays` lista as correções (mais novas primeiro) com a nota por critério em tabela (cabeçalho = nomes dos critérios da rubrica; rubricas diferentes em tabelas separadas por rubrica); vazio: "Nenhuma discursiva corrigida". Funciona sem JavaScript; 360 px com a tabela rolando no próprio bloco; axe sem violações sérias. | componente · E2E |
| CA-11 | `ai/skills/essay-grader/examples/grading.example.json` passa no `essayGradingSchema` e em `validateEssayGrading` com a rubrica citada no exemplo; o `SKILL.md` tem frontmatter válido e as seções Entradas, Transcrição, Correção (com a ordem "trechos antes da nota"), Desempate, Saída. | unitário |
| CA-12 | `npm run skills:pack` gera um `.zip` por pasta de `ai/skills/` com `SKILL.md` na raiz da pasta da skill; falha com mensagem se uma pasta não tiver `SKILL.md` ou se o frontmatter for inválido. | unitário (sistema de arquivos em pasta temporária) |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| skill | `ai/skills/essay-grader/SKILL.md`, `examples/input.example.md`, `examples/grading.example.json` | Criar | Instruções e exemplos fictícios |
| domain | `src/modules/essays/domain/essay-types.ts`, `rubric.ts`, `grading-validation.ts`, `lines.ts`, `grading-input.ts`, `feedback.ts`, `index.ts` (+ testes) | Criar | Tipos de rubrica (`parseRubricDefinition`), `validateEssayGrading`, `countLines`, `checkLineLimits`, `buildEssayGradingInput`, `composeFeedbackMarkdown` |
| data | `src/modules/essays/data/essays-repository.ts`, `essay-prompts-repository.ts` (+ `.int.test.ts`) | Criar | Temas, concursos com discursiva, `importEssayGrading` (`rpc`), lista e detalhe |
| actions | `essay-grading-schema.ts`, `essay-forms-schema.ts` (+ testes); `start-essay-grading.ts`, `submit-essay-response.ts`, `confirm-essay-grading.ts`, `get-essays.ts`, `get-essay-request.ts` (+ `.int.test.ts`) | Criar | Zod e fluxo (usa `createAIProvider`, `saveManualResponse` do módulo `ai`) |
| components | `EssayStartForm.tsx`, `EssayRequestView.tsx`, `EssayGradingPreview.tsx`, `EssayList.tsx`, `EssayDetail.tsx` (+ testes) | Criar | Telas; reusa `PromptBox`, `TextareaField`, `CopyButton` (SPEC-006) |
| app | `src/app/(app)/essays/page.tsx`, `new/page.tsx`, `requests/[requestId]/page.tsx`, `[essayId]/page.tsx`; `navigation.tsx` | Criar/Alterar | Rotas finas; item "Discursivas" na barra lateral (ícone Lucide `PenLine`) |
| scripts | `scripts/pack-skills.ts` (+ teste), `package.json` (`skills:pack`) | Criar | CA-12; dependência de desenvolvimento `fflate` (zip, gratuita) |
| banco | `supabase/migrations/<timestamp>_essay_grading_import.sql`, `supabase/tests/essays.test.sql` | Criar | § 5.3 |
| testes | `tests/skills/skill-examples.test.ts`, `tests/factories/essays.ts`, `tests/e2e/journey-06-essay.spec.ts` | Criar/Alterar | CA-11; jornada 6 do doc 07 |

### 5.2 Contratos
```ts
// essay-grading-schema.ts
const deduction = z.strictObject({ excerpt: z.string().min(1).max(500), issue: z.string().min(1).max(300), points: z.number().min(0).nullable() });
export const essayGradingSchema = z.strictObject({
  schema_version: z.literal(1),
  text_source: z.enum(['typed', 'photo']),
  transcription: z.string().min(1).max(20_000).nullable(),      // required when photo
  transcription_confirmed: z.boolean(),                         // must be true when photo
  line_count: z.number().int().min(0),
  criteria: z.array(z.strictObject({
    criterion_id: z.string().min(1).max(60),
    score: z.number().min(0),
    errors: z.number().int().min(0).nullable(),                 // deduction_per_error criteria
    justification: z.string().min(1).max(2_000),
    deductions: z.array(deduction).max(30),
  })).max(10),                                                  // empty for formula rubrics
  formula: z.strictObject({ content_score: z.number().min(0), language_errors: z.number().int().min(0), lines: z.number().int().min(1) }).nullable(),
  total_score: z.number(),
  zeroing_flags: z.array(z.string().min(1).max(200)).max(10),   // rubric zeroed_if conditions detected
  model_answer_comparison: z.array(z.strictObject({ expected: z.string(), met: z.enum(['yes', 'partly', 'no']), note: z.string() })).nullable(),
  tie_breaks: z.array(z.strictObject({ criterion_id: z.string(), chosen: z.number(), alternative: z.number(), reason: z.string().min(1) })).max(10),
  weakest_paragraphs: z.array(z.strictObject({ paragraph: z.number().int().min(1), original: z.string(), rewritten: z.string(), why: z.string() })).min(1).max(3),
});

// domain
export type RubricDefinition =
  | { kind: 'criteria'; criteria: ReadonlyArray<{ id: string; name: string; max: number; deductionPerError: number | null }>; zeroedIf: ReadonlyArray<string> }
  | { kind: 'formula'; ncMax: number; errorFactor: 4 | 6; zeroedIf: ReadonlyArray<string> };
export function parseRubricDefinition(definition: unknown, essayType: EssayType): { ok: true; value: RubricDefinition } | { ok: false };
export function countLines(text: string): number;
export function checkLineLimits(lines: number, limits: readonly [number, number]): 'below_minimum' | 'within' | 'above_maximum';
export type EssayGradingIssue = { kind: 'unknown_criterion' | 'missing_criterion' | 'score_above_max' | 'deductions_missing'
  | 'error_count_mismatch' | 'total_mismatch' | 'formula_missing' | 'nc_above_max' | 'comparison_missing'
  | 'comparison_unexpected' | 'tie_break_not_lower' | 'photo_not_confirmed'; criterionId?: string };
export function validateEssayGrading(g: EssayGrading, rubric: RubricDefinition, ctx: { hasModelAnswer: boolean; platformLineCount: number }):
  { ok: true; value: EssayGrading; warnings: ReadonlyArray<'line_count_differs' | 'zeroing_flagged'> } | { ok: false; issues: ReadonlyArray<EssayGradingIssue> };
export function buildEssayGradingInput(input: { prompt: EssayPrompt; rubric: { id: string; definition: unknown }; limits: readonly [number, number]; text: string | null }): string;
```
`src/modules/essays/index.ts` exporta leitores `getEssays`, `getEssay`, `getEssayRequest`, `getEssayStart`; ações `startEssayGrading`, `submitEssayResponse`, `confirmEssayGrading`, `discardEssayGrading`; componentes das telas.

### 5.3 Banco
Sem tabela nova (`essays`, `essay_prompts` e `rubrics` existem). Migração `<timestamp>_essay_grading_import.sql`:
- Função `import_essay_grading(p_ai_request_id uuid, p_prompt jsonb, p_essay jsonb) returns uuid` (ADR-021): trava a solicitação aberta do chamador, insere o tema se `p_prompt` não for nulo (tema novo cadastrado no fluxo), insere `essays` e fecha a solicitação. `security invoker`, `search_path` fixo, `execute` só para `authenticated`.
- `check` novo em `essays`: `(total_score is null) = (graded_at is null)`.
- RLS: `essays` (dono) e `essay_prompts` (autenticados, ADR-005) já existem. pgTAP: função (permissão, sucesso, desfazer, solicitação alheia), `check`, isolamento de `essays` entre usuários.

### 5.4 Interface
- Barra lateral: "Discursivas" depois de "Questões".
- `/essays/new`: `SelectField` "Concurso" (só os que têm discursiva), `SelectField` "Tema" ("Cadastrar tema novo" abre os campos), `FilterGroup` "Como está a resposta": "Digitada" / "Foto da folha"; com "Digitada", `TextareaField` com contador de linhas ao vivo e os limites ao lado ("24 linhas · limite 20 a 30"); botão "Gerar pacote".
- Página da solicitação: passos como na SPEC-006; aviso fixo com foto: "A foto fica só no chat do Claude. Confira a transcrição antes de pedir a correção."
- Prévia: tabela por critério (nota, máximo, justificativa), lista "O que tirou ponto" por critério, "Comparação com o padrão de resposta", "Desempates", "Parágrafos reescritos" em `<details>`, linhas × limites com ícone e texto, avisos de zeramento em `Notice` de alerta.
- Estados: modo `off`; concurso sem discursiva; erro de leitura; JSON inválido (lista de problemas com foco no resumo).

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 01, § Fora do MVP:** trocar "Leitura de redação manuscrita por foto (OCR)" por "Leitura de redação manuscrita por foto **na plataforma** (OCR). A transcrição feita pela skill de correção no chat do Claude, conferida pelo dono, está no MVP (SPEC-017)." (depende da Q1).
- **Doc 04, § Discursivas:** acrescentar: "A correção pode vir de uma foto da folha: a skill transcreve, o dono confere a transcrição e só então ela corrige; a transcrição conferida vale como o texto digitado." / "Contra nota inflada: para cada critério, a correção lista primeiro o que tirou ponto e depois dá a nota; critério abaixo do máximo sem desconto listado é recusado; havendo padrão de resposta, a comparação é obrigatória; entre duas notas, vale a menor, com o motivo." / "A contagem de linhas que vale é a da plataforma."
- **Doc 03:** `essays` com o `check` novo e a forma de `scores` (`{criterion_id: nota}`; nas rubricas por fórmula, `{NC, NE, TL}`); função `import_essay_grading`.
- **Doc 08:** corretor de discursivas → `essay-grader`; pacote de entrada → input pack; transcrição → transcription; trecho que tirou ponto → deduction; desempate → tie break; padrão de resposta → model answer (`model_answer_md`, já existente); comparação com o padrão → model answer comparison; parágrafo reescrito → rewritten paragraph; empacotar skills → `skills:pack`.
- **Doc 07:** jornada 6 passa a ser a desta spec; casos de domínio de CA-2 a CA-6.
- **Doc 02:** § Modos de IA, conforme ADR-022.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod, `parseRubricDefinition` (9 rubricas do seed), `validateEssayGrading` (critérios, desconto por erro, fórmula 4 e 6, comparação, desempate, foto), `countLines`/`checkLineLimits` (limites exatos), pacote, `composeFeedbackMarkdown`, exemplo e frontmatter da skill, `skills:pack` | CA-1 a CA-7, CA-11, CA-12 |
| Componente | `EssayStartForm` (contador de linhas, modo `off`), `EssayGradingPreview`, `EssayList` (tabelas por rubrica) | CA-6, CA-7, CA-10 |
| Integração | Gerar pacote, colar, gravar, revalidar, solicitação concluída, descartar | CA-7 a CA-9 |
| pgTAP | `essays.test.sql` | CA-8 |
| E2E | Jornada 6: nova discursiva digitada → pacote → colar G1 → correção gravada → lista; teclado, axe, 360 px | CA-7, CA-8, CA-10 |

## 7. Riscos e alternativas descartadas
- **Transcrição errada da foto** muda a nota: a skill para e pede conferência; o JSON exige `transcription_confirmed: true`; o dono edita a transcrição no chat antes de liberar.
- **Nota inflada mesmo assim:** as regras de validação pegam a forma (desconto listado, menor nota no desempate), não o mérito. O padrão de resposta, quando existe, é a âncora.
- **Rubrica por faixas** (Fumarc: faixas "poor" a "very_good"): a skill recebe as faixas; a validação só confere o máximo.
- **Limite de tamanho no celular:** o pacote com rubrica e tema cabe em poucos KB.
- Descartadas: guardar a foto no Supabase Storage (custo de serviço e de privacidade; fora do MVP pelo doc 01); a plataforma contar linhas pela imagem; um JSON por rubrica (o formato único com `formula` opcional cobre as 9).

## 8. Perguntas em aberto

> **Q1 a Q5 respondidas pelo dono em 2026-11-30:** vale a recomendação em todas. **Q6 em aberto** (2026-12-28).
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | A transcrição de foto pela skill contradiz "OCR fora do MVP" (doc 01)? | (a) aceitar, com o texto de § 5.5 no doc 01; (b) só resposta digitada nesta spec | **(a)**: a plataforma não faz OCR nem recebe a imagem; o dono confere a transcrição | **Sim** |
| Q2 | Esta spec cria a fatia mínima do módulo 6 (telas `/essays`), ou o importador espera a spec do módulo 6? | (a) fatia mínima aqui; (b) só skill, esquema e teste agora | **(a)**: a regra do ADR-022 pede importador junto com a skill; o módulo 6 completo (cronômetro, catálogo) vem depois | Não |
| Q3 | Qual contagem de linhas vale, a da skill ou a da plataforma? | (a) plataforma, com aviso de divergência; (b) skill | **(a)**, conforme doc 04 | Não |
| Q4 | Discursiva com várias questões (FCC estudo de caso, AOCP 3 casos, Vunesp 6+1): uma `essays` por questão? | (a) uma por questão; (b) uma por prova | **(a)**: rubrica por questão, painel por critério continua simples | Não |
| Q5 | Temas: cadastrar à mão aqui e importar dos arquivos de prova depois? | (a) à mão agora; (b) importar `essay` dos arquivos (STJ tem padrão de resposta) nesta spec | **(a)** agora; (b) numa emenda depois da SPEC-016 | Não |
| Q6 | Onde fica o tema cadastrado pelo usuário, se `essay_prompts` é só de leitura (SPEC-007, ADR-014)? | (a) numa tabela pessoal nova, com RLS de dono, mantendo `essay_prompts` para temas oficiais; (b) só temas de `essay_prompts`, carregados pelo dono por script; (c) no próprio `essays`, sem reaproveitar o tema | A definir pelo `arquiteto` na revisão | **Sim** (em aberto) |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-28 | Registrada a divergência com a SPEC-007 (`essay_prompts` só de leitura) e aberta a Q6, bloqueante; anotado o que a SPEC-018 já entregou. Volta a `rascunho` por decisão do dono, até a Q6 ser respondida. |
