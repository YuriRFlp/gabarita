# SPEC-014 — Importação de prática externa (digitação assistida e CSV)

**Status:** rascunho · **Criada:** 2026-12-03 · **Atualizada:** 2026-12-03
**Módulo:** `src/modules/external-practice` (novo); alterações em `src/modules/topics/domain` (domínio combinado) e em `notes` (SPEC-012) · **ADRs relacionados:** ADR-004, ADR-011, ADR-014 (proposto), ADR-017 (proposto), ADR-019 (proposto, opção (a))

> Rascunho da opção (a) do relatório da TEC. Só pode ser aprovada depois da resposta à Q-19.

## 1. Objetivo
Permitir que cada usuário traga para o Gabarita o próprio desempenho em plataformas externas, começando pela TEC Concursos, **sem nenhum acesso automatizado a elas**. O usuário lê a tela de estatísticas da conta dele e digita (ou cola em CSV) agregados por matéria e assunto e por período. O Gabarita mapeia os rótulos para a taxonomia, impede contar a mesma prática duas vezes e usa o dado com peso λ no domínio e no painel (SPEC-013). A spec inclui a receita de caderno: os filtros sugeridos para o usuário montar o caderno na TEC à mão, e o lugar para guardar o link do caderno.

**Nome do módulo.** `external-practice`, em kebab-case como `mock-exams` (`docs/08-glossario.md`, lista de módulos), igual ao termo do glossário proposto ("prática externa" → `external_practice`, análise § 3.4) e neutro quanto à origem: a TEC é a primeira, mas a coluna `source` admite outras sem renomear nada. `tec-import` foi descartado porque prenderia o módulo a uma empresa e a um verbo.

## 2. Regras de origem
| Regra | Origem | Interpretação ou esclarecimento |
|---|---|---|
| Opção (a): importação manual de agregados; (b), (c) e (d) descartadas pelos termos (cláusulas 18.7 e 18.8.1 a 18.8.6) | `docs/estudos/viabilidade-tec-concursos.md` §§ 2, 4, 10; ADR-019; Q-19 | Esta spec **só vale se a Q-19 for respondida com (a)**. Nenhuma parte do Gabarita (servidor, navegador, script, agente) acessa a TEC, nem para validar o link do caderno. |
| Formato: agregado por assunto e período, nunca cópia de questão; campos | Relatório § 5; cláusula 20.1 | Só números e rótulos. Nenhum campo de texto livre para enunciado ou comentário. |
| Mapa de assuntos de referência no JSON versionado; rótulo sem mapeamento fica "sem assunto"; sugestão do usuário vale só para ele até a aprovação | Relatório § 6; ADR-004; ADR-011 | `external_subject_map` é referência (seed). A sugestão pessoal é a tabela de sobreposição `external_subject_overrides` (padrão do ADR-011). |
| Rótulo que cobre dois assuntos mapeia para o principal; não dividir proporcionalmente | Relatório § 6 | O mapa aceita só um `topic_id` por rótulo. |
| Chave única para não contar duas vezes; reimportar o mesmo período substitui; período sobreposto é recusado | Relatório § 7.1 | A chave usa os rótulos **normalizados** (§ 5.2), para "Banco de dados" e "Banco de Dados " não virarem duas linhas. A recusa por sobreposição é garantida também no banco (restrição de exclusão). |
| Provisória registrada ao concluir item do plano; importação que cobre o assunto e o dia a substitui | Relatório § 7.2; SPEC-010 (conclusão de item); SPEC-011 | A substituição é calculada na leitura (função pura). Nada é apagado: apagar a importação faz a provisória voltar a contar. |
| Gabarita × externa não se sobrepõem | Relatório § 7.3 | Nenhuma deduplicação entre `answers` e `external_practice`. |
| `taxa_firme = (firme_int + λ × acertos_ext) / (respondidas_int + λ × feitas_ext)`, λ = 0,5; janela de 60 dias pelo fim do período | Relatório § 8; Q-20 | Implementada uma vez em `src/modules/topics/domain/mastery.ts`, usada pelo domínio do assunto, pelo planejador e pelo painel. A combinação com o domínio inicial da autoavaliação (SPEC-009) é a pergunta Q-E5. |
| Prioridade não muda; queda de desempenho só com pelo menos 10 respostas internas | Relatório § 8; SPEC-011 | Esta spec não toca na prioridade nem na regra de queda. |
| Receita de caderno gerada do catálogo e do mapa, sem consultar a TEC; link guardado como anotação pessoal, nunca como material de referência | Relatório § 4 (alternativa para cadernos) e § 9; ADR-017 | O link vai para `notes` (SPEC-012) com `kind = 'external_notebook'`, só com host da TEC. |
| Cada usuário só traz os próprios dados; nenhuma credencial de terceiros | Relatório § 9; ADR-014 | Nenhum campo de senha, cookie ou token. |
| Dado pessoal com RLS de dono e FK para `auth.users` com `on delete cascade` | ADR-014; análise A-5 | `external_practice` e `external_subject_overrides`. |
| Toda entrada externa validada com Zod; limite de tamanho por importação e de linhas por usuário | doc 06 § Segurança; análise R-14 | Limites em § 5.2. |
| Texto da interface avisa que os termos da TEC proíbem automação | Pedido do dono; relatório § 2 | O texto parafraseia e liga para os termos; não cita a cláusula literalmente, porque o relatório pede conferir a redação exata antes de citar. |

