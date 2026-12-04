# SPEC-012 — Materiais de estudo curados e anotações pessoais

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/materials` (novo), `scripts/`, `data/materials/`, `.github/workflows/`, `design/` · **ADRs relacionados:** ADR-004, ADR-006, ADR-007, ADR-011, ADR-014 (proposto), ADR-015 (proposto), ADR-017 (proposto, política de materiais e resumos)

## 1. Objetivo
Entregar o módulo 9 na forma da nova visão: material de estudo **curado**, mantido pelo administrador como dado de referência (JSON versionado → seed, ADR-017), exibido na tela do assunto só quando aprovado e filtrado pela preferência de formato do usuário, com lacunas declaradas ("sem material") em vez de silêncio. A anotação pessoal sai de `materials` e vira a tabela `notes`, isolada por usuário. A spec cobre também a manutenção: validação do JSON e dos resumos no CI, verificação semanal de links quebrados e o processo de pesquisa em lotes.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Material curado é referência, vem de `data/materials/<topic_id>.json` pelo seed; campos do material; `curation_status` `pending`, `approved`, `rejected`; só o aprovado aparece; registro explícito de "sem material" | ADR-017 §§ 3, 5, 8 | O JSON guarda os três estados, porque o histórico da curadoria (inclusive o que foi rejeitado e por quê) evita repesquisar o mesmo link. O banco recebe só o aprovado (§ 5.3, decisão D-1). |
| Resumo só a partir de fonte oficial ou aberta, com página ou seção por trecho e rótulo "Resumo da IA a partir de <fonte>" (ou "Resumo a partir de <fonte>" sem IA) | ADR-017 § 6; `docs/estudos/nova-visao-analise.md` A-3, C-9 | A validação recusa resumo sem referência em algum trecho e resumo cuja fonte não esteja aprovada ou não tenha licença que permita obra derivada (§ 5.2). A geração do texto (modo manual da IA, ADR-002) é feita pelo administrador fora da aplicação; esta spec trata do formato, da validação e da exibição. |
| Anotação pessoal fica em `notes` | ADR-017; `docs/estudos/nova-visao-analise.md` § 3.4 (glossário: anotação → `note` / `notes`) | Texto simples, sem Markdown, ligado a assunto e, opcionalmente, a subtópico. Link pessoal (inclusive o do caderno da TEC, SPEC-014) também é anotação. |
| O que a IA de um usuário produz é dado pessoal e não vira referência | ADR-017; análise C-13 | Esta spec não tem nenhum caminho de usuário para `materials` ou `summaries`. Só o seed escreve nelas. |
| Referência só leitura para autenticado; dado pessoal com RLS de dono e FK para `auth.users` com `on delete cascade` | ADR-014; análise A-4, A-5 | `materials`, `material_gaps` e `summaries` só com política de `select`. `notes` com `owner_notes`. |
| JSON versionado como fonte; seed gerado e idempotente; seed não se edita à mão | ADR-004; `CLAUDE.md` § Regras inegociáveis | O gerador de materiais remove do banco o que deixou de estar aprovado (sincronização por conjunto de ids), porque um `insert … on conflict` sozinho nunca apaga. |
| Preferência de formato `pdf`, `video` ou `both` no perfil | SPEC-009 (perfil e onboarding; análise § 1.2, linha `settings`) | Esta spec só lê a preferência. Enquanto a SPEC-009 não estiver em produção, a tela mostra todos os formatos (comportamento de `both`). Como `page` entra em cada preferência é a pergunta Q-M2. |
| Ordem das fontes na pesquisa (níveis 1 a 4); fontes proibidas; desempate | ADR-017 § 2 | Citada, não repetida aqui. O nível vira o campo `source_tier` e ordena a lista na tela. Link que exige login é proibido; como não há como validar isso automaticamente, entra no checklist do curador. O processo (§ 3, item 9) só acrescenta lotes, registro de data e conferência humana. |
| Aprovação = merge do PR pelo dono; nenhum `approved` sem conferência humana, mesmo com pesquisa feita por IA | ADR-017 §§ 4, 5 | Proposta de agente entra como `pending`; o dono confere e muda para `approved` no próprio PR antes do merge. |
| Subtópico precisa de chave textual estável antes de os materiais apontarem para ele | ADR-017 § Consequências | Hoje `subtopics.id` é `uuid` gerado no banco e o seed casa por `(topic_id, name)`. Esta spec exige a chave `subtopics.key` (decisão D-3, § 5.3), entregue pela SPEC-008 ou, se ela não a trouxer, por esta spec. |
| Ordem de prioridade dos lotes | ADR-015 (pesos começam em zero); análise R-11 | Sem peso padrão de produto, a prioridade do usuário não serve para ordenar a pesquisa. Proposta: incidência agregada no catálogo (Q-M4). |
| Atos oficiais não têm proteção autoral | Lei 9.610/1998, art. 8º, IV | Base para aceitar como fonte de resumo lei, resolução, norma do CNJ e documento técnico oficial de órgão público. Normas ISO/ABNT **não** são atos oficiais e não servem de fonte de resumo (§ 7). Conferir a redação do artigo antes de citar em texto público. |
| Domínio puro, camadas, Zod em toda entrada, Markdown sanitizado | `docs/06-padroes-de-codigo.md` | O esquema Zod do JSON fica num arquivo sem dependência de Next ou Supabase, usado pelo gerador, pelo `materials:check` e pelos testes. |
| Componente novo entra em `design/` antes do código; AA, teclado, 360 px | `docs/05-identidade-visual.md`; doc 06 § Interface | Lista de materiais, item de material, aviso de lacuna e cartão de resumo são componentes novos. |
| Repositório público, sem segredo no GitHub Actions | `docs/02-arquitetura.md` § Implantação; ADR-008 | O workflow agendado usa só o `GITHUB_TOKEN` automático, com `issues: write`. |

## 3. Escopo
**Dentro:**
1. **Reestruturação de `materials`** de tabela pessoal para referência, mais as tabelas de referência `material_gaps` e `summaries` e a tabela pessoal `notes` (§ 5.3). **Premissa a conferir (P-M0):** `materials` está vazia em produção e nenhum código da aplicação a lê. A segunda parte foi conferida neste rascunho (só `supabase/tests/rls.test.sql`, `schema_constraints.test.sql` e os tipos gerados citam a tabela). A primeira precisa ser conferida pelo dono com `select count(*) from materials;` no editor SQL do painel do Supabase de produção (só leitura), antes do `db:push`. A migração tem uma guarda que falha se a tabela tiver linhas.
2. **Esquema do JSON** `data/materials/<topic_id>.json` (§ 5.2), com validação Zod, checagens cruzadas com a taxonomia e teste que valida todos os arquivos reais no `npm test` (e, por consequência, no CI).
3. **Resumos** em `data/materials/summaries/<summary_id>.md`, com cabeçalho YAML (fonte, licença, referência por seção) e validação.
4. **Gerador do seed de materiais** em TypeScript (`scripts/generate-materials-seed.ts`) que grava `supabase/seeds/materials.sql` só com o aprovado e sincroniza por conjunto de ids (D-1, D-2).
5. **`npm run materials:check`**: verificação de links (HEAD, com GET de reserva) com tempo limite, concorrência baixa, sem segredo, e lista de conferências vencidas.
6. **Workflow agendado semanal** (`.github/workflows/materials-check.yml`) que abre ou atualiza uma issue com os links quebrados e a fecha quando não houver nenhum; e o job `materials-links` no CI dos PRs que alteram `data/materials/**`, só com os links novos ou alterados (ADR-017 § 4).
7. **Tela do assunto** (`/topics/[topicId]`, SPEC-004) ganha a seção "Materiais" (aprovados, filtrados pela preferência, agrupados por subtópico, com "sem material" e "ainda não pesquisado" distintos), a seção "Resumos" e a seção "Minhas anotações" (criar, editar, apagar).
8. **Ação de anotação** (`'use server'`) com Zod, limites de tamanho e de quantidade por usuário (análise R-14).
9. **Processo de pesquisa e curadoria em lotes**, documentado em `docs/operacao/curadoria-de-materiais.md`: lotes por prioridade (Q-M4), a ordem de fontes do ADR-017, o pesquisador (agente `sonnet` com busca na web, ou o próprio administrador) **abre cada link e confere** título, autor, formato, duração ou páginas, idioma, licença e se o conteúdo cobre o subtópico; registra `verified_at`; proposta de agente entra como `pending`; o dono confere e muda para `approved` ou `rejected` no PR, e a aprovação vale com o merge (ADR-017 § 5). Critério de pronto do lote: todo subtópico do lote tem pelo menos um material aprovado **ou** um registro `no_material` com data.
10. Documentação na implementação: doc 01 (módulo 9), doc 03 (tabelas, carga inicial), doc 05 (componentes), doc 07 (testes e jornada nova), doc 08 (termos novos), `docs/operacao/` (curadoria e reativação do workflow), `CHANGELOG.md`.

**Fora (fica para depois):**
- Cartões de conceito gerados a partir de resumo aprovado (Q-13 da análise; SPEC-010 ou spec do módulo 3).
- Mapa mental (Markmap) dos resumos.
- Tela de administração da curadoria (o administrador edita o JSON; ADR-014).
- Sugestão de material por usuário pela interface (Q-M6).
- Envio de material ou arquivo (upload). O Gabarita só guarda link, nunca cópia de material de terceiros (análise R-10).
- Marcar material como "estudado" ou avaliar material (dado pessoal novo; spec própria se o dono quiser).
- Link do caderno da TEC: o armazenamento é uma anotação desta spec, mas a receita e o campo ficam na SPEC-014.

## 4. Critérios de aceite

### 4.1 Validação do JSON e dos resumos (domínio puro)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado um arquivo `data/materials/redes.json` válido (2 materiais aprovados, 1 pendente, 1 rejeitado com motivo, 1 registro `no_material`), quando chamo `validateMaterialsFile(content, fileName, taxonomy, today)`, então devolve `{ ok: true }` com os 5 itens normalizados. | unitário |
| CA-2 | Dado `topic_id` diferente do nome do arquivo (`redes.json` com `"topic_id": "seg_infra"`), ou `topic_id` inexistente na taxonomia, ou `subtopic_key` que não é chave de subtópico desse assunto na taxonomia, quando valido, então é recusado com a mensagem que cita o arquivo, o índice do item e o campo (ex.: "redes.json, materials[3].subtopic_key: 'ospf' não é subtópico de redes"); `source_tier` fora de 1 a 4 ou `language` fora de `pt`, `en`, `es` também é recusado. | unitário |
| CA-3 | Dado um material com `url` em `http://`, com credenciais (`https://u:p@host`), com espaço ou com mais de 2.048 caracteres, quando valido, então é recusado com mensagem por campo; `https://` válido passa. | unitário |
| CA-4 | Dado `type: "video"` sem `duration_min`, ou `type: "pdf"` sem `pages`, ou `duration_min` ≤ 0, quando valido, então é recusado; `type: "page"` sem duração nem páginas passa. | unitário |
| CA-5 | Dado um material `approved` sem `verified_at`, ou com `verified_at` depois de `today` (data injetada), ou um `rejected` sem `rejection_reason`, quando valido, então é recusado. | unitário |
| CA-6 | Dado dois materiais com o mesmo `id` em arquivos diferentes, ou a mesma `url` (após normalização: host em minúsculas, sem barra final, sem `utm_*`) duas vezes no mesmo subtópico (ADR-017 § 3), quando valido o conjunto (`validateMaterialsCatalog`), então é recusado citando os dois lugares. | unitário |
| CA-7 | Dado um registro `no_material` para o subtópico `vlan` e tipo `video`, e um material `approved` de `video` para o mesmo subtópico, quando valido, então é recusado ("contradição: há vídeo aprovado para VLAN"); com o material `pending`, passa. | unitário |
| CA-8 | Dado um resumo com cabeçalho válido e três seções `##`, em que uma não tem entrada em `sections` ou tem `ref` vazia, quando chamo `validateSummary`, então é recusado com "seção 'Endereçamento IPv6' sem referência de página ou seção da fonte". Texto antes da primeira seção `##` também é recusado. | unitário |
| CA-9 | Dado um resumo cuja `source_material_id` não existe, está `pending` ou `rejected`, ou cuja fonte tem licença fora de `DERIVATIVE_ALLOWED_LICENSES` (ex.: `cc_by_nd`, `free_access_all_rights_reserved`), quando valido, então é recusado com o motivo. | unitário |
| CA-10 | Dado um resumo válido, quando calculo `summaryLabel(summary, source)`, então devolve "Resumo da IA a partir de <título da fonte>" (ex.: "Resumo da IA a partir de Resolução CNJ nº 370/2021") quando `generated_with` é `ai_manual` ou `ai_api`, e "Resumo a partir de <título da fonte>" quando é `admin` (ADR-017 § 6). | unitário |
| CA-11 | Dado todos os arquivos reais de `data/materials/` e `data/materials/summaries/`, quando o teste `materials-data.test.ts` roda no `npm test`, então todos passam na validação; um arquivo inválido faz o CI falhar. | unitário (CI) |

### 4.2 Gerador do seed
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-12 | Dado uma fixture com materiais `approved`, `pending` e `rejected`, quando gero o SQL, então só os aprovados aparecem em `insert`, e o SQL termina com `delete from materials where id <> all(array[…ids aprovados…])`; o mesmo vale para `summaries` (só resumo aprovado com fonte aprovada) e `material_gaps` (só registros válidos). | unitário |
| CA-13 | Dado o banco local semeado com um material aprovado `redes--rfc-8200`, quando ele passa a `rejected` no JSON, gero o seed de novo e o aplico, então a linha some de `materials` e o resumo que o usava como fonte some de `summaries`; aplicar o mesmo seed duas vezes não muda nada (idempotente). | integração |
| CA-14 | Dado um material cujo `subtopic_key` foi removido ou trocado na taxonomia sem atualizar o JSON de materiais, quando gero o seed, então a validação (CA-2) falha antes de gravar o arquivo, com código de saída diferente de 0. | unitário |

### 4.3 Banco
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-15 | Dado a migração aplicada sobre um `materials` vazio, então `materials` tem a estrutura de § 5.3 (chave `id text`, `topic_id` com FK e `on delete cascade`, `url` com `check` de `https://`, `check` de duração para vídeo e de páginas para PDF, `source_tier` entre 1 e 4), RLS ativa, uma única política, de `select` para `authenticated`, e nenhuma de escrita; o enum `material_type` passa a ter exatamente `pdf`, `video` e `page`; `subtopics.key` existe, é `not null` e única por assunto. | pgTAP |
| CA-16 | Dado `materials` com uma linha antes da migração, quando a migração roda, então ela falha com a mensagem "materials is not empty" e nada muda (transação desfeita). | pgTAP (ou teste de migração em banco local descartável) |
| CA-17 | Dado um usuário autenticado, quando tenta `insert`, `update` ou `delete` em `materials`, `material_gaps` ou `summaries`, então nenhuma linha é afetada ou a operação falha por RLS; o anônimo não lê nada. | pgTAP |
| CA-18 | Dado os usuários A e B, quando A cria anotações e B consulta, atualiza ou apaga `notes`, então B não vê nem altera nada de A; B não insere anotação com `user_id` de A; o anônimo não lê nada; apagar A em `auth.users` apaga as anotações dele (`on delete cascade`). | pgTAP |
| CA-19 | Dado `notes`, então `body` vazio ou com mais de 5.000 caracteres falha com `23514`; `kind = 'link'` sem `url`, ou com `url` fora de `https://`, falha; `updated_at` muda por gatilho. | pgTAP |
| CA-20 | Dado o `rls.test.sql` e `scripts/public-tables.test.ts`, então eles cobrem as tabelas novas (`material_gaps`, `summaries`, `notes`) e a nova forma de `materials` (referência, não mais pessoal). | pgTAP + unitário |

### 4.4 Exibição na tela do assunto
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-21 | Dado materiais do assunto `redes` nos três estados no JSON, quando o seed é aplicado e o usuário abre `/topics/redes`, então só os aprovados aparecem; nenhum título de pendente ou rejeitado aparece no HTML da página. | E2E + integração |
| CA-22 | Dado a lista de materiais aprovados de um assunto e a preferência `video`, quando chamo `selectMaterialsForDisplay(materials, gaps, subtopics, preference)`, então cada subtópico mostra primeiro os vídeos, ordenados por `source_tier` e depois `sort_order`; os de outro formato vão para "Outros formatos (N)", recolhido; com `both`, todos aparecem juntos na ordem `sort_order`; sem preferência (SPEC-009 ausente), comporta-se como `both`. | unitário + componente |
| CA-23 | Dado um subtópico sem material aprovado e **com** registro `no_material` de 2026-11-20, quando a tela renderiza, então mostra "Sem material de referência para este subtópico. Pesquisado em 20/11/2026." (texto do ADR-017 § 3) com ícone e texto, e a nota do que foi procurado num `<details>`; dado um subtópico sem material e **sem** registro, então mostra "Ainda não pesquisado."; os dois estados são distintos no texto, não só na cor. | unitário + componente |
| CA-24 | Dado a preferência `video` e um subtópico só com PDF aprovado e registro `no_material` para `video`, quando renderiza, então mostra "Sem vídeo de referência. Pesquisado em <data>." seguido de "Outros formatos (1)". | componente |
| CA-25 | Dado um material na tela, então aparecem título, autor ou fonte, formato com ícone e texto ("Vídeo", "PDF", "Página"), idioma ("Em inglês" quando não é português), duração ("42 min") ou páginas ("118 p."), "Conferido em <data>" e o link abre em nova aba com `rel="noopener noreferrer"` e o texto "(abre em nova aba)" para leitor de tela. | componente |
| CA-26 | Dado um resumo aprovado, quando exibido, então o rótulo "Resumo da IA a partir de <fonte>" aparece antes do texto, cada seção mostra a referência ("Fonte: p. 12–14" ou "Fonte: § 3.2") com link para a fonte, e o Markdown é renderizado sanitizado (um `<script>` ou `javascript:` no `.md` não chega ao HTML). | componente |
| CA-27 | Dado um assunto sem nenhum material, resumo ou registro, quando a seção renderiza, então mostra o estado vazio "Ainda não há materiais curados para este assunto." sem erro. Dado falha na leitura, então mostra "Não foi possível carregar os materiais. Tente de novo em instantes." e o resto do detalhe do assunto continua visível. | componente + integração (cliente simulado) |

### 4.5 Anotações
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-28 | Dado o usuário em `/topics/redes`, quando escreve uma anotação de texto (com subtópico opcional) e salva, então ela aparece em "Minhas anotações" com a data; editar e apagar (com confirmação) funcionam; o formulário funciona sem JavaScript. | E2E + componente |
| CA-29 | Dado a entrada da ação, quando o esquema `noteInputSchema` lê corpo vazio, só espaços, com mais de 5.000 caracteres, `topicId` fora de `^[a-z0-9_]{1,64}$`, `subtopicId` que não pertence ao assunto, ou link sem `https://`, então recusa com mensagem por campo sem tocar o banco. | unitário + integração |
| CA-30 | Dado um usuário com [500] anotações, quando tenta criar a 501ª, então recebe "Você atingiu o limite de 500 anotações. Apague alguma para criar outra." e nada é gravado. | integração |
| CA-31 | Dado uma anotação com `<b>` ou `javascript:` no texto, quando exibida, então aparece como texto literal (sem interpretar HTML) e quebras de linha são preservadas. | componente |

### 4.6 Verificação de links e workflow
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-32 | Dado `fetch` injetado, quando `checkLinks` verifica URLs que respondem 200, 301→200, 404, 410, erro de DNS e tempo esgotado, então classifica como `ok`, `ok` (com o destino final informado), `broken`, `broken`, `broken` e `uncertain`; HEAD com 405 ou 501 repete com GET (só cabeçalhos, corpo descartado); 403, 429 e redirecionamento para outro domínio são `uncertain`, não `broken`. | unitário |
| CA-33 | Dado o `checkLinks`, então cada requisição tem tempo limite de [10] s, no máximo [4] em paralelo e no máximo [1] por host ao mesmo tempo, `User-Agent` genérico sem dado pessoal e nenhum cabeçalho de autenticação; o script não lê variável de ambiente nem segredo. | unitário |
| CA-34 | Dado materiais `approved` e as fontes dos resumos (ADR-017 § 4; `--include-pending` acrescenta os pendentes, para o curador), quando `npm run materials:check` roda, então verifica todos, imprime a lista de `broken` e `uncertain` com arquivo, id e status, lista os aprovados com `verified_at` há mais de [180] dias como "conferência vencida", e sai com código 1 se houver algum `broken` em aprovado. | unitário (executor e `fetch` injetados) |
| CA-35 | Dado o workflow agendado com um link aprovado quebrado, quando roda, então abre uma issue com o rótulo `materials-check` listando arquivo, id, URL e status (só URLs públicas, nenhum dado de usuário); se já houver uma issue aberta com o rótulo, atualiza o corpo em vez de abrir outra; se não houver link quebrado e a issue estiver aberta, comenta e fecha. | revisão do workflow + teste unitário do montador do corpo da issue |
| CA-36 | Dado o workflow, então ele tem `schedule` semanal e `workflow_dispatch`, `permissions` restritas a `contents: read` e `issues: write`, ações fixadas por SHA, `persist-credentials: false` e nenhum `secrets.*` além do `GITHUB_TOKEN` automático. | revisão (`revisor-codigo`) + teste que lê o YAML |
| CA-37a | Dado um PR que altera `data/materials/**`, quando o CI roda, então o job `materials-links` executa `materials:check --changed-only` só sobre os links novos ou alterados no diff (ADR-017 § 4) e falha com `broken`; `uncertain` só aparece no resumo do job. | revisão do workflow + unitário do filtro de diff |
| CA-37 | Dado um link aprovado marcado como quebrado na issue, então o runbook de curadoria orienta corrigir a URL ou mudar para `rejected` em até [7] dias; enquanto isso, o material continua visível (o CI não escreve no banco). | revisão do runbook |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/materials/domain/materials-schema.ts` (+ `.test.ts`) | Criar | Esquemas Zod do JSON e do cabeçalho do resumo; constantes `MATERIAL_TYPES`, `SOURCE_TIERS`, `CURATION_STATUSES`, `MATERIAL_LICENSES`, `DERIVATIVE_ALLOWED_LICENSES` (CA-1 a CA-9) |
| domain | `src/modules/materials/domain/validate-materials.ts` (+ `.test.ts`) | Criar | `validateMaterialsFile`, `validateMaterialsCatalog`, `validateSummary`, `normalizeUrl` (checagens cruzadas com a taxonomia) |
| domain | `src/modules/materials/domain/display.ts` (+ `.test.ts`) | Criar | `selectMaterialsForDisplay`, `summaryLabel` (CA-10, CA-22 a CA-24) |
| domain | `src/modules/materials/domain/link-check.ts` (+ `.test.ts`) | Criar | `classifyResponse`, `isVerificationStale` (puros; CA-32, CA-34) |
| domain | `src/modules/materials/domain/index.ts` | Criar | Reexporta só funções e tipos puros |
| data | `src/modules/materials/data/materials-repository.ts` (+ `.int.test.ts`) | Criar | `readTopicMaterials(client, topicId)`: materiais, lacunas e resumos do assunto |
| data | `src/modules/materials/data/notes-repository.ts` (+ `.int.test.ts`) | Criar | `listNotes`, `countNotes`, `insertNote`, `updateNote`, `deleteNote` (filtram também por `user_id`) |
| actions | `src/modules/materials/actions/note-schema.ts` (+ `.test.ts`) | Criar | `noteInputSchema` (CA-29) |
| actions | `src/modules/materials/actions/note-actions.ts` (+ `.int.test.ts`) | Criar | `'use server'`: `saveNote`, `deleteNote` (CA-28 a CA-30) |
| actions | `src/modules/materials/actions/get-topic-materials.ts` | Criar | Leitor de servidor sem `'use server'` (doc 06): junta repositório, preferência (pelo `index.ts` de `settings`) e `selectMaterialsForDisplay` |
| components | `src/modules/materials/components/TopicMaterialsSection.tsx` (+ `.test.tsx`) | Criar | Seção "Materiais" por subtópico, "Outros formatos", lacunas, estados vazio e erro |
| components | `src/modules/materials/components/SummaryCard.tsx` (+ `.test.tsx`) | Criar | Rótulo, seções com referência, Markdown sanitizado |
| components | `src/modules/materials/components/NotesSection.tsx`, `NoteForm.tsx` (+ testes) | Criar | Lista e formulário de anotações (`useActionState`, doc 06 § Interface) |
| módulo | `src/modules/materials/index.ts` | Criar | `getTopicMaterials`, `TopicMaterialsSection`, `NotesSection`, tipos públicos |
| app | `src/app/(app)/topics/[topicId]/page.tsx` | Alterar | Compõe as seções do módulo `materials` abaixo do detalhe (SPEC-004) |
| shared/ui | `MaterialItem.tsx`, `GapNotice.tsx` (+ testes) | Criar | Componentes do design system (registrados antes em `design/`) |
| design | `design/components.css`, `docs/05-identidade-visual.md` | Alterar | `gb-material-list`, `gb-material`, `gb-material__meta`, `gb-gap`, `gb-summary`, `gb-summary__ref`, `gb-notes` |
| scripts | `scripts/generate-materials-seed.ts` (+ `.test.ts`, `.int.test.ts`) | Criar | Lê e valida `data/materials/`, grava `supabase/seeds/materials.sql` (CA-12 a CA-14) |
| scripts | `scripts/check-materials.ts` (+ `.test.ts`) | Criar | `materials:check` com `fetch` injetado (CA-32 a CA-34) |
| scripts | `scripts/materials-issue.ts` (+ `.test.ts`) | Criar | Monta título e corpo da issue a partir do relatório (CA-35) |
| config | `package.json` | Alterar | Scripts `materials:seed` e `materials:check` |
| config | `supabase/config.toml` | Alterar | `sql_paths = ["./seed.sql", "./seeds/*.sql"]` (ordem: taxonomia antes de materiais) |
| CI | `.github/workflows/materials-check.yml` | Criar | Agendado semanal + manual (CA-35, CA-36) |
| CI | `.github/workflows/ci.yml` | Alterar | Job `materials-links` com filtro `paths: data/materials/**` (CA-37a); o job `verify` não muda |
| dados | `data/materials/<topic_id>.json`, `data/materials/summaries/*.md`, `data/materials/README.md` | Criar | Lotes de curadoria; README com o formato |
| banco | `supabase/migrations/<timestamp>_reference_materials_and_notes.sql` | Criar | § 5.3 |
| testes | `supabase/tests/materials.test.sql`; `rls.test.sql`, `schema_constraints.test.sql` | Criar/Alterar | CA-15 a CA-20 |
| testes | `src/modules/materials/domain/materials-data.test.ts` | Criar | CA-11 |
| testes | `tests/e2e/journey-NN-materials.spec.ts`, `tests/e2e/pages/TopicDetailPage.ts` | Criar/Alterar | CA-21, CA-28 |
| docs | `docs/operacao/curadoria-de-materiais.md` | Criar | Processo de lotes, conferência, reação à issue, reativação do workflow |

### 5.2 Contratos

**Formato de `data/materials/<topic_id>.json`:**
```json
{
  "schema_version": 1,
  "topic_id": "redes",
  "materials": [
    {
      "id": "redes--rfc-8200-ipv6",
      "title": "RFC 8200 — Internet Protocol, Version 6 (IPv6) Specification",
      "author": "S. Deering, R. Hinden",
      "source": "IETF",
      "url": "https://www.rfc-editor.org/rfc/rfc8200",
      "type": "page",
      "source_tier": 1,
      "subtopic_key": "ipv6",
      "language": "en",
      "duration_min": null,
      "pages": null,
      "license": "other_open",
      "license_url": "https://trustee.ietf.org/license-info",
      "verified_at": "2026-12-03",
      "curation_status": "approved",
      "rejection_reason": null,
      "sort_order": 10
    }
  ],
  "no_material": [
    { "subtopic_key": "vlan", "types": ["video"], "verified_at": "2026-12-03", "note": "Procurado nos níveis 1 a 3 do ADR-017; só há vídeo de cursinho pago." }
  ]
}
```
`subtopic_key: null` prende o material ao assunto inteiro. A licença do exemplo é ilustrativa: a licença real de cada fonte é conferida pelo curador. Os exemplos são ilustrativos: nenhum link deste rascunho foi conferido.

```ts
// src/modules/materials/domain/materials-schema.ts
export const MATERIAL_TYPES = ['pdf', 'video', 'page'] as const;
export const SOURCE_TIERS = [1, 2, 3, 4] as const; // ADR-017 § 2
export const CURATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const MATERIAL_LANGUAGES = ['pt', 'en', 'es'] as const; // ADR-017 § 3
export const MATERIAL_LICENSES = [
  'official_act',                    // Lei 9.610/98, art. 8º, IV
  'public_domain',
  'cc_by', 'cc_by_sa', 'cc_by_nc', 'cc_by_nc_sa', 'cc_by_nd', 'cc_by_nc_nd',
  'other_open',                      // own open license; license_url required
  'free_access_all_rights_reserved', // free to read, link only
] as const;
/** Licenses whose source may be summarized by AI (ADR-017). Pending Q-M3 for NC. */
export const DERIVATIVE_ALLOWED_LICENSES = [
  'official_act', 'public_domain', 'cc_by', 'cc_by_sa', 'cc_by_nc', 'cc_by_nc_sa', 'other_open',
] as const;

