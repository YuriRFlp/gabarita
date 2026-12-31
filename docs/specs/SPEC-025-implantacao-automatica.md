# SPEC-025 — Implantação automática em produção

**Status:** em-implementacao · **Criada:** 2026-12-30 · **Atualizada:** 2026-12-31
**Módulo:** infraestrutura (`.github/`, `scripts/`, `supabase/`) · **ADRs relacionados:** ADR-030 (aceito), ADR-008, ADR-009, ADR-014, ADR-029

## 1. Objetivo
Levar cada merge da `main` à produção sem passo manual: backup, migração, seed, pgTAP remoto, publicação e checagem. O dono participa só ao aprovar mudanças sensíveis e ao receber um aviso de falha.

## 2. Regras de origem

| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| Senha só na sessão; migração manual, antes do merge | ADR-008; doc 06 § Segurança | Substituída pelo ADR-030. |
| Migração antes do código e compatível com o código em produção | ADR-008; doc 06 § Banco | Continua. A migração passa a rodar depois do merge e antes da publicação. |
| Migração aplicada não se edita | doc 06 § Banco | Conferida de novo na implantação. |
| Nenhum workflow usa `secrets.` | SPEC-002, CA-4; SPEC-024, CA-15 | Passa a valer para todos, menos o `deploy.yml` (§ 5.9). |
| `service_role` não é usada | ADR-008, ADR-026 | Continua. |
| Referência só leitura para `anon` e `authenticated` | ADR-014 § A.2 | Continua. O papel do seed não é papel da API. |
| O seed pode não ser reaplicado pela CLI | `docs/operacao/implantacao.md` § 9 | A implantação executa o arquivo ela mesma (§ 5.5). |
| Criptografia com chave pública | ADR-009 (proposto), SPEC-003 (adiada) | Só a técnica é adotada, e só para o backup da implantação. A SPEC-003 continua adiada. |

## 3. Escopo
**Dentro:** `check:prod` automático, identidade do agente, aprovação por caminho, `deploy.yml`, papel do seed, backup antes da migração, aviso de falha, runbook.

**Fora:**
- **Etapa 3** (auto-merge e revisão como check). Depende da fase 2: sem identidade própria e CODEOWNERS, o auto-merge levaria código não aprovado para perto da senha.
- **Etapa 4** (agendamento, inclusive o backup semanal). Depende do backup da fase 4.
- Reversão automática, restauração automática e ensaio da migração numa cópia dos dados reais.
- `questions:load` e `owner:targets`: usam arquivos privados da máquina do dono.
- Segundo projeto Supabase como homologação.

## 4. Critérios de aceite

"Execução" é conferida no GitHub, na Vercel ou no Supabase, com o link no histórico desta spec. As provas negativas usam PRs temporários, fechados sem merge.

### Fase 1 — checagem automática

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado uma publicação de produção concluída na Vercel, quando o aviso dela chega ao GitHub, então o `check:prod` roda no commit publicado, sem segredo. | teste do workflow · execução |
| CA-2 | Dado um aviso com SHA fora do histórico da `main`, quando o workflow roda, então ele é ignorado ou falha, sem executar código daquele commit. | teste do workflow · execução (prova negativa) |
| CA-3 | Dado um `check:prod` com falha, então uma issue "Falha em produção" é aberta, ou recebe comentário se já existir, só com o link da execução. | unitário · execução (URL errada de propósito) |

### Fase 2 — identidade e aprovação

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-4 | Dado a identidade do agente, quando tenta alterar o ruleset, ler ou gravar segredo de ambiente, publicar um status ou enviar mudança em `.github/workflows/`, então o GitHub recusa. | execução (prova negativa, uma por ação) |
| CA-5 | Dado um PR do agente que altera um caminho de § 5.2, com `verify` verde, então o merge fica bloqueado até o dono aprovar. Um commit novo depois da aprovação bloqueia de novo. | execução (prova negativa) |
| CA-6 | Dado um PR do agente fora desses caminhos, com `verify` verde, então o merge é possível sem aprovação. | execução |
| CA-7 | Dado os scripts chamados pelo `deploy.yml`, quando seguidos os imports locais, então todo arquivo alcançado tem dono no CODEOWNERS e nenhum está em `src/`. | unitário (novo em `tests/ci/`) |