## 3. Escopo
**Dentro:**
1. **Tabela `external_practice`** (pessoal): linhas importadas e provisórias, com lote, origem, rótulos e chaves normalizadas, período, feitas, acertos, erros e banca opcional.
2. **Formulário de digitação assistida** em `/external-practice/new`: uma linha por matéria e assunto da TEC (rótulos como aparecem na tela), período (início e fim), feitas, acertos, erros e banca (opcional); adicionar e remover linhas; prévia antes de gravar, com o mapeamento de cada linha e os erros por linha.
3. **Colagem de CSV** no mesmo formato e na mesma prévia, com cabeçalho fixo, limite de linhas e de tamanho e mensagens por linha.
4. **Regras de duplicata e sobreposição** (substituir o idêntico; recusar o sobreposto com opção explícita "Substituir o anterior"; recusar total da matéria junto com assuntos da mesma matéria no mesmo período).
5. **Provisórias:** ação `recordProvisionalPractice` exposta pelo `index.ts` para o fluxo de conclusão de item do plano (SPEC-010), e a regra pura de substituição.
6. **Mapa de assuntos:** `data/external/tec-subject-map.json` → seed `external_subject_map`; sobreposição pessoal `external_subject_overrides`; tela "Rótulos sem assunto" para o usuário escolher o assunto (vale só para ele).
7. **Domínio combinado com λ** em `topics/domain/mastery.ts`, com a janela de 60 dias pelo fim do período.
8. **Lista de importações** em `/external-practice`: lotes com data, linhas e situação; desfazer um lote inteiro.
9. **Receita de caderno** no detalhe do assunto (`/topics/[topicId]`): filtros sugeridos por alvo e campo para colar o link do caderno (anotação `external_notebook`).
10. **Avisos sobre os termos da TEC** no formulário e na receita.
11. Documentação na implementação: doc 01 (fora do MVP: acesso automatizado a terceiros), doc 03, doc 04 (domínio com λ), doc 07 (jornada nova), doc 08 (termos novos, § 7), `docs/operacao/` (manutenção do mapa pelo administrador), `CHANGELOG.md`.

**Fora (fica para depois):**
- Qualquer leitura automatizada da TEC (opções (b), (c) e (d), descartadas).
- Leitor de arquivo de exportação oficial ou de resposta a pedido LGPD (relatório § 10, itens 3 e 4). Se aparecer, entra numa spec nova que alimenta o mesmo esquema.
- Outras plataformas além de `tec` e `other` com rótulo livre (o esquema já comporta).
- Tela do administrador para aprovar mapeamentos (o administrador edita o JSON, ADR-014).
- Importar desempenho por banca ou cargo detalhado (só a banca opcional por linha).

## 4. Critérios de aceite

Datas de exemplo: `today = 2026-12-03`, fuso `America/Sao_Paulo`.

### 4.1 Normalização, validação e CSV (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado os rótulos " Banco  de Dados ", "banco de dados" e "Banco de Dádos", quando chamo `normalizeExternalLabel`, então os dois primeiros dão `banco de dados` e o terceiro dá `banco de dados` (sem acento, minúsculas, espaços colapsados, NFC); o rótulo exibido continua como o usuário digitou na primeira vez. | unitário |
| CA-2 | Dado uma linha com feitas 120, acertos 84, erros 36, período 2026-11-01 a 2026-11-30, quando valido com `externalPracticeLineSchema`, então passa; com acertos 90 e erros 40 (130 > 120), recusa com "acertos (90) + erros (40) passam de feitas (120)"; com acertos 80 e erros 30, passa (10 em branco). | unitário |
| CA-3 | Dado período com fim antes do início, fim depois de `today` (2026-12-04), mais de [366] dias ou início antes de 2000-01-01, quando valido, então recusa com a mensagem do campo; feitas 0, negativo, não inteiro ou acima de 100.000 é recusado; matéria vazia ou com mais de 120 caracteres é recusada; assunto vazio é aceito (linha de total da matéria). | unitário |
| CA-4 | Dado o CSV com cabeçalho `materia;assunto;inicio;fim;feitas;acertos;erros;banca` e três linhas, quando chamo `parseExternalPracticeCsv`, então devolve 3 linhas; datas em `01/11/2026` e `2026-11-01` são aceitas; BOM UTF-8 e linhas em branco são ignorados; campo entre aspas com `;` dentro (`"Redes; Infra"`) é lido inteiro. | unitário |
| CA-5 | Dado um CSV com cabeçalho diferente (colunas trocadas, faltando, sobrando, separador `,`), quando analiso, então recusa o arquivo inteiro com "Cabeçalho inválido. Use exatamente: materia;assunto;inicio;fim;feitas;acertos;erros;banca". | unitário |
| CA-6 | Dado um CSV com 5 linhas em que a linha 2 tem `feitas = abc`, a linha 4 tem `inicio = 31/02/2026` e a linha 5 tem 7 colunas, quando analiso, então a prévia mostra as linhas 1 e 3 válidas e as mensagens "Linha 2: feitas deve ser um número inteiro.", "Linha 4: início não é uma data válida (31/02/2026).", "Linha 5: esperadas 8 colunas, encontradas 7."; o botão "Gravar" fica bloqueado enquanto houver linha inválida (o usuário corrige ou remove). A numeração conta a partir da primeira linha de dados, e a mensagem cita também a linha do arquivo. | unitário + componente |
| CA-7 | Dado um CSV com mais de [200] linhas de dados ou mais de [64 KB], quando colo, então é recusado antes da análise com "O CSV passa do limite de 200 linhas ou 64 KB. Divida em partes."; o mesmo limite vale no servidor. | unitário + integração |
| CA-8 | Dado uma banca "FCC", "fcc" ou "Fundação Carlos Chagas", quando valido, então resolve para `fcc`; banca vazia vira `null`; banca desconhecida ("XYZ") é recusada com "Linha 3: banca desconhecida (XYZ). Deixe em branco se não souber." | unitário |

