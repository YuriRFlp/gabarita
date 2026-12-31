# SPEC-024 — CI completo: pgTAP, integração e E2E como porta do merge

**Status:** concluida · **Criada:** 2026-12-30 · **Atualizada:** 2026-12-30
**Módulo:** infraestrutura (`.github/workflows/`, `scripts/`, `tests/ci/`) · **ADRs relacionados:** ADR-029 (aceito), ADR-006, ADR-008

## 1. Objetivo
Fazer o merge na `main` depender de todas as suítes de teste, rodadas no GitHub Actions, e não de testes rodados na máquina do dono. É a etapa 2 do fluxo de desenvolvimento autônomo. A etapa 1 (ruleset "Protect main" e `.claude/settings.json`) está pronta.

## 2. Regras de origem

| Regra | Origem | Interpretação nesta spec |
|---|---|---|
| pgTAP, integração e E2E ficam locais | SPEC-001, D-5 e CA-32 | Revista pelo ADR-029. A SPEC-001 não é editada. |
| Merge só por PR com `verify` verde | ADR-008; `docs/02-arquitetura.md` § Implantação | O nome `verify` é mantido; muda o que ele cobre. |
| Nenhum segredo de banco no GitHub Actions | ADR-008; doc 06 § Segurança | O CI só usa o Supabase local do runner. |
| Workflow só com `contents: read`, sem `secrets.` nem `pull_request_target` | SPEC-002, CA-4 | Continua valendo para todos os jobs. |
| E2E com Playwright contra o Supabase local, a partir de banco limpo | ADR-006; doc 07 § Regras de escrita dos testes | O banco recém-criado no runner cumpre o papel do `db reset`. |
| Teste instável não é desligado em silêncio | doc 07 § Regras de escrita dos testes | Detalhada em § 5.8. |

## 3. Escopo
**Dentro:**
- Jobs de banco (pgTAP, tipos, integração) e de E2E no `ci.yml`, e o agregador `verify`.
- Script que gera o `.env.local` a partir do Supabase local.
- Fim da execução duplicada e nova regra de `concurrency`.
- Verificação de deriva de `database.types.ts` e cobertura mínima de `domain/`.
- Artefatos do Playwright em caso de falha.
- Testes do workflow e documentos.

**Fora (etapas seguintes):**
- Etapa 3: auto-merge, revisão como check e `check:prod` automático.
- Etapa 4: agendamento. Etapa 5: migrações automáticas em produção (exige substituir o ADR-008).
- `db:test:remote`, `check:prod`, `backup`, `catalog:check` e `questions:load` com o banco real: dependem da produção, de terceiros ou de dado privado.
- Outros navegadores além do Chromium.

## 4. Critérios de aceite

"Teste do workflow" é `tests/ci/workflow.test.ts`, que roda no `npm test`. "Execução" é conferida no GitHub, com o link anotado no PR e no histórico desta spec.

| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Dado o `ci.yml`, quando é lido, então tem os jobs `static`, `database`, `e2e` e `verify`, e o `verify` depende de todos os outros. | teste do workflow |
| CA-2 | Dado o job `verify`, quando é lido, então usa `if: always()` e exige sucesso de cada dependência; a quantidade exigida é igual à de `needs`. | teste do workflow |
| CA-3 | Dado um PR sem defeito, quando o CI roda, então todos os jobs passam e o PR fica liberado para merge sem mudança no ruleset. | execução |
| CA-4 | Dado um PR com uma asserção pgTAP quebrada de propósito, quando o CI roda, então `database` e `verify` falham e o merge fica bloqueado. | execução (prova negativa) |
| CA-5 | O mesmo, com um teste de integração quebrado. | execução (prova negativa) |
| CA-6 | Dado um teste E2E quebrado só no projeto `mobile`, quando o CI roda, então `e2e (desktop)` termina, `e2e (mobile)` e `verify` falham e o merge fica bloqueado. | execução (prova negativa) |
| CA-7 | Dado um job de suíte cancelado à mão, ou pulado por um `if: false` temporário, quando o CI termina, então `verify` não fica verde e o merge fica bloqueado. | execução (prova negativa) |
| CA-8 | Dado o `database.types.ts` diferente do gerado pelas migrações, quando o CI roda, então `database` falha e mostra a diferença. | teste do workflow (passo presente) · execução (prova negativa) |
| CA-9 | Dado o `seed.sql` diferente do que o gerador produz, quando o `npm test` roda, então falha. | unitário (já existe em `scripts/generate-seed.test.ts`) |
| CA-10 | Dado um Supabase local ligado e nenhum `.env.local`, quando rodo `npm run env:local`, então o arquivo tem só `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, e nenhuma chave aparece na saída do script. | unitário · execução |
| CA-11 | Dado um `.env.local` existente, ou uma URL que não é local, quando rodo `npm run env:local`, então ele termina com erro e não grava nada. | unitário |
| CA-12 | Dado um commit em branch com PR aberto, quando é publicado, então há uma só execução do workflow. | teste do workflow (gatilhos) · execução |
| CA-13 | Dado um commit novo no mesmo PR, quando é publicado, então a execução anterior é cancelada. Dado dois merges seguidos na `main`, então as duas execuções terminam. | teste do workflow (`concurrency`) · execução |
| CA-14 | Dado um PR que só altera `docs/`, quando o CI roda, então `verify` é publicado e o PR não fica pendente. Nenhum gatilho usa `paths` nem `paths-ignore`. | teste do workflow · execução (o PR desta spec ou o seguinte) |
| CA-15 | Dado todos os workflows, quando são lidos, então só têm `contents: read`, não usam `secrets.` nem `pull_request_target`, fixam as actions por SHA, e todo checkout usa `persist-credentials: false`. | teste do workflow |
| CA-16 | Dado um E2E que falha, quando o job termina, então trace e screenshot ficam num artefato com retenção de 7 dias. Dado um E2E verde, então não há artefato. | teste do workflow · execução |
| CA-17 | Dado os arquivos `*.int.test.ts`, quando são lidos, então nenhum usa `skip`, `skipIf`, `runIf` ou `todo`. Dado `tests/e2e/`, então nenhum arquivo lê `process.env`, fora `support/theme.ts` (acesso ao Supabase local), para nenhum `skip` depender do ambiente. | unitário (novo em `tests/ci/`) |
| CA-18 | Dado `playwright.config.ts`, quando é lido, então `retries` é 0 (também nos projetos e nos arquivos de teste), `workers` é 1 e `forbidOnly` vale no CI. | unitário (novo em `tests/ci/`) |
| CA-19 | Dado 5 execuções completas seguidas sem mudança de código, quando comparadas, então todas passam. Os tempos por job são registrados e o alvo de § 5.1 é confirmado ou corrigido. | execução |

Casos-limite do doc 07: cada suíte parte de banco limpo com seed; os testes não dependem da ordem; o usuário de teste é recriado pelo próprio E2E.

## 5. Design técnico

### 5.1 Jobs e tempo

| Job | Passos | Banco |
|---|---|---|
| `static` | Os do `verify` atual: `lint`, `typecheck`, `format:check`, `test:coverage` (P-3), `build` | Não |
| `database` | Sobe o Supabase → `env:local` → `db:test` → deriva dos tipos → `test:int` | Próprio |
| `e2e` (matriz `desktop`, `mobile`) | Sobe o Supabase → `env:local` → instala o Chromium → Playwright no projeto da matriz | Um por projeto |
| `verify` | Confere o resultado dos outros três | Não |

- `static`, `database` e os dois `e2e` rodam ao mesmo tempo. Fazer os jobs de banco esperarem o `static` economizaria runner e alongaria todo PR verde.
- **O E2E é dividido por projeto do Playwright.** Cada runner tem o próprio banco, então a restrição do usuário compartilhado (`workers: 1`) continua respeitada. São 499 testes: cerca de 250 por projeto, contando o `setup`, que roda nos dois. `--shard=1/2` produz a mesma divisão, com nome menos claro.
- pgTAP roda **antes** da integração: `verify-backup.int.test.ts` recria o banco, e outros testes deixam linhas.
- `fail-fast: false` na matriz, para uma rodada mostrar as falhas dos dois projetos.

**Alvo: PR completo em até 10 minutos**, confirmado pelo CA-19. O que foi medido em 2026-12-30:

| Etapa | Tempo | Onde |
|---|---|---|
| Job `verify` atual | 1 min 15 s a 2 min 15 s | GitHub Actions |
| `npm ci` / `build` | 8 s / 18 s | GitHub Actions |
| `supabase start` reduzido (§ 5.3), com imagens já baixadas | 42 s | Máquina do dono |
| `db:test` (14 arquivos, 1.282 testes) | 8 s | Máquina do dono |
| Geração dos tipos | 4 s | Máquina do dono |
| Job `static` (5 execuções) | 1 min 28 s a 2 min 00 s | GitHub Actions |
| Job `database` (5 execuções) | 1 min 56 s a 2 min 54 s | GitHub Actions |
| Job `e2e` mobile (5 execuções) | 5 min 14 s a 7 min 27 s | GitHub Actions |
| Job `e2e` desktop (5 execuções) | 5 min 57 s a 8 min 22 s | GitHub Actions |

Limites (`timeout-minutes`), cerca do dobro do maior tempo visto nas rodadas do CA-19: 5 em `static`, 10 em `database`, 20 em `e2e` (15 no passo do Playwright, para sobrar tempo de enviar o trace) e 5 em `verify`. Os iniciais eram 10, 20, 30 (20) e 5. Em rodadas anteriores, o job mais demorado chegou a 9 min 14 s: se passar do alvo com frequência, vale a § 5.9.

### 5.2 Workflow

Esboço que fixa o contrato; os SHAs das actions são resolvidos na implementação.

```yaml
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.event.pull_request.number || github.sha }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  static: # current steps and fake env values; test:coverage replaces test (P-3)

  database:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      # checkout, setup-node, npm ci
      - run: sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329
      - run: npm run db:start:ci
      - run: npm run env:local
      - run: npm run db:test
      - run: npm run db:types && git diff --exit-code -- src/shared/supabase/database.types.ts
      - run: npm run test:int

  e2e:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    strategy:
      fail-fast: false
      matrix:
        project: [desktop, mobile]
    steps:
      # checkout, setup-node, npm ci
      - run: sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329
      - run: npm run db:start:ci
      - run: npm run env:local
      - run: npx playwright install chromium
      - run: npx playwright test --project=${{ matrix.project }}
        timeout-minutes: 15 # shorter than the job, so a stuck run still uploads the trace
      - if: failure()
        uses: actions/upload-artifact@<sha>
        with:
          name: playwright-${{ matrix.project }}
          path: test-results/
          retention-days: 7

  verify:
    if: always()
    needs: [static, database, e2e]
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - env:
          RESULTS: ${{ join(needs.*.result, ' ') }}
        run: test "$RESULTS" = "success success success"
