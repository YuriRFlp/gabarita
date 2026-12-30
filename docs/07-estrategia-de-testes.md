# 07 — Estratégia de testes

Decisão de origem: ADR-006.

## Pirâmide

| Nível | Ferramenta | O que cobre | Onde fica | Meta |
|---|---|---|---|---|
| Unitário | Vitest | Funções de `domain/` (regras do doc 04) | ao lado do código | ≥ 90% de linhas e ramos em `domain/` |
| Componente | Vitest + Testing Library | Estados e interação de componentes | ao lado do código | Todo componente com lógica |
| Banco | pgTAP (`supabase test db`) | RLS, restrições, visões, índices | `supabase/tests/` | Toda tabela e visão |
| Design | Vitest | Contraste dos pares de cor de `design/tokens.json` nos dois temas | `tests/design/` | Pares novos de cada direção visual |
| Integração | Vitest + Supabase local | `data/` e `actions/` contra banco real | `*.int.test.ts` | Caminhos principais |
| E2E | Playwright (+ axe) | Jornadas do usuário no navegador | `tests/e2e/` | Jornadas críticas abaixo |

## Casos obrigatórios do domínio

Derivados de `docs/04-regras-de-estudo.md`; cada um vira teste com nome descritivo.

- **Prioridade e urgência:** `urgencia = prioridade × (1 − dominio)`; assunto sem respostas tem domínio 0.
- **Domínio:** acerto com confiança "chute" não conta; janela de 60 dias (limite exato do dia 60 e 61).
- **Escolha do assunto:** `pos_edital` bloqueado sem edital; cota de infra com 2 dias restantes (e com 3); proibição de repetir assunto em dias seguidos, com a exceção de urgência > 0,2.
- **Sessão diária:** teto de 40% para revisões; sobra de revisão volta ao ciclo; dia com 0 min.
- **Criação de cartões:** errada → cria; certa + chute/dúvida → cria; certa + certeza → não cria; cartão já existente → não duplica.
- **FSRS:** notas 1–4 atualizam o cartão e geram log; datas com `agora` injetado.
- **Notas de simulado:** Cebraspe (penalidade, item em branco, nota mínima, variante `− 6 × NE / TL`), FCC (pesos 1 e 2, escala 0–10), Fumarc (60% e disciplina zerada).
- **Discursivas:** contagem de linhas versus limites do concurso.
- **IA modo manual:** JSON colado inválido, incompleto ou com campos extras é rejeitado com mensagem clara.

- **Banco de questões e prática (SPEC-006):** validação do JSON de extração (forma, coerência, numeração com início diferente de 1, assunto geral em `skipped`, duplicata no lote, resposta acima de 1 MB); `content_hash` estável sob espaços, `\r\n` e forma Unicode; amostra de conferência (10%, mínimo 5, máximo 10) semeada pela solicitação; elegibilidade, camadas, recência com limite exato e virada de ano em Brasília, sorteio ponderado com `random` fixo; "Deixar em branco" só em Certo/Errado; `time_sec` acima de 3 horas; cobertura com meta 30 (29 é lacuna, 30 não) e questão com 2 assuntos; resultado externo (acertos iguais à quantidade, chute igual aos acertos, data futura às 23h30 de Brasília) e volume nas bordas de 7 e 30 dias (`src/modules/questions/domain/`).
- **Questão desatualizada e gabarito preliminar (SPEC-006 § 10):** questão desatualizada fora da prática, da cobertura e da taxa de acerto firme; desmarcar devolve; gabarito preliminar continua na prática; data da marca no futuro de Brasília é rejeitada; candidatas da auditoria com relevância pelo ano da prova, sem diferença de caixa e acento.
- **Mapa do edital (SPEC-004):** prioridade como soma de `peso_alvo × incidência` dos concursos ativos; domínio sem respostas (0), com respostas e sem cartões (taxa de acerto firme) e com cartões (média das duas partes); urgência; filtros e ordenações do mapa (`src/modules/topics/domain/`). Nos pgTAP, `topic_views.test.sql` cobre os mesmos números do lado do banco (ver abaixo).

