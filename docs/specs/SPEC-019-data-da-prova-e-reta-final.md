# SPEC-019 — Data da prova e reta final

**Status:** aprovada · **Criada:** 2026-11-30 · **Atualizada:** 2026-11-30
**Módulo:** `src/modules/settings` (campo e formulário), `src/modules/review/domain` (teto de intervalo, puro) · **ADRs relacionados:** ADR-003, ADR-005, ADR-011

## 1. Objetivo
Registrar a data da prova do concurso-alvo e, a partir dela, garantir que nenhuma revisão FSRS caia depois da prova e que as últimas semanas mudem a sessão diária (reta final). Como os módulos 3 (revisão) e 4 (ciclo) ainda não existem, esta spec entrega o campo, as regras no doc 04 e as funções de domínio testadas; o encaixe fica explícito para as specs desses módulos.

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Data da prova é insumo do cronograma, fica para o módulo 4 | SPEC-005, P-3 (decisão do dono, 2026-11-19) | **Revista pelo dono** neste pedido: o campo entra agora; o uso no ciclo continua com o módulo 4. |
| Preferência pessoal que não sobrepõe linha de referência vai para `settings` | ADR-011 | Coluna `settings.target_exam_date`, com `check` que exige concurso-alvo (como `target_notice_published`). |
| FSRS com `ts-fsrs`, retenção desejada | ADR-003; doc 04 § Revisão | O teto usa `maximum_interval` dos parâmetros do `ts-fsrs` e um corte final no domínio (§ 7). **`ts-fsrs` ainda não está instalado** (`package.json`); entra como dependência nesta spec, só para os testes do teto. |
| Sessão diária: revisões até 40% do tempo | doc 04 § Sessão diária | Muda na reta final (§ 5.5). |
| Simulados no formato da banca | doc 04 § Simulados | Frequência na reta final (§ 5.5), aplicada pelo módulo 5. |
| Dias do calendário em `America/Sao_Paulo` | SPEC-006 (CA-30, CA-54, CA-58) | Mesmo critério para "hoje" e "dias até a prova". |

## 3. Escopo
**Dentro:**
- Coluna `settings.target_exam_date` (anulável) com `check` de concurso-alvo; migração, RLS existente, pgTAP.
- Campo "Data da prova (opcional)" em Configurações, no formulário do concurso-alvo (`StudyTargetForm`); trocar o concurso-alvo apaga a data; aviso depois da prova.
- Funções puras: `daysUntilExam`, `examPhase`, `validateExamDate`, `examIntervalCap`, `capDueBeforeExam`, `pullCardsBeforeExam`.
- Texto das regras no doc 04 (§ 5.5).

**Fora (vai para as specs dos módulos, com estes pontos de integração):**
- **Módulo 3 (revisão):** a cada revisão, montar o agendador com `maximum_interval = examIntervalCap(...)` e passar o `due` resultante por `capDueBeforeExam`; ao salvar ou mudar a data, aplicar `pullCardsBeforeExam` aos cartões do usuário (uma função SQL de escrita em lote, ADR-021); levar a data ao retrato offline (SPEC-021).
- **Módulo 4 (ciclo):** usar `examPhase` para bloquear assuntos novos e trocar o teto de revisões na reta final.
- **Módulo 5 (simulados):** frequência de simulados na reta final.

