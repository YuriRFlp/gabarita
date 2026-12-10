# SPEC-011 — Quando vale chutar no Certo/Errado

**Status:** aprovada · **Criada:** 2026-11-30 · **Atualizada:** 2026-11-30
**Módulo:** `src/modules/questions/domain` (função pura); bloco no painel de desempenho (módulo 7, futuro) · **ADRs relacionados:** ADR-006

## 1. Objetivo
Dizer ao dono, com base no próprio histórico, se vale responder ou deixar em branco um item de Certo/Errado quando ele está em dúvida ou chutando, em bancas que descontam erro (Cebraspe). Como o painel (módulo 7) não existe, esta spec entrega a função de domínio e os testes; o bloco na tela fica para a spec do painel, com o contrato pronto.

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Confiança `guess`/`doubt`/`certain`; branco com `answer` e `correct` nulos | doc 03 § `answers`; SPEC-006 CA-33, CA-34 | Branco grava `confidence` nulo (SPEC-006): não entra em nenhuma classe. |
| Penalidade por erro da banca | doc 03 § `exam_boards` (`wrong_answer_penalty`, Cebraspe = 1) | **A penalidade vale para o formato Certo/Errado.** A Cebraspe também aplica prova de múltipla escolha (no banco: `tst-2023-tecnico-programacao`) e o `exams.objective.scoring` do TRF-6 traz `{correct: 1, wrong: −1, blank: 0}` só na prova C/E. A regra usa penalidade da banca **e** formato `true_false` (pergunta Q2). |
| Nota da Cebraspe com penalidade | doc 04 § Simulados | Com penalidade `k`, o valor esperado de responder é `p − k(1 − p)`; compensa se `p > k / (1 + k)`. Com `k = 1`: `EV = 2p − 1`, compensa se `p > 0,5`. |
| Janela de desempenho de 60 dias | doc 04 § Domínio; `v_topic_performance` | Mesma janela (pergunta Q1). |

## 3. Escopo
**Dentro:** função `guessAdvice` e auxiliares (`wilsonInterval`, `breakEvenProbability`), testes, regra no doc 04.
**Fora:** leitura dos dados em `data/` e o bloco na tela (spec do módulo 7); conselho por assunto (n pequeno demais); uso de resultados externos (§ 7).

## 4. Critérios de aceite
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `wilsonInterval(hits, n)` com z = 1,96, arredondado a 4 casas: (20, 30) → [0,4878; 0,8077]; (28, 40) → [0,5457; 0,8193]; (12, 40) → [0,1807; 0,4543]; n = 0 → `null`. | unitário |
| CA-2 | `breakEvenProbability(k)`: k = 1 → 0,5; k = 0,5 → 0,3333; k = 0 → 0. | unitário |
| CA-3 | `guessAdvice` por banca com penalidade e classe de confiança, só respostas `true_false` não em branco nos últimos 60 dias (limite exato: 60 dias atrás conta, 61 não, em instantes, como `v_topic_performance`): `n`, `hits`, `p`, intervalo e veredito. Veredito: `answer` se o limite inferior > ponto de equilíbrio; `leave_blank` se o superior < ponto de equilíbrio; `insufficient_data` se `n < 30` ou se o intervalo contém o ponto de equilíbrio. Exemplos (k = 1): `guess` 28/40 → `answer`; 12/40 → `leave_blank`; 22/40 → `insufficient_data`; 20/29 → `insufficient_data` (n < 30, mesmo com limite inferior 0,5077). | unitário |
| CA-4 | Respostas em branco, a questões anuladas ou desatualizadas e de formato múltipla escolha não entram na contagem; acerto com `certain` entra só na classe `certain`. | unitário |
| CA-5 | Banca sem penalidade (k = 0) ou só com múltipla escolha no histórico: veredito `always_answer`, sem estatística ("Sem desconto por erro: responda sempre"). | unitário |
| CA-6 | Saída inclui, por banca, a contagem de brancos no período (só informativa) e o motivo do veredito em código (`lower_above_break_even`, `upper_below_break_even`, `interval_contains_break_even`, `too_few_answers`, `no_penalty`) para a tela traduzir. Entrada vazia → lista vazia. | unitário |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/questions/domain/guess-advice.ts` (+ teste), `index.ts` | Criar/Alterar | CA-1 a CA-6 |
| docs | doc 04, doc 07, doc 08 | Alterar (após aprovação) | § 5.5 |

### 5.2 Contratos
```ts
export const GUESS_ADVICE_WINDOW_DAYS = 60;
export const GUESS_ADVICE_MIN_ANSWERS = 30;
export const WILSON_Z_95 = 1.96;
export type GuessAdviceAnswer = {
  examBoardId: string; format: 'multiple_choice' | 'true_false';
  confidence: 'guess' | 'doubt' | 'certain' | null; correct: boolean | null; // null = blank
  answeredAt: Date; questionExcluded: boolean;                               // annulled or outdated
};
export type GuessVerdict = 'answer' | 'leave_blank' | 'insufficient_data' | 'always_answer';
export type GuessReason = 'lower_above_break_even' | 'upper_below_break_even'
  | 'interval_contains_break_even' | 'too_few_answers' | 'no_penalty';