const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{2,79}$/);
const isoDate = z.iso.date();
const httpsUrl = z.url({ protocol: /^https$/ }).max(2048)
  .refine((u) => !new URL(u).username && !new URL(u).password, 'URL não pode ter credenciais');

export const materialEntrySchema = z.object({
  id: slug,
  title: z.string().trim().min(3).max(200),
  author: z.string().trim().max(200).nullable(),
  source: z.string().trim().min(2).max(120),
  url: httpsUrl,
  type: z.enum(MATERIAL_TYPES),
  source_tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  subtopic_key: z.string().regex(/^[a-z0-9_]{1,64}$/).nullable(),
  language: z.enum(MATERIAL_LANGUAGES),
  duration_min: z.number().int().positive().max(1200).nullable(),
  pages: z.number().int().positive().max(5000).nullable(),
  license: z.enum(MATERIAL_LICENSES),
  license_url: httpsUrl.nullable(),
  verified_at: isoDate.nullable(),
  curation_status: z.enum(CURATION_STATUSES),
  rejection_reason: z.string().trim().min(3).max(300).nullable(),
  sort_order: z.number().int().min(0).max(9999).default(100),
}).strict()
  .refine((m) => m.type !== 'video' || m.duration_min !== null, { path: ['duration_min'] })
  .refine((m) => m.type !== 'pdf' || m.pages !== null, { path: ['pages'] })
  .refine((m) => m.curation_status !== 'approved' || m.verified_at !== null, { path: ['verified_at'] })
  .refine((m) => m.curation_status !== 'rejected' || m.rejection_reason !== null, { path: ['rejection_reason'] })
  .refine((m) => !['cc_by', 'cc_by_sa', 'cc_by_nc', 'cc_by_nc_sa', 'cc_by_nd', 'cc_by_nc_nd', 'other_open'].includes(m.license) || m.license_url !== null, { path: ['license_url'] });