## 4. Critérios de aceite
Data da prova de exemplo: **10/03/2027**.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `daysUntilExam(examDate, now)` conta dias do calendário em Brasília: `now` = 01/03/2027 15h00 UTC → 9; `now` = 10/03/2027 02h30 UTC (09/03 às 23h30 em Brasília) → 1; `now` = 10/03/2027 03h00 UTC (10/03 às 00h00) → 0; `now` = 11/03/2027 12h00 UTC → −1. | unitário |
| CA-2 | `examPhase`: sem data → `no_date`; dias ≥ 29 → `regular`; 1 a 28 (4 semanas, parâmetro com padrão 4) → `final_stretch`, com limite exato em 28 e 29; 0 → `exam_day`; negativo → `after_exam`. Trocar o parâmetro para 6 semanas muda o limite para 42 sem mudar o código. | unitário |
| CA-3 | `examIntervalCap`: devolve `daysUntilExam` quando ≥ 1 (prova amanhã → 1; daqui a 9 dias → 9); `null` (sem teto) sem data, no dia da prova e depois dela. Nunca devolve 0 nem negativo. | unitário |
| CA-4 | `capDueBeforeExam(due, examDate)`: o limite é o início do dia da prova em Brasília (10/03/2027 00h00 = 03h00 UTC). `due` depois disso volta para o limite; `due` antes fica igual; sem data, igual. Cobre o caso em que o agendador devolve intervalo acima do teto (desempate Bom/Fácil do `ts-fsrs` ou *fuzz*): o teste monta o agendador com `maximum_interval = 1`, avalia "Fácil" num cartão em revisão e confere que o `due` final não passa do limite. | unitário (com `ts-fsrs`) |
| CA-5 | Passos de aprendizagem (minutos): cartão novo avaliado às 23h55 de 09/03 (Brasília) com passo de 10 min venceria às 00h05 de 10/03; fica com `due` = 10/03 00h00 (o limite). Cartão avaliado no próprio dia da prova não é limitado (CA-3: sem teto). | unitário (com `ts-fsrs`) |
| CA-6 | `pullCardsBeforeExam(cards, examDate, now)`: com 6 cartões vencendo depois do limite e 3 dias até a prova, redistribui em ordem de `due` (desempate por `id`) para os dias 1, 1, 2, 2, 3, 3 a partir de amanhã, às 00h00 de Brasília de cada dia; cartões que já vencem antes do limite não mudam; sem data, no dia da prova ou depois, devolve a lista sem mudança. Determinístico (sem `random`). | unitário |
| CA-7 | `validateExamDate(date, now)`: aceita hoje e datas futuras até 5 anos; rejeita data passada ("A data da prova já passou"), formato inválido e data sem concurso-alvo ("Escolha o concurso-alvo antes da data"). Fuso: com `now` = 10/03/2027 02h30 UTC, 09/03/2027 é passada e 10/03/2027 é aceita. | unitário |
| CA-8 | Banco: `settings.target_exam_date date` anulável; `check` `settings_exam_date_requires_target` falha com `23514` quando há data sem concurso-alvo; RLS de dono inalterada (outro usuário não lê a data). | pgTAP |
| CA-9 | Configurações: o formulário do concurso-alvo ganha `Field` de data "Data da prova (opcional)", com ajuda "Com a data, nenhuma revisão fica para depois da prova"; salvar grava; limpar o campo grava nulo; trocar o concurso-alvo e salvar apaga a data (mensagem "A data da prova foi apagada porque o concurso-alvo mudou"); erros em `role="alert"`; funciona sem JavaScript. | componente · integração · E2E |
| CA-10 | Depois da prova (`after_exam`), Configurações e a página inicial mostram `Notice` "A prova de 10/03/2027 já passou. Atualize o concurso-alvo ou a data." com o link para Configurações; no `exam_day`, "Boa prova!" na página inicial; na reta final, "Reta final: faltam N dias". | componente · E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/settings/domain/exam-date.ts` (+ teste), `index.ts` | Criar/Alterar | `daysUntilExam`, `examPhase`, `validateExamDate`, `FINAL_STRETCH_WEEKS` |
| domain | `src/modules/review/domain/exam-interval-cap.ts` (+ teste), `index.ts` | Criar | `examIntervalCap`, `capDueBeforeExam`, `pullCardsBeforeExam` (importa `exam-date` de `@/modules/settings/domain`) |
| data | `src/modules/settings/data/settings-repository.ts` (+ `.int.test.ts`) | Alterar | Ler e gravar `target_exam_date` |
| actions | `study-target-schema.ts`, `save-study-target.ts`, `get-study-target.ts` (+ testes) | Alterar | Campo novo; apagar ao trocar o concurso |
| components | `StudyTargetForm.tsx`, `ExamDateNotice.tsx` (+ testes) | Alterar/Criar | CA-9, CA-10 |
| app | `src/app/(app)/page.tsx` | Alterar | Aviso de fase |
| banco | `supabase/migrations/<timestamp>_settings_target_exam_date.sql`, `supabase/tests/exam_date.test.sql` | Criar | CA-8 |
| deps | `package.json` | Alterar | `ts-fsrs` (gratuita, já prevista no doc 02) |

### 5.2 Contratos
```ts
// settings/domain/exam-date.ts
export const FINAL_STRETCH_WEEKS = 4;
export const MAX_EXAM_DATE_YEARS_AHEAD = 5;
export type ExamPhase = 'no_date' | 'regular' | 'final_stretch' | 'exam_day' | 'after_exam';
/** Calendar days in America/Sao_Paulo; examDate is 'YYYY-MM-DD'. */
export function daysUntilExam(examDate: string, now: Date): number;
export function examPhase(examDate: string | null, now: Date, finalStretchWeeks?: number): ExamPhase;
export function validateExamDate(input: { examDate: string; hasTargetExam: boolean }, now: Date):
  { ok: true; value: string } | { ok: false; error: 'invalid_date' | 'past_date' | 'too_far' | 'requires_target' };

// review/domain/exam-interval-cap.ts
/** maximum_interval for ts-fsrs, in days; null = no cap (no date, exam day or after). */
export function examIntervalCap(examDate: string | null, now: Date): number | null;
/** Latest allowed due = start of the exam day in America/Sao_Paulo. */
export function capDueBeforeExam(due: Date, examDate: string | null, now: Date): Date;
export function pullCardsBeforeExam<T extends { id: string; due: Date }>(
  cards: ReadonlyArray<T>, examDate: string | null, now: Date,
): ReadonlyArray<T>;
```

### 5.3 Banco
```sql
-- Exam date of the target exam; caps FSRS intervals and drives the final stretch (SPEC-019).
alter table settings add column target_exam_date date;
alter table settings add constraint settings_exam_date_requires_target
  check (target_exam_id is not null or target_exam_date is null);
comment on column settings.target_exam_date is
  'Calendar day (America/Sao_Paulo) of the target exam. No review is scheduled after it (docs/04).';