- **Revisão espaçada (SPEC-023):** resposta em branco cria cartão; cartão existente não duplica; anulada, desatualizada e preliminar; novos por dia na virada do dia em Brasília; vencimento de revisão no último instante do dia e no primeiro do seguinte; aprendizado no instante exato; aprender adiante no limite de 20 min; notas 1 a 4 contra a `ts-fsrs` com `now` injetado; retenção sem cartão revisado (`src/modules/review/domain/`). Integração em `src/modules/review/**/*.int.test.ts` (cartão da resposta, reconciliação, fila, nota e retenção).
- **Data da prova (SPEC-019):** dias até a prova na virada do dia em Brasília; fase em 28/29 dias, dia da prova e depois; validação (hoje, passada, 5 anos, sem concurso); vencimento na reta final antes, no primeiro instante e dentro dela, com as quatro notas e *fuzz*; sem data igual à `ts-fsrs`; espalhamento determinístico; antecipação idempotente, sem dia disponível e com cartão novo, suspenso e já revisto; offline com data mudada depois do retrato (`src/modules/settings/domain/exam-date.test.ts`, `src/modules/review/domain/exam-schedule.test.ts`).
- **Tutor de erros (SPEC-018):** janela de 30 dias na virada do dia em Brasília (00h00 do primeiro dia entra, 23h59 da véspera fica fora); desfechos que entram (errada, em branco, chute, dúvida) e que saem (certeza, confiança nula, anulada, desatualizada, gabarito preliminar, já tutorada); uma linha por questão com a resposta qualificada mais recente; limite de 10 com ids repetidos contando uma vez; pacote determinístico e sem dado pessoal; esquema estrito (chave extra, limites de fontes, cartões, itens e tamanhos depois do `trim`) e JSON dentro de um único bloco de código; cada alternativa explicada e coerente com o gabarito, Certo/Errado com o gabarito certo; subtópico pelo par assunto e nome ("Java" em `linguagens_poo`, não em `pdpj_stack`); desatualizada sem cartão; citação do cartão entre as fontes; verso com a fonte; só os cartões marcados; trecho de desatualizada com a data de Brasília (`src/modules/error-tutor/domain/`, `src/modules/error-tutor/actions/error-tutoring-schema.test.ts`).
- **"Sair" com revisões não enviadas (SPEC-021, Emenda 1):** fila vazia, ilegível ou IndexedDB indisponível sem requisição; lote parcial (250 com o 2º lote falhando conta 50); status finais não contam; prazo de [10 s] com relógio falso; outra conta (`not_found`) e outra aba que sai durante o envio; duplo toque e Enter repetido com um só envio, uma só confirmação e um só `logout`; Esc e foco de volta em "Sair" (`src/modules/review/components/unsent-reviews.test.tsx`, `src/modules/auth/components/LogoutButton.test.tsx`, `src/shared/ui/ConfirmDialog.test.tsx`).
- **"Sair" sem conexão com o servidor (SPEC-021, Emenda 2):** `navigator.onLine` falso sem nenhuma requisição; servidor inalcançável (requisição rejeitada) e prazo de [10 s] com relógio falso sem apagar nada; 403 e 5xx como falha; 401 tratado como sessão encerrada; ordem `endSession` → `clearOfflineData` → navegação para o login; um só `POST /api/auth/logout` para toques repetidos; aviso que some no toque seguinte; rota com origem conferida, 204 com `no-store` e 503 quando `signOut` falha (`src/modules/auth/components/end-session.test.ts`, `src/modules/auth/components/LogoutButton.test.tsx`, `src/app/api/auth/logout/route.test.ts`, `src/app/api/auth/logout/route.int.test.ts`).

## Comandos e onde cada nível roda