### Fase 3 — ordem de publicação

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-8 | Dado um merge sem mudança de banco, quando o CI passa, então o commit recebe o status `release` com sucesso, nenhum job usa o ambiente `production` e a Vercel publica. | unitário · execução |
| CA-9 | Dado um commit da `main` sem `release` verde, então a versão anterior continua no ar. | execução (prova negativa) |
| CA-10 | Dado o commit A com migração e o B, posterior, sem migração, quando só B é processado, então a migração de A é incluída. Se A for processado depois de B, não recebe `release` verde. | unitário · execução |
| CA-25 | Dado, só na fase 3, um commit com mudança de banco, então `release` fica vermelho até `MANUAL_DB_RELEASE` ter exatamente o SHA dele. | unitário · execução |
| CA-11 | Dado o CI falho, cancelado, vindo de PR ou de fork com branch chamada `main`, então nada é implantado. | teste do workflow · unitário |

### Fase 4 — banco

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-12 | Dado uma migração nova, quando a implantação roda, então a ordem é backup, migração, seed (se mudou), pgTAP e `release`. Falha em um passo impede os seguintes. | teste do workflow · execução |
| CA-13 | Dado um backup que falha (dump incompleto, chave inválida ou envio recusado), então a migração não roda e a versão no ar não muda. | unitário · execução (prova negativa: chave de envio errada) |
| CA-14 | Dado o backup enviado, então o repositório privado tem só o arquivo criptografado, com as 8 últimas cópias, e o dono o abre com a chave privada e o restaura com `backup:verify`. | unitário · execução |
| CA-15 | Dado uma migração já aplicada que foi alterada, renomeada ou apagada, com nome fora do padrão ou fora de ordem, então a implantação recusa antes de conectar. | unitário |
| CA-16 | Dado um projeto diferente do esperado, host que não seja o pooler do Supabase ou senha com caractere fora de letras e números, então o script recusa antes de conectar. | unitário |
| CA-17 | Dado uma migração que falha no meio do arquivo, então nada daquele arquivo fica aplicado. | integração |
| CA-18 | Dado só o `seed.sql` alterado, então roda o seed com o papel limitado, sem que a senha principal chegue a nenhum passo. | teste do workflow · execução |
| CA-19 | Dado o papel `seed_writer`, então ele só lê, insere e atualiza as 11 tabelas do seed. Não apaga, não lê tabela pessoal nem `auth.users`, e o `seed.sql` inteiro roda com ele. | pgTAP · integração |
| CA-20 | Dado um seed com erro, ou com contagem menor que a do arquivo, então a transação é desfeita e a implantação para. | integração |
| CA-21 | Dado qualquer falha de banco, então o log público não tem senha, linha de dado, `DETAIL`, `CONTEXT` nem os valores comparados pelo pgTAP. | unitário |
| CA-22 | Dado os workflows, então `secrets.` só aparece no `deploy.yml`, em jobs com `environment: production`, no `env` do passo que usa o segredo. | teste do workflow, com casos inválidos |
| CA-23 | Dado uma migração posterior a esta spec com comando destrutivo e sem a linha `-- destructive: SPEC-NNN`, então o `npm test` falha citando arquivo e comando. | unitário |
| CA-24 | Dado uma branch com um workflow que declara `environment: production`, quando ele roda, então o ambiente recusa e o segredo não é entregue. | execução (prova negativa, feita pelo dono com um segredo fictício, antes de gravar os reais) |

## 5. Design técnico

### 5.1 Modelo de ameaça
A senha principal dá controle total do banco, inclusive de `auth.users`. Quem consegue usá-la:

| Caminho | Defesa |
|---|---|
| Alterar o workflow, um script ou uma dependência executada com a senha | Aprovação do dono (§ 5.2) |
| SQL privilegiado numa migração ou num teste pgTAP (`supabase/tests/` roda como `postgres` no remoto e pode conter `commit`) | Aprovação do dono |
| SQL no `seed.sql`, que não exige aprovação | Papel limitado (§ 5.5): o estrago fica no catálogo, que é público e refeito pelo Git |
| Workflow numa branch ou num PR de fork | Ambiente restrito à `main` |
| Pacote com código malicioso na instalação | `npm ci --ignore-scripts`, antes e fora do passo com segredo. Só são carregados `supabase`, `pg`, `zod` e as dependências deles: 21 pacotes, nenhum com script de instalação |
| Log público | Saída filtrada (CA-21) |
| **Credencial do dono na máquina do agente** | **Fase 2. É a falha mais grave hoje** |