```
Aditiva; RLS `owner_settings` já cobre. Nenhuma visão muda.

### 5.4 Interface
Só o campo e os avisos (CA-9, CA-10), com `Field` e `Notice` existentes; nenhuma mudança visual além disso.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
**Doc 04 — seção nova "Data da prova e reta final"** (texto proposto):
> - A data da prova é opcional e exige concurso-alvo. Trocar o concurso-alvo apaga a data.
> - **Teto de intervalo:** com data definida, nenhuma revisão vence depois do início do dia da prova (horário de Brasília). A cada revisão, o intervalo máximo do FSRS é o número de dias até a prova, e o vencimento calculado é cortado nesse limite. Ao definir ou antecipar a data, os cartões que venceriam depois são redistribuídos, em ordem de vencimento, pelos dias que faltam. No dia da prova e depois dela, não há teto.
> - **Reta final:** são as últimas [4] semanas antes da prova. Nela: (1) o ciclo não escolhe assunto sem nenhuma resposta e sem cartões (nada novo); entre os já estudados, a escolha segue a urgência; (2) o teto de revisões sobe de 40% para [60%] do tempo do dia; o que sobrar volta para questões do assunto da vez; (3) [2] simulados por semana no formato da banca do concurso-alvo, contra [1] fora da reta final; (4) o limite de cartões novos por dia continua valendo.
> - **Depois da prova:** a aplicação avisa que a data passou e pede para atualizar o concurso-alvo ou a data; o teto deixa de valer.

**Doc 04 — § Sessão diária:** acrescentar "Na reta final, o teto de revisões passa a [60%] (ver Data da prova e reta final)."
**Doc 03:** `settings.target_exam_date` e o `check` `settings_exam_date_requires_target`; migração na lista.
**Doc 08:** data da prova → `target_exam_date`; reta final → final stretch; fase da prova → exam phase (`no_date`, `regular`, `final_stretch`, `exam_day`, `after_exam`); teto de intervalo → interval cap; redistribuir antes da prova → pull cards before exam.
**Doc 07:** casos obrigatórios "prova amanhã, hoje, passada e sem data; virada de dia em Brasília; passos de aprendizagem; desempate e fuzz acima do teto; redistribuição".

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Funções de `exam-date` e `exam-interval-cap` (bordas de fuso, 28/29 dias, prova amanhã/hoje/passada/sem data, `ts-fsrs` com teto, passos de aprendizagem, redistribuição); esquema do formulário | CA-1 a CA-7 |
| Componente | `StudyTargetForm` com data; `ExamDateNotice` nas fases | CA-9, CA-10 |
| Integração | Gravar, limpar, trocar concurso apaga a data | CA-9 |
| pgTAP | `exam_date.test.sql` | CA-8 |
| E2E | Jornada 9 ganha a data da prova e o aviso depois da prova (relógio do navegador não muda: o aviso é testado com data gravada no passado pela fábrica) | CA-9, CA-10 |

## 7. Riscos e alternativas descartadas
- **`ts-fsrs` pode passar do `maximum_interval`** pelo desempate entre as notas (Bom ≥ Difícil + 1, Fácil ≥ Bom + 1) e pelo *fuzz*; por isso o corte final `capDueBeforeExam` não é opcional. Conferir na versão instalada e manter o teste de CA-4.
- **Acúmulo na véspera:** com teto curto, muitos cartões vencem nos últimos dias; a redistribuição espalha os que já existiam, e o teto de 60% da reta final absorve.
- **Intervalos curtos baixam a estabilidade aprendida?** Não: o FSRS atualiza a estabilidade pelo intervalo real; revisar mais cedo só custa tempo.
- Descartadas: guardar a data em `exams` (é dado de referência e global; ADR-011); data por concurso em tabela pessoal (só o concurso-alvo importa hoje); peso automático pela proximidade (SPEC-005, P-3, continua fora).

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-11-30.** Vale a recomendação em todas.
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Duração da reta final (N semanas)? | 2, 4, 6 | **4**: um ciclo inteiro de revisão dos assuntos de maior urgência cabe em 4 semanas de 21 h; é parâmetro | Não |
| Q2 | Teto de revisões na reta final? | 40% (igual), 60%, sem teto | **60%**: na reta final, reter vale mais que ver coisa nova; sem teto, um dia de fila cheia engoliria as questões | Não |
| Q3 | Limite do vencimento: início do dia da prova ou véspera? | (a) início do dia da prova; (b) início da véspera | **(a)**: com prova amanhã, (b) exigiria intervalo 0, que o `ts-fsrs` não aceita; revisar na manhã da prova é opcional | Não |
| Q4 | Simulados por semana na reta final? | 1, 2, 3 | **2** (regra para o módulo 5) | Não |
| Q5 | Implementar agora (só campo e domínio) ou esperar o módulo 4? | (a) agora; (b) junto com o módulo 4 | **(a)**, como pedido: o campo é barato e o domínio fica pronto e testado | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. Revê a SPEC-005 P-3 a pedido do dono (campo agora; uso com os módulos 3, 4 e 5). |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