### 4.2 Duplicata, sobreposição e substituição (domínio + banco)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-9 | Dado já importado "Banco de Dados / SQL", 2026-11-01 a 2026-11-30, 120 feitas e 84 acertos, quando importo a mesma chave e o mesmo período com 130 feitas e 90 acertos, então `planImport` classifica a linha como `replace` e, depois de gravar, há uma linha só, com 130 e 90 e o lote novo. | unitário + integração |
| CA-10 | Dado o mesmo já importado, quando importo "Banco de Dados / SQL" de 2026-11-15 a 2026-12-03, então a linha é `overlap` e recusada com "Linha 1: o período 15/11/2026 a 03/12/2026 se sobrepõe ao já importado 01/11/2026 a 30/11/2026 de Banco de Dados / SQL. Escolha qual vale."; com a confirmação explícita "Substituir o anterior", a linha antiga é apagada e a nova gravada, na mesma transação. | unitário + integração |
| CA-11 | Dado o mesmo já importado, quando importo "Banco de Dados / SQL" de 2026-12-01 a 2026-12-03 (sem interseção), então a linha é `new`; quando importo "Banco de Dados / Normalização" no mesmo período de novembro, então também é `new` (outra chave). | unitário |
| CA-12 | Dado na mesma importação (ou já gravadas) as linhas "Redes de Computadores / IPv6" e "Redes de Computadores" (total da matéria, assunto vazio) com períodos que se cruzam, quando planejo, então a de total é recusada com "Linha 2: você já informou assuntos de Redes de Computadores nesse período; não informe também o total da matéria." | unitário |
| CA-13 | Dado duas linhas sobrepostas gravadas por caminhos concorrentes (fora do domínio), quando a segunda chega ao banco, então a restrição de exclusão a recusa (`23P01`); a função `replace_external_practice_lines` é atômica: se uma linha falha, nenhuma do lote fica gravada. | pgTAP |
| CA-14 | Dado uma provisória de `redes` com 20 feitas e 14 acertos em 2026-11-20 e uma importação "Redes de Computadores / IPv6" (mapeada para `redes`) de 2026-11-01 a 2026-11-30, quando chamo `resolveExternalPractice`, então a provisória sai como `superseded` (com o id da importação que a substitui) e não entra em nenhuma soma; a importação conta. | unitário |
| CA-15 | Dado a mesma provisória, quando a importação de `redes` cobre 2026-11-21 a 2026-11-30 (não inclui o dia 20), ou é de outro assunto, ou está "sem assunto", então a provisória continua valendo; quando o usuário mapeia o rótulo para `redes` depois, a provisória passa a `superseded` sem nenhuma gravação nela. | unitário |
| CA-16 | Dado uma importação que substitui provisórias, quando o usuário desfaz o lote, então as linhas do lote somem e as provisórias voltam a contar. | integração |

### 4.3 Mapeamento
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-17 | Dado o mapa de referência com ("banco de dados", "sql") → `banco_dados`, subtópico "SQL", e ("banco de dados", "") → `banco_dados`, quando resolvo "Banco de Dados / SQL", então é `{ kind: 'reference', topicId: 'banco_dados', subtopicId }`; "Banco de Dados / Normalização" (sem entrada própria) resolve pela matéria: `{ kind: 'subject_fallback', topicId: 'banco_dados', subtopicId: null }`. | unitário |
| CA-18 | Dado uma sobreposição pessoal ("governança", "itil") → `gov_ti` e nenhuma entrada de referência, quando resolvo, então é `{ kind: 'override', topicId: 'gov_ti' }`; dado também uma referência diferente (→ `gestao_servicos`), a pessoal continua valendo (ADR-011) e a tela mostra "O mapeamento oficial é Gestão de serviços. Usar o oficial?". | unitário + componente |
| CA-19 | Dado um rótulo sem referência, sem fallback de matéria e sem sobreposição, quando resolvo, então é `{ kind: 'unmapped' }`; a linha é gravada normalmente, não entra no domínio de nenhum assunto e aparece em "Rótulos sem assunto" com o total de questões. | unitário + E2E |
| CA-20 | Dado `data/external/tec-subject-map.json`, quando o teste de dados roda no `npm test`, então todo `topic_id` e `subtopic_key` existe na taxonomia (chave estável de subtópico, SPEC-012 D-3), não há chave normalizada repetida e cada entrada tem `approved_at`; um arquivo inválido faz o CI falhar. | unitário (CI) |
| CA-21 | Dado o seed do mapa aplicado, quando uma entrada sai do JSON, então ela some de `external_subject_map` (sincronização por chaves, como na SPEC-012) e as sobreposições pessoais não são tocadas. | integração |

### 4.4 Domínio com λ
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-22 | Dado em `redes` 20 respostas internas com 12 acertos firmes e prática externa efetiva de 120 feitas e 84 acertos, quando chamo `combineFirmRate` com λ = 0,5, então a taxa é 0,675 ((12 + 42) / (20 + 60)); com λ = 0, é 0,6; com λ = 1, é 0,6857… (96/140). | unitário |
| CA-23 | Dado só prática externa (0 respostas internas, 40 feitas, 30 acertos), quando calculo o domínio sem cartões, então `kind: 'measured'` e o valor é 0,75 (15/20); com 0 internas e 0 externas, continua `no_answers` com valor 0 (doc 04). | unitário |
| CA-24 | Dado lotes externos com fim do período em 2026-10-04 e em 2026-10-03, quando calculo com `today = 2026-12-03`, então o primeiro entra (dia 60) e o segundo não (dia 61); um lote de 2026-09-01 a 2026-10-04 entra inteiro (vale o fim do período). | unitário |
| CA-25 | Dado o CA-1 da SPEC-004 e os demais testes atuais de `computeMastery`, quando a função ganha o parâmetro externo opcional, então todos continuam passando sem mudança (sem dado externo, o resultado é idêntico ao de hoje). | unitário |

### 4.5 Receita de caderno e link
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-26 | Dado o assunto `banco_dados` com duas entradas no mapa ("Banco de Dados / SQL", "Banco de Dados / Normalização") e o alvo do usuário "Analista Judiciário – TI, TRT-3, banca FCC", com `today = 2026-12-03`, quando chamo `buildNotebookRecipe`, então a receita é: Matéria "Banco de Dados"; Assuntos "SQL", "Normalização"; Banca "FCC"; Cargo "parecido com Analista Judiciário – TI"; Anos 2022 a 2026 ([5] anos). Uma receita por alvo com peso > 0. | unitário |
| CA-27 | Dado um alvo sem banca definida, a banca não aparece na receita e há a nota "Banca ainda não definida para este concurso."; dado um assunto sem nenhuma entrada no mapa, a receita diz "Ainda não há correspondência deste assunto com a TEC. Procure pelo nome do assunto e dos subtópicos." e lista os subtópicos. | unitário |
| CA-28 | Dado o campo "Link do caderno", quando colo `https://www.tecconcursos.com.br/caderno/abc123`, então a anotação `external_notebook` é gravada no assunto; `http://…`, outro host (`https://tecconcursos.com.br.exemplo.com/…`), URL com credenciais ou mais de 2.048 caracteres são recusados com mensagem; o servidor não faz nenhuma requisição à URL (teste com `fetch` vigiado: zero chamadas). | unitário + integração |
| CA-29 | Dado o link salvo, quando exibido, então abre em nova aba com `rel="noopener noreferrer"` e a nota "Abre na TEC; só funciona com você logado lá."; o link não aparece para nenhum outro usuário. | componente + pgTAP (via CA-31) |

