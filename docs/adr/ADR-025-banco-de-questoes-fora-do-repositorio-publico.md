# ADR-025 — Arquivos do banco de questões fora do repositório público

**Status:** aceito · **Data:** 2026-11-30 · **Origem:** Etapa 0; [SPEC-016](../specs/SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md) · **Substituído em parte por:** [ADR-028](ADR-028-extracao-de-provas-so-no-claude-code-validada-pelo-zod.md)

## Contexto
O repositório `gabarita` é público (doc 02: o GitHub Actions não tem segredo porque o repositório é público). A pasta `data/question-bank/` está versionada desde o commit `bdbe78c` (2026-11-18), que já está na `main` do remoto: 11 provas com enunciados, textos-base, 11 figuras recortadas dos cadernos, configs de extração com trechos das provas e o relatório de fidelidade.

O próprio `data/question-bank/README.md` diz: "Uso privado. Os cadernos trazem o aviso de que a divulgação é proibida. Mantenha este diretório fora de repositório público". A SPEC-006 (§ 7) registra o risco de direitos autorais e diz que o banco não é redistribuído. Hoje ele está publicado.

## Decisão
O dono decidiu em 2026-11-30 que **não haverá repositório novo**, nem público nem privado.

1. O repositório da aplicação continua **público**, o mesmo de hoje.
2. O conteúdo de provas (`papers/`, `assets/`, `questions.jsonl`, `stimuli.jsonl`, `index.json`, `tools/config/`, relatórios) fica numa **pasta local ignorada pelo Git** (`data/question-bank/`, posta no `.gitignore`). A cópia de segurança dessa pasta é feita pelo dono, fora do Git.
3. Os **scripts genéricos** de extração (`tools/scripts/*.py`, sem texto de prova) e o esquema gerado ficam no repositório público, em `tools/question-bank/`, e recebem o caminho do banco por argumento (`--bank <dir>`) ou pela variável `GABARITA_QUESTION_BANK_DIR`.
4. O **histórico é reescrito** para remover `data/question-bank/` (ex.: `git filter-repo --path data/question-bank --path data/seed/question-bank --invert-paths`; o segundo é o caminho antigo, usado no commit `b1c2fac`), com *force push* da `main` e das branches remotas. Antes: árvore de trabalho commitada, `main` local atualizada, cópia da pasta do banco e backup do repositório fora dele. A reescrita só é executada com confirmação do dono no momento.
5. **Fixtures, exemplos de skill, specs e testes usam só conteúdo fictício.** Nenhuma questão real, redação real ou trecho de caderno entra no repositório público.

## Limite conhecido
O remoto mantém refs `refs/pull/N/head`, que o dono do repositório não consegue reescrever nem apagar. Em 2026-11-30, as dos PRs 2 a 8 apontam para commits que contêm o banco. Depois do *force push*, o conteúdo continua acessível por elas até o suporte do GitHub removê-las, a pedido do dono. Clones e forks já feitos não são alcançados.

## Alternativas consideradas
- **Mover o banco para um repositório privado:** daria versionamento ao banco. Descartada pelo dono (sem repositório novo).
- **Renomear o repositório atual e criar um público novo com o mesmo nome:** dispensaria o suporte do GitHub. Descartada pelo mesmo motivo.
- **Tornar o repositório privado:** fecha o acesso sem reescrever histórico, mas quebra o link divulgado do projeto.
- **Criptografar a pasta no repositório público** (git-crypt, gpg): acrescenta ferramenta e chave a gerenciar; erro de configuração publica o texto claro.
- **Manter como está:** contraria o aviso dos cadernos e o próprio README do banco.

## Consequências
- O banco deixa de ter histórico de versões. O backup da SPEC-002 cobre o Postgres, não os arquivos: uma perda de disco sem cópia apaga o trabalho de extração. `git clean -x` também apaga a pasta ignorada.
- A skill A1 (SPEC-016) escreve no caminho do banco recebido por argumento, que nunca é uma pasta versionada.
- O script de auditoria de desatualizadas (SPEC-006, Emenda 1) lê o banco pelo mesmo argumento e grava o relatório dentro dele.
- Clones antigos precisam ser refeitos, porque os hashes mudam.
- O ADR-023 vale sem mudança.