export const noMaterialEntrySchema = z.object({
  subtopic_key: z.string().regex(/^[a-z0-9_]{1,64}$/).nullable(),
  types: z.array(z.enum(MATERIAL_TYPES)).min(1).default(['pdf', 'video', 'page']), // extension of ADR-017: gap per type
  verified_at: isoDate,
  note: z.string().trim().min(3).max(300), // what was searched (ADR-017 § 3)
}).strict();

export const materialsFileSchema = z.object({
  schema_version: z.literal(1),
  topic_id: z.string().regex(/^[a-z0-9_]{1,64}$/),
  materials: z.array(materialEntrySchema).max(300),
  no_material: z.array(noMaterialEntrySchema).max(300),
}).strict();

/** YAML header of data/materials/summaries/<id>.md. */
export const summaryHeaderSchema = z.object({
  id: slug,
  topic_id: z.string().regex(/^[a-z0-9_]{1,64}$/),
  subtopic_key: z.string().regex(/^[a-z0-9_]{1,64}$/).nullable(),
  title: z.string().trim().min(3).max(200),
  source_material_id: slug,
  generated_with: z.enum(['ai_manual', 'ai_api', 'admin']),
  sections: z.array(z.object({
    heading: z.string().trim().min(1).max(160),
    ref: z.string().trim().min(1).max(60), // "p. 12–14", "§ 3.2", "art. 5º"
  }).strict()).min(1).max(40),
  verified_at: isoDate.nullable(),
  curation_status: z.enum(CURATION_STATUSES),
}).strict();
```

```ts
// src/modules/materials/domain/validate-materials.ts
export type Taxonomy = ReadonlyMap<string /* topic_id */, ReadonlySet<string> /* subtopic keys */>;
export type ValidationIssue = { file: string; path: string; message: string };
export type Validated<T> = { ok: true; value: T } | { ok: false; issues: ValidationIssue[] };

