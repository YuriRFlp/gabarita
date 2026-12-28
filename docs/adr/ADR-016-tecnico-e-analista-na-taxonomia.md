# ADR-016 — Técnico e analista na taxonomia: cargo como nível e especialidade, incidência por cargo no concurso

**Status:** aceito (dono, 2026-12-28) · **Data:** 2026-12-03 · **Origem:** [análise da nova visão](../estudos/nova-visao-analise.md) (C-2, Q-9, Q-11, § 1.2 `exams` e `incidences`) · **Relacionado:** [ADR-004](ADR-004-taxonomia-json-como-fonte.md), [ADR-015](ADR-015-catalogo-de-tribunais-e-pesos-zerados.md)

## Contexto
O Gabarita foi desenhado para o cargo de **Analista Judiciário — TI**. Hoje:

- `exams` é "um edital lido para um cargo de analista": o cargo é texto (`position`, ex.: "Analista Judiciário - Apoio Especializado - TI"), assim como o tribunal (`court`); o formato da prova (`objective`, `essay`, `rubric_id`, `duration_min`) fica na mesma linha.
- `incidences (exam_id, topic_id, value)` é a matriz assunto × concurso, com valor 0, 0,5 ou 1, completa para os 14 editais (38 × 14 = 532 linhas), e não diz de onde veio o valor.
- Os 38 assuntos e 218 subtópicos vieram dos programas de analista.

A visão nova inclui o **Técnico Judiciário — TI**. No mesmo concurso, técnico e analista têm programas, formatos e, em geral, provas em turnos diferentes; uma pessoa pode se inscrever nos dois. O ramo de especialidade também varia entre editais (desenvolvimento, infraestrutura, banco de dados, segurança, ou um cargo genérico de TI), e o mesmo tribunal muda o nome da especialidade de um edital para outro. Para concursos previstos sem edital novo, a prioridade precisa de alguma incidência, mas a regra do produto é nunca inventar conteúdo (Q-9).

## Decisão

### 1. Cargo = nível + especialidade
- **`positions`** (referência): `id`, `level` (`technician | analyst`), `specialty` (nome normalizado, ex.: "Análise de Sistemas") e `specialty_family` (`development | infrastructure | data | security | general_it`). É o cargo como categoria estável entre editais e tribunais; serve para comparar o mesmo cargo em editais diferentes (base da incidência, § 3) e para filtros do onboarding.
- **`exam_positions`** (referência): o cargo **dentro de um concurso**, unidade de incidência e de alvo do usuário (ADR-015). Campos: `id`, `exam_id`, `position_id`, título literal do edital (`notice_title`), remuneração inicial e ano (ADR-015, Q-22), data da prova e turno (`exam_date`, `exam_shift`), duração e formato da prova (`objective`, `essay`, `rubric_id`, que saem de `exams` porque técnico e analista têm formatos diferentes no mesmo concurso). Detalhe das colunas e restrições na SPEC-008.

### 2. Incidência por cargo no concurso
- **`position_incidences (exam_position_id, topic_id, value, basis, basis_exam_position_id)`**, chave `(exam_position_id, topic_id)`, substitui `incidences`:
  - `value` em 0, 0,5 ou 1 (mesma escala de hoje);
  - `basis` (`incidence_basis`): `own_notice` (lida no edital do próprio concurso) ou `previous_notice` (copiada do edital anterior, declarada);
  - `basis_exam_position_id`: nulo quando `own_notice`; obrigatório quando `previous_notice`, apontando para o cargo do edital de onde veio, diferente do próprio (`check`).
- **Incidência só existe para programa lido.** Cargo sem programa lido não tem nenhuma linha. Cargo com programa lido tem a **matriz completa** (um valor, inclusive 0, para cada assunto), para distinguir "lido e ausente" de "não lido". O gerador falha se a matriz de um cargo estiver incompleta.
- **Concurso previsto sem edital novo (Q-9):** se existir edital de TI anterior do **mesmo tribunal e do mesmo cargo** (`position_id`), o cargo novo recebe a incidência dele com `basis = previous_notice` e a interface mostra "programa do edital anterior (ano)". O JSON declara só a referência (`incidence_basis`), e o gerador faz a cópia; a base precisa ser `own_notice` (sem cadeia de cópias), conferido pelo gerador e pelo pgTAP do seed. Sem edital anterior, **nenhuma incidência**: o alvo não entra na prioridade (ADR-015, alvo elegível) e a interface avisa. A média de outros tribunais (Q-9, opção c) fica para depois.
- Quando o edital próprio sai, as linhas passam a `own_notice` e o fluxo de edital novo do ADR-015 avisa os usuários com aquele alvo.