### 4.6 Banco e isolamento
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-30 | Dado a migração, então `external_practice` tem a estrutura de § 5.3: `user_id` com FK para `auth.users` e `on delete cascade`, `check` de contagens e período, a combinação de `status` com colunas obrigatórias, o índice único das importadas, o índice único de provisória por item do plano e a restrição de exclusão por período; RLS ativa com `owner_external_practice`. | pgTAP |
| CA-31 | Dado os usuários A e B, quando B consulta, altera ou apaga `external_practice`, `external_subject_overrides` ou as anotações `external_notebook` de A, então não vê nem afeta nada; B não insere linha com `user_id` de A; B chamando `replace_external_practice_lines` não toca nas linhas de A (a função é `security invoker`); o anônimo não lê nada; apagar A em `auth.users` apaga as linhas dele. | pgTAP |
| CA-32 | Dado `external_subject_map`, então é só leitura para autenticados (nenhuma política de escrita) e o anônimo não lê nada. | pgTAP |
| CA-33 | Dado um usuário com [5.000] linhas em `external_practice`, quando tenta importar mais, então recebe "Você atingiu o limite de 5.000 linhas de prática externa. Desfaça importações antigas para continuar." e nada é gravado. | integração |

### 4.7 Interface
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-34 | Dado `/external-practice/new`, então o aviso fixo (não fechável, motivo: obrigação de informar) diz: "O Gabarita não acessa a TEC Concursos. Os termos de uso da TEC proíbem robôs, scripts, extensões e agentes automáticos que leiam ou operem o site, mesmo quando acionados pelo próprio usuário. Por isso, leia seus números na página de estatísticas da sua conta na TEC e digite aqui." com link para os termos (`https://www.tecconcursos.com.br/termos-de-uso`). | componente + E2E |
| CA-35 | Dado o formulário, quando adiciono 3 linhas, preencho e aciono "Ver prévia", então vejo a tabela com cada linha, o assunto do Gabarita resolvido ("Banco de dados", "pela matéria" ou "Sem assunto") e a classificação (nova, substitui, sobreposta); "Gravar" grava o lote e leva à lista com o aviso "3 linhas importadas."; funciona sem JavaScript (prévia como etapa no servidor). | E2E + componente |
| CA-36 | Dado a lista de importações, quando aciono "Desfazer" num lote e confirmo, então o lote some e a lista mostra "Importação desfeita." | E2E |
| CA-37 | Dado `/external-practice` e `/external-practice/new` em 360 px, nos dois temas, então não há rolagem horizontal da página (a tabela de linhas vira cartões empilhados ou rola em região com nome acessível), alvos de 44 px, axe sem violação séria nem crítica, tudo operável por teclado e cada erro de linha ligado ao campo por `aria-describedby`. | E2E |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/external-practice/domain/labels.ts` (+ `.test.ts`) | Criar | `normalizeExternalLabel` (CA-1) |
| domain | `src/modules/external-practice/domain/line-schema.ts` (+ `.test.ts`) | Criar | `externalPracticeLineSchema`, limites, resolução de banca (CA-2, CA-3, CA-8) |
| domain | `src/modules/external-practice/domain/csv.ts` (+ `.test.ts`) | Criar | `parseExternalPracticeCsv` sem dependência externa (CA-4 a CA-7) |
| domain | `src/modules/external-practice/domain/plan-import.ts` (+ `.test.ts`) | Criar | `planImport`: `new`, `replace`, `overlap`, `subject_total_conflict` (CA-9 a CA-12) |
| domain | `src/modules/external-practice/domain/mapping.ts` (+ `.test.ts`) | Criar | `resolveSubjectMapping` (CA-17 a CA-19) |
| domain | `src/modules/external-practice/domain/resolve.ts` (+ `.test.ts`) | Criar | `resolveExternalPractice`: mapeamento + substituição de provisórias → `EffectiveExternalPractice[]` (CA-14, CA-15) |
| domain | `src/modules/external-practice/domain/notebook-recipe.ts` (+ `.test.ts`) | Criar | `buildNotebookRecipe` (CA-26, CA-27) |
| domain | `src/modules/external-practice/domain/index.ts` | Criar | Reexporta funções e tipos puros (usado por `topics`, `dashboard`, `replanning`) |
| domain | `src/modules/topics/domain/mastery.ts` (+ `.test.ts`) | Alterar | `combineFirmRate`; `computeMastery` com entrada externa opcional e janela pelo fim do período (CA-22 a CA-25) |
| data | `src/modules/external-practice/data/external-practice-repository.ts` (+ `.int.test.ts`) | Criar | Leituras, `replaceLines` (RPC), `deleteBatch`, `countRows`, `insertProvisional` |
| data | `src/modules/external-practice/data/subject-map-repository.ts` (+ `.int.test.ts`) | Criar | Mapa de referência e sobreposições |
| actions | `src/modules/external-practice/actions/import-schema.ts` (+ `.test.ts`) | Criar | Zod do formulário (linhas repetidas), do CSV colado e da confirmação de substituição |
| actions | `src/modules/external-practice/actions/import-actions.ts` (+ `.int.test.ts`) | Criar | `'use server'`: `previewImport`, `commitImport`, `undoBatch` |
| actions | `src/modules/external-practice/actions/mapping-actions.ts` (+ `.int.test.ts`) | Criar | `'use server'`: `saveOverride`, `deleteOverride` |
| actions | `src/modules/external-practice/actions/provisional.ts` (+ `.int.test.ts`) | Criar | `recordProvisionalPractice` (chamada pelo fluxo de conclusão do item, SPEC-010) |
| actions | `src/modules/external-practice/actions/notebook-link.ts` (+ `.int.test.ts`) | Criar | `'use server'`: `saveNotebookLink` (grava em `notes` pelo `index.ts` de `materials`) (CA-28) |
| actions | `src/modules/external-practice/actions/get-effective-practice.ts` | Criar | Leitor de servidor sem `'use server'`: devolve `EffectiveExternalPractice[]` para `topics`, `dashboard` e `replanning` |
| components | `ExternalPracticeForm.tsx`, `CsvPasteForm.tsx`, `ImportPreview.tsx`, `ImportList.tsx`, `UnmappedLabels.tsx`, `NotebookRecipe.tsx`, `TecTermsNotice.tsx` (+ testes) | Criar | Telas e estados (§ 5.4) |
| módulo | `src/modules/external-practice/index.ts` | Criar | API pública (§ 5.2) |
| app | `src/app/(app)/external-practice/page.tsx`, `new/page.tsx`, `unmapped/page.tsx`; `navigation.tsx` | Criar/Alterar | Rotas e item "Prática externa" (ícone Lucide `ClipboardList`) |
| app | `src/app/(app)/topics/[topicId]/page.tsx` | Alterar | Seção "Caderno na TEC" com a receita e o link |
| scripts | `scripts/generate-external-map-seed.ts` (+ `.test.ts`) | Criar | JSON → `supabase/seeds/external_subject_map.sql`, com sincronização |
| dados | `data/external/tec-subject-map.json` | Criar | Mapa de referência (começa vazio ou com os rótulos que o dono digitar no primeiro uso) |
| banco | `supabase/migrations/<timestamp>_external_practice.sql` | Criar | § 5.3 |
| testes | `supabase/tests/external_practice.test.sql`; `rls.test.sql` | Criar/Alterar | CA-13, CA-30 a CA-32 |
| testes | `tests/e2e/journey-NN-external-practice.spec.ts`, `tests/e2e/pages/ExternalPracticePage.ts` | Criar | Jornada |

### 5.2 Contratos

```ts
// src/modules/external-practice/domain/line-schema.ts
export const EXTERNAL_SOURCES = ['tec', 'other'] as const;
export const IMPORT_LIMITS = { maxCsvLines: 200, maxCsvBytes: 64 * 1024, maxFormLines: 50, maxRowsPerUser: 5000, maxPeriodDays: 366, maxDone: 100_000 } as const;
export const CSV_HEADER = 'materia;assunto;inicio;fim;feitas;acertos;erros;banca';