export function validateMaterialsFile(raw: unknown, fileName: string, taxonomy: Taxonomy, today: string): Validated<MaterialsFile>;
export function validateMaterialsCatalog(files: readonly MaterialsFile[]): Validated<MaterialsCatalog>;
export function validateSummary(markdown: string, fileName: string, catalog: MaterialsCatalog, taxonomy: Taxonomy, today: string): Validated<Summary>;
export function normalizeUrl(url: string): string;

// src/modules/materials/domain/display.ts
export type FormatPreference = 'pdf' | 'video' | 'both';
export type SubtopicMaterials = {
  subtopicId: string | null;
  subtopicName: string | null;
  preferred: MaterialView[];
  others: MaterialView[];
  gap: { kind: 'searched_none'; types: MaterialType[]; verifiedAt: string; note: string } | { kind: 'not_researched' } | null;
};
export function selectMaterialsForDisplay(
  materials: readonly MaterialView[], gaps: readonly MaterialGapView[],
  subtopics: readonly { id: string; key: string; name: string; sortOrder: number }[],
  preference: FormatPreference | null,
): SubtopicMaterials[];
export function summaryLabel(sourceTitle: string, generatedWith: 'ai_manual' | 'ai_api' | 'admin'): string;

// src/modules/materials/domain/link-check.ts
export type LinkStatus = { kind: 'ok'; finalUrl: string } | { kind: 'broken'; reason: string } | { kind: 'uncertain'; reason: string };
export function classifyResponse(result: { status: number } | { error: 'dns' | 'refused' | 'timeout' | 'tls' | 'other' }): LinkStatus;
export function isVerificationStale(verifiedAt: string, today: string, maxDays: number): boolean;