**Sobre a última linha:** hoje o agente usa o `gh` com a conta do dono, que administra o repositório, e o SSH dele. Com isso, poderia desligar o ruleset ou aprovar a própria implantação. Existe também um token da CLI do Supabase em `~/.supabase/access-token` (conferida só a existência, não o conteúdo). Pela ajuda da CLI 3.2.0, os comandos com `--remote` aceitam esse token no lugar da senha. As travas do `.claude/settings.json` comparam texto e não impedem esse uso.

### 5.2 Identidade e aprovação

**Identidade do agente: um GitHub App do dono**, instalado só neste repositório:
- Permissões: Contents e Pull requests (escrita); Actions, Checks e Commit statuses (leitura). Sem Administration, Workflows, Environments, Secrets, Variables nem escrita de status.
- O token de instalação vale 1 hora. Um script local o gera a partir da chave privada do App.
- Um *token fine-grained* não resolve: ligado à conta do dono, os PRs sairiam em nome dele; ligado a outra conta, o GitHub não o aceita em repositório de que ela é só colaboradora.

**Na máquina do agente:** sair do `gh` do dono, tirar a chave SSH ligada à conta dele, revogar o token da CLI do Supabase e tirar `secrets/` do alcance. O dono aprova pelo navegador ou pelo celular.

**`.github/CODEOWNERS`**, com o dono em:
```
/.github/
/.claude/
/scripts/
/tests/ci/
/package.json
/package-lock.json
/.npmrc
/.nvmrc
/vercel.json
/next.config.ts
/supabase/
/supabase/seed.sql
```
A última linha fica **sem** dono de propósito: vale a última regra que casa, então só o seed fica livre.

**Ruleset "Protect main":** ligar a revisão de code owner, o descarte de aprovação antiga e a exceção de administrador **só em pull request**. Zero aprovações continua sendo o mínimo geral. Se o GitHub não exigir o code owner com mínimo zero (a confirmar no CA-5), a fase 2 para e a decisão volta ao dono.

**Por que a exceção:** o dono não pode aprovar o próprio PR, e é ele quem envia as mudanças de workflow, já que o App não pode. O agente entrega o arquivo pronto, e o dono o publica pelo site. É um passo manual raro. Dar a permissão Workflows ao agente permitiria a ele fabricar um `verify` verde numa branch própria.

**Mudança em relação à direção inicial:** a aprovação cobre **todas** as migrações, não só as destrutivas (P-2). Foram 12 em seis semanas, então o custo é pequeno.

### 5.3 Publicação só depois do banco
Hoje a Vercel publica a `main` no merge, em paralelo ao CI.

| Opção | Segredo novo | Avaliação |
|---|---|---|
| **Deployment Checks da Vercel** | Nenhum | **Escolhida.** A Vercel gera o build no merge e só o associa ao domínio quando o check do GitHub escolhido passa no mesmo commit. |
| Branch `production`, avançada pelo workflow | Nenhum | Plano B. Exige `contents: write`, um segundo ruleset e trocar a branch de produção na Vercel. |
| Deploy hook | URL secreta | Publica o topo da branch, não um commit escolhido. Um merge seguinte poderia ir ao ar antes da própria migração. |
| CLI da Vercel | Token | Poder demais sobre o projeto e as variáveis. |

A documentação descreve o recurso, mas não diz se ele existe no plano Hobby. A fase 3 começa por essa conferência; se não existir, usa-se o plano B.

O status `release` é gravado no SHA que passou no CI. Isso precisa ser explícito: um workflow iniciado por `workflow_run` aponta para o último commit da `main`, que pode ser outro.

### 5.4 `deploy.yml`

```yaml
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]

permissions:
  contents: read

concurrency:
  group: production
  cancel-in-progress: false
```

| Job | Faz | Permissão extra | Ambiente |
|---|---|---|---|
| `plan` | Confere a origem e decide o que mudou | `statuses: read` | — |
| `database` | Backup, migração, seed e pgTAP, conforme o plano | — | `production` |
| `release` | Grava o status `release`; em falha, abre a issue | `statuses: write`, `issues: write` | — |

