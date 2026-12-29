---
name: exam-extractor
description: Prepara um arquivo de prova da pasta privada do banco de questões para a carga, sem mudar o texto. Modo conferir (compara com o PDF oficial e troca a fonte de agregador pela oficial) e modo classificar (assuntos da taxonomia). Use quando o dono pedir para conferir ou classificar uma prova.
version: 1.1.0
---

# Preparar arquivo de prova (SPEC-016)

A skill edita **um** arquivo `papers/<id>.json` da pasta do banco (padrão `data/question-bank`) e termina num relatório. Ela não carrega nada: a carga é do dono, pelo runbook `docs/operacao/carga-do-banco-de-questoes.md`.

## Entradas
- Modo: `conferir` ou `classificar`. Extrair prova nova ainda não faz parte da skill.
- `id` da prova e a pasta do banco.
- Só no modo conferir: o PDF oficial do caderno (e do gabarito, se houver) em `<banco>/sources/<id>/`, com a URL de onde veio.

## Modos

### Passos comuns (nos dois modos, nesta ordem)
1. Rode `npm run questions:load -- --bank <banco> --paper <id> --check` (precisa do Supabase local: `npm run db:start`). Se aparecer "Já carregada", **pare**.
2. O Supabase local não sabe o que já está em produção. As provas carregadas em produção em 2026-12-11 são `stj-2024-analista-sistemas`, `stj-2024-analista-suporte-ti`, `tjmg-2022-analista-ti`, `trf6-2024-analista-sistemas` e `tse-2024-analista-ti`: para elas, **pare**. Para qualquer outra, confirme com o dono que ela não foi carregada depois disso. Ao parar, explique que alterar prova carregada depende da fase 2 da SPEC-022 e não toque no arquivo.
3. Copie o arquivo para `<banco>/work/<id>/<id>.before.json`, antes de qualquer edição.
4. Faça o trabalho do modo.
5. Acrescente ao fim de `notes` a linha `exam-extractor <versão> · <modo> · <AAAA-MM-DD>`, com a versão do frontmatter acima e `<modo>` igual a `conferir` ou `classificar`.
6. Rode a guarda (`classify` para classificar, `verify` para conferir) e o `--check` de novo:
   ```bash
   npm run bank:compare -- --bank <banco> --paper <id> --before <banco>/work/<id>/<id>.before.json --mode classify|verify
   npm run questions:load -- --bank <banco> --paper <id> --check
   ```
   A guarda exige a linha do passo 5 e não aceita apagar nem reescrever `needs_manual_check`. Se ela falhar, restaure o arquivo pela cópia e refaça.
7. Entregue o relatório.

### conferir
1. Sem o PDF em `sources/<id>/`: procure o caderno **só** nos domínios de `OFFICIAL_SOURCE_HOSTS` (`src/modules/questions/domain/exam-paper-file.ts`), mostre a URL ao dono e só baixe depois da confirmação. Se não achar, peça o arquivo ao dono. Agregador nunca é fonte.
2. Rode a fidelidade (ambiente Python em `tools/question-bank/README.md`):
   ```bash
   ~/.venvs/question-bank/bin/python -I tools/question-bank/check_fidelity.py --bank <banco> papers/<id>.json sources/<id>/<caderno>.pdf
   ```
3. **Zero trechos não encontrados** (os "não verificáveis pelo PDF" não contam) e URL `https` de domínio oficial: troque a URL do item `caderno` em `sources` (e `file`, pelo nome do PDF em `sources/<id>/`).
4. A fidelidade separa os trechos em dois grupos:
   - **Não verificáveis pelo PDF** (só as linhas que começam por `[imagem]`): descrevem uma imagem, que o `pdftotext` não lê. Não impedem a troca da fonte, mas as questões afetadas ganham `needs_manual_check` ("conferir a imagem no caderno") e entram na parte 7 do relatório, pelo número.
   - **Não encontrados** (diferença de texto, ou fórmula transcrita de imagem sem o marcador, mesmo em questão com figura): preencha `needs_manual_check` das questões afetadas com o motivo e **não** troque a fonte. Trecho de texto-base vai em `needs_manual_check` das questões que o usam.
5. Com o gabarito oficial: confira `answer`, `status`, `status_note` e `answer_key`, ajuste só o que divergir e registre o gabarito anterior em `answer_changed_from`.

### classificar
1. Leia `data/taxonomy/topics.json` (chave `topics`; o subtópico da questão é o `name`, não a `key`).
2. Preencha `topics` de **todas** as questões, inclusive as de conhecimentos gerais e as que dependem de figura: 1 a 3 itens `{ "topic_id", "subtopic", "confidence" }`, com `subtopic` igual ao texto da taxonomia ou `null`.
3. `confidence`: `high` quando o enunciado nomeia o assunto; `medium` quando é preciso inferir; `low` quando há outra leitura razoável.

## Regras
- Nunca invente gabarito nem texto. O que não leu ou não conferiu vai para `needs_manual_check`.
- Nunca edite `statement`, `options`, `command`, `stimuli` nem a ordem das questões, nem acrescente o marcador `[imagem]` (quem marca é o dono). Diferença de texto é corrigida pelo dono, à mão.
- Classifique só com ids e subtópicos da taxonomia, incluindo o assunto geral das questões gerais e das com figura.
- Nunca apague nem reescreva um `needs_manual_check` já preenchido (quem o resolve é o dono); um motivo novo é acrescentado ao texto que já está lá.
- Nunca preencha `outdated`: rode `npm run bank:audit-outdated -- --bank <banco>` e apenas liste as candidatas.
- Nunca edite prova já carregada.
- Troque a fonte só por domínio oficial e sem trechos não encontrados; os não verificáveis pelo PDF não impedem a troca, mas ficam em `needs_manual_check`.
- Escreva só dentro da pasta do banco, nunca no repositório (ADR-025).
- Nunca rode `questions:load` com `--remote` nem sem `--check`.

## Relatório
Siga `reference/report-template.md`, em português, no terminal. Não copie enunciado nem alternativa para o relatório: cite pelo número.

## Exemplo
`examples/paper.example.json` é um arquivo de prova fictício (órgão "TRT-99") já classificado, no formato 1.1.
