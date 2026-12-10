# SPEC-009 — Tutor de erros por skill

**Status:** aprovada · **Criada:** 2026-11-30 · **Atualizada:** 2026-11-30
**Módulo:** `ai/skills/error-tutor/` (nova), `src/modules/questions` (seleção e importação), `src/modules/review` (novo, só a gravação de cartões `concept`), `src/modules/ai` · **ADRs relacionados:** ADR-002, ADR-003, ADR-005, ADR-015, [ADR-016](../adr/ADR-016-skills-de-estudo-no-modo-manual.md) (proposto)

## 1. Objetivo
Explicar, com fonte, as questões que o dono errou ou acertou no chute ou na dúvida, e transformar cada uma em 1 a 3 cartões de conceito curtos. A explicação vem de uma skill do Claude (aplicativo e celular); a plataforma monta o pacote com as questões e as respostas do dono, valida a saída e grava os cartões e o comentário.

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Cartões criados de erros, dúvidas e conceitos; tipo `concept` ligado a subtópico | `docs/04-regras-de-estudo.md` § Criação automática de cartões; doc 03 § `cards` | Esta spec cria só cartões `concept`. O cartão `question` automático continua com o módulo 3 (SPEC-006, n). |
| Conteúdo de IA é guardado e reutilizado | ADR-002 | A explicação vira `questions.commentary_md` quando a questão não tem comentário (pergunta Q2). |
| Comentário de IA rotulado | SPEC-006, g | `commentary_source = 'ai_manual'`. |
| Questão desatualizada | SPEC-006 § 10 (Emenda 1) | A skill sugere; a marcação é pela tela do detalhe da prova. Item com sugestão de desatualizada não gera cartão. |
| Estado FSRS em colunas; fila e agendamento do módulo 3 | ADR-003; doc 01 módulo 3 | Os cartões entram como novos (padrões da tabela). Sem o módulo 3, não aparecem em fila nenhuma (pergunta Q1). |
| JSON validado pelo Zod do importador; exemplo testado | ADR-016; doc 07 | CA-1, CA-10. |

## 3. Escopo
**Dentro:**
- **Skill `error-tutor`** em `ai/skills/error-tutor/` (`SKILL.md` em português, `examples/input.example.md`, `examples/tutoring.example.json`, fictícios), empacotada por `npm run skills:pack` (SPEC-008). Regras da skill: por que a correta está correta e por que **cada** errada está errada (em Certo/Errado, o ponto exato que torna o item certo ou errado); fonte com artigo, item e versão da norma (ex.: "ISO/IEC 27002:2022, 5.15"), com `certainty` explícita, e "não tenho certeza da fonte" quando for o caso, nunca artigo inventado; assunto e subtópico só da lista recebida; 1 a 3 cartões curtos, atômicos, uma ideia por cartão; se a questão parecer desatualizada por mudança de norma, avisar, preencher `outdated_suggestion` e **não** gerar cartão.
- **Seleção** em `/questions/tutor`: lista das respostas dos últimos 30 dias erradas ou certas com `guess`/`doubt`, de questões não anuladas e não desatualizadas, ainda sem tutoria; o dono marca até 10 e gera o pacote.
- **Importação:** colar o JSON, prévia (explicação por questão, fontes com o selo "Fonte não confirmada" quando incerta, cartões, sugestões de desatualizada com link para o detalhe da prova já com o formulário aberto), "Importar" grava cartões e comentários numa transação.
- Teste do exemplo da skill contra o esquema.

**Fora:**
- Fila de revisão, agendamento FSRS e cartões `question` (módulo 3).
- Marcar desatualizada automaticamente (só sugestão).
- Editar cartão depois de importado (módulo 3).
- Tutoria de resultados externos (não há questão guardada).