- **Origem:** `plan` só segue se o CI terminou com sucesso, o evento foi `push`, a branch é `main` e o repositório é este. O filtro `branches` sozinho não basta: a branch de um fork também pode se chamar `main`.
- **O que mudou:** diferença entre o último commit com `release` verde e o atual, em `supabase/migrations/` e `supabase/seed.sql`. Não se olha só o último merge. Sem commit anterior liberado, considera tudo alterado.
- **Fila:** uma implantação por vez, sem cancelar a que está rodando. Se várias esperam, o GitHub mantém só a mais nova. Isso é seguro porque a diferença é acumulada. A execução pulada fica sem `release`, e a Vercel não a publica.
- **Ordem:** commit que não descende do último liberado termina como "superado", sem status verde.
- **Sem cache** no job `database`, para não reaproveitar arquivo gravado por outra execução.

### 5.5 Banco

**Conexão.** A direta é só IPv6 no plano gratuito; usa-se o pooler de sessão, na porta 5432. O `supabase link` fica fora, porque exige um token da conta. Os scripts montam a URL com host e projeto (variáveis) e senha (segredo) e a passam à CLI em `--remote=<url>`.
- A senha usa só letras e números, com 32 ou mais. Assim ela é igual na URL e o GitHub a mascara no log.
- A URL aparece nos argumentos do processo. Aceitável num runner descartável de uso único.
- O `supabase/prod-ca-2021.crt` passa a ser versionado: é um certificado público, válido até 2031. As conexões pelo `pg` o verificam; se a CLI também verifica, a confirmar.

**Migração.** Script novo, `scripts/deploy-migrations.ts`. O `db:push` não ganha opção de pular a confirmação e fica como está.
- As regras de `checkMigrationPreflight` são reaproveitadas com outra base: o último commit liberado no lugar de `origin/main`. As guardas de branch publicada dão lugar à conferência de que o checkout é o SHA aprovado.
- O identificador digitado dá lugar à igualdade entre o projeto da URL e o esperado.
- Faz o dry-run, confere que as migrações listadas são as do plano ou já constam no histórico, e aplica **sem** `--include-seed`.
- Rodar de novo é seguro: a CLI pula o que já está no histórico.

**Seed.** Script `scripts/deploy-seed.ts`, com `pg`, numa transação só. Remove o `begin` e o `commit` do arquivo, executa, compara a contagem de cada tabela com o número de linhas do arquivo e confirma.

**Papel `seed_writer`** (migração nova): `nologin` e `bypassrls`, com `usage` em `public` e `select`, `insert`, `update` em `exam_boards`, `rubrics`, `courts`, `positions`, `topics`, `subtopics`, `exams`, `exam_courts`, `exam_positions`, `incidences` e `position_incidences`.
- O login e a senha são definidos pelo dono no SQL Editor, fora do Git.
- `bypassrls` evita criar política de escrita na referência, o que quebraria a regra do ADR-014 e o `rls.test.sql`. O limite vem dos `grant`.
- Tabela nova no seed exige `grant` na mesma migração. O CA-19 falha se faltar.
- A confirmar no remoto: se `postgres` pode conceder `bypassrls` e se o pooler aceita o papel. Plano B: políticas só para `seed_writer`, com ajuste no teste de catálogo.

**pgTAP remoto.** Roda só quando há migração, depois do seed, porque parte dos testes confere dados dele. Mudança só no seed usa a conferência de contagens, sem a senha principal.

### 5.6 Backup antes da migração
1. Dump de papéis, schema e dados, validado pelas funções de `backup-db.ts`. A lista de tabelas exigidas vem do **commit em produção**: o atual já pode citar a tabela que a migração vai criar, e o backup falharia.
2. `tar` e `gpg --encrypt` com a chave pública versionada em `.github/backup-public-key.asc`, com a impressão digital fixada no script.
3. Envio a um **repositório privado** do dono (`gabarita-backups`), com *deploy key* de escrita que só alcança esse repositório. Cada backup é uma branch de um commit só, sem histórico comum.
4. Depois do envio, apaga as branches além das 8 mais novas.

