# SPEC-006 — Banco de questões

**Status:** concluida · **Criada:** 2026-11-19 · **Atualizada:** 2026-12-12
**Módulo:** `src/modules/questions` (novo), `src/modules/ai` (novo, só o modo manual), `src/modules/topics` (leitura da prioridade por banca), `src/shared/ui`, `design/` · **ADRs relacionados:** ADR-002, ADR-004, ADR-005, ADR-006, ADR-007, ADR-008, ADR-010, ADR-011, ADR-013; [ADR-020](../adr/ADR-020-tipo-do-orgao-em-papers.md) (aceito); [ADR-021](../adr/ADR-021-escrita-em-lote-por-funcao-sql.md) (aceito)

> **Atenção:** a [Emenda 2](#11-emenda-2--banco-somente-leitura-para-a-aplicação-2026-12-10) (§ 11) retira as questões inéditas e as escritas no banco de questões feitas pela aplicação. Onde o texto anterior disser o contrário, vale a emenda.
> A [Emenda 3](#12-emenda-3--ajustes-antes-das-telas-2026-12-11) (§ 12) reescreve os critérios afetados por essa retirada, muda o filtro padrão da prática e define a formatação dos enunciados.

## 1. Objetivo
Montar o banco de questões do módulo 2 (`docs/01-visao-e-escopo.md` § Módulos do MVP): importar provas reais, uma por vez, com extração assistida pelo modo manual de IA, e completar as lacunas com questões inéditas revisadas, nos formatos múltipla escolha e Certo/Errado, só em assuntos técnicos. Sobre esse banco, a **prática por assunto** no formato de cada banca grava cada resposta com a confiança, o que já alimenta o domínio do mapa do edital. Para o volume que o banco próprio não alcança, o **registro de resultados externos** deixa o dono lançar, por assunto, o resultado de questões resolvidas em outras plataformas (quantidade, acertos, acertos no chute, data), sem copiar enunciado; esse resultado entra no domínio do assunto e na métrica de volume. O banco também serve, depois, à etapa de questões da sessão diária (módulo 4), aos cartões de erro (módulo 3) e aos simulados (módulo 5).

Motivação do volume (dado, não regra): o levantamento de notas de corte em listas de TI de tribunais, registrado em `docs/referencias/notas-de-corte.md` (arquivo criado fora desta spec), indica aprovação com cerca de 60 a 65% de acerto na FCC e 33 a 45% líquido na Cebraspe no piso, e 70 a 80% (FCC) e 60 a 68% líquido (Cebraspe) no topo; na FCC a discursiva pesa metade do total. Isso sustenta um banco próprio menor e curado (provas oficiais e inéditas), com meta de cobertura modesta (§ 4.5), complementado pelo volume externo. As regras do doc 04 não mudam por causa desse dado.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Módulo 2: importação de provas reais e questões inéditas; múltipla escolha e Certo/Errado; registro de confiança | `docs/01-visao-e-escopo.md` § Módulos do MVP | O registro de confiança entra pela prática por assunto (§ 3). |
| Importação automática e em massa de provas fica fora do MVP | `docs/01-visao-e-escopo.md` § Fora do MVP | A importação é manual e assistida, uma prova por lote. Decisão do dono (P2 f, 2026-11-20): opção C fora do MVP. |
| Risco "banco começa pequeno": importar provas reais aos poucos e completar com inéditas | `docs/01-visao-e-escopo.md` § Riscos conhecidos | Ordem A → B decidida pelo dono (P2 f): provas reais primeiro, inéditas só para lacunas apontadas pela cobertura (§ 5.6). |
| Concursos fora dos tribunais ficam fora do MVP | `docs/01-visao-e-escopo.md` § Fora do MVP | Vale para **concursos-alvo** (`exams`). Questões de TI de outros órgãos entram como treino na camada 2 (P1 a), sem virar concurso-alvo (ADR-020). |
| Fase pré-edital neutra quanto à banca no TRT-3 | `docs/01-visao-e-escopo.md` § Riscos conhecidos | Afeta a banca padrão do filtro da prática. Decidido (d, § 8): sem edital publicado, todas as bancas com prioridade por banca maior que 0 no assunto, com sorteio ponderado (CA-31, CA-32). |
| `papers` guarda metadados da prova; uma prova pode não pertencer a um concurso-alvo | `docs/03-modelo-de-dados.md` § Conteúdo | O tipo do órgão passa a ser registrado em `papers.agency_kind` (ADR-020). |
| `questions`: restrição entre formato e gabarito; `content_hash` impede importação duplicada; `base_text` para itens Cebraspe com cenário comum | `docs/03-modelo-de-dados.md` § Conteúdo | A restrição passa a aceitar gabarito nulo **só** em questão anulada (l, § 5.3). O `content_hash` é calculado sobre o conteúdo normalizado (§ 5.2). |
| `question_topics`: uma questão pode cobrir mais de um assunto | `docs/03-modelo-de-dados.md` § Conteúdo | Até 3 assuntos por questão; subtópico opcional, informado pelo nome e resolvido para o `uuid`. |
| `ai_requests` é a trilha de auditoria do conteúdo gerado por IA | `docs/03-modelo-de-dados.md` § IA; `docs/02-arquitetura.md` § Modos de IA | A extração usa o novo tipo `paper_extraction`; a geração de inéditas usa o tipo existente `questions`. A resposta colada fica em `raw_response`, e a importação a marca como `imported` na mesma transação. |
| Tabelas de conteúdo com acesso total para autenticados enquanto o uso é pessoal; tabelas pessoais com RLS de dono | ADR-005 | Uma tabela nova, **pessoal**: `external_results`, com a política `owner_external_results` (§ 5.3). `papers`, `questions` e `question_topics` continuam compartilhadas; `ai_requests` e `answers` continuam pessoais. |
| Sessão diária: leitura e depois questões do assunto da vez | `docs/04-regras-de-estudo.md` § Sessão diária | Esta spec entrega a seleção de questões de um assunto (prática avulsa). O encaixe no ciclo é do módulo 4. |
| Domínio usa a taxa de acerto firme dos últimos 60 dias; chute não conta | `docs/04-regras-de-estudo.md` § Domínio; SPEC-004 | Cada resposta da prática grava `confidence`; `v_topic_performance` passa a ter dados. Os resultados externos entram na mesma taxa (acertos firmes = acertos − acertos no chute), o que **altera o texto da regra** do doc 04: mudança a aprovar junto com a spec (§ 2.3). O mapa do edital mostra o domínio sem mudança de código no módulo `topics`. |
| Cartões criados por erro, chute ou dúvida | `docs/04-regras-de-estudo.md` § Criação automática de cartões | Decidido (n, § 8): a criação fica para a spec do módulo 3. Resultado externo nunca gera cartão (não há questão guardada). |
| Assuntos gerais (português, direito, legislação geral) | Decisão do dono (2026-11-20) | Fora desta spec, para uma spec própria futura (exige ampliar a taxonomia da SPEC-004 e a regra de camadas). Banco, prática, cobertura e resultados externos aceitam só assuntos com `category = 'specific'`; questão de assunto geral na prova vai para `skipped` com motivo `general_topic`. |
| Banco próprio só com provas oficiais e inéditas; nada copiado de plataformas de questões | Decisão do dono (2026-11-20) | Importar ou transcrever questões de plataformas como a Tec Concursos fica fora (§ 7). O volume dessas plataformas entra só como resultado agregado (§ 4.8). |
| Simulados sorteiam questões não respondidas nos últimos 30 dias | `docs/04-regras-de-estudo.md` § Simulados | Fora desta spec. A elegibilidade (§ 5.2) é a mesma que os simulados vão usar. |
| IA em três modos, manual como padrão, atrás de `AIProvider`; conteúdo gerado é armazenado e reutilizado | ADR-002; `docs/02-arquitetura.md` § Modos de IA | Esta spec cria o módulo `ai` com a interface `AIProvider` e as implementações `manual` e `off` (a `api` responde "não disponível"). No modo `off`, extração e geração ficam ocultas. |
| JSON colado inválido, incompleto ou com campos extras é rejeitado com mensagem clara | `docs/07-estrategia-de-testes.md` § Casos obrigatórios do domínio | Vale para os dois JSON (extração e inéditas): CA-1 a CA-3. |
| Taxonomia em JSON versionado; ids de assunto estáveis | ADR-004 | As questões se ligam a `topics.id` e `subtopics.id`. Duas propriedades novas por assunto entram no JSON da taxonomia: `court_only` e `recency_window_years` (§ 5.3), com os valores decididos em b e c (§ 5.3, Seed). |
| Questões ficam só no banco, com exportação; `seed.sql` não cresce | Decisão do dono (P3, 2026-11-20); SPEC-002 (backup) | Importação direta pela aplicação; exportação em JSON para leitura e portabilidade; a recuperação é pelo backup da SPEC-002. |
| Toda entrada externa validada com Zod; domínio puro; resultado tipado | `docs/06-padroes-de-codigo.md` | Zod cuida da forma do JSON (em `actions/`); as regras de coerência ficam em `domain/` (§ 5.2). |
| Migração aditiva, aplicada antes do merge | `docs/06-padroes-de-codigo.md` § Banco | Tabela nova, colunas com padrão ou anuláveis, valor novo de enum, índice, visão nova, visão `v_topic_performance` recriada com as mesmas colunas e tipos, e função. Afrouxar `answer_key` (tirar o `not null`) é compatível com o código em produção, que não lê `questions`; recriar `v_topic_performance` sem mudar colunas é compatível com o leitor atual do módulo `topics` (§ 5.7). |
| Direção visual "Folha de prova", AA, teclado, 360 px; componente novo entra em `design/` antes do código | ADR-010; ADR-013; `docs/05-identidade-visual.md`; doc 06 § Interface | O `Option` (já em `design/components.css`, sem componente React) ganha o componente nesta spec. |
| Código em inglês, interface em português, glossário | ADR-007; `docs/08-glossario.md` | Termos novos em § 5.2; entram no glossário antes do código. |

### 2.1 Decisões do dono registradas (2026-11-20)
| Pergunta do esqueleto | Decisão |
|---|---|
| P1 a | Prática em camadas. **Camada 1** (padrão): assunto + banca, questões de tribunais. **Camada 2**: mesma banca, qualquer órgão que cobre TI, **só em assuntos técnicos**. Sem questões de outras áreas fora de TI. |
| P1 e | Inéditas entram na **camada 1**. |
| P1, item 7 | Camada, banca e janela de recência são **parâmetros do filtro**, não constantes do domínio. |
| P2 f | Ordem **A** (provas reais oficiais com extração pelo modo manual de IA) → **B** (inéditas só para lacunas); **C** (importação em massa) fora do MVP. |
| P2 h | Inéditas exigem a marca **"revisada"** antes de entrar na prática. |
| P2 j | Guardar **só o gabarito definitivo** e a marca de **anulada**. |
| P3 | Questões **só no banco** (importação direta pela aplicação), **com exportação**; `seed.sql` não cresce; o backup da SPEC-002 cobre. |
| b, c, d, g, i, k, l, m, n, o, p, q, r, u, v | Aceitas as recomendações do arquiteto (detalhe em § 8). |
| Volume | O banco próprio continua com provas oficiais (A) e inéditas (B). **Importar de plataformas** como a Tec Concursos **não entra**. Entra o **registro de resultados externos** por assunto (quantidade, acertos, confiança, data, banca opcional, plataforma em texto livre), sem copiar enunciado, alimentando o domínio e a métrica de volume. |
| Assuntos gerais | Português, direito e legislação geral ficam **fora**, para uma spec própria futura. |

### 2.3 Mudanças de regra a aprovar junto com a spec
Estas mudanças entram no doc 04 no fechamento; aprovar a spec é aprová-las.

| Doc 04 | Hoje | Passa a ser |
|---|---|---|
| § Domínio de um assunto, taxa de acerto firme | "acertos dos últimos 60 dias que não foram marcados como chute, divididos pelo total respondido" (só `answers`, via `question_topics`) | O total respondido e os acertos firmes somam as respostas da aplicação **e** os resultados externos com data nos últimos 60 dias. Num resultado externo, respondidas = quantidade e acertos firmes = acertos − acertos no chute. A fórmula do domínio (0,5 × taxa + 0,5 × retenção) não muda; resultado externo não tem cartão e não afeta a retenção. |
| Seção nova "Prática por assunto" | — | Elegibilidade (CA-28), camadas (CA-29), recência (CA-30), ordem das questões (m, CA-31), filtro padrão (d, CA-32) e "Deixar em branco" só em Certo/Errado (q). |
| Seção nova "Volume de questões" | — | Volume = respostas gravadas na aplicação (inclusive em branco) + quantidade dos resultados externos, contadas por dia do calendário em `America/Sao_Paulo`, nas janelas de 7 e 30 dias (hoje e os dias anteriores). Só exibição; sem meta nesta spec (pergunta x). |

### 2.2 Schema atual e como cada lacuna é resolvida
Schema conferido em `20261116000000_initial_schema.sql`, sem mudanças nas migrações posteriores: `exam_boards` (7 bancas; `default_format`, `wrong_answer_penalty`), `papers` (`exam_board_id`, `agency` texto livre, `year`, `position`, `exam_id` opcional, `source_url`; único em `(exam_board_id, agency, year, position)`), `questions` (`paper_id` opcional com `on delete set null`, `number`, `exam_board_id`, `format`, `base_text`, `statement`, `options`, `answer_key not null` com `check` de coerência, `commentary_md`, `source`, `annulled`, `content_hash` único; índice só em `paper_id`), `question_topics` (PK `(question_id, topic_id)`, `subtopic_id` opcional), `ai_requests` (`type`, `mode`, `reference`, `prompt`, `raw_response`, `status`, `imported_at`) e `answers` (`answer` e `correct` nulos em branco, `confidence`, `time_sec`).

| Lacuna do esqueleto | Resolução |
|---|---|
| (a) Tipo ou área do órgão | Enum `agency_kind` (`court`, `other`) em `papers` (ADR-020). A área não é modelada: só se importam provas de cargos de TI (P1 a). |
| (b) Data de referência para recência | Sem coluna nova. O ano da questão é derivado no domínio (`questionYear`): `papers.year` se houver prova; senão, o ano de `created_at` em `America/Sao_Paulo`. |
| (c) Índice em `questions (exam_board_id)` | Índice parcial `idx_questions_board on questions (exam_board_id) where not annulled`. |
| (d) Origem do comentário | Coluna `questions.commentary_source content_source` (anulável; obrigatória quando há comentário). Decidido em g: prova real fica `past_paper` e o comentário da IA fica `ai_manual`. |
| (e) Gabarito preliminar | Fechada pela decisão P2 j: não se guarda. Questão anulada fica com `answer_key` nulo (l). |
| (f) Tipo de `ai_request_type` para a extração | Valor novo `paper_extraction`. |
| Marca "revisada" (P2 h) | Coluna `questions.reviewed_at timestamptz` (nula = não revisada). |
| Assuntos só de tribunal e de mudança rápida | Colunas `topics.court_only` e `topics.recency_window_years`, vindas do JSON da taxonomia (ADR-004). |
| Resultados externos | Tabela pessoal nova `external_results` (§ 5.3), somada em `v_topic_performance`. Reusar `answers` foi descartado (§ 5.3, "Por que não reusar `answers`"). |

Observação mantida do esqueleto: `docs/02-arquitetura.md` ainda cita `ia_solicitacoes`; o nome real é `ai_requests`. Ajuste trivial de documentação, feito no fechamento desta spec.

## 3. Escopo
**Dentro:**
- **Módulo `ai` mínimo** (ADR-002): interface `AIProvider`, implementação `manual` (grava `ai_requests` e devolve o prompt), `off` (recusa) e `api` (responde "não disponível"); repositório de `ai_requests`. O modo vem de `settings.ai_mode` (padrão `manual`; sem linha em `settings`, vale `manual`).
- **Importação de prova real (opção A)**, uma prova por lote, em três passos numa só página por solicitação: (1) gerar o prompt de extração e copiá-lo para o chat do Claude, junto com o PDF da prova e do gabarito definitivo; (2) colar o JSON e informar quantas questões a prova tem; (3) ver a prévia (erros, avisos, contagens, amostra de conferência), marcar "Conferi a amostra com o PDF" e importar. Importação atômica (ADR-021). Descartar a solicitação.
- **Validação** do JSON: forma (Zod estrito) e coerência (domínio): formato × gabarito, alternativas, anulada, numeração e contagem, assuntos e subtópicos da taxonomia, concurso vinculado, duplicata no lote e no banco, prova já importada.
- **Questões que dependem de figura** (o) e **questões de assunto geral** (português, direito, legislação) não são importadas: o JSON as lista em `skipped` (motivos `figure` e `general_topic`), e elas contam na numeração.
- **Questões inéditas (opção B)**, só em assuntos técnicos: gerar o prompt para assunto × banca × formato × quantidade (padrão 5, de 1 a 10; r), colar o JSON, prévia e importação como não revisadas; tela **"Inéditas para revisar"** com "Marcar como revisada" e "Excluir".
- **Prática por assunto** (assuntos técnicos): filtro na URL (assunto, bancas, camada, desde o ano), filtro padrão pela regra d, próxima questão pela regra m, resposta com confiança (Chute, Dúvida, Certeza), "Deixar em branco" só em Certo/Errado (q), correção com ícone e texto, gabarito, comentário e origem; grava em `answers`. Link "Praticar este assunto" no detalhe de assunto técnico (`/topics/<id>`).
- **Registro de resultados externos** (`/questions/external`): lançar, por assunto técnico, o resultado de questões resolvidas fora (quantidade, acertos, acertos no chute, data, banca opcional, plataforma em texto livre), sem campo para enunciado; listar os lançamentos recentes e excluir um lançamento errado. Entra no domínio (`v_topic_performance`) e no volume. Link "Lançar resultado externo" no detalhe de assunto técnico.
- **Volume de questões**: resumo de 7 e 30 dias (aplicação + externos) em `/questions` e em `/questions/external`.
- **Página "Banco de questões"** (`/questions`): totais, volume, cobertura por assunto × banca e camada com as lacunas destacadas (meta padrão 30, k), provas importadas, inéditas pendentes, atalhos para importar, gerar, lançar resultado externo e exportar.
- **Exportação** do banco em JSON (`/questions/export`).
- **Banco:** uma migração aditiva (§ 5.3) com a tabela pessoal `external_results`, enum e colunas novas, valor novo de `ai_request_type`, índice, visão `v_question_coverage`, `v_topic_performance` recriada somando os externos e a função `import_question_batch`; ajuste de `scripts/generate_seed.py` e do JSON da taxonomia para `court_only` e `recency_window_years` (valores de b e c).
- **Design system:** componentes `Option`, `TextareaField`, `CopyButton` e `ConfidencePicker` em `design/` e no doc 05 antes do código; item "Questões" na barra lateral (u). **Mockup estático da prática** (v) feito pelo `especialista-frontend` em `docs/specs/assets/SPEC-006-pratica.html` antes da aprovação.
- **Documentação:** glossário, docs 02, 03, 04 (mudanças de § 2.3), 05, 06 (regra do ADR-021), 07, runbook (correção de questão por SQL, p), `CHANGELOG.md`.

**Fora (fica para depois):**
- Importação em massa, raspagem de sites e API de terceiros (P2 f).
- **Importar, transcrever ou guardar print de questões de plataformas de questões** (Tec Concursos e similares): decisão do dono; só o resultado agregado entra (§ 4.8, § 7).
- **Assuntos gerais** (português, direito, legislação geral) no banco, na prática, na cobertura e nos resultados externos: spec própria futura, que precisa ampliar a taxonomia da SPEC-004 e a regra de camadas. Esta spec não a cria.
- Meta de volume e acompanhamento do volume ao longo do tempo (pergunta x; painel do módulo 7).
- Resultado externo por subtópico, edição de lançamento (exclui e lança de novo) e importação de planilha de resultados.
- Gabarito preliminar e histórico de alterações após recurso (P2 j).
- Criação automática de cartões (módulo 3; n).
- Encaixe da prática na sessão diária (módulo 4), simulados (módulo 5) e painel por banca (módulo 7).
- Edição de questão importada (enunciado, gabarito, assuntos) e exclusão de prova (p).
- Questões com figura (imagens no Supabase Storage) (o).
- Modo de IA via API e seção "IA" em Configurações (SPEC-005 P-8).
- Reimportar o arquivo exportado.
- Atalhos de teclado próprios na prática (os controles nativos bastam no MVP; reavaliar com uso).

## 4. Critérios de aceite
Fixtures dos testes usam **questões fictícias** escritas para o teste (nunca texto de prova real nem de plataforma de questões). Exemplo usado em vários critérios, **lote L1**: prova fictícia da FCC, órgão "TRT-99", `agency_kind = 'court'`, ano 2024, 10 questões numeradas de 41 a 50 (múltipla escolha, A a E), a 47 anulada sem gabarito, a 49 em `skipped` por figura, assuntos `banco_dados` e `redes`.

### 4.1 Validação do JSON colado (forma e coerência)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado um texto colado que não é JSON (ex.: L1 sem a última chave), quando valido, então a prévia mostra "A resposta colada não é um JSON válido" com a posição do erro informada pelo `JSON.parse`; `raw_response` fica gravado, `status` continua `awaiting_response` e nada é importado. Vale para extração e inéditas. | unitário · integração |
| CA-2 | Dado L1 sem um campo obrigatório (ex.: `questions[2].answer_key` ausente, `paper.year` ausente, `questions` vazio), quando valido, então cada problema aparece com o caminho em português ("Questão 43: falta o gabarito", "Prova: falta o ano") e nada é importado. Campo anulável precisa estar presente com `null`. | unitário |
| CA-3 | Dado L1 com uma chave desconhecida em qualquer nível (ex.: `questions[0].difficulty`, `paper.booklet`, chave na raiz), quando valido, então é rejeitado citando a chave ("Questão 41: campo não esperado `difficulty`"). | unitário |
| CA-4 | Formato × gabarito, alternativas: rejeita `true_false` com gabarito fora de `C`/`E` ou com `options` não nulo; `multiple_choice` sem `options`, com menos de 4 ou mais de 5 alternativas, com letras fora da sequência a partir de `A` ou repetidas, ou com gabarito que não é uma das letras presentes (4 alternativas e gabarito `E`). Aceita `true_false` com `C`/`E` e `multiple_choice` A–D ou A–E coerente. | unitário |
| CA-5 | Anulada: questão com `annulled: true` e `answer_key: null` é aceita; `annulled: true` com gabarito é rejeitada ("questão anulada não leva gabarito"); `annulled: false` com `answer_key: null` é rejeitada. | unitário |
| CA-6 | Numeração e contagem: dado o número esperado informado pelo usuário (10 para L1), os números de `questions` mais os de `skipped` formam uma sequência contínua (o início não precisa ser 1), sem repetição, com tamanho igual ao esperado. Rejeita: número repetido (entre questões ou entre questão e pulada), lacuna (41 a 50 sem a 45) e contagem diferente ("A prova tem 10 questões; o JSON tem 9"). Número esperado ausente, zero ou acima de 200 é rejeitado no formulário. | unitário |
| CA-7 | Assuntos: rejeita `topic_id` de assunto geral (`category = 'general'`, ex.: `portugues`) com "Questão 44: assunto geral fica fora do banco nesta versão; liste a questão em `skipped` com motivo `general_topic`"; rejeita `topic_id` inexistente na taxonomia, subtópico cujo nome não existe naquele assunto (a mensagem lista os nomes válidos), assunto repetido na mesma questão, zero ou mais de 3 assuntos. O subtópico é comparado pelo nome exato do banco (`subtopics.name`). | unitário |
| CA-8 | Prova: rejeita `exam_board_id` inexistente; `exam_id` inexistente; `exam_id` cuja banca ou ano diferem dos da prova; `exam_id` com `agency_kind = 'other'`; `source_url` que não seja `https`. | unitário |
| CA-9 | Duplicata no lote: duas questões do mesmo JSON com o mesmo conteúdo normalizado são rejeitadas, citando os dois números. | unitário |
| CA-10 | `canonicalQuestionContent`: o mesmo conteúdo com espaços extras, quebras de linha `\r\n`, espaço não separável ou outra forma Unicode (NFD × NFC) gera o mesmo texto canônico e o mesmo `content_hash`; mudar uma letra do enunciado, de uma alternativa, do texto-base, a banca ou o formato muda o hash; gabarito, anulada, comentário e assuntos não mudam. O hash tem o prefixo de versão `v1:` seguido de 64 dígitos hexadecimais (SHA-256). | unitário |
| CA-11 | Avisos que não bloqueiam: formato da questão diferente do `default_format` da banca; questão sem subtópico; prova sem `exam_id` cujo órgão e ano coincidem com um concurso cadastrado ("Vincular ao concurso TRT-3 2022?"). | unitário |
| CA-12 | Mensagens: até 20 problemas, na ordem do JSON, com o resumo "e mais N problemas" acima disso; todas em português. Resposta colada acima de 1 MB é rejeitada antes do `JSON.parse`; mais de 200 questões, também. | unitário |

### 4.2 Prévia e importação de prova real
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-13 | Dado o modo `manual`, quando aciono "Gerar prompt de extração", então é criada uma `ai_requests` com `type = 'paper_extraction'`, `mode = 'manual'`, `status = 'awaiting_response'` e o prompt contém: o esquema do JSON com um exemplo, os 28 ids de assunto técnico (`category = 'specific'`) com os nomes dos subtópicos e nenhum assunto geral, os 7 ids de banca, os 14 concursos (id, órgão, ano, banca), os órgãos já presentes em `papers` e as regras (gabarito definitivo, anulada sem gabarito, figura em `skipped` com `figure`, questão de assunto geral em `skipped` com `general_topic`, só cargos de TI). A página da solicitação mostra o prompt e o botão "Copiar prompt". | unitário (prompt) · integração |
| CA-14 | Dado o modo `off`, então "Importar prova" e "Gerar inéditas" não aparecem, a rota de importação mostra o aviso "A IA está desligada" e nenhuma `ai_requests` é criada; o banco, a cobertura, a prática e a exportação continuam disponíveis. | componente · integração |
| CA-15 | Dado L1 válido, quando colo o JSON e informo 10, então a prévia mostra banca, órgão, tipo do órgão ("Tribunal"), ano, cargo, link oficial e as contagens: 9 novas (inclui a anulada), 1 pulada por figura, 0 já no banco, 1 anulada; mais a lista de avisos. | integração · E2E |
| CA-16 | Dado que a prova `(fcc, TRT-99, 2024, cargo)` já existe, quando valido, então a prévia bloqueia com "Esta prova já foi importada em <data>" e não oferece "Importar". | integração |
| CA-17 | Dado que 2 questões de L1 já existem no banco (mesmo `content_hash`, de outra prova), quando valido, então elas aparecem como "Já no banco (prova X, questão Y)", não serão importadas e contam na numeração (CA-6); dado que todas já existem, então a prévia bloqueia com "Nada a importar". | integração |
| CA-18 | Amostra de conferência: a prévia destaca `sampleSize(n)` das `n` questões novas (regra i: 10% arredondado para cima, mínimo 5, máximo 10, nunca mais que `n`; `sampleSize(4) = 4`, `sampleSize(8) = 5`, `sampleSize(60) = 6`, `sampleSize(61) = 7`, `sampleSize(120) = 10`), escolhidas com aleatoriedade semeada pelo id da solicitação, de modo que recarregar a página mostra a mesma amostra; cada questão da amostra aparece inteira (texto-base, enunciado, alternativas, gabarito, assuntos). "Importar prova" exige a caixa "Conferi a amostra com o PDF"; sem ela, a ação devolve o erro e nada é gravado. | unitário · integração · E2E |
| CA-19 | Dado L1 válido e a amostra conferida, quando importo, então numa única transação: 1 linha em `papers` (com `agency_kind`), 9 em `questions` (`source = 'past_paper'`, `exam_board_id` da prova, `number`, `annulled`, `answer_key` nulo na 47, `commentary_source = 'ai_manual'` nas que têm comentário e nulo nas sem comentário (g), `reviewed_at` nulo, `content_hash`), as linhas de `question_topics` com o `subtopic_id` resolvido, e a `ai_requests` passa a `imported` com `imported_at`. Volto para `/questions` com "Prova importada: 9 questões". | integração · pgTAP |
| CA-20 | Atomicidade: dado um lote em que a última questão falha no banco (ex.: `content_hash` inserido por outra sessão entre a prévia e a importação), quando importo, então nenhuma linha do lote fica gravada (prova, questões, assuntos) e a solicitação continua `awaiting_response`; a página mostra "A importação não foi concluída; nada foi gravado" e refaz a prévia. | pgTAP · integração |
| CA-21 | A importação revalida a partir do `raw_response` gravado (não de dados enviados pelo navegador): alterar o JSON exige colar e validar de novo. Importar uma solicitação já `imported` ou `discarded` é recusado ("Esta solicitação já foi concluída"), sem duplicar nada. | integração |
| CA-22 | "Descartar" muda a solicitação para `discarded`; a página deixa de aceitar colagem e importação e oferece "Nova importação". | integração · componente |

### 4.3 Questões inéditas
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-23 | Dado assunto `ia_ml`, banca `cebraspe`, formato `true_false` e quantidade 5 (padrão 5, de 1 a 10; r), quando gero o prompt, então é criada uma `ai_requests` com `type = 'questions'` e `reference = {topic_id, subtopic_id, exam_board_id, format, quantity}`, e o prompt pede questões no estilo da banca, com gabarito e comentário, no esquema de inéditas. | unitário (prompt) · integração |
| CA-24 | Validação das inéditas: além de CA-1 a CA-4, CA-7 e CA-9, rejeita quantidade diferente da pedida, formato diferente do pedido, questão sem o assunto pedido entre os seus assuntos, campo `paper`, `number` ou `annulled` presente (o esquema de inéditas não os tem). | unitário |
| CA-25 | Dado o lote válido, quando importo, então as questões ficam com `source = 'ai_manual'`, `paper_id` e `number` nulos, `annulled = false`, `exam_board_id` da solicitação, `commentary_source = 'ai_manual'` e `reviewed_at` nulo, na mesma transação que marca a solicitação como `imported`. | integração · pgTAP |
| CA-26 | Inédita não revisada não aparece na prática nem conta na cobertura; aparece em "Inéditas para revisar" e no total "N pendentes" de `/questions`. | unitário · integração |
| CA-27 | "Marcar como revisada" grava `reviewed_at = now` e a questão passa a contar na prática e na cobertura (camada 1). "Excluir" apaga a questão (e os assuntos, em cascata). A ação recusa marcar ou excluir questão que não seja de origem IA (`ai_manual`, `ai_api`), e recusa excluir questão já revisada. | integração · E2E |

### 4.4 Prática por assunto
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-28 | Elegibilidade (`isPracticeEligible`): fora se anulada; fora se de origem IA sem `reviewed_at`; dentro se `past_paper`, `official` ou `user`, sem exigência de revisão; fora se a banca não está entre as do filtro; fora se não cobre o assunto do filtro. | unitário |
| CA-29 | Camadas: com `layer = 'courts'`, entram questões de prova com `agency_kind = 'court'` e inéditas (sem prova); ficam fora as de `agency_kind = 'other'`. Com `layer = 'all_agencies'`, entram também as de `other`, **só** se o assunto do filtro não for `court_only` (b: `pdpj_stack`, `cnj_normativos`, `contratacoes_ti`); para assunto `court_only`, a camada 2 devolve o mesmo conjunto da camada 1 e a interface diz "Este assunto é próprio dos tribunais; outros órgãos não entram". A verificação de `category = 'specific'` continua no domínio como defesa (assunto geral nunca chega à prática, CA-39). | unitário |
| CA-30 | Recência: com `sinceYear = 2021`, fica fora a questão cujo `questionYear` é 2020 e entra a de 2021 (limite exato); `questionYear` é o ano da prova ou, sem prova, o ano de `created_at` em `America/Sao_Paulo` (uma inédita criada em 31/12/2025 às 23h30 de Brasília é de 2025). Sem `sinceYear` no filtro, vale a janela do assunto (`recency_window_years`, c: 5 anos em `lgpd`, `ia_ml`, `nuvem_virtualizacao`, `devops_cicd`, `seg_aplicacoes`, `cnj_normativos` e `licitacoes`), com corte em `ano de now − janela + 1` (em 2026, janela de 5 → desde 2022; 2021 fica fora); sem janela, não há corte. Camada, bancas e ano chegam como parâmetros: trocar os valores muda o resultado sem mudar o código. | unitário |
| CA-31 | Próxima questão (`pickNextQuestion`, com `random` injetado; regra m): o grupo da vez são as nunca respondidas pelo usuário; se não houver, as de `lastAnsweredAt` mais antigo (empate só no mesmo instante). Dentro do grupo, o `random` sorteia primeiro a banca, com probabilidade proporcional à prioridade por banca no assunto (d; se todas as bancas do grupo têm peso 0 ou ausente, sorteio uniforme), e depois a questão, uniforme, dentro da banca (segunda chamada do `random`, sobre as questões ordenadas por `questionId`). As faixas do sorteio seguem as bancas em ordem decrescente de peso e, no empate, pelo id. Exemplo: grupo com 1 questão FCC (peso 0,6) e 1 Cebraspe (peso 0,2): `random` = 0,7 → FCC; 0,8 → Cebraspe. Não há janela de bloqueio: com uma só questão elegível, ela volta. Teste com `random` fixo devolve sempre a mesma questão. | unitário |
| CA-32 | Filtro padrão (`resolveDefaultPracticeFilter`, regra d): com concurso-alvo e edital publicado (`target_notice_published`), só a banca do concurso-alvo; sem concurso-alvo ou com edital não publicado, todas as bancas com prioridade por banca maior que 0 no assunto; se nenhuma tiver, as 7 bancas. Sempre camada 1 e sem ano. O usuário sempre pode trocar banca, camada e ano. | unitário |
| CA-33 | Responder múltipla escolha: acerto grava `answer` = letra, `correct = true`; erro, `correct = false`; ambos com `confidence`, `time_sec` e `session_id`/`mock_exam_id` nulos. Sem confiança escolhida, a ação devolve "Escolha a confiança" e nada é gravado. Questão inexistente, anulada ou inédita não revisada é recusada. Nenhum cartão é criado (n: módulo 3). | unitário · integração |
| CA-34 | "Deixar em branco" (só em Certo/Errado, q) grava `answer`, `correct` e `confidence` nulos; em múltipla escolha o botão não aparece e a ação recusa `intent = blank` (`blank_not_allowed`). | unitário · integração |
| CA-35 | `time_sec` = segundos inteiros entre `shownAt` (gravado no formulário pelo servidor) e `now`; fica nulo se negativo ou acima de 3 horas. | unitário |
| CA-36 | Correção: mostra "Acertou", "Errou" ou "Em branco" com ícone e texto (nunca só cor), a alternativa marcada e a correta com `gb-option--correct`/`--wrong`, o gabarito, o comentário em Markdown sanitizado (sem HTML cru) com o rótulo "Comentário gerado por IA" quando `commentary_source` for de IA, e a origem ("FCC · TRT-99 · 2024 · questão 43" ou "Questão inédita gerada por IA, revisada"). "Próxima questão" mantém o filtro. | componente · E2E |
| CA-37 | Dado que respondo, com certeza e acerto, uma questão de `banco_dados` e `redes`, então `v_topic_performance` conta 1 resposta e 1 acerto firme nos dois assuntos, e o mapa do edital mostra o domínio deles; com chute, conta a resposta e não o acerto firme. | integração · E2E |
| CA-38 | Filtro sem questões: `EmptyState` "Nenhuma questão para este filtro" com as saídas que fazem sentido: "Ampliar para outros órgãos" (só em assunto não `court_only`, na camada 1), "Todas as bancas", "Tirar o corte de ano", "Lançar resultado externo", "Importar prova" e "Gerar inéditas" (as duas últimas só fora do modo `off`). | componente · E2E |
| CA-39 | O filtro vive na URL (`/questions/practice?topic=&board=&layer=&since=`), funciona sem JavaScript, e parâmetro inválido (assunto inexistente, assunto geral, camada desconhecida, ano fora de 2000 até o ano atual) é ignorado com aviso, sem erro 500; assunto geral mostra "Assuntos gerais ficam para uma versão futura". Assunto ausente mostra a escolha do assunto, só com assuntos técnicos. | unitário (esquema) · E2E |

### 4.5 Banco, cobertura e exportação
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-40 | Cobertura (`buildCoverage`): conta questões **elegíveis** (CA-28, sem corte de ano) por assunto técnico × banca, separando camada 1 e o acréscimo da camada 2; uma questão com 2 assuntos conta nos dois. As linhas são só os 28 assuntos técnicos. As colunas são as bancas com pelo menos um concurso ativo de peso efetivo maior que 0. Resultados externos não entram na cobertura (não são questões do banco). | unitário |
| CA-41 | Lacunas: a **prioridade por banca** de um assunto é Σ peso efetivo × incidência nos concursos ativos daquela banca (pesos da SPEC-005). Um par assunto × banca com prioridade por banca maior que 0 e cobertura da camada 1 abaixo da meta é lacuna; a meta é parâmetro com padrão **30** (k), trocável por `?target=` (inteiro de 1 a 500; inválido volta ao padrão com aviso). Com 29 questões o par é lacuna; com 30, não (limite exato). A lista de lacunas vem em ordem decrescente de prioridade por banca e cada item leva a "Importar prova" e "Gerar inéditas" com assunto e banca preenchidos. Com o conjunto S1 da SPEC-005, a ordem acompanha os pesos. | unitário · componente |
| CA-42 | `/questions` mostra o total de questões elegíveis, o volume (CA-58) com o link "Lançar resultado externo", provas importadas (banca, órgão, tipo, ano, cargo, nº de questões, anuladas, data), "N inéditas para revisar", a cobertura e as ações. Banco vazio: `EmptyState` "O banco ainda está vazio" com "Importar prova". Falha de leitura: aviso de erro, sem 500. | componente · integração · E2E |
| CA-43 | `GET /questions/export` devolve `application/json` como anexo `gabarita-questoes-AAAA-MM-DD.json` com `schema_version`, data de exportação, as provas e, por prova, as questões no mesmo formato do JSON de importação, mais as inéditas (com `reviewed_at`) e `content_hash`; resultados externos e respostas, que são pessoais, não entram (o backup da SPEC-002 os cobre); sem sessão, redireciona para o login. | integração · E2E |

### 4.6 Banco de dados
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-44 | Migração: enum `agency_kind` com `court` e `other`; `papers.agency_kind not null default 'court'` com comentário; `ai_request_type` contém `paper_extraction`; `questions.commentary_source` anulável e `check` que falha com `23514` quando há `commentary_md` sem origem; `questions.reviewed_at timestamptz` anulável; `topics.court_only boolean not null default false`; `topics.recency_window_years smallint` anulável com `check (> 0)`; índice parcial `idx_questions_board`; tabela `external_results` com as colunas, `check` e índice de § 5.3. | pgTAP |
| CA-45 | Gabarito: `answer_key` aceita nulo **só** com `annulled = true`; nulo com `annulled = false` falha com `23514`; as regras antigas de coerência continuam (`true_false` com `B` e `multiple_choice` sem `options` falham com `23514`). | pgTAP |
| CA-46 | `import_question_batch`: `security invoker`, `search_path` fixo; o anônimo não executa (`42501`); o autenticado importa prova + questões + assuntos e marca a solicitação; falha no meio desfaz tudo; solicitação de outro usuário ou já concluída faz a função falhar com o código próprio, sem gravar nada (RLS de `ai_requests`). | pgTAP |
| CA-47 | `v_question_coverage` tem `security_invoker = true`, devolve contagens agrupadas por assunto, banca, tipo do órgão (nulo sem prova), origem, anulada e revisada; o anônimo não lê nada. | pgTAP |
| CA-48 | Seed: `topics.court_only` e `recency_window_years` vêm do JSON da taxonomia e são regravados pelo `on conflict` (ADR-004); depois do seed, `court_only` é verdadeiro exatamente em `pdpj_stack`, `cnj_normativos`, `contratacoes_ti`, `legislacao_mg` e `legislacao_tribunal` (b), e `recency_window_years = 5` exatamente em `lgpd`, `ia_ml`, `nuvem_virtualizacao`, `devops_cicd`, `seg_aplicacoes`, `cnj_normativos` e `licitacoes` (c); os demais ficam `false` e nulo. Reaplicar o seed não toca em `papers`, `questions`, `question_topics` nem `external_results`. `rls.test.sql` passa a cobrir **23 tabelas** (`external_results` entre as pessoais) e passa. | pgTAP · unitário (gerador) |

### 4.7 Interface e design system
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-49 | Navegação: item "Questões" (ícone Lucide `ListChecks`, u) na barra lateral e no menu do celular, depois de "Mapa do edital", com `aria-current="page"` em `/questions` e sub-rotas. | componente · E2E |
| CA-50 | `Option`, `TextareaField`, `CopyButton` e `ConfidencePicker` existem em `design/components.css` e no doc 05 antes do código; os pares de cor de `gb-option--correct`, `--wrong` e da alternativa selecionada atingem 3:1 (borda) e 4,5:1 (texto) nos dois temas. | design (unitário) · componente |
| CA-51 | Acessibilidade: alternativas e confiança são grupos de rádio nativos com `fieldset`/`legend`, operáveis por setas, Espaço e Tab; erros de formulário em `role="alert"` com o foco movido para o resumo; o resultado da correção é anunciado (`role="status"`); axe sem violações sérias nos dois temas em `/questions`, prática, importação, revisão e resultados externos. | componente · E2E |
| CA-52 | Celular de 360 px: sem rolagem lateral (a tabela de cobertura rola dentro do próprio bloco, com cabeçalho do assunto fixo), alternativas em largura total, alvos de 44 px; o filtro da prática fica num `<details>` "Filtros" recolhido abaixo de 1024 px. | E2E |
| CA-53 | "Copiar prompt" copia para a área de transferência e anuncia "Prompt copiado"; sem JavaScript ou sem permissão da área de transferência, o prompt continua num campo somente leitura selecionável. | componente |

### 4.8 Resultados externos e volume
Exemplo usado nos critérios, **lançamento E1**: assunto `banco_dados`, banca `fcc`, plataforma "Plataforma X", 20 questões, 15 acertos, 3 acertos no chute, data de hoje.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-54 | Validação (`validateExternalResult`, `now` injetado): aceita E1; aceita 0 acertos e acertos = quantidade; rejeita quantidade 0 ou acima de 500, acertos acima da quantidade ("Os acertos não podem passar da quantidade"), acertos no chute acima dos acertos ("Os acertos no chute não podem passar dos acertos"), negativos, data futura em `America/Sao_Paulo` (com `now` = 21/11/2026 02:30 UTC, que é 20/11 às 23h30 em Brasília, 20/11 é aceita e 21/11 é rejeitada), data anterior a 01/01/2000, assunto inexistente, assunto geral ("Assuntos gerais ficam para uma versão futura") e banca inexistente. Banca vazia vira nula ("Não informada"); plataforma é aparada, vazia vira nula e tem no máximo 80 caracteres. Acertos no chute vazio vale 0. Mensagens em português, por campo. | unitário |
| CA-55 | Dado E1 válido, quando envio "Registrar resultado", então é gravada uma linha em `external_results` com `user_id` do usuário e os valores informados, e volto para `/questions/external` com "Resultado registrado: 20 questões de Banco de dados". Dado um formulário inválido, nada é gravado, os valores digitados voltam preenchidos e os erros aparecem em `role="alert"` com o foco no resumo. O formulário não tem campo de enunciado, alternativa ou comentário (só os campos de E1). | integração · componente |
| CA-56 | Domínio: dado que o usuário tem, em `banco_dados`, 10 respostas na aplicação nos últimos 60 dias com 6 acertos firmes, quando lança E1, então `v_topic_performance` mostra `answered = 30`, `firm_correct = 18` e `mastery_rate = 0.600`, e o mapa do edital mostra o domínio novo sem mudança de código no módulo `topics`. Lançamento com data de hoje − 60 dias (em Brasília) conta; com hoje − 61, não. Um assunto só com lançamento externo passa a ter domínio (antes, 0). As respostas da aplicação continuam contadas como antes (CA-37). | integração · pgTAP · E2E |
| CA-57 | Banco: `check` falha com `23514` para quantidade 0 ou 501, acertos acima da quantidade, acertos no chute acima dos acertos e valores negativos; `topic_id` e `exam_board_id` inexistentes falham com `23503`; RLS: um usuário não lê, não altera nem exclui lançamento de outro, e inserir com `user_id` alheio falha; o anônimo não lê nada. `v_topic_performance` continua `security_invoker`, com as mesmas colunas (`user_id`, `topic_id`, `answered`, `firm_correct`, `mastery_rate`) e os mesmos tipos de antes. | pgTAP |
| CA-58 | Volume (`summarizeVolume`, `now` injetado, dias em `America/Sao_Paulo`): a janela de 7 dias é hoje e os 6 dias anteriores; a de 30, hoje e os 29 anteriores. Conta cada resposta da aplicação (inclusive em branco) e soma a quantidade dos lançamentos externos, com o total e a divisão "na aplicação" e "externas". Com `now` = 20/11/2026 15h em Brasília: resposta em 14/11 às 00h00 de Brasília (03h00 UTC) entra nos 7 dias; em 13/11 às 23h59, só nos 30; lançamento externo de 13/11 entra só nos 30; de 21/10, fora das duas (30 dias começam em 22/10). Sem dados, tudo 0. | unitário |
| CA-59 | `/questions/external` mostra o resumo de volume, o formulário (assunto técnico, banca com "Não informada", plataforma com sugestões dos valores já usados, quantidade, acertos, acertos no chute, data com padrão hoje em Brasília) e os 50 lançamentos mais recentes (data, assunto, banca ou "—", plataforma ou "—", questões, acertos, firmes), mais novos primeiro. `?topic=` vindo do detalhe do assunto ou da prática preenche o assunto. Sem lançamentos: `EmptyState` "Nenhum resultado externo lançado". Falha de leitura: aviso de erro, sem 500. Funciona sem JavaScript. | componente · integração · E2E |
| CA-60 | "Excluir" num lançamento pede confirmação na própria página (`?confirm=delete&id=`), apaga a linha e volta com "Lançamento excluído"; o domínio do assunto é recalculado na leitura seguinte. Id inexistente ou de outro usuário devolve "Lançamento não encontrado", sem apagar nada. | integração · E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/ai/domain/ai-provider.ts`, `index.ts` | Criar | Tipos `AIMode`, `AIRequestType`, `AIRequestStatus`, `AIProvider`, `AIRequestStarted` (só tipos) |
| data | `src/modules/ai/data/ai-requests-repository.ts` (+ `.int.test.ts`) | Criar | `insertAIRequest`, `readAIRequest`, `saveManualResponse` (grava `raw_response` e mescla `reference`), `discardAIRequest`, `readAIMode` |
| actions | `src/modules/ai/actions/create-ai-provider.ts` (+ teste) | Criar | `createAIProvider(supabase, mode)`: `manual` grava a solicitação e devolve o prompt; `off` → `ai_off`; `api` → `api_not_available` |
| módulo | `src/modules/ai/index.ts` | Criar | Exporta `createAIProvider`, `readAIMode`, `readAIRequest`, `saveManualResponse`, `discardAIRequest` e os tipos |
| domain | `src/modules/questions/domain/question-types.ts` | Criar | Tipos de questão, prova, lote, filtro, candidata |
| domain | `src/modules/questions/domain/import-validation.ts` (+ teste) | Criar | `validatePaperBatch`, `validateGeneratedBatch` (CA-4 a CA-9, CA-11, CA-24) |
| domain | `src/modules/questions/domain/content-hash.ts` (+ teste) | Criar | `canonicalQuestionContent` (CA-10) |
| domain | `src/modules/questions/domain/import-messages.ts` (+ teste) | Criar | Textos em português dos problemas e corte em 20 (CA-2, CA-3, CA-12) |
| domain | `src/modules/questions/domain/check-sample.ts`, `seeded-random.ts` (+ testes) | Criar | `sampleSize`, `pickCheckSample`, `seededRandom` (CA-18) |
| domain | `src/modules/questions/domain/prompts.ts` (+ teste) | Criar | `buildPaperExtractionPrompt`, `buildGeneratedQuestionsPrompt` (CA-13, CA-23) |
| domain | `src/modules/questions/domain/practice.ts` (+ teste) | Criar | `questionYear`, `isPracticeEligible`, `filterPracticeCandidates`, `pickNextQuestion`, `resolveDefaultPracticeFilter` (CA-28 a CA-32) |
| domain | `src/modules/questions/domain/grading.ts` (+ teste) | Criar | `gradeAnswer`, `computeTimeSpent` (CA-33 a CA-35) |
| domain | `src/modules/questions/domain/coverage.ts` (+ teste) | Criar | `computeBoardPriority`, `buildCoverage` (CA-40, CA-41) |
| domain | `src/modules/questions/domain/external-results.ts` (+ teste) | Criar | `validateExternalResult`, `externalFirmCorrect` (CA-54) |
| domain | `src/modules/questions/domain/volume.ts` (+ teste) | Criar | `summarizeVolume` (CA-58) |
| domain | `src/modules/questions/domain/index.ts` | Criar | Reexporta funções e tipos puros |
| data | `src/modules/questions/data/questions-repository.ts` (+ `.int.test.ts`) | Criar | `findExistingHashes` (em blocos de 50), `findPaper`, `readPracticeCandidates` (paginado), `readQuestion`, `insertAnswer`, `readAnswerWithQuestion`, `readPendingGenerated`, `markReviewed`, `deleteGenerated`, `readPapers`, `readCoverageRows`, `readExport` |
| data | `src/modules/questions/data/external-results-repository.ts` (+ `.int.test.ts`) | Criar | `insertExternalResult`, `readRecentExternalResults` (50), `deleteExternalResult` (devolve se apagou), `readKnownPlatforms`, `readVolumeInputs` (instantes das respostas e lançamentos dos últimos 30 dias, paginado) |
| data | `src/modules/questions/data/import-batch.ts` (+ `.int.test.ts`) | Criar | `importQuestionBatch` (chama `import_question_batch` por `rpc` e traduz os erros, ADR-021) |
| data | `src/modules/questions/data/reference-catalog.ts` | Criar | Leitura de bancas, concursos (id, órgão, ano, banca), assuntos com subtópicos e órgãos já usados, para o prompt e a validação |
| actions | `src/modules/questions/actions/import-payload-schema.ts` (+ teste) | Criar | Zod estrito dos dois JSON e do formulário de colagem (CA-1 a CA-3, CA-12) |
| actions | `src/modules/questions/actions/practice-query-schema.ts` (+ teste) | Criar | Zod do filtro na URL e do formulário de resposta (CA-39) |
| actions | `src/modules/questions/actions/start-paper-import.ts`, `start-generated-questions.ts` (+ `.int.test.ts`) | Criar | `'use server'`: monta o prompt, chama o `AIProvider`, redireciona para `/questions/import/<id>` |
| actions | `src/modules/questions/actions/submit-ai-response.ts` (+ `.int.test.ts`) | Criar | `'use server'`: grava a resposta colada e o número esperado |
| actions | `src/modules/questions/actions/get-import-preview.ts` (+ `.int.test.ts`) | Criar | Leitor de servidor (sem `'use server'`): parse, Zod, domínio, hashes, duplicatas, prova existente, amostra (CA-15 a CA-18) |
| actions | `src/modules/questions/actions/confirm-import.ts`, `discard-import.ts` (+ `.int.test.ts`) | Criar | `'use server'`: revalida do `raw_response`, exige a amostra, importa; descarta (CA-19 a CA-22) |
| actions | `src/modules/questions/actions/review-generated.ts` (+ `.int.test.ts`) | Criar | `'use server'`: intents `approve` e `delete` (CA-27) |
| actions | `src/modules/questions/actions/get-practice.ts`, `answer-question.ts` (+ `.int.test.ts`) | Criar | Leitor da próxima questão ou da correção; `'use server'` da resposta (CA-31 a CA-37) |
| actions | `src/modules/questions/actions/get-question-bank.ts`, `get-export.ts` (+ `.int.test.ts`) | Criar | Leitores de `/questions` (inclui o volume) e da exportação (CA-40 a CA-43) |
| actions | `src/modules/questions/actions/external-result-schema.ts` (+ teste) | Criar | Zod do formulário de lançamento e da exclusão |
| actions | `src/modules/questions/actions/record-external-result.ts`, `delete-external-result.ts`, `get-external-results.ts` (+ `.int.test.ts`) | Criar | `'use server'` do lançamento e da exclusão; leitor de `/questions/external` (CA-55, CA-59, CA-60) |
| components | `ExternalResultsView.tsx`, `ExternalResultForm.tsx`, `ExternalResultList.tsx`, `VolumeSummary.tsx` (+ testes) | Criar | Tela de resultados externos e resumo de volume (CA-58 a CA-60) |
| components | `src/modules/questions/components/QuestionBankView.tsx`, `CoverageTable.tsx`, `CoverageGaps.tsx`, `PaperList.tsx` (+ testes) | Criar | Página do banco (CA-40 a CA-42) |
| components | `ImportStartView.tsx`, `ImportRequestView.tsx`, `ImportPreview.tsx`, `PromptBox.tsx`, `GeneratedQuestionsForm.tsx` (+ testes) | Criar | Passos da importação e da geração (CA-13 a CA-25, CA-53) |
| components | `QuestionSheet.tsx`, `PracticeView.tsx`, `PracticeFilters.tsx`, `AnswerForm.tsx`, `AnswerFeedback.tsx`, `CommentaryMarkdown.tsx` (+ testes) | Criar | Prática e correção (CA-33 a CA-39) |
| components | `ReviewGeneratedView.tsx` (+ teste) | Criar | Inéditas para revisar (CA-26, CA-27) |
| módulo | `src/modules/questions/index.ts` | Criar | API pública (§ 5.2) |
| topics | `src/modules/topics/domain/topic-map-types.ts`, `data/exam-catalog.ts`, `data/topics-repository.ts` (+ testes) | Alterar | `Exam.examBoardId`; `Topic.courtOnly` e `Topic.recencyWindowYears` |
| topics | `src/modules/topics/actions/get-priority-inputs.ts` (+ `.int.test.ts`), `index.ts` | Criar/Alterar | Leitor `getPriorityInputs`: assuntos, concursos com peso efetivo e incidências, para a cobertura e o filtro padrão |
| shared/ui | `Option.tsx`, `TextareaField.tsx`, `CopyButton.tsx` (+ testes), `index.ts` | Criar/Alterar | Componentes do design system (CA-50, CA-53) |
| components | `src/shared/ui/ConfidencePicker.tsx` (+ teste) | Criar | Grupo de rádio "Chute, Dúvida, Certeza" com `gb-segmented` |
| shared/utils | `src/shared/utils/sha256.ts` (+ teste) | Criar | `sha256Hex(text)` com Web Crypto (`crypto.subtle`), usado em `actions/` sobre o texto canônico |
| app | `src/app/(app)/questions/page.tsx`, `practice/page.tsx`, `import/page.tsx`, `import/[requestId]/page.tsx`, `generate/page.tsx`, `review/page.tsx`, `external/page.tsx` | Criar | Rotas finas: compõem o módulo; `metadata` em português |
| app | `src/app/(app)/questions/export/route.ts` | Criar | `GET` que devolve o JSON de `getExport` como anexo |
| app | `src/app/(app)/navigation.tsx`, `topics/[topicId]/page.tsx` | Alterar | Item "Questões"; links "Praticar este assunto" e "Lançar resultado externo" (só em assunto técnico) |
| docs | `docs/specs/assets/SPEC-006-pratica.html` | Criar | Mockup estático da prática (v), antes da aprovação |
| banco | `supabase/migrations/<timestamp>_question_bank.sql` | Criar | § 5.3 |
| banco | `data/seed/court_it_taxonomy_v0.x.json`, `scripts/generate_seed.py` (+ teste), `supabase/seed.sql` (regenerado) | Alterar | `court_only` e `recency_window_years` por assunto (valores de b e c, § 5.3) |
| testes | `supabase/tests/rls.test.sql` | Alterar | `external_results` entre as tabelas pessoais (23 tabelas) |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | `npm run db:types` |
| testes | `supabase/tests/question_bank.test.sql` | Criar | CA-44 a CA-48 |
| testes | `tests/factories/question-batches.ts`, `tests/factories/external-results.ts`, `tests/e2e/data/question-batches/*.json` | Criar | Lotes fictícios (L1, inéditas, inválidos) e lançamentos (E1) |
| testes | `tests/e2e/journey-02-practice.spec.ts`, `journey-10-question-bank.spec.ts`, `tests/e2e/pages/QuestionBankPage.ts`, `PracticePage.ts`, `ImportPage.ts`, `ExternalResultsPage.ts` | Criar | Jornadas 2 e 10 (§ 6) |
| testes | `tests/design/contrast.test.ts` | Alterar | Pares do `Option` (CA-50) |
| design | `design/components.css`, `design/tokens.json` (se preciso) | Alterar | `gb-option` com rádio e estados, `gb-textarea`, `gb-copy-button`, `gb-coverage`, `gb-question-sheet`, `gb-answer-feedback` (antes do código) |
| docs | ADR-020, ADR-021, glossário, docs 02, 03, 04, 05, 06, 07, `CHANGELOG.md` | Criar/Alterar | § 3 |

Dependência nova: `react-markdown` (sem `rehype-raw`; HTML cru não é renderizado) para o comentário, gratuita e reaproveitável no módulo 9 (§ 7).

### 5.2 Contratos

**Termos novos para o glossário** (antes do código): tipo do órgão → `agency_kind` (`court` = órgão do Poder Judiciário, inclusive conselhos como CNJ, CJF e CSJT; `other` = demais órgãos; tribunal de contas é `other`); camada da prática → `PracticeLayer` (`courts`, `all_agencies`); extração de prova → `paper_extraction`; questão inédita → generated question; revisada → `reviewed_at` (não confundir com `review_logs`); amostra de conferência → check sample; questão pulada → skipped question; lote de importação → import batch; cobertura, lacuna, meta de cobertura → coverage, coverage gap, coverage target; prioridade por banca → board priority; assunto exclusivo de tribunal → `court_only`; janela de recência → `recency_window_years`; origem do comentário → `commentary_source`; deixar em branco → blank; prática → practice; resultado externo → external result (`external_results`); plataforma → `platform`; acertos no chute → `guessed_correct_count`; data da resolução → `answered_on`; volume de questões → question volume; questão de assunto geral pulada → `general_topic`.

```ts
// src/modules/ai/domain/ai-provider.ts
export type AIMode = 'off' | 'manual' | 'api';
export type AIRequestType =
  | 'summary' | 'questions' | 'essay_grading' | 'classification' | 'cards' | 'paper_extraction';
export type AIRequestStatus = 'awaiting_response' | 'imported' | 'discarded';

export type AIRequestInput = {
  type: AIRequestType;
  prompt: string;
  reference: Readonly<Record<string, string | number | null>>;
};
export type AIRequestStarted =
  | { ok: true; delivery: 'manual'; requestId: string; prompt: string }
  | { ok: false; error: 'ai_off' | 'api_not_available' | 'write_failed' };

/** ADR-002: every AI feature goes through this interface; the mode picks the implementation. */
export interface AIProvider {
  readonly mode: AIMode;
  start(input: AIRequestInput): Promise<AIRequestStarted>;
}
```

```ts
// src/modules/questions/domain/question-types.ts
export type QuestionFormat = 'multiple_choice' | 'true_false';
export type ContentSource = 'past_paper' | 'ai_manual' | 'ai_api' | 'user' | 'official';
export type AgencyKind = 'court' | 'other';
export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';
export type QuestionOption = { letter: OptionLetter; text: string };

/** Parsed by Zod in actions/; the domain checks coherence. Keys mirror the pasted JSON. */
export type BatchQuestion = {
  number: number | null;                    // null in generated batches
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string | null;
  annulled: boolean;
  topics: ReadonlyArray<{ topicId: string; subtopicName: string | null }>;
  commentaryMd: string | null;
};
export type BatchPaper = {
  examBoardId: string; agency: string; agencyKind: AgencyKind; year: number;
  position: string; examId: string | null; sourceUrl: string;
};
export type SkippedQuestion = { number: number; reason: 'figure' | 'general_topic' | 'other'; note: string | null };
export type PaperBatch = {
  paper: BatchPaper; questions: ReadonlyArray<BatchQuestion>; skipped: ReadonlyArray<SkippedQuestion>;
};
export type GeneratedBatch = { questions: ReadonlyArray<BatchQuestion> };
export type GeneratedRequest = {
  topicId: string; subtopicId: string | null; examBoardId: string; format: QuestionFormat; quantity: number;
};

/** Reference data the validation needs, read once per preview. */
export type ImportContext = {
  examBoards: ReadonlyArray<{ id: string; defaultFormat: QuestionFormat }>;
  exams: ReadonlyArray<{ id: string; examBoardId: string; year: number; court: string }>;
  topics: ReadonlyArray<{ id: string; category: 'specific' | 'general'; subtopics: ReadonlyArray<{ id: string; name: string }> }>;
};

export type ImportIssue =
  | { kind: 'answer_key_format'; questionNumber: number | null; index: number }
  | { kind: 'options_shape'; questionNumber: number | null; index: number }
  | { kind: 'annulled_with_key' | 'missing_key'; questionNumber: number | null; index: number }
  | { kind: 'numbering_gap'; missing: ReadonlyArray<number> }
  | { kind: 'numbering_repeated'; repeated: ReadonlyArray<number> }
  | { kind: 'count_mismatch'; expected: number; found: number }
  | { kind: 'unknown_topic' | 'general_topic'; index: number; topicId: string }
  | { kind: 'unknown_subtopic'; index: number; topicId: string; name: string; valid: ReadonlyArray<string> }
  | { kind: 'repeated_topic' | 'topic_count'; index: number }
  | { kind: 'unknown_exam_board' | 'unknown_exam' | 'exam_mismatch' | 'exam_requires_court' }
  | { kind: 'duplicate_in_batch'; numbers: ReadonlyArray<number> }
  | { kind: 'generated_mismatch'; index: number; field: 'format' | 'topic' }
  | { kind: 'generated_count'; expected: number; found: number };
export type ImportWarning =
  | { kind: 'format_differs_from_board'; index: number }
  | { kind: 'no_subtopic'; index: number }
  | { kind: 'possible_exam'; examId: string };

/** Ready to insert: subtopic names resolved to ids. */
export type ValidQuestion = Omit<BatchQuestion, 'topics'> & {
  topics: ReadonlyArray<{ topicId: string; subtopicId: string | null }>;
  canonicalContent: string;
};
export type BatchValidation =
  | { ok: true; questions: ReadonlyArray<ValidQuestion>; warnings: ReadonlyArray<ImportWarning> }
  | { ok: false; issues: ReadonlyArray<ImportIssue> };

// import-validation.ts
export function validatePaperBatch(batch: PaperBatch, expectedCount: number, ctx: ImportContext): BatchValidation;
export function validateGeneratedBatch(batch: GeneratedBatch, request: GeneratedRequest, ctx: ImportContext): BatchValidation;

// content-hash.ts
/** NFC, \r\n → \n, NBSP → space, runs of spaces collapsed, trimmed; joins board, format, base text, statement and options. */
export function canonicalQuestionContent(q: {
  examBoardId: string; format: QuestionFormat; baseText: string | null; statement: string;
  options: ReadonlyArray<QuestionOption> | null;
}): string;
export const CONTENT_HASH_VERSION = 'v1';   // content_hash = `v1:${sha256Hex(canonical)}` (actions/)

// import-messages.ts
export const MAX_SHOWN_ISSUES = 20;
export function describeIssues(issues: ReadonlyArray<ImportIssue>): { lines: ReadonlyArray<string>; hidden: number };

// check-sample.ts / seeded-random.ts
export function sampleSize(newQuestionCount: number): number;       // min(n, max(5, min(10, ceil(0.1 × n)))), question i
export function pickCheckSample<T>(items: ReadonlyArray<T>, size: number, random: () => number): ReadonlyArray<T>;
export function seededRandom(seed: string): () => number;           // deterministic per ai_requests.id

// prompts.ts
export type PromptCatalog = ImportContext & { topicNames: ReadonlyMap<string, string>; knownAgencies: ReadonlyArray<string> };
export function buildPaperExtractionPrompt(catalog: PromptCatalog): string;
export function buildGeneratedQuestionsPrompt(catalog: PromptCatalog, request: GeneratedRequest): string;
```

```ts
// src/modules/questions/domain/practice.ts
export type PracticeLayer = 'courts' | 'all_agencies';
export type PracticeFilter = {
  topicId: string;
  examBoardIds: ReadonlyArray<string>;      // one or more; never empty after resolution
  layer: PracticeLayer;
  sinceYear: number | null;                 // null = use the topic window, if any
};
export type PracticeTopic = { id: string; category: 'specific' | 'general'; courtOnly: boolean; recencyWindowYears: number | null };
export type PracticeCandidate = {
  questionId: string; examBoardId: string; source: ContentSource; annulled: boolean;
  reviewedAt: Date | null; createdAt: Date;
  paper: { year: number; agencyKind: AgencyKind } | null;
  topicIds: ReadonlyArray<string>;
  lastAnsweredAt: Date | null;              // current user only
};

export function questionYear(c: Pick<PracticeCandidate, 'paper' | 'createdAt'>): number;  // America/Sao_Paulo
export function isPracticeEligible(c: PracticeCandidate): boolean;                        // annulled, AI review (CA-28)
export function filterPracticeCandidates(
  candidates: ReadonlyArray<PracticeCandidate>, filter: PracticeFilter, topic: PracticeTopic, now: Date,
): {
  candidates: ReadonlyArray<PracticeCandidate>;
  otherAgenciesApplied: boolean;            // false when layer 2 was asked for a general or court_only topic
  effectiveSinceYear: number | null;
};
export function pickNextQuestion(
  candidates: ReadonlyArray<PracticeCandidate>,
  boardWeights: ReadonlyMap<string, number>,  // board priority for the topic (question d)
  random: () => number,                       // called twice: board, then question (CA-31)
): PracticeCandidate | null;
export function resolveDefaultPracticeFilter(input: {
  topic: PracticeTopic;
  target: { examId: string; examBoardId: string; noticePublished: boolean } | null;
  boardPriorities: ReadonlyMap<string, number>;
}): PracticeFilter;

// grading.ts
export type PracticeResponse =
  | { kind: 'answer'; answer: string; confidence: 'guess' | 'doubt' | 'certain' }
  | { kind: 'blank' };
export type GradedAnswer = { answer: string | null; correct: boolean | null; confidence: 'guess' | 'doubt' | 'certain' | null };
export function gradeAnswer(
  question: { format: QuestionFormat; answerKey: string | null; annulled: boolean; options: ReadonlyArray<QuestionOption> | null },
  response: PracticeResponse,
): { ok: true; value: GradedAnswer } | { ok: false; error: 'annulled' | 'invalid_answer' | 'blank_not_allowed' };
export const MAX_TIME_SPENT_SEC = 10_800;
export function computeTimeSpent(shownAt: Date, now: Date): number | null;

// coverage.ts
export type CoverageRow = {                 // one row of v_question_coverage
  topicId: string; examBoardId: string; agencyKind: AgencyKind | null;
  source: ContentSource; annulled: boolean; reviewed: boolean; questionCount: number;
};
export type CoverageCell = { topicId: string; examBoardId: string; courts: number; otherAgencies: number; boardPriority: number; gap: boolean };
export type Coverage = {
  examBoardIds: ReadonlyArray<string>;      // boards with an active exam of effective weight > 0
  cells: ReadonlyArray<CoverageCell>;
  gaps: ReadonlyArray<CoverageCell>;        // sorted by boardPriority desc
  totalEligible: number;
};
/** Σ effective weight × incidence over the active exams of the board (0..1). */
export function computeBoardPriority(topicId: string, examBoardId: string, inputs: TopicPriorityInputs): number;
export function buildCoverage(rows: ReadonlyArray<CoverageRow>, topics: ReadonlyArray<PracticeTopic>,
  inputs: TopicPriorityInputs, coverageTarget: number): Coverage;
```
```ts
// src/modules/questions/domain/external-results.ts
export const MAX_EXTERNAL_QUESTION_COUNT = 500;
export const MAX_PLATFORM_LENGTH = 80;
export type ExternalResultInput = {
  topicId: string;
  examBoardId: string | null;               // null = not informed
  platform: string | null;                  // free text, trimmed; null when empty
  questionCount: number;
  correctCount: number;
  guessedCorrectCount: number;              // how many of the correct answers were guesses
  answeredOn: string;                       // YYYY-MM-DD, calendar day in America/Sao_Paulo
};
export type ExternalResultIssue =
  | { kind: 'unknown_topic' | 'general_topic' | 'unknown_exam_board' }
  | { kind: 'question_count_range' | 'negative_count' }
  | { kind: 'correct_exceeds_count' | 'guessed_exceeds_correct' }
  | { kind: 'future_date' | 'date_too_old' }
  | { kind: 'platform_too_long' };
export function validateExternalResult(
  input: ExternalResultInput,
  ctx: { topics: ReadonlyArray<{ id: string; category: 'specific' | 'general' }>; examBoardIds: ReadonlyArray<string> },
  now: Date,
): { ok: true; value: ExternalResultInput } | { ok: false; issues: ReadonlyArray<ExternalResultIssue> };
/** Mirrors v_topic_performance: firm correct = correct − guessed correct (docs/04 § Domínio, as changed by SPEC-006). */
export function externalFirmCorrect(r: Pick<ExternalResultInput, 'correctCount' | 'guessedCorrectCount'>): number;

// src/modules/questions/domain/volume.ts
export type VolumeWindow = { inApp: number; external: number; total: number };
export type VolumeSummary = { last7Days: VolumeWindow; last30Days: VolumeWindow };
export function summarizeVolume(input: {
  inAppAnsweredAt: ReadonlyArray<Date>;     // one per answers row, blanks included
  external: ReadonlyArray<{ answeredOn: string; questionCount: number }>;
}, now: Date): VolumeSummary;               // calendar days in America/Sao_Paulo (CA-58)
```

`TopicPriorityInputs` vem de `@/modules/topics/domain` (assuntos, concursos com `examBoardId` e peso efetivo já aplicado por `applyExamWeights`, incidências). A regra de elegibilidade é uma só (`isPracticeEligible`), usada pela prática e pela cobertura; a visão só agrupa.

**Esquemas Zod** (`actions/import-payload-schema.ts`; todos com `z.strictObject`, chaves obrigatórias, `null` onde anulável):
```ts
const text = (max: number) => z.string().trim().min(1).max(max);
const optionSchema = z.strictObject({ letter: z.enum(['A', 'B', 'C', 'D', 'E']), text: text(2_000) });
const topicRefSchema = z.strictObject({ topic_id: text(60), subtopic: text(200).nullable() });
const questionBase = {
  format: z.enum(['multiple_choice', 'true_false']),
  base_text: text(20_000).nullable(),
  statement: text(10_000),
  options: z.array(optionSchema).max(5).nullable(),
  answer_key: z.string().trim().max(1).nullable(),
  topics: z.array(topicRefSchema).min(1).max(3),
  commentary_md: text(10_000).nullable(),
};
export const paperExtractionSchema = z.strictObject({
  schema_version: z.literal(1),
  paper: z.strictObject({
    exam_board_id: text(30), agency: text(80), agency_kind: z.enum(['court', 'other']),
    year: z.number().int().min(2000).max(2100), position: text(200),
    exam_id: text(30).nullable(), source_url: z.url({ protocol: /^https$/ }),
  }),
  questions: z.array(z.strictObject({ ...questionBase, number: z.number().int().positive(), annulled: z.boolean() })).min(1).max(200),
  skipped: z.array(z.strictObject({ number: z.number().int().positive(), reason: z.enum(['figure', 'general_topic', 'other']), note: text(300).nullable() })).max(200),
});
export const generatedQuestionsSchema = z.strictObject({
  schema_version: z.literal(1),
  questions: z.array(z.strictObject(questionBase)).min(1).max(10),
});
export const MAX_RAW_RESPONSE_BYTES = 1_000_000;
export const pastedResponseFormSchema = z.object({
  requestId: z.uuid(),
  rawResponse: z.string().min(1).refine((s) => new TextEncoder().encode(s).length <= MAX_RAW_RESPONSE_BYTES),
  expectedCount: z.coerce.number().int().min(1).max(200).optional(), // required for paper_extraction
});
export const confirmImportFormSchema = z.object({ requestId: z.uuid(), sampleChecked: z.literal('on') });
```
`external-result-schema.ts` (forma; a coerência fica em `validateExternalResult`):
```ts
const optionalText = (max: number) => z.string().trim().max(max).transform((v) => (v === '' ? null : v));
export const externalResultFormSchema = z.object({
  topicId: z.string().trim().min(1).max(60),
  examBoardId: optionalText(30),                        // '' = "Não informada"
  platform: optionalText(MAX_PLATFORM_LENGTH),
  questionCount: z.coerce.number().int().min(1).max(MAX_EXTERNAL_QUESTION_COUNT),
  correctCount: z.coerce.number().int().min(0).max(MAX_EXTERNAL_QUESTION_COUNT),
  guessedCorrectCount: z.preprocess((v) => (v === '' ? 0 : v), z.coerce.number().int().min(0).max(MAX_EXTERNAL_QUESTION_COUNT)),
  answeredOn: z.iso.date(),
});
export const deleteExternalResultFormSchema = z.object({ id: z.uuid() });
```

`practice-query-schema.ts`: `topic` (id existente de assunto técnico), `board` (repetível ou separado por vírgula, ids existentes), `layer` (`courts` | `all_agencies`), `since` (inteiro de 2000 ao ano de `now`); valores inválidos viram `undefined` e um aviso (CA-39). Formulário de resposta: `questionId` (uuid), `intent` (`answer` | `blank`), `answer` (`A`–`E`, `C`/`E`), `confidence` (`guess` | `doubt` | `certain`), `shownAt` (ISO), mais o filtro para a volta.

**Função do banco** (ADR-021), chamada só por `data/import-batch.ts`:
```ts
export type ImportBatchResult =
  | { ok: true; paperId: string | null; importedCount: number }
  | { ok: false; error: 'request_not_open' | 'duplicate_content' | 'paper_exists' | 'write_failed' };
export function importQuestionBatch(supabase: ServerSupabase, input: {
  aiRequestId: string;
  paper: BatchPaper | null;                 // null for generated questions
  questions: ReadonlyArray<ValidQuestion & { contentHash: string; source: ContentSource;
    examBoardId: string; commentarySource: ContentSource | null }>;
}): Promise<ImportBatchResult>;
```

**`src/modules/questions/index.ts`** exporta: leitores `getQuestionBank`, `getImportPreview`, `getPractice`, `getPendingGenerated`, `getExport`, `getExternalResults`; ações `startPaperImport`, `startGeneratedQuestions`, `submitAIResponse`, `confirmImport`, `discardImport`, `answerQuestion`, `reviewGenerated`, `recordExternalResult`, `deleteExternalResult`; componentes `QuestionBankView`, `ImportStartView`, `ImportRequestView`, `GeneratedQuestionsForm`, `PracticeView`, `ReviewGeneratedView`, `ExternalResultsView`; `parsePracticeQuery`; tipos públicos. Leitores sem `'use server'`, recebendo `supabase` e `userId` (doc 06, SPEC-004 P-9).

### 5.3 Banco
**Migração nova:** `supabase/migrations/<timestamp>_question_bank.sql` (timestamp maior que `20261119000000`).

```sql
-- Question bank: agency kind, commentary source, review mark, nullable key for annulled questions,
-- topic filters, coverage view, the atomic batch import and external results (SPEC-006, ADR-020, ADR-021).
create type agency_kind as enum ('court', 'other');
alter type ai_request_type add value 'paper_extraction';

alter table papers add column agency_kind agency_kind not null default 'court';
comment on column papers.agency_kind is
  'court = Judiciary body (courts and councils such as CNJ, CJF, CSJT); other = any other agency. Drives the practice layers (SPEC-006).';

alter table questions add column commentary_source content_source;
alter table questions add column reviewed_at timestamptz;
alter table questions add constraint questions_commentary_has_source
  check (commentary_md is null or commentary_source is not null);
comment on column questions.reviewed_at is
  'When the owner checked an AI-generated question; AI questions only enter practice once reviewed (SPEC-006).';

-- An annulled question has no definitive key (SPEC-006, P2 j).
alter table questions alter column answer_key drop not null;
alter table questions drop constraint <nome atual do check de formato × gabarito>;
alter table questions add constraint questions_answer_key_matches_format check (
  (annulled and answer_key is null and (format = 'true_false' or options is not null)) or
  (format = 'true_false'      and answer_key in ('C', 'E')) or
  (format = 'multiple_choice' and options is not null and answer_key ~ '^[A-E]$')
);

alter table topics add column court_only boolean not null default false;
alter table topics add column recency_window_years smallint check (recency_window_years > 0);

-- Partial index: practice and coverage never read annulled questions.
create index idx_questions_board on questions (exam_board_id) where not annulled;

create view v_question_coverage with (security_invoker = true) as
select qt.topic_id, q.exam_board_id, p.agency_kind, q.source, q.annulled,
       (q.reviewed_at is not null) as reviewed, count(*)::int as question_count
from question_topics qt
join questions q on q.id = qt.question_id
left join papers p on p.id = q.paper_id
group by 1, 2, 3, 4, 5, 6;

create function import_question_batch(p_ai_request_id uuid, p_paper jsonb, p_questions jsonb)
returns table (paper_id uuid, imported_count int)
language plpgsql security invoker set search_path = public, pg_temp as $$ ... $$;
revoke execute on function import_question_batch(uuid, jsonb, jsonb) from public, anon;
grant execute on function import_question_batch(uuid, jsonb, jsonb) to authenticated;

-- Aggregated results of questions solved on other platforms; no question content is stored (SPEC-006).
create table external_results (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null default auth.uid(),
  topic_id               text not null references topics(id),
  exam_board_id          text references exam_boards(id),
  platform               text check (platform is null or char_length(platform) between 1 and 80),
  question_count         int  not null check (question_count between 1 and 500),
  correct_count          int  not null check (correct_count >= 0),
  guessed_correct_count  int  not null default 0 check (guessed_correct_count >= 0),
  answered_on            date not null check (answered_on >= date '2000-01-01'),
  created_at             timestamptz not null default now(),
  check (correct_count <= question_count),
  check (guessed_correct_count <= correct_count)
);
create index idx_external_results_user_answered on external_results (user_id, answered_on desc);
alter table external_results enable row level security;
create policy owner_external_results on external_results for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
comment on table external_results is
  'Per-topic result of questions solved outside the app (no statement stored). Counts in '
  'v_topic_performance: answered = question_count, firm = correct_count - guessed_correct_count (docs/04).';

-- Same columns and types as before; external results join the 60-day window (docs/04 § Domínio).
create or replace view v_topic_performance with (security_invoker = true) as
with recent as (
  select a.user_id, qt.topic_id, 1::bigint as answered,
         case when a.correct and a.confidence is distinct from 'guess' then 1 else 0 end::bigint as firm_correct
  from answers a
  join question_topics qt on qt.question_id = a.question_id
  where a.answered_at >= now() - interval '60 days'
  union all
  select e.user_id, e.topic_id, e.question_count::bigint, (e.correct_count - e.guessed_correct_count)::bigint
  from external_results e
  where e.answered_on >= (now() at time zone 'America/Sao_Paulo')::date - 60
)
select user_id, topic_id,
       sum(answered)::bigint as answered,
       sum(firm_correct)::bigint as firm_correct,
       round(sum(firm_correct)::numeric / nullif(sum(answered), 0), 3) as mastery_rate
from recent
group by user_id, topic_id;
```

A janela das respostas continua em instantes (`now() - 60 dias`), como hoje; a dos lançamentos usa o dia do calendário de Brasília, porque o lançamento só tem data. A diferença máxima é de um dia na borda, sem efeito prático. A data futura é barrada no domínio (CA-54), não por `check`, para não depender de `current_date` numa restrição.

**Por que tabela nova e não reusar `answers`.** `answers` é uma linha por resposta a uma questão guardada: `question_id not null`, a ligação ao assunto é por `question_topics`, e o módulo 3 vai criar cartões por resposta (erro, chute ou dúvida), os simulados vão excluir questões respondidas nos últimos 30 dias e o painel por banca vai ler a banca da questão. Encaixar um agregado ali exigiria tirar o `not null` de `question_id`, pôr `topic_id`, contagens e "peso" na linha, e ensinar cada um desses consumidores a ignorar as linhas sem questão; ou criar questões fictícias no banco compartilhado, o que poluiria a cobertura e a deduplicação. A tabela própria mantém `answers` com o significado atual, guarda só o que existe (agregado por assunto e data) e entra no domínio por um `union all` na visão. Custo: uma tabela pessoal a mais, com a mesma política de dono das outras (ADR-005).

Comportamento de `import_question_batch` (só escrita, sem regra de negócio; a validação acontece antes, no domínio):
1. `select … from ai_requests where id = p_ai_request_id and status = 'awaiting_response' for update`; sem linha (inexistente, de outro usuário pela RLS ou já concluída), `raise exception using errcode = 'GB001'`.
2. Se `p_paper` não for nulo, insere em `papers` (violação do único → `23505`, traduzida para `paper_exists`).
3. Insere as questões de `p_questions` (`jsonb_to_recordset`) e, para cada uma, as linhas de `question_topics`.
4. `update ai_requests set status = 'imported', imported_at = now()`.
5. Qualquer erro desfaz tudo (a função roda na transação da chamada `rpc`).

`alter type … add value` não pode ser usado na mesma transação em que é criado; a migração não usa `paper_extraction` em nenhuma instrução, então não há conflito. O nome do `check` antigo (gerado pelo Postgres, provavelmente `questions_check`) é conferido no banco local na implementação e fixado no pgTAP.

**RLS:** uma tabela nova, pessoal: `external_results` com `owner_external_results` (`user_id = auth.uid()`), pronta para multiusuário sem custo agora (ADR-005). A função é `security invoker`: valem `authenticated_papers`, `authenticated_questions`, `authenticated_question_topics` (ADR-005) e `owner_ai_requests`. As visões usam `security_invoker`. `rls.test.sql` passa a 23 tabelas.

**Seed:** `scripts/generate_seed.py` passa a ler `court_only` (padrão `false`) e `recency_window_years` (padrão `null`) de cada assunto do JSON e a regravá-los no `on conflict` de `topics`. Valores no JSON da taxonomia (b e c):
- `court_only: true` em `pdpj_stack`, `cnj_normativos`, `contratacoes_ti`, `legislacao_mg` e `legislacao_tribunal` (os dois últimos são gerais e já ficam fora; a marca deixa a intenção explícita para a spec futura dos assuntos gerais).
- `recency_window_years: 5` em `lgpd`, `ia_ml`, `nuvem_virtualizacao`, `devops_cicd`, `seg_aplicacoes`, `cnj_normativos` e `licitacoes` (geral; o valor fica pronto para a spec futura).

**Visões existentes:** `v_topic_performance` é recriada somando `external_results`, com as mesmas colunas e tipos (o leitor `topics-repository.ts` não muda). `v_topic_priority` não muda.

### 5.4 Interface
Direção "Folha de prova" (ADR-010), cabeçalho só com `h1` e régua (ADR-013), avisos com botão de fechar (SPEC-005).

**`/questions` — Banco de questões.** Cabeçalho: `h1` "Banco de questões", à direita "N questões · M provas". Ações no topo: "Importar prova" (primário), "Gerar inéditas", "Lançar resultado externo", "Exportar" (texto). Seções (`PageSection`):
- **Volume** (`VolumeSummary`): "Últimos 7 dias: N questões (X na aplicação, Y externas)" e o mesmo para 30 dias, em texto, sem gráfico nem meta.
- **Cobertura**: tabela assunto × banca (`gb-coverage`), linhas pela prioridade do assunto (peso efetivo), célula com o número da camada 1 e "+N" da camada 2 em `graphite-soft`; célula em lacuna com marca-texto e texto "abaixo da meta" para leitor de tela (nunca só cor); cabeçalho da coluna com o nome da banca; o bloco rola na horizontal no celular, com a coluna do assunto fixa. Acima, "Lacunas prioritárias" (até 10), cada uma com "Importar prova" e "Gerar inéditas".
- **Provas importadas**: tabela banca, órgão, tipo (Tribunal / Outro órgão), ano, cargo, questões, anuladas, importada em.
- **Inéditas**: "N inéditas para revisar" com link para `/questions/review`.
- Estados: vazio (`EmptyState` "O banco ainda está vazio", ação "Importar prova"); erro de leitura (`Notice` de erro); sucesso após importação ("Prova importada: 9 questões") ou revisão.

**`/questions/import` — Importar prova.** Três passos numerados em texto ("1. Gerar o prompt · 2. Colar a resposta · 3. Conferir e importar"); botão "Gerar prompt de extração" (formulário, funciona sem JavaScript) e lista das solicitações em aberto do usuário para retomar. Modo `off`: aviso informativo e nenhum botão.

**`/questions/import/[requestId]` — solicitação** (vale para extração e inéditas, conforme o `type`):
- Passo 1: `PromptBox` com o prompt em `TextareaField` somente leitura, `CopyButton` "Copiar prompt" e a instrução "Cole no chat do Claude junto com o PDF da prova e o gabarito definitivo".
- Passo 2: `Field` "Quantas questões a prova tem?" (só extração) e `TextareaField` "Resposta do Claude (JSON)", fonte `code`; botão "Validar".
- Passo 3 (depois de validar): erros em `Notice` de erro com a lista (foco no resumo); ou a prévia: dados da prova, contagens, avisos (`Notice` informativo), "Amostra de conferência" com cada questão em `QuestionSheet` somente leitura (gabarito destacado), `CheckboxField` "Conferi a amostra com o PDF", botões "Importar prova" (ou "Importar inéditas") e "Descartar". As demais questões ficam num `<details>` "Ver todas as questões".
- Solicitação concluída ou descartada: aviso e link "Nova importação".

**`/questions/generate` — Gerar inéditas.** `SelectField` assunto (só técnicos), subtópico (opcional, "Qualquer"), banca, formato (padrão da banca), `Field` quantidade (1 a 10, padrão 5); botão "Gerar prompt"; leva à página da solicitação. Aceita `?topic=&board=` vindos das lacunas.

**`/questions/review` — Inéditas para revisar.** Lista em `QuestionSheet` com gabarito e comentário visíveis, assunto, banca e data; por questão, "Marcar como revisada" (primário) e "Excluir" (secundário, com confirmação na própria página por `?confirm=delete&id=`, como na SPEC-005). Vazio: "Nenhuma inédita para revisar".

**`/questions/practice` — Prática.** Cabeçalho `h1` com o nome do assunto; à direita "N questões no filtro · M nunca respondidas". `PracticeFilters` (formulário GET): assunto, bancas (caixas de seleção), camada (`FilterGroup`: "Tribunais" / "Tribunais e outros órgãos", com explicação quando a camada 2 não se aplica ao assunto), "Desde o ano". `QuestionSheet`: rótulo curto com a origem, texto-base (quando houver, em bloco separado), enunciado, alternativas com `Option` (rádio nativo, letra numa bolha, alvo de 44 px) ou "Certo"/"Errado"; `ConfidencePicker` "Confiança": Chute, Dúvida, Certeza; botões "Responder" e, em Certo/Errado, "Deixar em branco". Texto preserva quebras de linha (`white-space: pre-wrap`); trechos de código do enunciado em `code`.
- Correção (`AnswerFeedback`, `role="status"`): faixa com ícone (Lucide `CircleCheck`/`CircleX`/`CircleMinus`) e texto "Acertou"/"Errou"/"Em branco", alternativas com `gb-option--correct`/`--wrong`, "Gabarito: B", comentário (com rótulo "Comentário gerado por IA" quando for o caso), origem, "Próxima questão" (primário, recebe o foco).
- Estados: sem assunto (escolha do assunto, lista dos assuntos com questões); vazio (CA-38); erro de leitura; parâmetro inválido (aviso informativo).
- Celular: filtros num `<details>` recolhido; alternativas em largura total; botões empilhados.
- Teclado: ordem natural (filtros, enunciado, alternativas por setas, confiança por setas, Responder); sem atalhos próprios no MVP.

**Mockup (v):** antes da aprovação, o `especialista-frontend` faz `docs/specs/assets/SPEC-006-pratica.html` (estático, nos dois temas e em 360 px), com a questão de múltipla escolha, a de Certo/Errado, a confiança e a correção; a prévia da importação e a tela de resultados externos usam componentes existentes e não têm mockup.

**`/questions/external` — Resultados externos.** Cabeçalho `h1` "Resultados externos". Texto curto: "Lance aqui o resultado de questões resolvidas em outras plataformas. Só o resultado: não copie enunciados." `VolumeSummary` no topo. Formulário (`ExternalResultForm`, Server Action, funciona sem JavaScript): `SelectField` "Assunto" (só técnicos, ordenados pela prioridade), `SelectField` "Banca" (primeira opção "Não informada"), `Field` "Plataforma" (opcional, `datalist` com as já usadas), `Field` numérico "Questões resolvidas", "Acertos" e "Dos acertos, quantos foram no chute" (padrão 0, com ajuda "Chute não conta como acerto firme no domínio"), `Field` de data "Resolvidas em" (padrão hoje); botão "Registrar resultado". Lista (`ExternalResultList`, tabela com rolagem própria no celular): data, assunto, banca, plataforma, questões, acertos, firmes, "Excluir" (confirmação na própria página por `?confirm=delete&id=`). Estados: vazio ("Nenhum resultado externo lançado"), erro de leitura (`Notice`), sucesso ("Resultado registrado: …", "Lançamento excluído"), erros de formulário (`role="alert"`, foco no resumo).

**Componentes do design system** (em `design/` e no doc 05 antes do código): `Option` (`gb-option`, `__letter`, `__text`, `__status`, `--selected`, `--correct`, `--wrong`; rádio visível ao leitor de tela e foco no rótulo inteiro), `TextareaField` (`gb-field` + `gb-field__textarea`, contador opcional), `CopyButton` (`gb-copy-button`, região viva "Prompt copiado"), `ConfidencePicker` (rádios com `gb-segmented`). Novos estilos de módulo: `gb-coverage`, `gb-question-sheet`, `gb-answer-feedback`, `gb-import-steps`.

**Sem JavaScript:** todos os formulários são `form` com Server Action recebida como *prop* (doc 06); a prática e a correção funcionam por redirecionamento (`?answer=<id>` mostra a correção); o filtro é GET. Só "Copiar prompt" depende de JavaScript, com o campo selecionável como alternativa.

### 5.5 Formato do JSON e prompt
Exemplo do JSON de extração (chaves em inglês, ADR-007; valores em português):
```json
{
  "schema_version": 1,
  "paper": { "exam_board_id": "fcc", "agency": "TRT-99", "agency_kind": "court", "year": 2024,
             "position": "Analista Judiciário - Tecnologia da Informação", "exam_id": null,
             "source_url": "https://exemplo.gov.br/prova.pdf" },
  "questions": [
    { "number": 41, "format": "multiple_choice", "base_text": null,
      "statement": "Em SQL, a cláusula que filtra grupos é",
      "options": [{ "letter": "A", "text": "WHERE" }, { "letter": "B", "text": "HAVING" },
                  { "letter": "C", "text": "ORDER BY" }, { "letter": "D", "text": "GROUP BY" },
                  { "letter": "E", "text": "DISTINCT" }],
      "answer_key": "B", "annulled": false,
      "topics": [{ "topic_id": "banco_dados", "subtopic": "SQL" }],
      "commentary_md": "HAVING filtra grupos após o GROUP BY; WHERE filtra linhas antes." }
  ],
  "skipped": [{ "number": 49, "reason": "figure", "note": "diagrama de rede" }]
}
```
O JSON de inéditas tem só `schema_version` e `questions`, sem `number` e `annulled`. O prompt (em português) instrui: copiar o texto fiel da prova, sem corrigir; usar o caderno cujo tipo corresponde ao gabarito informado; usar o gabarito **definitivo**; anulada com `answer_key: null`; questão que depende de figura em `skipped` com `figure`; questão de português, direito ou outro assunto geral em `skipped` com `general_topic`; classificar só com os ids de assunto técnico e nomes de subtópicos fornecidos; não importar prova de cargo fora de TI; devolver só o JSON. O prompt de inéditas pede questões originais no estilo da banca, sem copiar questões existentes, com gabarito e comentário que justifique cada alternativa.

### 5.6 Fila de importação e controle de qualidade
Mantida do esqueleto (análise do arquiteto aceita pelo dono em P2 f), agora apoiada na cobertura (CA-41):
1. Provas de TI dos concursos de maior peso: TRT-3 (Fumarc 2022), TRF-6 (Cebraspe 2024), TJMG (IBFC 2022).
2. Depois, as bancas na ordem do peso somado nos 14 concursos (FCC 0,27; Cebraspe 0,18; IBFC 0,14; AOCP 0,05; Vunesp 0,04; FGV 0,04), acompanhando os pesos do usuário (SPEC-005).
3. Dentro de cada banca, provas de tribunal mais recentes primeiro (camada 1).
4. Por último, provas de TI de outros órgãos da mesma banca (camada 2), para os assuntos técnicos com menos questões.
5. Inéditas só onde a lista de lacunas apontar e não houver prova real que cubra.

Fonte: só a prova e o gabarito publicados pela banca ou pelo órgão (site oficial), gravando `source_url`; não copiar de agregadores ou plataformas de questões (nem por print avulso) e não raspar sites. O volume feito nessas plataformas entra só como resultado agregado (§ 4.8).

Tamanho do banco: o dado de notas de corte (§ 1, `docs/referencias/notas-de-corte.md`) indica que a aprovação não exige acerto perto do total; por isso a meta de cobertura é modesta (30 por assunto × banca, k) e o banco próprio cresce pela fila acima, sem buscar volume por importação. Com uso pessoal (ADR-005), o banco não é redistribuído; se virar multiusuário, a redistribuição é revista antes (§ 7).

Controle por lote: contagem e numeração (CA-6), gabarito definitivo e anuladas (CA-5), validação de forma e coerência (CA-1 a CA-12), duplicatas (CA-9, CA-17) e amostra conferida (CA-18).

### 5.7 Implantação
1. Backup antes da migração (runbook, SPEC-002).
2. Conferir no remoto que `questions` está vazia (nenhum código grava nela hoje); se não estiver, conferir que nenhuma linha viola os `check` novos antes do `db:push`. Depois do push, conferir que `v_topic_performance` responde com as mesmas colunas e que o mapa do edital abre.
3. `npm run db:push --include-seed` (o seed regrava `court_only` e `recency_window_years`) e `npm run db:test:remote`.
4. Merge; conferir `/questions` em produção com o checklist do PR.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `validatePaperBatch`, `validateGeneratedBatch`, `canonicalQuestionContent`, `describeIssues`, `sampleSize`, `pickCheckSample`, `seededRandom`, prompts (contêm ids, regras e exemplo), `questionYear` (virada de ano em Brasília), `isPracticeEligible`, `filterPracticeCandidates` (camadas, recência com limite exato, janela do assunto), `pickNextQuestion` (`random` fixo), `resolveDefaultPracticeFilter`, `gradeAnswer`, `computeTimeSpent`, `computeBoardPriority`, `buildCoverage` (meta 30 com limite exato), `validateExternalResult` (limites, data futura na virada de Brasília), `externalFirmCorrect`, `summarizeVolume` (bordas de 7 e 30 dias em Brasília); esquemas Zod (inválido, incompleto, extras, limites, `general_topic` em `skipped`, campos vazios do lançamento); `sha256Hex`; `generate_seed.py` com as chaves novas e os valores de b e c | CA-1 a CA-12, CA-18, CA-23, CA-24, CA-28 a CA-35, CA-39 a CA-41, CA-48, CA-54, CA-58 |
| Componente | `ImportRequestView` e `ImportPreview` (erros com foco, prévia, amostra, caixa obrigatória, concluída), `PromptBox`/`CopyButton`, `PracticeView`, `AnswerForm` (rádios, confiança, branco só em C/E), `AnswerFeedback` (ícone + texto, rótulo de IA, Markdown sem HTML cru), `CoverageTable`/`CoverageGaps`, `QuestionBankView` (vazio, erro, volume), `ReviewGeneratedView`, `ExternalResultsView`/`ExternalResultForm` (sem campo de enunciado, erros com foco, valores preservados, vazio, confirmação de exclusão), `VolumeSummary`, `Option`, `TextareaField`, `ConfidencePicker`, navegação | CA-14, CA-22, CA-36, CA-38, CA-41, CA-42, CA-49 a CA-53, CA-55, CA-59 |
| Design | `tests/design/contrast.test.ts`: pares do `Option` (selecionada, correta, errada) e da célula de lacuna nos dois temas | CA-50 |
| Integração | Repositórios e ações contra o Supabase local: criar solicitação, gravar resposta, prévia com duplicatas e prova existente, importação completa e falha simulada, solicitação concluída, descarte, inéditas e revisão, prática (candidatas, resposta, correção), efeito em `v_topic_performance`, cobertura, exportação, modo `off`; lançamento externo (gravar, inválido, listar, excluir, alheio), efeito do lançamento no domínio, leitura do volume | CA-1, CA-13 a CA-17, CA-19 a CA-23, CA-25 a CA-27, CA-33, CA-34, CA-37, CA-42, CA-43, CA-55, CA-56, CA-59, CA-60 |
| pgTAP | `question_bank.test.sql`: estrutura e `check` novos, gabarito nulo só em anulada, índice, visão de cobertura (`security_invoker`, anônimo), função (permissão, sucesso, desfazer em falha, solicitação alheia ou concluída), seed sem tocar em questões nem lançamentos e com os valores de b e c; `external_results` (`check`, chaves estrangeiras, RLS entre dois usuários, anônimo); `v_topic_performance` com as mesmas colunas e tipos, somando respostas e lançamentos, borda de 60 dias; `rls.test.sql` com 23 tabelas | CA-19, CA-20, CA-25, CA-44 a CA-48, CA-56, CA-57 |
| E2E | **Jornada 2** (`journey-02-practice.spec.ts`, banco com o lote L1 importado pela fábrica): escolher assunto, responder com confiança, ver a correção, "Próxima questão", branco em Certo/Errado, estado vazio e "Ampliar para outros órgãos", domínio no mapa do edital; a parte "cartão criado em caso de erro" do doc 07 fica para o módulo 3 (n). **Jornada 10** (`journey-10-question-bank.spec.ts`): banco vazio, importar prova (gerar prompt, colar JSON inválido e ver o erro, colar L1, conferir a amostra, importar), cobertura e lacunas atualizadas, prova repetida bloqueada, gerar inéditas e revisá-las, exportar; lançar E1 a partir do detalhe do assunto, ver o volume e o domínio do assunto mudarem no mapa do edital, excluir o lançamento; teclado, axe nos dois temas, 360 px | CA-15, CA-18, CA-27, CA-36 a CA-39, CA-42, CA-43, CA-49, CA-51, CA-52, CA-56, CA-59, CA-60 |
| Manual | Uma prova real (TRT-3 Fumarc 2022) importada em produção pelo dono depois da implantação, como ensaio do fluxo com o Claude | — |

Casos-limite do doc 07 aplicáveis: JSON colado inválido, incompleto ou com campos extras (CA-1 a CA-3); domínio com chute que não conta como firme, alimentado pela prática (CA-37) e pelos acertos no chute dos lançamentos externos (CA-56). Casos-limite próprios: virada de ano em Brasília (CA-30), limite exato do ano de corte e da janela de 5 anos (CA-30), 4 e 5 alternativas (CA-4), numeração que não começa em 1 (CA-6), questão de assunto geral (CA-7, CA-39), amostra com menos de 5 questões novas (CA-18), sorteio ponderado com `random` fixo e bancas de peso 0 (CA-31), meta de cobertura com 29 e 30 (CA-41), questão com 2 assuntos na cobertura (CA-40), lote com todas as questões já no banco (CA-17), resposta de 1 MB (CA-12), `time_sec` acima de 3 horas (CA-35), acertos iguais à quantidade e acertos no chute iguais aos acertos (CA-54), data futura às 23h30 de Brasília (CA-54), lançamento no 60º e no 61º dia (CA-56), bordas de 7 e 30 dias do volume (CA-58).

## 7. Riscos e alternativas descartadas
**Riscos**
- **Extração e classificação pela IA com erro** (enunciado truncado, gabarito trocado, assunto errado). Mitigação: gabarito definitivo informado no prompt, numeração e contagem conferidas, amostra obrigatória, avisos. Erro que escapar só se corrige por SQL até existir a edição de questão (p); o runbook ganha o procedimento.
- **PDF escaneado ou com duas colunas** extrai pior. Mitigação: o dono confere a amostra; se a extração for ruim, descarta e tenta de novo com outro arquivo ou por partes.
- **Caderno com tipos diferentes** (ordem das questões muda por tipo): gabarito de um tipo com questões de outro. Mitigação: instrução explícita no prompt e conferência do gabarito na amostra.
- **Comentário gerado por IA errado** numa questão real. Mitigação: rótulo "Comentário gerado por IA" (g); o gabarito oficial manda.
- **Termos de uso de plataformas de questões.** Termos de sites desse tipo costumam proibir cópia e extração do conteúdo, e o print avulso de questão é zona cinza. Os termos da Tec Concursos **não foram lidos** para esta spec; por isso nada é importado nem transcrito dessas plataformas, e o registro externo guarda só números por assunto, sem enunciado, alternativa ou comentário (o formulário nem tem esses campos, CA-55).
- **Resultado externo distorce o domínio.** Um lançamento grande pesa como muitas respostas, e a confiança é informada de memória. Mitigação: a regra é a mesma das respostas (60 dias, chute não conta), a lista mostra "firmes" por lançamento e a exclusão corrige erro de digitação; questões externas mais fáceis ou de outra banca não são distinguidas, o que se aceita no uso pessoal. Lançamento duplicado por clique duplo é corrigido pela exclusão.
- **Assuntos gerais fora.** Português, direito e legislação contam na nota da prova e ficam sem prática, cobertura e lançamento externo até a spec futura; o domínio desses assuntos continua 0 no mapa do edital. A spec futura precisa ampliar a taxonomia da SPEC-004 (subtópicos e incidência úteis para a prática) e rever a regra de camadas (P1 a), que hoje restringe a camada 2 aos assuntos técnicos. Questões gerais de provas importadas agora ficam em `skipped` e precisarão de nova importação (ou de uma extração só delas) quando a spec vier.
- **Grafias diferentes do mesmo órgão** ("TRT-3", "TRT 3ª Região") quebrariam a unicidade da prova e contagens futuras por órgão. Mitigação: o prompt lista os órgãos já usados; tabela de órgãos fica como evolução (ADR-020).
- **Falso duplicado** por normalização agressiva (dois itens Cebraspe curtos iguais com texto-base diferente). Mitigação: o texto-base entra no hash; o prefixo `v1:` permite mudar a normalização com migração de dados se preciso.
- **Limite de 1 MB do corpo das Server Actions** do Next: uma prova de 120 itens com comentários fica bem abaixo (estimativa de 200 a 400 KB); o limite da spec é o mesmo.
- **Revisão global em tabela compartilhada**: `reviewed_at` vale para todos; num futuro multiusuário, revisar seria papel de curador (novo ADR, como o ADR-005 já prevê).
- **Direitos autorais**: só provas oficiais, uso pessoal, sem redistribuição; a exportação é para o próprio dono.
- **Banco cresce e a cobertura pagina**: a visão agrupa (centenas de linhas); a leitura pagina acima de 1.000 linhas.

**Alternativas descartadas**
- **Alimentar o banco por importação em massa (opção C)**: fora do MVP (doc 01; P2 f); raspagem esbarra em termos de uso.
- **Importar questões de plataformas como a Tec Concursos** (exportação, cópia manual ou print avulso): decisão do dono. Termos de uso desse tipo de site costumam proibir cópia e extração, e o print é zona cinza; os termos da Tec não foram lidos e não se afirma o conteúdo deles. O resultado agregado (§ 4.8) aproveita o volume sem copiar conteúdo.
- **Reusar `answers` para os resultados externos** (com `question_id` anulável e contagens na linha, ou com questões fictícias): ver § 5.3, "Por que tabela nova e não reusar `answers`".
- **Calcular o domínio dos externos só na aplicação**, sem mexer na visão: duas fontes para a mesma taxa (visão + código), com risco de divergir; somar na visão mantém uma só origem do número que o módulo `topics` já lê.
- **Confiança do lançamento como um nível único** (Chute, Dúvida ou Certeza para o lote): não diz quantos acertos foram no chute, que é o que a regra do doc 04 precisa; "acertos no chute" mapeia direto na taxa firme (pergunta w).
- **Inéditas como fonte principal**: estilo só imitado e risco de gabarito errado; ficam para as lacunas (P2 f).
- **Tabela de órgãos, derivar o tipo pelo nome ou usar `exams` para todos os órgãos**: ver ADR-020.
- **Inserções sequenciais com compensação, conexão direta ao Postgres pelo servidor, função `security definer`**: ver ADR-021.
- **Questões em arquivo versionado no repositório ou no `seed.sql`**: decisão do dono em P3.
- **Gabarito preliminar e histórico de recurso**: decisão do dono em P2 j.
- **Rejeitar o lote inteiro quando uma questão já existe no banco**: impediria importar provas que reaproveitam itens; a questão repetida é pulada e listada (CA-17). Rejeitar fica só para duplicata dentro do mesmo lote (provável erro da extração).
- **Guardar o lote analisado no navegador entre a prévia e a importação**: dado do cliente sem confiança e sem funcionar sem JavaScript; a importação revalida do `raw_response` (CA-21).
- **Hash no domínio com FNV de 32 bits** (como o `weightsFingerprint` da SPEC-005): colisão real com milhares de questões numa coluna `unique`; o domínio produz o texto canônico e o SHA-256 é calculado em `actions/` com Web Crypto.
- **Regra de elegibilidade em SQL** (visão já filtrada): duplicaria a regra do domínio; a visão só agrupa e o domínio decide.
- **Coluna de ano de referência em `questions`**: redundante com `papers.year` e `created_at`; o ano é derivado no domínio.
- **Gravar a área do cargo em `papers`**: a decisão P1 a exclui outras áreas na importação; uma coluna com um só valor útil não vale.
- **Comentário como texto puro, sem Markdown**: perde listas e código nos comentários; `react-markdown` sem HTML cru resolve com segurança e serve ao módulo 9.
- **Imagens no Supabase Storage para questões com figura**: mais um serviço a configurar, testar e incluir no backup; fica para depois (o).
- **Incluir assuntos gerais nesta spec**: decisão do dono; exige ampliar a taxonomia e a regra de camadas, em spec própria.

## 8. Perguntas em aberto
**Nenhuma pergunta bloqueante.** Para aprovar, faltam só: (1) o mockup da prática (v), feito pelo `especialista-frontend` em `docs/specs/assets/SPEC-006-pratica.html`; (2) a aprovação das mudanças de regra do doc 04 listadas em § 2.3, que acompanham a aprovação da spec; (3) a decisão sobre os ADR-020 e ADR-021 (propostos).

Perguntas abertas que **não bloqueiam** (o design já segue a recomendação; trocar depois é barato):

| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| w | No lançamento externo, a "confiança" é informada como **quantos acertos foram no chute** (`guessed_correct_count`) ou como um nível único para o lote? | **Acertos no chute**, com padrão 0: é o que a regra do doc 04 usa (acerto firme exclui chute) e cabe numa coluna. Se preferir o nível único, a troca é feita antes da migração. | — |
| x | Haverá **meta de volume** (ex.: questões por semana)? | **Não nesta spec**: o volume é só exibido (7 e 30 dias). Uma meta, se vier, entra no doc 04 com o painel (módulo 7) ou o cronograma (módulo 4), usando `docs/referencias/notas-de-corte.md` como apoio. | — |
| y | O lançamento externo aceita **só assuntos técnicos**, como o resto desta spec? | **Sim**, coerente com a decisão de deixar os assuntos gerais para spec própria; a spec futura abre o lançamento para eles sem mudar a tabela. | — |

Perguntas resolvidas pelo dono (2026-11-20):

| # | Pergunta | Resposta |
|---|---|---|
| a | Camadas 1 e 2, com a camada 1 como padrão? | Sim, como descritas; sem outras áreas fora de TI. |
| b | Quais assuntos contam como próprios do tribunal (`court_only`)? | Aceita a recomendação do arquiteto: `pdpj_stack`, `cnj_normativos` e `contratacoes_ti` (a última cobra a Res. CNJ 468/2022, diferente da IN SGD 94/2022 de outros órgãos); `legislacao_mg` e `legislacao_tribunal` também marcadas, para deixar a intenção explícita (CA-29, CA-48). |
| c | Assuntos de mudança rápida e janela de recência? | Aceita a recomendação do arquiteto: 5 anos em `lgpd`, `ia_ml`, `nuvem_virtualizacao`, `devops_cicd`, `seg_aplicacoes`, `cnj_normativos` e `licitacoes`; demais sem janela; o usuário troca o ano no filtro (CA-30, CA-48). |
| d | Banca padrão na fase pré-edital ou sem concurso-alvo? | Aceita a recomendação do arquiteto: todas as bancas com prioridade por banca maior que 0 no assunto, com sorteio ponderado por essa prioridade; com edital publicado, a banca do concurso-alvo; a escolha manual sempre vale (CA-31, CA-32). |
| e | Inéditas entram em qual camada? | Camada 1. |
| f | Ordem A → B, com C fora do MVP? | Sim. |
| g | Prova real com `source = 'past_paper'` e comentário da IA marcado à parte? | Aceita a recomendação do arquiteto: sim, `commentary_source = 'ai_manual'` e rótulo "Comentário gerado por IA" (CA-19, CA-36). |
| h | Inéditas precisam da marca "revisada"? | Sim, antes de entrar na prática. |
| i | Tamanho da amostra de conferência? | Aceita a recomendação do arquiteto: 10% das questões novas, arredondado para cima, mínimo 5, máximo 10, nunca mais que o total (CA-18). |
| j | Só gabarito definitivo, ou também o preliminar? | Só o definitivo e a marca de anulada. |
| k | Meta de cobertura por assunto × banca? | Aceita a recomendação do arquiteto: 30 questões elegíveis na camada 1, só nos pares com prioridade por banca maior que 0; parâmetro com padrão (`?target=`) (CA-41). |
| l | Anulada sem gabarito: gravar com `answer_key` nulo ou não importar? | Aceita a recomendação do arquiteto: gravar com gabarito nulo, só em anulada; fora da prática (CA-5, CA-45). |
| m | Ordem das questões na prática? | Aceita a recomendação do arquiteto: nunca respondidas primeiro, depois as respondidas há mais tempo, sorteio ponderado pela banca; sem janela de bloqueio (CA-31; entra no doc 04, § 2.3). |
| n | Cartões automáticos nesta spec ou na do módulo 3? | Aceita a recomendação do arquiteto: módulo 3, que cria uma vez os cartões das respostas já gravadas, sem duplicar (CA-33). |
| o | Questões com figura? | Aceita a recomendação do arquiteto: pular no MVP, em `skipped`, contando na numeração (CA-6). |
| p | Edição de questão importada e exclusão de prova? | Aceita a recomendação do arquiteto: não entram; correção por SQL com procedimento no runbook. |
| q | "Deixar em branco" em que formato? | Aceita a recomendação do arquiteto: só em Certo/Errado (CA-34). |
| r | Quantidade de inéditas por pedido? | Aceita a recomendação do arquiteto: padrão 5, de 1 a 10 (CA-23). |
| u | Item "Questões" com `ListChecks`, depois de "Mapa do edital"? | Aceita a recomendação do arquiteto: sim (CA-49). |
| v | Mockup estático antes de aprovar? | Aceita a recomendação do arquiteto: só da prática, em `docs/specs/assets/` (§ 5.4). |
| P3 | Onde ficam as questões importadas? | Só no banco, pela aplicação, com exportação; `seed.sql` não cresce; o backup da SPEC-002 cobre. |
| P1, item 7 | Camada, banca e recência fixas no código? | Não: parâmetros do filtro. |
| Volume | Como aumentar o volume de questões? | Banco próprio continua com A e B; importar de plataformas (Tec Concursos e similares) não entra; entra o registro de resultados externos por assunto, sem enunciado (§ 4.8). |
| Gerais | Assuntos gerais (português, direito, legislação geral)? | Fora; spec própria futura (não criada aqui). |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-19 | Criação do esqueleto: objetivo, regras de origem, schema atual e perguntas em aberto (P1 escopo da prática, P2 como alimentar o banco, P3 onde ficam as questões) |
| 2026-11-20 | Rascunho completo. Registradas as decisões do dono (P1 a e e, item 7; P2 f, h e j; P3). Escopo, critérios CA-1 a CA-53, design por camada (módulos `questions` e `ai`, contratos, Zod, migração com `agency_kind`, `commentary_source`, `reviewed_at`, gabarito nulo em anulada, `court_only`, `recency_window_years`, índice, `v_question_coverage` e `import_question_batch`), interface, testes e riscos. Lacunas (a) a (f) do esqueleto resolvidas em § 2.2. Rascunhos do ADR-020 (tipo do órgão em `papers`) e do ADR-021 (escrita em lote por função SQL), ambos propostos. Seguem abertas b, c, d, g, i e k; novas: l, m, n, o, p, q, r, u e v. |
| 2026-11-20 | Aceitas pelo dono as recomendações do arquiteto em b, c, d, g, i, k, l, m, n, o, p, q, r, u e v, movidas para as resolvidas; critérios ajustados (CA-18 amostra, CA-19 origem do comentário, CA-29 e CA-48 `court_only`, CA-30 e CA-48 janela de 5 anos, CA-31 sorteio ponderado, CA-32 filtro padrão, CA-33 sem cartão, CA-34 branco só em C/E, CA-41 meta 30). Novas decisões do dono: banco próprio só com A e B, sem importar de plataformas como a Tec Concursos (riscos e alternativas registrados, sem afirmar o conteúdo dos termos, não lidos); entra o **registro de resultados externos** (tabela pessoal `external_results` com RLS de dono, somada em `v_topic_performance` recriada com as mesmas colunas; domínio `validateExternalResult`, `externalFirmCorrect`, `summarizeVolume`; tela `/questions/external`; CA-54 a CA-60); assuntos gerais fora, para spec própria futura (prompt manda questões gerais para `skipped` com `general_topic`; prática, cobertura e lançamento só em assuntos técnicos; CA-7, CA-13, CA-39, CA-40). Mudanças de regra do doc 04 a aprovar com a spec em § 2.3 (domínio com externos, prática por assunto, volume). Dado de notas de corte citado como motivação (`docs/referencias/notas-de-corte.md`), sem mudar regras. `rls.test.sql` passa a 23 tabelas. Sem perguntas bloqueantes; abertas não bloqueantes w, x e y. |
| 2026-11-23 | Mockup da prática em `docs/specs/assets/SPEC-006-pratica.html`. Spec aprovada pelo dono, incluindo as mudanças de regra do doc 04 da § 2.3; ADR-020 e ADR-021 aceitos. Perguntas não bloqueantes w, x e y seguem a recomendação. |
| 2026-11-23 | Início da implementação pela etapa de banco (migração, RLS, função e pgTAP). Status: em-implementacao. |
| 2026-11-30 | Acrescentada a **Emenda 1 (proposta)**, § 10: questão desatualizada por mudança de norma, estado do gabarito por prova (preliminar/definitivo), detalhe da prova, marcação depois da importação e script de auditoria. Não altera o conteúdo aprovado acima nem o status da spec; aguarda aprovação do dono. |
| 2026-11-30 | Perguntas E1 a E5 respondidas e Emenda 1 aprovada pelo dono. |
| 2026-11-30 | Correção de conta no lote L1 (41 a 50 com a 49 pulada são 9 questões, não 8): CA-15 e CA-19. No CA-13, a regra "gabarito definitivo" do prompt passa a aceitar o preliminar, marcado em `answer_key_status`, como já decide a Emenda 1. |
| 2026-11-30 | `ConfidencePicker` fica em `src/shared/ui` (componente genérico do design system, como a § 5.4 e o CA-50 já o tratavam), e não em `src/modules/questions/components/`. |

---

## 10. Emenda 1 — Questões desatualizadas e estado do gabarito

> **Status da emenda:** aprovada pelo dono em 2026-11-30 (redigida pelo `arquiteto`). Seções 1 a 9 acima continuam valendo como aprovadas. Ela prevalece sobre a decisão **P2 j** (só gabarito definitivo), a lacuna **(e)** de § 2.2, o item "Gabarito preliminar e histórico de alterações após recurso" de § 3 (Fora) e, só na parte da marcação de desatualizada, sobre a decisão **p** (edição de questão importada continua fora). Os números novos de critério começam em CA-61.

### 10.1 Motivo e por que é emenda (e não spec nova)
Questões antigas podem ter o gabarito oficial errado hoje porque a norma cobrada mudou (Lei 8.666/1993 → Lei 14.133/2021, ITIL v3 → ITIL 4, COBIT 5 → COBIT 2019, PMBOK 6 → 7, ISO/IEC 27002:2013 → 2022). Há prova de 2015 no banco (`trt4-2015-analista-ti`). E a prova do concurso-alvo principal (`trt3-2022-analista-ti`) só tem gabarito **preliminar**, o que a P2 j hoje impede de importar.

É emenda porque mexe nos mesmos contratos ainda não codificados desta spec (`paperExtractionSchema`, `isPracticeEligible`, `buildCoverage`, `import_question_batch`, a correção da prática) e no mesmo módulo; uma spec separada repetiria esses contratos e dividiria a revisão. A ida dos arquivos de prova (`data/question-bank`) para o banco é outra frente e fica na [SPEC-016](SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md), que reaproveita o que esta emenda define.

### 10.2 Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| "Normas mudam de versão entre editais" | `docs/01-visao-e-escopo.md` § Riscos conhecidos | A mitigação de hoje (subtópicos com versão) cobre a taxonomia, não as questões antigas. Esta emenda cobre as questões. |
| Elegibilidade da prática, camadas, cobertura | § 4.4, § 4.5 desta spec | Acrescenta "não desatualizada" à elegibilidade (CA-63). |
| Criação automática de cartões; simulados | `docs/04-regras-de-estudo.md` § Criação automática de cartões, § Simulados | Regras novas propostas em § 10.9 (aplicadas pelos módulos 3 e 5). |
| Anulada sem gabarito | CA-5, CA-45 | Desatualizada **não** é anulada: a anulação é ato da banca e tira o gabarito; a desatualização é uma marca do dono e mantém o gabarito oficial para consulta. |
| Toda entrada validada com Zod; regra no domínio; escrita atômica por função | doc 06; ADR-021 | Marcação e importação seguem o mesmo padrão. |

### 10.3 Escopo da emenda
**Dentro:**
- Estado do gabarito por prova: `preliminary` ou `final`, no JSON de extração e em `papers` (o arquivo de prova já tem `answer_key.status`).
- Marca de desatualizada por questão, separada de `annulled`: motivo, norma que substitui, data da marcação; no JSON de extração (`outdated`, anulável) e em `questions`.
- Efeitos: fora da prática e da cobertura; aviso na correção e no detalhe da prova; respostas a questões desatualizadas fora da taxa de acerto firme.
- **Detalhe da prova** (`/questions/papers/[paperId]`): lista das questões com as marcas (anulada, desatualizada com motivo, gabarito preliminar) e as ações "Marcar como desatualizada" e "Desmarcar".
- Marcação **depois** da importação, pela tela do detalhe da prova (CA-68). A atualização por reimportação do arquivo de prova é da SPEC-016.
- **Script de auditoria** (`npm run bank:audit-outdated -- --bank <dir>`): varre os arquivos de prova, gera relatório de candidatas e **não marca nada**.
- Rótulo "Gabarito preliminar" na correção da prática.

**Fora:**
- Troca de gabarito preliminar por definitivo e regravação de `answers.correct` (SPEC-016, atualização por reimportação).
- Suspensão efetiva de cartões e exclusão em simulados (módulos 3 e 5; a regra entra no doc 04 agora).
- Edição de enunciado, alternativas ou assuntos de questão importada (continua fora, p).
- Marcar desatualizada a partir do tutor de erros (SPEC-018 só sugere e leva a esta tela).

### 10.4 Critérios de aceite
Fixtures com questões fictícias, como no resto da spec. **Lote L2**: igual a L1, com `paper.answer_key_status = 'preliminary'` e a questão 42 com `outdated = {reason: "Cobra a versão 2013 da norma fictícia NF-1", replaced_by: "NF-1:2022", marked_on: "2026-11-30"}`.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-61 | Validação: `paper.answer_key_status` é obrigatório (`preliminary` ou `final`); `outdated` é obrigatório em cada questão, `null` ou objeto estrito com `reason` (1 a 500 caracteres), `replaced_by` (1 a 200) e `marked_on` (data ISO, não futura em `America/Sao_Paulo`, desde 2000-01-01). Falta, chave extra ou data futura são rejeitadas com mensagem em português ("Questão 42: falta o motivo da desatualização"). Questão anulada **e** desatualizada é aceita (as duas marcas são independentes). | unitário |
| CA-62 | Importar L2 grava `papers.answer_key_status = 'preliminary'` e, na questão 42, `outdated_reason`, `outdated_replaced_by` e `outdated_at` (meia-noite de `marked_on` em Brasília); as demais ficam com as três colunas nulas. A prévia mostra "Gabarito preliminar" nos dados da prova e "1 desatualizada" nas contagens. | integração · pgTAP |
| CA-63 | `isPracticeEligible`: questão com `outdatedAt` preenchido fica fora da prática em qualquer camada, banca e ano; desmarcada, volta. Questão de prova com gabarito preliminar continua elegível. | unitário |
| CA-64 | `buildCoverage` não conta desatualizadas; a página `/questions` mostra "N desatualizadas" ao lado das anuladas, por prova. | unitário · componente |
| CA-65 | Correção da prática de questão de prova com gabarito preliminar: além do de sempre, a faixa "Gabarito preliminar: pode mudar após os recursos" (texto, com ícone; nunca só cor). | componente · E2E |
| CA-66 | `v_topic_performance`: resposta gravada a uma questão desatualizada não conta em `answered` nem em `firm_correct`; desmarcar a questão faz a resposta voltar a contar. Colunas e tipos da visão não mudam. As linhas de `answers` não são apagadas nem alteradas. | pgTAP · integração |
| CA-67 | Detalhe da prova `/questions/papers/[paperId]`: cabeçalho com banca, órgão, ano, cargo, estado do gabarito ("Definitivo"/"Preliminar"), totais (questões, anuladas, desatualizadas, puladas não aparecem porque não foram gravadas); lista numerada com início do enunciado e as marcas: "Anulada"; "Desatualizada: <motivo> · substituída por <norma> · marcada em <data>". Prova inexistente: 404 em português. Funciona sem JavaScript; 360 px sem rolagem lateral. | componente · E2E |
| CA-68 | "Marcar como desatualizada" abre o formulário na própria página (`?mark=<questionId>`), com motivo e norma substituta obrigatórios; grava `outdated_reason`, `outdated_replaced_by` e `outdated_at = now`; volta com "Questão 42 marcada como desatualizada". "Desmarcar" pede confirmação (`?confirm=unmark&id=`) e zera as três colunas. Valores inválidos voltam preenchidos com erros em `role="alert"`; questão inexistente devolve "Questão não encontrada". | integração · E2E |
| CA-69 | Banco: `check` `questions_outdated_complete` falha com `23514` quando só parte das três colunas está preenchida; `papers.answer_key_status` é `not null default 'final'`; `import_question_batch` grava os campos novos quando presentes e continua aceitando o lote sem eles (compatível com a SPEC-006 já testada). | pgTAP |
| CA-70 | `findOutdatedCandidates` (domínio puro): dado o catálogo de padrões e questões fictícias, devolve uma candidata por questão com cada padrão casado, a norma antiga, a substituta e o ano de substituição; a relevância é "alta" quando o ano da prova é anterior ao ano de substituição e "baixa" quando é igual ou posterior (a questão pode já cobrar a versão nova). Sem casamento, nada. A comparação ignora caixa e acento. | unitário |
| CA-71 | Script de auditoria: com `--bank` apontando para uma pasta de fixtures fictícias, grava `<bank>/reports/outdated-candidates.md` (tabela por prova: questão, padrão, norma antiga → substituta, relevância, trecho de até 160 caracteres) e um resumo no terminal; **não altera nenhum arquivo de `papers/`** (o teste compara o hash dos arquivos antes e depois). Sem `--bank`, sai com erro e instrução; nunca grava dentro do repositório público. | unitário (executor injetado) |

### 10.5 Design técnico

**Arquivos por camada**
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/questions/domain/question-types.ts` | Alterar | `AnswerKeyStatus`, `OutdatedMark`; campos novos em `BatchPaper`, `BatchQuestion`, `PracticeCandidate` |
| domain | `import-validation.ts`, `import-messages.ts` (+ testes) | Alterar | CA-61 |
| domain | `practice.ts`, `coverage.ts` (+ testes) | Alterar | CA-63, CA-64 |
| domain | `src/modules/questions/domain/outdated.ts` (+ teste) | Criar | `validateOutdatedMark`, `findOutdatedCandidates`, `OUTDATED_PATTERNS` (CA-61, CA-68, CA-70) |
| data | `questions-repository.ts`, `import-batch.ts` (+ `.int.test.ts`) | Alterar | `readPaperDetail`, `markOutdated`, `clearOutdated`; campos novos no lote |
| actions | `import-payload-schema.ts` (+ teste) | Alterar | `answer_key_status`, `outdated` (CA-61) |
| actions | `get-paper-detail.ts`, `mark-outdated.ts` (+ `.int.test.ts`), `outdated-mark-schema.ts` (+ teste) | Criar | Leitor do detalhe; `'use server'` de marcar/desmarcar (CA-67, CA-68) |
| components | `PaperDetailView.tsx`, `OutdatedMarkForm.tsx`, `QuestionStatusBadges.tsx` (+ testes); `AnswerFeedback.tsx`, `PaperList.tsx` | Criar/Alterar | Detalhe, formulário, marcas; faixa de preliminar; link para o detalhe (CA-64, CA-65, CA-67) |
| app | `src/app/(app)/questions/papers/[paperId]/page.tsx` | Criar | Rota fina |
| scripts | `scripts/audit-outdated.ts` (+ `.test.ts`), `package.json` (`bank:audit-outdated`) | Criar/Alterar | CA-71; usa `findOutdatedCandidates` |
| banco | `supabase/migrations/<timestamp>_outdated_questions_and_answer_key_status.sql`, `supabase/tests/question_status.test.sql` | Criar | § 10.6 (CA-62, CA-66, CA-69) |
| docs | glossário, docs 03, 04, 07, `CHANGELOG.md` | Alterar | § 10.9 |

**Contratos**
```ts
// question-types.ts
export type AnswerKeyStatus = 'preliminary' | 'final';
export type OutdatedMark = { reason: string; replacedBy: string; markedAt: Date };
// BatchPaper ganha answerKeyStatus; BatchQuestion ganha outdated: { reason; replacedBy; markedOn: string } | null;
// PracticeCandidate ganha outdatedAt: Date | null e paper.answerKeyStatus.

// outdated.ts
export type OutdatedPattern = {
  id: string;                 // e.g. 'iso27002_2013'
  match: RegExp;              // tested against accent-folded, lower-cased text
  oldNorm: string;            // 'ISO/IEC 27002:2013'
  replacedBy: string;         // 'ISO/IEC 27002:2022'
  replacedInYear: number;     // 2022
};
export const OUTDATED_PATTERNS: ReadonlyArray<OutdatedPattern>;
export type OutdatedCandidate = {
  paperId: string; questionNumber: number; patternId: string;
  oldNorm: string; replacedBy: string; relevance: 'high' | 'low'; excerpt: string;
};
export function findOutdatedCandidates(
  papers: ReadonlyArray<{ id: string; year: number; questions: ReadonlyArray<{ number: number; text: string }> }>,
  patterns: ReadonlyArray<OutdatedPattern>,
): ReadonlyArray<OutdatedCandidate>;
export function validateOutdatedMark(
  input: { reason: string; replacedBy: string; markedOn: string }, now: Date,
): { ok: true; value: { reason: string; replacedBy: string; markedOn: string } }
 | { ok: false; issues: ReadonlyArray<'reason_length' | 'replaced_by_length' | 'future_date' | 'date_too_old'> };
```
Zod (acréscimos ao `paperExtractionSchema`, ainda não codificado; `schema_version` continua `1`):
```ts
const outdatedSchema = z.strictObject({
  reason: text(500), replaced_by: text(200), marked_on: z.iso.date(),
}).nullable();
// paper: { ..., answer_key_status: z.enum(['preliminary', 'final']) }
// questions[i]: { ..., outdated: outdatedSchema }
export const outdatedMarkFormSchema = z.object({
  questionId: z.uuid(), intent: z.enum(['mark', 'unmark']),
  reason: z.string().trim().max(500).optional(), replacedBy: z.string().trim().max(200).optional(),
});
```
O texto analisado pelo script é a concatenação de texto-base, comando, enunciado e alternativas do arquivo de prova.

**Padrões iniciais** (`OUTDATED_PATTERNS`; a lista é dado, ajustável sem mudar a função). Montada com as normas citadas na taxonomia v0.3 (`governanca_ti`, `projetos`, `seg_gestao`, `contratacoes_ti`, `licitacoes`, `cnj_normativos`, `seg_aplicacoes`, `frontend`):
| Padrão | Norma antiga | Substituta (ano) |
|---|---|---|
| `lei_8666` | Lei 8.666/1993; também Lei 10.520/2002 (pregão) e RDC (Lei 12.462/2011) | Lei 14.133/2021 (2021) |
| `itil_v3` | ITIL v3 / ITIL 2011 (ciclo de vida de serviço, "estratégia/desenho/transição/operação de serviço") | ITIL 4 (2019) |
| `cobit_5` | COBIT 5 (e COBIT 4.1) | COBIT 2019 (2018) |
| `pmbok_6` | PMBOK 6ª edição e anteriores (áreas de conhecimento, grupos de processos) | PMBOK 7ª edição (2021) |
| `iso27002_2013` | ISO/IEC 27002:2013 (14 seções, 114 controles) | ISO/IEC 27002:2022 (2022) |
| `iso27001_2013` | ISO/IEC 27001:2013 (Anexo A com 114 controles) | ISO/IEC 27001:2022 (2022) |
| `cnj_182` | Resolução CNJ 182/2013 (contratações de TI) | Resolução CNJ 468/2022 (2022) |
| `cnj_211` | Resolução CNJ 211/2015 (ENTIC-JUD) | Resolução CNJ 370/2021 (2021) |
| `cnj_91` | Resolução CNJ 91/2009 (MoReq-Jus) | Resolução CNJ 522/2023 e 574/2024 (2023) |
| `in_sgd_01_2019` | IN SGD/ME 1/2019 (contratações de TIC no Executivo) | IN SGD/ME 94/2022 (2022) |
| `owasp_2017` | OWASP Top 10 2017 (e 2013) | OWASP Top 10 2021 (2021) |
| `wcag_20` | WCAG 2.0 / eMAG 3.0 | WCAG 2.2 / eMAG 3.1 (2023) |

Palavras genéricas ("ITIL", "COBIT", "PMBOK", "ISO 27002") sem versão também casam, com a relevância decidida pelo ano da prova (CA-70); o falso positivo é aceito, porque o dono confirma caso a caso.

### 10.6 Banco
Migração **nova** (a de `20261123000000_question_bank.sql` não é editada; ver pergunta E1): `supabase/migrations/<timestamp>_outdated_questions_and_answer_key_status.sql`, aditiva.
```sql
-- Outdated questions (norm replaced) and answer key status per paper (SPEC-006, Amendment 1).
create type answer_key_status as enum ('preliminary', 'final');
alter table papers add column answer_key_status answer_key_status not null default 'final';
comment on column papers.answer_key_status is
  'preliminary = keys may still change after appeals; questions stay in practice with a warning (SPEC-006 § 10).';

alter table questions add column outdated_reason      text check (char_length(outdated_reason) between 1 and 500);
alter table questions add column outdated_replaced_by text check (char_length(outdated_replaced_by) between 1 and 200);
alter table questions add column outdated_at          timestamptz;
alter table questions add constraint questions_outdated_complete check (
  (outdated_reason is null and outdated_replaced_by is null and outdated_at is null) or
  (outdated_reason is not null and outdated_replaced_by is not null and outdated_at is not null)
);
comment on column questions.outdated_at is
  'Set by the owner when the norm the question relies on was replaced; independent from annulled (SPEC-006 § 10).';

-- create or replace function import_question_batch(...): same signature; also reads
-- p_paper ->> 'answer_key_status' and, per question, outdated_reason / outdated_replaced_by / outdated_at,
-- all optional (absent = default / null), so batches shaped as in § 5.3 keep working.

-- v_question_coverage: same columns plus "outdated" appended at the end (create or replace allows it).
-- v_topic_performance: same columns and types; the answers branch joins questions and skips outdated ones.
```
`v_topic_performance` passa a ter `join questions q on q.id = a.question_id ... and q.outdated_at is null` no ramo das respostas; o ramo dos resultados externos não muda. RLS: nenhuma tabela nova; `questions` e `papers` seguem `authenticated_*` (ADR-005), e a marca é global, como `reviewed_at` (§ 7). Índice: nenhum (a prática filtra no domínio; o volume é pequeno).

**Implantação:** aplicar depois da `20261123000000` e antes do merge do código que lê as colunas; aditiva (enum novo, colunas anuláveis ou com padrão, visões com as mesmas colunas e uma coluna acrescentada no fim de `v_question_coverage`, função com a mesma assinatura).

### 10.7 Interface
- **`/questions/papers/[paperId]`** (CA-67): `h1` "<Banca> · <Órgão> · <Ano>", linha com cargo e estado do gabarito; `Notice` informativo quando preliminar ("O gabarito desta prova é preliminar: pode mudar após os recursos"). Lista em `<ol>` com número, início do enunciado (até 160 caracteres) e `QuestionStatusBadges` (etiquetas com ícone e texto). Cada item tem "Marcar como desatualizada" ou "Desmarcar". O formulário (`OutdatedMarkForm`) abre sob a questão, com `Field` "Motivo" (`TextareaField`) e `Field` "Norma que substitui" (ex.: "ISO/IEC 27002:2022").
- **`/questions`**: a tabela "Provas importadas" ganha a coluna "Desatualizadas" e cada linha leva ao detalhe.
- **Correção da prática** (CA-65): faixa extra quando a prova tem gabarito preliminar. Questão desatualizada nunca aparece na prática.
- Sem componente novo de design system: etiquetas e avisos usam `Notice` e a etiqueta já usada no mapa (`gb-tag`); se o `especialista-frontend` precisar de variante nova, ela entra em `design/` antes do código.

### 10.8 Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Zod e validação (`answer_key_status`, `outdated`), `isPracticeEligible`, `buildCoverage`, `validateOutdatedMark` (data futura na virada de Brasília), `findOutdatedCandidates` (relevância pelo ano, acento e caixa), script com sistema de arquivos e saída injetados | CA-61, CA-63, CA-64, CA-70, CA-71 |
| Componente | `PaperDetailView`, `OutdatedMarkForm`, `QuestionStatusBadges`, faixa de preliminar em `AnswerFeedback` | CA-64, CA-65, CA-67 |
| Integração | Importar L2; marcar, desmarcar, inválido, inexistente; efeito em `v_topic_performance` | CA-62, CA-66, CA-68 |
| pgTAP | `question_status.test.sql`: enum, colunas, `check`, padrão, função com e sem os campos novos, visões (mesmas colunas; coluna nova no fim; resposta a desatualizada fora da taxa) | CA-62, CA-66, CA-69 |
| E2E | Jornada 10 ganha: abrir o detalhe da prova, marcar e desmarcar, a questão some e volta na prática; jornada 2 ganha a faixa de preliminar | CA-65, CA-67, CA-68 |

### 10.9 Mudanças propostas nos docs (aplicadas só após aprovação)
**Doc 04 — seção nova "Questões desatualizadas e gabarito preliminar"** (texto proposto):
> - Uma questão é **desatualizada** quando o gabarito oficial deixou de valer porque a norma ou a versão cobrada foi substituída. É uma marca do dono, com motivo, norma que substitui e data; não se confunde com **anulada** (ato da banca). As duas marcas são independentes.
> - Questão desatualizada fica **fora** da prática, dos simulados, da cobertura e da criação automática de cartões. Cartões já ligados a ela saem da fila de revisão enquanto a marca existir (ver pergunta E3). Ela continua visível no detalhe da prova, com o aviso e o motivo.
> - Respostas já gravadas a uma questão desatualizada são preservadas, mas não contam na taxa de acerto firme do domínio. Desmarcar a questão devolve tudo ao normal.
> - O **estado do gabarito** é da prova: preliminar ou definitivo. Questão de prova com gabarito preliminar entra na prática e no domínio, com o aviso "Gabarito preliminar" na correção. [Cartão automático: conforme a resposta da pergunta E2.]
> - A auditoria de candidatas a desatualizada é feita por script, que só sugere; o dono confirma caso a caso.

**Doc 04 — § Criação automática de cartões**: acrescentar a linha "Questão desatualizada ou anulada → nenhum cartão".
**Doc 04 — § Simulados**: acrescentar "Questões anuladas ou desatualizadas não entram no sorteio".
**Doc 03**: `papers.answer_key_status` (enum `answer_key_status`: `preliminary`, `final`; padrão `final`); `questions.outdated_reason`, `outdated_replaced_by`, `outdated_at` com o `check` `questions_outdated_complete`; `v_question_coverage` com a coluna `outdated`; `v_topic_performance` sem as respostas a questões desatualizadas; a função `import_question_batch` aceitando os campos novos; a migração nova na lista.
**Doc 08 (glossário)**: questão desatualizada → outdated question (`outdated_at`, `outdated_reason`, `outdated_replaced_by`); norma que substitui → replaced by; estado do gabarito → answer key status (`preliminary`, `final`); gabarito preliminar / definitivo → preliminary / final answer key; detalhe da prova → paper detail; auditoria de desatualizadas → outdated audit; candidata → outdated candidate; padrão de norma → outdated pattern.
**Doc 07**: casos obrigatórios "questão desatualizada fora da prática e da taxa firme; desmarcar devolve"; jornada 10 ampliada.

### 10.10 Riscos e alternativas descartadas
- **Status único (`valida`/`anulada`/`desatualizada`)**, como sugere o campo `status` do arquivo de prova: misturaria ato da banca com marca do dono e impediria as duas ao mesmo tempo; o pedido do dono separa explicitamente.
- **Apagar ou alterar as respostas antigas** de uma questão desatualizada: perde histórico; a visão ignora em vez de apagar.
- **Marca por usuário** (tabela pessoal de sobreposição, ADR-011): correta para multiusuário, mas a desatualização é fato sobre a questão, não preferência; fica global como `reviewed_at`, e um futuro multiusuário trata como papel de curador (ADR-005).
- **Script que já marca as questões**: o dono pediu confirmação caso a caso; a heurística por palavra-chave tem falso positivo (questão de 2015 sobre um conceito que não mudou).
- **Risco:** a lista de padrões nunca está completa; mitigação: a marcação manual no detalhe da prova (CA-68) e a sugestão do tutor de erros (SPEC-018).
- **Risco:** com o gabarito preliminar, o dono pode memorizar uma resposta que a banca vai mudar; mitigação: aviso na correção e a regra de cartões (E2); a troca para o definitivo regrava `answers.correct` (SPEC-016).

### 10.11 Perguntas em aberto da emenda

> **Respondidas pelo dono em 2026-11-30:** vale a recomendação em E1 a E5. Pela E2, questão de prova com gabarito preliminar não gera cartão enquanto for preliminar.
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| E1 | A migração `20261123000000_question_bank.sql` (não commitada; aplicação no remoto **não verificada**) pode ser editada para incluir as colunas novas, ou entra migração nova? | (a) editar, se `supabase migration list --linked` mostrar que não foi aplicada no remoto; (b) migração nova sempre | **(b)**, como o dono pediu: o doc 06 não abre exceção e (b) não depende de verificar o remoto; custo de um arquivo a mais. Se (a), o pgTAP de `question_bank.test.sql` absorve os critérios. | Não |
| E2 | Questões de prova com gabarito preliminar (`trt3-2022-analista-ti`) **geram cartão automático**? | (a) sim, como qualquer questão; (b) não enquanto preliminar; o módulo 3 cria os cartões pendentes quando a prova passar a definitiva (mesmo mecanismo da decisão n); (c) não importar provas com gabarito preliminar (mantém P2 j) | **(b)**: prática e domínio já valem (o preliminar raramente muda), mas cartão fixa a resposta por meses; com (b), nada se perde quando o definitivo chegar. | **Sim** (reverte P2 j) |
| E3 | "Cartões existentes ligados são suspensos": gravar `cards.suspended = true` ou excluí-los da fila por regra do domínio enquanto a questão estiver desatualizada? | (a) gravar `suspended` (precisa lembrar o motivo para reativar ao desmarcar; `cards` não tem coluna de motivo); (b) suspensão derivada: a fila do módulo 3 ignora cartões de questões desatualizadas | **(b)**: mesmo efeito para o dono, desmarcar reativa sozinho, sem coluna nova, e já funciona para multiusuário. Hoje não existe nenhum cartão (módulo 3 não implementado). | Não |
| E4 | Respostas antigas a questões desatualizadas saem da taxa de acerto firme (CA-66)? | (a) saem; (b) continuam contando | **(a)**: o `correct` gravado foi medido contra um gabarito que não vale mais. | Não |
| E5 | Qual data guardar na marca: a da marcação, a da norma nova, ou as duas? | (a) só a da marcação (`outdated_at`); (b) também o ano da norma substituta | **(a)**; o ano da norma vai no texto de `outdated_replaced_by`. | Não |

---

## 11. Emenda 2 — Banco somente leitura para a aplicação (2026-12-10)

### 11.1 Motivo
O [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) § A.2 (SPEC-007) torna `papers`, `questions` e `question_topics` somente leitura para a aplicação, e o [ADR-018](../adr/ADR-018-licenca-do-banco-de-questoes.md), aceito em 2026-12-03, descarta as questões inéditas por IA e põe a carga das provas na máquina do dono.

### 11.2 O que sai
| Item | Critérios que deixam de valer | Motivo |
|---|---|---|
| Questões inéditas (opção B): prompt, validação, importação e revisão | CA-23 a CA-27 e os trechos de inéditas dos demais | ADR-018 |
| Telas e ações de importação pela aplicação (gerar prompt, colar, prévia, confirmar, descartar) | A parte de tela e de ação de CA-13 a CA-22 | A sessão do usuário não grava nas tabelas de referência |
| Marcar e desmarcar desatualizada pela aplicação | CA-68 e o botão do CA-67 | Idem |

### 11.3 O que fica
- Domínio de validação do lote, `content_hash`, amostra de conferência e prompt de extração; `paperExtractionSchema`, `analyzeImportRequest` e `importQuestionBatch`, para o script local reaproveitar.
- Prática, correção, resultados externos, volume, cobertura, exportação e detalhe da prova (só leitura).
- `validateOutdatedMark` e `describeOutdatedMarkIssue`, os componentes `CopyButton` e `TextareaField`, os estilos dos passos de importação e o módulo `ai`, sem consumidor por ora: ficam para o script e para as specs de skills.
- A conversão de `marked_on` para meia-noite de Brasília e o mapeamento de `source` e `commentary_source`, hoje só na fábrica de testes, passam a ser obrigação da spec do script.
- O schema das migrações já aplicadas (`reviewed_at`, valores de enum, `import_question_batch`). A função continua existindo, mas `authenticated` não consegue mais gravar por ela.

### 11.4 O que falta especificar
O **script local de carga** (nome sugerido no ADR-018: `questions:load`), que também precisa cobrir a marca de desatualizada e a troca de gabarito preliminar por definitivo. Fica para uma spec própria, que revisa a SPEC-016 de extração e importação. **Sem ela aprovada, não há como carregar questões em produção.**

### 11.5 Histórico
| Data | Mudança |
|---|---|
| 2026-12-10 | Emenda aprovada pelo dono junto com a preparação do PR #11. |

---

## 12. Emenda 3 — Ajustes antes das telas (2026-12-11)

> **Status da emenda:** aprovada pelo dono em 2026-12-11, com o recorte de formatação da § 12.4. Onde o texto anterior disser o contrário, vale esta emenda.

### 12.1 Motivo
A revisão antes das telas achou três pontos: critérios que ainda citam o que a Emenda 2 retirou; enunciados carregados (SPEC-022) com código, tabelas e sublinhado, que o `pre-wrap` mostraria crus; e um filtro padrão que escondia 32 das 296 questões elegíveis do banco local.

### 12.2 Limpeza do que a Emenda 2 retirou
| Critério | Passa a valer |
|---|---|
| CA-14 | Não há botões de importar ou gerar, nem rota de importação, em nenhum modo de IA. Banco, cobertura, prática e exportação não dependem do modo. |
| CA-38 | Saídas do estado vazio: "Ampliar para outros órgãos" (só em assunto não `court_only`, na camada 1), "Todas as bancas", "Tirar o corte de ano" e "Lançar resultado externo". |
| CA-41 | A lista de lacunas não tem ações de importar ou gerar; a ordem e a regra da meta não mudam. |
| CA-42 | `/questions` mostra o total de questões elegíveis, o volume com o link "Lançar resultado externo", as provas carregadas (com link para o detalhe), a cobertura e "Exportar". Não há contagem de inéditas. Banco vazio: `EmptyState` "O banco ainda está vazio", com o texto "As provas são carregadas pelo script de carga" e sem botão. |
| CA-48 | Sem número fixo de tabelas: o teste de catálogo de `rls.test.sql` cobre todas. |
| CA-51 | O axe vale para `/questions`, prática, detalhe da prova e resultados externos. |
| CA-53 | Retirado: não há prompt para copiar na aplicação. |
| CA-67 | Somente leitura, sem os botões de marcar e desmarcar. |

**Jornada 2:** as questões são semeadas pela fábrica de testes. **Jornada 10:** banco vazio; banco semeado; cobertura e lacunas; detalhe da prova com anulada e desatualizada; exportação; lançar E1 a partir do detalhe do assunto, ver volume e domínio mudarem e excluir o lançamento; teclado, axe nos dois temas e 360 px. Saem os passos de importar, gerar, revisar e marcar.

### 12.3 Filtro padrão da prática (substitui CA-32 e a decisão d)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-32 | Com concurso-alvo e edital publicado, só a banca do concurso-alvo. Sem concurso-alvo ou sem edital publicado, **todas as bancas**, qualquer que seja a prioridade no assunto. Sempre camada 1 e sem ano. O usuário pode trocar banca, camada e ano. | unitário |

O sorteio (CA-31) não muda: no grupo da vez, as bancas com prioridade maior que 0 são sorteadas antes; as de prioridade 0 aparecem quando só elas restam no grupo.

### 12.4 Formatação do texto da questão
Vale para texto-base, enunciado e alternativas, na prática e no detalhe da prova (na lista do detalhe, o trecho inicial aparece sem formatação).

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-72 | São interpretados **apenas**: bloco de código entre linhas com três crases (monoespaçado, rola dentro do próprio bloco em 360 px); código entre crases simples; tabela no formato de barras com linha separadora (`<table>` com cabeçalho, rola dentro do bloco); e `__texto__` como **sublinhado** (`<u>`), nunca negrito, só quando os sublinhados não estão colados a letras ou números. Dentro de código nada é interpretado. | unitário |
| CA-73 | Todo o resto aparece literalmente, com as quebras de linha e os espaços preservados: `*`, `#`, `-`, recuo e `<tag>` não viram formatação nem somem. Marcação incompleta (crases sem fechamento, tabela sem separador) aparece como texto. Nenhum HTML do conteúdo é interpretado. | unitário · componente |

Um analisador puro no domínio devolve os blocos e trechos, e um componente os desenha, sem dependência nova. O `react-markdown` sanitizado continua só no comentário (CA-36). Um Markdown completo no enunciado foi descartado: no banco há linhas recuadas, linhas que começam com `#` ou `-` e sinais `<`, que o Markdown transformaria, e `__texto__` viraria negrito.

**CA-74** (integração): recarregar a prática com o mesmo filtro mostra a mesma questão até que uma resposta seja gravada, para que o erro do formulário sem JavaScript volte na questão respondida. O sorteio do CA-31 usa uma semente com usuário, assunto e o instante da última resposta no filtro.

### 12.5 Docs e ordem de entrega
O doc 04 (§ prática, "Filtro padrão") muda junto com o código de CA-32, no mesmo PR.

Entregas, um PR cada: (1) prática, correção, menu, links no detalhe do assunto e jornada 2; (2) resultados externos e volume; (3) banco, cobertura, detalhe da prova, exportação e jornada 10. O link "Lançar resultado externo" entra na entrega 2, junto com a tela. Até a entrega 3, `/questions` redireciona para a prática, para o item "Questões" não levar a uma página inexistente.

A parte de resultados externos da jornada 10 entra na entrega 2 em `journey-10-external-results.spec.ts`; a entrega 3 acrescenta `journey-10-question-bank.spec.ts` (ou junta os dois).

Com a entrega 3, o item "Questões" abre o banco (`/questions`), que ganha o botão "Praticar" (primário) para a prática, já que o menu deixa de levá-la direto.

### 12.6 Histórico
| Data | Mudança |
|---|---|
| 2026-12-11 | Emenda redigida a partir da revisão pedida pelo dono. |
| 2026-12-12 | Entrega 3: botão "Praticar" na página do banco; aviso informativo de gabarito preliminar no detalhe da prova; sem concurso ativo com peso a cobertura mostra um texto no lugar da tabela. O estado "banco vazio" da jornada 10 fica só no teste de componente: esvaziar o banco local compartilhado afetaria as outras specs. Spec concluída. |