// src/modules/materials/actions/note-schema.ts
export const noteInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), topicId, subtopicId: z.uuid().nullable(), body: z.string().trim().min(1).max(5000) }),
  z.object({ kind: z.literal('link'), topicId, subtopicId: z.uuid().nullable(), url: httpsUrl, body: z.string().trim().max(500).nullable() }),
]);
```
O gerador e o `materials:check` importam os esquemas por caminho relativo a partir de `scripts/` (como os demais scripts em TypeScript rodados por `node`), sem passar pelo `index.ts` do módulo.

**Exporta (`src/modules/materials/index.ts`):** `getTopicMaterials`, `TopicMaterialsSection`, `NotesSection`, `saveNote`, `deleteNote` (as ações chegam aos formulários como *prop*, doc 06) e os tipos `SubtopicMaterials`, `SummaryView`, `NoteView`.

### 5.3 Banco

**Decisão D-1 — seed só com o aprovado (recomendada) × seed com tudo e filtro no banco.**

| Critério | Só aprovado no seed (recomendado) | Tudo no seed, RLS ou visão mostra só aprovado |
|---|---|---|
| Garantia de "pendente nunca aparece" | Estrutural: a linha não existe no banco de produção | Depende de toda leitura passar pela política ou pela visão; um `select` direto numa tabela sem a política certa vaza |
| RLS | `select using (true)`, igual às demais tabelas de referência (ADR-014) | `select using (curation_status = 'approved')`, uma exceção à regra das referências, com pgTAP próprio |
| Rejeitar um material já publicado | O gerador precisa apagar o que saiu do conjunto (sincronização por ids, D-2) | Só muda a coluna; nada é apagado |
| Espaço no banco (500 MB, análise R-4) | Mínimo | Guarda também pendentes e rejeitados (pequeno, mas inútil para o usuário) |
| Prévia do pendente na aplicação | Não há; o curador confere abrindo o link, que é o que importa | Possível no banco local |
| Sigilo | Igual nos dois: o JSON no repositório público já mostra tudo | Igual |

Recomendação: **só aprovado no seed**, com sincronização por conjunto de ids. O banco não tem coluna `curation_status`; ela existe só no JSON.

**Decisão D-2 — gerador em TypeScript, arquivo de seed separado.** O esquema Zod é o mesmo da validação no CI e do `materials:check`; reescrevê-lo em Python duplicaria a regra e não teria teste no CI (o `generate_seed.py` não tem teste e o CI não roda Python). O seed de materiais vai para `supabase/seeds/materials.sql`, depois de `seed.sql` em `sql_paths`, porque depende dos subtópicos. Conferir na implementação que `supabase db push --include-seed` aplica todos os arquivos de `sql_paths` (a SPEC-002 só testou um arquivo). Coordenar com a SPEC-008, que também muda o gerador. **Divergência com o ADR-017 § 5**, que diz "o gerador do seed (`scripts/generate_seed.py`) passa a ler `data/materials/`": esta spec propõe outro gerador, em TypeScript. O princípio do ADR (JSON → seed idempotente) é mantido; muda só a ferramenta (P-M8).

**Migração** `supabase/migrations/<timestamp>_reference_materials_and_notes.sql` (depois das migrações da SPEC-007 e da SPEC-008):

1. Guarda: `do $$ begin if exists (select 1 from materials) then raise exception 'materials is not empty: move personal rows to notes first (SPEC-012 § 5.3)'; end if; end $$;`
2. Contração e expansão no mesmo arquivo. Expandir e depois contrair (doc 06 § Banco) existe para não quebrar o código em produção. Como nenhum código lê `materials` e a guarda garante que a tabela está vazia, os dois passos cabem numa migração só, sem janela de incompatibilidade. Se a guarda disparar, o plano B tem dois passos: (a) migração que copia as linhas `type = 'note'` para `notes` e renomeia a tabela antiga para `legacy_personal_materials`; (b) esta migração; (c) a tabela legada sai numa contração posterior, depois de o dono decidir o destino de resumos e links pessoais (P-M0).
3. `drop table materials; drop type material_type;`
4. `create type material_type as enum ('pdf', 'video', 'page');` (o mesmo nome, com o significado novo do ADR-017 § 8) e `create type note_kind as enum ('text', 'link');`
5. Tabelas:

```sql
create table materials (
  id           text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{2,79}$'),
  topic_id     text not null references topics(id) on delete cascade,
  subtopic_id  uuid references subtopics(id) on delete cascade,
  title        text not null,
  author       text,
  source_name  text not null,
  url          text not null check (url ~ '^https://' and length(url) <= 2048),
  type         material_type not null,
  source_tier  smallint not null check (source_tier between 1 and 4),
  language     text not null,
  duration_min int check (duration_min > 0),
  pages        int check (pages > 0),
  license      text not null,
  license_url  text check (license_url is null or license_url ~ '^https://'),
  verified_at  date not null,
  sort_order   int not null default 100,
  check (type <> 'video' or duration_min is not null),
  check (type <> 'pdf' or pages is not null),
  unique nulls not distinct (topic_id, subtopic_id, url)
);
create index idx_materials_topic on materials (topic_id, subtopic_id, source_tier, sort_order);