- **Restauração:** o dono baixa a branch, abre com a chave privada, que fica no gerenciador de senhas e fora do WSL, e segue o runbook atual.
- **LGPD:** o arquivo tem e-mail, hash de senha e histórico de estudo. Fica criptografado e privado. Uma conta excluída some das cópias com a retenção, e as exclusões são reaplicadas ao restaurar (ADR-014). O GitHub pode manter por um tempo objetos de branch apagada.
- **Texto puro:** só no disco do runner, apagado no fim do passo. Nunca vira artefato, e o log mostra só o nome do backup.

### 5.7 Falhas e aviso

| Falha | Estado | O que fazer |
|---|---|---|
| Backup | Nada mudou | Corrigir e repetir a execução |
| Migração | Código antigo no ar; os arquivos anteriores ao que falhou ficam aplicados | Migração nova que corrige |
| Seed | Migração aplicada, seed desfeito, código antigo no ar | Corrigir por PR |
| pgTAP remoto | Migração e seed aplicados, código antigo no ar | Investigar. A regra de compatibilidade mantém o código antigo funcionando |
| Build na Vercel | Banco novo, código antigo no ar | Corrigir por PR |
| `check:prod` | Código novo no ar | O dono decide: reverter pela Vercel ou corrigir |

- **Aviso:** issue no próprio repositório, atribuída ao dono. O e-mail do GitHub sobre execução falha vai para quem a iniciou, que será o agente.
- **Reversão do código:** no Hobby, só para a implantação imediatamente anterior. Depois dela, a Vercel deixa de publicar versões novas até o dono desfazer a reversão. O runbook precisa dizer isso.
- **Reversão de migração:** não existe. Corrige-se com outra migração ou restaura-se o backup, perdendo o que foi gravado depois dele.

### 5.8 Migração destrutiva
- `npm test` procura, nas migrações novas, `drop` de tabela, coluna, visão, função ou tipo, `truncate`, `delete`, `rename`, `set not null` e troca de tipo de coluna. Exige a linha `-- destructive: SPEC-NNN <motivo>`.
- É um lembrete para quem revisa, não uma barreira: SQL dinâmico pode escapar. A barreira é a aprovação de toda migração.
- **Regra de dois PRs:** o código que deixa de usar a estrutura vai à produção primeiro; a remoção vem em outro PR.

**Exemplo, fase C da SPEC-008:** remove `incidences`, `v_topic_priority` e colunas de `exams`. Só pode ir depois que o código da SPEC-009, que não lê mais nada disso, estiver no ar. O PR traz a linha `-- destructive: SPEC-008`, o seed sem as linhas de `incidences` e os tipos regenerados. A migração retira também o acesso de `seed_writer` à tabela removida, o que o `drop` já faz.

### 5.9 Regra dos segredos no teste do workflow
`tests/ci/workflow.test.ts` troca a proibição geral por uma lista fechada:
- Só `deploy.yml` pode citar `secrets.`, e só `PRODUCTION_DB_PASSWORD`, `SEED_DB_PASSWORD` e `BACKUP_DEPLOY_KEY`.
- Só em job com `environment: production` e no `env` do passo. Nunca no `env` do job ou do workflow, nem dentro de `run`.
- O passo com segredo não instala nada.
- `deploy.yml` só tem o gatilho `workflow_run`. As permissões de cada job são as de § 5.4.
- `ci.yml` e os demais continuam com as regras da SPEC-024, sem exceção.

### 5.10 Arquivos

| Fase | Arquivo | Criar/Alterar |
|---|---|---|
| 1 | `.github/workflows/check-production.yml`, `scripts/report-failure.ts` | Criar |
| 2 | `.github/CODEOWNERS`, `tests/ci/codeowners.test.ts`, `scripts/agent-token.ts` | Criar |
| 2 | `scripts/command-runner.ts` (entrada por stdin), `package.json` (`agent:login`) | Alterar |
| 3 | `.github/workflows/deploy.yml`, `scripts/release-plan.ts` | Criar |
| 4 | `scripts/deploy-target.ts`, `deploy-backup.ts`, `deploy-migrations.ts`, `deploy-seed.ts`, `safe-output.ts` | Criar |
| 4 | `scripts/push-migrations.ts` (preflight com base configurável), `scripts/test-remote.ts` (alvo por URL e saída filtrada) | Alterar |
| 4 | `supabase/migrations/<timestamp>_seed_writer_role.sql`, `supabase/tests/seed_writer.test.sql` | Criar |
| 4 | `scripts/migration-safety.ts`, `.github/backup-public-key.asc`; `.gitignore` (certificado) | Criar; alterar |
| 1, 3 e 4 | `tests/ci/workflow.test.ts` | Alterar |