## 4. Critérios de aceite
Fixtures fictícias: questões **Q1** (múltipla escolha, `banco_dados`, errada pelo dono), **Q2** (Certo/Errado, `seg_gestao`, certa com `guess`), **Q3** (múltipla escolha, `governanca_ti`, errada, que a skill julga desatualizada); saída **K1** válida.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `errorTutoringSchema` aceita K1 e rejeita: chave extra, campo faltando, `question_id` que não é uuid, `certainty` fora de `confirmed`/`uncertain`, cartão com frente acima de 200 ou verso acima de 400 caracteres, mais de 3 cartões por item. | unitário |
| CA-2 | `validateErrorTutoring(k, ctx)`: rejeita `question_id` que não estava no pacote ou repetido; item faltando para uma questão do pacote; em múltipla escolha, `options` sem **todas** as letras da questão ou com a correta marcada `wrong` (ou vice-versa, comparando com o gabarito); em Certo/Errado, `true_false.exact_point` vazio ou `key` diferente do gabarito; subtópico que não existe nos assuntos da questão (mensagem lista os válidos); item com `outdated_suggestion` e cartões ("Questão 3: sugerida como desatualizada; não gere cartões"); item sem `outdated_suggestion` e sem cartões. | unitário |
| CA-3 | Fonte: `sources` vazio exige `source_unknown: true`; `sources` com itens exige `source_unknown: false`. Fonte `uncertain` aparece na prévia com o selo "Fonte não confirmada" e vai para o comentário com a mesma ressalva. | unitário · componente |
| CA-4 | Seleção: `/questions/tutor` lista só respostas dos últimos 30 dias (limite exato no 30º dia em Brasília) erradas, ou certas com `guess`/`doubt`; exclui brancos, certas com `certain`, anuladas, desatualizadas e questões já incluídas numa tutoria importada (lidas de `ai_requests.reference.question_ids`). Mais de 10 marcadas: "Escolha até 10 questões". | unitário (`selectTutoringCandidates`) · integração |
| CA-5 | Gerar o pacote com Q1 a Q3 cria `ai_requests` com `type = 'error_tutoring'`, `mode = 'manual'`, `reference = {skill: 'error-tutor', skill_version, question_ids, answer_ids}` e `prompt` com, por questão: id, banca, ano, órgão, texto-base, enunciado, alternativas, gabarito, resposta do dono (ou "acertou com chute/dúvida"), assuntos e os nomes dos subtópicos desses assuntos; mais o esquema de saída. Modo `off`: a tela mostra "A IA está desligada". | unitário (pacote) · integração |
| CA-6 | Importar K1: para Q1 e Q2, grava os cartões em `cards` (`type = 'concept'`, `subtopic_id` resolvido pelo nome, `front`, `back`, `source = 'ai_manual'`, `user_id` do dono, estado FSRS = padrões da tabela, isto é, novo); preenche `questions.commentary_md` com a explicação e as fontes e `commentary_source = 'ai_manual'` **só** quando o comentário estava nulo; Q3 não ganha cartão; a `ai_requests` fica `imported`. Tudo numa transação (`import_error_tutoring`); falha desfaz tudo. | integração · pgTAP |
| CA-7 | Questão que já tinha comentário mantém o comentário; a explicação nova fica só no `raw_response` e aparece na prévia com o aviso "Esta questão já tem comentário; ele foi mantido". | integração |
| CA-8 | Na prévia, Q3 mostra "Possivelmente desatualizada: <motivo> · <norma que substitui>" e o link "Marcar como desatualizada" para `/questions/papers/<paperId>?mark=<questionId>` com o motivo pré-preenchido (CA-68 da SPEC-006). | componente · E2E |
| CA-9 | Revalidação a partir do `raw_response` gravado; solicitação concluída recusada (como CA-21 da SPEC-006). | integração |
| CA-10 | `ai/skills/error-tutor/examples/tutoring.example.json` passa no `errorTutoringSchema` e em `validateErrorTutoring` com o pacote do exemplo; o `SKILL.md` tem frontmatter válido e as seções Entradas, Explicação (correta e cada errada), Fontes (sem invenção), Desatualizada, Cartões, Saída. | unitário |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| skill | `ai/skills/error-tutor/SKILL.md`, `examples/*` | Criar | Instruções e exemplos fictícios |
| domain | `src/modules/questions/domain/error-tutoring.ts` (+ teste) | Criar | `selectTutoringCandidates`, `buildErrorTutoringInput`, `validateErrorTutoring`, `composeTutoringCommentary` |
| domain | `src/modules/review/domain/card-types.ts`, `index.ts` | Criar | `ConceptCardDraft` (só tipos; o módulo 3 amplia) |
| data | `src/modules/questions/data/tutoring-repository.ts` (+ `.int.test.ts`) | Criar | Candidatas, questões do pacote, `importErrorTutoring` (`rpc`) |
| actions | `error-tutoring-schema.ts` (+ teste); `start-error-tutoring.ts`, `confirm-error-tutoring.ts`, `get-tutoring.ts` (+ `.int.test.ts`) | Criar | Zod e fluxo (reusa `submitAIResponse` e `discardImport` da SPEC-006) |
| components | `TutoringSelection.tsx`, `TutoringPreview.tsx` (+ testes) | Criar | Telas |
| app | `src/app/(app)/questions/tutor/page.tsx`, `tutor/[requestId]/page.tsx` | Criar | Rotas finas; link "Revisar erros com o tutor" em `/questions` e na correção da prática |
| banco | `supabase/migrations/<timestamp>_error_tutoring.sql`, `supabase/tests/error_tutoring.test.sql` | Criar | § 5.3 |
| testes | `tests/skills/skill-examples.test.ts` (SPEC-008), fábricas | Alterar/Criar | CA-10 |

