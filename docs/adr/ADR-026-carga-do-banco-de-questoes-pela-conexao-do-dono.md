# ADR-026 — Carga do banco de questões por script local com a conexão do dono do banco

**Status:** aceito (dono, 2026-12-11) · **Data:** 2026-12-11 · **Origem:** [SPEC-022](../specs/SPEC-022-carga-do-banco-de-questoes.md) · **Substitui em parte:** [ADR-023](ADR-023-arquivos-de-prova-como-area-de-preparacao.md), item 3 da decisão (importador da aplicação); [ADR-021](ADR-021-escrita-em-lote-por-funcao-sql.md), só a regra "`execute` concedido só a `authenticated`" para funções que gravam referência

## Contexto
Desde a SPEC-007 (ADR-014 § A.2), `papers`, `questions` e `question_topics` são somente leitura para a aplicação, e `import_question_batch` perdeu o `execute` para `authenticated`. O ADR-018 (opção A, aceita) manda carregar as provas "pelo dono, da máquina local, direto no banco de produção, por um script dedicado, com a senha do banco só na sessão do terminal, como o `db:push` do ADR-008". A Emenda 2 da SPEC-006 removeu a importação pela aplicação. Hoje não há caminho para levar questões à produção.

Três fatos do código pesam na escolha:
- `import_question_batch` exige uma linha aberta em `ai_requests`, que é **tabela pessoal** (`user_id` com FK para `auth.users` e `on delete cascade`). Uma carga administrativa teria de criar uma solicitação "de mentira" na conta do dono, e apagar essa conta apagaria a trilha.
- Os scripts locais já usam `SUPABASE_DB_PASSWORD` só na sessão (`scripts/remote-env.ts`), e o `supabase link` grava `supabase/.temp/project-ref` e `supabase/.temp/pooler-url` (endereço do *pooler* de sessão, sem senha). A conexão direta do plano gratuito é só IPv6, o que costuma falhar no WSL; o *pooler* de sessão funciona em IPv4.
- O `docs/02-arquitetura.md` § Segurança ainda diz "chave `service_role` usada somente em scripts locais de carga", o que contradiz o ADR-008 ("a chave secreta do remoto não é usada").

## Decisão
1. **Quem grava:** o papel dono do banco (`postgres`), a partir da máquina do dono, por `npm run questions:load`. Nada de `service_role`, nem na Vercel nem na máquina local.
2. **Como conecta:** cliente Postgres `pg` (dependência só de desenvolvimento), no endereço de `supabase/.temp/pooler-url` com a senha de `SUPABASE_DB_PASSWORD`, digitada pelo dono na sessão do terminal (`read -s`). Alvo local por padrão (`127.0.0.1:54322`, Supabase local); o remoto só com `--remote` e confirmação digitando o identificador do projeto, como no `db:push`.
3. **O que grava:** uma função nova, `load_exam_paper(p_paper jsonb, p_questions jsonb)`, `security invoker`, `search_path` fixo, sem regra de negócio, sem `ai_requests`, uma prova por chamada (tudo ou nada). `execute` revogado de `public`, `anon`, `authenticated` e `service_role`: só o dono do banco a executa. Continua valendo o resto do ADR-021 (função só escreve, erros por código, pgTAP obrigatório).
4. **Onde fica a validação:** a mesma do domínio (`validatePaperBatch`, `content_hash`, regras do arquivo de prova), rodada pelo script antes de gravar. A prévia da aplicação vira um resumo no terminal, sem texto de questão.
5. **Rastro da carga:** `papers.source_key` (o `id` do arquivo, único) e `papers.created_at`. A carga não escreve em `ai_requests`.

## Alternativas consideradas
- **Chave secreta (`service_role` ou `sb_secret_…`) só na máquina do dono, com `supabase-js`:** reaproveitaria `importQuestionBatch` da camada `data/`. Mas a chave é um *token* de longa duração que ignora toda a RLS por HTTPS, de qualquer lugar; não é digitável (seria colada e tenderia a parar num `.env`), e exigiria conceder `execute` a `service_role`. Contraria o ADR-008. Descartada.
- **`supabase db query --remote --file` (CLI já fixada no projeto):** sem dependência nova. Mas obriga a montar um arquivo SQL com o texto das provas (em disco, mesmo que temporário), a escapar o JSON dentro do SQL e a interpretar a saída da CLI; o modo de autenticação no remoto (senha ou *token* de acesso da CLI) não está documentado no `--help` e mudou entre versões. Fica como plano B se o `pg` não conectar.
- **Reaproveitar `import_question_batch` criando uma `ai_requests` na conta do dono:** sem migração de função, mas prende dado de referência a uma linha pessoal, polui o registro de IA do dono e some com a exclusão da conta. Descartada.
- **Inserções diretas numa transação aberta pelo script, sem função:** possível com `pg`, mas a gravação sairia do pgTAP e ficaria presa ao transporte. Descartada.
- **Tela de administração com `is_admin()`:** o ADR-014 (A.5) a deixa para spec e ADR próprios. Descartada por ora.

## Consequências
- `package.json` ganha `pg` e `@types/pg` em `devDependencies`; nada entra no pacote da aplicação.
- O `docs/02-arquitetura.md` § Segurança passa a dizer "a senha do banco é usada só na sessão do terminal, por scripts locais (migração, backup, carga); a chave `service_role` não é usada".
- `import_question_batch` fica sem uso. Sai numa migração de contração futura, quando a SPEC-016 e a SPEC-022 estiverem fechadas.
- Os arquivos do domínio usados pelo script precisam de importações relativas com extensão `.ts` (como `outdated.ts` já faz), porque o Node executa o script sem empacotador.
- A atualização de prova já carregada (gabarito definitivo, anulação, desatualizada) segue o mesmo modelo, com outra função só do dono (fase 2 da SPEC-022).
- Se um dia houver mais de um administrador ou tela de administração, este ADR é revisto junto com o `is_admin()` do ADR-014.
