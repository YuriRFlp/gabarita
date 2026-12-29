# ADR-017 — Política de materiais e resumos: a IA não inventa material

**Status:** proposto · **Data:** 2026-12-03 · **Origem:** [análise da nova visão](../estudos/nova-visao-analise.md) (A-3, C-9, C-13, Q-13) · **Substitui em parte:** [ADR-002](ADR-002-modos-de-ia.md) (só a consequência "todo conteúdo gerado por IA é armazenado e reutilizado", que passa a valer apenas dentro da conta de cada usuário; o restante do ADR-002 continua valendo)

## Contexto
O módulo 9 do `docs/01-visao-e-escopo.md` prevê "resumo em Markdown, mapa mental (Markmap), links oficiais, anotações, geração de cartões", e o risco conhecido "resumos gerados por IA podem conter erros" é mitigado só pelo campo `materials.verified` e por um link oficial. O `docs/04-regras-de-estudo.md` (§ Criação automática de cartões) prevê o botão "gerar cartões" no resumo, com cartões `concept` feitos pela IA no modo manual. Pelo ADR-002, todo conteúdo gerado por IA é armazenado e reutilizado.

Isso foi pensado para um único usuário. Na visão multiusuária (ADR-014, `ADR-014-multiusuario-e-lgpd.md`), três coisas mudam:

1. **A regra nova "a IA não inventa conteúdo de estudo"** (A-3 da análise). Um resumo escrito pela IA "de qualquer assunto", sem fonte, é exatamente isso.
2. **Exibir conteúdo a terceiros.** Um resumo feito a partir de apostila de cursinho ou de livro, aceitável no caderno pessoal de alguém, vira reprodução de obra protegida (Lei 9.610/1998, art. 29 e art. 33) quando a plataforma o mostra a outros usuários. O dono do projeto responde pessoalmente pelo que é exibido (R-10 da análise).
3. **O repositório é público.** O que entra em `data/` é publicado para qualquer pessoa.

Hoje, `materials` (migração `20261116000000_initial_schema.sql`) é uma tabela **pessoal**: tem `user_id`, política `owner_materials`, tipos `summary`, `link` e `note` (enum `material_type`), `content_md`, `url`, `source` (`content_source`) e `verified` booleano. Não guarda autor, licença, idioma, data de conferência nem situação de curadoria. O `docs/03-modelo-de-dados.md` a lista no bloco "Conteúdo" (compartilhado), o que diverge da migração (ver Consequências).

## Decisão

### 1. Regra central
**A IA não inventa material.** Material de estudo no Gabarita é um **link para uma fonte real, aberta e conferida por uma pessoa**. O Gabarita não hospeda cópia do conteúdo da fonte.

### 2. Fontes aceitas, em ordem de preferência
1. **Oficiais e gratuitas:** Planalto (leis e decretos), CNJ (resoluções e portarias), sites de órgãos públicos (TCU, ANPD, tribunais), documentação oficial de tecnologias publicada pelo próprio mantenedor (PostgreSQL, Python, Kubernetes etc.). Frameworks de mercado com texto pago (ex.: ITIL, COBIT, PMBOK) só entram por material oficial gratuito do próprio mantenedor, quando houver.
2. **Materiais abertos** de universidades e órgãos públicos (apostilas, cursos e livros com licença aberta declarada).
3. **Videoaulas gratuitas** de canais reconhecidos, publicadas pelo próprio autor.
4. **Material gratuito oficial de cursinhos**, publicado pelo próprio cursinho: **só o link**, nunca cópia nem resumo (ver § 6).

**Proibido:** PDF pirata ou reenviado por terceiros, material pago redistribuído (mesmo "vazado" em site gratuito), cópia de conteúdo de qualquer fonte para dentro do Gabarita, e link para página que exija login para abrir.

Na dúvida entre duas fontes do mesmo subtópico, vale a de ordem menor; empate decide pela mais recente e, depois, pelo idioma português.

### 3. Campos de cada material

| Campo (proposta) | Conteúdo | Observação |
|---|---|---|
| `title` | Título como aparece na fonte | |
| `author` | Autor ou órgão responsável (ex.: "Presidência da República", "CNJ", nome do canal) | |
| `url` | Endereço público, sem parâmetro de rastreio | Único por subtópico |
| `type` | `pdf`, `video`, `page` | Novo conjunto de valores; o enum atual (`summary`, `link`, `note`) deixa de servir (§ 8) |
| `source_tier` | 1 a 4, a ordem da § 2 | Ordena a lista na interface |
| `topic_id` e subtópico | Onde o material se aplica | O subtópico precisa de chave estável (ver Consequências) |
| `language` | `pt`, `en`, `es` | |
| `duration_min` ou `pages` | Duração do vídeo ou número de páginas (ou seção, quando é página longa) | Um dos dois, conforme o tipo |
| `license` | Licença ou termos que permitem o uso (ex.: "ato oficial, art. 8º, IV, da Lei 9.610/1998", "CC BY 4.0", "termos do site permitem link") | Obrigatório |
| `verified_at` | Data em que uma pessoa **abriu o link e conferiu o conteúdo** contra o subtópico | Não é a data em que o link respondeu |
| `curation_status` | `pending`, `approved`, `rejected` | Glossário (§ 3.4 da análise) |
| `rejection_reason` | Motivo, quando `rejected` | Evita reavaliar a mesma fonte |