### 5.2 Contratos
```ts
// error-tutoring-schema.ts
const source = z.strictObject({ citation: z.string().min(1).max(200), certainty: z.enum(['confirmed', 'uncertain']) });
const conceptCard = z.strictObject({ subtopic: z.string().min(1).max(200), front: z.string().trim().min(1).max(200), back: z.string().trim().min(1).max(400) });
export const errorTutoringSchema = z.strictObject({
  schema_version: z.literal(1),
  items: z.array(z.strictObject({
    question_id: z.uuid(),
    why_correct: z.string().min(1).max(3_000),
    options: z.array(z.strictObject({ letter: z.enum(['A','B','C','D','E']), verdict: z.enum(['correct', 'wrong']), why: z.string().min(1).max(1_500) })).nullable(), // multiple choice
    true_false: z.strictObject({ key: z.enum(['C', 'E']), exact_point: z.string().min(1).max(1_500) }).nullable(),                                         // C/E
    sources: z.array(source).max(5),
    source_unknown: z.boolean(),
    topic_id: z.string().min(1).max(60),
    subtopic: z.string().min(1).max(200).nullable(),
    outdated_suggestion: z.strictObject({ reason: z.string().min(1).max(500), replaced_by: z.string().min(1).max(200) }).nullable(),
    cards: z.array(conceptCard).max(3),
  })).min(1).max(10),
});

// error-tutoring.ts
export const MAX_TUTORING_QUESTIONS = 10;
export const TUTORING_WINDOW_DAYS = 30;
export function selectTutoringCandidates(answers: ReadonlyArray<TutoringAnswer>, alreadyTutored: ReadonlySet<string>, now: Date): ReadonlyArray<TutoringAnswer>;
export function validateErrorTutoring(k: ErrorTutoring, ctx: { pack: ReadonlyArray<PackedQuestion> }):
  { ok: true; cards: ReadonlyArray<ConceptCardDraft>; commentaries: ReadonlyArray<{ questionId: string; markdown: string }>; outdated: ReadonlyArray<{ questionId: string; reason: string; replacedBy: string }> }
| { ok: false; issues: ReadonlyArray<TutoringIssue> };
```

### 5.3 Banco
Migração `<timestamp>_error_tutoring.sql`:
- `alter type ai_request_type add value 'error_tutoring'` (não usado na mesma migração).
- Função `import_error_tutoring(p_ai_request_id uuid, p_cards jsonb, p_commentaries jsonb) returns int` (ADR-015): trava a solicitação aberta, insere os cartões (`user_id` padrão `auth.uid()`), atualiza `commentary_md`/`commentary_source` só onde `commentary_md is null`, fecha a solicitação. `security invoker`, `search_path` fixo, `execute` só para `authenticated`.
- RLS: `cards` (dono) e `questions` (autenticados) já existem. pgTAP: valor do enum, função (permissão, sucesso, comentário existente mantido, desfazer, solicitação alheia), cartão de outro usuário invisível.

