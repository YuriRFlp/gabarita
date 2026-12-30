# SPEC-008 — Catálogo de tribunais, concursos, cargos e incidência

**Status:** em-implementacao · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-29
**Módulo:** `src/modules/catalog` (novo: leitura e navegação do catálogo), `src/modules/topics` (leitores do mapa atual protegidos durante a expansão), `data/catalog/`, `data/taxonomy/`, `scripts/` (gerador, validação, `catalog:check`, perfil do dono), `supabase/` · **ADRs relacionados:** [ADR-015](../adr/ADR-015-catalogo-de-tribunais-e-pesos-zerados.md) (aceito em 2026-12-28), [ADR-016](../adr/ADR-016-tecnico-e-analista-na-taxonomia.md) (aceito em 2026-12-28), [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (aceito; RLS só leitura), ADR-004 (estendido pelo ADR-015), ADR-007, ADR-011

## 1. Objetivo
Trocar a lista de 14 editais de analista escolhidos pelo dono por um **catálogo** de tribunais, concursos e cargos (técnico e analista de TI), com situação, banca, link do edital, fonte e data de conferência, e com a **incidência por cargo no concurso** declarando de onde veio. O catálogo é dado de referência mantido só pelo administrador, em JSON versionado. Esta spec entrega o modelo, o gerador com validação, o lote 0 (os 14 editais remodelados), a página de catálogo só de leitura e o script que guarda o perfil de pesos do dono fora do repositório. Os lotes 1 a 4 são só dado.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Catálogo em JSON versionado, seed gerado e idempotente, só o administrador altera | ADR-015 § 1; ADR-004 | Arquivos de § 5.3. O seed nunca apaga linha de catálogo: correção muda a linha, não a remove (§ 5.3, "Remoções"). |
| Tribunal com sigla, nome, esfera, ramo, região judiciária, macrorregião, UF e cidade-sede, UFs abrangidas | ADR-015 § 1 | Casos de fronteira decididos aqui (§ 5.3): tribunais superiores e STF com `national = true` e sem UFs; TJDFT com esfera `federal` e ramo `state`; TJMs com ramo `military` e esfera `state`. |
| Tribunal sem edital de TI localizado = "sem edital de TI conhecido", estado válido | ADR-015 § 1; R-11 | Derivado: tribunal sem concurso no catálogo. O JSON exige a marca `"it_notice": "none_known"` nesse caso, para distinguir "pesquisado e nada achado" de "esquecido" (CA-6). |
| Concurso com tribunais (`exam_courts`), ano, banca anulável (obrigatória a partir de `board_defined`), situação, link do edital, `source_url` e `verified_at` obrigatórios | ADR-015 § 1 | No banco, `status`, `source_url` e `verified_at` entram anuláveis (expansão) e viram `not null` na contração (fase C). O JSON já os exige (CA-6). O ano também fica anulável para concurso `expected` sem ano conhecido (P-1). |
| Situação `expected` → `authorized` → `board_defined` → `notice_published` → `exam_taken` → `result_published` | ADR-015 § 1 | Enum na ordem; as restrições comparam pela ordem do enum. |
| Cargo = nível + especialidade + família; cargo no concurso com título do edital, remuneração e ano, data e turno da prova, duração e formato | ADR-016 § 1; ADR-015 § 1 (Q-22, opção a) | O formato da prova (`objective`, `essay`, `rubric_id`, `duration_min`) vai para `exam_positions`; em `exams` fica até a contração. |
| Incidência por cargo no concurso, com `basis` (`own_notice` ou `previous_notice`) e matriz completa quando lida | ADR-016 § 2 | O JSON do cargo traz a matriz completa **ou** a referência `incidence_basis`; nunca os dois. O gerador copia a matriz da base, que precisa ser `own_notice` do mesmo tribunal e do mesmo `position_id` (sem cadeia). |
| Assunto novo só quando um programa lido o exigir | ADR-016 § 4 | Fluxo de dado; o gerador falha enquanto algum cargo com matriz completa não tiver valor para o assunto novo. |
| Lote 0: 14 editais remodelados; técnico de TI dos mesmos editais quando existir | ADR-016 § 5; ADR-015 § 2 | **Técnico só entra se o edital for relido** e o programa do técnico for lido nele: título, remuneração, data e matriz vêm do PDF, citado nas notas do arquivo. Nada é inferido do programa do analista. |
| Lotes 1 a 4 e critério de pronto por lote | ADR-015 § 2; Q-11 | § 5.5. Lote é dado, sem código novo; cada lote é um PR de dado com a checagem de pronto. |
| `catalog:check` local (links e `verified_at` acima de 90 dias), fora do CI | ADR-015 § 3; R-8 | A validação do JSON (sem rede) roda no CI; o `catalog:check` (com rede) é local. |
| Versão do catálogo por concurso, para avisar quem tem o cargo como alvo | ADR-015 § 3 | Coluna `exams.revision`, subida pelo administrador a cada retificação ou edital novo. Quem lê é a SPEC-011; aqui só se guarda. |
| Perfil de pesos do dono gravado como `user_targets` dele por script local único, fora do seed, sem `service_role` | ADR-015 § 6; R-2 | Como o login no Auth pode passar a exigir CAPTCHA (SPEC-015, adiada) e o script não deve depender disso, ele não entra com senha: ele usa a conexão do banco do administrador (ADR-008, senha só na sessão) e grava **como o papel `authenticated` com o `sub` do dono**, de modo que a RLS se aplica (§ 5.2). |
| `user_targets (user_id, exam_position_id, weight smallint 0..10, enrolled, estimated_exam_date)` | ADR-015 § 4 | **A tabela nasce nesta spec**, sem consumidor no aplicativo, porque o script do dono precisa dela. Regras, telas e a troca do mapa são da SPEC-009 (§ 7, "Alternativas"). |
| Expandir e contrair; RLS só leitura em referência; FK de pessoal para `auth.users` | doc 06 § Banco; ADR-014 § A.2 | As tabelas novas de catálogo entram com `read_<t>`; `user_targets` com `owner_user_targets` e FK. O teste de catálogo da SPEC-007 cobre as duas regras. A contração de `incidences`, `v_topic_priority` e das colunas antigas de `exams` fica para depois da SPEC-009 (fase C). |
| Nada de prioridade nova aqui | ADR-015 § 4; ADR-016 § 3 | A fórmula com cargos-alvo é da SPEC-009. O mapa atual continua com os 14 concursos e os pesos da SPEC-005 até lá (CA-14). |
| Chave textual estável de subtópico | ADR-017 § Consequências; SPEC-012 D-3 e P-M9 (dono: sim, vem nesta spec) | `subtopics.key` entra anulável; o JSON traz a chave de cada subtópico e o seed a preenche. Vira `not null` na fase C. |
| Domínio puro, Zod, camadas | doc 06 | § 5.2. |
| Interface AA, teclado, 360 px, componente novo em `design/` antes | doc 05; doc 06 § Interface | § 5.4. |

## 3. Escopo
**Dentro:**
- **Migração de expansão** (§ 5.3): enums novos; tabelas `courts`, `positions`, `exam_courts`, `exam_positions`, `position_incidences` (referência, só leitura); colunas novas em `exams` (`status`, `notice_url`, `source_url`, `verified_at`, `revision`) e `exam_board_id`, `year`, `court`, `position`, `duration_min`, `objective` anuláveis; `subtopics.key` anulável; tabela pessoal `user_targets`.
- **JSON dividido** em `data/catalog/` (bancas, rubricas, tribunais, cargos, um arquivo por concurso) e `data/taxonomy/topics.json`; o arquivo `court_it_taxonomy_v0.3.json` sai do uso (continua no histórico do Git). `topics.json` leva tudo o que a v0.3 tem por assunto, inclusive `court_only` e `recency_window_years` (SPEC-006), e os assuntos gerais; cada subtópico passa de texto a `{ "key", "name" }` (SPEC-012 D-3). Quem lê o arquivo antigo muda no mesmo PR: skill `exam-extractor`, skill `commit`, agente `especialista-banco`, `docs/operacao/carga-do-banco-de-questoes.md`, `scripts/generate-seed.test.ts` e `tests/factories/seed-topic-map.ts`.
- **Gerador novo** `scripts/generate-seed.ts` com validação (esquema Zod + regras entre arquivos), que gera o `supabase/seed.sql` com o catálogo novo e, durante a expansão, também as linhas antigas (`exams` com as colunas antigas, `incidences`) idênticas às de hoje.
- **Validação do JSON no CI** (`scripts/catalog/catalog.test.ts`): esquema; todo concurso com `source_url` e `verified_at`; banca a partir de `board_defined`; link do edital a partir de `notice_published`; incidência completa ou com base válida; nenhum tribunal, concurso ou cargo duplicado; referências resolvidas.
- **Lote 0:** os 14 editais remodelados como concurso + tribunal + cargo de analista, com situação, fonte e data de conferência; os cargos de técnico de TI desses editais **só se o edital for relido** (§ 5.5); a "próxima edição" de cada um dos 14 tribunais (P-1 = sim), aplicada depois do merge (§ 5.6).
- **Script do perfil do dono** (`npm run owner:targets`): lê um arquivo local não versionado, valida contra o catálogo, mostra as fatias e grava `user_targets` do dono com RLS aplicada.
- **`npm run catalog:check`** (local, com rede).
- **Página de catálogo** só de leitura: `/catalog` (tribunais com filtros) e `/catalog/<courtId>` (concursos e cargos do tribunal), com link "Catálogo" na barra lateral.
- **Proteção do mapa atual:** os leitores da SPEC-004 e da SPEC-005 passam a considerar só os concursos que têm a matriz antiga (`incidences`), para as próximas edições e os lotes 1 a 4 não aparecerem no mapa nem nos pesos antes da SPEC-009. O recorte é obrigatório: hoje um único concurso sem banca derruba a carga do mapa, dos pesos e do concurso-alvo (`toExam` e `readActiveExamOptions` falham). O leitor de concursos do módulo de questões (`readReferenceCatalog`) recebe o mesmo recorte.
- **Linha de marca do login** passa a "Técnico e Analista Judiciário · Tecnologia da Informação" (análise C-2), quando o catálogo tiver ao menos um cargo de técnico (P-4).
- **Fase C (contração), num PR separado depois da SPEC-009 em produção:** remove `incidences`, `v_topic_priority` e as colunas antigas de `exams`; `status`, `source_url` e `verified_at` viram `not null`; sai o arquivo transitório de pesos (§ 5.3). Coordenada com a contração da SPEC-009.
- **Documentação** (na implementação): glossário (termos de § 5.2), doc 03 (blocos, tabelas, carga inicial, decisões de modelagem), doc 06 (módulo `catalog`), doc 07 (pgTAP e jornada 14), runbook (radar mensal, fluxo de edital novo, `catalog:check`, script do dono), ADR-004 com nota de "estendido pelo ADR-015", `CHANGELOG.md`.

**Fora (fica para depois):**
- Mapa do programa por cargo-alvo, prioridade com fatias, alvos e onboarding (SPEC-009).
- Aviso de edital novo e evento de replanejamento (SPEC-011); aqui só existe `exams.revision`.
- Conselhos (CNJ, CJF, CSJT), se a Q-10 for (b).
- Remuneração atualizada por lei de reajuste (Q-22, opção b).
- Incidência média de outros tribunais (Q-9, opção c).
- Tela de administração do catálogo (ADR-014 § A.5).
- Matriz assunto × cargo na página de catálogo (o detalhe mostra o resumo do programa; a matriz por alvo é do mapa, SPEC-009).

## 4. Critérios de aceite
Exemplo usado em vários critérios: **TRT-3**, concurso `trt3` (2022, Fumarc, `result_published`), cargo `trt3__analyst_it` com matriz própria; próxima edição `trt3_2` (`authorized`, 2027, sem banca) com o cargo `trt3_2__analyst_it` de base `previous_notice` → `trt3__analyst_it` (P-1 = sim).

### 4.1 Regras de domínio e do catálogo
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado `examStatusOrder`, então `expected < authorized < board_defined < notice_published < exam_taken < result_published`; `isNoticePublished` é verdadeiro a partir de `notice_published`; `isExamOver(position, exam, today)` é verdadeiro com situação `exam_taken` ou depois, **ou** com `exam_date` anterior a `today` (data local injetada), e falso no próprio dia da prova. | unitário |
| CA-2 | Dado `programBasis(position)`, então devolve `{ kind: 'own_notice' }` com matriz própria, `{ kind: 'previous_notice', fromExamPositionId, fromYear }` com base declarada e `{ kind: 'not_read' }` sem nenhuma linha; e `programSummary` conta os assuntos com incidência 1 e 0,5. | unitário |
| CA-3 | Dado `staleExams(exams, today, 90)`, então lista os concursos com `verified_at` há 91 dias ou mais (90 dias exatos não entram), em ordem do mais antigo; concurso sem `verified_at` aparece como "sem data de conferência". | unitário |
| CA-4 | Dado `filterCatalog` com filtros de ramo, UF, nível e situação na URL, então: UF `MG` traz os tribunais cuja lista de UFs contém MG **e** os nacionais; nível `technician` traz só tribunais com algum cargo de técnico; situação `notice_published` traz tribunais com algum concurso nessa situação; filtros desconhecidos são ignorados (esquema Zod), e a ordem é ramo, depois sigla em ordenação numérica ("TRT-2" antes de "TRT-15"). | unitário |
| CA-5 | Dado `ownerTargetShares` (usado pelo script do dono) com pesos inteiros de 0 a 10, então as fatias em milésimos somam exatamente 1.000 pelo maior resto (mesma regra de `rebalanceWeights`, SPEC-005 CA-6), com desempate pela ordem do arquivo; todos 0 → `{ kind: 'no_weights' }`. | unitário |

### 4.2 Validação do JSON e gerador
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-6 | Dado os arquivos de `data/catalog/` e `data/taxonomy/`, quando `npm test` roda a validação, então ela passa com o lote 0 e falha, com mensagem que cita o arquivo e o campo, para cada fixture inválida: concurso sem `source_url`; sem `verified_at` ou com data em formato errado; situação `board_defined` sem banca; `notice_url` com situação antes de `notice_published`; `notice_published` sem `notice_url`; nome de arquivo diferente do `id`; dois tribunais com o mesmo `id`, a mesma sigla ou o mesmo nome; dois cargos com o mesmo `id`; tribunal, cargo, banca, rubrica ou assunto inexistente; tribunal sem concurso e sem `"it_notice": "none_known"`, ou com a marca e com concurso; remuneração sem ano (ou ano sem remuneração). | unitário (`catalog.test.ts`) |
| CA-7 | Dado a incidência de um cargo, então a validação falha quando: a matriz não tem todos os assuntos de `topics.json` ou tem assunto a mais; um valor não é 0, 0,5 ou 1; o cargo traz matriz **e** `incidence_basis`; a base aponta para cargo de outro tribunal ou de outro `position_id`; a base é ela mesma; a base é `previous_notice` (cadeia). Passa com matriz completa, com base válida e sem nenhuma das duas (programa não lido). | unitário (`catalog.test.ts`) |
| CA-8 | Dado o lote 0, quando rodo `npm run seed:generate`, então o `supabase/seed.sql` gerado: é idempotente (aplicado duas vezes no banco local, as contagens não mudam); tem os 14 concursos com os mesmos `id` de hoje; as 532 linhas de `incidences` e os valores de `exams.target_weight` iguais aos de hoje (mesmo resultado de `v_topic_priority`); uma linha de `position_incidences` com `basis = 'own_notice'` para cada linha antiga, no cargo de analista correspondente; e nenhuma instrução `delete`. Rodar o gerador sem mudar o JSON não altera o arquivo. | unitário + integração (seed aplicado duas vezes em transação desfeita) + pgTAP (`catalog.test.sql`) |
| CA-9 | Dado um cargo com `incidence_basis`, quando o seed é gerado e aplicado, então o cargo tem a mesma matriz da base, linha a linha, com `basis = 'previous_notice'` e `basis_exam_position_id` igual ao cargo de origem. | integração + pgTAP |

### 4.3 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-10 | Dado a migração aplicada, então `courts`, `positions`, `exam_courts`, `exam_positions` e `position_incidences` existem com as colunas, chaves, FKs e `check` de § 5.3, comentário em cada tabela, RLS ativa e só a política `read_<t>` (`select` para `authenticated`); o teste de catálogo da SPEC-007 (CA-3 de lá) passa com elas na lista de referência; o anônimo não lê nada. | pgTAP (`catalog.test.sql`, `rls.test.sql`) |
| CA-11 | Dado `exams` depois da migração, então: inserir (como dono) `status = 'board_defined'` sem banca falha com `23514`; `notice_url` com `status = 'authorized'` falha; `year` nulo com `status = 'authorized'` falha e com `expected` passa; as 14 linhas existentes continuam válidas com `status` nulo antes do seed; `revision` tem padrão 1 e `check (revision >= 1)`. | pgTAP |
| CA-12 | Dado `position_incidences`, então: `value` fora de 0, 0,5 e 1 falha; `basis = 'previous_notice'` sem `basis_exam_position_id` falha; `own_notice` com `basis_exam_position_id` falha; `basis_exam_position_id` igual ao próprio cargo falha. Dado `exam_positions`, remuneração sem ano falha, e `exam_shift` aceita só `morning`, `afternoon`, `evening` e `full_day`. | pgTAP |
| CA-13 | Dado `user_targets`, então tem chave `(user_id, exam_position_id)`, `user_id` com FK para `auth.users` e `on delete cascade`, `exam_position_id` com FK e `on delete cascade` (ADR-011), `weight smallint not null default 0 check (weight between 0 and 10)`, `enrolled boolean not null default false`, `estimated_exam_date date`, `created_at` e `updated_at` (gatilho); política `owner_user_targets`; A não lê nem grava alvo de B; peso 11 ou −1 falha com `23514`. | pgTAP (`catalog.test.sql`, `rls.test.sql`) |

| CA-28 | Dado `subtopics` depois da migração, então `key` é anulável, segue `^[a-z0-9_]{1,64}$` (senão `23514`) e não se repete no mesmo assunto (`23505`), mas pode se repetir em assuntos diferentes. Dado o seed gerado, então todo subtópico tem chave e nenhum `subtopics.id` existente muda. Dado o JSON, a validação falha com subtópico sem chave ou com chave repetida no assunto. | pgTAP + integração + unitário (`catalog.test.ts`) |

### 4.4 Mapa atual durante a expansão
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-14 | Dado o banco local com o lote 0 e mais dois concursos de lote 1 (fixture, sem linhas em `incidences` e sem `court`), um sem banca e sem ano e outro com ano, quando o mapa do edital, a tabela de pesos, a seleção do concurso-alvo (SPEC-005) e o catálogo de referência das questões (`readReferenceCatalog`, e `readCatalog` do `questions:load`) são lidos, então mostram exatamente os 14 concursos de hoje, com as mesmas prioridades (os CA-1 e CA-15 da SPEC-004 e os CA-1, CA-16 e CA-20 da SPEC-005 seguem passando); os concursos novos não aparecem em nenhum deles. | integração + E2E (jornadas 8 e 9, sem alteração) |

### 4.5 Página de catálogo
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | Dado o usuário logado, quando aciona "Catálogo" na barra lateral (ícone `Landmark`), então chega em `/catalog`, o item fica com `aria-current="page"`, o `h1` é "Catálogo" com o resumo "N tribunais · M concursos · K cargos" à direita (ADR-013), e os tribunais aparecem agrupados por ramo (`h2` por ramo), cada um com sigla, nome, UF da sede, a situação do concurso mais recente (etiqueta com ícone e texto) e o número de cargos. | E2E (jornada 14) + componente |
| CA-16 | Dado um tribunal sem concurso no catálogo, então ele aparece no grupo do ramo com a etiqueta "Sem edital de TI conhecido" e "Conferido em dd/mm/aaaa"; no detalhe, o texto "Não encontramos edital de TI deste tribunal até dd/mm/aaaa." | componente + E2E (jornada 14) |
| CA-17 | Dado os filtros "Ramo", "UF", "Nível" e "Situação", quando escolho e aplico (com e sem JavaScript; estado na URL, como no mapa da SPEC-004), então a lista segue o CA-4; sem resultado, aparece o estado vazio "Nenhum tribunal com esses filtros." com "Limpar filtros". Com o filtro de situação, o cartão mostra o concurso mais recente **nessa situação** e os cargos dele, em vez do mais recente do tribunal. | E2E (jornada 14) + componente |
| CA-18 | Dado `/catalog/trt3`, então o `h1` é o nome do tribunal, com esfera, ramo, região, sede e UFs; os concursos aparecem do mais novo para o mais antigo, cada um com ano (ou "Ano a definir"), banca (ou "Banca a definir"), situação, "Edital" (link externo, `rel="noopener noreferrer"`, ícone e texto "abre em nova aba") quando houver, "Fonte" e "Conferido em dd/mm/aaaa"; e a tabela de cargos com título do edital, nível, especialidade, remuneração ("R$ 13.994,78 (edital de 2022)" ou "—"), data e turno da prova (ou "A definir") e o programa ("Edital próprio: 21 assuntos cobrados", "Programa do edital de 2022" ou "Programa não lido"). `/catalog/inexistente` responde 404 em português. | E2E (jornada 14) + componente |
| CA-19 | Dado falha ao carregar, então `/catalog` e o detalhe mostram "Não foi possível carregar o catálogo. Tente de novo em instantes." com "Tentar de novo", sem detalhe técnico; dado o banco sem tribunais (seed não carregado), o estado vazio "O catálogo ainda não foi carregado." | componente |
| CA-20 | Dado `/catalog` e o detalhe nos temas claro e escuro, em 360 px e só com teclado, então o axe não acha violação séria nem crítica, não há rolagem horizontal (a tabela de cargos vira lista de rótulo e valor em telas estreitas), alvos têm 44 × 44 px, filtros e links são alcançáveis em ordem lógica com foco visível, e as etiquetas de situação têm ícone e texto. | E2E (jornada 14) |
| CA-21 | Dado o catálogo com pelo menos um cargo de técnico, então o painel de marca do login (a partir de 1024 px) mostra "Técnico e Analista Judiciário · Tecnologia da Informação"; o CA-42 da SPEC-005 passa com o texto novo. | componente + E2E (jornada 1) |

### 4.6 Scripts e lotes
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-22 | Dado `npm run owner:targets -- --file <caminho> --dry-run`, então o script valida o arquivo (Zod: e-mail, alvos com `exam_position_id` existente no catálogo, peso inteiro de 0 a 10, `enrolled` só com situação a partir de `notice_published`, `estimated_exam_date` só antes dela), recusa caminho dentro do repositório que não esteja em pasta ignorada pelo Git, e mostra a tabela "cargo · peso · fatia" com as fatias do CA-5, sem gravar nada. | unitário (com `fs` e executor simulados) |
| CA-23 | Dado o banco local com os usuários A (dono) e B, quando rodo `npm run owner:targets -- --file <caminho> --local`, então as linhas de A em `user_targets` passam a ser as do arquivo (idempotente: rodar de novo não duplica nem muda nada), as de B ficam iguais, e o SQL gerado grava com `set local role authenticated` e o `sub` de A (sem `service_role`); e-mail inexistente aborta sem gravar. | integração |
| CA-24 | Dado `npm run catalog:check` com `fetch` simulado, então lista os links (`notice_url`, `source_url`) que não respondem 2xx ou 3xx em até 10 s, os concursos do CA-3, e termina com código 1 se houver algum problema; sem rede, termina com "Sem acesso à rede." e código 2. | unitário |
| CA-25 | Dado um PR de lote (1 a 4), então o checklist de pronto do lote (§ 5.5) está marcado no PR: todos os tribunais do lote em `courts.json`, com concurso ou `none_known`; todo concurso com `source_url` e `verified_at`; todo cargo com programa lido com matriz completa; validação, gerador e `catalog:check` sem erro; amostra conferida pelo dono; versão do catálogo e `CHANGELOG.md` atualizados; seed aplicado com `db:push`. | manual (checklist no PR) |

### 4.7 Implantação e contração
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-26 | Dado a implantação da expansão (§ 5.6), então a migração e o seed do lote 0 foram aplicados antes do merge; `npm run db:test:remote` passou; a produção, ainda com o código da `main`, mostra o mapa e as configurações iguais (checklist); depois do merge, `/catalog` lista os tribunais do lote 0 e `npm run check:prod` passa (as tabelas novas sem acesso anônimo). | manual + pgTAP remoto |
| CA-27 | Dado a fase C, aplicada só depois de a SPEC-009 estar em produção, então: `incidences` e `v_topic_priority` não existem; `exams` não tem `court`, `position`, `duration_min`, `objective`, `essay`, `rubric_id`; `exams.status`, `source_url` e `verified_at` são `not null`; nenhum código lê o que saiu (busca no código e `typecheck` com os tipos regenerados); o gerador não grava mais `incidences` nem as colunas antigas, e `data/catalog/legacy/` não existe. | pgTAP + revisão |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/catalog/domain/catalog-types.ts` | Criar | `Court`, `Position`, `CatalogExam`, `ExamPosition`, enums e constantes (`EXAM_STATUSES` etc.) iguais aos do banco |
| domain | `src/modules/catalog/domain/exam-status.ts` (+ teste) | Criar | `examStatusOrder`, `isNoticePublished`, `isExamOver`, rótulos (CA-1) |
| domain | `src/modules/catalog/domain/program.ts` (+ teste) | Criar | `programBasis`, `programSummary` (CA-2) |
| domain | `src/modules/catalog/domain/catalog-filters.ts` (+ teste) | Criar | `filterCatalog`, `sortCourts` (CA-4) |
| domain | `src/modules/catalog/domain/stale-exams.ts` (+ teste) | Criar | `staleExams` (CA-3), usado pelo `catalog:check` |
| domain | `src/modules/catalog/domain/index.ts` | Criar | API pura (usada pelos domínios de `targets` e `topics` na SPEC-009) |
| data | `src/modules/catalog/data/catalog-repository.ts` (+ `.int.test.ts`) | Criar | `readCatalog` (tribunais, concursos e cargos, com `count: 'exact'`), `readCourtDetail` (mais o resumo do programa de cada cargo) |
| actions | `src/modules/catalog/actions/get-catalog.ts`, `catalog-query-schema.ts` (+ testes) | Criar | Leitores de servidor sem `'use server'`; Zod dos filtros (CA-4, CA-17) |
| components | `src/modules/catalog/components/CatalogView.tsx`, `CatalogFilters.tsx`, `CourtDetailView.tsx`, `ExamStatusTag.tsx`, `format.ts`, `load-outcome.ts` (+ testes) | Criar | CA-15 a CA-20 |
| módulo | `src/modules/catalog/index.ts` | Criar | `getCatalog`, `getCourtDetail`, `parseCatalogQuery`, componentes |
| data | `src/modules/topics/data/exam-catalog.ts`, `topics-repository.ts` (+ testes) | Alterar | Só concursos com linhas em `incidences` (CA-14) |
| data | `src/modules/settings/data/settings-repository.ts` (+ teste) | Alterar | `readActiveExamOptions` com o mesmo recorte (CA-14) |
| data | `src/modules/questions/data/reference-catalog.ts` (+ teste) | Alterar | `readReferenceCatalog` com o mesmo recorte (CA-14); `court` e `year` passam a anuláveis nos tipos |
| scripts | `scripts/question-bank/load-target.ts` | Alterar | `readCatalog` do `questions:load`, que lê `exams` por SQL direto, com o mesmo recorte (CA-14) |
| app | `src/app/(app)/catalog/page.tsx`, `catalog/[courtId]/page.tsx` (+ testes) | Criar | Rotas (CA-15 a CA-19) |
| app | `src/app/(app)/navigation.tsx` | Alterar | Item "Catálogo" (`Landmark`) depois de "Mapa do edital" |
| app | `src/app/(public)/login/page.tsx` | Alterar | Linha de marca (CA-21, P-4) |
| dados | `data/catalog/exam_boards.json`, `rubrics.json`, `courts.json`, `positions.json`, `exams/<id>.json`; `data/taxonomy/topics.json`; `data/catalog/legacy/exams.json` (transitório) | Criar | § 5.3 |
| dados | `data/seed/court_it_taxonomy_v0.3.json` | Remover | Substituído; continua no histórico |
| scripts | `scripts/catalog/catalog-schema.ts`, `load-catalog.ts`, `validate-catalog.ts` (+ `catalog.test.ts` e fixtures em `scripts/catalog/fixtures/`) | Criar | Esquema Zod, leitura, regras entre arquivos (CA-6, CA-7) |
| scripts | `scripts/generate-seed.ts` (+ `.test.ts`); `scripts/generate_seed.py` | Criar (o teste já existe e é reescrito); Remover | Gerador (CA-8, CA-9); `npm run seed:generate` |
| scripts | `scripts/catalog-check.ts` (+ teste) | Criar | `npm run catalog:check` (CA-24) |
| scripts | `scripts/db-connection.ts`; `scripts/question-bank/load.ts`, `load-target.ts` | Criar; Alterar | Conexão direta e guardas do remoto, compartilhadas com o `questions:load` |
| scripts | `scripts/owner-targets.ts` (+ `.test.ts`, `.int.test.ts`) | Criar | `npm run owner:targets` (CA-22, CA-23) |
| scripts | `scripts/public-tables.ts` (+ teste) | Alterar | Tabelas novas nas listas de referência e pessoal (SPEC-007) |
| raiz | `.gitignore` | Alterar | `data/private/` |
| banco | `supabase/migrations/<timestamp>_catalog_expansion.sql` | Criar | § 5.3 |
| banco | `supabase/seed.sql` | Regenerar | Só pelo gerador |
| banco | `src/shared/supabase/database.types.ts` | Regenerar | |
| testes | `supabase/tests/catalog.test.sql` | Criar | CA-8 a CA-13, CA-28 |
| testes | `supabase/tests/rls.test.sql`, `schema_constraints.test.sql` | Alterar | Listas de tabelas; enums novos; formato do seed |
| testes | `tests/factories/seed-topic-map.ts`, `src/modules/topics/domain/priority-seed.test.ts`, `enums-sync.test.ts` | Alterar | Ler o JSON novo (e o arquivo transitório de pesos) sem mudar os números esperados |
| testes | `tests/e2e/journey-14-catalog.spec.ts`, `tests/e2e/pages/CatalogPage.ts` | Criar | Jornada 14 (a 12 é do tutor de erros, e a 13 está reservada ao onboarding, SPEC-009) |
| design | `design/components.css`, doc 05 | Alterar | `gb-catalog`, `gb-court-card`, `gb-position-table` (com variante empilhada para telas estreitas), etiquetas de situação, antes do código |
| banco (fase C) | `supabase/migrations/<timestamp>_contract_legacy_exams.sql` | Criar (PR separado) | CA-27 |
| docs | ver § 3 | Alterar | |

**Por que um módulo `catalog`:** o catálogo é lido pela página de catálogo, pelo seletor de alvos do onboarding (SPEC-009), pelo mapa do programa e pelo planejador (SPEC-010). Deixá-lo em `topics` obrigaria esses módulos a depender de `topics` para saber o que é um tribunal ou uma situação de concurso. `catalog` só lê; não tem ações de escrita.

### 5.2 Contratos

```ts
// src/modules/catalog/domain/catalog-types.ts
export const COURT_SPHERES = ['federal', 'state'] as const;
export const JUSTICE_BRANCHES = ['superior', 'federal', 'labor', 'electoral', 'military', 'state'] as const; // display order
export const MACRO_REGIONS = ['north', 'northeast', 'midwest', 'southeast', 'south'] as const;
export const POSITION_LEVELS = ['technician', 'analyst'] as const;
export const SPECIALTY_FAMILIES = ['development', 'infrastructure', 'data', 'security', 'general_it'] as const;
export const EXAM_STATUSES = ['expected', 'authorized', 'board_defined', 'notice_published', 'exam_taken', 'result_published'] as const;
export const EXAM_SHIFTS = ['morning', 'afternoon', 'evening', 'full_day'] as const;
export const INCIDENCE_BASES = ['own_notice', 'previous_notice'] as const;

export type Court = {
  id: string; acronym: string; name: string;
  sphere: CourtSphere; branch: JusticeBranch; judicialRegion: number | null; macroRegion: MacroRegion | null;
  seatState: string; seatCity: string; states: ReadonlyArray<string>; national: boolean;
  verifiedAt: string;                                        // YYYY-MM-DD
};
export type Position = { id: string; level: PositionLevel; specialty: string; family: SpecialtyFamily };
export type CatalogExam = {
  id: string; courtIds: ReadonlyArray<string>; year: number | null; examBoardName: string | null;
  status: ExamStatus; noticeUrl: string | null; sourceUrl: string; verifiedAt: string; revision: number;
};
export type ExamPosition = {
  id: string; examId: string; position: Position; noticeTitle: string;
  initialSalary: { amount: number; year: number } | null;
  examDate: string | null; examShift: ExamShift | null;
};
export type ExamPositionWithProgram = ExamPosition & { program: ProgramBasis };
export type ProgramBasis =
  | { kind: 'own_notice'; covered: number; partial: number }     // topics with incidence 1 and 0.5
  | { kind: 'previous_notice'; fromExamPositionId: string; fromYear: number | null; covered: number; partial: number }
  | { kind: 'not_read' };

// src/modules/catalog/domain/exam-status.ts
export function examStatusOrder(status: ExamStatus): number;            // 0..5
export function isNoticePublished(status: ExamStatus): boolean;          // >= notice_published
/** docs/04 (SPEC-009): an exam over leaves priority. today is the user's local date, never Date.now(). */
export function isExamOver(position: Pick<ExamPosition, 'examDate'>, exam: Pick<CatalogExam, 'status'>, today: string): boolean;

// src/modules/catalog/domain/catalog-filters.ts
export type CatalogFilters = { branch?: JusticeBranch; state?: BrazilianState; level?: PositionLevel; status?: ExamStatus };
export type CatalogCourtEntry = { court: Court; exams: ReadonlyArray<CatalogExam>; positions: ReadonlyArray<ExamPosition> };
export type CourtDetail = Omit<CatalogCourtEntry, 'positions'> & { positions: ReadonlyArray<ExamPositionWithProgram> };   // only the detail reads the matrices
export function filterCatalog(entries: ReadonlyArray<CatalogCourtEntry>, filters: CatalogFilters): CatalogCourtEntry[];

// src/modules/catalog/domain/stale-exams.ts
export function staleExams(exams: ReadonlyArray<Pick<CatalogExam, 'id' | 'verifiedAt'>>, today: string, maxAgeDays: number):
  ReadonlyArray<{ examId: string; ageDays: number | null }>;

// src/modules/catalog/actions/catalog-query-schema.ts
export const catalogQuerySchema = z.object({
  branch: z.enum(JUSTICE_BRANCHES).optional().catch(undefined),
  state: z.enum(BRAZILIAN_STATES).optional().catch(undefined),   // the 27 UFs, shared with the JSON schema
  level: z.enum(POSITION_LEVELS).optional().catch(undefined),
  status: z.enum(EXAM_STATUSES).optional().catch(undefined),
});

// src/modules/catalog/actions/get-catalog.ts (server only, no 'use server')
export function getCatalog(client: DbClient, filters: CatalogFilters): Promise<LoadResult<CatalogListing>>;
export function getCourtDetail(client: DbClient, courtId: string): Promise<LoadResult<CourtDetail | null>>; // null → 404
export type CatalogListing = { entries: ReadonlyArray<CatalogCourtEntry>; totals: { courts: number; exams: number; positions: number } };
```

```ts
// scripts/catalog/catalog-schema.ts (Zod; one source of truth for the JSON, the generator and the CI test)
export const ID_PATTERN = /^[a-z0-9_]{1,64}$/;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const courtFileSchema = z.array(z.object({
  id: z.string().regex(ID_PATTERN), acronym: z.string().min(2), name: z.string().min(5),
  sphere: z.enum(COURT_SPHERES), branch: z.enum(JUSTICE_BRANCHES),
  judicial_region: z.number().int().positive().nullable(), macro_region: z.enum(MACRO_REGIONS).nullable(),
  seat_state: z.string().regex(/^[A-Z]{2}$/), seat_city: z.string().min(2),
  states: z.array(z.string().regex(/^[A-Z]{2}$/)), national: z.boolean(),
  verified_at: isoDate, source_url: z.url().optional(),
  it_notice: z.literal('none_known').optional(),
}).strict());
export const positionsFileSchema = z.array(z.object({
  id: z.string().regex(ID_PATTERN), level: z.enum(POSITION_LEVELS),
  specialty: z.string().min(2), family: z.enum(SPECIALTY_FAMILIES),
}).strict());
const incidenceValue = z.union([z.literal(0), z.literal(0.5), z.literal(1)]);
export const examPositionSchema = z.object({
  id: z.string().regex(ID_PATTERN),                                // "<exam_id>__<position_id>"
  position: z.string().regex(ID_PATTERN),
  notice_title: z.string().min(5),
  initial_salary: z.object({ amount: z.number().positive(), year: z.number().int().min(2000) }).nullable(),
  exam_date: isoDate.nullable(), exam_shift: z.enum(EXAM_SHIFTS).nullable(),
  duration_min: z.number().int().positive().nullable(),
  objective: z.record(z.string(), z.unknown()).nullable(), essay: z.looseObject({ type: z.string(), rubric: z.string().regex(ID_PATTERN).nullable() }).nullable(),
  incidence: z.record(z.string().regex(ID_PATTERN), incidenceValue).optional(),   // complete matrix (CA-7)
  incidence_basis: z.object({ from: z.string().regex(ID_PATTERN) }).strict().optional(),
  source_note: z.string().optional(),                              // where in the notice the program was read
}).strict();
export const examFileSchema = z.object({
  id: z.string().regex(ID_PATTERN), revision: z.number().int().min(1),
  courts: z.array(z.string().regex(ID_PATTERN)).min(1),
  year: z.number().int().min(2000).nullable(), exam_board: z.string().regex(ID_PATTERN).nullable(),
  status: z.enum(EXAM_STATUSES), notice_url: z.url().nullable(),
  source_url: z.url(), verified_at: isoDate,
  positions: z.array(examPositionSchema),
  notes: z.array(z.string()).default([]),
}).strict();

// scripts/catalog/validate-catalog.ts
export type CatalogIssue = { file: string; path: string; message: string };   // message in Portuguese
export function validateCatalog(catalog: LoadedCatalog): ReadonlyArray<CatalogIssue>;   // rules between files; empty = valid (CA-6, CA-7)

// scripts/catalog/load-catalog.ts
export function parseCatalog(files: CatalogFiles): LoadedCatalog;   // schema, then validateCatalog; throws CatalogError with the issues

// scripts/generate-seed.ts
export function generateSeed(catalog: LoadedCatalog): string;  // pure; the CLI writes supabase/seed.sql

// scripts/catalog-check.ts
export function catalogCheck(catalog: LoadedCatalog, deps: { fetch: FetchFn; today: string }): Promise<CatalogCheckReport>;

// scripts/owner-targets.ts
export const ownerTargetsFileSchema = z.object({
  email: z.email(),
  targets: z.array(z.object({
    exam_position_id: z.string().min(1),                       // checked against the catalog
    weight: z.number().int().min(0).max(10),
    enrolled: z.boolean().default(false),
    estimated_exam_date: isoDate.nullable().default(null),
  }).strict()).min(1),
}).strict();
export function ownerTargetShares(targets: ReadonlyArray<{ id: string; weight: number }>):
  { kind: 'shares'; shares: ReadonlyMap<string, number> } | { kind: 'no_weights' };   // thousandths (CA-5)
export type Statement = { text: string; values: unknown[] };
export function buildOwnerTargetsStatements(file: OwnerTargetsFile, userId: string): Statement[];
// Inside one transaction, after the user id is read by e-mail:
//   select set_config('request.jwt.claims', '{"sub": <user id>, "role": "authenticated"}', true);
//   set local role authenticated;        -- RLS applies: rows go to the owner and nobody else
//   delete from user_targets where user_id = <user id> and exam_position_id <> all(<positions of the file>);
//   insert into user_targets … on conflict … do update … where <row> is distinct from <file>;   -- no-op when equal
// Runs over the direct connection of ADR-026 (scripts/db-connection.ts, shared with questions:load).
// --local: applies to the local Supabase; default: remote with the db:push guards (SUPABASE_DB_PASSWORD in the session,
// project ref typed by the owner).
```

**Convenção de `id`:** os 14 concursos atuais mantêm o `id` (`trt3`, `tjmg`…), porque `exam_weights` e `settings.target_exam_id` os referenciam até a contração (ADR-016 § 5). Concurso novo: `<id_do_tribunal>_<n>`, com `n` sequencial por tribunal a partir de 2 (`trt3_2`), opaco e estável mesmo que o ano mude; concurso unificado: `<ramo>_unificado_<ano>` (`eleitoral_unificado_2024`). Cargo: `<nivel>_<especialidade>` (`analyst_it`, `analyst_systems_analysis`, `technician_it`). Cargo no concurso: `<id_do_concurso>__<id_do_cargo>` (`trt3__analyst_it`).

**Termos novos (glossário, antes do código):** os da análise § 3.4 (tribunal, esfera, ramo, região judiciária, sede, cargo, nível, especialidade, cargo no concurso, situação do concurso, sem edital de TI conhecido, base da incidência, alvo, peso relativo, inscrito, data estimada da prova) e os dos ADRs 015 e 016 (macrorregião `macro_region`, família da especialidade `specialty_family`, turno da prova `exam_shift`, título do cargo no edital `notice_title`); mais: abrangência nacional = `national`; UFs abrangidas = `states`; revisão do catálogo = `revision`; data de conferência = `verified_at`; programa não lido = *not read*; catálogo = `catalog`.

### 5.3 Banco
**Migração nova:** `supabase/migrations/<timestamp>_catalog_expansion.sql` (timestamp maior que `20261221000000`, a última do repositório).

```sql
-- Catalog of courts, exams and positions with per-position incidence; user targets (SPEC-008, ADR-015, ADR-016). Expansion only.
create type court_sphere     as enum ('federal', 'state');
create type justice_branch   as enum ('superior', 'federal', 'labor', 'electoral', 'military', 'state');
create type macro_region     as enum ('north', 'northeast', 'midwest', 'southeast', 'south');
create type position_level   as enum ('technician', 'analyst');
create type specialty_family as enum ('development', 'infrastructure', 'data', 'security', 'general_it');
create type exam_status      as enum ('expected', 'authorized', 'board_defined', 'notice_published', 'exam_taken', 'result_published');
create type exam_shift       as enum ('morning', 'afternoon', 'evening', 'full_day');
create type incidence_basis  as enum ('own_notice', 'previous_notice');

create table courts (
  id              text primary key,
  acronym         text not null unique,
  name            text not null unique,
  sphere          court_sphere not null,
  branch          justice_branch not null,
  judicial_region smallint check (judicial_region > 0),
  macro_region    macro_region,
  seat_state      char(2) not null,
  seat_city       text not null,
  states          char(2)[] not null default '{}',
  national        boolean not null default false,
  verified_at     date not null,
  source_url      text,
  check (national = (cardinality(states) = 0))   -- national courts list no states; regional ones list at least one
);

create table positions (
  id        text primary key,
  level     position_level not null,
  specialty text not null,
  family    specialty_family not null,
  unique (level, specialty)
);

alter table exams
  add column status      exam_status,
  add column notice_url  text,
  add column source_url  text,
  add column verified_at date,
  add column revision    smallint not null default 1 check (revision >= 1),
  alter column exam_board_id drop not null,
  alter column year          drop not null,
  alter column court         drop not null,
  alter column position      drop not null,
  alter column duration_min  drop not null,
  alter column objective     drop not null,
  -- Enum order: the board exists from board_defined on; the notice link from notice_published on.
  add constraint exams_board_from_board_defined check (status is null or status < 'board_defined' or exam_board_id is not null),
  add constraint exams_notice_url_after_notice  check (notice_url is null or (status is not null and status >= 'notice_published')),
  add constraint exams_year_unless_expected     check (status is null or status = 'expected' or year is not null);

-- Stable text key so materials and external maps survive a rename (SPEC-012 D-3). Nullable until the seed fills it.
alter table subtopics
  add column key text check (key ~ '^[a-z0-9_]{1,64}$'),
  add constraint subtopics_topic_id_key_key unique (topic_id, key);

create table exam_courts (
  exam_id  text not null references exams(id) on delete cascade,
  court_id text not null references courts(id),
  primary key (exam_id, court_id)
);
create index idx_exam_courts_court on exam_courts (court_id);

create table exam_positions (
  id             text primary key,
  exam_id        text not null references exams(id) on delete cascade,
  position_id    text not null references positions(id),
  notice_title   text not null,
  initial_salary numeric(10,2) check (initial_salary > 0),
  salary_year    smallint,
  exam_date      date,
  exam_shift     exam_shift,
  duration_min   int check (duration_min > 0),
  objective      jsonb,
  essay          jsonb,
  rubric_id      text references rubrics(id),
  unique (exam_id, position_id),
  check ((initial_salary is null) = (salary_year is null))
);
create index idx_exam_positions_position on exam_positions (position_id);

create table position_incidences (
  exam_position_id       text not null references exam_positions(id) on delete cascade,
  topic_id               text not null references topics(id) on delete cascade,
  value                  numeric(2,1) not null check (value in (0, 0.5, 1)),
  basis                  incidence_basis not null,
  basis_exam_position_id text references exam_positions(id),
  primary key (exam_position_id, topic_id),
  check ((basis = 'own_notice') = (basis_exam_position_id is null)),
  check (basis_exam_position_id is distinct from exam_position_id)
);
create index idx_position_incidences_topic on position_incidences (topic_id);

-- Reference tables: read-only for authenticated users (ADR-014).
do $$
declare t text;
begin
  foreach t in array array['courts','positions','exam_courts','exam_positions','position_incidences'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (true)', 'read_' || t, t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- Personal: a user's targets (weights 0..10, relative; ADR-015). Consumed by SPEC-009.
create table user_targets (
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exam_position_id    text not null references exam_positions(id) on delete cascade,
  weight              smallint not null default 0 check (weight between 0 and 10),
  enrolled            boolean not null default false,
  estimated_exam_date date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  primary key (user_id, exam_position_id)
);
create trigger trg_user_targets_updated before update on user_targets
  for each row execute function set_updated_at();
alter table user_targets enable row level security;
create policy owner_user_targets on user_targets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke truncate on user_targets from anon, authenticated;   -- truncate bypasses RLS (SPEC-007)

comment on table courts is 'Courts with IT positions; a court with no exam row has no known IT notice (SPEC-008).';
comment on table positions is 'IT positions by level and specialty (ADR-016).';
comment on table exam_courts is 'Courts of an exam; a unified exam has several (ADR-015).';
comment on table exam_positions is 'A position inside an exam: unit of incidence and of user targets (ADR-016).';
comment on table position_incidences is
  'Topic incidence per exam position. previous_notice rows are copies of an own_notice matrix of the same court '
  'and position, declared in basis_exam_position_id (ADR-016); never estimated.';
comment on column exams.revision is 'Bumped by the administrator on every new or amended notice; read by replanning (SPEC-011).';
comment on table user_targets is
  'Exam positions the user studies for, with a relative weight 0..10 (share = weight / sum, ADR-015). '
  'Enrollment only after the notice is published, checked by the application (SPEC-009).';
```

- **Compatível com o código em produção:** só acrescenta tabelas e colunas e tira `not null` de colunas que o código atual lê nas 14 linhas existentes, que continuam preenchidas. O código atual lê **todos** os concursos (`selectExams`, `readActiveExamOptions`), então qualquer linha nova em `exams` apareceria no mapa e nos pesos. Por isso a ordem de § 5.6: no primeiro `db:push`, o seed traz só os 14 concursos remodelados (e cargos de técnico deles, que o código atual não lê); as "próximas edições" da P-1 e os lotes 1 a 4 só são aplicados **depois** do merge do código com o recorte do CA-14.
- **Seed (gerado):** `exam_boards`, `rubrics`, `courts`, `positions`, `topics`, `subtopics`, `exams` (colunas novas para todos; colunas antigas e `target_weight` só para os 14), `exam_courts`, `exam_positions`, `position_incidences` e, durante a expansão, `incidences` (cópia da matriz do cargo de analista de cada um dos 14). Tudo com `on conflict … do update` e sem `delete`.
- **Chave de subtópico:** durante a expansão, o seed continua casando por `(topic_id, name)` e só preenche `key`, para manter os `id` que questões e cartões já usam. Depois de preenchida em produção, a fase C a torna `not null`, e o seed passa a casar por `(topic_id, key)`. Até lá, subtópico não se renomeia.
- **Remoções:** o seed nunca apaga. Concurso errado é corrigido (situação, fonte); se uma linha precisar mesmo sair, o administrador escreve uma migração explícita, ciente de que `user_targets` cai em cascata (ADR-011) e de que precisa avisar os usuários afetados.
- **Pesos antigos durante a expansão:** `data/catalog/legacy/exams.json` guarda, para os 14 concursos, o peso de `meta.target_weights` e o nome antigo do tribunal (`exams.court`), já públicos na v0.3, e o cargo de onde sai a matriz antiga, para o gerador continuar preenchendo `exams.target_weight` até a contração da SPEC-009. Nenhum valor pessoal novo entra no repositório (R-2). O arquivo sai na fase C.
- **Índices:** chaves primárias e `unique` atendem as leituras por concurso e por cargo; `idx_exam_courts_court` atende o detalhe do tribunal; `idx_position_incidences_topic` atende o mapa por assunto (SPEC-009); `idx_exam_positions_position` atende a busca da base da incidência. `user_targets` lê por `user_id` (prefixo da chave primária).
- **Visões:** nenhuma muda nesta fase. `v_topic_priority` sai na fase C.
- **Fase C (`<timestamp>_contract_legacy_exams.sql`, PR separado, depois da SPEC-009 em produção e coordenado com a contração dela):** `drop view v_topic_priority`; `drop table incidences`; `alter table exams drop column court, drop column position, drop column duration_min, drop column objective, drop column essay, drop column rubric_id`; `alter column status set not null`, `source_url set not null`, `verified_at set not null`; `alter table subtopics alter column key set not null`; as restrições `check` perdem o `status is null or`. `exams.target_weight` sai na contração da SPEC-009; como `v_topic_priority` depende dessa coluna, a contração da SPEC-009 vai na mesma migração da fase C ou depois dela, nunca antes. Recomendação: uma única migração de contração no PR de fechamento da SPEC-009, cobrindo as duas specs.
- **pgTAP:** `catalog.test.sql` (estrutura e `check` dos CA-10 a CA-13 e do CA-28, contagens e coerência do seed do CA-8 e do CA-9, nenhuma base em cadeia); `rls.test.sql` com as 6 tabelas novas nas listas; `schema_constraints.test.sql` com os enums novos.
- **Tipos e docs:** `npm run db:types`; doc 03 (bloco Referência com as tabelas novas, `user_targets` no bloco Usuário, carga inicial com os arquivos e contagens novas, decisões "concurso ≠ cargo" e "incidência com base declarada").

### 5.4 Interface

**`/catalog` — desktop (≥ 1024 px)**
```
┌ casca ─────────┬──────────────────────────────────────────────────────────────┐
│ ⌂ Início       │ Catálogo                      27 tribunais · 31 concursos · 40 cargos │
│ ▱ Mapa do      │ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│   edital       │ [Ramo ▾] [UF ▾] [Nível ▾] [Situação ▾] [Filtrar] Limpar filtros│
│█⌂ Catálogo     │                                                              │
│                │ Justiça do Trabalho                                          │
│                │ TRT-2  Tribunal Regional do Trabalho da 2ª Região · SP       │
│                │        ● Resultado publicado (2025) · 1 cargo               │
│                │ TRT-3  Tribunal Regional do Trabalho da 3ª Região · MG       │
│                │        ○ Previsto · 1 cargo                                 │
│                │ Justiça Estadual                                             │
│                │ TJAC   Tribunal de Justiça do Acre · AC                     │
│                │        Sem edital de TI conhecido · conferido em 02/12/2026 │
└────────────────┴──────────────────────────────────────────────────────────────┘
```
- **Cabeçalho (ADR-013):** `h1` e resumo à direita (`gb-page-header__meta`).
- **Filtros:** `SelectField` em `<form method="get">` (funciona sem JavaScript), botão "Filtrar", link "Limpar filtros", como em `TopicMapFilters`.
- **Lista:** `h2` por ramo; cada tribunal é um `<article>` (`gb-court-card`) com o nome como link para o detalhe; etiqueta de situação `ExamStatusTag` (ícone Lucide + texto: `CalendarClock` previsto/autorizado/banca definida, `FileText` edital publicado, `CircleCheck` prova realizada/resultado), nunca só cor.
- **Detalhe:** cabeçalho com `h1` e etiquetas de esfera e ramo à direita; concursos como seções `h2` ("Concurso de 2022"); tabela de cargos (`gb-position-table`) com `caption`, e em telas estreitas cada cargo vira uma lista de rótulo e valor; links externos com ícone `ExternalLink` e texto oculto "(abre em nova aba)".
- **Estados:** carregando — sem estado (página completa, como a SPEC-004); vazio — `EmptyState` (CA-17, CA-19); erro — `Notice kind="error"` com "Tentar de novo" (CA-19); 404 do detalhe com a página `not-found` existente.
- **Tabela no celular:** a mesma tabela, com o nome da coluna em `data-label` e papéis ARIA explícitos (padrão de `gb-topic-list`), em vez de duplicar o conteúdo num `<dl>`.
- **Contagens:** o cartão do tribunal conta os cargos do concurso que mostra (o mais recente ou, com filtro de situação, o mais recente nessa situação); concurso sem ano vem antes dos com ano; concurso unificado conta uma vez no total.
- **360 px:** filtros em coluna, largura total; cartões em uma coluna; sem rolagem horizontal (CA-20).

### 5.5 Lote 0 e lotes de pesquisa
**Lote 0 (dentro desta spec):**
1. Para cada um dos 14 editais: tribunal em `courts.json` (com `verified_at`), concurso em `exams/<id>.json` com o mesmo `id`, situação atual conferida na fonte, `notice_url`, `source_url`, `verified_at`, e o cargo de analista com o título literal (de `exams.position`), especialidade (as notas da v0.3 registram as escolhas), data da prova e remuneração **quando estiverem no edital lido**, formato da prova (de `objective`, `essay`, `rubric`) e a matriz de `incidence` copiada da v0.3 (`own_notice`).
2. **Técnico de TI:** só quando o edital for relido e trouxer o cargo; o programa é lido no PDF e mapeado nos assuntos, com `source_note` citando a página. Sem releitura, o técnico não entra (nem como "programa não lido"). Se um programa de técnico exigir assunto novo, ele entra pelo fluxo do ADR-016 § 4.
3. **Próxima edição** de cada um dos 14 tribunais (P-1 = sim), menos o TRT-4 enquanto a prova de 31/01/2027 não acontecer: concurso `expected` (ou a situação real, se houver ato oficial), cargo de analista com `incidence_basis` no cargo do lote 0, `source_url` da página de concursos do tribunal ou da notícia que embasa a situação; a página da banca, quando o site do tribunal falha na conferência automática.
4. As notas da v0.3 vão para o `notes` de cada concurso.

**Critério de pronto de cada lote (1 a 4)** — ADR-015 § 2, checklist no PR (CA-25):
| Item | Como se confere |
|---|---|
| Todos os tribunais do lote em `courts.json`, com concurso ou `none_known` | Lista do lote na descrição do PR × `courts.json` |
| Todo concurso com `source_url` e `verified_at`; banca e link do edital conforme a situação | Validação (CA-6) |
| Todo cargo com programa lido tem matriz completa; base só `previous_notice` válida | Validação (CA-7) |
| Gerador e `catalog:check` sem erro | Saída dos comandos colada no PR |
| Amostra conferida pelo dono: 2 concursos por lote (ou todos, se o lote tiver até 3), sorteados | Itens marcados no PR |
| Versão do catálogo e `CHANGELOG.md` atualizados; seed aplicado com `db:push` | Diff e saída do `db:push` |

Lotes: 1 — concursos `authorized` ou `board_defined` com prova prevista em 2026–2027; 2 — TRTs e TRFs restantes; 3 — Justiça Eleitoral (unificado de 2024 e TREs); 4 — superiores, TJDFT, TJs e TJMs (Q-11). Os lotes 1 a 4 só são aplicados depois do merge desta spec (CA-14).

### 5.6 Plano de implantação
1. PR com migração, código, JSON do lote 0 (sem as próximas edições da P-1), gerador e testes; local verde (`lint`, `typecheck`, `test`, `db:test`, `test:int`, `test:e2e`).
2. `npm run backup` (com a `main` em checkout, como no runbook: na branch, o script cobraria tabelas que ainda não existem em produção); `npm run db:push` (migração + seed do lote 0); `npm run db:test:remote`. Checklist: mapa e configurações em produção iguais (código da `main`).
3. Merge; `npm run check:prod`; abrir `/catalog`.
4. PR de dado com as próximas edições (P-1), aplicado pelo `db:push` depois do merge.
5. Dono roda `npm run owner:targets -- --file data/private/owner-targets.json --dry-run`, confere as fatias, e roda sem `--dry-run` contra o remoto.
6. Fase C só depois da SPEC-009 em produção (CA-27).

**Reverter:** "Promote" da implantação anterior; as tabelas novas não afetam o código antigo. Seed com erro: corrigir o JSON e aplicar de novo (idempotente).

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `exam-status`, `program`, `catalog-filters`, `stale-exams`, `ownerTargetShares`; validação do JSON com fixtures inválidas; gerador (saída determinística, sem `delete`, matriz copiada da base); `catalog-check` e `owner-targets` com dependências simuladas; esquema dos filtros | CA-1 a CA-7, CA-22, CA-24, CA-28 |
| Componente | `CatalogView`, `CatalogFilters`, `CourtDetailView`, `ExamStatusTag`, páginas, linha de marca do login | CA-15 a CA-19, CA-21 |
| Integração | Gerador + `db reset` (idempotência, contagens); `catalog-repository`; recorte dos leitores do mapa e das configurações com um concurso novo; script do dono no banco local | CA-8, CA-9, CA-14, CA-23, CA-28 |
| pgTAP | `catalog.test.sql` (estrutura, `check`, seed, sem cadeia), `rls.test.sql` (listas e catálogo da SPEC-007), `schema_constraints.test.sql` (enums) | CA-8 a CA-13, CA-27, CA-28 |
| E2E | **Jornada 14 (nova)**: catálogo, filtros com e sem JavaScript, tribunal sem edital, detalhe com cargos e links, 404, teclado, axe nos dois temas, 360 px; **jornadas 8 e 9** sem alteração (prova do CA-14); **jornada 1** com a linha de marca | CA-14 a CA-18, CA-20, CA-21 |
| Manual | Implantação e checklist de lote | CA-25, CA-26 |

Casos-limite: prova no próprio dia (`isExamOver` falso) e no dia anterior; `verified_at` com 90 e 91 dias; concurso `expected` sem ano e sem banca; concurso unificado com vários tribunais (aparece em cada um); tribunal nacional no filtro por UF; base de incidência em cadeia; matriz com um assunto a menos; todos os pesos 0 no script do dono; usuário B não recebe alvo pelo script de A (CA-23) e não lê `user_targets` de A (CA-13).

## 7. Riscos e alternativas descartadas
**Riscos**
- **Trabalho de pesquisa** (R-11): lotes com critério de pronto; o produto funciona com catálogo parcial.
- **Catálogo envelhece** (R-8): `verified_at`, `catalog:check`, radar mensal no runbook.
- **Os editais atuais já tiveram prova, menos o do TRT-4** (prova em 31/01/2027, inscrições encerradas em 25/11/2026; visto em 2026-12-28 ao montar o lote 0): com a regra "prova realizada sai da prioridade" (ADR-015 § 5), o perfil do dono mapeado para esses cargos não geraria prioridade nenhuma. Por isso a P-1 (aceita) traz a "próxima edição" de cada tribunal, com o programa do edital anterior declarado. Sem ela, o script do dono e o onboarding de qualquer usuário só teriam alvos com edital em andamento.
- **Recorte dos leitores antigos por `incidences`:** é transitório e sai na SPEC-009; se a SPEC-009 atrasar, os lotes 1 a 4 ficam invisíveis no mapa (só no catálogo), o que é o comportamento desejado.
- **Data da prova em dois lugares até a SPEC-009:** a reta final da revisão (SPEC-019) lê `settings.target_exam_date`, ligada ao concurso-alvo antigo; `user_targets.estimated_exam_date` nasce aqui sem consumidor. A SPEC-009, escrita antes da SPEC-019, não prevê a troca nem a saída dessa coluna na contração: precisa ser revista antes de aprovada.
- **Pesos antigos ainda versionados** até a contração (arquivo transitório): os valores já são públicos; nenhum valor novo entra.
- **Aproximação do perfil do dono na escala 0 a 10** (ADR-015 § 6): o `--dry-run` mostra as fatias antes de gravar.
- **Script do dono grava em produção pela conexão do banco:** os mesmos guardas do `db:push` (senha só na sessão, confirmação do projeto) e `set local role authenticated` para a RLS valer.

**Alternativas descartadas**
- **Manter o gerador em Python** (`generate_seed.py`, citado pelo ADR-004): a validação do JSON precisaria ser escrita duas vezes (Python para o gerador, TypeScript para o teste no CI) ou ficaria sem teste no CI. Com o gerador em TypeScript, o mesmo esquema Zod valida, gera e testa. P-3.
- **`user_targets` criada na SPEC-009:** cada spec ficaria dona das próprias tabelas, mas o script do dono (que o ADR-015 põe junto do catálogo) não teria onde gravar, e o arquivo transitório de pesos ficaria mais tempo. A tabela entra aqui sem consumidor no aplicativo; a SPEC-009 a usa.
- **Coluna `it_notice_status` em `courts`:** duplicaria o que a ausência de concurso já diz; a marca fica só no JSON, para validação.
- **Esconder concursos novos pelo `exams.active`:** eles apareceriam como "Inativos" na tabela de pesos da SPEC-005.
- **Apagar no seed o que saiu do JSON:** levaria `user_targets` em cascata sem ninguém perceber.
- **Matriz assunto × cargo na página de catálogo:** com dezenas de cargos, a tabela fica ilegível; o resumo do programa basta para escolher um alvo, e a matriz por alvo é do mapa (SPEC-009).
- **`id` de concurso com o ano (`trt3_2026`):** o ano de um concurso previsto muda; um `id` com ano errado confunde, e trocar o `id` quebra os alvos.

## 8. Perguntas em aberto
| # | Pergunta | Recomendação | Resposta |
|---|---|---|---|
| **Q-9** (bloqueante; análise § 5) | Concurso previsto sem edital novo: qual incidência usar? | (a) a do último edital de TI do mesmo tribunal e cargo, marcada "programa do edital anterior"; senão (b), sem incidência e com aviso (ADR-016 § 2). || (a) + (b) (dono, 2026-12-03) |
| Q-10 (análise § 5) | Abrangência além dos tribunais. | (a) só tribunais, inclusive STF e os TJMs de MG, SP e RS. | (a), pela aceitação do ADR-015 § 1 (dono, 2026-12-28) |
| Q-11 (análise § 5) | Ordem dos lotes. | 0 → 1 (autorizados ou com banca em 2026–2027) → 2 (TRTs e TRFs) → 3 (Eleitoral) → 4 (superiores, TJDFT, TJs, TJMs). | Essa ordem, pela aceitação do ADR-015 § 2 (dono, 2026-12-28) |
| Q-22 (análise § 5) | Remuneração: do edital ou atualizada? | (a) só a do edital, com o ano. | (a), pela aceitação do ADR-015 § 1 (dono, 2026-12-28) |
| **P-1** (bloqueante) | Registrar no lote 0 a **próxima edição** de cada um dos 14 tribunais (`expected`, sem banca, ano anulável, programa do edital anterior) para servir de alvo? Os 14 editais atuais já tiveram prova e, pela regra do ADR-015 § 5, sairiam da prioridade. | **Sim.** A fonte é a página de concursos do tribunal (ou notícia); a incidência é a do edital anterior, declarada. Sem isso, o perfil do dono não gera prioridade. O ADR-015 § 6 fala em mapear para "o cargo correspondente do lote 0"; com a resposta "sim", o mapeamento é para o cargo da próxima edição. | **Sim** (dono, 2026-12-28) |
| P-2 | Na escala 0 a 10 do ADR-015, aceita a aproximação do seu perfil (10, 6, 5, 2 e 1)? | Responder na Q-6 (SPEC-009). Esta spec só grava o que o arquivo local disser. || Sim, respondida na Q-6 (dono, 2026-12-03) |
| P-3 | Gerador em TypeScript no lugar do `generate_seed.py`? | **Sim**, um esquema Zod para validar, gerar e testar no CI. Requer uma nota no ADR-004 (ou no ADR-015) trocando o nome do script. | **Sim** (dono, 2026-12-28) |
| P-4 | Linha de marca do login com "Técnico e Analista" já nesta spec (se o lote 0 tiver algum técnico relido) ou só quando houver técnico no catálogo? | **Quando houver técnico no catálogo**, para não anunciar o que ainda não existe. | **Quando houver técnico no catálogo** (dono, 2026-12-28) |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação, a partir da análise da nova visão e dos ADRs 015 e 016 (propostos). |
| 2026-12-03 | Referências à SPEC-007 ajustadas depois da divisão dela (estrutura na SPEC-007, cadastro na SPEC-015): teste de catálogo agora é o CA-3 de lá; o CAPTCHA no login passa a ser da SPEC-015. |
| 2026-12-28 | Dono responde a P-1 (sim) e aceita os ADRs 015 e 016, o que também responde Q-10, Q-11 e Q-22. Spec conferida contra o código entregue depois de 2026-12-03: taxonomia v0.3 (`court_only`, `recency_window_years` e quem lê o arquivo); jornada E2E passa de 12 a 14; `readReferenceCatalog` entra no recorte do CA-14; risco da data da prova da SPEC-019 registrado. |
| 2026-12-28 | Dono aceita as recomendações da P-3 (gerador em TypeScript) e da P-4 (linha do login só com técnico no catálogo) e aprova a spec. |
| 2026-12-28 | Incluída a chave estável de subtópico (`subtopics.key`, CA-28), que a resposta do dono à P-M9 da SPEC-012 já atribuía a esta spec e o texto não trazia. |
| 2026-12-28 | Ajustes da implementação do banco em § 5.3: link do edital exige situação preenchida (com `status` nulo o `check` deixava passar), `truncate` revogado em `user_targets`, comentário em todas as tabelas; em § 5.6, o backup roda com a `main` em checkout. |
| 2026-12-28 | Recorte do CA-14 estendido ao `questions:load` (`load-target.ts`), apontado pela revisão de código: um concurso com ano e sem `court` interromperia a carga. |
| 2026-12-28 | Lote 0 montado. O TRT-4 2026 ainda não teve prova (31/01/2027), ao contrário do que a P-1 supunha: a próxima edição dele deixa de ser necessária agora (confirmado pelo dono em 2026-12-29). O arquivo transitório vira `legacy/exams.json`, com o nome antigo do tribunal além do peso. Nenhum cargo de técnico entrou: exige ler o programa de cada edital. |
| 2026-12-28 | Página do catálogo: tipo `CatalogView` vira `CatalogListing` (o nome é do componente); UF validada pela lista das 27; tabela de cargos empilhada por CSS no celular; contagens e ordem dos concursos sem ano definidas em § 5.4; só o detalhe lê as matrizes de incidência; o tribunal sem edital do CA-16 é criado pela própria jornada 14, porque o lote 0 não tem nenhum. |
| 2026-12-29 | Scripts `catalog:check` e `owner:targets`: o segundo usa a conexão direta do ADR-026, com consultas parametrizadas, em vez de gerar um texto SQL; o cargo que sai do arquivo sai dos alvos do dono, como o CA-23 pede ("passam a ser as do arquivo"); "sem rede" do CA-24 é quando nenhum servidor responde. Runbook `docs/operacao/catalogo.md`. |
| 2026-12-29 | Próximas edições (P-1) de 13 tribunais. O TRT-3 entra como `authorized` (2027), e não `expected` (exemplo da § 4 ajustado): o Órgão Especial autorizou o concurso em 15/10/2026. Os outros 12 são `expected`: notícia de site de concursos não conta como ato oficial. O TRT-4 fica sem próxima edição até a prova de 31/01/2027 (confirmado pelo dono). Fonte do TJRJ e do TRT-1: página da banca, porque o site do tribunal falha na conferência automática. |
| 2026-12-29 | CA-17 e § 5.4: com o filtro de situação, o cartão mostra o concurso que atende ao filtro (decisão do dono). Com as próximas edições, filtrar por "Resultado publicado" mostraria cartões "Previsto". |
