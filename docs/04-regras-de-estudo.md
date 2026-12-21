# 04 — Regras de estudo

Regras de negócio que a aplicação implementa. Valores entre colchetes são padrões configuráveis.

## Prioridade de um assunto

```
prioridade(assunto) = Σ peso_alvo(concurso) × incidência(assunto, concurso)
```

O `peso_alvo` é o **peso efetivo** do concurso: o peso padrão (`exams.target_weight`) ou, no modo personalizado, o valor do usuário em `exam_weights` (concurso ativo sem linha pesa 0), conforme a SPEC-005 e o ADR-011. A aplicação calcula a prioridade em `domain/` (`computeTopicPriority`). A visão `v_topic_priority` (coluna `priority`, a partir de `exams.target_weight` e `incidences.value`) calcula só com os pesos padrão e serve de conferência deles. Varia de 0 a 1.

## Domínio de um assunto

```
domínio = 0,5 × taxa_de_acerto_firme + 0,5 × retenção_média
```

- **Taxa de acerto firme** (visão `v_topic_performance`, coluna `mastery_rate` = `firm_correct` / `answered`): acertos firmes divididos pelo total respondido nos últimos 60 dias, somando as respostas da aplicação **e** os resultados externos (SPEC-006):
  - Resposta da aplicação: conta 1 respondida; é acerto firme quando está certa e **não** foi marcada como chute (`confidence = 'guess'`). Respostas a questões **desatualizadas** não contam enquanto a marca existir (ver "Questões desatualizadas e gabarito preliminar").
  - Resultado externo (questões resolvidas em outras plataformas, lançadas por assunto, sem enunciado): respondidas = quantidade; acertos firmes = acertos − acertos no chute. Entra quando a data da resolução está nos últimos 60 dias do calendário de Brasília.
  - Resultado externo não tem cartão e não afeta a retenção média.
- **Retenção média**: média da probabilidade de lembrar (retrievability do FSRS) dos cartões do assunto, calculada na aplicação.
- Assunto sem respostas tem domínio 0.
- Assunto com respostas e **nenhum cartão** (a retenção média não existe) tem domínio igual à taxa de acerto firme. Com cartões, vale a fórmula acima, mesmo que a retenção média seja 0. Implementado em `src/modules/topics/domain/mastery.ts` (SPEC-004).
- A retenção média considera os cartões já revisados e revisáveis; sem nenhum, vale a regra de assunto sem cartões. Cartão nunca revisado não entra. O cartão `question` conta em cada assunto da questão; o `concept`, no assunto do subtópico (SPEC-023).

## Escolha do assunto da vez

```
urgência = prioridade × (1 − domínio)
```

O assunto com maior urgência entra no ciclo, com as exceções:
1. Assuntos de fase `post_notice` só entram quando o concurso-alvo tiver edital publicado.
2. Se a cota semanal de infraestrutura [180 min] ainda não foi cumprida e faltam até 2 dias para o fim da semana, o próximo assunto é o de perfil (`profile`) `infra` com maior urgência.
3. O mesmo assunto não é escolhido em dois dias seguidos, salvo se for o único com urgência acima de 0,2.

## Sessão diária

Disponibilidade configurada: [3 h por dia, todos os dias]. Ordem fixa, dentro das horas do dia:

1. **Revisões vencidas** (ver "Revisão (FSRS)" para quando um cartão vence), até 40% do tempo do dia.
2. **Ciclo do assunto da vez**: leitura [15 min] → questões [o restante] → cartões dos erros.
3. Tempo de revisão não usado volta para o ciclo.

Na reta final, o teto de revisões passa a [60%] (ver "Data da prova e reta final").

Exemplo com 3 h (180 min):

| Fase do estudo | Revisões | Leitura | Questões e cartões |
|---|---|---|---|
| Primeiras semanas (poucos cartões) | ~20 min | 15 min | ~145 min |
| Após 2 a 3 meses (fila maior) | até 72 min (teto de 40%) | 15 min | ~93 min |

A cota de infraestrutura [180 min/semana] equivale a cerca de 14% das 21 h semanais.

## Prática por assunto

Seleção de questões de um assunto técnico (prática avulsa; o encaixe no ciclo é do módulo 4). Implementada em `src/modules/questions/domain/practice.ts` (SPEC-006).