### 5.4 Interface
- `/questions/tutor`: `h1` "Tutor de erros"; lista com caixas de seleção (enunciado curto, assunto, "Errou" / "Acertou no chute" / "Acertou com dúvida" com ícone e texto, data); contador "3 de 10"; botão "Gerar pacote". Vazio: "Nada para revisar nos últimos 30 dias".
- Página da solicitação: pacote com "Copiar"; colar JSON; prévia por questão em `<details>` (explicação, alternativas com veredito em ícone + texto, fontes com selo, cartões em lista frente/verso, sugestão de desatualizada); "Importar N cartões".

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 04, § Criação automática de cartões:** linha nova "Tutor de erros (questões erradas ou certas com chute/dúvida, via skill) → 1 a 3 cartões `concept` por questão, exceto quando a questão é sugerida como desatualizada". E: "A explicação do tutor vira o comentário da questão quando ela não tem comentário."
- **Doc 03:** valor `error_tutoring` em `ai_request_type`; função `import_error_tutoring`.
- **Doc 08:** tutor de erros → error tutor (`error-tutor`, `error_tutoring`); ponto exato (C/E) → exact point; fonte confirmada / não confirmada → `confirmed` / `uncertain`; sugestão de desatualizada → outdated suggestion.
- **Doc 07:** casos do domínio de CA-2 a CA-4.
- **Doc 02:** § Modos de IA, conforme ADR-016.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod, `validateErrorTutoring` (cada errada explicada, C/E, subtópico, desatualizada sem cartão, fonte), `selectTutoringCandidates` (janela de 30 dias, exclusões), pacote, exemplo e frontmatter | CA-1 a CA-5, CA-10 |
| Componente | `TutoringSelection` (limite de 10), `TutoringPreview` (selo de fonte, sugestão com link) | CA-3, CA-8 |
| Integração | Pacote, colar, importar, comentário mantido, revalidação | CA-4 a CA-7, CA-9 |
| pgTAP | `error_tutoring.test.sql` | CA-6 |
| E2E | Jornada 2 ganha: errar uma questão → tutor → colar K1 → cartões importados; link de desatualizada | CA-6, CA-8 |

## 7. Riscos e alternativas descartadas
- **Fonte inventada pela IA:** o esquema obriga dizer a certeza; incerta aparece marcada; o dono não tem como verificar automaticamente. Mitigação parcial, aceita.
- **Cartões que ninguém revisa** enquanto o módulo 3 não existe (Q1).
- **Comentário global** escrito a partir do erro de um usuário: aceitável no uso pessoal (ADR-005); em multiusuário, papel de curador.
- Descartadas: usar o tipo `cards` em `ai_request_type` (a saída é mais que cartões; a auditoria quer distinguir); guardar a explicação numa tabela nova (o comentário da questão já é o lugar; a explicação completa fica no `raw_response`); gerar cartão `question` aqui (é regra do módulo 3).

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-11-30.** Vale a recomendação em todas. Pela Q1, a implementação só começa depois do módulo 3.
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Implementar antes do módulo 3 (cartões gravados sem fila) ou depois? | (a) antes, como pedido (cartões esperam a fila); (b) especificar o módulo 3 e implementar esta spec logo depois dele | **(b)**: cartões sem revisão não ajudam a reter; a skill e o esquema podem ser escritos antes sem custo | **Sim** (define a ordem) |
| Q2 | A explicação preenche `questions.commentary_md` vazio? | (a) sim, só se vazio; (b) nunca, fica só em `ai_requests` | **(a)**: reaproveita o conteúdo (ADR-002) e a próxima correção da prática já mostra a explicação | Não |
| Q3 | Janela da seleção (30 dias) e máximo por pacote (10)? | Valores | **30 dias e 10 questões**: cabe numa conversa no celular | Não |
| Q4 | Cartão com fonte `uncertain` é importado? | (a) sim, com a ressalva no verso; (b) não | **(a)**, com "(fonte não confirmada)" no fim do verso | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