| Comando | Nível | Precisa de Docker | Roda no CI |
|---|---|---|---|
| `npm test` | Unitário e componente; inclui `tests/design/` (contraste) | Não | Sim, pelo `test:coverage` |
| `npm run test:coverage` | Unitário e componente, com limite de 90% em `domain/` | Não | Sim |
| `npm run test:int` | Integração (`*.int.test.ts`) | Sim | Sim |
| `npm run db:test` | pgTAP | Sim | Sim |
| `npm run test:e2e` | E2E (reseta o banco antes) | Sim | Sim: o Playwright roda direto, num banco recém-criado |
| `npm run backup:verify -- <diretório>` | Ensaio de restauração de um backup no Supabase local (compara contagens com o manifesto) | Sim | Não |
| `npm run db:test:remote` | pgTAP contra o projeto remoto ligado, depois de cada `db:push` | Sim | Não |
| `npm run bank:audit-outdated -- --bank <pasta>` | Auditoria de candidatas a questão desatualizada no banco local de provas (SPEC-006 § 10); grava `<pasta>/reports/outdated-candidates.md` e recusa pasta versionada | Não | Não (o teste unitário roda, com fixtures fictícias) |
| `npm run bank:migrate-schema -- --bank <pasta>` | Converte os arquivos de prova de 1.0 para 1.1 (SPEC-022) | Não | Não (o teste unitário roda) |
| `npm run bank:compare -- --bank <pasta> --paper <id> --before <arquivo> --mode classify\|verify` | Guarda de conteúdo da skill `exam-extractor` (SPEC-016): falha se mudou campo fora da lista do modo; mostra só caminhos | Não | Não (o teste unitário roda) |
| `python3 -I tools/question-bank/<script>.py --bank <pasta>` | Scripts de extração de provas (SPEC-016); dependências em `tools/question-bank/README.md` | Não | Não (`tests/tools/` roda: compilação e recusas de caminho, só com `python3`) |
| `npm run questions:load -- --bank <pasta> [--check] [--remote]` | Carga do banco de questões (SPEC-022); `--check` não grava. Casos: carga idempotente por `source_key`, nenhum texto de questão na saída, `marked_on` em Brasília | Sim | Não (os testes rodam com fixtures fictícias) |
| `npm run catalog:check` | Links e datas de conferência do catálogo (SPEC-008) | Não | Não: depende de sites de terceiros (o teste unitário roda, com `fetch` simulado) |
| `npm run check:prod` | Checagem sem credenciais contra produção (redirecionamento, cabeçalhos, cadastro desligado, leitura anônima negada nas 30 tabelas e escrita anônima negada nas 15 de referência) | Não | Não |

Os scripts de implantação e backup (`scripts/push-migrations.ts`, `backup-db.ts`, `verify-backup.ts`, `check-production.ts`) têm testes unitários no `npm test` (executor de comandos e `fetch` injetados: nenhum toca rede, Docker ou o remoto) e, portanto, rodam no CI. A restauração de `backup:verify` tem teste de integração (`scripts/verify-backup.int.test.ts`) no `npm run test:int`.

**O que roda contra produção:** somente `db:test:remote` (pgTAP em transação com `rollback`, sem deixar dados) e `check:prod` (sem credenciais; lê as 30 tabelas e faz `POST` anônimo com corpo `{}` nas 15 de referência, esperando 401 ou 403, sem gravar nada). O primeiro é manual, depois de cada migração. O segundo roda sozinho depois de cada publicação da Vercel, no commit publicado, e abre a issue "Falha em produção" se falhar (`check-production.yml`, SPEC-025); também pode ser rodado à mão. Não há E2E com login real contra produção; o checklist manual de implantação cobre o login real (SPEC-002, `docs/operacao/implantacao.md`).

O que mudou com a SPEC-004: o projeto de testes unitários do Vitest passou a incluir `tests/design/**/*.test.ts` (em `vitest.config.ts`), então `tests/design/contrast.test.ts` roda no `npm test` e no CI, sem Docker. Os demais comandos não mudaram; `npm run db:test` passa a executar também `supabase/tests/topic_views.test.sql`, e `npm run test:e2e` passa a incluir a jornada 8.

Arquivos de teste introduzidos pela SPEC-004:

- `tests/design/contrast.test.ts`: lê `design/tokens.json` e confere, nos temas claro e escuro, que `rule` é igual a `graphite` e que cada par de cor da direção "Folha de prova" atinge 4,5:1 (texto) ou 3:1 (elementos gráficos): item atual da barra lateral, sobretítulo e números, régua, bolhas cheia, meia e vazia, anel de foco, filtro atual, aviso informativo, etiqueta de fase, "Sem respostas", barra de prioridade e o painel do login sobre a textura.
- `supabase/tests/topic_views.test.sql`: pgTAP de `v_topic_priority` (38 linhas, prioridades entre 0 e 1, valores conhecidos do seed, concurso inativo, assunto sem incidência) e de `v_topic_performance` (janela de 60 dias com o limite exato, chute que não conta como firme, em branco, isolamento entre usuários e acesso anônimo vazio).
- `supabase/tests/exam_weights.test.sql` (SPEC-005): pgTAP de `exam_weights` (estrutura, faixa 0 a 1, cascata, gatilho de `updated_at`, RLS e isolamento entre usuários, anônimo), da coluna `settings.target_notice_published` com seu `check`, de `v_topic_priority` com pesos padrão e de que o seed não toca nas linhas do usuário; `rls.test.sql` passa a cobrir 22 tabelas.