create table material_gaps (
  topic_id     text not null references topics(id) on delete cascade,
  subtopic_id  uuid references subtopics(id) on delete cascade,
  type         material_type not null,
  verified_at  date not null,
  note         text not null check (length(note) <= 300),
  unique nulls not distinct (topic_id, subtopic_id, type)
);

create table summaries (
  id                  text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{2,79}$'),
  topic_id            text not null references topics(id) on delete cascade,
  subtopic_id         uuid references subtopics(id) on delete cascade,
  source_material_id  text not null references materials(id) on delete cascade,
  title               text not null,
  content_md          text not null check (length(content_md) <= 20000),
  sections            jsonb not null,             -- [{heading, ref}], validated by the generator
  verified_at         date not null
);
create index idx_summaries_topic on summaries (topic_id);

create table notes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  topic_id     text not null references topics(id) on delete cascade,
  subtopic_id  uuid references subtopics(id) on delete set null,
  kind         note_kind not null default 'text',
  body         text check (body is null or length(btrim(body)) between 1 and 5000),
  url          text check (url is null or (url ~ '^https://' and length(url) <= 2048)),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((kind = 'text' and body is not null and url is null) or (kind = 'link' and url is not null))
);
create index idx_notes_user_topic on notes (user_id, topic_id, created_at desc);
create trigger trg_notes_updated before update on notes for each row execute function set_updated_at();
```

6. RLS: `materials`, `material_gaps`, `summaries` com RLS ativa e só `create policy read_<t> on <t> for select to authenticated using (true)`. `notes` com `owner_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())`.
7. `comment on table` em cada tabela nova (doc 06): `materials` "Curated reference material; only approved entries are seeded (ADR-017)", `material_gaps` "Explicit record that a subtopic was researched and no material was found", `summaries` "AI summary of an approved official or open source, with a reference per section", `notes` "Personal note; never shared".
8. `subtopic_id` é resolvido no seed por `(select id from subtopics where topic_id = … and key = …)`, porque os UUIDs dos subtópicos variam entre ambientes. O gerador valida a chave antes (CA-14).

**Decisão D-3 — chave estável de subtópico** (pré-requisito do ADR-017). Coluna `subtopics.key text` (`^[a-z0-9_]{1,64}$`, única por `topic_id`), vinda do JSON da taxonomia, onde cada subtópico deixa de ser uma string e vira `{ "key": "ipv6", "name": "IPv6" }`. O seed passa a casar subtópicos por `(topic_id, key)` e a atualizar `name`, o que permite renomear sem órfãos. Se a SPEC-008 (que reestrutura o JSON e o gerador) trouxer isso, esta spec só usa. Se não trouxer, entra aqui em expansão e contração: (a) migração aditiva com `key` anulável; (b) o seed preenche as chaves dos 218 subtópicos; (c) migração que torna `key` `not null` e cria o índice único. Pergunta P-M9.

Impacto: `rls.test.sql` move `materials` da lista pessoal para a de referência e ganha as três tabelas novas; `schema_constraints.test.sql` atualiza os valores de `material_type` e testa `note_kind` e `subtopics.key`; o `check:prod` passa a cobrir as tabelas novas sozinho (lê a lista dos tipos gerados). Nenhuma visão muda.

**Tamanho estimado:** ~218 subtópicos × ~3 materiais aprovados ≈ 650 linhas de poucos centos de bytes; resumos limitados a 20 KB cada. Desprezível frente aos 500 MB.

### 5.4 Interface
- **Onde:** `/topics/[topicId]`, abaixo de domínio e urgência, três seções com `PageSection`: "Materiais", "Resumos" (só aparece se houver resumo aprovado) e "Minhas anotações".
- **Materiais:** agrupados por subtópico, na ordem da taxonomia; material do assunto inteiro (`subtopic_id` nulo) num grupo "Assunto inteiro" no topo; dentro do grupo, por `source_tier` (nível da fonte) e `sort_order`. Cada item (`MaterialItem`): ícone Lucide (`FileText` para PDF, `PlayCircle` para vídeo, `Globe` para página) **e** texto do formato, título como link externo, fonte e autor, idioma quando não é português, duração ou páginas, "Conferido em dd/mm/aaaa". "Outros formatos (N)" é um `<details>` nativo (funciona sem JavaScript). A preferência atual aparece como frase ("Mostrando primeiro: vídeos. Mude em Configurações.") com link para `/settings`.
- **Lacunas (`GapNotice`):** "Sem material de referência para este subtópico. Pesquisado em dd/mm/aaaa." (ícone `SearchX` + texto) e "Ainda não pesquisado." (ícone `Clock` + texto), em tom neutro, nunca como erro.
- **Resumos (`SummaryCard`):** rótulo "Resumo da IA a partir de <fonte>" em destaque, aviso curto "Confira sempre na fonte", seções com "Fonte: p. 12–14" ligada à fonte. Markdown renderizado sanitizado (doc 06 § Segurança), sem HTML bruto.
- **Anotações:** lista em ordem decrescente de criação, com subtópico (se houver), data, "Editar" e "Apagar" (confirmação em segundo passo, sem modal: o botão vira "Confirmar exclusão" e "Cancelar"). Formulário com `Field` multilinha, `SelectField` opcional de subtópico e contador de caracteres (`aria-live="polite"` só ao passar de 4.500).
- **Estados:** vazio por seção (CA-27); erro de leitura só na seção afetada, sem derrubar o detalhe; sucesso ao salvar com `Notice` `success`; sem `loading.tsx` (como a SPEC-004, as leituras são pequenas).
- **Celular (360 px):** itens empilhados, metadados quebram linha, alvos de 44 px, nenhum texto cortado; links longos quebram com `overflow-wrap: anywhere`.
- **Teclado e leitor de tela:** cada link externo com "(abre em nova aba)" oculto visualmente; ícones `aria-hidden`; títulos `h2` por seção e `h3` por subtópico.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Esquemas, validação cruzada, normalização de URL, resumo, rótulo, seleção por preferência, classificação de links, conferência vencida, gerador do seed, montador da issue, leitura do YAML do workflow, dados reais | CA-1 a CA-12, CA-14, CA-22, CA-32 a CA-36 |
| Componente | Seção de materiais (preferência, outros formatos, lacunas), resumo sanitizado, anotações, estados vazio e erro | CA-22 a CA-28, CA-31 |
| pgTAP | Estrutura, guarda, RLS só leitura nas referências, isolamento e cascata de `notes`, restrições | CA-15 a CA-20 |
| Integração | Seed aplicado duas vezes e sincronização ao rejeitar; repositório e ações de anotação contra o banco local; limite de 500 | CA-13, CA-21, CA-27, CA-29, CA-30 |
| E2E | Jornada nova "Materiais e anotações": seed de teste com aprovado, pendente e rejeitado; só aprovado visível; lacunas; criar, editar e apagar anotação; usuário B não vê a anotação de A; axe nos dois temas; 360 px | CA-18 (pela interface), CA-21, CA-23, CA-28 |
| Revisão | Workflow (permissões, SHA, sem segredo) e runbook | CA-36, CA-37 |

Casos-limite do doc 07 aplicáveis: entrada externa inválida recusada com mensagem clara (JSON e resumo, como o caso do modo manual da IA); datas com `today` injetado (`verified_at` no futuro, conferência vencida no limite exato de 180 e 181 dias); isolamento entre usuários.

## 7. Riscos e alternativas descartadas
- **Volume de pesquisa (análise R-11).** ~218 subtópicos. Mitigação: lotes com critério de pronto; o produto funciona com o catálogo parcial, porque "ainda não pesquisado" é um estado válido e visível.
- **Link apodrece entre verificações.** Mitigação: verificação semanal; `uncertain` (403, 429, tempo esgotado) não vira alarme falso; o runbook pede repetir manualmente antes de rejeitar.
- **Workflow agendado desligado pelo GitHub.** Em repositório público, workflows agendados são desabilitados depois de 60 dias sem atividade no repositório. Mitigação: o runbook mensal (análise R-8) inclui conferir na aba Actions se o `materials-check` está ativo e reativá-lo. Commit automático de "manter vivo" foi descartado: sujaria o histórico e exigiria `contents: write`.
- **Sites que bloqueiam HEAD ou robôs.** Mitigação: GET de reserva, concorrência baixa, um pedido por host por vez, `User-Agent` genérico; o resultado `uncertain` existe para isso. O script só verifica URLs que o próprio administrador cadastrou; não navega nem lê conteúdo.
- **Fonte de resumo protegida.** Normas ISO/ABNT, livros e cursos pagos não são fonte de resumo, mesmo que o usuário os tenha. A lista de licenças e a validação (CA-9) impedem. Documentação de fornecedor com licença própria entra como `other_open` só se a licença permitir obra derivada, conferida pelo curador e registrada em `license_url`.
- **Subtópico renomeado na taxonomia** deixa o material sem destino. Mitigação: a validação cruzada falha no CI antes do seed (CA-14).
- **Descartado:** tabela `materials` nova com outro nome (`curated_materials`) e a antiga mantida. Deixaria uma tabela pessoal morta e contrariaria o glossário (`materials`).
- **Descartado:** guardar resumos como arquivos lidos pela aplicação em tempo de execução. Funcionaria na Vercel, mas criaria uma segunda fonte de leitura fora do banco e fora da RLS; o seed mantém um caminho só.
- **Descartado:** marcar o link quebrado direto no banco pelo workflow. Exigiria segredo do banco no GitHub Actions, contra o ADR-008.
- **Descartado:** Markdown nas anotações. Texto simples dispensa sanitização e cobre o uso.
- **Interpretação do ADR-017:** o ADR mostra a licença como texto livre ("CC BY 4.0", "ato oficial…"). Esta spec a transforma numa lista fechada, para a validação saber se a fonte admite resumo (CA-9). O registro `no_material` ganha o campo opcional `types`, para registrar "sem vídeo" sem dizer "sem nada"; sem ele, vale para os três tipos.

**Termos novos para o glossário (antes do código):** nível da fonte → source tier (`source_tier`); lacuna de material → material gap / `material_gaps`; resumo → summary / `summaries` (tabela); chave do subtópico → subtopic key (`subtopics.key`); conferência vencida → stale verification; tipo de anotação → note kind (`note_kind`: `text`, `link`); verificação de links → link check (`materials:check`).

## 8. Perguntas em aberto
| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| P-M0 | Confirma que `materials` está vazia em produção? (rode `select count(*) from materials;` no editor SQL do painel) | vazia; tem linhas | Se tiver linhas, diga o que são; vale o plano B de § 5.3 | **Sim** |
| P-M1 | Aceita a decisão D-1 (só aprovado no seed, com sincronização por ids)? | D-1; tudo no seed com filtro por RLS | D-1 | **Sim** |
| P-M2 | Como `page` entra na preferência `pdf`/`video`/`both`? | (a) `pdf` significa "leitura" e inclui `page`; (b) `page` aparece sempre; (c) a SPEC-009 troca para `reading`/`video`/`both` | (c), se a SPEC-009 ainda estiver em rascunho; senão (a) | **Sim** (coordenar com a SPEC-009) |
| P-M3 | Fonte com licença não comercial (CC BY-NC) pode ser resumida? | sim; não | Sim, porque o Gabarita é gratuito e sem monetização (ADR-014). Se um dia houver monetização, os resumos NC saem | Não |
| P-M4 | Ordem dos lotes de pesquisa | (a) assuntos com maior número de cargos no catálogo com incidência 1; (b) o seu perfil de pesos; (c) ordem da taxonomia | (a), em lotes de 5 assuntos; o lote 1 são os 5 primeiros dessa ordem | Não |
| P-M5 | Limites | anotações por usuário [500]; corpo [5.000] caracteres; conferência vencida após [180] dias; correção de link quebrado em [7] dias | Os valores entre colchetes | Não |
| P-M6 | Usuário pode sugerir material? | (a) não, por enquanto; (b) link "Sugerir material" que abre uma issue pré-preenchida no GitHub, enviada pelo próprio usuário | (a) agora, (b) numa spec futura | Não |
| P-M7 | Quem pode aprovar? | só o administrador; administrador e revisores convidados | Só o administrador (ADR-014) | Não |
| P-M8 | Gerador do seed de materiais: TypeScript separado (D-2) ou ampliar o `generate_seed.py`, como diz o ADR-017 § 5? | TypeScript; Python | TypeScript: reaproveita o esquema Zod e roda com testes no CI. Se aceito, o ADR-017 ganha uma nota na aprovação (ainda está `proposto`) | **Sim** |
| P-M9 | A chave estável de subtópico (D-3) vem na SPEC-008 ou nesta? | SPEC-008; SPEC-012 | SPEC-008, que já reestrutura o JSON da taxonomia e o gerador | **Sim** (coordenar com a SPEC-008) |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação (rascunho), a partir de `docs/estudos/nova-visao-analise.md` e do ADR-017 |