### 3. Técnico e analista no mesmo concurso
- As provas costumam ser em turnos diferentes (`exam_date` e `exam_shift` por cargo). O usuário pode ter os dois cargos como alvo, cada um com o próprio peso. Se os dois estiverem no mesmo dia e turno, o `domain/` aponta o conflito, sem impedir.
- **A prioridade soma a contribuição de cada cargo-alvo** (ADR-015), e a união dos programas sai naturalmente da soma ponderada: assunto que cai em qualquer um dos programas tem prioridade maior que zero. Exemplo, com técnico peso 4 e analista peso 6 no mesmo concurso (fatias de 40% e 60%):

  | Assunto | Incidência técnico | Incidência analista | Prioridade |
  |---|---|---|---|
  | A | 1 | 0,5 | 0,4 × 1 + 0,6 × 0,5 = **0,70** |
  | B | 0 | 1 | 0,4 × 0 + 0,6 × 1 = **0,60** |
  | C | 1 | 0 | 0,4 × 1 + 0,6 × 0 = **0,40** |
  | D | 0 | 0 | **0** |

  Pela forma exata do ADR-015, A = (4 × 2 + 6 × 1) / (2 × 10) = 14/20. Se a prova do técnico passar, ele sai da soma e B passa a 1,0, A a 0,5 e C a 0.

### 4. Assuntos novos
Um assunto novo entra em `data/taxonomy/topics.json` **só** quando um programa de técnico (ou de analista) lido num edital trouxer conteúdo que não cabe nos 38 assuntos atuais; nunca por suposição. Ao entrar, cada cargo com matriz completa precisa receber um valor explícito para ele, conferido no programa do respectivo edital (o gerador falha enquanto faltar). O `id` segue estável (ADR-004).

### 5. Migração dos 14 editais atuais (lote 0)
Os 14 registros de `exams` viram concurso + tribunal + um `exam_position` de analista com a especialidade escolhida na leitura (as notas da v0.2 registram as escolhas, ex.: TJRJ "Analista de Sistemas", TRF-4 e TRF-6 "Análise de Sistemas de Informação"). As 532 linhas de `incidences` viram `position_incidences` com `basis = own_notice`. Quando o mesmo edital tiver cargo de técnico de TI, o programa dele é lido e entra como outro `exam_position`, com matriz própria. A troca segue expandir e depois contrair (doc 06 § Banco): as tabelas novas entram ao lado das atuais; o código passa a ler as novas; depois saem `incidences` e as colunas `court`, `position`, `objective`, `essay`, `rubric_id` e `duration_min` de `exams`. Os `id` atuais de `exams` continuam válidos durante a expansão, porque `exam_weights` e `settings.target_exam_id` os referenciam até a contração do ADR-015; o padrão de `id` dos concursos e cargos novos é definido na SPEC-008.

## Alternativas consideradas
- **Um `exam` por cargo (modelo atual):** nenhuma tabela nova, mas o mesmo concurso aparece duplicado (banca, situação, edital, tribunais repetidos em cada linha), a situação de um concurso precisaria ser atualizada em várias linhas, e "técnico e analista do mesmo concurso" não teria relação explícita para o conflito de turno. Descartada.
- **Incidência por concurso com marca de nível** (`incidences(exam_id, topic_id, level, value)`): resolve técnico e analista, mas não comporta dois cargos de analista com especialidades diferentes no mesmo edital (comum: desenvolvimento e infraestrutura) e deixa formato e data da prova sem lugar por cargo. Descartada.
- **Taxonomias separadas por nível:** cada nível com os próprios assuntos. Duplicaria os assuntos em comum (a maior parte), separaria respostas e cartões do mesmo conteúdo e quebraria a soma da prioridade para quem tem os dois alvos. Descartada.
- **Incidência média de outros tribunais para concurso sem edital:** dado derivado de fonte real, mas mistura programas de bancas diferentes. Adiada (Q-9, opção c).

## Consequências
- O mapa do edital vira "mapa do programa": a matriz é assunto × cargo-alvo do usuário.
- A incidência ganha rastreabilidade (`basis`), e nenhum valor é inventado; concursos sem edital lido nem anterior ficam visíveis no catálogo, mas fora da prioridade.
- `papers.position` (texto) e `mock_exams.exam_id` passam a ter equivalente por cargo quando o banco de questões e os simulados voltarem (fora desta fase).
- O lote 0 exige ler os programas de técnico dos 14 editais quando existirem, trabalho de pesquisa a mais no início da SPEC-008.
- Termos novos no glossário antes do código: cargo, nível do cargo, especialidade, cargo no concurso, base da incidência (já na análise § 3.4); e, fora da tabela da análise, família da especialidade (`specialty_family`), turno da prova (`exam_shift`) e título do cargo no edital (`notice_title`).