Cada script tem teste unitário ao lado, com executor de comandos e `fetch` injetados.

### 5.11 Contratos

```ts
// scripts/release-plan.ts
export type ReleasePlan =
  | { kind: 'superseded' }
  | { kind: 'release'; base: string | null; migrations: boolean; seed: boolean };
export function planRelease(input: {
  lastReleased: string | null;
  descendsFromLast: boolean;
  changedPaths: readonly string[];
}): ReleasePlan;

/** Phase 3 only: true when the owner confirmed the manual db:push of this exact commit. */
export function isManuallyReleased(sha: string, confirmedSha: string | undefined): boolean;

// scripts/deploy-target.ts
export function buildDatabaseUrl(input: {
  host: string;
  projectRef: string;
  role: 'postgres' | 'seed_writer';
  password: string;
}): { ok: true; url: string } | { ok: false; reason: string };

// scripts/migration-safety.ts
export function findDestructiveStatements(sql: string): string[];

// scripts/safe-output.ts
/** Drops everything that can quote a row: DETAIL, CONTEXT and pgTAP diagnostics. */
export function safeDatabaseOutput(text: string, secrets: readonly string[]): string;
```

**Interface:** nenhuma mudança.

### 5.12 Fases

| Fase | Entrega | O que libera | Segredo |
|---|---|---|---|
| 1 | `check:prod` depois de cada publicação e issue de falha | O dono deixa de rodar a checagem à mão | Nenhum |
| 2 | Identidade do agente, CODEOWNERS e ruleset | Base para a etapa 3 e para gravar segredos | Chave do App, só na máquina do agente |
| 3 | Status `release` e publicação condicionada. Com mudança de banco, o workflow para e pede o `db:push` manual | Código não vai mais ao ar antes da migração | Nenhum |
| 4 | Backup, migração, seed e pgTAP automáticos | Implantação completa sem passo manual | Os três do ambiente |

Na fase 3, depois do `db:push` manual, o dono grava o SHA do commit na variável `MANUAL_DB_RELEASE`, pela tela do GitHub, e repete a execução. O plano aceita a mudança de banco só para aquele SHA. A variável sai na fase 4; o App não tem permissão para alterá-la. Cada fase vai em PR próprio e é útil sozinha. A 4 só começa com os CA-4, CA-5 e CA-24 provados.

### 5.13 Configuração feita pelo dono
Nenhum valor secreto passa pelo agente. Use as telas do GitHub, da Vercel e do Supabase, não o terminal do WSL.

**Fase 1**
1. GitHub, Settings, Actions, Variables: `PRODUCTION_URL`, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (todos públicos).
2. Acompanhar as issues do repositório, com e-mail ligado.

**Fase 2**
1. Criar o App com as permissões de § 5.2, instalá-lo só neste repositório e guardar a chave privada na máquina do agente.
2. Provar que o agente trabalha com o App.
3. Alterar o ruleset (§ 5.2) e provar os CA-4 a CA-6. Se o CA-5 não bloquear, parar.
4. Tirar do WSL o login do `gh`, a chave SSH da conta e o token do Supabase. Revogar os três nos sites.

**Fase 3**
1. Vercel, Deployment Checks: exigir `release`.

**Fase 4**
1. Criar o ambiente `production`: branch `main` como única permitida e administradores sem poder ignorar as regras. Ligar a aprovação obrigatória se P-5 for "sim".
2. Provar o CA-24 com um segredo fictício e apagá-lo.
3. Criar o repositório privado `gabarita-backups` e a *deploy key* com escrita.
4. Gerar o par de chaves `gpg` fora do WSL. Entregar ao agente só a chave pública.
5. Supabase: trocar a senha do banco por uma de letras e números.
6. Depois da migração do papel, aplicada por `db:push`: no SQL Editor, `alter role seed_writer login password '<senha>'`.
7. Na tela do ambiente, gravar os três segredos e as variáveis `PRODUCTION_DB_HOST`, `PRODUCTION_PROJECT_REF` e `BACKUP_REPOSITORY`.

