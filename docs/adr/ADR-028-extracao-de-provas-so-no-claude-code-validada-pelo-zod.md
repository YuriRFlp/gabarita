# ADR-028 — Extração de provas só no Claude Code, validada pelo esquema Zod, com o banco por argumento

**Status:** aceito · **Data:** 2026-12-21 · **Origem:** [SPEC-016](../specs/SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md) (revisão de 2026-12-21, Q1, Q5 e Q6) · **Substitui em parte:** [ADR-022](ADR-022-skills-de-estudo-no-modo-manual.md) (item 3 e, só para a skill A1, o item 4); [ADR-023](ADR-023-arquivos-de-prova-como-area-de-preparacao.md) (item 2, só o JSON Schema gerado e o `npm run bank:schema`, e a primeira consequência); [ADR-025](ADR-025-banco-de-questoes-fora-do-repositorio-publico.md) (item 3, só "e o esquema gerado" e a variável `GABARITA_QUESTION_BANK_DIR`)

## Contexto
Três decisões de 2026-11-30 supunham que o arquivo de prova chegaria ao banco pela aplicação:

- **ADR-022, item 3:** a extração (skill A1, `exam-extractor`) gravaria `ai_requests` (`type = 'paper_extraction'`) na importação do arquivo pela aplicação, com a versão da skill em `reference` (item 4).
- **ADR-023, item 2:** o JSON Schema usado pelo `flatten.py` seria gerado do Zod (`npm run bank:schema`), para o Python e a aplicação validarem pelo mesmo esquema.
- **ADR-025, item 3:** os scripts Python e o "esquema gerado" iriam para `tools/question-bank/`, com o banco por `--bank` ou pela variável `GABARITA_QUESTION_BANK_DIR`.

Desde então:

- A Emenda 2 da SPEC-006 retirou a importação pela aplicação, e o [ADR-026](ADR-026-carga-do-banco-de-questoes-pela-conexao-do-dono.md) (aceito) pôs a carga num script do dono (`npm run questions:load`), que **não escreve em `ai_requests`** (item 5). O ADR-026 declarou substituir só o item 3 do ADR-023, não o item 3 do ADR-022 (divergência já registrada na SPEC-018, D-7).
- O `questions:load -- --check` (SPEC-022) valida cada arquivo pelo `examPaperFileSchema` e pelas regras do domínio, sem gravar. É a validação que decide se a prova carrega.
- No banco local, os 11 arquivos estão na versão 1.1 desde 2026-12-11, mas o `schema/exam_paper.schema.json` continua escrito à mão na versão 1.0 (`schema_version` constante `"1.0"`, sem `topics`, `agency_kind` e `needs_manual_check`). O `flatten.py` recusaria todos os arquivos. Os arquivos que ele gera (`questions.jsonl`, `stimuli.jsonl`, `index.json`) são de 2026-11-18 e não têm consumidor: a SPEC-022 descartou carregar a partir do `questions.jsonl`.
- Os scripts TypeScript do banco (`bank:audit-outdated`, `bank:migrate-schema`, `questions:load`) recebem a pasta só por `--bank`. A variável de ambiente nunca foi implementada.

## Decisão
1. **A skill `exam-extractor` não passa pela aplicação.** Ela roda no Claude Code, na máquina do dono (`.claude/skills/exam-extractor/`, como no item 6 do ADR-022), e só escreve na pasta do banco. A carga é a do ADR-026, sem `ai_requests`. O rastro de qual instrução produziu o arquivo é uma linha em `notes` do próprio arquivo, `exam-extractor <versão> · <modo> · <AAAA-MM-DD>`, acrescentada a cada execução, sem mudança de esquema. No banco, o rastro continua sendo `papers.source_key` e `papers.created_at`.
2. **Uma só validação: o Zod.** O arquivo de prova é validado só pelo `examPaperFileSchema` e pelas regras do domínio, por `npm run questions:load -- --bank <pasta> --paper <id> --check` (Supabase local ligado). Saem o JSON Schema, o `flatten.py` e os arquivos gerados por ele. Nenhum script Python valida o formato do arquivo final.
3. **O banco só por argumento.** Todo script do banco, TypeScript ou Python, recebe a pasta por `--bank <pasta>`. Não há variável de ambiente.

## Alternativas consideradas
- **Gerar o JSON Schema do Zod (`z.toJSONSchema`) e manter o `flatten.py` validando** (ADR-023 item 2): mantém dois validadores para o mesmo arquivo, mais uma dependência Python (`jsonschema`) e um comando, para uma validação que o `--check` já faz com as regras do domínio, que o JSON Schema não expressa (assunto existente na taxonomia, fonte oficial, `needs_manual_check`). Também manteria `questions.jsonl` e `index.json`, que ninguém lê.
- **Manter o `flatten.py` só para gerar os `.jsonl`, sem validar:** saída sem consumidor, que envelhece em silêncio (já aconteceu: a de hoje é anterior à 1.1).
- **Registrar a extração em `ai_requests` na conta do dono:** é o item 3 do ADR-022; o ADR-026 já descartou prender dado de referência a uma linha pessoal, que some com a exclusão da conta.
- **Campo novo de proveniência no arquivo (versão 1.2):** mais estruturado que a linha em `notes`, mas exige migração de esquema e do `bank:migrate-schema` para um dado que ninguém consulta por programa.
- **Variável `GABARITA_QUESTION_BANK_DIR`:** evita repetir o caminho, mas cria um segundo jeito de apontar para o banco que os testes e as guardas de "pasta não versionada" teriam de cobrir; o caminho é sempre o mesmo (`data/question-bank`) e cabe no runbook.

## Consequências
- O ADR-022 continua valendo para as skills empacotadas (`ai/skills/`, itens 1, 2, 4 a 7). Para a A1, o item 3 deixa de valer e o item 4 é substituído pela linha em `notes`.
- O ADR-023 continua valendo nos itens 1 (arquivo como área de preparação) e 2 (Zod como fonte do formato, versão 1.1), sem o JSON Schema gerado. O item 3 já tinha sido substituído pelo ADR-026.
- O ADR-025 continua valendo; `tools/question-bank/` recebe só os scripts genéricos de extração.
- A skill termina sempre com o `--check`, o que exige o Supabase local ligado (`npm run db:start`) na sessão de extração.
- O dono apaga da pasta do banco `schema/`, `questions.jsonl`, `stimuli.jsonl`, `index.json` e a cópia antiga dos scripts (`tools/`), pelo runbook. Não há impacto no repositório público, que nunca teve esses arquivos depois da reescrita do histórico.
- Se um dia outro programa precisar do banco em linhas (`.jsonl`), ele lê os arquivos pelo `examPaperFileSchema`, não por um formato paralelo.