const label = z.string().trim().max(120);
const localDate = z.union([z.iso.date(), z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/)]).transform(toIsoDate); // rejects 31/02

export const externalPracticeLineSchema = z.object({
  externalSubject: label.min(1, 'Informe a matéria.'),
  externalTopic: label,                          // '' = whole subject
  periodStart: localDate,
  periodEnd: localDate,
  done: z.coerce.number().int().min(1).max(IMPORT_LIMITS.maxDone),
  correct: z.coerce.number().int().min(0),
  wrong: z.coerce.number().int().min(0),
  examBoard: z.string().trim().max(80).optional(), // resolved to exam_boards.id or rejected
}).superRefine(/* correct + wrong <= done; end >= start; end <= today; length <= 366; start >= 2000-01-01 */);

export type LineIssue = { line: number; fileLine: number | null; field: string | null; message: string };
export type ParsedLines = { lines: ExternalPracticeLine[]; issues: LineIssue[] };
export function validateLines(raw: readonly unknown[], ctx: { today: string; boards: readonly ExamBoardRef[] }): ParsedLines;

// src/modules/external-practice/domain/csv.ts
export function parseExternalPracticeCsv(text: string, ctx: { today: string; boards: readonly ExamBoardRef[] }):
  { ok: true; value: ParsedLines } | { ok: false; error: 'too_large' | 'invalid_header' | 'empty' };

// src/modules/external-practice/domain/labels.ts
export function normalizeExternalLabel(label: string): string;

// src/modules/external-practice/domain/plan-import.ts
export type ExistingRow = { id: string; subjectKey: string; topicKey: string; periodStart: string; periodEnd: string };
export type LinePlan =
  | { kind: 'new' }
  | { kind: 'replace'; existingId: string }
  | { kind: 'overlap'; existing: ExistingRow }
  | { kind: 'subject_total_conflict'; conflictingLine: number | null; existing: ExistingRow | null };
export function planImport(lines: readonly ExternalPracticeLine[], existing: readonly ExistingRow[]): LinePlan[];

// src/modules/external-practice/domain/mapping.ts
export type MapEntry = { subjectKey: string; topicKey: string; topicId: string; subtopicId: string | null };
export type MappingResult =
  | { kind: 'override' | 'reference'; topicId: string; subtopicId: string | null; referenceDiffers?: MapEntry }
  | { kind: 'subject_fallback'; topicId: string; subtopicId: null }
  | { kind: 'unmapped' };
export function resolveSubjectMapping(subjectKey: string, topicKey: string,
  reference: readonly MapEntry[], overrides: readonly MapEntry[]): MappingResult;

// src/modules/external-practice/domain/resolve.ts
export type StoredPractice =
  | { id: string; status: 'imported'; source: ExternalSource; subjectKey: string; topicKey: string; label: string;
      periodStart: string; periodEnd: string; done: number; correct: number; wrong: number; examBoardId: string | null; batchId: string }
  | { id: string; status: 'provisional'; source: ExternalSource; topicId: string; date: string;
      done: number; correct: number; wrong: number; scheduleItemId: string };
