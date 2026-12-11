# ADR-021 — Escrita em lote atômica por função SQL `security invoker`

**Status:** aceito · **Data:** 2026-11-20 · **Origem:** [SPEC-006](../specs/SPEC-006-banco-de-questoes.md) § 5.3

## Contexto
A importação de uma prova grava, de uma vez, a prova (`papers`), dezenas de questões (`questions`), os assuntos de cada uma (`question_topics`) e marca a solicitação de IA como importada (`ai_requests`). O lote precisa entrar inteiro ou não entrar (SPEC-006, CA-20): uma prova pela metade quebra a numeração, a cobertura e a deduplicação.

O `supabase-js` fala com o PostgREST, que executa cada chamada numa transação própria; não há transação que abranja várias chamadas. A mesma necessidade vai voltar (por exemplo, montar um simulado com `mock_exams` e `mock_exam_questions`).

Restrições: a aplicação não usa `service_role` nem a senha do banco (doc 02, ADR-008); a RLS precisa valer (ADR-005); regra de negócio fica em `domain/` (doc 06).

## Decisão
Quando uma escrita precisa ser atômica em várias linhas ou tabelas, a camada `data/` chama uma função PL/pgSQL por `supabase.rpc`, com estas regras:
- `security invoker` (a RLS de quem chama vale) e `search_path` fixo.
- `execute` revogado de `public` e `anon`, concedido só a `authenticated`.
- A função **só escreve**: recebe dados já validados pelo domínio e pelas ações, confia nas restrições do banco e não contém regra de negócio.
- Erros esperados levantam código próprio (`GBnnn`) ou deixam passar o da restrição (`23505`, `23514`); a camada `data/` os traduz para resultado tipado.
- Toda função tem pgTAP: permissão de execução, sucesso, desfazer tudo em falha e comportamento sob a RLS.
- Funções entram por migração, como qualquer mudança de schema, e aparecem nos tipos gerados.

## Alternativas consideradas
- **Inserções sequenciais com compensação** (apagar o que entrou se um passo falhar): não é atômico; queda da função ou do navegador no meio deixa lixo, e a compensação também pode falhar.
- **Uma inserção em lote por tabela**: cada chamada é atômica, mas são quatro chamadas; a falha da terceira deixa prova e questões sem assuntos.
- **Conexão direta ao Postgres pelo servidor** (driver `pg` com a senha na Vercel): traria transações no código, mas põe a senha do banco na Vercel (contra o doc 02 e o ADR-008) e ignora a RLS.
- **Função `security definer`**: ignora a RLS e exigiria refazer as verificações de acesso dentro da função; risco de escalada sem ganho.
- **Edge Function do Supabase**: mais um serviço para implantar e testar, e ainda precisaria de um cliente com transação.

## Consequências
- Primeira função SQL do projeto; o doc 06 ganha a regra "escrita atômica em várias tabelas é uma função `security invoker` que só escreve".
- A divisão fica clara: o domínio decide o que é válido; a função garante o tudo-ou-nada.
- O `revisor-codigo` confere que a função não carrega regra de negócio e que tem pgTAP.
- Se o projeto virar multiusuário, nada muda aqui: a função já roda com a RLS de quem chama.