- **Elegibilidade:** fica fora a questão anulada, a desatualizada e a gerada por IA ainda não revisada; questão de prova real, oficial ou do usuário entra sem revisão. Questão de prova com gabarito preliminar entra. A mesma regra vale para a cobertura do banco e para os simulados.
- **Camadas:** a camada 1 (padrão) usa questões de provas de tribunais (órgãos do Poder Judiciário, inclusive conselhos) e as inéditas revisadas; a camada 2 acrescenta provas de TI de outros órgãos da mesma banca, só em assunto técnico que não seja próprio dos tribunais (`court_only`). Assuntos gerais ficam fora da prática.
- **Recência:** o filtro "desde o ano" corta as questões de anos anteriores (limite exato: o ano informado entra). Sem ano no filtro, vale a janela do assunto (`recency_window_years`, ex.: 5 anos → em 2026, desde 2022); sem janela, não há corte. O ano da questão é o da prova ou, sem prova, o ano de criação no calendário de Brasília.
- **Ordem das questões:** primeiro as nunca respondidas pelo usuário; se não houver, as respondidas há mais tempo. Dentro do grupo, sorteia-se a banca com probabilidade proporcional à prioridade por banca no assunto (uniforme se todas tiverem peso 0) e depois a questão, uniforme. Não há janela de bloqueio: com uma só questão elegível, ela volta.
- **Filtro padrão:** com concurso-alvo e edital publicado, só a banca do concurso-alvo; sem isso, todas as bancas, qualquer que seja a prioridade no assunto (as de prioridade maior que 0 são sorteadas antes). Sempre camada 1 e sem ano. O usuário pode trocar banca, camada e ano.
- **Prioridade por banca** de um assunto: Σ peso efetivo × incidência nos concursos ativos daquela banca.
- **Deixar em branco** só existe em Certo/Errado; a resposta em branco não tem `answer`, `correct` nem `confidence`.

## Volume de questões

- Volume = respostas gravadas na aplicação (inclusive em branco) + quantidade dos resultados externos.
- Contado por dia do calendário de Brasília (`America/Sao_Paulo`), nas janelas de 7 dias (hoje e os 6 anteriores) e de 30 dias (hoje e os 29 anteriores).
- Só exibição; não há meta de volume.

## Questões desatualizadas e gabarito preliminar

- Uma questão é **desatualizada** quando o gabarito oficial deixou de valer porque a norma ou a versão cobrada foi substituída. É uma marca do dono, com motivo, norma que substitui e data; não se confunde com **anulada** (ato da banca). As duas marcas são independentes.
- Questão desatualizada fica **fora** da prática, dos simulados, da cobertura e da criação automática de cartões. Cartões já ligados a ela saem da fila de revisão enquanto a marca existir, por regra da fila (suspensão derivada, sem gravar `cards.suspended`). Ela continua visível no detalhe da prova, com o aviso e o motivo.
- Respostas já gravadas a uma questão desatualizada são preservadas, mas não contam na taxa de acerto firme do domínio. Desmarcar a questão devolve tudo ao normal.
- O **estado do gabarito** é da prova: preliminar ou definitivo. Questão de prova com gabarito preliminar entra na prática e no domínio, com o aviso "Gabarito preliminar" na correção. Ela **não gera cartão automático** enquanto o gabarito for preliminar; quando a prova passar a definitiva, o módulo 3 cria os cartões pendentes.
- A auditoria de candidatas a desatualizada é feita por script (`npm run bank:audit-outdated`), que só sugere; o dono confirma caso a caso.

## Criação automática de cartões

| Evento | Resultado |
|---|---|
| Questão errada | Cria cartão do tipo `question` (se ainda não existir) |
| Questão certa com confiança "chute" (`guess`) ou "dúvida" (`doubt`) | Cria cartão do tipo `question` |
| Questão certa com "certeza" (`certain`) | Nenhum cartão |
| Resposta em branco | Cria cartão do tipo `question` (se ainda não existir) |
| Questão desatualizada ou anulada | Nenhum cartão |
| Questão de prova com gabarito preliminar | Nenhum cartão enquanto o gabarito for preliminar |
| Resultado externo | Nenhum cartão (não há questão guardada) |
| Botão "gerar cartões" no resumo **aprovado** na curadoria | Cartões `concept` a partir dos pontos-chave (via IA manual), cada um com a referência |
| Tutor de erros (questão errada, em branco ou certa com chute ou dúvida, a pedido do usuário, via skill; SPEC-018) | 1 a 3 cartões `concept` por questão, com a fonte no verso; nenhum quando a skill sugere que a questão está desatualizada |

O tutor de erros não considera questão anulada, desatualizada ou de prova com gabarito preliminar, e é a única exceção à regra de que cartão de conceito por IA nasce de resumo aprovado. A explicação dele fica na conta de quem pediu; não vira comentário da questão.

O limite de cartões novos por dia [20] vale para a fila de revisão, não para a criação.

As respostas gravadas antes do módulo 3 e as de provas que passaram a definitivas geram seus cartões na abertura da revisão, uma vez, sem duplicar.

