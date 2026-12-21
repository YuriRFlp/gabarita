# ADR-022 — Skills de estudo como parte do modo manual de IA

**Status:** aceito · **Data:** 2026-11-30 · **Complementa:** [ADR-002](ADR-002-modos-de-ia.md) · **Origem:** [SPEC-016](../specs/SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md), [SPEC-017](../specs/SPEC-017-correcao-de-discursivas-por-skill.md), [SPEC-018](../specs/SPEC-018-tutor-de-erros-por-skill.md) · **Substituído em parte por:** [ADR-028](ADR-028-extracao-de-provas-so-no-claude-code-validada-pelo-zod.md)

## Contexto
O ADR-002 define o modo `manual`: a plataforma gera o prompt, o dono cola no chat do Claude e importa a resposta; cada interação fica em `ai_requests` (`prompt not null`, `raw_response`, `status`). A SPEC-006 já segue esse fluxo na extração de provas e nas inéditas.

O dono quer três "agentes de estudo" com instruções longas e estáveis, que não cabem bem num prompt gerado a cada uso:
- **exam-extractor** (A1): roda no Claude Code, lê o PDF do caderno e do gabarito, usa os scripts Python da extração e escreve o arquivo da prova no disco. Não passa pela plataforma na hora da extração.
- **essay-grader** (A2) e **error-tutor** (A3): rodam no Claude (aplicativo e celular) como skills empacotadas em `.zip`, com a foto da folha manuscrita (A2) ou as questões erradas (A3).

Três atritos com o ADR-002: (1) o prompt não é mais gerado inteiro pela plataforma; (2) `ai_requests.prompt` é `not null`; (3) o A1 nem toca na plataforma durante a extração.

## Decisão
1. **Skill é uma forma do modo `manual`, não um quarto modo.** O modo continua `off`, `manual` ou `api` (`settings.ai_mode`). No modo `off`, as telas que importam saída de skill ficam ocultas, como as demais funções de IA.
2. **Divisão do prompt.** A skill guarda as **instruções estáveis** (como corrigir, como explicar, regras contra nota inflada, formato de saída). A plataforma gera o **pacote de entrada** (dados do caso: tema, rubrica, limites, questões, respostas do dono) e o grava em `ai_requests.prompt`. Assim o ADR-002 continua valendo ao pé da letra: a plataforma gera o que é colado e importa o que volta.
3. **A1 é a exceção controlada:** a extração acontece no Claude Code, fora da plataforma. O registro em `ai_requests` nasce na **importação** do arquivo da prova (`type = 'paper_extraction'`): `prompt` recebe uma descrição sintética (`skill exam-extractor <versão>; arquivo <id>.json; sha256 <hash>`), `raw_response` recebe o conteúdo do arquivo, e a importação fecha a solicitação como na SPEC-006.
4. **Identificação da skill sem migração:** `ai_requests.reference` (já `jsonb`) leva `{"skill": "<nome>", "skill_version": "<semver>"}`. A versão fica no frontmatter do `SKILL.md` e sobe a cada mudança de instrução.
5. **Saída sempre validada pelo mesmo Zod da importação.** Todo JSON devolvido por uma skill é validado pelo esquema Zod do importador correspondente (em `actions/`) e pelas regras de coerência do domínio. Se o importador ainda não existe, a spec da skill define o esquema e o importador. Cada skill traz um exemplo de saída válida, com **conteúdo fictício**, e um teste unitário valida esse exemplo contra o esquema; mudar o esquema sem atualizar a skill quebra o teste.
6. **Onde ficam e como se empacotam.**
   - A1: `.claude/skills/exam-extractor/` (skill do Claude Code, versionada).
   - A2 e A3: `ai/skills/<nome>/SKILL.md` (+ `examples/`), versionadas; `npm run skills:pack` gera `dist/skills/<nome>.zip` (pasta já ignorada pelo Git) para enviar ao Claude.
   - Instruções em português; nomes de pastas, arquivos e chaves do JSON em inglês (ADR-007).
7. **Tipos de solicitação:** A1 usa `paper_extraction` (SPEC-006); A2 usa `essay_grading` (existente); A3 usa o valor novo `error_tutoring` (SPEC-018), porque a saída mistura explicação e cartões e a trilha de auditoria precisa distinguir.

## Alternativas consideradas
- **Quarto modo de IA `skill`:** misturaria "onde roda" com "se a IA está ligada"; o modo `off` teria de desligar dois modos; nenhuma regra muda de fato entre manual e skill.
- **Tornar `ai_requests.prompt` anulável** e gravar só a referência à skill: perde o registro do que foi enviado (dados do caso), que é o que permite auditar uma nota ou um cartão depois; exige migração de expansão sem ganho.
- **Coluna nova `ai_requests.skill`:** mais explícita que o `jsonb`, mas uma coluna para dois campos de metadado sem consulta prevista. Fica como evolução se o painel quiser filtrar por skill.
- **Manter tudo como prompt gerado pela plataforma (sem skills):** funciona, mas o prompt de correção com regras contra nota inflada e o tutor de erros ficariam longos e repetidos a cada uso; no celular, a skill instalada evita colar instruções.
- **A1 gravando direto no banco** (script local com `service_role`): o doc 02 permite `service_role` só em carga local, mas a SPEC-006 (P3) decidiu que as questões entram pela aplicação, com validação, amostra conferida e registro em `ai_requests`; o script pularia tudo isso.

## Consequências
- O doc 02 (§ Modos de IA) ganha uma linha: no modo manual, as instruções podem vir de uma skill versionada; a plataforma continua gerando o pacote de entrada e importando a saída.
- A versão da skill aparece em cada `ai_requests`, o que permite saber qual instrução produziu uma nota ou um cartão.
- Um teste por skill amarra exemplo e esquema; o CI pega a divergência.
- O repositório é público: exemplos e instruções nunca trazem questão real, redação real nem dado pessoal (ver ADR-025).
- Se o modo `api` vier, a mesma divisão serve: as instruções da skill viram o *system prompt* e o pacote de entrada vira a mensagem.