```

- **Agregador:** a comparação exige a lista exata de sucessos. Resultado inesperado ou lista vazia reprova. Sem `if: always()`, o `verify` seria pulado quando uma dependência falhasse, e o GitHub trata job obrigatório pulado como aprovado (a confirmar; o CA-7 prova o nosso caso).
- **Gatilhos:** `push` só na `main` acaba com a duplicação. Branch sem PR deixa de ter CI; abrir um PR em rascunho resolve.
- **`concurrency`:** em PR, o commit novo cancela o anterior. Na `main`, o grupo é o SHA, então nada é cancelado. Hoje a execução do merge do PR 31 foi cancelada 15 segundos depois, pelo merge do PR 32. O resultado final foi testado, mas o commit intermediário ficou sem resultado. Isso era tolerável, mas a etapa 3 vai precisar de um resultado por merge. Usar só `cancel-in-progress: false` com o grupo da branch não basta: o GitHub guarda uma única execução pendente por grupo (a confirmar).
- **Documentação:** roda tudo, sem filtro (P-2). `paths-ignore` no gatilho deixaria o `verify` pendente para sempre, e um filtro interno obrigaria o agregador a aceitar job pulado.

### 5.3 Supabase no runner
- **CLI:** a do `package.json` (3.2.0), instalada pelo `npm ci`. Não se usa a action `supabase/setup-cli`, que criaria uma segunda versão para manter.
- **Serviços:** só Postgres, Auth, PostgREST e Kong. O script `db:start:ci` é `supabase start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`.
- **Conferido em 2026-12-30** num projeto temporário, com portas próprias e sem `supabase/.temp`: com esses quatro serviços, as 12 migrações e o seed foram aplicados no `start`, o pgTAP passou, os tipos saíram iguais aos versionados, e `db dump` e `db reset --no-seed` funcionaram. Integração e E2E não foram testados assim: a integração usa a porta fixa 54322.
- **Banco limpo:** o `start` já aplica migrações e seed. Por isso o CI chama o Playwright direto, e não `npm run test:e2e`, que faria um segundo reset.
- **URL e chave:** `npm run env:local` lê `supabase status` e grava `.env.local`, ignorado pelo Git. Esse arquivo é obrigatório para `tests/integration/setup.ts` e alimenta o Playwright e o `next build` do E2E. A chave secreta continua lida a cada execução por `readLocalSupabase`, sem ir para arquivo.
- **Usuário de teste:** `auth.setup.ts` já o cria pelo `createTestUser`. Não há passo novo.
- **Log:** `supabase start` imprime as chaves do banco local. São as chaves padrão da CLI, iguais em toda instalação, então o log público não revela nada novo. Pelo mesmo motivo, a porta 54321 da máquina do dono nunca deve ficar exposta na rede: o banco local pode ter dados reais depois de um `backup:verify`.
- **Cache:** só o do npm, que já existe. Cache de imagens e do navegador fica para o plano de lentidão (§ 5.9).

### 5.4 O que cada suíte precisa

| Suíte | Dependências | Situação no runner |
|---|---|---|
| `npm test` | Node, `git`, `python3` (`tests/tools/`) | Já roda no CI. `gpg`, `docker` e `tar` são simulados nos testes; `pdfplumber` não é usado. |
| pgTAP | Seed e a imagem `pg_prove`, baixada pela CLI | Nenhum dado local. |
| Integração (45 arquivos) | `.env.local`, seed, portas 54321 e 54322 e, em `verify-backup.int.test.ts`, `docker` e o contêiner `supabase_db_gabarita` | Atendido por § 5.3. |
| E2E | `.env.local`, seed, Chromium, porta 3000 e rede no build (fontes do Google) | Atendido por § 5.2. |

**Pastas ignoradas pelo Git:** nenhum teste lê `data/question-bank/` nem `data/private/`. Os caminhos aparecem só como texto em testes unitários com leitura simulada. As provas usadas são as fictícias de `tests/fixtures/` e das fábricas. `supabase/prod-ca-2021.crt` também não é usado por teste.

**O que hoje depende da máquina do dono:**

| Dependência | O que fazer |
|---|---|
| `.env.local` preenchido à mão | `npm run env:local`. |
| Versão do Postgres: a máquina do dono usa 17.11.0.019, a mesma registrada em `supabase/.temp` (ignorada pelo Git); sem essa pasta, a CLI subiu a 17.12.0.000 | Aceitar. O `db:test:remote` continua conferindo a versão real. |
| Banco local com provas reais carregadas: um teste pode passar só por causa delas (já aconteceu, ver `CHANGELOG.md`) | O banco limpo do CI revela. Corrigir o teste com fábrica, nunca pular. |
| Fuso: a máquina está em Brasília; o runner usa UTC (confirmado) e o Playwright não fixa `timezoneId` | Rodar em UTC. Diferença encontrada é defeito do teste ou da tela e é corrigida na origem. |

Os `skip` atuais do E2E separam casos de desktop e de celular, com motivo escrito, e continuam. O CA-17 impede `skip` por ambiente.

### 5.5 Arquivos

| Área | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| CI | `.github/workflows/ci.yml` | Alterar | § 5.2 |
| scripts | `scripts/local-supabase.ts` e teste | Alterar | Devolver também a chave publicável |
| scripts | `scripts/write-local-env.ts` e teste | Criar | CA-10, CA-11 |
| config | `package.json` | Alterar | `db:start:ci` e `env:local` |
| testes | `tests/ci/workflow.test.ts` | Alterar | Hoje exige gatilhos, comandos e `env` do job único; passa a cobrir CA-1, 2, 8 e 12 a 16 |
| testes | `tests/ci/suites.test.ts` | Criar | CA-17, CA-18 |

`playwright.config.ts` não muda. O reporter `github` anota as falhas no PR, e o trace vai no artefato. A edição do workflow pede confirmação do dono no Claude Code (`.claude/settings.json`).

### 5.6 Contratos

```ts
// scripts/local-supabase.ts
export function readLocalSupabase(): { url: string; publishableKey: string; secretKey: string };