**Troca dos segredos:** uma vez por ano e a cada suspeita. Senha nova no Supabase, depois no ambiente.

**Emergência, nesta ordem:**
1. Trocar a senha do banco no Supabase. É o que corta o acesso.
2. Desligar o `deploy.yml` em Actions e suspender o App.
3. Trocar a senha de `seed_writer` e apagar a *deploy key*.
4. Conferir usuários, políticas, funções e papéis do banco e os logs do Supabase.
5. Se houve acesso a dado pessoal, avaliar o aviso aos titulares.

**Documentos a atualizar na implementação:** docs 02, 06 e 07, `docs/operacao/implantacao.md`, `docs/operacao/backup-e-restauracao.md`, `CLAUDE.md`, skill `commit`, `revisor-codigo`, `CHANGELOG.md`, notas de status dos ADRs 008 e 014.

## 6. Plano de testes

| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário (`scripts/`, `tests/ci/`) | Plano, alvo, preflight, filtro de saída, migração destrutiva, CODEOWNERS e workflows | CA-1 a 3, 7, 8, 10 a 16, 18, 21 a 23, 25 |
| Integração | Migração que falha no meio; seed com o papel limitado e com erro | CA-17, 19, 20 |
| pgTAP | Privilégios de `seed_writer` | CA-19 |
| Execução | Provas negativas e primeira implantação de cada fase | CA-1 a 6, 8 a 10, 12 a 14, 18, 24, 25 |

A primeira execução da fase 4 usa uma migração inofensiva, com o dono acompanhando.

## 7. Riscos e alternativas descartadas

**Riscos que sobram:**
- Uma falha no GitHub, numa action fixada ou num dos 21 pacotes, se passar pela revisão, alcança o banco.
- O dono pode aprovar sem ler. A aprovação vale o cuidado de quem aprova.
- Código fora do CODEOWNERS não toca a senha, mas vai ao ar e lê os dados de quem usa o aplicativo. A defesa é o CI e, na etapa 3, a revisão.
- `questions:load --remote` e `owner:targets` usam a senha principal e importam `src/`, que não exige aprovação. Ficam fora da automação (§ 3): só o dono os roda, depois de conferir o que mudou em `src/`.
- O agente pode gravar dados errados no catálogo. Corrige-se por outro PR.
- Se o agente rodar no mesmo computador em que o dono tem o navegador logado, a separação não é completa.
- A exceção do ruleset permite ao dono fazer merge com o CI vermelho por engano.

**Descartado:**
- **Ensaiar a migração numa cópia dos dados reais:** pegaria erro que depende dos dados, mas põe o banco inteiro em texto puro no runner por mais tempo. Reavaliar se uma migração falhar por isso.
- **Reversão automática quando o `check:prod` falha:** uma falha de rede tiraria do ar uma versão boa, e reverter suspende as publicações seguintes.
- **`package.json` separado para a implantação:** reduziria pouco além do `--ignore-scripts` e criaria uma segunda lista de versões.
- As demais alternativas estão no ADR-030.

**A confirmar:**
- Deployment Checks no plano Hobby, e aceitação de um status gravado pelo workflow.
- Publicação de commits cujo autor é o App no plano Hobby.
- Evento da Vercel que marca a publicação em produção: resolvido na fase 1 com o evento `status` (contexto "Vercel", sucesso, commit da `main`), porque o projeto não envia `deployment_status` nem `repository_dispatch`. Limites: não há garantia de que uma reversão pelo painel gere status, então ela pede o `check:prod` à mão; e o aviso lista no máximo 10 branches que contêm o commit, então, com 11 ou mais, a `main` pode ficar fora da lista e a checagem não roda. Conferir de novo ao ligar os Deployment Checks, porque o status pode passar a chegar antes de a versão ir ao ar.
- Code owner obrigatório com mínimo de zero aprovações.
- `seed_writer`: `bypassrls` concedido por `postgres` e login pelo pooler.
- CLI 3.2.0: `--remote=<url>` em `db push`, `db dump` e `test db`, transação por arquivo de migração e verificação do certificado.
- Tamanho do backup criptografado em relação ao limite por arquivo do GitHub.

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-12-30.** Vale a recomendação em todas.