export type GuessClassAdvice = {
  confidence: 'guess' | 'doubt' | 'certain'; n: number; hits: number; p: number | null;
  interval: readonly [number, number] | null; breakEven: number; verdict: GuessVerdict; reason: GuessReason;
};
export type BoardGuessAdvice = { examBoardId: string; penalty: number; blanks: number; classes: ReadonlyArray<GuessClassAdvice> };
export function wilsonInterval(hits: number, n: number, z?: number): readonly [number, number] | null;
export function breakEvenProbability(penalty: number): number;
export function guessAdvice(
  answers: ReadonlyArray<GuessAdviceAnswer>,
  boards: ReadonlyArray<{ id: string; wrongAnswerPenalty: number }>,
  now: Date,
  options?: { windowDays?: number; minAnswers?: number },
): ReadonlyArray<BoardGuessAdvice>;
```
Para o módulo 7: o leitor em `data/` busca, do usuário, `answers` dos últimos 60 dias com a banca e o formato da questão e as marcas de anulada e desatualizada; o bloco "Chutar ou deixar em branco?" mostra, por banca com penalidade, uma linha por classe ("Chute: 28 de 40 (70%), entre 55% e 82% — vale responder"), em texto, com o aviso dos vieses (§ 7).

### 5.3 Banco
Nenhuma mudança.

### 5.4 Interface
Nenhuma nesta spec (bloco do módulo 7, descrito em § 5.2).

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
**Doc 04 — seção nova "Chutar ou deixar em branco (Certo/Errado com desconto)"**:
> - Vale para itens Certo/Errado de banca que desconta erro (`wrong_answer_penalty = k > 0`). Responder rende, em média, `p − k(1 − p)`; compensa quando a taxa de acerto `p` passa de `k / (1 + k)` (0,5 na Cebraspe).
> - `p` é medido por classe de confiança (chute, dúvida, certeza), nas respostas Certo/Errado da banca nos últimos 60 dias, sem brancos e sem questões anuladas ou desatualizadas. O intervalo de confiança é o de Wilson a 95%.
> - Conselho: "responda" se o limite inferior passa do ponto de equilíbrio; "deixe em branco" se o limite superior fica abaixo; "dados insuficientes" com menos de 30 respostas na classe ou com o ponto de equilíbrio dentro do intervalo.
> - Banca sem desconto, ou prova de múltipla escolha: responda sempre.
> - Resultados externos não entram (não registram quantos chutes foram errados).

**Doc 08:** conselho de chute → guess advice; ponto de equilíbrio → break-even probability; intervalo de Wilson → Wilson interval; veredito → verdict (`answer`, `leave_blank`, `insufficient_data`, `always_answer`).
**Doc 07:** casos obrigatórios de CA-1 a CA-5.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `wilsonInterval`, `breakEvenProbability`, `guessAdvice` (vereditos, n = 29 e 30, limite de 60 dias, exclusões, banca sem penalidade, entrada vazia) | CA-1 a CA-6 |

## 7. Riscos e alternativas descartadas
- **Viés de seleção dos brancos:** quem deixa em branco os itens mais difíceis mede `p` só nos que respondeu; o conselho vale para "itens em que eu responderia com essa confiança". A tela precisa dizer isso.
- **Viés de contexto:** prática não é prova (sem pressão nem tempo); o conselho é indicativo.
- **Externos fora:** `external_results` guarda acertos no chute, mas não chutes errados; somar daria `p` inflado.
- **Mistura de bancas:** só Cebraspe tem penalidade hoje; o cálculo já é por banca.
- Descartadas: intervalo normal (Wald), ruim com `n` pequeno e `p` perto de 0 ou 1; conselho por assunto (n pequeno demais); bayesiano com *prior* (mais difícil de explicar sem ganho prático).

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-11-30.** Vale a recomendação em todas.
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Janela de tempo? | 60 dias; 90 dias; tudo | **60 dias**, igual ao domínio (calibração muda com o estudo); é parâmetro | Não |
| Q2 | Penalidade só no formato Certo/Errado, ou vale o `exams.objective.scoring` de cada concurso? | (a) banca com `k > 0` **e** `true_false`; (b) ler `scoring` do concurso | **(a)** agora: a prática não sabe "de que concurso" é a questão de outra prova; (b) quando houver simulado (módulo 5) | Não |
| Q3 | Mínimo de 30 respostas por classe? | 20, 30, 50 | **30** (pedido do dono; com Wilson, abaixo disso o intervalo quase sempre contém 0,5) | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