// scripts/write-local-env.ts
export type LocalEnvResult = { ok: true; content: string } | { ok: false; reason: string };

/** Only the two public variables; refuses a URL that is not local. */
export function buildLocalEnv(local: { url: string; publishableKey: string }): LocalEnvResult;
```

No esquema Zod de `supabase status`, `PUBLISHABLE_KEY` tem `ANON_KEY` como alternativa, como já ocorre com a chave secreta. A gravação usa a opção `wx`, que falha se o arquivo existir.

**Banco:** nenhuma mudança. **Interface:** nenhuma mudança.

### 5.7 Ruleset e segurança
- **O ruleset não muda.** Ele já exige o check `verify` do GitHub Actions. Como o agregador herda o nome, a troca acontece no merge do PR de implementação, sem intervalo em que um check exigido não exista.
- **PRs abertos na troca:** fazer novo push ou atualizar a branch, para o `verify` antigo não valer no lugar do novo.
- **PR de fork:** roda com token de leitura e sem segredo, porque não existe nenhum. A aprovação manual hoje só vale para quem contribui pela primeira vez (P-5).
- **Limite conhecido:** um PR pode alterar o workflow e esvaziar o `verify`. O `workflow.test.ts` pega erro acidental, não má-fé. A defesa é a revisão e a confirmação exigida para editar workflows.
- **Artefatos:** em repositório público, podem ser baixados por terceiros (ADR-008). Trace e screenshot contêm só usuários `@gabarita.local`, questões fictícias, o catálogo público e sessões de um banco que já não existe. O upload inclui só `test-results/`; `.env.local` e `tests/e2e/.auth/` ficam fora.

### 5.8 Testes instáveis
1. `retries: 0` também no CI.
2. **Falha de infraestrutura** (imagem, npm, navegador): repetir o job à vontade.
3. **Falha de teste que parece instável:** baixar o trace, registrar o teste e o link da execução em "Conhecido" no `CHANGELOG.md` e só então repetir o job, uma vez.
4. **Segunda ocorrência do mesmo teste:** a correção passa à frente de funcionalidade nova.
5. Não se aumenta prazo, não se pula nem se apaga teste para o CI passar. Retirar um teste exige aprovação do dono e registro no `CHANGELOG.md`.

A instabilidade já registrada veio da falta de memória na máquina do dono (7,8 GB). Se o runner tem mais memória, a confirmar. Dois pontos a observar: o limite de 30 logins em 5 minutos do Auth local, já que a jornada 9 faz um login por teste, e o Auth ainda iniciando logo após o `db reset` de `verify-backup.int.test.ts`, visto no ensaio de § 5.3.

### 5.9 Se o CI ficar lento ou instável
Medir por job antes de mudar, e aplicar nesta ordem:
1. E2E lento: dividir cada projeto com `--shard`.
2. Download lento: cache do navegador e, depois, das imagens, só se a medição mostrar ganho.
3. `database` lento: separar pgTAP e integração em dois jobs.
4. Download de imagem falhando com frequência: uma nova tentativa só no passo `db:start:ci`.

Se ainda assim travar o trabalho, reverte-se o PR do workflow. O ruleset continua válido, porque o workflow anterior também publica `verify`. Tirar uma suíte do `verify` exige decisão do dono e mudança nesta spec. Para emergência em produção, o "Promote" da Vercel não depende do CI.

### 5.10 Implementação em passos
1. `env:local`, `db:start:ci` e testes unitários.
2. Workflow novo, com `workflow.test.ts` e `suites.test.ts`, num PR.
3. Corrigir o que o banco limpo e o UTC revelarem.
4. Execução verde (CA-3) e 5 repetições (CA-19); ajustar os `timeout-minutes`.
5. Provas negativas (CA-4 a CA-8 e CA-16) num PR temporário, criado a partir da branch do passo 2: um defeito por vez, conferindo o bloqueio do merge. Fechar sem merge e apagar a branch.
6. Documentos, revisão e merge.
7. Depois do merge: conferir a execução da `main`, atualizar os PRs abertos e conferir CA-12 e CA-13.

**Documentos a atualizar:**

| Documento | Mudança |
|---|---|
| `docs/02-arquitetura.md` | O que o `verify` cobre |
| `docs/06-padroes-de-codigo.md` | Definição de pronto: `verify` verde no PR, com pgTAP, integração e E2E |
| `docs/07-estrategia-de-testes.md` | Coluna "Roda no CI", parágrafo do CI e política de § 5.8 |
| `docs/operacao/implantacao.md` | Na rotina com migração, CI verde antes do `db:push` no lugar dos testes locais; o que fazer com CI fora do ar |
| `README.md` | `npm run env:local` no lugar da cópia manual do `.env.example` |
| `.claude/agents/` (`engenheiro-testes`, `engenheiro-e2e`, `revisor-codigo`) | Consultar o resultado do CI, baixar o trace, política de instabilidade |
| `CHANGELOG.md`, ADR-029 | Registro da mudança e status `aceito` |

## 6. Plano de testes

| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário (`tests/ci/`) | Estrutura e segurança do workflow, `skip` e configuração do Playwright | CA-1, 2, 8, 12 a 18 |
| Unitário (`scripts/`) | Geração do `.env.local`; seed igual ao versionado | CA-9 a CA-11 |
| Execução no GitHub | PR verde, provas negativas, cancelamento, artefatos, repetição e tempos | CA-3 a CA-8, 10, 12 a 14, 16, 19 |
| pgTAP, integração, E2E | Nenhum teste novo; as suítes existentes passam no runner | CA-3 |

## 7. Riscos e alternativas descartadas
- **Espera maior por PR:** cerca de 10 minutos em vez de 2. É o custo da garantia; o plano está em § 5.9.
- **Dependência externa:** registro de imagens, npm, navegador e fontes do Google. Uma queda impede o merge, mas não afeta a produção.
- **PR desatualizado em relação à `main`:** o ruleset não exige branch atualizada. Dois PRs verdes podem quebrar juntos, e a execução da `main` só avisa depois da implantação (P-4).
- **Descartado, um job só com tudo em sequência:** mais simples, mas soma todos os tempos e esconde as falhas seguintes.
- **Descartado, `supabase status -o env` direto para o `.env.local`:** gravaria também a chave secreta.
- As alternativas de arquitetura estão no ADR-029.

**A confirmar na primeira execução ou na documentação do GitHub:**
- Minutos gratuitos sem limite em repositório público, número de jobs simultâneos, memória e fuso do runner.
- Tempo e limites de download das imagens do Supabase.
- Integração e E2E com os quatro serviços de § 5.3.
- Tratamento de job obrigatório pulado e de execuções pendentes em `concurrency`.
- `upload-artifact` funcionando só com `contents: read`.

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-12-30.** Vale a recomendação em todas.

| # | Pergunta | Recomendação | Bloqueante |
|---|---|---|---|
| P-1 | Aceitar o ADR-029: todas as suítes obrigatórias para o merge, com espera estimada de 10 minutos por PR? | Sim. | **Sim** |
| P-2 | PR só de documentação também roda tudo? | Sim. Mantém o agregador simples. Rever se a espera incomodar. | Não |
| P-3 | Trocar `npm test` por `npm run test:coverage` no `static`? A meta de 90% em `domain/` (doc 07) não é conferida em lugar nenhum hoje. | Sim. Hoje passa com folga: 99,66% das linhas e 97,43% dos ramos. | Não |
| P-4 | Exigir branch atualizada com a `main` antes do merge? | Agora não: obrigaria a repetir o CI a cada merge. Decidir na etapa 3, junto do auto-merge. | Não |
| P-5 | Exigir sua aprovação para rodar o CI em PR de qualquer colaborador externo? É uma opção do GitHub, alterada por você. | Sim. Não custa nada enquanto não há colaboradores. | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-12-30 | Criação |
| 2026-12-30 | Aprovada pelo dono, com as recomendações de P-1 a P-5; ADR-029 aceito. Início da implementação. No `static`, `test:coverage` substitui `test` (P-3). |
| 2026-12-30 | Primeira execução (run 52769784636): integração falhou porque `verify-backup.int.test.ts` recria o banco e o PostgREST ficava sem as tabelas; o teste passou a esperar a API. Segunda execução (run 52771612402) toda verde, em cerca de 6 min 30 s (CA-3). |
| 2026-12-30 | Revisão: aprovada com ressalvas, sem bloqueantes. Corrigidos os testes do workflow (esquema estrito), CA-17 e CA-18 (brechas de `skip` e `retries`), a espera pela API e o prazo do passo do Playwright. |
| 2026-12-30 | A primeira das cinco execuções do CA-19 (run 52775292496) falhou na jornada 11 (CA-16 da SPEC-021), no E2E desktop; o mesmo teste falhou também nas provas negativas. A causa era do app, não do teste: "Sair" durante a renovação da casca offline deixava o cache ser gravado de novo. Corrigida neste PR; as cinco execuções recomeçam. Provas concluídas: CA-4, CA-5 e CA-8. CA-6, CA-7 e CA-16 serão repetidas, porque a falha da jornada 11 se misturou ao resultado. |
| 2026-12-30 | Provas repetidas depois da correção: CA-6 e CA-16 (run 52781550494, só o teste plantado falhou, no celular, com o artefato guardado por 7 dias) e CA-7 (run 52781564166, só `database` pulado, `verify` vermelho). Nos dois casos o merge ficou bloqueado. PRs 35 a 39 fechados sem merge. Correção do "Sair" revisada: aprovada com ressalvas, sem bloqueantes; ressalvas aplicadas. |
| 2026-12-30 | Nova rodada do CA-19 (run 52783717020): a primeira execução passou e a segunda falhou no CA-31 da SPEC-021, no celular. Defeito do teste: o axe media o contraste durante a transição de 0,12 s da troca de tema. `expectNoSeriousA11yViolations` passa a esperar as transições terminarem. As cinco execuções recomeçam. |
| 2026-12-30 | CA-19 cumprido: cinco execuções completas seguidas verdes no commit `be5391f` (run 52787701785, tentativas 1 a 5). Tempos registrados em § 5.1, alvo de 10 minutos confirmado e limites dos jobs ajustados. CA-12 conferido: uma execução por commit. CA-13 em parte: o push seguinte cancelou a execução anterior (run 52781540474); a parte da `main` só se confere depois do merge. |
| 2026-12-30 | A execução seguinte (run 52796022285, commit `4e8821e`) falhou na jornada 11, no desktop: defeito do app na leitura da casca offline (CA-14 da SPEC-021), corrigido neste PR. As cinco execuções do CA-19 são refeitas no código final. |
| 2026-12-30 | Rodada do CA-19 no commit `3cad75c` (run 52819250816): quatro execuções verdes e a quinta falhou na integração, porque o PostgREST ficou com um esquema lido no meio das migrações depois de `verify-backup.int.test.ts` recriar o banco. A espera por duas respostas não detectava isso; agora o teste compara todas as colunas do banco com as que a API conhece. Limite: uma migração que termine só com função ou chave estrangeira nova não é detectada. |
| 2026-12-30 | Rodada do CA-19 no commit `55748eb` (run 52826801933): duas execuções verdes e a terceira cancelada pelo limite do job, porque o `apt` do `playwright install --with-deps` levou 16 minutos num espelho lento. O passo só acrescentava fontes asiáticas e cirílicas e uma atualização da Pango; as bibliotecas já vêm no runner. Retirado o `--with-deps`. |
| 2026-12-30 | CA-19 cumprido no commit `693f3ca` (run 52833440810): cinco execuções completas seguidas verdes, sem mudança de código. Tempos atualizados em § 5.1. Falta só a parte da `main` no CA-13, depois do merge. |
| 2026-12-30 | PR 33 na `main` (`a5bffdf`). A execução da `main` (run 52845428032) terminou verde, a publicação da Vercel concluiu e as 51 checagens do `check:prod` passaram. CA-13: o cancelamento em PR foi visto; o caso de dois merges seguidos na `main` está coberto pelo teste do workflow, ainda não por uma execução real. Status `concluida`. |
| 2026-12-30 | Depois de concluída: no PR 40 (run 52856012482), o Supabase não subiu porque a porta 54322 estava ocupada. Ela fica na faixa que o Linux sorteia para conexões de saída. Os jobs `database` e `e2e` passam a reservar as portas 54320 a 54329 antes do `db:start:ci`. |