export type ResolvedPractice = EffectiveExternalPractice & { id: string; state: 'counted' | 'superseded' | 'unmapped'; supersededBy?: string };
export function resolveExternalPractice(rows: readonly StoredPractice[], reference: readonly MapEntry[],
  overrides: readonly MapEntry[]): ResolvedPractice[];

// src/modules/topics/domain/mastery.ts (changed)
export const EXTERNAL_WEIGHT_LAMBDA = 0.5; // Q-20
export function combineFirmRate(internal: { answered: number; firmCorrect: number },
  external: { done: number; correct: number }, lambda: number): number | null; // null = no data
export function sumExternalInWindow(practice: readonly EffectiveExternalPractice[], topicId: string,
  params: { today: string; windowDays: 60 }): { done: number; correct: number };
export function computeMastery(performance: TopicPerformance | undefined, averageRetention: number | null,
  external?: { done: number; correct: number }, lambda?: number): Mastery;

// src/modules/external-practice/domain/notebook-recipe.ts
export type RecipeTarget = { targetLabel: string; examBoardName: string | null; positionName: string };
export type NotebookRecipe = {
  targetLabel: string;
  subjects: string[]; topics: string[];   // as typed by users in the reference map
  examBoard: string | null; position: string; years: { from: number; to: number };
  noMapping: boolean; subtopicNames: string[];
};
export function buildNotebookRecipe(topic: { id: string; name: string; subtopicNames: string[] },
  mapEntries: readonly (MapEntry & { externalSubject: string; externalTopic: string })[],
  targets: readonly RecipeTarget[], params: { today: string; years: number /* 5 */ }): NotebookRecipe[];
```

```ts
// src/modules/external-practice/actions/notebook-link.ts
export const notebookLinkSchema = z.object({
  topicId: z.string().regex(/^[a-z0-9_]{1,64}$/),
  url: z.url({ protocol: /^https$/, hostname: /^www\.tecconcursos\.com\.br$/ }).max(2048)
        .refine(noCredentials, 'URL não pode ter usuário ou senha'),
  label: z.string().trim().max(80).optional(), // e.g. "TRT-3 · FCC"
});
```

**Formato de `data/external/tec-subject-map.json`:**
```json
{
  "schema_version": 1,
  "source": "tec",
  "entries": [
    { "external_subject": "Banco de Dados", "external_topic": "SQL", "topic_id": "banco_dados", "subtopic_key": "sql", "approved_at": "2026-12-03" },
    { "external_subject": "Banco de Dados", "external_topic": "", "topic_id": "banco_dados", "subtopic_key": null, "approved_at": "2026-12-03" }
  ]
}
```
Os rótulos do exemplo são ilustrativos: o Gabarita não lê a taxonomia da TEC (relatório § 6), e o mapa só cresce a partir dos rótulos digitados.

**Exporta (`src/modules/external-practice/index.ts`):** `getEffectiveExternalPractice`, `recordProvisionalPractice`, `previewImport`, `commitImport`, `undoBatch`, `saveOverride`, `deleteOverride`, `saveNotebookLink`, os componentes `ExternalPracticeForm`, `CsvPasteForm`, `ImportList`, `UnmappedLabels`, `NotebookRecipe` e os tipos `EffectiveExternalPractice`, `NotebookRecipe`.

### 5.3 Banco
Migração `supabase/migrations/<timestamp>_external_practice.sql` (aditiva; depois das SPECs 007, 008, 010 e 012):

```sql
create extension if not exists btree_gist;
create type external_source as enum ('tec', 'other');
create type external_practice_status as enum ('imported', 'provisional');
alter type note_kind add value 'external_notebook';   -- notes from SPEC-012

create table external_practice (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source           external_source not null,
  status           external_practice_status not null,
  -- imported rows: labels as typed + normalized keys (domain normalizeExternalLabel)
  external_subject text check (length(external_subject) between 1 and 120),
  external_topic   text check (length(external_topic) <= 120),
  subject_key      text,
  topic_key        text,
  -- provisional rows: topic straight from the plan item
  topic_id         text references topics(id) on delete cascade,
  schedule_item_id uuid references schedule_items(id) on delete set null,
  period_start     date not null check (period_start >= date '2000-01-01'),
  period_end       date not null,
  done             int  not null check (done between 1 and 100000),
  correct          int  not null check (correct >= 0),
  wrong            int  not null check (wrong >= 0),
  exam_board_id    text references exam_boards(id),
  batch_id         uuid,
  imported_at      timestamptz not null default now(),
  check (correct + wrong <= done),
  check (period_end >= period_start and period_end - period_start <= 366),
  check (
    (status = 'imported' and external_subject is not null and external_topic is not null
       and subject_key is not null and topic_key is not null and batch_id is not null and topic_id is null)
    or
    (status = 'provisional' and topic_id is not null and period_start = period_end and subject_key is null)
  ),
  -- Overlap guard: the same label pair cannot have two imported periods that intersect (docs/estudos TEC § 7.1).
  exclude using gist (
    user_id with =, source with =, subject_key with =, topic_key with =,
    daterange(period_start, period_end, '[]') with &&
  ) where (status = 'imported')
);
create unique index uq_external_practice_provisional_item
  on external_practice (user_id, schedule_item_id) where status = 'provisional' and schedule_item_id is not null;
create index idx_external_practice_user_end on external_practice (user_id, period_end desc);
create index idx_external_practice_batch on external_practice (user_id, batch_id) where batch_id is not null;
alter table external_practice enable row level security;
create policy owner_external_practice on external_practice for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table external_subject_map (
  source       external_source not null,
  subject_key  text not null,
  topic_key    text not null,                        -- '' = whole subject
  external_subject text not null,
  external_topic   text not null,
  topic_id     text not null references topics(id) on delete cascade,
  subtopic_id  uuid references subtopics(id) on delete set null,
  primary key (source, subject_key, topic_key)
);
alter table external_subject_map enable row level security;
create policy read_external_subject_map on external_subject_map for select to authenticated using (true);

