# SPEC-021 — Revisão no celular como PWA, com fila offline

**Status:** concluida · **Emenda 1 (§ 10):** aprovada em 2026-12-16 · **Emenda 2 (§ 11):** aprovada em 2026-12-17 · **Criada:** 2026-11-30 · **Atualizada:** 2026-12-17
**Módulo:** `src/app/manifest.ts`, `public/sw.js`, `src/app/(app)/review/offline`, `src/app/api/review`, `src/modules/review` (retrato, fila local, sincronização), `src/modules/questions` (`client.ts`), `src/modules/auth` (acesso às rotas e saída), `src/proxy.ts`, `next.config.ts` · **ADRs relacionados:** ADR-001, ADR-003, ADR-010, ADR-014, ADR-021, [ADR-024](../adr/ADR-024-pwa-com-offline-so-da-fila-de-revisao.md) (aceito), [ADR-027](../adr/ADR-027-casca-offline-e-trava-pela-base-na-fila-offline.md) (aceito; substitui em parte o ADR-024)

> **Emenda 1 (aprovada em 2026-12-16, § 10):** "Sair" com revisões não enviadas tenta enviá-las e, se sobrar alguma, pede confirmação antes de apagar. Prevalece sobre o CA-16 e a § 7 no que disserem o contrário.
>
> **Emenda 2 (aprovada em 2026-12-17, § 11):** sem conexão com o servidor, "Sair" não apaga nada e avisa "Conecte-se à internet para sair"; os dados do aparelho só são apagados depois de o servidor confirmar o fim da sessão. Prevalece sobre o CA-16, o CA-26 e a § 10.3 na ordem "apagar, depois encerrar".
>
> **Revisão de 2026-12-15.** A versão aprovada em 2026-11-30 foi escrita antes do módulo 3. Esta revisão a ajusta ao que a SPEC-023 entregou (PR #20): reaproveita `apply_review_events` sem migração, reproduz no cliente a regra real da fila pelo domínio, separa a casca offline da `/review` com dado pessoal e corrige rotas, proxy e cabeçalhos. Contrato e escopo mudaram (ADR-027, rotas, estados da sincronização, `questions/client.ts`), por isso a spec volta a `rascunho` para nova aprovação. Mudanças na § 9 e divergências na § 8.

## 1. Objetivo
Instalar o Gabarita na tela inicial do celular e revisar a fila de cartões sem conexão, com as revisões registradas no aparelho e sincronizadas ao voltar a rede, sem duplicar e sem gravar uma revisão calculada sobre um cartão que mudou em outra aba ou aparelho.

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Fila do dia: vencimento por dia de Brasília para revisão e por instante para aprendizado, limite de novos por dia contado pelos logs do dia com `state = 0`, ordem, aprender adiante [20 min], suspensão derivada (questão desatualizada ou anulada) | doc 04 § Revisão (FSRS) e § Sessão diária; SPEC-023 Q2, Q5, Q6, CA-9 a CA-14; `review/domain/queue.ts` | Offline, a fila é a mesma `buildReviewQueue`, aplicada aos cartões do retrato depois de reaplicar as revisões pendentes (`replayPendingReviews`). Nenhuma regra é copiada para o cliente nem para o `sw.js`. |
| Agendamento com `ts-fsrs`, retenção do usuário, *fuzz* com semente pelo id do cartão e `reps`, passos curtos | doc 04 § Revisão (FSRS); ADR-003; SPEC-023 § 5.2; `review/domain/scheduling.ts` (`scheduleReview(cardId, …)`) | O cliente calcula o próximo estado só para a tela, com `now = reviewedAt`. O servidor recalcula a partir do estado gravado com o mesmo `now = reviewedAt`; com a mesma base e as mesmas configurações, o resultado é idêntico ao da tela. |
| Escrita atômica e idempotente de várias revisões | ADR-021; SPEC-023 § 5.3; migração `20261214000000_review_queue.sql` | Reaproveita `apply_review_events(p_events jsonb)`: idempotência pelo `id` do evento (`review_logs.id`), trava por `expected_last_review` em milissegundos, eventos do mesmo cartão encadeados na ordem enviada, retorno `{event_id, status}`. **Sem migração nova.** |
| Conflito entre aparelhos | ADR-024 item 6; ADR-027 item 2 (aceito) | Trava pela base (Q5 b, ADR-027). |
| Offline só da fila; dados em IndexedDB; servidor como autoridade; sair apaga os dados do aparelho | ADR-024 itens 1, 3, 4, 5 e 7 | Valem. A casca guardada é `/review/offline`, não `/review` (ADR-027 item 1, Q6). |
| RLS como única autorização; referência só leitura | ADR-014 (substituiu o ADR-005) | `cards` (`owner_cards`) e `review_logs` (`owner_review_logs`, pelo cartão) recortam leitura e escrita. As rotas usam o cliente de servidor com a sessão do cookie. |
| Só a URL e a chave publicável no navegador | doc 06 § Segurança | A fila offline não usa cliente do Supabase no navegador: lê e escreve pelas rotas de servidor. |
| Teto pela data da prova | SPEC-019 (aprovada, não implementada); SPEC-023 § 5.2 (encaixe) | **Fora desta entrega.** Como o retrato o receberá: § 5.5. |
| Mobile-first, AA, ícones da marca | doc 06 § Interface; doc 05; `public/brand/` | Ícones novos entram em `design/` e `public/brand/` antes do código (§ 5.4). |

## 3. Escopo
**Dentro:**
- **Manifesto** (`src/app/manifest.ts`, servido em `/manifest.webmanifest`): `name` e `short_name` "Gabarita", `start_url` `/review`, `scope` `/`, `display` `standalone`, `lang` `pt-BR`, `theme_color` e `background_color` dos tokens (§ 5.4), ícones 192, 512 e 512 *maskable*. Metadados `appleWebApp` e `viewport.themeColor` (claro e escuro) no `src/app/layout.tsx`.
- **Service worker à mão** (`public/sw.js`), conforme ADR-024 com o item 1 do ADR-027: guarda só `/review/offline` e os arquivos de `/_next/static/` que ela referencia; navegação sem rede redireciona para `/review/offline`. Registro só no build de produção (o E2E roda `build` + `start`), a partir de `/review` e de `/review/offline`.
- **Casca offline** `/review/offline` (grupo `(app)`): HTML sem dado pessoal; a fila vem do IndexedDB.
- **Retrato** `GET /api/review/snapshot`: cartões escolhidos por `selectSnapshotCards` (limite [100], até o fim de amanhã), com o conteúdo de frente e verso, a última resposta, as configurações de revisão e os logs de novos de hoje. Baixado ao abrir `/review` com rede e de novo quando a página fica oculta.
- **Revisão offline** com o mesmo `ReviewView` da SPEC-023: "Mostrar resposta" vira botão, a nota grava um evento pendente, a fila é recalculada pelo domínio, e a tela mostra "N revisões aguardando envio".
- **Sincronização** `POST /api/review/sync`: idempotente, eventos do mesmo cartão em ordem de `reviewedAt`, conflito pela regra da Q5, resultado por evento; disparada ao abrir `/review` ou `/review/offline` com rede, no evento `online` e pelo botão "Enviar agora".
- **Acesso:** `/sw.js` e `/manifest.webmanifest` fora do `matcher` do `proxy.ts`; `decideAccess` com a decisão `unauthorized` (401) para `/api/*` sem sessão, fora de `OPEN_ROUTES`.
- **Cabeçalhos** de `/sw.js` no `next.config.ts`, além dos `SECURITY_HEADERS` globais.
- **Limpeza:** "Sair" apaga o IndexedDB e os caches `gabarita-*` antes de encerrar a sessão; retrato e pendentes de outro `userId` são apagados ao abrir. Com revisões não enviadas, vale a Emenda 1 (§ 10).
- **`src/modules/questions/client.ts`** com as peças da questão seguras para o navegador (ADR-027 item 3, Q7).

**Fora:**
- Offline de qualquer outra tela (prática, mapa, discursivas, configurações).
- Notificações *push* e Background Sync (sem suporte no Safari).
- Criar, editar ou suspender cartão offline.
- Funcionar sem nunca ter aberto `/review` com rede no aparelho.
- Teto pela data da prova (SPEC-019; encaixe na § 5.5).
- Fontes da marca garantidas offline: se não estiverem no cache, vale a fonte de reserva do sistema (§ 7).

## 4. Critérios de aceite
Instante de referência: **`now` = 2026-12-15 12h00 UTC (09h00 em Brasília)**. Hoje em Brasília vai de 2026-12-15 03h00 UTC a 2026-12-16 02h59:59 UTC; amanhã termina em 2026-12-17 02h59:59 UTC.

### 4.1 Instalação e acesso
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | Sem sessão, `GET /manifest.webmanifest` responde 200 com `name`, `short_name`, `start_url = "/review"`, `scope = "/"`, `display = "standalone"`, `lang = "pt-BR"`, `theme_color = "#22309a"`, `background_color = "#fcfcfa"` e os três ícones (192, 512 e 512 com `purpose: "maskable"`), cada um respondendo 200 com o tamanho declarado. Sem sessão, `GET /sw.js` responde 200 com `Content-Type` JavaScript, `Cache-Control: no-cache`, `Content-Security-Policy: default-src 'self'; script-src 'self'` e os `SECURITY_HEADERS` globais. O padrão do `matcher` do `proxy.ts` não casa com `/sw.js` nem com `/manifest.webmanifest` e continua casando com `/review` e `/api/review/sync`. | E2E · unitário (`matcher`) |
| CA-2 | Sem sessão, `GET /api/review/snapshot` e `POST /api/review/sync` respondem 401 com `{"error":"unauthenticated"}` (nunca redirecionam para `/login`). `decideAccess` devolve `unauthorized` para `/api/review/sync` sem sessão, `continue` com sessão, e continua devolvendo `continue` para `/api/keepalive` sem sessão e o redirecionamento para `/login?next=…` nas páginas. | unitário (`decideAccess`) · integração (rotas) |
| CA-3 | `POST /api/review/sync` com sessão e `Origin` de outro site → 403 sem escrita; sem `Content-Type: application/json` → 415 sem escrita. As duas rotas respondem com `Cache-Control: no-store`. | integração |

### 4.2 Retrato e fila local (domínio)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-4 | `selectSnapshotCards` (limite 100, `newCardsPerDay = 20`, 5 novos já introduzidos hoje): entram todos os cartões em aprendizado ou reaprendizado revisáveis (qualquer `due`); revisões (`state = 2`) com dia de `due` em Brasília até amanhã: `due` = 2026-12-17 02h59:59 UTC entra, 2026-12-17 03h00 UTC não; novos por `createdAt` até (20 − 5) + 20 = 35. Cartão `suspended`, de questão desatualizada ou anulada não entra. Ordem: aprendizado (`due`), revisões (`due`), novos (`createdAt`), desempate por `id`; corta em 100 nessa ordem. Mesma entrada, mesma saída. | unitário |
| CA-5 | `replayPendingReviews` aplica os pendentes aos cartões do retrato em ordem de `reviewedAt`, com `scheduleReview(cardId, estado, nota, reviewedAt, configurações)`: o estado resultante de cada cartão é igual ao de chamar `scheduleReview` em sequência; os logs locais trazem o estado anterior (`state = 0` no primeiro "Errei" de um novo). Pendente de cartão fora do retrato é listado em `ignored` e não muda nada. | unitário (com `ts-fsrs`) |
| CA-6 | Fila offline = `buildReviewQueue` sobre os cartões reaplicados, com `newIntroducedToday = countNewIntroducedToday(logs de hoje do retrato ∪ logs locais, now)`: (a) dado um cartão novo avaliado "Errei" às 09h00 offline, ele volta como aprendizado às 09h01 e, sem mais nada na fila, aparece pelo aprender adiante; (b) com 20 logs de novos do retrato às 2026-12-15 02h50 UTC (14/12 às 23h50) e `now` às 09h00 de 15/12, o limite de novos de hoje volta a ser 20; (c) com 15 logs no retrato e 5 novos avaliados offline hoje, nenhum novo é oferecido. | unitário |
| CA-7 | Fila local de pendentes (`offline-queue.ts`, puro): acrescentar, listar em ordem de `reviewedAt`, remover por `id` os que voltaram com status final, manter os que voltaram sem resposta (falha de rede ou 401), descartar os de outro `userId`. O evento leva `expectedLastReview` = `lastReview` do cartão antes da nota (do retrato ou do pendente anterior do mesmo cartão). | unitário |

### 4.3 Sincronização
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-8 | `reconcileReviewEvents(eventos, cartões gravados, ids já gravados, now, configurações)` (regra da Q5, recomendação (b)): ordena os eventos de cada cartão por `reviewedAt`, mesmo chegando fora de ordem; `id` já gravado → `already_applied`; cartão ausente (inexistente ou de outro usuário) → `not_found`; cartão não revisável (`isCardReviewable` falso) → `removed`; `reviewedAt` mais de 5 minutos depois de `now` ou não posterior a `expectedLastReview` → `rejected`; `expectedLastReview` diferente do `lastReview` da cadeia (em milissegundos) → `stale`, e os eventos seguintes do mesmo cartão também; os demais vão para `toApply` com o estado de `scheduleReview(…, reviewedAt, …)` encadeado e `expectedLastReview` da cadeia. Exemplo: cartão gravado com `lastReview` 10h00 (avaliado no computador); evento offline das 09h30 e outro das 10h30, ambos com base 08h00 → os dois `stale`. | unitário (com `ts-fsrs`) |
| CA-9 | Dado 3 cartões avaliados offline, ao reconectar a fila envia os eventos; `review_logs` ganha 3 linhas com os mesmos `id` e `cards` fica com o estado calculado no servidor, igual ao calculado na tela (mesmas configurações); a resposta lista os 3 como `applied`, o contador some e `/review` mostra a fila já sem eles. | E2E · integração |
| CA-10 | Reenviar o mesmo lote não cria linhas nem muda `cards`; a resposta lista os 3 como `already_applied`. Uma corrida entre a leitura e a escrita (outra aba avalia o cartão nesse meio) volta `stale` pela trava da função, sem escrita. | integração (o pgTAP de `apply_review_events` já existe: `review.test.sql`, SPEC-023 CA-20, CA-21, CA-23) |
| CA-11 | Validação (Zod, `reviewSyncSchema`): de 1 a 200 eventos, `id` e `cardId` uuid, `id` sem repetição no lote, `rating` inteiro de 1 a 4, `reviewedAt` ISO com fuso, `expectedLastReview` ISO com fuso ou `null`, sem campo extra; inválido → 400 com `{"error":"invalid"}` e nada gravado. Com mais de 200 pendentes, o cliente envia em lotes de 200, em ordem de `reviewedAt`. Sem sessão → 401: os eventos ficam pendentes e a tela mostra "Entre de novo para enviar as revisões." Falha de leitura ou escrita → 503 e os eventos ficam pendentes. | unitário · integração |
| CA-12 | Avisos do resultado, em `role="status"`, com os eventos de status final retirados da fila: `stale` → "N revisões ignoradas: o cartão foi avaliado em outra aba ou aparelho."; `removed` → "N revisões ignoradas: o cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada."; `rejected` → "N revisões ignoradas: o relógio do aparelho estava adiantado."; `not_found` → "N revisões ignoradas: cartão não encontrado."; `applied` e `already_applied` saem sem aviso. Singular para 1 ("1 revisão ignorada: …"). | componente |

### 4.4 Navegador (service worker, casca, limpeza)
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-13 | Com sessão, abrir `/review` registra o service worker (escopo `/`), guarda no cache `gabarita-offline-*` o documento `/review/offline` e os arquivos de `/_next/static/` que ele referencia, e grava o retrato no IndexedDB com o `userId`. | E2E (Chromium) |
| CA-14 | Sem rede (`context.setOffline(true)`): recarregar `/review` ou `/review?card=<id>&reveal=1` leva a `/review/offline`, que mostra o aviso "Sem conexão: revisando o que foi baixado às <hora>." e o primeiro cartão da fila local, o mesmo que a `/review` online mostraria para os mesmos dados; abrir `/topics` sem rede leva a `/review/offline` com "Sem conexão: só a revisão funciona offline." | E2E (Chromium) |
| CA-15 | Na casca offline, "Mostrar resposta" é um botão que mostra o verso sem rede, com os intervalos de `previewIntervals` no instante do clique; avaliar 3 cartões grava 3 eventos pendentes (`id` uuid, `cardId`, `rating`, `reviewedAt`, `expectedLastReview`) e mostra "3 revisões aguardando envio" com "Enviar agora". Sem nada no retrato: "Nada foi baixado para revisar sem conexão. Abra a Revisão com internet." Retrato todo revisado: "Você revisou tudo o que foi baixado." | E2E (Chromium) · componente |
| CA-16 | Quando "Sair" segue adiante (sem revisões não enviadas ou depois da confirmação da Emenda 1, CA-20 a CA-27), encerra a sessão no servidor (`POST /api/auth/logout`) e só depois da resposta 204 ou 401 apaga o banco IndexedDB `gabarita` e os caches `gabarita-*` (Emenda 2, CA-31 a CA-36; sem resposta, nada é apagado); entrar com outro usuário e abrir `/review` não mostra nada do anterior (retrato de outro `userId` é apagado) e, se havia pendentes do anterior, mostra "N revisões de outra conta foram descartadas." "Cancelar" na confirmação não apaga nada. *(Redação das Emendas 1 e 2; a entregue apagava sem tentar enviar nem perguntar, e a da Emenda 1 apagava antes de encerrar a sessão.)* | E2E · unitário |
| CA-17 | O Cache Storage só contém `/review/offline` e arquivos de `/_next/static/`: depois de navegar por `/review`, `/review?card=<id>&reveal=1`, `/topics`, `/questions` e `/settings` e de sincronizar, não há entrada dessas rotas nem de `/api/*`; o HTML guardado de `/review/offline` não contém o enunciado de nenhum cartão do retrato nem o e-mail do usuário. | E2E (Chromium) |
| CA-18 | Casca offline acessível: um único `h1` "Revisão"; operável por teclado (Tab até "Mostrar resposta", Enter, foco no título do verso, Tab até a nota, Enter); axe sem violações sérias nos dois temas; 360 px sem rolagem lateral; avisos com texto, não só cor. | E2E |
| CA-19 | A `/review` online da SPEC-023 não muda: a jornada 3 continua verde, inclusive sem JavaScript (link GET de "Mostrar resposta", formulário por nota, `?rated=1`). | E2E (jornada 3) · componente |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/review/domain/offline.ts` (+ teste) | Criar | `selectSnapshotCards`, `replayPendingReviews`, `reconcileReviewEvents` sobre `buildReviewQueue`, `isCardReviewable`, `countNewIntroducedToday` e `scheduleReview` (CA-4 a CA-6, CA-8) |
| domain | `src/modules/review/domain/offline-queue.ts` (+ teste) | Criar | Operações puras sobre a lista de pendentes (CA-7) |
| domain | `src/modules/review/domain/index.ts` | Alterar | Reexporta o que é novo |
| data | `src/modules/review/data/review-repository.ts` (+ `.int.test.ts`) | Alterar | `readCards(client, userId, ids)`, `readExistingReviewLogIds(client, ids)`, `readCardContents(client, userId, ids)` e `readLastAnswers(client, userId, questionIds)` em lote (sem N+1); `applyReviewEvents` sem mudança |
| actions | `src/modules/review/actions/review-sync-schema.ts` (+ teste), `offline-snapshot-schema.ts` (+ teste) | Criar | Zod do lote e do retrato (o cliente também valida o retrato lido da rede e do IndexedDB) |
| actions | `src/modules/review/actions/get-offline-snapshot.ts` (+ `.int.test.ts`) | Criar | Leitor sem `'use server'`: cartões, logs de hoje, configurações → `selectSnapshotCards` → conteúdo em lote |
| actions | `src/modules/review/actions/sync-review-events.ts` (+ `.int.test.ts`) | Criar | Sem `'use server'` (chamado pelo Route Handler): valida, lê, reconcilia, grava por `applyReviewEvents`, junta os status; `revalidatePath('/topics', 'layout')` quando houver `applied` |
| actions | `src/modules/review/actions/review-screen.ts` (+ teste) | Criar | Montagem pura de `ReviewFront`, `ReviewBack` e `RatingPanel` hoje dentro de `get-review.ts`, usada por `getReview` e pela casca offline (sem `data/` além de tipos) |
| actions | `src/modules/review/actions/get-review.ts` | Alterar | Passa a usar `review-screen.ts`; comportamento igual |
| components | `OfflineReview.tsx`, `OfflineSync.tsx`, `PendingSyncNotice.tsx`, `OfflineNotice.tsx` (+ testes); `offline-store.ts` (IndexedDB), `sync-client.ts` (`fetch` das rotas) | Criar | Casca offline; registro do SW, download do retrato e envio dos pendentes em `/review`; avisos |
| components | `offline-review-model.ts`, `use-pending-sync.ts`, `service-worker.ts`, `sync-messages.ts` | Criar | Montagem da tela offline; envio dos pendentes (hook usado por `OfflineSync` e `OfflineReview`); registro e renovação da casca; textos dos avisos |
| shared | `src/shared/utils/offline-storage.ts` (+ teste) | Criar | Nome do banco `gabarita` e prefixo `gabarita-` dos caches; `clearOfflineData` e `watchOfflineClearing` (usados por `auth` e `review`) |
| app | `src/app/theme-colors.ts` | Criar | Cores de `design/tokens.json` para o manifesto e o `theme-color` |
| app | `src/app/api/http.ts` (criado como `src/app/api/review/http.ts`; movido pela Emenda 2) | Criar | Respostas com `no-store`, sessão, conferência de origem e de tipo das rotas de API |
| design | `design/gabarita-app-icon-maskable.svg` | Criar | Fonte do ícone *maskable* (sem cantos arredondados) |
| testes | `tests/factories/fake-idb.ts`, `tests/factories/offline-snapshot.ts`, `tests/config/service-worker.test.ts`, `tests/e2e/pages/OfflineReviewPage.ts`, `tests/e2e/support/offline.ts` | Criar | IndexedDB em memória, retrato fictício, `sw.js` executado em sandbox e apoio da jornada 11 |
| components | `ReviewCard.tsx`, `ReviewView.tsx` (+ testes) | Alterar | "Mostrar resposta" como *slot* (link GET online, botão offline); importação de `@/modules/questions/client` |
| módulo | `src/modules/review/index.ts` | Alterar | Exporta `getOfflineSnapshot`, `syncReviewEvents`, `OfflineReview`, `OfflineSync` |
| questions | `src/modules/questions/client.ts` | Criar | `QuestionSheet`, `QuestionChoices`, `CommentaryMarkdown`, `spokenAnswer`, `originLabel` (ADR-027 item 3) e `PRACTICE_ROUTE` (o estado vazio da fila, que roda no navegador, o usava pelo `index.ts`) |
| shared | `src/shared/utils/idb.ts` | Criar | Embrulho mínimo de IndexedDB, sem dependência |
| app | `src/app/manifest.ts`; `src/app/layout.tsx` (`viewport.themeColor`, `metadata.appleWebApp`) | Criar/Alterar | Manifesto e metadados |
| app | `src/app/(app)/review/offline/page.tsx`; `src/app/(app)/review/page.tsx` (monta `OfflineSync`) | Criar/Alterar | Casca; registro e retrato a partir da `/review` |
| app | `src/app/api/review/snapshot/route.ts`, `src/app/api/review/sync/route.ts` (+ `route.test.ts`) | Criar | Route Handlers finos: sessão (401), origem e tipo (403, 415), `no-store` |
| app | `public/sw.js`; `next.config.ts` (cabeçalhos de `/sw.js`) | Criar/Alterar | ADR-024 com ADR-027 item 1 |
| proxy | `src/proxy.ts` (`matcher`, resposta 401), `src/modules/auth/domain/decide-access.ts` (+ teste) | Alterar | CA-1, CA-2 |
| auth | `src/modules/auth/components/LogoutButton.tsx` | Alterar | Componente de cliente: apaga IndexedDB e caches e só então envia o formulário de `logout` (CA-16); sem JavaScript, envia direto (não há dado offline sem JavaScript) |
| lint | `eslint.config.mjs`, `tests/lint/layers.test.ts` | Alterar | `@/modules/<módulo>/client` permitido entre módulos; `client.ts` sem `data/`, `@/shared/supabase` nem leitores |
| design | `design/` e `public/brand/gabarita-app-icon-192.png`, `gabarita-app-icon-maskable-512.png` | Criar | Ícones (§ 5.4) |
| banco | — | — | Nenhuma mudança (§ 5.3) |
| testes | `tests/e2e/journey-11-offline-review.spec.ts`; `tests/e2e/pages/ReviewPage.ts` (já existe, da SPEC-023) | Criar/Alterar | CA-1, CA-9, CA-13 a CA-18 |

### 5.2 Contratos
```ts
// review/domain/offline.ts
export const SNAPSHOT_CARD_LIMIT = 100;
export const FUTURE_TOLERANCE_MINUTES = 5;

export type PendingReview = {
  id: string; cardId: string; rating: Rating; reviewedAt: Date;
  /** lastReview of the card the rating was computed on; null when never reviewed. */
  expectedLastReview: Date | null;
};

/** Cards a device needs to review until the end of tomorrow (America/Sao_Paulo), in queue order. */
export function selectSnapshotCards(input: {
  cards: ReadonlyArray<StoredCard>; newIntroducedToday: number; newCardsPerDay: number;
  now: Date; limit?: number;
}): ReadonlyArray<StoredCard>;

export type ReplayResult = {
  cards: ReadonlyArray<StoredCard>;
  localLogs: ReadonlyArray<{ state: FsrsState; reviewedAt: Date }>;
  ignored: ReadonlyArray<string>;
};
/** Display-only state: applies pending reviews in reviewedAt order with scheduleReview. */
export function replayPendingReviews(
  cards: ReadonlyArray<StoredCard>, pending: ReadonlyArray<PendingReview>, settings: FsrsSettings,
): ReplayResult;

export type SyncStatus = 'applied' | 'already_applied' | 'stale' | 'not_found' | 'removed' | 'rejected';
export type SyncPlan = {
  /** Events decided without writing. */
  outcomes: ReadonlyArray<{ id: string; status: Exclude<SyncStatus, 'applied'> }>;
  /** Chained per card; the database lock still decides applied, already_applied, stale or not_found. */
  toApply: ReadonlyArray<{ id: string; cardId: string; expectedLastReview: Date | null; scheduled: ScheduledReview }>;
};
export function reconcileReviewEvents(
  events: ReadonlyArray<PendingReview>,
  cards: ReadonlyMap<string, StoredCard>,
  existingLogIds: ReadonlySet<string>,
  now: Date,
  settings: FsrsSettings,
): SyncPlan;

// review/domain/offline-queue.ts
export function addPending(queue: ReadonlyArray<PendingReview>, event: PendingReview): ReadonlyArray<PendingReview>;
export function settle(
  queue: ReadonlyArray<PendingReview>, results: ReadonlyArray<{ id: string; status: SyncStatus }>,
): { queue: ReadonlyArray<PendingReview>; ignored: Readonly<Record<'stale' | 'not_found' | 'removed' | 'rejected', number>> };

// review/actions/review-sync-schema.ts
const isoInstant = z.iso.datetime({ offset: true });
export const reviewSyncSchema = z.strictObject({
  events: z.array(z.strictObject({
    id: z.uuid(),
    cardId: z.uuid(),
    rating: z.number().int().min(1).max(4),
    reviewedAt: isoInstant,
    expectedLastReview: isoInstant.nullable(),
  })).min(1).max(200)
    .refine((events) => new Set(events.map((event) => event.id)).size === events.length),
});
export type SyncResponse = { results: ReadonlyArray<{ id: string; status: SyncStatus }> };

// review/actions/offline-snapshot-schema.ts
export const OFFLINE_SNAPSHOT_VERSION = 1;
export type OfflineSnapshot = {
  version: typeof OFFLINE_SNAPSHOT_VERSION;
  userId: string;
  generatedAt: string;                       // ISO
  settings: ReviewSettings;                  // desiredRetention, newCardsPerDay (SPEC-019 adds the cap here)
  todayNewLogs: ReadonlyArray<{ reviewedAt: string }>;
  cards: ReadonlyArray<{
    card: SerializedStoredCard;              // StoredCard with ISO dates
    front: ReviewFront;
    back: ReviewBack;                         // includes lastAnswer for question cards
  }>;
};
export const offlineSnapshotSchema: z.ZodType<OfflineSnapshot>;

// review/actions/get-offline-snapshot.ts (no 'use server')
export function getOfflineSnapshot(client: DbClient, userId: string, now: Date): Promise<LoadResult<OfflineSnapshot>>;

// review/actions/sync-review-events.ts (no 'use server')
export type SyncFailure = 'invalid' | 'unavailable';
export function syncReviewEvents(
  client: DbClient, userId: string, body: unknown, now: Date,
): Promise<{ ok: true; value: SyncResponse } | { ok: false; error: SyncFailure }>;

// auth/domain/decide-access.ts
export type AccessDecision =
  | { type: 'continue' } | { type: 'redirect'; destination: string } | { type: 'unauthorized' };
```

**Acréscimos da implementação (2026-12-16):**

```ts
// review/domain/offline.ts
export function buildOfflineReviewQueue(input: {
  cards; pending; todayNewLogs: ReadonlyArray<{ reviewedAt: Date }>; settings: ReviewSettings; now: Date;
}): ReplayResult & { queue: ReviewQueue };
export function sortPending(pending): ReadonlyArray<PendingReview>;
/** Carries the server's answers into the downloaded cards, so a sent review does not come back. */
export function settleSnapshot(cards, events, results, settings): {
  cards: ReadonlyArray<StoredCard>; newLogs: ReadonlyArray<{ reviewedAt: Date }>;
};

// review/domain/offline-queue.ts
export const SYNC_BATCH_SIZE = 200;
export function pendingReviewFor(card, event: { id; rating; reviewedAt }): PendingReview;
export function pendingForUser(stored: StoredPendingQueue | null, userId): { events; discarded: number };
export function syncBatches(queue, size?): ReadonlyArray<ReadonlyArray<PendingReview>>;

// review/actions/review-screen.ts (pure: runs on the server and in the browser)
export function toReviewFront(content): ReviewFront;
export function toReviewBack(content, lastAnswer): ReviewBack;
export function toRatingPanel(card, now, settings, eventId): RatingPanel;

// review/actions/offline-snapshot-schema.ts and review-sync-schema.ts
export function serializeStoredCard(card: StoredCard): SerializedStoredCard;
export function deserializeStoredCard(card: SerializedStoredCard): StoredCard;
export function toSyncRequest(events: ReadonlyArray<PendingReview>): ReviewSyncRequest;
export function toPendingReviews(request: ReviewSyncRequest): PendingReview[];

// shared/utils/idb.ts
openDb(options): Promise<KeyValueDb>; // get, put, update, updateMany, delete, close
deleteDb(name, factory?): Promise<void>;

// shared/utils/offline-storage.ts
export function clearOfflineData(env?): Promise<void>;
export function watchOfflineClearing(): () => boolean; // cleared in this tab or another since the call
```

- **`index.ts` de `review`:** além das funções de servidor, exporta `OfflineReview` e `OfflineSync` e os tipos `OfflineSnapshot`, `SyncResponse`, `SyncFailure` e `SyncResult`.
- **Retrato:** `generatedAt`, `card` e `todayNewLogs` trafegam em ISO; `origin.reviewedAt` e `lastAnswer.answeredAt`, dentro de `front` e `back`, viajam em ISO e o esquema os converte para `Date` (também aceita `Date`, como voltam do IndexedDB).
- **Rotas:** o corpo de erro é `{"error": …}` com `unauthenticated` (401), `forbidden` (403), `unsupported_media_type` (415), `invalid` (400) ou `unavailable` (503). O `POST` **sem** `Origin` também recebe 403; o host comparado é `x-forwarded-host`, na falta dele `host`, na falta dele o da URL. O 401 do `proxy.ts` vale para todo `/api` sem sessão fora de `OPEN_ROUTES`, não só `/api/review/*`; com o Supabase Auth fora, é 503 (§ 11.6).
- **Depois de enviar:** `settlePending` tira da fila os eventos respondidos e, na mesma transação (`updateMany`), leva as respostas ao retrato com `settleSnapshot`: o cartão aplicado avança; o recusado (`stale`, `removed`, `not_found`) sai até o próximo download; `rejected` não muda nada; cartão baixado depois do evento (base diferente) não é tocado. Sem isso, um cartão já enviado voltaria para a fila offline.
- **Fila guardada com evento ilegível:** só o evento inválido é deixado de fora; os demais são mantidos.
- **"Sair" e respostas a caminho:** `clearOfflineData` grava uma marca em `localStorage` (`gabarita.offline-cleared`) antes de apagar; retrato ou resultado de envio que chegue depois, nesta aba ou em outra, não é regravado.
- **Nota offline:** validada pelo mesmo esquema de 1 a 4 de `rateCardSchema`.

**Textos da interface além dos das CAs:**

| Situação | Texto |
|---|---|
| Casca carregando | "Carregando a revisão…" |
| Casca aberta com rede | "Você está conectado, revisando o que foi baixado às HHhMM." e o link "Voltar para a revisão online" |
| Envio manual sem rede ou com erro | "Não foi possível enviar agora. As revisões continuam guardadas neste aparelho." |
| Falha ao guardar a nota | "Não foi possível guardar a nota neste aparelho. Tente de novo." |
| Nota inválida | "Não foi possível registrar a nota. Recarregue a página." |
| Uma revisão de outra conta | "1 revisão de outra conta foi descartada." |

**Cores:** no tema claro, `viewport.themeColor` usa o token `ink` (o mesmo do manifesto); no escuro, o `paper` escuro.

**Fluxo de `syncReviewEvents`:** `reviewSyncSchema` → `readCards(ids)`, `readFsrsSettings`, `readExistingReviewLogIds(ids)` → `reconcileReviewEvents(…, now)` → `applyReviewEvents(toApply)` numa chamada (se houver) → junta `outcomes` e o retorno da função na ordem do pedido. O servidor usa as configurações **atuais** do usuário (autoridade); se mudaram desde o retrato, só a tela pode ter mostrado outro intervalo.

**Fluxo do cliente (`OfflineSync` em `/review`, com rede):** registra `/sw.js` (`updateViaCache: 'none'`, só em produção) → se o retrato guardado for de outro `userId`, apaga retrato e pendentes (aviso CA-16) → envia os pendentes (lotes de 200) → se algum foi aplicado, `router.refresh()` → baixa o retrato e o grava → pede ao SW que renove a casca. Repete envio e retrato em `visibilitychange` para `hidden`. **`OfflineReview` em `/review/offline`:** lê retrato e pendentes → `replayPendingReviews` → `buildReviewQueue` → monta o `Review` com `review-screen.ts` (eventId por `crypto.randomUUID()` no navegador; a aleatoriedade fica fora do domínio) → `ReviewView` com o botão de "Mostrar resposta" e uma função local no lugar da Server Action (grava o pendente e devolve `idle`). Com rede, envia os pendentes ao abrir, no evento `online` e por "Enviar agora", e oferece "Voltar para a revisão online".

**Por que Route Handlers e não Server Action:** o identificador de uma Server Action muda a cada build; uma casca guardada de uma versão anterior chamaria uma ação inexistente depois da implantação. A URL de um Route Handler é estável.

### 5.3 Banco
**Nenhuma migração e nenhum pgTAP novos.** A SPEC-023 criou `apply_review_events(p_events jsonb) returns table (event_id uuid, status text)` (migração `20261214000000_review_queue.sql`), com a semântica que esta spec precisa: idempotência pelo `id` (`already_applied`, inclusive na corrida em que outra chamada grava o mesmo evento enquanto o `update` espera a trava), trava por `expected_last_review` em milissegundos (`stale`), `not_found` pela RLS, eventos encadeados na ordem enviada e tudo desfeito numa violação de `check`. O `supabase/tests/review.test.sql` já cobre cada um desses casos, inclusive "dois eventos encadeados do mesmo cartão". O doc 03 já registra o encadeamento para a sincronização offline. Os status `removed` e `rejected` são decididos na aplicação, antes da chamada. A leitura dos ids já gravados (`readExistingReviewLogIds`) usa a chave primária de `review_logs`.

### 5.4 Interface e marca
- **Ícones:** `public/brand/` tem só `gabarita-app-icon-512.png` e SVGs; o ícone tem cantos arredondados (`rx=14`) com fundo transparente fora deles, o que não serve como *maskable*. Faltam: PNG 192 × 192 e PNG 512 × 512 *maskable* com fundo `#22309A` sangrando até a borda e o símbolo dentro da zona segura (círculo central de 80%). Feitos em `design/` antes do código (doc 05).
- **Cores:** `theme_color` = token `ink` do tema claro (`#22309a`), `background_color` = token `paper` do tema claro (`#fcfcfa`). A barra do sistema no tema escuro sai de `viewport.themeColor` com `media: '(prefers-color-scheme: dark)'` e o `paper` escuro (Next 16 gera a `<meta name="theme-color">`).
- **`/review` online:** igual à da SPEC-023, mais `PendingSyncNotice` ("3 revisões aguardando envio" com "Enviar agora") quando houver pendentes e o resultado da sincronização em `role="status"`.
- **`/review/offline`:** mesmo `ReviewView`, com `OfflineNotice` ("Sem conexão: revisando o que foi baixado às 08h40." ou, vindo de outra rota, "Sem conexão: só a revisão funciona offline."), `PendingSyncNotice` e os estados da CA-15. As contagens do cabeçalho referem-se ao retrato; "N novos aguardam os próximos dias" e o próximo vencimento não aparecem offline (o retrato não tem a fila inteira).
- **Foco:** igual à SPEC-023 (título do verso ao mostrar; início do próximo cartão depois da nota).
- **Checklist manual (no PR):** instalar no Android (Chrome) e no iOS (Safari, "Adicionar à Tela de Início"); abrir instalado em modo avião; revisar; reconectar; conferir.

**`public/sw.js`** (poucas dezenas de linhas, sem regra de negócio):
- `fetch`, só `GET` da mesma origem: navegação (`request.mode === 'navigate'`) vai à rede; se a rede falhar, responde `Response.redirect('/review/offline')` (com `?from=other` fora de `/review`) e, para a própria `/review/offline`, o documento guardado. `/_next/static/*`: devolve do cache se estiver lá, senão rede, sem guardar. Todo o resto passa direto.
- Mensagem `refresh-offline-shell` (da página): busca `/review/offline` com os cookies; só aceita resposta `ok`, não redirecionada e HTML; extrai do HTML as URLs de `/_next/static/`; baixa tudo num cache novo `gabarita-offline-<carimbo>`, com a casca gravada por último, e só então apaga os anteriores. Um cache com a casca está completo: enquanto o novo não termina, vale o anterior.
- Mensagem `clear-offline-shell` (de `clearOfflineData`, no "Sair"): cancela a renovação da casca em andamento, apaga os caches `gabarita-offline-*` e responde `cleared` pela porta recebida. A página espera até 1 s pela resposta e apaga os caches `gabarita-*` de qualquer forma.
- **Cabeçalhos** (`next.config.ts`, fonte `/sw.js`): `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache`, `Content-Security-Policy: default-src 'self'; script-src 'self'`, além dos `SECURITY_HEADERS` de `/:path*`. `/manifest.webmanifest` sai com o tipo do Next e os cabeçalhos globais. As rotas `/api/review/*` definem `Cache-Control: no-store` na resposta.

### 5.5 Encaixe do teto pela data da prova (SPEC-019, depois)
A SPEC-023 § 5.2 fixou o encaixe: a SPEC-019 acrescenta o teto a `FsrsSettings` e passa o `due` por `capDueBeforeExam` dentro de `scheduleReview`. Para o offline isso basta: (1) o retrato leva em `settings` o mesmo objeto de configurações que o servidor usa, e a SPEC-019 acrescenta ali o campo do teto, subindo `OFFLINE_SNAPSHOT_VERSION` (retrato antigo é descartado e baixado de novo); (2) a prévia offline aplica o teto pelo mesmo `scheduleReview`; (3) na sincronização, o servidor aplica o teto atual, que vale mesmo se a data mudou depois do retrato; (4) `pullCardsBeforeExam` muda `due`, não `last_review`, então não torna `stale` um evento offline. Nenhum arquivo desta spec muda além do esquema do retrato.

### 5.6 Mudanças nos docs (aprovadas; docs 02, 04 e 07 aplicados em 2026-12-16)
- **Doc 02:** na tabela de camadas, "Uso no celular: PWA instalável; offline só da fila de revisão (ADR-024, ADR-027)"; § Segurança: "Sair da conta apaga os dados offline do aparelho"; rotas `/api/review/*` com 401 sem sessão.
- **Doc 03:** nada além do que já está (a função e o encadeamento já constam); citar a SPEC-021 como consumidora.
- **Doc 04, § Revisão (FSRS):** "Revisões feitas sem conexão valem como as demais e são enviadas ao reconectar. Se o cartão tiver sido avaliado em outra aba ou aparelho depois de baixado, ou tiver saído da revisão, a revisão offline é ignorada e o dono é avisado."
- **Doc 06:** § Estrutura de pastas com `public/sw.js`, `src/app/api/review/` e `client.ts`; § Regras de dependência: `@/modules/<módulo>/client` como segunda entrada pública (ADR-027); `components/` importa funções puras e tipos do domínio (D-7); regra "nada de cliente do Supabase no navegador; a fila offline usa as rotas de servidor".
- **Doc 07:** jornada 11 (`tests/e2e/journey-11-offline-review.spec.ts`) e o que fica no checklist manual (§ 6).
- **Doc 08:** retrato offline → offline snapshot; casca offline → offline shell; revisão pendente → pending review; sincronização → sync; revisão ignorada → ignored review (`stale`, `removed`, `rejected`, `not_found`); service worker; manifesto → manifest. "Evento de revisão" e "trava pela última revisão" já estão no glossário (SPEC-023).

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `selectSnapshotCards` (bordas de dia em Brasília, novos, suspensão, corte), `replayPendingReviews` e fila offline contra `ts-fsrs` com `now` fixo, `offline-queue`, `reconcileReviewEvents` (ordem, `already_applied`, `not_found`, `removed`, `rejected`, `stale` em cadeia), Zod do lote e do retrato, `decideAccess` (`unauthorized`), padrão do `matcher`, Route Handlers com cliente falso (401, 403, 415, 400) | CA-1, CA-2, CA-4 a CA-8, CA-11, CA-16 |
| Componente | `OfflineReview` (sem retrato, fila, revelar, avaliar, concluída), `PendingSyncNotice`, `OfflineNotice`, avisos do resultado, `ReviewCard` com os dois modos de "Mostrar resposta", `LogoutButton` | CA-12, CA-15, CA-19 |
| Integração | `getOfflineSnapshot` e `syncReviewEvents` contra o Supabase local (aplica, idempotente, corrida `stale`, alheio, removido, 401, 403, 415, 400, 503), leitores em lote | CA-2, CA-3, CA-9 a CA-11 |
| pgTAP | Nenhum novo: `review.test.sql` (SPEC-023) já cobre `apply_review_events` | CA-10 |
| E2E (Chromium) | **Jornada 11:** manifesto e ícones; `/sw.js` e cabeçalhos; SW ativo (`navigator.serviceWorker.ready`); retrato no IndexedDB; `context.setOffline(true)`, recarregar `/review`, revisar 3, ver pendentes; `/topics` offline; reconectar e conferir `review_logs` pelo banco; reenviar sem duplicar; Cache Storage sem rotas pessoais; sair limpa IndexedDB e caches; troca de usuário; teclado, axe nos dois temas, 360 px. **Jornada 3** sem regressão | CA-1, CA-9, CA-13 a CA-19 |
| Manual | Instalação real (Android e iOS), modo avião | — |

**O que o Playwright consegue sobre "instalar":** verifica os pré-requisitos (manifesto válido servido, ícones com os tamanhos, service worker ativo controlando a página, contexto seguro em `localhost`) e o comportamento offline no Chromium. Não verifica o aviso de instalação do navegador (`beforeinstallprompt` não é disparado de forma confiável em modo automatizado), a instalação de fato nem o Safari do iOS (o WebKit do Playwright não instala PWAs). Por isso o checklist manual.

## 7. Riscos e alternativas descartadas
- **Safari apaga armazenamento** de sites pouco usados: pendentes se perderiam; envio ao reconectar e ao abrir, contador visível.
- **Sessão expira offline:** os pendentes ficam até o novo login do mesmo usuário (CA-11, CA-16).
- **Retrato velho:** revisões sobre cartões avaliados em outro lugar depois do retrato viram `stale` (aviso); o retrato é refeito ao abrir e ao sair de `/review` com rede.
- **Limite de novos entre aparelhos:** novos introduzidos em outro aparelho depois do retrato não entram na conta offline; o limite de 20 pode ser passado naquele dia. Aceito: o limite é da fila, não uma trava de escrita (SPEC-023).
- **Relógio do aparelho:** `reviewedAt` vem do celular; adiantado além de 5 minutos é `rejected` (Q8); atrasado só desloca o agendamento.
- **Casca com retrato de outra conta:** o documento não tem dado pessoal, mas a casca mostra o retrato que estiver no aparelho, sem saber quem está com a sessão. Depois de "Sair" não sobra retrato. Se a sessão expirar sem "Sair" e outra pessoa usar o mesmo navegador, `/review/offline` mostra os cartões da conta anterior até essa pessoa abrir `/review` com rede, quando retrato e pendentes são apagados (CA-16). Envios feitos da casca nesse intervalo vão com a sessão nova e voltam `not_found` pela RLS.
- **"Sair" com pendentes:** na entrega de 2026-12-16, as revisões não enviadas eram apagadas sem aviso. Pela Emenda 1 (§ 10), "Sair" tenta enviá-las e só apaga o que sobrar depois de uma confirmação que diz quantas serão perdidas; "Cancelar" mantém sessão e dados. Risco que continua: quem confirma perde essas revisões de vez (não há lixeira), e o que for avaliado em outra aba enquanto a confirmação está aberta também se perde (§ 10.6).
- **Casca com dado pessoal:** o HTML de `/review/offline` não pode trazer cartão nem e-mail (CA-17); o tema do momento do download vai junto (aceito).
- **Fontes offline:** as fontes referenciadas só dentro dos CSS podem faltar no cache; vale a fonte de reserva. Ler os CSS no SW resolveria, ao custo de mais código.
- **Ciclo de importação** entre `questions` e `review` (SPEC-023 § 5.1): `questions/client.ts` não importa `review`, então não cria ciclo novo.
- **Versão do domínio diferente** entre a casca guardada e o servidor: o servidor recalcula; só a prévia da tela pode divergir.
- Descartadas (ver ADR-024 e ADR-027): Serwist, `next-pwa`, só `useOffline`, cliente do Supabase no navegador, cliente como autoridade, último a chegar vence, mesclagem completa, guardar o HTML de `/review`, `/review` só de cliente, rotas em `OPEN_ROUTES`, Server Action para sincronizar, migração própria `_review_sync.sql`.

## 8. Perguntas em aberto

> **Q1 a Q4 respondidas pelo dono em 2026-11-30** (vale a recomendação). A Q1 está cumprida: o módulo 3 foi entregue pela SPEC-023. **Q5 a Q9 são novas, da revisão de 2026-12-15.** Bloqueiam a nova aprovação: **Q5, Q6 e Q7**.
>
> **Q5 a Q9 respondidas pelo dono em 2026-12-15:** vale a recomendação em todas (Q5 b, Q6 a, Q7 a, Q8 a, Q9 a). ADR-027 aceito.

| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Esta spec depende do módulo 3. Quando? | (a) especificar o módulo 3 antes e implementar esta spec depois dele; (b) entregar agora só manifesto e ícones | **(a)**, respondida; o módulo 3 existe desde 2026-12-14 | Resolvida |
| Q2 | Tamanho do retrato? | 50, 100, 200 cartões | **100**, até o fim de amanhã, respondida | Resolvida |
| Q3 | `start_url` do app instalado? | `/` ou `/review` | **`/review`**, respondida | Resolvida |
| Q4 | Pendentes de outro usuário ao trocar de conta | (a) descartar com aviso; (b) guardar até o dono voltar | **(a)**, respondida | Resolvida |
| Q5 | Regra de conflito da revisão offline | (a) ADR-024 como está: recusa só se `reviewedAt ≤ last_review` gravado; o servidor monta a base pelo estado gravado; (b) trava pela base do retrato (`expected_last_review` vindo do cliente), a mesma da avaliação online (ADR-027 item 2) | **(b)**: com (a), um retrato da manhã faz o cartão avaliado no computador ao meio-dia ser avaliado de novo no ônibus à tarde; (b) recusa com aviso, usa a função como está e iguala o comportamento ao da outra aba (SPEC-023 CA-21). Custo: perde também a revisão offline posterior à do outro aparelho | **Sim** (muda o ADR-024) |
| Q6 | O que o service worker guarda como casca | (a) rota própria `/review/offline`, sem dado pessoal, com redirecionamento sem rede (ADR-027 item 1); (b) o HTML de `/review` (ADR-024 literal); (c) `/review` só de cliente, lendo do IndexedDB | **(a)**: (b) guarda cartão, gabarito e última resposta no Cache Storage e congela cartão já avaliado; (c) quebra o funcionamento sem JavaScript da SPEC-023 (CA-29) | **Sim** (muda o ADR-024) |
| Q7 | Como a casca offline usa os componentes de questão | (a) `src/modules/questions/client.ts`, segunda entrada pública só com peças seguras para o navegador (ADR-027 item 3); (b) duplicar a renderização da questão dentro de `review` | **(a)**: o `index.ts` de `questions` puxa `next/headers` e quebra o build num módulo de cliente; (b) duplica enunciado, alternativas e comentário sanitizado. Muda a regra "só pelo `index.ts`" do doc 06 e o ESLint | **Sim** (regra do doc 06) |
| Q8 | Evento offline de cartão que saiu da revisão (questão marcada desatualizada ou anulada depois do retrato) e evento com relógio adiantado | (a) descartar com aviso (`removed`, `rejected`); (b) gravar mesmo assim (com `reviewedAt` = hora do servidor no caso do relógio) | **(a)**: igual à avaliação online (SPEC-023 CA-22) e sem gravar estado diferente do mostrado | Não |
| Q9 | Limite inferior de `reviewedAt` | (a) nenhum além de ser posterior à base do evento; (b) o da versão aprovada ("não antes do `due` anterior ao retrato menos 30 dias") | **(a)**: a trava pela base já recusa o que é anterior ao estado gravado; (b) não tem motivo de negócio e descartaria revisões de quem ficou muitos dias sem rede | Não |

### Divergências entre documento e código encontradas (revisão de 2026-12-15)
| # | Onde | Divergência | Encaminhamento |
|---|---|---|---|
| D-1 | Versão aprovada § 5.3 × migração `20261214000000_review_queue.sql` (SPEC-023 D-5) | Previa migração `_review_sync.sql` com função própria e condição `reviewed_at > last_review`; a função já existe, com trava por `expected_last_review`. | Reaproveitada; sem migração nem pgTAP novos (§ 5.3). Os antigos CA-5 a CA-7 viraram CA-8, CA-10 e CA-11 (integração e unitário). |
| D-2 | Versão aprovada § 2 (SPEC-023 D-10) | Citava o ADR-005, substituído pelo ADR-014. | Corrigido. |
| D-3 | ADR-024 item 6 × função existente × SPEC-023 § 5.3 ("a regra do ADR-024 continua valendo") | Regras de conflito diferentes; a SPEC-023 não fixou a base do 1º evento. | Q5; ADR-027 item 2 (aceito). A frase da SPEC-023 § 5.3 fica superada pelo ADR-027 (nota no histórico dela, decisão do dono). |
| D-4 | ADR-024 item 2 × `/review` da SPEC-023 | ADR manda guardar o documento de `/review` sem dado pessoal; a `/review` real entrega o cartão no HTML e funciona sem JavaScript. | Q6; ADR-027 item 1. |
| D-5 | Versão aprovada § 3 e CA-10 ("próximo = retrato menos os já avaliados") × `review/domain/queue.ts` | Ignorava passos de aprendizagem, aprender adiante, limite de novos e virada do dia. | Fila offline pelo domínio (`replayPendingReviews` + `buildReviewQueue`), CA-5 e CA-6. |
| D-6 | SPEC-023 § 5.1 ("componentes recebem dados prontos para a SPEC-021 reusar") × `ReviewCard.tsx` | O cartão importa `@/modules/questions` (puxa código de servidor), revela por link GET e avalia por Server Action. | Q7 (`questions/client.ts`); *slot* de "Mostrar resposta"; função local no lugar da ação offline. |
| D-7 | Doc 06 § Regras de dependência ("components: tipos do domínio") × código e ESLint | `AnswerForm`, `RichText`, `PracticeFilters` e `ExamWeights*` já importam funções puras do domínio, e o ESLint só proíbe `data/` e `@/shared/supabase` em `components/`. | Esta spec segue a prática; proposta de texto no doc 06 (§ 5.6). Decisão do dono. |
| D-8 | Versão aprovada § 3 (`decideAccess` para `/sw.js` e manifesto) × `src/proxy.ts` | O `matcher` só exclui `brand/` e extensões de imagem; `/sw.js` e `/manifest.webmanifest` passam pelo proxy e, sem sessão, iriam para o login. | Excluir os dois do `matcher` (não precisam de sessão nem de renovar cookie); teste do padrão (CA-1). |
| D-9 | Versão aprovada CA-7 (401 sem sessão) × `proxy.ts` | O proxy redireciona antes de o handler rodar; o 401 era impossível. | Decisão `unauthorized` para `/api/*` (ADR-027 item 4, CA-2). |
| D-10 | Versão aprovada § 5.1 e ADR-024 item 4 (`/review/offline-snapshot`, `/review/sync` no grupo `(app)`) × `src/app/api/keepalive` | Convenção de rota de API em `src/app/api/`. | `/api/review/snapshot` e `/api/review/sync`. |
| D-11 | Versão aprovada § 5.4 (`<meta name="theme-color">` à mão) × Next 16 | O Next 16 gera a meta por `viewport.themeColor`. | Usar o `viewport` do `layout.tsx`. |
| D-12 | Versão aprovada § 5.1 (`tests/e2e/pages/ReviewPage.ts` "Criar") | O objeto de página já existe (SPEC-023). | Alterar. A jornada 11 ainda não existe no doc 07 (jornadas 1 a 10): entra pela § 5.6. |
| D-13 | Cabeçalho da versão aprovada | ADR-024 marcado "(proposto)"; está aceito. | Corrigido. |
| D-14 | `next.config.ts` | Não há CSP global; a documentação do Next sugere CSP própria para `/sw.js`. | CSP só no `/sw.js` (CA-1); CSP global fica fora. |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
| 2026-12-15 | Revisão pelo `arquiteto` depois da SPEC-023 (PR #20); volta a `rascunho`. (1) § 5.3: sem migração `_review_sync.sql` nem pgTAP; reaproveita `apply_review_events` (D-1). (2) Regra de conflito pela trava da base, proposta no ADR-027 (Q5, D-3). (3) Casca em `/review/offline`, sem dado pessoal; o SW deixa de guardar `/review` e guarda só a casca e seus arquivos (Q6, D-4). (4) Fila offline e retrato pelo domínio real: `selectSnapshotCards`, `replayPendingReviews`, `reconcileReviewEvents` sobre `buildReviewQueue` e `scheduleReview(cardId, …)` (D-5). (5) Evento ganha `expectedLastReview`; status `removed` e `rejected` (Q8); sem limite inferior de `reviewedAt` (Q9). (6) Rotas em `/api/review/*`, 401 pelo `decideAccess`, 403 por origem, 415, `no-store` (D-8 a D-10). (7) `questions/client.ts` (Q7, D-6). (8) Cabeçalhos de `/sw.js` com CSP; `viewport.themeColor`; `appleWebApp` (D-11, D-14). (9) ADR-005 → ADR-014; ADR-024 aceito (D-2, D-13). (10) Encaixe da SPEC-019 descrito (§ 5.5). (11) Critérios renumerados: CA-1 a CA-19 substituem os antigos CA-1 a CA-10. |
| 2026-12-15 | Aprovada pelo dono com a recomendação em Q5 a Q9 e o ADR-027 aceito. Status `aprovada`. |
| 2026-12-16 | Implementação, status `em-implementacao`. § 5.1 e § 5.2 registram arquivos, exports, contratos e textos criados: `settleSnapshot` e `updateMany` (cartões enviados não voltam à fila offline), `PRACTICE_ROUTE` em `questions/client.ts`, 403 para `POST` sem `Origin`, host por `x-forwarded-host`, 401 em todo `/api` fechado, datas do retrato, marca de limpeza entre abas. § 7: retrato de outra conta na casca e "Sair" com pendentes. Correções da revisão de código: nota offline validada, evento ilegível não derruba a fila, limpeza propagada entre abas. ADR-027 aceito (cabeçalho, § 2, D-3). |
| 2026-12-16 | Revisão de código aprovada com ressalvas. E2E no código final: 338 passaram, 30 pulados e 1 falhou, o CA-17 no celular, por corrida no teste; corrigida, a jornada 11 passou 3 vezes seguidas (109). Status `concluida`. Pendentes, com o dono: implantação e checklist manual (Android e iOS). |
| 2026-12-16 | **Emenda 1 (proposta)** pelo `arquiteto`, a pedido do dono: "Sair" com revisões não enviadas tenta enviá-las e, se sobrar alguma, pede confirmação dizendo quantas serão perdidas; "Cancelar" mantém sessão e dados (§ 10, CA-20 a CA-30, Q10 a Q14). CA-16, § 3 (Limpeza) e § 7 ("Sair" com pendentes) reescritos para apontar para a emenda. A spec segue `concluida`; a emenda aguarda aprovação do dono, como as emendas da SPEC-006. Nenhuma migração, nenhum ADR novo (o item 7 do ADR-024 continua valendo: sair ainda apaga os dados do aparelho). |
| 2026-12-16 | Emenda 1 aprovada pelo dono com as recomendações (Q10 b, Q11 10 s, Q12 a, Q13 a, Q14 a). Status `em-implementacao`. |
| 2026-12-16 | Emenda 1 implementada: `sendBeforeLogout` e `unsentReviewsWarning` (`review/client.ts`), `readStoredPending`, `sendEvents` com sinal, `LogoutButton` com `beforeLeave` ligado por `src/app/(app)/logout-control.tsx`, `ConfirmDialog` (`gb-dialog` em `design/components.css`), `ref` no `Button`, polyfill de `<dialog>` em `vitest.setup.ts`. Correções da revisão de código: o diálogo vai para o `document.body` por portal (dentro do menu fechado do celular abria invisível e deixava a página inerte); "Cancelar" reabre o menu (`useShellMenu`) para o foco voltar a um "Sair" visível; Esc do diálogo não fecha o menu; sem motivo na confirmação quando o envio não falhou e a sobra veio de outra aba (§ 10.6); tipos `UnsentReason`/`UnsentReviews` declarados em `sync-messages.ts`, sem ciclo de importação; § 10.5 com os arquivos reais. |
| 2026-12-16 | Emenda 1 revisada e aprovada pelo `revisor-codigo`; status `concluida`. |
| 2026-12-16 | **Emenda 2 (proposta)** pelo `arquiteto`, a pedido do dono, depois do teste no app instalado: sem rede, "Sair" apagava IndexedDB e caches, a Server Action `logout` falhava, a sessão continuava e a tela virava "Algo deu errado". Proposta: inverter a ordem (o servidor encerra a sessão por `POST /api/auth/logout`, só depois o aparelho apaga) e, sem conexão, avisar "Conecte-se à internet para sair" sem apagar nada (§ 11, CA-31 a CA-38, Q15 a Q18). Resolve o que a Q13 deixou de fora. A spec segue `concluida`; a emenda aguarda aprovação. Nenhuma migração, nenhum ADR novo (o item 7 do ADR-024 não fixa a ordem). |
| 2026-12-17 | Emenda 2 aprovada pelo dono com as recomendações (Q15 a, Q16 a, Q17 10 s, Q18 a). Status `em-implementacao`. |
| 2026-12-17 | Emenda 2 implementada; na revisão, decisão de responder 503 (não 401) em `/api/*` quando o Supabase Auth está fora (§ 11.3 item 4, § 11.6, § 11.5): `isAuthUnavailable` em `refreshSession`, decisão `unavailable` em `decideAccess`. `signOut` mantido na rota e na Server Action (duplicação aceita). |
| 2026-12-17 | CA-37 ajustado à biblioteca: `signOut` com erro responde 503, mas os cookies locais são removidos mesmo assim; nada do aparelho é apagado. Opção "aceitar", confirmada na revisão de código; falta só o dono ratificar. |
| 2026-12-17 | Emenda 2 revisada e aprovada com ressalvas pelo `revisor-codigo` (ressalvas aplicadas); status `concluida`. |
| 2026-12-30 | Correção do CA-16, achada pelo CI da SPEC-024: "Sair" durante a renovação da casca deixava o cache ser gravado de novo depois da limpeza (só a casca e arquivos estáticos, sem dado pessoal). O service worker ganha a mensagem `clear-offline-shell` (§ 5.4). |
| 2026-12-30 | Correção do CA-14, também achada pelo CI: se a rede caía durante a renovação da casca, o service worker lia o cache novo, ainda incompleto, e `/review` não abria. A casca passa a ser gravada por último e a leitura não abre (nem recria) caches (§ 5.4). |

## 10. Emenda 1 — "Sair" com revisões não enviadas (2026-12-16)

> **Status da emenda:** aprovada pelo dono em 2026-12-16, com as recomendações de Q10 a Q14 (redigida pelo `arquiteto`). As seções 1 a 9 continuam valendo como entregues; a emenda prevalece sobre o CA-16 (já reescrito) e sobre a § 5.1, linha `LogoutButton.tsx` ("apaga IndexedDB e caches e só então envia o formulário"). Os critérios novos começam em CA-20.

### 10.1 Motivo
Na entrega, "Sair" chama `clearOfflineData` e encerra a sessão: as revisões feitas sem conexão e ainda não enviadas somem sem aviso. O dono pediu: com pendentes, tentar enviar primeiro; se sobrar alguma (sem rede, erro, sessão expirada), pedir confirmação dizendo quantas serão perdidas; "Cancelar" mantém a sessão e os dados; sem pendentes, sair como hoje.

É emenda, não spec nova: muda um comportamento da mesma funcionalidade, reaproveita o envio que já existe (`sendEvents`, `settlePending`, `settle`) e não toca banco, rotas nem regra de agendamento.

### 10.2 Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Sair apaga os dados offline do aparelho | ADR-024 item 7; CA-16 | Continua: o que muda é o que acontece **antes** de apagar. Não contradiz o ADR, por isso não há ADR novo. |
| Envio idempotente, em lotes de 200, em ordem de `reviewedAt`, parando na primeira falha | CA-10, CA-11; `sync-client.ts` (`sendEvents`) | O envio do "Sair" é o mesmo `sendEvents`. Um evento que talvez tenha chegado ao servidor (resposta perdida, envio interrompido) e é reenviado depois volta `already_applied`. |
| Status final (`applied`, `already_applied`, `stale`, `not_found`, `removed`, `rejected`) sai da fila; sem resposta (rede, 401, 503) fica | CA-7, CA-12; `offline-queue.ts` (`settle`) | **Não enviada** = evento que continua na fila depois de `settle`. Os de status final não contam: reenviar não muda a resposta. |
| Pendentes de outro `userId` são descartados | Q4 (a); CA-16 | Para o "Sair", ver Q10. |
| "Sair" e respostas a caminho | § 5.2 (`watchOfflineClearing`) | Se outra aba saiu durante o envio, nada é regravado. |
| Mobile-first, AA, sem JavaScript funcional | doc 06 § Interface; doc 05 | Sem JavaScript não há dado offline (o service worker e a fila exigem JavaScript); o formulário posta direto, como hoje. |
| Fronteiras de camadas | doc 06 § Regras de dependência; ADR-027 item 3; `eslint.config.mjs` | `auth` não importa `review`. A composição fica na camada `app`, que liga o `LogoutButton` de `auth` à verificação exportada por `@/modules/review/client`. |

### 10.3 Comportamento
1. Toque em "Sair" (JavaScript ativo). O `LogoutButton` impede o envio do formulário e chama a verificação recebida por propriedade.
2. A verificação lê a fila guardada. **Vazia, inexistente ou ilegível:** responde "nada a perder" sem nenhuma requisição, e a saída segue como hoje (CA-16).
3. **Com eventos:** o botão passa a "Enviando revisões…" (desabilitado, `aria-busy`), e a fila vai a `POST /api/review/sync` por `sendEvents`, com prazo total de [10 s] (Q11) por `AbortController`. As respostas são gravadas por `settlePending` (tira da fila e leva ao retrato, como no envio normal).
4. **Nada sobrou na fila:** sai sem perguntar (apaga e encerra).
5. **Sobrou:** abre a confirmação com a quantidade que sobrou e o motivo (sem conexão ou erro; sessão expirada; prazo esgotado). "Cancelar" (ou Esc) fecha, devolve o foco a "Sair" e não apaga nada; a sessão continua. "Sair e apagar" segue a saída de hoje.
6. **Outra aba saiu durante o envio** (`watchOfflineClearing`): não grava resultado e sai sem perguntar (a sessão e os dados já se foram).
7. **Falha inesperada na verificação** (rejeição): sai como hoje e registra no console. Sair é mais importante que conservar a fila, e uma fila que não se lê também não se envia.

### 10.4 Critérios de aceite
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-20 | Dado um aparelho sem fila guardada (banco `gabarita` inexistente, fila vazia ou de leitura impossível), quando toca "Sair", então não há `POST /api/review/sync` nem confirmação, o botão não mostra "Enviando revisões…", os dados são apagados e a sessão termina (CA-16). | componente (`unsent-reviews`, `LogoutButton`) · E2E |
| CA-21 | Dado 3 revisões pendentes e rede, quando toca "Sair", então o botão mostra "Enviando revisões…" desabilitado com `aria-busy="true"`, os 3 eventos vão num `POST`, `review_logs` ganha as 3 linhas com os mesmos `id`, não aparece confirmação e a sessão termina com IndexedDB e caches `gabarita-*` apagados. | E2E (jornada 11) · componente |
| CA-22 | Dado 2 pendentes e o envio sem sucesso (rede caída ou `POST` respondendo 503), quando toca "Sair", então abre um diálogo modal (`role="dialog"`, `aria-modal`, título por `aria-labelledby`, texto por `aria-describedby`) com o título "Sair sem enviar as revisões?", o texto "2 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. Não foi possível enviá-las agora; cancele para tentar de novo com internet." e os botões "Cancelar" (com o foco inicial) e "Sair e apagar"; até a escolha, nada foi apagado e a sessão continua. Com 1: "1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair. Não foi possível enviá-la agora; cancele para tentar de novo com internet." | componente · E2E (503 por `page.route`) |
| CA-23 | Dado pendentes e o `POST` respondendo 401 (sessão expirada), quando toca "Sair", então a confirmação diz "N revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. Sua sessão expirou; cancele e entre de novo para enviá-las." (singular: "…enviá-la."). | componente |
| CA-24 | Dado 250 pendentes, o primeiro lote (200) respondido e o segundo com 503, quando toca "Sair", então os 200 respondidos saem da fila (e os aplicados avançam no retrato, § 5.2) e a confirmação conta **50**; "Cancelar" deixa exatamente esses 50 na fila. Dado um lote com 1 `applied`, 1 `already_applied`, 1 `stale`, 1 `removed`, 1 `rejected` e 1 `not_found`, quando toca "Sair", então nenhum conta como não enviado e a saída segue sem confirmação (Q12). | componente (`unsent-reviews` com IndexedDB falso e `fetch` falso) |
| CA-25 | Dado pendentes e um `POST` que não responde, quando toca "Sair", então aos [10 s] (Q11) a requisição é abortada e a confirmação conta todos os eventos sem resposta, com o motivo "O envio não terminou a tempo; cancele para tentar de novo com internet."; se o servidor tiver gravado o lote, "Cancelar" e um novo envio devolvem `already_applied`, sem linha duplicada. | componente (relógio falso) · integração (reenvio, já coberto pelo CA-10) |
| CA-26 | Dado a confirmação aberta, quando escolhe "Cancelar" ou aperta Esc, então o diálogo fecha, o foco volta a "Sair", `clearOfflineData` e `logout` não são chamados, IndexedDB e caches continuam iguais, `/review` mostra "N revisões aguardando envio" e um novo toque em "Sair" refaz o fluxo desde o envio. Quando escolhe "Sair e apagar", então `endSession` (`POST /api/auth/logout`) e, depois da confirmação do servidor, `clearOfflineData` são chamados uma vez cada, nessa ordem (Emenda 2, CA-34; era `clearOfflineData` → `logout`). | componente · E2E |
| CA-27 | Dado o fluxo em andamento (enviando, confirmação aberta ou saindo), quando toca "Sair" de novo, aperta Enter de novo ou toca duas vezes seguidas, então há um único envio, uma única confirmação e uma única chamada de `logout`. | componente |
| CA-28 | Dado uma verificação que rejeita (erro inesperado), quando toca "Sair", então a saída segue como hoje (apaga e encerra) e o erro vai ao console. Dado o `LogoutButton` sem a propriedade de verificação, então o comportamento é o de hoje. Dado o JavaScript desligado, então o formulário posta direto e a sessão termina (sem dado offline a perder). | componente · E2E (sem JavaScript, jornada 1 ou 11) |
| CA-29 | Dado a fila guardada de outra conta (A) e a sessão de B, quando B toca "Sair", então (pela recomendação da Q10) os eventos vão com a sessão de B, voltam `not_found` pela RLS, saem da fila e a saída segue sem confirmação; nada é gravado em `review_logs`. Dado outra aba que sai durante o envio, então o resultado não é gravado e a saída segue sem confirmação. | componente · integração (`not_found` alheio já coberto pelo CA-8 e pelos testes da rota) |
| CA-30 | A confirmação passa no axe sem violações sérias nos dois temas, cabe em 360 px sem rolagem lateral, prende o Tab dentro do diálogo enquanto aberto e comunica a perda por texto (não só por cor). | E2E (jornada 11) · componente |

### 10.5 Design técnico
**Composição (sem `auth` → `review`).** O `LogoutButton` ganha uma propriedade opcional de verificação, genérica (não fala de revisão). `review` exporta, por `@/modules/review/client` (segunda entrada pública, ADR-027 item 3, regra `CLIENT_ENTRY` do ESLint), uma função com a mesma forma. Um componente de cliente novo na camada `app` liga as duas, porque o `layout.tsx` do grupo `(app)` é de servidor e não pode passar função como propriedade. O `index.ts` de `review` não serve aqui: puxa código de servidor e quebraria o build de um componente de cliente (a mesma razão da Q7).

O `layout.tsx` também é renderizado dentro da casca `/review/offline` guardada no cache, por isso **o `userId` não vai para a propriedade** (seria dado pessoal no HTML guardado, CA-17, e ficaria velho depois de uma troca de conta). A verificação usa o dono gravado na própria fila.

| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| components (review) | `src/modules/review/components/unsent-reviews.ts` (+ teste) | Criar | `sendBeforeLogout`: lê a fila guardada, envia com prazo, grava as respostas, devolve o que sobrou e o motivo; `unsentReviewsWarning`: monta os textos para o `LogoutButton` |
| components (review) | `src/modules/review/components/sync-client.ts` (+ teste) | Alterar | `sendEvents(events, { signal })`: abortado conta como falha `unavailable` e para no lote em curso |
| components (review) | `src/modules/review/components/offline-store.ts` (+ teste) | Alterar | `readStoredPending()`: a fila como está, com o dono, sem filtrar por `userId` |
| components (review) | `src/modules/review/components/sync-messages.ts` (+ teste) | Alterar | Textos da § 10.7 (singular e plural) |
| módulo (review) | `src/modules/review/client.ts` | Criar | Exporta `unsentReviewsWarning` (e nada de servidor) |
| components (auth) | `src/modules/auth/components/LogoutButton.tsx` (+ teste) | Alterar | Propriedade `beforeLeave`; estados `idle`, `checking`, `confirming`, `leaving`; trava de duplo toque; `ConfirmDialog` |
| módulo (auth) | `src/modules/auth/index.ts` | Alterar | Exporta os tipos `LeaveCheck` e `LeaveWarning` |
| shared | `src/shared/ui/ConfirmDialog.tsx` (+ teste), `src/shared/ui/index.ts`, estilos `gb-dialog` em `design/components.css` (importado por `src/shared/ui/styles/global.css`, como os demais componentes) | Criar/Alterar | Diálogo de confirmação com `<dialog>` nativo e `showModal()` (Q14), tokens do doc 05; renderizado por `createPortal` em `document.body` (fora do menu do celular, que fica `display: none` fechado) |
| shared | `src/shared/ui/Button.tsx` | Alterar | Propriedade `ref` (foco inicial em "Cancelar") |
| shared | `src/shared/ui/Shell.tsx` | Alterar | `useShellMenu().reveal()`: reabre o menu do celular para "Sair" receber o foco depois de "Cancelar" (CA-26) |
| testes | `vitest.setup.ts` | Alterar | Polyfill de `showModal()` e `close()`, que o jsdom não implementa |
| app | `src/app/(app)/logout-control.tsx` | Criar | `'use client'`: `<LogoutButton beforeLeave={unsentReviewsWarning} />` |
| app | `src/app/(app)/layout.tsx` | Alterar | `actions={<LogoutControl />}` |
| testes | `tests/e2e/journey-11-offline-review.spec.ts`, `tests/e2e/pages/` (objeto da casca com a confirmação) | Alterar | CA-20 a CA-22, CA-26, CA-28, CA-30 |
| domain, data, actions, banco, rotas, `sw.js` | — | — | Nenhuma mudança: "não enviada" já é o que `settle` deixa na fila |

**Contratos:**
```ts
// auth/components/LogoutButton.tsx (types re-exported by auth/index.ts)
/** What the user must accept before leaving. */
export type LeaveWarning = {
  title: string; description: string; confirmLabel: string; cancelLabel: string;
};
/**
 * Runs before the session ends. Resolves to null when nothing would be lost. `busy` changes the
 * button label while the check does slow work.
 */
export type LeaveCheck = (report: { busy: (label: string) => void }) => Promise<LeaveWarning | null>;
export function LogoutButton(props: { beforeLeave?: LeaveCheck }): React.JSX.Element;

// review/components/unsent-reviews.ts
export const LOGOUT_SYNC_TIMEOUT_MS = 10_000; // Q11
// Types declared in sync-messages.ts and re-exported here, so the two files do not import each other.
export type UnsentReason = 'unavailable' | 'unauthenticated' | 'timeout';
// null: the send had no failure, and what is left came in from another tab meanwhile.
export type UnsentReviews = { count: number; reason: UnsentReason | null };
/** Never rejects; null when the queue is empty, unreadable, fully answered or cleared meanwhile. */
export function sendBeforeLogout(options?: {
  timeoutMs?: number; onSending?: () => void;
}): Promise<UnsentReviews | null>;
/** Same shape as auth's LeaveCheck, without importing auth. */
export function unsentReviewsWarning(report: { busy: (label: string) => void }): Promise<{
  title: string; description: string; confirmLabel: string; cancelLabel: string;
} | null>;

// review/components/sync-client.ts
export function sendEvents(
  events: ReadonlyArray<PendingReview>, options?: { signal?: AbortSignal },
): Promise<{ results: SyncResponse['results']; failure: SyncFailureReason | null }>;

// review/components/offline-store.ts
export function readStoredPending(): Promise<StoredPendingQueue | null>;

// shared/ui/ConfirmDialog.tsx
export function ConfirmDialog(props: {
  open: boolean; title: string; description: string; confirmLabel: string; cancelLabel: string;
  onConfirm: () => void; onCancel: () => void;
}): React.JSX.Element;
```

**Fluxo de `sendBeforeLogout`:** `watchOfflineClearing()` → `readStoredPending()` (falha ou `null` → `null`) → sem eventos → `null` → `onSending()` → `sendEvents(eventos, { signal })` com `AbortController` e `setTimeout(timeoutMs)` → se `cleared()` → `null` → `settlePending(dono da fila, results)`; se gravar falhar, a contagem sai de `settle(eventos, results)` em memória → `queue.length === 0` → `null`; senão `{ count, reason }`, com `reason = 'timeout'` se o sinal abortou, `'unauthenticated'` para 401, `'unavailable'` para as demais falhas e `null` quando o envio não falhou e a sobra veio de outra aba. Não há `router.refresh()` nem novo retrato: a página vai embora.

**Fluxo do `LogoutButton`:** `onSubmit` com estado `idle` → `preventDefault` → `checking` → `beforeLeave({ busy })` → `null` → `leaving`: `clearOfflineData()` (falha registrada, segue) e `requestSubmit()` liberado uma vez (o `useRef` de hoje); `LeaveWarning` → `confirming` com `ConfirmDialog`; "Cancelar" → `idle` e foco em "Sair"; "Sair e apagar" → `leaving`. Rejeição de `beforeLeave` → `leaving`. Qualquer `submit` fora de `idle` é ignorado (CA-27). Sem `beforeLeave`, vai direto a `leaving`.

**Estados da interface:**
| Estado | Botão | Diálogo |
|---|---|---|
| `idle` | "Sair" | fechado |
| `checking` sem envio (leitura do IndexedDB, milissegundos) | "Sair", desabilitado, `aria-busy` | fechado |
| `checking` enviando | "Enviando revisões…", desabilitado, `aria-busy` | fechado |
| `confirming` | "Sair", desabilitado (atrás do modal) | aberto, foco em "Cancelar" |
| `leaving` | "Sair", desabilitado | fechado |

### 10.6 Casos de borda
- **Lote parcial:** `sendEvents` para na primeira falha; o que foi respondido sai da fila e o resto é contado (CA-24).
- **Status final** (`stale`, `removed`, `rejected`, `not_found`): já saíram da fila, não serão reenviados e não contam; a saída não para para avisar (Q12).
- **Outra conta** na fila: Q10; recomendação no CA-29.
- **Envio lento ou travado:** prazo de [10 s] (Q11); o abortado pode ter sido gravado, e a idempotência cobre o reenvio depois de "Cancelar" (CA-25).
- **Duplo toque, Enter repetido:** estado único no `LogoutButton` (CA-27).
- **Envio de fundo ao mesmo tempo** (`usePendingSync` em `/review` ou na casca): dois envios dos mesmos eventos se resolvem pela idempotência (`already_applied`) e `settle` ignora id já tirado da fila.
- **Avaliação em outra aba durante o envio:** o envio não falhou, mas a fila não ficou vazia. A confirmação diz só a quantidade, sem motivo (`reason: null`): "Não foi possível enviá-las agora" seria falso.
- **Menu do celular fechado durante o envio** (botão Menu, link ou Esc): o diálogo vai para o `document.body` e aparece mesmo assim; "Cancelar" reabre o menu e devolve o foco a "Sair", visível (CA-26).
- **Avaliação em outra aba com a confirmação aberta:** a contagem é a do momento em que o diálogo abriu; "Sair e apagar" apaga também o que entrou depois. Aceito: a janela é pequena e exige duas abas (§ 7).
- **Outra aba sai durante o envio:** `watchOfflineClearing`, sai sem perguntar (CA-29).
- **Sem JavaScript:** formulário posta direto; não há fila sem JavaScript (CA-28).
- **IndexedDB indisponível** (navegação privada, cota): leitura falha → sai como hoje (CA-20).
- **Sem rede depois de "Sair e apagar":** os dados são apagados, mas a Server Action `logout` não chega ao servidor e a sessão não termina. Já acontecia na entrega (sem confirmação); ver Q13. *(Tratado pela Emenda 2, § 11.)*

### 10.7 Textos da interface
| Situação | Texto |
|---|---|
| Botão durante o envio | "Enviando revisões…" |
| Título da confirmação | "Sair sem enviar as revisões?" |
| Quantidade (plural / singular) | "N revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair." / "1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair." |
| Motivo: sem conexão ou erro | "Não foi possível enviá-las agora; cancele para tentar de novo com internet." (singular "enviá-la") |
| Motivo: sessão expirada | "Sua sessão expirou; cancele e entre de novo para enviá-las." (singular "enviá-la") |
| Motivo: prazo | "O envio não terminou a tempo; cancele para tentar de novo com internet." |
| Botões | "Cancelar" e "Sair e apagar" |

A descrição do diálogo é a quantidade seguida do motivo, numa só região ligada por `aria-describedby`. "Sair e apagar" usa a variante `secondary` do `Button` e "Cancelar" a `primary`: não há variante de perigo no design system, e o texto já diz a consequência.

### 10.8 Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Componente | `LogoutButton` com verificação falsa (nada a perder, aviso, rejeição, ausente, duplo toque, Esc, foco, ordem `clear` → `logout`); `ConfirmDialog` (papéis, rótulos, foco inicial, Esc, foco de volta); `unsent-reviews` com `fake-idb` e `fetch` falso (vazio sem requisição, todos aplicados, 503, rede caída, 401, 250 com o 2º lote falhando, status finais, fila de outra conta, relógio falso para o prazo, limpeza em outra aba); `sendEvents` com sinal abortado; `readStoredPending`; textos no singular e no plural | CA-20 a CA-29 |
| Integração | Nada novo: reenvio idempotente (CA-10) e `not_found` alheio (CA-8 e testes da rota) já cobertos | CA-25, CA-29 |
| E2E (Chromium) | **Jornada 11:** revisar 2 offline, reconectar com `/api/review/sync` respondendo 503 por `page.route`, "Sair" → confirmação com "2 revisões…", "Cancelar" → sessão ativa e "2 revisões aguardando envio"; "Sair" → "Sair e apagar" → login, IndexedDB e caches vazios, nenhuma linha nova em `review_logs`; com rede normal, "Sair" envia, não pergunta e as linhas existem; axe nos dois temas e 360 px com o diálogo aberto; "Sair" sem JavaScript | CA-20 a CA-22, CA-26, CA-28, CA-30 |
| pgTAP | Nenhum | — |

### 10.9 Mudanças propostas nos docs (só depois da aprovação)
- **Doc 02, § Segurança:** "Sair da conta apaga os dados offline do aparelho; antes, tenta enviar as revisões pendentes e, se sobrar alguma, pede confirmação."
- **Doc 04, § Revisão (FSRS):** "Ao sair da conta com revisões feitas sem conexão ainda não enviadas, o Gabarita tenta enviá-las; o que não puder ser enviado só é apagado depois de o dono confirmar."
- **Doc 05:** padrão do diálogo de confirmação (Q14).
- **Doc 07:** casos da jornada 11 da § 10.8 e casos-limite do "Sair" (lote parcial, prazo, duplo toque).
- **Doc 08:** revisão não enviada → unsent review.

### 10.10 Perguntas em aberto da emenda
Nenhuma bloqueia a implementação se valer a recomendação; a emenda precisa da aprovação do dono.

| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q10 | Fila guardada de outra conta (sessão expirou, outra pessoa entrou e não abriu `/review`) quando a conta atual toca "Sair" | (a) não enviar nem contar, e apagar ao sair; exige saber o dono da sessão no navegador (campo `ownerId` no `POST` com resposta 409, ou rota de sessão nova); (b) enviar com a sessão atual: a RLS devolve `not_found`, os eventos saem da fila e a saída segue sem perguntar; (c) contar à parte na confirmação ("N revisões de outra conta…") | **(b)**: o resultado é o mesmo da Q4 (a), descartar, sem mudar contrato de rota nem pôr o `userId` no HTML da casca; nada é gravado na conta errada. Custo: requisições inúteis, e quem sai não fica sabendo do descarte | Não |
| Q11 | Prazo do envio antes de sair | 5 s, 10 s, 20 s | **10 s**: cobre até 200 eventos numa rede móvel ruim sem prender demais quem quer sair; o restante vai para a confirmação | Não |
| Q12 | Revisões ignoradas no envio do "Sair" (`stale`, `removed`, `rejected`, `not_found`) | (a) não avisar; (b) incluir as frases do CA-12 na confirmação, quando ela aparecer; (c) sempre parar para avisar antes de sair | **(a)**: são respostas finais do servidor, nada que a pessoa faça muda o resultado, e sair não as perde; (c) acrescenta um passo à saída sem escolha real | Não |
| Q13 | Sem rede, "Sair e apagar" apaga os dados mas a sessão não termina (a Server Action não chega ao servidor); isso já ocorria na entrega. *Respondida (a); a correção própria é a Emenda 2 (§ 11).* | (a) fora desta emenda: registrar, conferir no E2E o que a tela mostra e tratar numa correção própria se ela quebrar; (b) nesta emenda: sem rede, a confirmação avisa que a sessão só termina com internet e desabilita "Sair e apagar"; (c) nesta emenda: apagar os dados e esperar a rede para concluir a saída | **(a)**: o pedido é não perder revisões sem aviso, e isso a emenda resolve; a saída sem rede é outro problema, que existe hoje com ou sem pendentes | Não |
| Q14 | Forma da confirmação | (a) `ConfirmDialog` em `src/shared/ui` com `<dialog>` nativo (modal, foco preso, Esc), no design system; (b) `window.confirm` do navegador | **(a)**: texto e foco sob controle ("Cancelar" como padrão), mesma aparência nos dois temas, testável com axe; (b) não tem custo, mas no app instalado do iOS fica fora da identidade e não permite escolher o botão padrão | Não |

## 11. Emenda 2 — "Sair" sem conexão com o servidor (2026-12-16)

> **Status da emenda:** proposta pelo `arquiteto` em 2026-12-16 e **aprovada pelo dono em 2026-12-17**, com as recomendações de Q15 a Q18 (§ 11.10). As seções 1 a 10 continuam valendo; a emenda prevalece sobre o CA-16 ("antes de encerrar a sessão"), o CA-26 (ordem `clearOfflineData` → `logout`), a § 10.3 itens 4, 5 e 7, o fluxo do `LogoutButton` na § 10.5 e o motivo `unavailable` da § 10.7. Os critérios novos começam em CA-31.

### 11.1 Motivo
No teste no app instalado (2026-12-16), "Sair" sem rede, com ou sem revisões pendentes, chama `clearOfflineData` e só então `requestSubmit()` do formulário com a Server Action `logout`. A ação não chega ao servidor, a promessa rejeita dentro da transição do React e a tela vira o erro genérico de `src/app/error.tsx` ("Algo deu errado"). Resultado: retrato e revisões pendentes apagados, sessão ainda aberta. A Q13 da Emenda 1 deixou esse caso para uma correção própria; é esta.

O dono pediu: sem conexão com o servidor, bloquear a saída com um aviso, sem apagar nada.

### 11.2 Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Sair apaga os dados offline do aparelho | ADR-024 item 7; CA-16 | O ADR não fixa a ordem. O CA-16 dizia "antes de encerrar a sessão"; a emenda inverte: **o servidor encerra primeiro, o aparelho apaga depois**. Sem ADR novo. |
| Pendentes ficam até o novo login do mesmo usuário; de outro `userId` são apagados ao abrir | CA-11, CA-16; Q4 (a); § 7 ("Sessão expira offline") | Dados que sobrarem num aparelho sem sessão já são tratados por essas regras. |
| Envio antes de sair e confirmação | Emenda 1 (§ 10) | Continua; só muda o que vem depois de "nada a perder" e de "Sair e apagar". |
| Rotas de API com sessão em cookie, checagem de origem, `no-store` | ADR-027 item 4; `src/app/api/http.ts` (era `src/app/api/review/http.ts`) | A saída com JavaScript passa a ser um `POST` de rota, como `/api/review/sync` (Q15). |
| Sessão local (só este aparelho) | SPEC-001 D-16; `auth/actions/logout.ts` | `signOut({ scope: 'local' })`, igual. |
| Sem JavaScript funcional | doc 06 § Interface | O formulário continua postando na Server Action `logout`. |

### 11.3 Comportamento
1. Toque em "Sair" (JavaScript ativo). **`navigator.onLine === false`:** não envia revisões, não abre confirmação, não apaga nada; mostra o aviso "sem conexão" (§ 11.7) e volta a `idle`.
2. Senão, a verificação da Emenda 1 roda como hoje (envio com prazo, confirmação se sobrar).
3. "Nada a perder" ou "Sair e apagar" → estado `leaving`: o botão mostra "Saindo…" e o cliente chama `POST /api/auth/logout` com prazo de [10 s] (Q17).
4. **Resposta 204** (sessão encerrada, cookies limpos) **ou 401** (já não havia sessão; o `proxy.ts` responde antes do handler; com o Supabase Auth fora, o proxy responde 503, não 401, para o 401 nunca ser lido como sessão encerrada): só agora `clearOfflineData()` (falha registrada no console, segue) e `window.location.replace('/login')`. A navegação completa descarta também o cache do roteador, que tem dado pessoal.
5. **Sem resposta** (requisição rejeitada por rede), **prazo esgotado** ou **qualquer outro status** (403, 5xx): nada é apagado, o diálogo (se aberto) fecha, o aviso correspondente aparece junto ao "Sair", o foco vai para ele e o estado volta a `idle`. A fila, o retrato e a sessão ficam como estavam; tocar "Sair" de novo refaz o fluxo desde o passo 1.
6. Sem JavaScript: inalterado (o formulário posta na Server Action, que redireciona para `/login`).

**O que dá para garantir, com honestidade:** nada é apagado do aparelho sem uma resposta do servidor dizendo que a sessão acabou. O contrário não dá para garantir: se o servidor encerrar a sessão e a resposta se perder (rede cai no meio, prazo esgota depois de o servidor agir), o aparelho mostra "não foi possível confirmar a saída" e **mantém os dados**, embora a sessão possa já ter terminado. Na próxima navegação a pessoa vai para o login; os dados ficam até o próximo login (mesma conta: reaproveitados; outra conta: apagados ao abrir `/review`, CA-16). É o mesmo estado de uma sessão que expira sem "Sair" (§ 7), não um estado novo.

### 11.4 Critérios de aceite
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-31 | Dado `navigator.onLine === false`, com ou sem revisões pendentes, quando toca "Sair", então não há `POST /api/review/sync` nem `POST /api/auth/logout`, não abre confirmação, `clearOfflineData` não é chamado, IndexedDB e caches `gabarita-*` ficam iguais, aparece o aviso "Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho." (`role="alert"`) e "Sair" volta a ficar habilitado. A tela "Algo deu errado" não aparece. | componente · E2E (`context.setOffline(true)`, jornada 11) |
| CA-32 | Dado rede e `POST /api/auth/logout` rejeitado por rede (`navigator.onLine` diz "online", mas o servidor não é alcançado), quando toca "Sair" (sem pendentes), então nada é apagado, a sessão continua e aparece o mesmo aviso do CA-31. | componente (`fetch` falso) · E2E (`page.route(..., route => route.abort())`) |
| CA-33 | Dado `POST /api/auth/logout` sem resposta, quando passam [10 s] (Q17), então a requisição é abortada, nada é apagado e aparece "Não foi possível confirmar a saída. Tente de novo; nada foi apagado deste aparelho." O mesmo texto vale para resposta 403 ou 5xx. | componente (relógio falso) |
| CA-34 | Dado `POST /api/auth/logout` respondendo 204, quando toca "Sair", então `clearOfflineData` é chamado depois da resposta (nunca antes), uma vez, e em seguida `location.replace('/login')`; o login aparece e IndexedDB e caches estão vazios. Dado 401 (sessão expirada), então o mesmo. Dado `clearOfflineData` falhando, então a navegação para o login acontece mesmo assim e o erro vai ao console. | componente · E2E (jornada 11, regressão do CA-16) |
| CA-35 | Dado a confirmação da Emenda 1 aberta (2 pendentes, `/api/review/sync` com 503) e `POST /api/auth/logout` falhando, quando escolhe "Sair e apagar", então o diálogo fecha, nada é apagado, `/review` continua mostrando "2 revisões aguardando envio" e aparece o aviso do CA-32 ou do CA-33 conforme a falha. | componente · E2E |
| CA-36 | Dado o fluxo em `leaving` ("Saindo…", desabilitado, `aria-busy`), quando toca "Sair" de novo ou aperta Enter, então há um único `POST /api/auth/logout` (amplia o CA-27). Dado o aviso de falha visível, quando toca "Sair" de novo, então o aviso some e o fluxo recomeça pelo passo 1. | componente |
| CA-37 | `POST /api/auth/logout`: sem `Origin` ou de outra origem → 403 sem encerrar a sessão; com sessão → `signOut({ scope: 'local' })` e 204 com `Cache-Control: no-store` e os cookies da sessão removidos; `signOut` devolvendo erro → 503 (a biblioteca `@supabase/auth-js` 2.119.0 remove os cookies locais antes de pedir a revogação ao servidor, então eles somem mesmo na falha: a sessão deste aparelho termina, o token de renovação no servidor só expira; os dados do aparelho não são apagados, como no estado de resposta perdida da § 11.3); sem sessão → 401 pelo `proxy.ts` (`decideAccess`, já coberto). Depois do 204, um `GET /api/review/snapshot` com os mesmos cookies devolve 401. | unitário da rota · integração (Supabase local) |
| CA-38 | Sem JavaScript, "Sair" com rede continua encerrando a sessão pela Server Action (CA-28). O aviso passa no axe nos dois temas e cabe em 360 px dentro do menu do celular, com folga vertical em relação ao botão. | E2E (jornada 11) |

### 11.5 Design técnico
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| app (API) | `src/app/api/auth/logout/route.ts` (+ `route.test.ts`, `route.int.test.ts`) | Criar | `POST`: origem, `signOut({ scope: 'local' })`, 204 / 503 com `no-store` |
| app (API) | `src/app/api/review/http.ts` → `src/app/api/http.ts` | Mover | `isSameOrigin` e `json` passam a servir às duas rotas; imports de `review/*` ajustados |
| components (auth) | `src/modules/auth/components/end-session.ts` (+ teste) | Criar | `endSession`: `fetch` com prazo, traduz a resposta em `EndSessionResult` |
| components (auth) | `src/modules/auth/components/LogoutButton.tsx` (+ teste) | Alterar | Checagem de `navigator.onLine`; `leaving` chama `endSession` e só no sucesso apaga e navega; aviso de falha com `Notice` (`role="alert"`); sem `requestSubmit()` nem a ref `released` |
| auth (actions) | `src/modules/auth/actions/logout.ts` | Sem mudança | Fica só para o envio sem JavaScript. O `signOut({ scope: 'local' })` fica nos dois lugares, na rota e na Server Action: duplicação aceita (uma linha, e os dois caminhos respondem de jeitos diferentes: 204/503 e `redirect`) |
| shared, auth (domain), proxy | `src/shared/supabase/session.ts` (`isAuthUnavailable`, + teste), `src/modules/auth/domain/decide-access.ts` (+ teste), `src/proxy.ts` (+ teste) | Alterar | Com o Supabase Auth fora (falha de rede, status 0 ou ≥ 500), `/api/*` recebe 503 `{ error: 'unavailable' }` com `no-store` em vez de 401; páginas continuam indo ao login (ver § 11.6, "Supabase Auth fora") |
| review | `src/modules/review/components/sync-messages.ts` (+ teste) | Alterar | Motivos `unavailable` e `timeout` da confirmação sem "com internet" (§ 11.7, Q16) |
| testes | `tests/e2e/journey-11-offline-review.spec.ts`, objeto de página | Alterar | CA-31, CA-32, CA-34, CA-35, CA-38 |
| domain, banco, `sw.js` | — | — | Nenhuma mudança: `/api/auth/logout` sem sessão já recebe 401 do proxy; o `sw.js` não intercepta `POST` |

**Contratos:**
```ts
// auth/components/end-session.ts
export const END_SESSION_TIMEOUT_MS = 10_000; // Q17
export type EndSessionResult = 'ended' | 'offline' | 'failed';
/** 204 and 401 are 'ended'; a rejected request is 'offline'; abort and any other status are 'failed'. Never rejects. */
export function endSession(options?: { timeoutMs?: number; fetcher?: typeof fetch }): Promise<EndSessionResult>;

// app/api/auth/logout/route.ts
export async function POST(request: Request): Promise<Response>; // 204 | 403 | 503 (401 comes from the proxy)
```
`LeaveCheck`, `LeaveWarning` e `unsentReviewsWarning` não mudam (Q16 a).

**Fluxo do `LogoutButton`:** `onSubmit` em `idle` → `preventDefault` → `navigator.onLine === false` → aviso `offline`, fica em `idle` → senão a verificação da Emenda 1 → `null` ou "Sair e apagar" → `leaving` ("Saindo…") → `endSession()` → `'ended'` → `clearOfflineData()` → `location.replace(LOGIN_ROUTE)`; `'offline'` ou `'failed'` → fecha o diálogo, aviso, `idle`, foco no aviso (o menu do celular é reaberto por `useShellMenu().reveal()`, como no "Cancelar"). Rejeição da verificação (CA-28) também segue para `endSession`, não para a limpeza direta.

**Estados da interface (acrescenta à § 10.5):**
| Estado | Botão | Aviso |
|---|---|---|
| `idle` depois de falha | "Sair" | visível, `kind="error"`, abaixo do botão em `.gb-shell__actions` |
| `leaving` | "Saindo…", desabilitado, `aria-busy` | oculto |

### 11.6 Casos de borda
- **`navigator.onLine` mente para "online"** (Wi-Fi sem internet, servidor fora): a verificação da Emenda 1 pode gastar até [10 s] e abrir a confirmação; "Sair e apagar" então falha em `endSession` e nada é apagado (CA-35). Dois passos para chegar ao aviso, mas nenhum dado perdido (Q16).
- **`navigator.onLine` mente para "offline":** raro; bloqueia uma saída que daria certo. Aceito: o aviso pede para conectar e um novo toque refaz a checagem.
- **Rede cai entre a checagem e o logout:** sem janela de perda, porque nada é apagado antes da resposta do servidor.
- **Rede cai depois de o servidor encerrar e antes da resposta:** § 11.3 ("O que dá para garantir"). Os dados ficam; sessão provavelmente encerrada.
- **Rede cai depois do 204 e antes de o login carregar:** dados já apagados e sessão encerrada; o `sw.js` não acha a casca (caches apagados) e o navegador mostra a própria página sem conexão. Aceito.
- **Sessão expirada:** o proxy responde 401, tratado como `'ended'`; apaga e vai ao login (CA-34). Na Emenda 1, o motivo "Sua sessão expirou" continua.
- **Supabase fora e Vercel no ar:** `signOut` devolve erro → 503 → aviso "Não foi possível confirmar a saída"; nada apagado. Com o Auth fora, o proxy já responde 503 antes da rota (item seguinte).
- **Supabase Auth fora no proxy** (decisão da revisão de 2026-12-17): o `getUser` do `refreshSession` falha e o usuário vem nulo. Sem tratamento, `decideAccess` responderia 401 em `/api/*`, `endSession` leria `'ended'` e o aparelho apagaria tudo com a sessão ainda válida. O proxy passa a responder 503 em `/api/*` quando o erro não é de autenticação (`AuthRetryableFetchError`, status 0, ausente ou ≥ 500) e mantém 401 para sessão ausente, expirada ou inválida (4xx); páginas não mudam (vão ao login). Efeito colateral desejado: o envio da Emenda 1 passa a contar a falha como indisponibilidade ("Não foi possível enviá-las agora"), não como "Sua sessão expirou".
- **Outra aba sai durante o `endSession`:** a outra aba já apagou; esta recebe 204 ou 401 e apaga de novo (inofensivo).
- **Sem JavaScript e sem rede:** o `POST` do formulário não sai e o navegador mostra a própria página sem conexão; não há dado offline sem JavaScript. Fora do nosso controle.
- **Sem JavaScript com rede:** inalterado (CA-38).

### 11.7 Textos da interface
| Situação | Texto |
|---|---|
| Botão durante a saída | "Saindo…" |
| Aviso: sem conexão (`navigator.onLine` falso ou `'offline'`) | "Você está sem conexão. Conecte-se à internet para sair; nada foi apagado deste aparelho." |
| Aviso: falha ou prazo (`'failed'`) | "Não foi possível confirmar a saída. Tente de novo; nada foi apagado deste aparelho." |
| Confirmação, motivo `unavailable` (era "…cancele para tentar de novo com internet.") | "Não foi possível enviá-las agora; cancele para tentar de novo." (singular "enviá-la") |
| Confirmação, motivo `timeout` (era "…com internet.") | "O envio não terminou a tempo; cancele para tentar de novo." |

### 11.8 Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `endSession` com `fetch` falso (204, 401, 403, 503, rejeição, prazo com relógio falso); rota com cliente do Supabase falso (origem, 204, 503, `no-store`); textos novos | CA-33, CA-34, CA-37 |
| Componente | `LogoutButton`: `navigator.onLine` falso sem requisição; ordem `endSession` → `clearOfflineData` → navegação; nada apagado em `'offline'` e `'failed'`; diálogo fecha e aviso aparece; duplo toque em `leaving`; novo toque limpa o aviso | CA-31 a CA-36 |
| Integração | Rota com Supabase local: depois do 204, a mesma sessão recebe 401 em `/api/review/snapshot` | CA-37 |
| E2E (Chromium) | Jornada 11: offline com 2 pendentes → "Sair" → aviso, sem "Algo deu errado", "2 revisões aguardando envio" depois de reconectar; `page.route` abortando `/api/auth/logout` → aviso e dados intactos; com rede, "Sair" → login, IndexedDB e caches vazios; axe e 360 px com o aviso; sem JavaScript | CA-31, CA-32, CA-34, CA-35, CA-38 |
| pgTAP | Nenhum | — |

Checklist manual (doc 07, Android e iOS instalados): modo avião → "Sair" → aviso e nada apagado; voltar a rede → "Sair" → login.

### 11.9 Mudanças propostas nos docs (só depois da aprovação)
- **Doc 02, § Segurança:** "…apaga os dados offline do aparelho (IndexedDB e caches `gabarita-*`) **depois de o servidor confirmar o fim da sessão**; sem conexão com o servidor, a saída é recusada com aviso e nada é apagado…".
- **Doc 07:** casos-limite do "Sair" (offline, servidor inalcançável, prazo, 401 como encerrada) e o item do checklist manual; jornada 11 com os casos da § 11.8.
- **SPEC-021 CA-16 e CA-26:** trocar "antes de encerrar a sessão" e a ordem `clearOfflineData` → `logout` pela ordem desta emenda.

### 11.10 Perguntas em aberto da emenda
Nenhuma bloqueia se valer a recomendação; a emenda precisa da aprovação do dono.

| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q15 | Como garantir que nada seja apagado se a sessão não terminar | (a) inverter a ordem com uma rota `POST /api/auth/logout` chamada por `fetch`: o servidor encerra, o aparelho apaga depois; (b) inverter a ordem chamando a Server Action direto do cliente, sem `redirect`; (c) manter a ordem e só testar a conexão antes (um `HEAD` qualquer) | **(a)**: `fetch` tem falha clara (rejeição, status, `AbortController` para o prazo); a Server Action não aceita prazo, e remover cookies nela leva o Next a re-renderizar o layout, que chama `redirect(LOGIN_ROUTE)` sem sessão; a navegação pode acontecer antes de o cliente apagar os dados (comportamento a confirmar, não verificado); (c) deixa a janela "rede cai entre a checagem e o logout", em que os dados somem e a sessão fica. Custo de (a): uma rota a mais e dois caminhos de saída (rota com JavaScript, ação sem) | Não |
| Q16 | Confirmação da Emenda 1 quando o envio falhou por falta de rede, mas `navigator.onLine` diz "online" | (a) manter a confirmação; "Sair e apagar" falha em `endSession` e mostra o aviso, sem apagar; textos dos motivos sem "com internet"; (b) separar `'offline'` (requisição rejeitada) de `'unavailable'` (503) em `sendEvents` e, no primeiro caso, ir direto ao aviso, sem confirmação; muda `SyncFailureReason`, `UnsentReason` e o contrato `LeaveCheck` (passa a poder bloquear) | **(a)**: o caso comum (modo avião, o do teste) já é pego por `navigator.onLine` antes da confirmação; o que sobra é raro, e (a) não perde dado nem muda contratos. (b) poupa um passo nesse caso raro | Não |
| Q17 | Prazo do `POST /api/auth/logout` | 5 s, 10 s | **10 s**, igual ao envio (Q11): `signOut` é rápido; o prazo só serve para não prender a pessoa num servidor parado | Não |
| Q18 | Onde mostrar o aviso de saída recusada | (a) `Notice` de erro logo abaixo de "Sair", na área `.gb-shell__actions` (no celular, dentro do menu, reaberto se preciso); (b) diálogo informativo com um botão "Entendi" | **(a)**: é o padrão de aviso do design system, não interrompe e fica ao lado do botão que a pessoa vai tocar de novo; (b) exigiria um diálogo de um botão só, que não existe no design system | Não |