Arquivos de teste introduzidos pela SPEC-008 (catálogo; em andamento):

- `supabase/tests/catalog.test.sql`: estrutura e restrições do catálogo e de `user_targets` (SPEC-008, CA-10 a CA-13 e a estrutura do CA-28). Também o seed: lote 0 igual às incidências antigas (CA-8), coerência das bases declaradas, quando houver (a cópia do CA-9 é provada em `generate-seed.int.test.ts`), e chaves preenchidas (CA-28).
- `scripts/catalog/catalog.test.ts`: o catálogo versionado é válido, e cada tipo de erro é recusado citando arquivo e campo (CA-6, CA-7, CA-28).
- `scripts/generate-seed.test.ts` e `scripts/generate-seed.int.test.ts`: o seed commitado é o que o gerador produz; aplicado duas vezes, em transação desfeita no fim, não muda nada e mantém os `id` dos subtópicos; a base declarada copia a matriz (CA-8, CA-9, CA-28).
- `src/modules/catalog/domain/stale-exams.test.ts` e `scripts/catalog-check.test.ts`: concursos sem conferência recente e links com problema (CA-3, CA-24).
- `scripts/owner-targets.test.ts` e `scripts/owner-targets.int.test.ts`: fatias, validação do arquivo e guardas da gravação; no banco local, os alvos do dono ficam iguais aos do arquivo sem tocar nos de outro usuário (CA-5, CA-22, CA-23).
- `src/modules/catalog/domain/exam-status.test.ts` e `src/modules/catalog/data/enums-sync.test.ts`: situação do concurso (CA-1) e enums iguais aos do banco.
- `tests/integration/legacy-exam-readers.int.test.ts`: mapa, prioridade, pesos, concurso-alvo, catálogo das questões e carga do banco de questões continuam com os 14 concursos quando há concurso do catálogo sem a matriz antiga (CA-14).

Arquivos de teste introduzidos pela SPEC-007 (estrutura multiusuário):

- `supabase/tests/rls.test.sql`: reescrito. Teste de catálogo que obriga cada tabela de `public` a estar em exatamente uma das listas pessoal, filha, referência e interna (as mesmas de `scripts/public-tables.ts`) e confere, por classe, RLS ativa, política, FK `on delete cascade` para `auth.users`, ausência de escrita em referência e de `truncate` para `anon` e `authenticated`; escrita negada em referência (`42501`); isolamento entre os usuários A e B em todas as tabelas pessoais e filhas. Cobre 30 tabelas. Os pgTAP que gravam linha pessoal criam antes os usuários fictícios em `auth.users`.
- `supabase/tests/account.test.sql`: `delete_my_account()` (cascata, registro em `account_deletions`, recusa sem `auth.uid()`, privilégios) e a tabela interna. Roda também no `db:test:remote`, em transação com `rollback`.
- `supabase/tests/keepalive.test.sql`: `keepalive()` para `anon` e `authenticated`, `security invoker`, `search_path` vazio e sem `execute` para `public`.
- `tests/integration/user-cascade.int.test.ts`: apagar o usuário pelo Auth (o mesmo caminho do painel) não deixa linha pessoal em nenhuma das 14 tabelas pessoais e filhas, e os dados de outro usuário ficam intactos.
- `scripts/public-tables.test.ts` e `scripts/check-production.test.ts`: classificação das tabelas (CA-7) e escrita anônima negada em referência, com `fetch` injetado.
- Rota `/api/keepalive`: `src/app/api/keepalive/route.test.ts` (unitário: sem cabeçalho, segredo errado e `CRON_SECRET` indefinido dão 401; segredo certo chama a função e responde 200 ou 503) e `src/app/api/keepalive/route.int.test.ts` (integração contra o Supabase local no `npm run test:int`). `decide-access.test.ts` cobre a rota aberta.
- `src/modules/topics/**/*.int.test.ts`: integração do repositório e de `getTopicMap` contra o Supabase local (`npm run test:int`).