create table external_subject_overrides (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source       external_source not null,
  subject_key  text not null,
  topic_key    text not null,
  topic_id     text not null references topics(id) on delete cascade,
  subtopic_id  uuid references subtopics(id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (user_id, source, subject_key, topic_key)
);
alter table external_subject_overrides enable row level security;
create policy owner_external_subject_overrides on external_subject_overrides for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Atomic replace of a batch: deletes the listed existing ids (exact matches and confirmed overlaps) and inserts the new lines.
create function replace_external_practice_lines(p_batch_id uuid, p_delete_ids uuid[], p_lines jsonb)
returns int language plpgsql security invoker set search_path = public as $$ … $$;

-- notes.url check for the new kind (SPEC-012 table)
alter table notes add constraint notes_external_notebook_url
  check (kind <> 'external_notebook' or url ~ '^https://www\.tecconcursos\.com\.br/');
```

- `alter type … add value` não pode ser usado na mesma transação em que o valor novo é usado. A restrição de `notes` compara com o texto do enum. Na implementação, conferir se a CLI aplica a migração numa transação só e, se preciso, separar em duas migrações.
- A restrição de `notes` (`check ((kind = 'text' …) or (kind = 'link' …))`, SPEC-012) precisa admitir `external_notebook` com `url` obrigatória. A migração troca essa restrição (`drop constraint` + `add constraint`), o que é compatível com o código em produção.
- Comentários (`comment on`) em cada tabela e na restrição de exclusão (doc 06).
- Volume: com o teto de 5.000 linhas por usuário, cada linha fica abaixo de 300 bytes, cerca de 1,5 MB no pior caso por usuário. Dentro da estimativa da análise (R-4); o teto existe para o caso de abuso.
- `rls.test.sql` ganha `external_practice`, `external_subject_overrides` (pessoais) e `external_subject_map` (referência); o `check:prod` as cobre sozinho.
- Provisórias existentes antes desta spec: se a SPEC-010 gravar "questões feitas fora" em `schedule_items` antes de esta spec existir, esta migração copia essas linhas para `external_practice` como `provisional`, uma vez (Q-E6).

### 5.4 Interface
- **Navegação:** item "Prática externa" (ícone `ClipboardList`) depois de "Painel".
- **`/external-practice`** ("Prática externa"): `TecTermsNotice`; botão "Registrar prática"; lista de lotes (data, origem, número de linhas, período coberto, "Desfazer" com confirmação em segundo passo); link "Rótulos sem assunto (N)" quando houver. Vazio: "Você ainda não registrou prática externa. Registre o que fez na TEC ou em outro lugar para o painel e o plano considerarem." Erro de leitura: aviso com "Tentar de novo".
- **`/external-practice/new`:** duas abas em `FilterGroup` (links, `?mode=form|csv`): "Digitar" e "Colar CSV".
  - *Digitar:* origem (`SelectField`: TEC Concursos, Outra); linhas com Matéria, Assunto (opcional), Início, Fim, Feitas, Acertos, Erros, Banca (opcional, `SelectField` com as bancas do catálogo); "Adicionar linha" e "Remover"; atalho "Usar o mesmo período em todas as linhas". Sem JavaScript, o formulário começa com 5 linhas e "Adicionar linha" envia e devolve com mais 5.
  - *Colar CSV:* área de texto com o cabeçalho de exemplo, botão "Copiar modelo" e os limites escritos ("até 200 linhas ou 64 KB").
  - *Prévia (etapa no servidor):* tabela com a classificação de cada linha (nova, substitui, sobreposta com o período anterior, conflito com total da matéria), o assunto resolvido (ícone + texto: "Banco de dados", "Banco de dados (pela matéria)", "Sem assunto") e os erros por linha; "Substituir o anterior" aparece por linha sobreposta, como caixa de seleção explícita; "Gravar" fica bloqueado com erro e explica o motivo (`ActionHint`).
  - Sucesso: volta para a lista com `Notice` `success` ("N linhas importadas. M práticas provisórias passaram a ser substituídas.").
- **`/external-practice/unmapped`** ("Rótulos sem assunto"): lista de rótulos com o total de questões; para cada um, `SelectField` de assunto (e subtópico opcional) e "Salvar só para mim"; nota "Seu mapeamento vale só para a sua conta até o administrador incluí-lo no mapa oficial."; quando o oficial difere do pessoal, "Usar o oficial" apaga a sobreposição.
- **Detalhe do assunto, seção "Caderno na TEC":** `TecTermsNotice` resumido ("O Gabarita não cria cadernos na TEC: monte o caderno lá, à mão, com estes filtros."); uma receita por alvo (lista de definição: Matéria, Assuntos, Banca, Cargo, Anos), com "Copiar filtros" (copia o texto, sem acessar a TEC); campo "Link do caderno" e lista dos links salvos, com a nota de CA-29.
- **Celular (360 px):** linhas do formulário viram cartões empilhados com rótulos visíveis; a prévia vira lista de cartões; alvos de 44 px.
- **Acessibilidade:** cada erro de linha com `aria-describedby` para o campo; resumo de erros no topo com links para os campos; foco vai ao resumo quando a prévia volta com erro.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | Normalização, esquema da linha, CSV (cabeçalho, datas, aspas, limites, erros por linha), banca, `planImport`, mapeamento (referência, matéria, pessoal, sem assunto), substituição de provisórias, λ e janela, compatibilidade de `computeMastery`, receita, link do caderno, dados do mapa | CA-1 a CA-12, CA-14, CA-15, CA-17 a CA-20, CA-22 a CA-28 |
| Componente | Formulário, prévia, avisos dos termos, lista, rótulos sem assunto, receita | CA-6, CA-18, CA-29, CA-34, CA-35 |
| pgTAP | Estrutura, `check`, exclusão por período, índices únicos, RPC atômica e `security invoker`, RLS e isolamento, cascata, mapa só leitura | CA-13, CA-30 a CA-32 |
| Integração | Substituir o idêntico; substituir o sobreposto com confirmação; desfazer lote; limites no servidor; seed do mapa; nenhuma requisição à URL do caderno | CA-7, CA-9, CA-10, CA-16, CA-21, CA-28, CA-33 |
| E2E | Jornada nova "Prática externa": aviso dos termos; digitar 3 linhas → prévia → gravar; colar CSV com uma linha inválida → mensagem por linha → corrigir → gravar; reimportar com sobreposição → recusar → substituir; mapear rótulo sem assunto; desfazer lote; receita e link no detalhe do assunto; usuário B não vê nada de A; teclado; axe; 360 px | CA-19, CA-34 a CA-37 |

Casos-limite do doc 07 aplicáveis: entrada externa inválida, incompleta ou com campos extras recusada com mensagem clara (como no JSON do modo manual da IA); janela de 60 dias com o limite exato do dia 60 e do dia 61 (CA-24); `today` injetado; isolamento entre usuários.

## 7. Riscos e alternativas descartadas
- **Termos da TEC.** O risco desta opção é baixo (relatório § 4): o usuário lê os próprios números e os digita. A interface nunca sugere extensão, script ou "importar da TEC automaticamente". O revisor confere que não há `fetch` para `tecconcursos.com.br` em nenhum lugar do código (busca no CI por esse host fora de textos e testes).
- **Erro de digitação** distorce o domínio. Mitigação: prévia antes de gravar, `correct + wrong ≤ done`, desfazer por lote e peso λ = 0,5.
- **Lote grosso** (um mês numa linha) reabre assunto sozinho. Mitigação: a regra de queda exige respostas internas (SPEC-011); a tendência ignora lotes longos (SPEC-013).
- **Rótulos da TEC mudam de nome.** O lote antigo fica com o rótulo antigo. Mitigação: o administrador inclui o rótulo novo no mapa; o antigo continua mapeado.
- **Administrador não vê as sugestões pessoais** (RLS). Mitigação provisória: o próprio dono usa a tela e leva os rótulos dele para o JSON; para outros usuários, ver Q-E3.
- **Ordem com a SPEC-010.** A provisória nasce na conclusão do item do plano, que é da SPEC-010. Se a SPEC-010 for implementada antes, o registro fica em `schedule_items` e esta spec o copia (Q-E6).
- **Descartado:** deduplicar apagando as provisórias na importação. É irreversível e impede o "desfazer"; a substituição na leitura dá o mesmo resultado sem perda.
- **Descartado:** chave única só por igualdade de período. Não pega sobreposição parcial, que é o caso comum (mês × quinzena).
- **Descartado:** distribuir um lote entre vários assuntos ou dias proporcionalmente. Inventaria dado (relatório § 6).
- **Descartado:** guardar o link do caderno como material de referência. O link é privado e só abre logado (relatório § 4).
- **Descartado:** biblioteca de CSV. O formato é fixo e pequeno; um analisador puro de ~60 linhas, com testes, evita dependência.

**Termos novos para o glossário (antes do código):** caderno (TEC) → notebook; receita de caderno → notebook recipe; link do caderno → `external_notebook` (valor de `note_kind`); lote de importação → import batch / `batch_id`; prática provisória → provisional (`external_practice_status`); substituída → superseded; rótulo externo → external label (`external_subject`, `external_topic`); chave normalizada → normalized key (`subject_key`, `topic_key`); sem assunto → unmapped; mapeamento pela matéria → subject fallback; sobreposição de mapeamento → subject map override / `external_subject_overrides`; peso do dado externo → external weight (`EXTERNAL_WEIGHT_LAMBDA`); origem externa → external source (`external_source`).

## 8. Perguntas em aberto
| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| Q-19 | TEC: aceita a recomendação do relatório (opção (a) como digitação assistida e CSV; (b) e (c) descartadas pelos termos; cadernos criados por você com a receita)? | ver o relatório e o ADR-019 | (a) | **Sim** (sem "sim", esta spec fica em rascunho ou é cancelada) — **Respondida (dono, 2026-12-03): sim** |
| Q-20 | Peso do dado externo no domínio | λ = 0; 0,5; 1 | 0,5 | Não (o valor é uma constante) |
| Q-E1 | Limites | CSV com [200] linhas e [64 KB]; [50] linhas por formulário; [5.000] linhas por usuário; período de até [366] dias; receita com [5] anos | Os valores entre colchetes | Não |
| Q-E2 | Quando o mapa oficial difere do seu, qual vale? | (a) o seu (ADR-011), com aviso e "Usar o oficial"; (b) o oficial substitui o seu | (a) | Não |
| Q-E3 | Como o administrador fica sabendo de rótulos sem mapeamento de outros usuários? | (a) não fica: só os seus entram no mapa; (b) link "Sugerir ao administrador", que abre uma issue pré-preenchida no GitHub, enviada pelo próprio usuário, só com os rótulos; (c) função do banco que devolve contagens anônimas de rótulos sem mapeamento | (a) agora; (b) quando houver outros usuários. (c) exige função `security definer` sobre dado pessoal; avaliar com ADR | Não |
| Q-E4 | Mapeamento pela matéria quando o assunto da TEC não tem entrada própria (CA-17) | aceitar com o rótulo "pela matéria"; exigir mapeamento exato | Aceitar, porque reduz "sem assunto" sem inventar: a matéria já foi mapeada para o assunto principal | Não |
| Q-E5 | Combinação com o domínio inicial da autoavaliação (SPEC-009, k respostas virtuais) | (a) as virtuais se diluem com `respondidas_int + λ × feitas_ext`; (b) só com as internas | (a), porque prática externa também é evidência real | **Sim** (coordenar com a SPEC-009) |
| Q-E6 | Onde a SPEC-010 grava "fiz N questões na TEC" ao concluir item? | (a) chama `recordProvisionalPractice` desta spec, que entra antes ou junto; (b) grava em `schedule_items`, e esta spec copia uma vez | (a), se a ordem das fases permitir; senão (b) | Não |
| Q-E7 | A banca por linha deve ser opcional? | opcional; obrigatória; não existir | Opcional: a tela da TEC pode não separar por banca, e o painel trata a ausência (SPEC-013) | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-03 | Criação (rascunho da opção (a) do relatório da TEC, aguardando Q-19) |