**Só material `approved` aparece na interface.** `pending` e `rejected` ficam no JSON para histórico e não são carregados como visíveis.

**"Sem material" é um registro explícito por subtópico** (`no_material`, com `verified_at` e uma nota curta do que foi procurado). Distingue "ninguém procurou" de "procurou e não há fonte aceitável". A interface mostra "Sem material de referência para este subtópico" em vez de lista vazia.

### 4. Verificação
- **Antes de registrar**, quem cura abre cada link, confere que o conteúdo trata do subtópico, que é público sem login e que a licença está declarada. Só então preenche `verified_at`. Nenhum material entra como `approved` sem essa conferência humana, inclusive quando a pesquisa foi feita com ajuda de IA.
- **Script `materials:check`**: percorre os materiais aprovados, faz requisição a cada `url` e lista (a) links quebrados (404, 410, erro de DNS, tempo esgotado), (b) respostas ambíguas que pedem conferência manual (403 e 429, comuns quando o site recusa robôs, e redirecionamento para outro domínio), e (c) materiais com `verified_at` mais antigo que um limite [180 dias, a definir na SPEC-012], porque um link que responde 200 pode ter mudado de conteúdo.
- **Agendamento no GitHub Actions**: workflow semanal com `schedule`, que roda o script e **abre ou atualiza uma única issue** com a lista. O repositório é público, então os minutos são gratuitos; o workflow usa só o `GITHUB_TOKEN` automático com `permissions: issues: write` e nenhum segredo configurado. O mesmo script roda no CI nos PRs que alteram `data/materials/`, limitado aos links novos ou alterados.
- **Limitação conhecida:** o GitHub desabilita workflows agendados depois de 60 dias sem atividade no repositório (fato confirmado em docs.github.com). Se o projeto ficar parado, a checagem para em silêncio. Mitigação: o runbook passa a incluir "conferir se o workflow agendado está ativo" e o `check:prod` pode lembrar a data da última issue; qualquer commit reativa a contagem.

### 5. Onde fica o material de referência
**Recomendação: dado de referência versionado, no padrão do ADR-004.**

- Um arquivo por assunto: `data/materials/<topic_id>.json`, com os materiais e os registros "sem material" de cada subtópico.
- O gerador do seed (`scripts/generate-seed.ts`; era `generate_seed.py` até a SPEC-008) passa a ler `data/materials/` e grava a tabela de referência, de forma idempotente (`on conflict … do update`).
- **Aprovação = merge do PR pelo dono.** Quem propõe (o dono, um agente ou, no futuro, um colaborador por PR) abre o PR com os materiais em `pending` ou já em `approved`; o dono confere e faz o merge. O histórico do Git é a trilha de auditoria da curadoria.
- A tabela no banco fica só com `select` para autenticados e sem política de escrita, como toda referência no ADR-014.

| Critério | JSON versionado → seed (recomendada) | Tabela editável por administrador |
|---|---|---|
| Tela e permissão | Nenhuma: usa Git e `db:push` | Exige tela de curadoria e função `is_admin()` com papel no banco |
| Auditoria | Histórico do Git e PR | Precisa de tabela de log ou `updated_by` |
| Revisão antes de publicar | PR, com diff legível | Precisa de fluxo próprio de rascunho e publicação |
| Velocidade para corrigir um link | Commit + implantação (minutos) | Imediata |
| Contribuição externa | PR no repositório público | Exige conta de administrador |
| Coerência com o resto | Mesmo caminho da taxonomia e do catálogo (ADR-004, `ADR-015-catalogo-de-tribunais-e-pesos-zerados.md`) | Segundo mecanismo de dado de referência |

A tabela editável fica **descartada por ora**: só compensa se a curadoria crescer a ponto de o ciclo PR → implantação atrapalhar, ou se houver curadores sem acesso ao repositório. Mudar isso exige ADR novo.

### 6. Resumos
Um resumo é exceção, não regra. Só existe quando:

- **o original é muito extenso** para o estudo direto (ex.: uma resolução longa do CNJ, a documentação inteira de uma tecnologia) e há ganho real em condensar;
- **a fonte é texto oficial ou tem licença aberta** que permita obra derivada. **É proibido resumir material protegido**, inclusive apostila gratuita de cursinho, livro ou videoaula de terceiros, **mesmo que só o dono vá ler**: a plataforma é multiusuária e o resumo curado é exibido a todos;
- é escrito **em palavras próprias**, com foco em **como a banca cobra** o tema, sem transcrição longa nem cópia de trechos extensos (trechos de lei citados literalmente ficam curtos e entre aspas);
- **todo trecho aponta a página, o artigo ou a seção** da fonte de onde veio;
- leva o rótulo visível **"Resumo da IA a partir de <fonte>"** quando a IA participou da redação (ou "Resumo a partir de <fonte>" quando não), com link para a fonte;
- passa pela **mesma curadoria** dos materiais (`verified_at`, `curation_status`, merge do PR pelo dono), com a conferência de que nenhuma afirmação vai além da fonte.

