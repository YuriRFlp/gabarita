# SPEC-016 — Skill de extração, conferência e classificação dos arquivos de prova

**Status:** concluida · **Emenda 1 (§ 10):** aprovada em 2026-12-28 · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-28
**Módulo:** `.claude/skills/exam-extractor/` (nova), `tools/question-bank/` (scripts Python genéricos, movidos da pasta privada), `scripts/question-bank/` (guarda de conteúdo `bank:compare`) · **ADRs relacionados:** ADR-002, ADR-007, ADR-018, ADR-022, ADR-023, ADR-025, ADR-026 (todos aceitos); [ADR-028](../adr/ADR-028-extracao-de-provas-so-no-claude-code-validada-pelo-zod.md) (**aceito** em 2026-12-21)

> **Revisão de 2026-12-21.** A versão aprovada em 2026-11-30 previa a skill **e** a importação do arquivo pela aplicação. Desde então: a Emenda 2 da SPEC-006 tirou da aplicação toda escrita no banco de questões; a SPEC-007 tornou a referência só de leitura; a SPEC-022 entregou a carga por `npm run questions:load` (esquema 1.1 em Zod, `examPaperToBatch`, `planPaperLoad`, `bank:migrate-schema`, `papers.source_key`, `load_exam_paper`) e carregou 5 provas e 304 questões em produção; a SPEC-018 criou `ai/skills/` e `npm run skills:pack`; o histórico do repositório foi reescrito e o banco ficou na pasta ignorada (ADR-025). Conferida contra a `main` (até o PR #26) e contra a pasta `data/question-bank/` (só contagens, § 2.2), a versão aprovada tinha 17 critérios, dos quais 11 foram entregues pela SPEC-022 ou deixaram de valer. (Nota de 2026-12-22: o histórico prevalece sobre o que esta nota diz da revisão: o CA-13 saiu com a resposta Q2 = (b), entrou o CA-14, a spec foi aprovada e está em implementação, e a lista de critérios vale a da § 4.) Esta revisão reduz a spec ao que falta (skill, scripts Python no repositório público, guarda de conteúdo), reescreve os critérios (CA-1 a CA-13 substituem os antigos CA-1 a CA-17), abre as perguntas Q1 a Q8 e propõe o ADR-028. Por isso volta a `rascunho`. Divergências na § 8.3; mudanças na § 9.

> **Emenda 1 (aprovada em 2026-12-28, § 10):** na fidelidade, só a linha marcada com `[imagem]` fica como "não verificável pelo PDF"; todo o resto que não está no PDF, de qualquer tamanho, é "não encontrado" e impede a troca da fonte. Reescreve o CA-10 e o CA-14, acrescenta o CA-15 e prevalece sobre as linhas de 2026-12-22 do histórico.

## 1. Objetivo
Dar ao dono um jeito repetível, no Claude Code, de preparar os arquivos de prova que ainda não podem ser carregados: **conferir** a transcrição contra o PDF oficial (para trocar a fonte de agregador pela oficial, exigida pelo ADR-018) e **classificar** as questões por assunto, sem mudar o texto. Hoje 5 das 11 provas estão paradas por falta de fonte oficial, e são as mesmas 5 que não têm classificação, incluindo a `trt3-2022` do concurso-alvo. A carga continua sendo a da SPEC-022; esta spec só prepara o arquivo e o deixa passando no `questions:load -- --check`.

## 2. Regras de origem
| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| Arquivo de prova como área de preparação; Zod como fonte do formato 1.1 | ADR-023 itens 1 e 2; SPEC-022 § 5.2 | A skill só edita arquivos `papers/<id>.json` da pasta do banco; o formato é o `examPaperFileSchema`, sem mudança. |
| Carga só pelo dono, por script, sem `ai_requests`; a aplicação não grava referência | ADR-026; ADR-014 § A.2; SPEC-006 Emenda 2 | A skill não carrega nada: termina no `--check` e aponta o runbook. |
| Só provas oficiais, com link `https` do domínio da banca ou do órgão; nada de agregador | ADR-018 (opção A); SPEC-022 Q1 e CA-5 (`OFFICIAL_SOURCE_HOSTS`) | O modo conferir só grava em `sources` uma URL cujo domínio passa no `OFFICIAL_SOURCE_HOSTS`, depois de a fidelidade contra aquele PDF dar zero trechos faltando. |
| Toda questão com 1 a 3 assuntos da taxonomia, inclusive as gerais e as com figura; `needs_manual_check` bloqueia; confiança `low` vira aviso | SPEC-022 CA-7; runbook `docs/operacao/carga-do-banco-de-questoes.md` § 2 | Regras do modo classificar; a guarda é o `--check`. |
| Correção de texto de questão já carregada fica fora | SPEC-006 decisão p; ADR-023 Consequências | A skill não edita texto em nenhum modo e não edita prova já carregada (atualização é a fase 2 da SPEC-022, Q4). |
| Desatualizada: a skill só sugere; quem marca é o dono, no arquivo, antes da carga | SPEC-006 § 10 e Emenda 2; runbook § 2 | A skill usa `bank:audit-outdated` e lista candidatas no relatório, sem preencher `outdated`. |
| Assuntos gerais e questões com figura não entram na prática | SPEC-006 decisão o; SPEC-022 § 2 | Mesmo assim são classificadas (assunto geral), porque o `--check` exige. |
| Skill da extração no Claude Code, versionada em `.claude/skills/exam-extractor/`; exemplo fictício testado contra o esquema | ADR-022 itens 5 e 6 | CA-7 e CA-8. O item 3 (registro em `ai_requests`) deixa de valer pelo ADR-028 (Q6). |
| Conteúdo de prova fora do repositório público; scripts genéricos em `tools/question-bank/` com o banco por argumento | ADR-025 itens 2, 3 e 5 | CA-4 a CA-6. Fixtures e exemplos só fictícios. |
| Código, comentários e identificadores em inglês; textos para o usuário em português | ADR-007 | Os comentários e docstrings dos scripts Python, hoje em português, são traduzidos ao mover; as mensagens do terminal continuam em português. |
| Testes de script com dependências injetadas; Python testado pelo Vitest com `python3 -I` | doc 07 § Comandos; `scripts/generate-seed.test.ts` | CA-3 a CA-6. |

### 2.1 O que a versão aprovada previa e onde está
| Item da versão de 2026-11-30 | Situação em 2026-12-21 |
|---|---|
| `examPaperFileSchema` 1.1 (CA-1) | **Entregue** pela SPEC-022 (`src/modules/questions/actions/exam-paper-file-schema.ts`). |
| JSON Schema gerado do Zod para o `flatten.py`, `npm run bank:schema` (CA-2) | **Não feito.** O esquema do banco é o de 1.0, escrito à mão; o `flatten.py` recusaria os arquivos 1.1. Proposta: retirar (Q1, ADR-028). |
| `bank:migrate-schema` 1.0 → 1.1 (CA-3) | **Entregue** pela SPEC-022; os 11 arquivos já estão em 1.1. |
| `bank:validate` (CA-4) | **Substituído** por `questions:load -- --check` (SPEC-022 CA-12). |
| Exemplo da skill testado contra o esquema (CA-5) | **Falta** (CA-8 desta revisão). |
| `examPaperToBatch`, texto-base com comando, `position – specialty`, confiança baixa como aviso (CA-6 a CA-8; Q4, Q5, Q6) | **Entregues** pela SPEC-022 (CA-3, CA-4, CA-7). |
| Importação pela tela `/questions/import`, `ai_requests` da importação (CA-9 a CA-11) | **Deixou de valer** (SPEC-006 Emenda 2; SPEC-022 substitui; ADR-026). |
| Atualização por reimportação e `apply_paper_update` (CA-12 a CA-15) | **Deixou de valer** na aplicação; passou à fase 2 da SPEC-022, ainda sem spec (Q4). |
| `papers.source_key` e migração (§ 5.3) | **Entregue** pela SPEC-022 (`20261211000000_paper_source_key_and_load_function.sql`). |
| Skill `exam-extractor`, modos extrair (emenda futura) e classificar, relatório (CA-16, CA-17) | **Falta** (CA-7 a CA-12 desta revisão). |
| Scripts Python em `tools/question-bank/` (Q8) | **Falta**: continuam só na pasta privada (`data/question-bank/tools/scripts/`); não existe `tools/` no repositório (CA-4 a CA-6). |
| Etapa 0: banco fora do Git e histórico reescrito (ADR-025) | **Feita**: `data/question-bank/` está no `.gitignore` e `git log --all -- data/question-bank` não devolve nenhum commit. |
| Discursiva do arquivo para `essay_prompts` (Q7) | Continua com a SPEC-017 (Q5 de lá: emenda depois desta spec). Sem mudança aqui. |

### 2.2 Estado do banco local em 2026-12-21
Lido com scripts descartáveis em Node e Python que contam campos dos JSON de `data/question-bank/papers/` e dos configs, sem imprimir texto de questão; o número de questões carregadas vem do histórico da SPEC-022 (conferido pelo dono no SQL Editor em 2026-12-11), porque esta revisão não consultou nenhum banco.

| Prova (`id`) | Esquema | Questões | Com `topics` | Carregada | O que impede a carga |
|---|---|---|---|---|---|
| `stj-2024-analista-sistemas` | 1.1 | 120 | 120 | sim, 71 | — |
| `stj-2024-analista-suporte-ti` | 1.1 | 120 (50 `duplicate_of`) | 120 | sim, 59 | — |
| `tjmg-2022-analista-ti` | 1.1 | 60 | 60 | sim, 26 (2 desatualizadas) | — |
| `trf6-2024-analista-sistemas` | 1.1 | 120 | 120 | sim, 78 | — |
| `tse-2024-analista-ti` | 1.1 | 120 | 120 | sim, 70 | — |
| `trt3-2022-analista-ti` | 1.1 | 60 | 0 | não | caderno de agregador; gabarito preliminar (link do TRT-3); sem classificação |
| `trt4-2015-analista-ti` | 1.1 | 60 | 0 | não | caderno de agregador; gabarito sem URL; sem classificação; as 4 candidatas a desatualizada de relevância alta do banco estão nela |
| `trt4-2022-analista-ti` | 1.1 | 60 | 0 | não | caderno sem URL (gabarito e recursos no site da FCC); sem classificação |
| `trt4-2022-tecnico-ti` | 1.1 | 60 | 0 | não | idem |
| `tst-2023-tecnico-programacao` | 1.1 | 60 | 0 | não | nenhuma fonte com URL; sem classificação |
| `trt4-2022-tecnico-administrativa` | 1.1 | 60 | 0 | não | fora: cargo não é de TI (Q3 de 2026-11-30); ver Q7 |
| **Total** | | **900** (850 distintas) | **540** | **5 provas, 304** | |

- **O número 900 da versão aprovada confere**: 11 arquivos, 900 questões, 850 distintas.
- **Sem classificação: 360 questões** (300 nas 5 provas de TI paradas e 60 na técnico-administrativa). O campo antigo `topic_ids` está vazio nas 900; a classificação real está em `topics` (1.1). Das questões de TI das 5 provas paradas, a estimativa da SPEC-022 é 150, 7 delas com figura (puladas na carga).
- **Conferência das 304:** nos 5 arquivos classificados há 316 questões que não são de assunto geral nem dependem de figura; a diferença de 12 está toda na `stj-2024-analista-suporte-ti` (71 → 59), compatível com itens de mesmo `content_hash` que a carga pôs em "já no banco". Nas provas carregadas, 14 questões têm algum assunto com confiança `low`.
- **Gerados pelo `flatten.py`:** `schema/exam_paper.schema.json` (constante `"1.0"`, sem `topics`, `agency_kind` e `needs_manual_check`), `index.json` (1.0), `questions.jsonl` e `stimuli.jsonl`, todos de 2026-11-18, anteriores à migração para 1.1. Nenhum código os lê.
- **Scripts Python** (`data/question-bank/tools/scripts/`, 12 arquivos, 1.333 linhas): `layout.py`, `cols.py` e `mono_block.py` (extração do PDF, com `pdfplumber`); `parse_mc.py`, `parse_cebraspe.py`, `build_mc.py`, `build_cebraspe.py`, `review_cebraspe.py`, `keys.py`, `textutil.py` (montagem da prova a partir do texto, só biblioteca padrão; `build_mc.py` chama `pdftoppm` para as figuras); `check_fidelity.py` (procura cada trecho de enunciado, alternativa e texto-base no texto do PDF, com `pdftotext`); `flatten.py` (valida com `jsonschema` e gera os arquivos acima). Recebem caminhos posicionais; não conhecem `--bank`; não há caminho de prova nem texto de prova no código (só expressões regulares genéricas). Comentários e docstrings em português. Os builders gravam o esquema 1.0.
- **Configs** (`tools/config/<id>.json`, 11, mais 6 em `parser/`): têm caminhos absolutos de outro ambiente (`/home/claude/provas/txt/…`, `/home/claude/bank/work/…`, `/home/claude/bank/sources/…`, de 3 a 11 por arquivo). **Os PDFs e os textos intermediários não estão na pasta do banco**: refazer a extração de qualquer das 11 provas exige baixar de novo os PDFs. Os configs têm correções manuais com texto de prova e ficam na pasta privada.

## 3. Escopo
**Dentro:**
- **Skill `exam-extractor`** em `.claude/skills/exam-extractor/` (`SKILL.md` em português, frontmatter `name`, `description`, `version`; `examples/paper.example.json` fictício; `reference/report-template.md`), com dois modos (Q2):
  - **conferir**: entrada = `id` de uma prova não carregada e o PDF oficial do caderno (e, se houver, do gabarito) em `<banco>/sources/<id>/`, com a URL de onde veio (Q3). Roda `check_fidelity.py`; com zero trechos faltando e domínio oficial, troca a URL do caderno em `sources`; com trechos faltando, preenche `needs_manual_check` das questões afetadas (o que bloqueia a carga) e não troca a fonte. Com o gabarito oficial, confere `answer`, `status` e `answer_key.status` e ajusta só esses campos, registrando `answer_changed_from` quando o gabarito mudar.
  - **classificar**: entrada = `id`; preenche `topics` de todas as questões (gerais inclusive) só com ids e subtópicos de `data/seed/court_it_taxonomy_v0.3.json`, com a confiança de cada um; não toca em texto.
  - Em todos: copia o arquivo para `<banco>/work/<id>/<id>.before.json` antes de editar, roda `bank:compare` e `questions:load -- --bank <banco> --paper <id> --check` no fim, acrescenta a linha de rastro em `notes` (Q6) e termina com o **relatório** (§ 5.4). Recusa editar prova que o `--check` mostra como já carregada.
- **Guarda de conteúdo `npm run bank:compare`**: compara o arquivo antes e depois da skill e falha se mudou algum campo fora da lista fechada do modo, sem imprimir valores.
- **Scripts Python em `tools/question-bank/`** (ADR-025 item 3): os 11 scripts genéricos (sem o `flatten.py`, conforme Q1), com `--bank <pasta>` obrigatório, todo caminho relativo à pasta do banco, recusa de pasta versionada e de caminho absoluto, comentários em inglês; `bank_paths.py` (novo) com essas guardas; `requirements.txt` com versões fixas.
- **Runbook**: `docs/operacao/carga-do-banco-de-questoes.md` ganha "Preparar a prova com a skill" e "Arrumar a pasta do banco" (layout `config/`, `sources/`, `work/`; apagar os gerados do `flatten.py` e a cópia antiga de `tools/`, conforme Q1).

**Fora:**
- Modo **extrair** (prova nova, a partir dos PDFs): emenda própria, quando houver prova escolhida (Q2).
- **Carregar** as provas (SPEC-022; operação do dono pelo runbook, depois desta spec).
- **Atualizar prova já carregada** e recorrigir respostas (fase 2 da SPEC-022; Q4).
- Achar os PDFs oficiais que faltam e decidir a ordem das provas (operação do dono; Q3 define como a skill ajuda).
- Importar a discursiva (`essay`) para `essay_prompts` (SPEC-017, Q5 de lá). A skill mantém `essay` no arquivo como está.
- Corrigir texto de questão: se a fidelidade apontar diferença, quem corrige é o dono, à mão, e a questão fica com `needs_manual_check` até isso.
- Retirar `import_question_batch` e o código de importação sem consumidor (Q8).
- Testes automáticos dos scripts que dependem de `pdfplumber` ou do `poppler-utils` (não estão no CI; ensaio manual).
- Rodar qualquer parte disso na aplicação, na Vercel ou no CI com o banco real.

## 4. Critérios de aceite
Fixtures fictícias (ADR-025): as provas **P1** (`trt-99-2024-analista-ti`) e **P2** (`trf-99-2024-analista-ti`) de `tests/fixtures/question-bank/papers/`, já usadas pela SPEC-022, e um config fictício `tests/fixtures/question-bank/config/trt-99-2024-analista-ti.json`. Nenhum teste lê a pasta real do banco. Os critérios marcados com "(Q*n*)" seguem a resposta da pergunta (§ 8.2).

### 4.1 Guarda de conteúdo (`bank:compare`)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `comparePaperContent(before, after, 'classify')`: com P1 e uma cópia que só muda `questions[*].topics`, `questions[*].needs_manual_check` e acrescenta uma linha a `notes` → `ok` com a lista dos caminhos mudados; mudança em qualquer outro campo (ex.: `questions[4].statement`, `questions[2].options[1].text`, `questions[0].answer`, `stimuli[0].text`, `sources`), questão a mais ou a menos, ordem trocada, ou linha de `notes` apagada ou alterada → `forbidden` com os caminhos. A saída nunca contém valores (o teste procura cada texto de P1 nela). Emenda de 2026-12-21: `needs_manual_check` só pode ser preenchido (nulo → texto) ou acrescido (o texto novo começa pelo antigo); apagar ou reescrever → `forbidden`. E sem uma linha nova em `notes` no formato `exam-extractor <versão> · <classificar\|conferir> · <AAAA-MM-DD>`, com o modo da comparação → `forbidden`. | unitário |
| CA-2 | Modo `'verify'`: aceita mudanças em `sources`, `answer_key`, `questions[*].answer`, `questions[*].answer_changed_from`, `questions[*].status`, `questions[*].status_note`, `questions[*].needs_manual_check` e linha nova em `notes`; recusa `topics` e qualquer campo de texto (`statement`, `options`, `command`, `stimuli`). | unitário |
| CA-3 | `npm run bank:compare -- --bank <pasta> --paper <id> --before <arquivo> --mode classify\|verify`: sem algum argumento, ou com modo desconhecido → uso e saída 1; pasta do banco versionada no Git → recusa (mesma guarda de `bank-path.ts`); `--paper` inexistente → lista os ids disponíveis; arquivo que não é JSON → mensagem com o nome do arquivo; termina com 0 e "Só mudaram campos permitidos: N" ou 1 e a lista de caminhos proibidos. | unitário (dependências injetadas) |

### 4.2 Scripts Python (`tools/question-bank/`)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-4 | Todo `.py` de `tools/question-bank/` compila com `python3 -I -m py_compile`; nenhum contém caminho absoluto literal (`/home/`, `/mnt/`, `/tmp/`, `C:\`); não existe `flatten.py` (Q1); `requirements.txt` fixa versão exata de cada pacote. | unitário (Vitest + `python3`) |
| CA-5 | `bank_paths.resolve_in_bank(bank, value, field)` devolve o caminho dentro do banco para valor relativo; valor absoluto → erro "Caminho absoluto em `<field>`: use um caminho relativo à pasta do banco"; valor que sai da pasta (`../x`) → erro "`<field>` aponta para fora da pasta do banco". `bank_paths.ensure_private_bank(bank)`: pasta fora do repositório ou ignorada pelo Git → aceita; pasta versionada (ex.: `docs/`) → erro "A pasta do banco não pode estar versionada no Git (ADR-025)". | unitário (Vitest + `python3`) |
| CA-6 | `parse_mc.py`, `build_mc.py` e `build_cebraspe.py` (só biblioteca padrão): sem `--bank` → uso e saída 2; `--bank` versionado, config com caminho absoluto (ex.: `/home/claude/…` no campo `layout`) ou saída fora do banco → mensagem do CA-5, saída 2 e nenhum arquivo criado (o teste confere a pasta temporária antes e depois). | unitário (Vitest + `python3`, pasta temporária) |
| CA-14 | `check_fidelity.py` confere também o `command` das questões e o `title` dos textos-base: trecho desses campos, de qualquer tamanho (Emenda 1), que não está no PDF aparece entre os não encontrados. | unitário (Vitest + `python3`, `pdftotext` falso) |
| CA-15 | (Emenda 1) `check_fidelity.py` lista como "não verificáveis" só as linhas que começam por `[imagem]`, sempre e de qualquer tamanho; a isenção vale para a linha, não para a questão. Com `has_figure` ou "imagem" em `review`, enunciado, comando ou alternativa sem o marcador e fora do PDF aparece entre os não encontrados, inclusive com menos de 12 caracteres (ex.: `r ↔ s`) ou só de símbolos (ex.: `*`). | unitário (Vitest + `python3`, `pdftotext` falso) |

### 4.3 Skill
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-7 | `.claude/skills/exam-extractor/SKILL.md` passa em `parseFrontmatter` (de `scripts/pack-skills.ts`) com `name: exam-extractor` e `version` semver, e tem as seções `## Entradas`, `## Modos`, `## Regras`, `## Relatório` e `## Exemplo`; a seção Regras contém as regras de § 5.4 (conferidas na revisão de código; o teste só exige a seção). | unitário |
| CA-8 | `examples/paper.example.json` (fictício, órgão "TRT-99") passa em `parseExamPaperFile` e em `examPaperToBatch(…, loadContext())` sem problema; toda questão tem `topics`; a última linha de `notes` segue `exam-extractor <versão> · <modo> · <AAAA-MM-DD>` com a versão do frontmatter (Q6); nenhuma URL de `sources` fora de domínio fictício (`trt99.jus.br`). | unitário |

### 4.4 Ensaios com o banco real (checklist do PR, na máquina do dono)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-9 | **Classificar** uma das 5 provas paradas (sugestão: `tst-2023-tecnico-programacao`): todas as questões ganham 1 a 3 assuntos; `bank:compare --mode classify` sai com 0; `questions:load -- --paper <id> --check` não mostra `unclassified` nem assunto desconhecido (o bloqueio de fonte oficial pode continuar); o relatório lista as de confiança `low` no topo. | manual |
| CA-10 | **Conferir** uma prova com o PDF oficial obtido (Q3): sem trechos não encontrados (só as linhas marcadas com `[imagem]` aparecem à parte, como "não verificáveis": não impedem a troca e deixam as questões com `needs_manual_check`; Emenda 1), a URL do caderno passa a ser a oficial, `bank:compare --mode verify` sai com 0 e o `--check` não mostra mais `missing_official_source` nem `unofficial_source`. Com trechos faltando (provocado com um PDF de outra prova), as questões afetadas ficam com `needs_manual_check`, a fonte não muda e o `--check` bloqueia. | manual |
| CA-11 | Pedir à skill para classificar ou conferir uma prova já carregada (ex.: `tse-2024-analista-ti`): ela recusa pela lista das 5 provas carregadas em 2026-12-11 (o `--check` local não enxerga a produção), para antes de editar, explica que a mudança depende da fase 2 da SPEC-022, e o arquivo não muda (hash igual); para qualquer outra prova, pede confirmação ao dono antes de editar. | manual |
| CA-12 | O relatório das execuções dos CA-9 e CA-10 tem as 9 partes de § 5.4, em português, e nenhum arquivo foi escrito fora da pasta do banco (`git status` limpo depois da execução). | manual |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| skill | `.claude/skills/exam-extractor/SKILL.md`, `examples/paper.example.json`, `reference/report-template.md` | Criar | Instruções por modo, regras, exemplo fictício, modelo do relatório (CA-7, CA-8, CA-9 a CA-12) |
| scripts | `scripts/question-bank/compare.ts` (+ `compare.test.ts`) | Criar | `comparePaperContent` (pura) e `compareBankPaper` (argumentos, guardas, saída) (CA-1 a CA-3) |
| scripts | `scripts/question-bank/bank-path.ts` | Sem mudança | Reaproveitado pelo `compare.ts` |
| tools | `tools/question-bank/{layout,cols,mono_block,parse_mc,parse_cebraspe,build_mc,build_cebraspe,review_cebraspe,keys,textutil,check_fidelity}.py` | Mover da pasta privada e alterar | `--bank` obrigatório (via `bank_paths`), caminhos relativos ao banco, comentários e docstrings em inglês, mensagens em português; sem mudança no algoritmo nem na saída (esquema 1.0, convertido depois pelo `bank:migrate-schema`) |
| tools | `tools/question-bank/bank_paths.py` | Criar | `parse_bank_args`, `ensure_private_bank`, `resolve_in_bank` (CA-5, CA-6) |
| tools | `tools/question-bank/requirements.txt`, `tools/question-bank/README.md` | Criar | Dependências com versão fixa (`pdfplumber`); README em português: pré-requisitos (`poppler-utils`), layout da pasta do banco, ordem dos scripts |
| testes | `tests/tools/question-bank-tools.test.ts`; `tests/skills/exam-extractor.test.ts`; `tests/fixtures/question-bank/config/trt-99-2024-analista-ti.json` | Criar | CA-4 a CA-8 |
| config | `vitest.config.ts` | Alterar | Incluir `tests/tools/**/*.test.ts` no projeto `unit` |
| raiz | `package.json` | Alterar | `bank:compare` |
| docs | `docs/operacao/carga-do-banco-de-questoes.md`; docs 02, 07, 08; `CHANGELOG.md` | Alterar | § 5.5 |

Nenhum arquivo em `src/` muda: o formato, a conversão e a validação são os da SPEC-022.

### 5.2 Contratos
```ts
// scripts/question-bank/compare.ts
export type CompareMode = 'classify' | 'verify';
// Path patterns over the raw 1.1 JSON; [*] matches any index. `notes` only accepts appended lines.
export const ALLOWED_CHANGES: Readonly<Record<CompareMode, ReadonlyArray<string>>> = {
  classify: ['questions[*].topics', 'questions[*].needs_manual_check', 'notes[+]'],
  verify: ['sources', 'answer_key', 'questions[*].answer', 'questions[*].answer_changed_from',
           'questions[*].status', 'questions[*].status_note', 'questions[*].needs_manual_check', 'notes[+]'],
};
export type CompareResult =
  | { ok: true; changed: ReadonlyArray<string> }        // concrete paths, e.g. 'questions[4].topics'
  | { ok: false; forbidden: ReadonlyArray<string> };    // never values, only paths
export function comparePaperContent(before: unknown, after: unknown, mode: CompareMode): CompareResult;

export async function compareBankPaper(deps: {
  args: readonly string[]; repoRoot: string;
  isVersioned: (path: string) => Promise<boolean>;
  listPapers: (bank: string) => Promise<ReadonlyArray<string>>;
  readFile: (path: string) => Promise<string>;
  log: (line: string) => void;
}): Promise<0 | 1>;
```

```python
# tools/question-bank/bank_paths.py (standard library only)
class BankPathError(Exception): ...

def parse_bank_args(parser: argparse.ArgumentParser, argv: list[str] | None = None) -> tuple[Path, argparse.Namespace]:
    """Adds the required --bank option, parses, and calls ensure_private_bank; exits 2 on BankPathError."""

def ensure_private_bank(bank: Path, repo_root: Path = REPO_ROOT) -> None:
    """Raises BankPathError when bank is inside the repository and not ignored by Git (git check-ignore)."""

def resolve_in_bank(bank: Path, value: str, field: str) -> Path:
    """Resolves a bank-relative path; raises BankPathError for absolute paths or paths escaping the bank."""
```

Linha de comando uniforme dos scripts movidos: `python3 -I tools/question-bank/<script>.py --bank <pasta> <argumentos de hoje, agora relativos à pasta>`. Layout da pasta do banco depois do runbook:
```
<banco>/papers/<id>.json        arquivos de prova (fonte para a carga)
<banco>/config/<id>.json        configs de extração (antes em tools/config/), caminhos relativos
<banco>/config/parser/*.json
<banco>/sources/<id>/*.pdf      PDFs oficiais (caderno, gabaritos, recursos)
<banco>/work/<id>/              intermediários e a cópia <id>.before.json; descartáveis
<banco>/assets/                 figuras
<banco>/reports/                relatórios (auditoria de desatualizadas)
```

### 5.3 Banco
Nenhuma mudança: sem migração, sem RLS, sem função. A skill não conecta em banco nenhum, a não ser pelo `questions:load -- --check` no Supabase local (transação só de leitura, SPEC-022 CA-12). A skill nunca roda `--remote` nem a carga sem `--check`.

### 5.4 Interface (skill e terminal)
- **Regras da skill** (seção `## Regras`): nunca inventar gabarito nem texto; o que não leu ou não conferiu vai para `needs_manual_check`; nunca editar `statement`, `options`, `command`, `stimuli` nem a ordem das questões; classificar só com ids e subtópicos da taxonomia, incluindo o assunto geral das questões gerais e das com figura; nunca preencher `outdated` (só sugerir); nunca editar prova já carregada; trocar a fonte só por domínio oficial e com fidelidade sem faltas; escrever só dentro de `--bank`, nunca no repositório; nunca rodar `--remote` nem a carga.
- **Relatório final** (em português, no terminal do Claude Code): (1) prova, modo, caminho do arquivo e versão da skill; (2) gabarito: preliminar ou definitivo, data, fonte; (3) anuladas (números e justificativa); (4) gabaritos alterados (número: antes → depois); (5) candidatas a desatualizada (número, padrão, relevância), sem marcar; (6) classificação por questão, com as de confiança `low` no topo; (7) "Conferir manualmente": `needs_manual_check`, trechos não encontrados pela fidelidade, reconstruções manuais; (8) resultado de `bank:compare` e do `--check`; (9) próximo passo do runbook (a carga é do dono).
- **`bank:compare`**: saída com marcadores em texto ("Permitido", "Proibido"), só caminhos.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 02 § Modos de IA:** depois da linha das skills em `ai/skills/`, "A extração de provas é a exceção: skill do Claude Code em `.claude/skills/exam-extractor/`, que só prepara arquivos na pasta privada do banco; a carga é pelo script do dono (ADR-026, ADR-028)."
- **Doc 07 § Comandos:** `npm run bank:compare` (não roda no CI com o banco real; o teste unitário roda) e `python3 -I tools/question-bank/<script>.py --bank <pasta>` (fora do CI, exceto os testes de CA-4 a CA-6).
- **Doc 08:** skill de extração → `exam-extractor`; conferir manualmente → `needs_manual_check`; confiança da classificação → classification confidence (`topics[].confidence`: `high`, `medium`, `low`), com a nota de que é diferente da confiança da resposta (`guess`, `doubt`, `certain`); guarda de conteúdo → content guard (`bank:compare`).
- **Runbook de carga:** § 2 aponta para a skill; seção nova "Arrumar a pasta do banco" (mover `tools/config` para `config`, apagar `tools/`, `schema/`, `questions.jsonl`, `stimuli.jsonl` e `index.json`; atualizar o `README.md` privado do banco, que ainda manda importar o `questions.jsonl`).
- **ADR-022 e ADR-023:** nota "substituído em parte pelo ADR-028" no cabeçalho, se o ADR-028 for aceito.
- **SPEC-022 § 2.1:** a linha da SPEC-016 passa a citar esta revisão.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `comparePaperContent` e `compareBankPaper`; scripts Python pelo Vitest com `python3 -I` (compilação, guardas de caminho e de pasta versionada, saída 2 sem escrita); frontmatter, seções e exemplo da skill contra o esquema e a conversão | CA-1 a CA-8 e CA-14 |
| Integração | Nenhum: não há código novo que fale com o banco; o `--check` é o da SPEC-022, já coberto | — |
| pgTAP | Nenhum | — |
| E2E | Nenhum: não há tela | — |
| Manual | Ensaios com o banco real, registrados no PR com as contagens (sem texto de questão) | CA-9 a CA-12 |

### 6.1 Ordem de implementação
1. `bank:compare` com testes (sem dependência do resto).
2. Scripts Python em `tools/question-bank/` com `bank_paths.py` e testes; o dono confere que a cópia pública roda igual à privada numa prova (CA-6 e ensaio).
3. Skill, exemplo e teste.
4. Runbook e docs; o dono arruma a pasta do banco.
5. Ensaios CA-9 a CA-12. A carga das provas preparadas segue depois, pelo runbook da SPEC-022.

## 7. Riscos e alternativas descartadas
- **A IA mudar texto de questão ao editar o JSON.** Questão carregada não se corrige (SPEC-006, p). Guarda: cópia antes, `bank:compare` com lista fechada por modo, e a regra na skill. É por isso que a guarda é código e não só instrução.
- **Classificação errada.** Confiança por assunto, lista de `low` no relatório e no `--check`, e o dono confere antes de carregar. Depois da carga, reclassificar depende da fase 2 (Q4).
- **Fidelidade com falso positivo** (o `check_fidelity.py` procura o trecho em qualquer lugar do PDF e normaliza ênfase, hífen e aspas): letra de alternativa trocada ou número curto pode passar, porque um trecho curto costuma existir em outro ponto do caderno. Mitigação: o modo conferir também compara o gabarito oficial, e o relatório pede ao dono a conferência visual das questões com tabela, código ou figura.
- **PDFs fora da pasta.** Os PDFs das 11 provas não estão no banco local; sem eles não há como conferir nem reextrair. O layout `sources/<id>/` passa a guardá-los, só na pasta privada (o aviso dos cadernos proíbe divulgar, não guardar).
- **Perda da pasta do banco** (sem Git, ADR-025): a skill escreve só lá; o runbook lembra a cópia de segurança antes de arrumar a pasta.
- **Dependências Python** só na máquina do dono; o CI testa só a parte que usa a biblioteca padrão.
- **Descartadas:** a skill gerar o JSON direto por leitura do PDF, sem os scripts (perde a conferência de fidelidade e as correções por config); classificar por script sem IA (não há regra determinística de assunto); guardar o banco num repositório privado (ADR-025).

## 8. Perguntas em aberto

### 8.1 Respondidas pelo dono em 2026-11-30 (versão aprovada)
| # | Pergunta | Resposta | Situação nesta revisão |
|---|---|---|---|
| Q1 | Fontes não oficiais | (a) + (c) com aviso | **Substituída** pela Q1 da SPEC-022 (ADR-018): só fonte oficial. É o que o modo conferir resolve. |
| Q2 | Onde fica o banco | Pasta local ignorada | **Cumprida**: pasta no `.gitignore`, histórico reescrito. |
| Q3 | `trt4-2022-tecnico-administrativa` | Não importar | Mantida; o que fazer com o arquivo vai para Q7. |
| Q4 | `command` no texto-base | Juntar | **Entregue** pela SPEC-022 (CA-4). |
| Q5 | `position – specialty` | Sim | **Entregue** pela SPEC-022 (CA-3). |
| Q6 | Confiança baixa | Aviso | **Entregue** pela SPEC-022 (CA-7). |
| Q7 | Discursiva para `essay_prompts` | SPEC-017 | Mantida (SPEC-017, Q5 de lá). |
| Q8 | Scripts em `tools/question-bank/` | Sim | Mantida; é parte desta revisão (CA-4 a CA-6). |

### 8.2 Novas
Respondidas pelo dono em 2026-12-21: **aceitas as recomendações** de Q1 a Q8. Em Q2 vale (b), sem prova nova escolhida.

| # | Pergunta | Opções | Recomendação e consequência | Bloqueia? |
|---|---|---|---|---|
| Q1 | O que fazer com o `flatten.py`, o JSON Schema e os arquivos gerados (`questions.jsonl`, `stimuli.jsonl`, `index.json`)? O ADR-023 manda gerar o JSON Schema do Zod para o `flatten.py`; hoje o esquema é o de 1.0 e recusaria os 11 arquivos. | (a) **Retirar** os quatro e validar só pelo Zod, via `questions:load --check` (ADR-028). (b) **Seguir o ADR-023**: `npm run bank:schema` gera o JSON Schema com `z.toJSONSchema` e o `flatten.py` volta a validar e gerar. (c) Manter o `flatten.py` só para gerar os `.jsonl`, sem validar. | **(a)**: os gerados não têm consumidor desde a SPEC-022, e o `--check` já valida com regras que o JSON Schema não expressa (assunto, fonte oficial, `needs_manual_check`). Consequência: aceitar o ADR-028, que substitui em parte o ADR-023 (item 2). (b) mantém dois validadores e a dependência `jsonschema`; (c) mantém saída que envelhece em silêncio. | **Sim** |
| Q2 | Quais modos a skill tem nesta entrega? | (a) **conferir, classificar e extrair**. (b) **conferir e classificar**; extrair numa emenda, quando houver prova nova escolhida. (c) Só classificar. | **(b)**, se não houver prova nova já escolhida para entrar agora: conferir e classificar são o que destrava as 5 provas paradas; extrair só tem uso com uma prova nova e um ensaio próprio (CA-13). Se o dono já tiver a prova nova, **(a)**. (c) não destrava nada, porque as 5 provas também estão bloqueadas pela fonte. | **Sim** |
| Q3 | De onde vêm os PDFs oficiais e os links das 5 provas paradas, e em que ordem? | (a) O dono acha e baixa os PDFs para `<banco>/sources/<id>/` e passa a URL; a skill só confere. (b) A skill procura na web **só nos domínios de `OFFICIAL_SOURCE_HOSTS`**, propõe a URL, o dono confirma e a skill baixa para `sources/<id>/`. | **(b)**, com (a) como alternativa quando a busca não achar: economiza o trabalho de busca sem abrir mão da confirmação do dono, e nunca aceita agregador. Ordem sugerida: `trt3-2022` (concurso-alvo; mesmo com gabarito preliminar, entra na prática com o aviso e sem cartão automático), depois as duas de TI do `trt4-2022` (gabarito já no site da FCC), `tst-2023` e `trt4-2015`. Se o caderno oficial de alguma não existir mais, ela fica fora (ADR-018). | Não (bloqueia os ensaios CA-10, não a spec) |
| Q4 | A atualização de prova já carregada (fase 2 da SPEC-022: estado do gabarito, gabarito e anulação por questão, desatualizada, recorreção das respostas de todos os usuários) entra nesta spec? | (a) **Não**: spec própria, aberta quando houver a primeira mudança real a aplicar. (b) Sim, aqui. | **(a)**: hoje não há mudança pendente nas 5 provas carregadas (todas com gabarito definitivo; as 2 desatualizadas da `tjmg-2022` entraram na carga; as 4 candidatas de relevância alta estão na `trt4-2015`, não carregada). A fase 2 mexe em banco (função só do dono), em respostas de todos os usuários e na suspensão derivada de cartões (SPEC-023), com risco e testes de outra natureza. Gatilhos que abrem essa spec: carregar a `trt3-2022` com gabarito preliminar e depois sair o definitivo; o trecho "copiar para o arquivo da prova" do tutor (SPEC-018 Q7) apontar desatualizada numa prova carregada; reclassificar alguma das 14 questões de confiança `low`. Consequência: a skill recusa editar prova carregada (CA-11). | Não |
| Q5 | Caminho do banco: o ADR-025 cita `--bank` **ou** a variável `GABARITA_QUESTION_BANK_DIR`; os scripts TypeScript só aceitam `--bank`. Qual vale? | (a) Só `--bank`, em TypeScript e Python (ADR-028). (b) Implementar a variável nos scripts TypeScript e Python. | **(a)**: o caminho é sempre o mesmo e está no runbook; um segundo jeito exigiria cobrir as guardas de pasta versionada duas vezes. | Não |
| Q6 | Como registrar qual versão da skill produziu o arquivo, se o registro em `ai_requests` do ADR-022 (itens 3 e 4) não existe mais na carga (ADR-026)? | (a) Linha em `notes`: `exam-extractor <versão> · <modo> · <AAAA-MM-DD>` (ADR-028). (b) Campo novo de proveniência no esquema (1.2) e migração. (c) Não registrar. | **(a)**: sem mudança de esquema; fica no arquivo, que é onde a dúvida aparece ("quem classificou isto?"). (b) custa migração para um dado sem consulta; (c) perde a rastreabilidade que o ADR-022 queria. | Não |
| Q7 | O arquivo `trt4-2022-tecnico-administrativa` (fora por decisão de 2026-11-30) continua em `papers/`, onde a carga e a auditoria o leem. | (a) Mover para `<banco>/excluded/`, que nenhum script lê. (b) Deixar e a skill o recusa por lista. | **(a)**: tira a prova de todos os resumos sem regra especial; é um passo do runbook. | Não |
| Q8 | Com esta spec fechada, o ADR-026 prevê retirar `import_question_batch`; e `paperExtractionSchema`, `analyzeImportRequest`, `importQuestionBatch` e `buildPaperExtractionPrompt` (SPEC-006 § 11.3, "para o script reaproveitar") não têm consumidor fora dos testes. Quando limpar? | (a) Spec curta própria (migração de contração + remoção do código), logo depois desta. (b) Nesta spec. (c) Não limpar. | **(a)**: mantém esta entrega sem migração e sem tocar na aplicação; a limpeza tem revisão de banco própria. O valor `paper_extraction` do enum `ai_request_type` fica (Postgres não remove valor de enum sem recriar o tipo). | Não |

### 8.3 Divergências entre documento e código
| # | Onde | Divergência | Encaminhamento |
|---|---|---|---|
| D-1 | Cabeçalho da versão aprovada | Dizia ADR-022, ADR-023 e ADR-025 "propostos"; os três estão **aceitos** desde 2026-11-30, e o ADR-026 também. | Corrigido. O único ADR proposto ligado a esta spec é o ADR-028 (aceito em 2026-12-21). |
| D-2 | ADR-023 item 2 e 1ª consequência × pasta do banco | O JSON Schema não é gerado; o `schema/exam_paper.schema.json` é o de 1.0 e o `flatten.py` recusaria os arquivos 1.1; `bank:schema` não existe. | Q1; ADR-028. |
| D-3 | ADR-025 item 3 × `scripts/question-bank/*.ts` | A variável `GABARITA_QUESTION_BANK_DIR` nunca foi implementada. | Q5; ADR-028. |
| D-4 | ADR-022 item 3 × ADR-026 item 5 | A A1 gravaria `ai_requests` na importação; a carga não grava, mas o ADR-026 não declara substituir o ADR-022 (já apontado na SPEC-018, D-7). | Q6; ADR-028 declara a substituição. |
| D-5 | ADR-025 item 3 × repositório | Os scripts Python continuam só na pasta privada; não existe `tools/` no repositório. | Escopo desta spec (CA-4 a CA-6). |
| D-6 | Doc 02 § Modos de IA × ADR-022 item 6 | O doc cita só `ai/skills/`; a A1 fica em `.claude/skills/` (e não pode ficar em `ai/skills/`, porque o `skills:pack` empacota toda pasta de lá). | § 5.5. |
| D-7 | `README.md` privado do banco × SPEC-022 | Diz "para importar, `questions.jsonl` é o caminho mais simples" e descreve `topic_ids` como a ligação com a taxonomia. | Runbook (§ 5.5); arquivo fora do repositório, editado pelo dono. |
| D-8 | Configs privados × ADR-025 item 3 | Caminhos absolutos de outro ambiente (`/home/claude/…`) e nenhum PDF ou intermediário na pasta. | Scripts recusam caminho absoluto (CA-6); layout `sources/` e `work/` (§ 5.2); risco em § 7. |
| D-9 | Scripts Python × ADR-007 | Comentários e docstrings em português. | Traduzidos ao entrar no repositório (o ADR-007 já decide; sem pergunta). |
| D-10 | Builders × formato 1.1 | `build_mc.py` e `build_cebraspe.py` gravam 1.0. | Sem mudança nos builders; a skill roda `bank:migrate-schema` depois (já idempotente). |
| D-11 | Doc 08 | "confiança" é a da resposta (`guess`, `doubt`, `certain`); o arquivo tem outra confiança (`topics[].confidence`). | § 5.5. |
| D-12 | SPEC-006 § 11.3 × código | Código de importação mantido "para o script local reaproveitar" e que o script da SPEC-022 não usou (só `toQuestionRows`). | Q8. |
| D-13 | SPEC-018 Q7 | O trecho para copiar ao arquivo da prova só tem efeito com a fase 2 da SPEC-022. | Q4. |
| D-14 | SPEC-017 Q5 | "Importar `essay` numa emenda depois da SPEC-016." | Sem mudança: a skill preserva `essay`; a emenda continua com a SPEC-017. |
| D-15 | Versão aprovada § 1 e § 7 | "900 questões… `topic_ids` vazio" e "450 questões técnicas" a classificar. | Números de 2026-12-21 em § 2.2: 540 classificadas em `topics`, 360 sem. |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-11 | Renumeração (era da linha de 2026-11-30); nota de relação com a SPEC-022: a importação e a atualização pela aplicação passam para a carga por script; a skill continua nesta spec. |
| 2026-12-21 | Revisão pelo `arquiteto` a pedido do dono, antes de qualquer código, depois das SPEC-006 (Emendas 2 e 3), 007, 018, 022 e 023; volta a `rascunho`. (1) Título e objetivo reduzidos ao que falta: skill `exam-extractor`, scripts Python em `tools/question-bank/`, guarda `bank:compare`. (2) § 2.1: o que foi entregue pela SPEC-022, o que deixou de valer (importação e atualização pela aplicação, `bank:validate`, `bank:schema`) e o que falta. (3) § 2.2: estado do banco local conferido (900 questões, 540 classificadas, 5 provas e 304 questões carregadas, 5 provas paradas por fonte e classificação). (4) Modo novo **conferir** (fonte oficial e gabarito), porque a fonte é o bloqueio real das provas paradas. (5) Skill recusa editar prova carregada; fase 2 fora (Q4). (6) CA-1 a CA-13 substituem os antigos CA-1 a CA-17; nenhuma migração, tela ou E2E. (7) Perguntas Q1 a Q8 e divergências D-1 a D-15. (8) ADR-028 proposto (substitui em parte os ADR-022, ADR-023 e ADR-025). |
| 2026-12-21 | Dono aceita as recomendações de Q1 a Q8: skill só com conferir e classificar (sai o CA-13; extrair fica para emenda), ADR-028 aceito. Status `aprovada`. |
| 2026-12-21 | Na implementação: como o `--check` local não enxerga o que está em produção, a skill também recusa pela lista das 5 provas carregadas em 2026-12-11 e pede confirmação ao dono para as demais (CA-11). Os scripts rodam a partir do Python 3.8. |
| 2026-12-21 | Emenda aprovada pelo dono depois da revisão do código: (1) a guarda só aceita preencher ou acrescentar `needs_manual_check`; (2) exige a linha nova da skill em `notes`; (3) `check_fidelity.py` confere `command` e `title` (CA-14). |
| 2026-12-22 | Na conferência real da `tst-2023-tecnico-programacao`, 9 trechos não foram achados no PDF (5 de opções em imagem e 4 de questões com figura ou fórmula transcrita de imagem). Como o `pdftotext` não os lê, o `check_fidelity.py` passa a listá-los à parte, como "não verificáveis pelo PDF"; eles não impedem a troca da fonte, mas as questões afetadas ficam com `needs_manual_check`. Muda o passo 3 e 4 do modo conferir da skill, a regra da troca de fonte e o CA-10. |
| 2026-12-22 | Fechamento a pedido do dono, com as revisões do `revisor-codigo` aprovadas (a segunda sem bloqueantes; o último commit, da exceção da fidelidade, sem nova revisão). Ensaios com o banco real: CA-9 e CA-10 (caso positivo) na `tst-2023-tecnico-programacao` (60 questões classificadas, fonte oficial da Cebraspe, `bank:compare` sem campo proibido, fidelidade com 0 trechos não encontrados e 9 não verificáveis, `needs_manual_check` nas questões 15, 17, 48 e 49); CA-10 (caso negativo): a fidelidade contra um PDF que não é o caderno (o gabarito) acusou 344 trechos não encontrados, e a regra da skill impede a troca da fonte, mas a skill não foi executada nesse caso; CA-11 executado por Claude numa sessão com a skill (`classificar tse-2024-analista-ti`): parou no passo 2 e o hash do arquivo ficou igual; CA-12: relatório de 9 partes entregue no terminal. Não feito: o passo 2 da § 6.1 (comparar os scripts públicos com os da pasta privada numa prova) ficou com o dono. |
| 2026-12-28 | **Emenda 1** (§ 10), aprovada pelo dono: a isenção da fidelidade passa da questão inteira para a linha marcada com `[imagem]`, e o limite de 12 caracteres sai. |

## 10. Emenda 1 — Isenção da fidelidade só por linha marcada (2026-12-28)
**Status:** aprovada em 2026-12-28

### 10.1 Problema
A revisão da exceção de 2026-12-22 achou dois furos:
1. A isenção valia para a questão inteira: com `has_figure` ou a palavra "imagem" em `review`, um enunciado diferente do caderno saía como "não verificável" e não impedia a troca da fonte.
2. Trechos com menos de 12 caracteres eram ignorados. Na `tst-2023-tecnico-programacao`, as cinco opções da questão 16 (fórmulas transcritas de imagem) não apareciam em nenhuma lista, e a questão ficou sem `needs_manual_check`.

### 10.2 Regra
- **Não verificável:** só a linha de texto que começa por `[imagem]`. É listada sempre, de qualquer tamanho. Não impede a troca da fonte; a questão ganha `needs_manual_check`.
- **Não encontrado:** qualquer outro trecho que não está no texto do PDF, de qualquer tamanho, inclusive alternativa só de símbolos (`*`). Impede a troca da fonte; a questão ganha `needs_manual_check`.
- Ficam de fora só linha vazia, cerca de código, separador de tabela e aspas soltas, que são marcação e não texto do caderno.
- `has_figure` e `review` deixam de influir na fidelidade.
- Só o dono escreve o marcador, porque ele faz parte do texto da questão e aparece para quem estuda. A skill nunca o acrescenta. Ele serve para a descrição de uma imagem, não para uma fórmula transcrita.
- **Fórmula transcrita de imagem** continua "não encontrada". Depois de conferir no caderno todos os trechos não encontrados, o dono resolve os `needs_manual_check` e troca a URL da fonte à mão.

### 10.3 Efeito medido
Na `tst-2023-tecnico-programacao`, com os dois cadernos oficiais: 9 trechos não encontrados (questões 15, 17, 48 e 49, e as cinco opções da 16) e 5 não verificáveis (as opções da 48). Nenhum trecho curto foi acusado por engano. A fonte dessa prova já é a oficial e não volta atrás; falta o `needs_manual_check` da questão 16, que fica com o dono. As outras provas não foram medidas, porque os PDFs não estão na pasta.

**Pendente:** o caso positivo do CA-10 foi ensaiado em 2026-12-22 pela regra antiga (0 não encontrados e 9 não verificáveis). Pela regra nova, a mesma prova teria a troca impedida. Falta repetir o ensaio com o PDF oficial de outra prova.

### 10.4 Critérios e arquivos
CA-10 e CA-14 reescritos e CA-15 novo (§ 4). Mudam `tools/question-bank/check_fidelity.py`, `tests/tools/question-bank-tools.test.ts`, a skill `exam-extractor` (versão 1.1.0) e o runbook `docs/operacao/carga-do-banco-de-questoes.md`. Sem migração, tela ou mudança no formato do arquivo de prova.