## Revisão (FSRS)

- Biblioteca `ts-fsrs`, retenção desejada [0,90].
- Notas: 1 Errei, 2 Difícil, 3 Bom, 4 Fácil.
- Cada revisão atualiza `cards` e grava uma linha em `review_logs`.
- Cartões de questão desatualizada ou anulada saem da fila e da retenção enquanto a marca existir, sem gravar `cards.suspended`.
- Um cartão em revisão vence no dia do vencimento (Brasília); em aprendizado ou reaprendizado, no horário.
- Passos curtos de aprendizagem da biblioteca (1 e 10 min; reaprendizado 10 min). Quando não há mais nada na fila, o cartão em aprendizado que vence em até [20 min] é mostrado antes da hora (aprender adiante).
- O limite de novos é contado pelos cartões novos avaliados no dia. A ordem da fila é: aprendizado e reaprendizado, revisões, novos.
- A fila não tem teto de quantidade até o módulo 4 (planejador), que distribui o tempo do dia.
- Revisões feitas sem conexão valem como as demais e são enviadas ao reconectar. Se o cartão tiver sido avaliado em outra aba ou aparelho depois de baixado, ou tiver saído da revisão, a revisão offline é ignorada e o dono é avisado (SPEC-021).
- Para revisar sem conexão, o aparelho baixa os cartões necessários até o fim de amanhã (Brasília), no máximo [100], na ordem da fila: aprendizado e reaprendizado, revisões que vencem até amanhã e novos até o que resta do limite de hoje mais o de amanhã.
- Revisão offline com horário mais de [5 min] à frente do servidor é ignorada (relógio do aparelho adiantado).
- Revisões feitas sem conexão seguem a regra da reta final com a data atual do servidor e o dia em que foram feitas.
- Ao sair da conta com revisões feitas sem conexão ainda não enviadas, o Gabarita tenta enviá-las (por até [10 s]); o que não puder ser enviado só é apagado depois de o dono confirmar (SPEC-021, Emenda 1).

## Data da prova e reta final

Implementada em `src/modules/settings/domain/exam-date.ts` e `src/modules/review/domain/exam-schedule.ts` (SPEC-019).

- A data da prova é opcional e exige concurso-alvo. Trocar o concurso-alvo apaga a data, salvo se uma data nova for informada junto.
- **Reta final:** são as últimas [4] semanas antes da prova, da data menos 28 dias até a véspera.
- **Revisão na reta final:** todo cartão já estudado passa por pelo menos uma revisão na reta final. Se uma revisão feita antes da reta final marcaria o próximo vencimento para depois da véspera da prova, o vencimento vai para um dia da reta final, escolhido de forma fixa pelo cartão para espalhar a carga. Esse dia nunca fica antes do vencimento natural de uma nota menor que continue até a véspera (por exemplo, "Bom" nunca vence antes de "Difícil"), e por isso várias notas podem cair no mesmo dia. Revisões feitas na reta final, no dia da prova ou depois seguem o FSRS sem mudança. Os cartões já agendados para depois da véspera, ao definir ou antecipar a data, são distribuídos em ordem de vencimento pelos dias da reta final que faltam. O vencimento original não é guardado.
- **Reta final no estudo do dia (módulo 4):** (1) o ciclo não escolhe assunto sem nenhuma resposta e sem cartões; entre os já estudados, a escolha segue a urgência; (2) o teto de revisões sobe de 40% para [60%] do tempo do dia; o que sobrar volta para questões do assunto da vez; (3) o limite de cartões novos por dia continua valendo. **Simulados (módulo 5):** [2] por semana no formato da banca do concurso-alvo, contra [1] fora da reta final.
- **Depois da prova:** a aplicação avisa que a data passou e pede para atualizar o concurso-alvo ou a data.

## Simulados

- Montados com a distribuição do concurso escolhido (JSON `exams.objective`, chave `distribution`), sorteando questões não respondidas nos últimos 30 dias, quando houver.
- Nota calculada pela regra da banca: Cebraspe com penalidade de erro e nota mínima por prova; FCC com pesos 1 e 2 e escala 0–10; Fumarc com 60% do total e nenhuma disciplina zerada.
- Questões anuladas ou desatualizadas não entram no sorteio.
- Respostas de simulado alimentam domínio e criação de cartões como qualquer outra resposta.

## Discursivas

- Escrita à mão, digitada depois; a plataforma conta linhas e compara com os limites do concurso.
- No modo manual, o prompt de correção leva o texto, o tema e a rubrica da banca escolhida e pede a nota em JSON, critério por critério.
- O painel mostra a evolução por critério (ex.: morfossintaxe ao longo do tempo).