Os resumos ficam como **Markdown versionado em `data/materials/summaries/`**, um arquivo por resumo, ligado ao material-fonte pelo identificador, e entram no banco pelo mesmo seed. O mapa mental (Markmap) continua sendo uma forma de exibir esse Markdown.

**Cartões de conceito por IA** (doc 04) só a partir de **resumo aprovado**, com a referência da página ou seção em cada cartão (Q-13). Os cartões são do usuário (tabela `cards`, pessoal).

**Exceção (SPEC-018, decisão do dono em 2026-12-21):** o tutor de erros cria cartões pessoais a partir de uma questão oficial respondida pelo próprio usuário, com a fonte declarada em cada cartão e o selo de fonte não confirmada quando for o caso; esses cartões nunca viram referência.

### 7. O que é pessoal e o que é referência
- **Dentro do Gabarita, o que a IA de um usuário produz é dado pessoal dele** (registrado em `ai_requests`, guardado na conta dele e reutilizado só por ele). Nada do que um usuário gera vira conteúdo compartilhado automaticamente. É o novo alcance da consequência do ADR-002.
- **O único caminho para um texto entrar como referência compartilhada é a curadoria da § 5** (PR aprovado pelo dono), sob as regras da § 6.
- **Links pessoais** do usuário (ex.: um caderno da TEC Concursos, que só abre para quem está logado; uma playlist própria) e anotações livres ficam em **`notes`**, tabela pessoal nova, nunca no material de referência (ver [ADR-019](ADR-019-integracao-com-a-tec-concursos.md)).

### 8. Reestruturação de `materials`
- `materials` passa a ser **tabela de referência** (sem `user_id`), com os campos da § 3, carregada pelo seed.
- As **anotações** (`type = note`) e qualquer link ou resumo pessoal migram para `notes` (`user_id`, FK para `auth.users` com `on delete cascade`, RLS `owner_*`).
- O boolean `verified` é substituído por `verified_at` e `curation_status`.
- A mudança segue expansão e contração (doc 06 § Banco), na SPEC-012, que também confere se há linhas em produção a migrar.

## Alternativas consideradas
- **Manter o módulo 9 como está (resumo de qualquer assunto gerado pela IA, com `verified`):** contraria a regra "a IA não inventa conteúdo" e, num serviço multiusuário, expõe o dono a erro factual sem fonte e a reprodução de obra protegida. Descartada.
- **Proibir resumo de vez (só links):** mais simples e sem risco autoral, mas perde valor real em textos oficiais longos (resoluções do CNJ, documentação extensa), em que condensar com referência de página ajuda e o texto-fonte é livre (art. 8º, IV, da Lei 9.610/1998) ou aberto. Descartada em favor da exceção controlada da § 6.
- **Resumo de material protegido só para o próprio usuário, gerado no app:** seria dado pessoal, mas o Gabarita estaria hospedando obra derivada não autorizada e a fronteira com o "compartilhado" ficaria frágil. Descartada; o usuário pode fazer isso fora do Gabarita, por conta dele.
- **Copiar o conteúdo das fontes abertas para dentro do Gabarita (cache):** protege contra link quebrado, mas cria cópia a manter, exige conferir licença de redistribuição caso a caso e aumenta o uso do banco de 500 MB. Descartada; o `materials:check` cobre o link quebrado.
- **Tabela editável por administrador:** ver a comparação na § 5. Descartada por ora.

## Consequências
- O doc 01 (módulo 9 e a linha de risco "Resumos gerados por IA") e o doc 04 (§ Criação automática de cartões) precisam ser revistos quando a SPEC-012 for implementada, citando este ADR.
- **Divergência a corrigir:** o doc 03 lista `materials` no bloco "Conteúdo" (compartilhado), mas a migração inicial a cria como pessoal (`owner_materials`). Este ADR resolve a favor de "referência"; até a SPEC-012, o doc 03 está desatualizado nesse ponto.
- **Pré-requisito:** `subtopics` não tem chave estável. O `id` é `uuid` gerado no banco, o seed casa por `(topic_id, name)` e o ADR-004 garante estabilidade só para os ids de assunto. Renomear um subtópico hoje cria uma linha nova e deixaria o material órfão. A SPEC-012 (ou a SPEC-008) precisa dar ao subtópico uma chave textual estável no JSON antes de os materiais apontarem para ele.
- O enum `material_type` muda de significado (`pdf`, `video`, `page`); `summary` e `note` deixam de ser tipos de material.
- O seed cresce com os materiais; o tamanho é pequeno (metadados e Markdown curto), mas entra na conta dos 500 MB.
- Curadoria é trabalho humano contínuo (R-11 da análise): os materiais entram em lotes por prioridade de assunto, e "sem material" é um estado válido.
- Novos termos no glossário antes do código: situação de curadoria, sem material, anotação (`notes`), nível da fonte.
- Os rótulos "Resumo da IA a partir de <fonte>" e o aviso de "sem material" entram no design system antes das telas (SPEC-012).
