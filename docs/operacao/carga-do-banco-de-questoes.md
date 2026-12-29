# Carga do banco de questões

Como levar as provas oficiais da pasta local (`data/question-bank/`, fora do Git) para o banco (SPEC-022, ADR-026). A aplicação não grava no banco de questões; só este script grava, como dono do banco.

## 1. Preparação (uma vez)
1. A migração `20261211000000_paper_source_key_and_load_function.sql` precisa estar no remoto: siga o [runbook de implantação](implantacao.md), seção 3 (com migração).
2. Baixe o certificado do Supabase: painel, Project Settings, Database, SSL Configuration, "Download certificate". Salve como `supabase/prod-ca-2021.crt` (ignorado pelo Git). O script verifica o servidor com ele e não conecta sem ele.
3. Converta os arquivos para o formato 1.1 (só acrescenta campos vazios):
   ```bash
   npm run bank:migrate-schema -- --bank data/question-bank
   ```

## 2. Preparar cada prova
### Preparar a prova com a skill
No Claude Code, peça à skill `exam-extractor` para **conferir** (fonte oficial e gabarito) ou **classificar** (assuntos) uma prova ainda não carregada, informando o `id` (SPEC-016). Ela edita só o arquivo da pasta do banco, guarda a cópia anterior em `work/<id>/`, roda `bank:compare` e o `--check` e entrega um relatório. A conferência de fidelidade precisa do ambiente Python de `tools/question-bank/README.md`. O que a skill resolve está nos itens abaixo; a decisão final é sua.

### Regras do arquivo
- **Fonte oficial:** em `sources`, o item `caderno` precisa de um link `https` do domínio da banca ou do órgão (ADR-018). Prova sem esse link fica bloqueada. Antes de trocar um link de agregador pelo oficial, confira o texto das questões contra o PDF oficial.
- **Trechos não encontrados pela fidelidade:** impedem a skill de trocar a fonte, inclusive fórmulas que só existem como imagem no caderno. Confira cada um no PDF, corrija o que divergir, resolva os `needs_manual_check` e troque a URL à mão (SPEC-016, Emenda 1).
- **Marcador `[imagem]`:** só você o escreve, literal, em minúsculas e no começo da linha, para a descrição de uma imagem (não para fórmula transcrita). Ele aparece para quem estuda.
- **Classificação:** toda questão precisa de 1 a 3 itens em `topics` (`topic_id`, `subtopic` ou `null`, `confidence`), inclusive as de conhecimentos gerais e as que dependem de figura, que depois são puladas. Use só ids e subtópicos (pelo `name`) de `data/taxonomy/topics.json`.
- **Conferência:** o que não foi possível ler ou decidir vai em `needs_manual_check`, que bloqueia a carga até ser resolvido.
- **Desatualizadas:** revise as candidatas de relevância alta (`npm run bank:audit-outdated -- --bank data/question-bank`) e preencha `outdated` **antes** da primeira carga; depois dela ainda não há como marcar.

### Arrumar a pasta do banco (uma vez)
Faça antes uma cópia da pasta: ela não está no Git. Depois:
1. Mova `tools/config/` para `config/` e troque nos configs os caminhos `/home/claude/…` por caminhos relativos à pasta do banco (os scripts recusam caminho absoluto).
2. Crie `sources/<id>/` (PDFs oficiais) e `work/`.
3. Mova `papers/trt4-2022-tecnico-administrativa.json` para `excluded/`, que nenhum script lê.
4. Apague `tools/`, `schema/`, `questions.jsonl`, `stimuli.jsonl` e `index.json`, e atualize o `README.md` da pasta, que ainda manda importar o `questions.jsonl`. Antes de apagar `tools/`, confirme que os scripts de `tools/question-bank/` produzem o mesmo resultado numa prova.

## 3. Conferir e carregar no local
```bash
npm run db:start
npm run questions:load -- --bank data/question-bank --check
npm run questions:load -- --bank data/question-bank
```
`--check` não grava nada e termina com erro se alguma prova estiver bloqueada. Sem `--check`, as provas bloqueadas são puladas e as demais, gravadas. Use `--paper <id>` (repetível) para escolher provas. Confira a lista "Conferir classificação" e as contagens:
```sql
select p.source_key, count(*) from papers p join questions q on q.paper_id = p.id group by 1 order by 1;
```

## 4. Carregar em produção
Tudo no mesmo terminal.
1. Defina a senha do banco na sessão:
   ```bash
   read -s SUPABASE_DB_PASSWORD; export SUPABASE_DB_PASSWORD
   ```
2. `npm run backup`.
3. Confira e grave:
   ```bash
   npm run questions:load -- --bank data/question-bank --remote --check
   npm run questions:load -- --bank data/question-bank --remote
   ```
   O script pede o identificador do projeto antes de gravar. Na primeira vez, anote no PR que a conexão remota funcionou com o certificado verificado (CA-19).
4. Rode a consulta da seção 3 no SQL Editor e compare com o resumo. Depois, `npm run check:prod`.
5. `unset SUPABASE_DB_PASSWORD`.

Cada prova é gravada por inteiro ou não é. Rodar de novo pula as já carregadas.

## 5. Desfazer a carga de uma prova
Só enquanto não houver resposta nem cartão em nenhuma questão dela: apagar uma questão apaga junto as respostas e os cartões de quem a usou. No SQL Editor, trocando `<id>` nos três lugares. A guarda interrompe tudo antes de apagar qualquer linha:
```sql
begin;
do $$
begin
  if exists (
    select 1 from questions q join papers p on p.id = q.paper_id
     where p.source_key = '<id>'
       and (exists (select 1 from answers a where a.question_id = q.id)
         or exists (select 1 from cards c where c.question_id = q.id))
  ) then
    raise exception 'a prova tem respostas ou cartões; nada foi apagado';
  end if;
end $$;
delete from questions where paper_id = (select id from papers where source_key = '<id>');
delete from papers where source_key = '<id>';
commit;
```