### O que o CI roda

O CI (`.github/workflows/ci.yml`, SPEC-024, ADR-029) roda em todo pull request e em todo commit da `main`:

| Job | O que roda |
|---|---|
| `static` | `lint`, `typecheck`, `format:check`, `test:coverage` e `build` |
| `database` | pgTAP, deriva de `database.types.ts` (tipos regenerados iguais aos versionados) e integração |
| `e2e` | Playwright, um runner para `desktop` e outro para `mobile` |
| `verify` | Só passa se todos os outros passarem; é o único check exigido para o merge |

Cada job de banco cria o próprio Supabase local (`npm run db:start:ci`, só com os serviços que os testes usam) e o `.env.local` (`npm run env:local`). O runner usa o fuso UTC. Suíte nova entra como dependência do `verify`. Branch sem pull request não roda o CI; para ter o resultado antes da revisão, abra o PR como rascunho.

**Falha no CI:**
- **Infraestrutura** (imagem, npm, navegador): repita o job.
- **E2E:** baixe o artefato `playwright-desktop` ou `playwright-mobile` (fica 7 dias) e abra o trace com `npx playwright show-trace`.
- **Teste que parece instável:** `retries` é 0 de propósito. Registre o teste e o link da execução em "Conhecido" no `CHANGELOG.md` e só então repita o job, uma vez. Na segunda ocorrência, a correção passa à frente de funcionalidade nova. Não se aumenta prazo, não se pula nem se apaga teste para o CI passar; retirar um teste exige aprovação do dono.

## Jornadas E2E críticas