| # | Pergunta | Recomendação | Bloqueante |
|---|---|---|---|
| P-1 | Aceitar o ADR-030? | Sim, com a fase 2 obrigatória antes de gravar qualquer segredo. | **Sim** |
| P-2 | Você aprova todas as migrações e testes pgTAP, e não só as migrações destrutivas? | Sim. É a única mudança na sua direção. Uma migração não destrutiva também pode expor o banco, e são cerca de duas por semana. | **Sim** |
| P-3 | Criar o GitHub App e tirar as suas credenciais do WSL? | Sim. Sem isso, a aprovação pode ser contornada pelo próprio agente. | **Sim**, para as fases 2 a 4 |
| P-4 | Guardar o backup criptografado num repositório privado seu? | Sim. É gratuito e a credencial só alcança esse repositório. O Google Drive exigiria uma credencial da sua conta Google. | **Sim**, para a fase 4 |
| P-5 | Exigir também a sua aprovação na execução das 3 primeiras implantações com banco? | Sim, e retirar depois. | Não |
| P-6 | Começar já pela fase 1, sem esperar as outras? | Sim. Não usa segredo. | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-30 | Criação |
| 2026-12-30 | Aprovada pelo dono, com as recomendações de P-1 a P-6; ADR-030 aceito. A fase 1 começa depois do merge da SPEC-024. |
| 2026-12-30 | Fase 1 implementada: `check-production.yml` confere se o SHA do aviso está na `main` antes de executar código dele; o aviso de falha roda num job separado, com o código da `main` e sem instalar pacotes, porque é o único que escreve issues. As execuções dos CA-1 a CA-3 só são possíveis depois do merge: `repository_dispatch` exige o workflow na `main`. |
| 2026-12-30 | Revisão da fase 1: reprovada por tratar avisos de preview como produção. Corrigido: filtro e grupo de `concurrency` por ambiente, prazo menor no passo do `check:prod` (um job que estoura o prazo é cancelado e não avisaria) e `vercel.json`, que publicava previews sem querer (SPEC-002, CA-1). |
| 2026-12-31 | PR 40 na `main`. A Vercel publicou a `main` com a regra nova e não criou prévia, mas não enviou o `repository_dispatch`. Provas com avisos simulados: prévia ignorada (run 52965295705); commit fora da `main` barrado (CA-2, run 52965326403); issue 41 aberta e depois comentada, só com links (CA-3, run 52965418721, variáveis ausentes). O gatilho passa a ser o evento `status`. |
| 2026-12-31 | **Fase 1 concluída.** PR 42 na `main`, e a publicação real dele acionou a checagem no commit publicado: 51 de 51 (CA-1, run 52967448515). Issue 41 fechada: veio das provas, não de uma falha. A spec segue `em-implementacao` para as fases 2 a 4. |
| 2026-12-31 | Fase 2, parte do código: CODEOWNERS, teste do CA-7 e `npm run agent:login`, que gera o token do App, recusa um App com permissão diferente da § 5.2 e entrega o token ao `gh` por stdin. Provado no Actions, com um token do mesmo tipo, que o `gh` e o `git` aceitam esse login (run 52981688100, branch temporária apagada). O CA-7 já vale para os comandos de produção manuais, porque o `deploy.yml` só nasce na fase 3. Faltam a configuração do dono (§ 5.13) e as provas dos CA-4 a CA-6. |
| 2026-12-31 | Revisão da fase 2, primeira rodada: reprovada porque o doc 06 dizia que nenhum script com credencial de produção importa `src/`, e dois importam (§ 7). Corrigido. O teste do CA-7 passa a falhar diante de comando ou import que não sabe seguir, e o `agent:login` recusa App instalado em todos os repositórios. Em § 5.13, o ruleset e as provas vêm antes de tirar as credenciais do WSL, para o dono só depender do App depois de provado. |
| 2026-12-31 | Revisão da fase 2, segunda rodada: aprovada, sem bloqueantes. Ficam registrados: **fase 2, ao concluir**, `CLAUDE.md` e a skill `commit` (401 e workflows que o agente não envia); **fase 3**, trocar no teste do CA-7 a lista de comandos recusados por uma de permitidos e recusar `working-directory`, `defaults` e `NODE_OPTIONS`; **fase 4**, `backup` e `check:prod` leem `src/shared/supabase/database.types.ts`, sem dono, como dado: decidir se precisa de dono. |
