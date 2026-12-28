# ADR-023 — Arquivos de prova como área de preparação, com o esquema Zod como fonte

**Status:** aceito · **Data:** 2026-11-30 · **Origem:** [SPEC-016](../specs/SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md) · **Substituído em parte por:** [ADR-028](ADR-028-extracao-de-provas-so-no-claude-code-validada-pelo-zod.md)

## Contexto
Existem hoje duas representações de uma prova:
- **`data/question-bank/papers/<id>.json`** (formato `exam_paper`, JSON Schema draft 2020-12, `schema_version: "1.0"`), produzido por scripts Python a partir dos PDFs, com 11 provas e 900 questões. Tem campos que o banco não tem (`stimuli`, `command`, `section`, `subject`, `answer_changed_from`, `duplicate_of`, figuras, discursiva da prova) e não tem classificação por assunto (`topic_ids` vazio).
- **O JSON de extração da SPEC-006** (`schema_version: 1`, § 5.5), colado na tela de importação, validado por Zod e gravado por `import_question_batch`.

A SPEC-006 (P3) decidiu que as questões vivem **só no banco**, com exportação. Os arquivos em `data/question-bank` não são citados por ela, e não há caminho deles até o banco. Duas fontes da verdade para o mesmo conteúdo divergiriam em silêncio.

## Decisão
1. **Papéis.** O arquivo de prova é a **área de preparação** da extração (A1): é onde a prova é montada, conferida contra o PDF e classificada. Depois de importada, a **fonte da verdade é o banco** (P3 continua valendo). O arquivo continua útil para refazer uma extração e para levar ao banco as poucas mudanças oficiais que acontecem depois (gabarito definitivo, anulação, marca de desatualizada), por uma lista fechada de campos (SPEC-016, "atualização por reimportação").
2. **Um formato de arquivo, um esquema.** O esquema do arquivo passa a ser escrito em **Zod** (`examPaperFileSchema`, em `src/modules/questions/actions/`), versão `1.1`. O JSON Schema usado pelo `flatten.py` é **gerado** a partir dele (`z.toJSONSchema`, `npm run bank:schema`), não escrito à mão.
3. **Um só caminho de validação e escrita.** O importador da aplicação aceita o arquivo de prova, converte-o por uma função pura (`examPaperToBatch`) no mesmo `PaperBatch` da SPEC-006 e reaproveita `validatePaperBatch`, a prévia, a amostra de conferência e `import_question_batch`. O JSON colado da SPEC-006 continua aceito para quem extrair sem a skill.

## Alternativas consideradas
- **Dois esquemas escritos à mão** (JSON Schema para o Python, Zod para a aplicação): divergem com o tempo; a regra do ADR-022 ("valida no mesmo Zod do importador") ficaria falsa para o `flatten.py`.
- **A skill A1 gerar direto o JSON da SPEC-006:** perde `stimuli`, figuras, discursiva, `answer_changed_from` e `duplicate_of`, que servem à conferência e a funções futuras; e o trabalho já feito nas 900 questões teria de ser refeito.
- **Importar `questions.jsonl` por script local com `service_role`:** pula validação, amostra e `ai_requests`; contraria a P3 da SPEC-006.
- **Arquivo como fonte da verdade permanente** (banco regenerado a partir dos arquivos): contraria a P3; respostas e cartões apontam para `questions.id` (uuid) e não sobreviveriam a uma regeneração.

## Consequências
- O `flatten.py` passa a validar contra o JSON Schema gerado; a versão `1.0` dos 11 arquivos é migrada para `1.1` por script (campos novos com valores nulos), sem mudar conteúdo.
- `papers` ganha `source_key` (o `id` do arquivo, único) para casar arquivo e prova na reimportação.
- Correção de conteúdo (enunciado, alternativa) de questão já importada continua fora (SPEC-006, p): reimportar com conteúdo diferente é bloqueado e o procedimento é o do runbook.
- Onde os arquivos ficam está decidido no ADR-025 (pasta local ignorada pelo Git).