1. Login e acesso negado sem sessão.
2. Responder questão → ver correção → cartão criado em caso de erro (`journey-02-practice.spec.ts`; com a SPEC-023: aviso de cartão na correção, o cartão aparece em `/review`, e prova preliminar não cria cartão).
3. Fila de revisão do dia → avaliar cartão → próximo vencimento atualizado (SPEC-023, `tests/e2e/journey-03-review.spec.ts`: usuário descartável, cartões por `tests/factories/cards.ts` com `due` no passado; contagens, mostrar resposta, "Bom" e o próximo, conflito entre duas abas, sem JavaScript, fila concluída, sem cartões, teclado, axe nos dois temas, 360 px; com a SPEC-019: antecipação ao abrir `/review` com a data da prova a 3 dias e regressão sem data).
4. Plano do dia gerado → iniciar e concluir sessão (planejado × realizado).
5. Simulado completo → nota por disciplina conforme a banca.
6. Discursiva: gerar prompt (modo manual) → colar resposta → nota por critério.
7. Tema claro e escuro; viewport de celular (360 px).
8. Mapa do edital e casca nova (SPEC-004, `tests/e2e/journey-08-topic-map.spec.ts`): navegação para `/topics` com os 38 assuntos; usuário sem respostas (aviso, "Sem respostas") e com respostas (percentual e urgência seguindo o domínio); filtros na URL, inclusive sem JavaScript; estado vazio com "Limpar filtros"; matriz de incidência e detalhe do assunto, com a retenção média quando há cartão revisado (SPEC-023) (`/topics/pdpj_stack`, `/topics/seg_infra`) e o 404 em português; teclado; axe sem violações sérias nos dois temas; celular (sem rolagem lateral, alvos de 44 px); barra lateral a partir de 1024 px; login redesenhado. Usa o objeto de página `tests/e2e/pages/TopicMapPage.ts` e respostas criadas por `tests/e2e/data/answers.ts`.
9. Configurações e pesos dos concursos (SPEC-005, `tests/e2e/journey-09-settings.spec.ts`, com usuário descartável): tabela de pesos padrão, total ao vivo, erro de soma, "Ajustar os demais e salvar", efeito na prioridade do mapa e do detalhe, restaurar padrão com confirmação, concurso-alvo e edital publicado, aviso de pesos fechado que volta só se os pesos mudarem, alternador de tema só em Aparência, teclado, axe nos dois temas e celular de 360 px. Com a SPEC-019: data da prova salva, limpa e apagada ao trocar o concurso (com e sem JavaScript), erros no campo e aviso depois da prova (data gravada no passado pela fábrica).
10. Banco de questões (SPEC-006 com a Emenda 2, `tests/e2e/journey-10-question-bank.spec.ts`, a escrever com as telas): banco vazio e com questões, cobertura e lacunas, detalhe da prova, exportação; lançar resultado externo a partir do detalhe do assunto e ver volume e domínio mudarem; teclado, axe nos dois temas, 360 px. A jornada 2 (`journey-02-practice.spec.ts`) ganha a faixa "Gabarito preliminar" na correção; o trecho "cartão criado em caso de erro" entra com a SPEC-023.
11. Revisão sem conexão (SPEC-021, `tests/e2e/journey-11-offline-review.spec.ts`, objeto de página `tests/e2e/pages/OfflineReviewPage.ts`, Chromium): manifesto, ícones e `/sw.js` sem sessão; service worker e retrato ao abrir `/review`; sem rede, casca `/review/offline` (também a partir de outra tela); três revisões offline enviadas uma vez ao reconectar; cartão avaliado em outro lugar ignorado com aviso; nada baixado; Cache Storage sem rotas pessoais; "Sair" e troca de conta; teclado, axe nos dois temas e 360 px. Emenda 1: com 2 revisões offline e `/api/review/sync` respondendo 503 por `page.route`, "Sair" abre a confirmação "2 revisões…"; "Cancelar" mantém a sessão e "2 revisões aguardando envio"; "Sair e apagar" leva ao login com IndexedDB e caches vazios e nenhuma linha nova em `review_logs`; com rede normal, "Sair" envia, não pergunta e as linhas existem; axe nos dois temas e 360 px com o diálogo aberto; "Sair" sem JavaScript. Emenda 2: offline com 2 pendentes, "Sair" mostra o aviso "Você está sem conexão…", sem "Algo deu errado", e "2 revisões aguardando envio" depois de reconectar; `page.route` abortando `/api/auth/logout` mostra o aviso e mantém os dados; com rede, "Sair" leva ao login com IndexedDB e caches vazios; axe e 360 px com o aviso. A **jornada 3 é a regressão** da revisão online (inclusive sem JavaScript) e deve continuar verde.
14. Catálogo (SPEC-008, `tests/e2e/journey-14-catalog.spec.ts`): navegação para `/catalog`, tribunais por ramo, filtros com e sem JavaScript, estado vazio, detalhe com links e cargos, 404, teclado, axe nos dois temas e 360 px. O tribunal sem edital (CA-16) é criado e apagado pelo próprio teste.

### Checklist manual da revisão no celular

O Playwright não instala o aplicativo nem testa o Safari do iOS. Conferir à mão antes do merge de mudanças em manifesto, ícones ou service worker, e anotar no PR:

| Passo | Android (Chrome) | iOS (Safari) |
|---|---|---|
| Instalar ("Instalar app" / "Adicionar à Tela de Início"); ícone e nome corretos | [ ] | [ ] |
| Abrir o instalado em `/review`, com rede, depois ligar o modo avião e reabrir | [ ] | [ ] |
| Revisar pelo menos 3 cartões sem rede; contador de pendentes visível | [ ] | [ ] |
| Reconectar; pendentes enviados e cartões fora da fila | [ ] | [ ] |
| "Sair" e, sem rede, confirmar que nada do retrato aparece | [ ] | [ ] |
| Modo avião → "Sair" → aviso "Você está sem conexão…" e nada apagado; voltar a rede → "Sair" → login (SPEC-021, Emenda 2) | [ ] | [ ] |

## Regras de escrita dos testes

- Nome do teste em inglês (ADR-007), descrevendo a regra: `"does not create a card for a sure right answer"`.
- Padrão Arrange–Act–Assert; uma regra por teste.
- Sem `sleep`/`waitForTimeout`; no Playwright, usar localizadores por papel e rótulo (`getByRole`, `getByLabel`).
- Dados de teste criados por fábricas (`tests/factories/`), nunca dependentes da ordem de execução.
- E2E começa com banco limpo (`supabase db reset`) e usuário de teste criado por script.
- Teste instável não é desligado em silêncio: corrige-se ou abre-se pendência no `CHANGELOG.md`.
