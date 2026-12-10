# SPEC-012 — Revisão no celular como PWA, com fila offline

**Status:** aprovada · **Criada:** 2026-11-30 · **Atualizada:** 2026-11-30
**Módulo:** `src/app/manifest.ts`, `public/sw.js`, `src/modules/review` (fila offline e sincronização), `src/proxy.ts`, `src/modules/auth` · **ADRs relacionados:** ADR-001, ADR-003, ADR-005, ADR-010, ADR-015, [ADR-018](../adr/ADR-018-pwa-com-offline-so-da-fila-de-revisao.md) (proposto)

## 1. Objetivo
Instalar o Gabarita na tela inicial do celular e revisar a fila de cartões sem conexão, com as revisões registradas no aparelho e sincronizadas ao voltar a rede, sem duplicar e sem perder a revisão feita em outro aparelho.

## 2. Regras de origem
| Regra | Origem | Interpretação |
|---|---|---|
| Fila de revisão, notas 1 a 4, `cards` e `review_logs` | doc 04 § Revisão (FSRS); ADR-003 | **Depende do módulo 3**, que não existe (`src/modules` só tem `auth`, `settings`, `topics`; `ts-fsrs` não instalado). Esta spec só pode ser implementada depois dele (pergunta Q1). |
| Teto de intervalo pela data da prova | SPEC-010 | O retrato offline leva a data da prova; o servidor aplica o teto ao sincronizar. |
| RLS como única autorização | ADR-005 | `review_logs` tem RLS pelo dono do cartão (`owner_review_logs`, via `cards.user_id`); a sincronização usa o cliente do servidor com a sessão do cookie. |
| Só a URL e a chave publicável no navegador | doc 06 § Segurança | A fila offline nem usa a chave: sincroniza pelo servidor. |
| Escrita atômica em várias linhas por função SQL | ADR-015 | `apply_review_events`. |
| Mobile-first, AA, ícones da marca | doc 06 § Interface; doc 05; `public/brand/` | Ícones novos entram em `design/` e `public/brand/` antes do código (§ 5.4). |

## 3. Escopo
**Dentro:**
- Manifesto (`app/manifest.ts`): nome "Gabarita", `short_name` "Gabarita", `start_url` `/review`, `display` `standalone`, `lang` `pt-BR`, `theme_color` e `background_color` dos tokens (§ 5.4), ícones 192, 512 e 512 *maskable*.
- Service worker à mão (`public/sw.js`), conforme ADR-018; registro só em produção e em `/review`.
- `proxy.ts` e `decideAccess`: `/manifest.webmanifest`, `/sw.js` e os ícones ficam fora do controle de sessão (hoje o `matcher` só exclui `brand/` e extensões de imagem; `/sw.js` e o manifesto seriam redirecionados para o login).
- Retrato da fila em IndexedDB: `GET /review/offline-snapshot` (Route Handler) devolve os próximos cartões vencidos até amanhã ao fim do dia (limite [100]), com frente/verso ou a questão, os parâmetros FSRS do usuário e a data da prova.
- Revisão offline: tela de revisão lê do IndexedDB quando sem rede, grava eventos pendentes, mostra "N revisões aguardando envio".
- Sincronização: `POST /review/sync` com os eventos; idempotente; conflito pela regra do ADR-018; ao reconectar, ao abrir a fila e por botão "Enviar agora".
- Limpeza: sair da conta apaga IndexedDB e Cache Storage; retrato de outro usuário é apagado ao abrir.

**Fora:**
- Offline de qualquer outra tela (prática, mapa, discursivas).
- Notificações *push*.
- Criar ou editar cartão offline.
- Funcionar sem nunca ter aberto `/review` com rede.

## 4. Critérios de aceite
| # | Dado / Quando / Então | Teste |
|---|---|---|
| CA-1 | `GET /manifest.webmanifest` sem sessão responde 200 com `name`, `short_name`, `start_url = "/review"`, `display = "standalone"`, `lang = "pt-BR"`, `theme_color`, `background_color` e os três ícones (192, 512, 512 com `purpose: "maskable"`), todos respondendo 200 com o tamanho declarado. `GET /sw.js` sem sessão responde 200, `Content-Type` JavaScript e `Cache-Control: no-cache`. | E2E · unitário (`decideAccess`) |
| CA-2 | Com sessão, abrir `/review` registra o service worker (escopo `/`) e baixa o retrato para o IndexedDB, com o `userId`. | E2E (Chromium) |
| CA-3 | Sem rede (`context.setOffline(true)`), recarregar `/review` mostra a casca e o primeiro cartão do retrato; avaliar 3 cartões grava 3 eventos pendentes (uuid, `cardId`, `rating`, `reviewedAt`) e mostra "3 revisões aguardando envio". Qualquer outra rota sem rede mostra "Sem conexão: só a revisão funciona offline". | E2E (Chromium) |
| CA-4 | Ao reconectar, a fila envia os eventos; o banco passa a ter 3 linhas novas em `review_logs` com os mesmos `id` e os `cards` atualizados pelo FSRS do servidor; o contador some. | E2E · integração |
| CA-5 | Idempotência: reenviar o mesmo lote não cria linhas nem muda `cards`; a resposta lista os 3 como `already_applied`. | integração · pgTAP |
| CA-6 | Conflito: dado um cartão revisado no servidor às 10h00 e um evento offline do mesmo cartão às 09h30, o evento é recusado (`stale`), sem log e sem mudar o cartão; a tela mostra "1 revisão ignorada: o cartão foi revisado em outro aparelho". Eventos do mesmo cartão são aplicados em ordem de `reviewedAt`, mesmo chegando fora de ordem. | unitário (`reconcileReviewEvents`) · pgTAP |
| CA-7 | Validação do lote (Zod): até 200 eventos, `id` e `cardId` uuid, `rating` de 1 a 4, `reviewedAt` ISO não mais que 5 minutos no futuro e não antes do `due` anterior ao retrato menos 30 dias; inválido → 400 com mensagem; sem sessão → 401 e os eventos ficam pendentes, com o aviso "Entre de novo para enviar as revisões". Cartão de outro usuário → evento `not_found` (a RLS esconde), sem erro 500. | unitário · integração |
| CA-8 | Sair da conta apaga o banco IndexedDB do Gabarita e o Cache Storage; entrar com outro usuário e abrir `/review` não mostra nada do anterior (retrato com `userId` diferente é apagado). Eventos pendentes de outro usuário são descartados com aviso. | E2E · unitário |
| CA-9 | O service worker não guarda nenhuma resposta além de `/_next/static/*` e do documento `/review`: o teste lista o Cache Storage depois de navegar por `/topics`, `/questions` e `/settings` e não encontra essas rotas. | E2E (Chromium) |
| CA-10 | Fila local (`offlineQueue`): adicionar, listar pendentes, marcar enviados por `id`, sobreviver a recarga; o próximo cartão exibido offline vem do retrato menos os já avaliados; estado calculado no cliente só para a tela. | unitário |

## 5. Design técnico

### 5.1 Arquivos por camada
| Camada | Arquivo | Criar/Alterar | Responsabilidade |
|---|---|---|---|
| domain | `src/modules/review/domain/offline-sync.ts` (+ teste) | Criar | `reconcileReviewEvents` (ordem, `stale`, `already_applied`), tipos de evento e retrato |
| domain | `src/modules/review/domain/offline-queue.ts` (+ teste) | Criar | Operações puras sobre a fila local (CA-10) |
| data | `src/modules/review/data/review-sync-repository.ts` (+ `.int.test.ts`) | Criar | Ler cartões e estado; `applyReviewEvents` (`rpc`); retrato |
| actions | `src/modules/review/actions/review-sync-schema.ts` (+ teste), `sync-review-events.ts`, `get-offline-snapshot.ts` (+ `.int.test.ts`) | Criar | Zod; recalcula FSRS no servidor (com teto da SPEC-010); leitor do retrato |
| components | `OfflineReviewProvider.tsx`, `PendingSyncNotice.tsx`, `OfflineNotice.tsx` (+ testes); `src/shared/utils/idb.ts` (IndexedDB sem dependência) | Criar | Cliente: retrato, fila, envio |
| app | `src/app/manifest.ts`; `src/app/review/offline-snapshot/route.ts`, `review/sync/route.ts` (no grupo `(app)`) | Criar | Manifesto; Route Handlers finos |
| app | `public/sw.js`; `next.config.ts` (cabeçalhos de `/sw.js`) | Criar/Alterar | ADR-018 |
| proxy | `src/proxy.ts`, `src/modules/auth/domain/decide-access.ts` (+ teste) | Alterar | Rotas públicas do PWA (CA-1) |
| auth | ação de sair | Alterar | Limpar IndexedDB e caches no cliente antes de redirecionar (CA-8) |
| design | `design/` e `public/brand/gabarita-app-icon-192.png`, `gabarita-app-icon-maskable-512.png` | Criar | Ícones (§ 5.4) |
| banco | `supabase/migrations/<timestamp>_review_sync.sql`, `supabase/tests/review_sync.test.sql` | Criar | § 5.3 |
| testes | `tests/e2e/journey-11-offline-review.spec.ts`, `tests/e2e/pages/ReviewPage.ts` | Criar | CA-1 a CA-4, CA-8, CA-9 |

### 5.2 Contratos
```ts
// review/domain/offline-sync.ts
export type ReviewEvent = { id: string; cardId: string; rating: 1 | 2 | 3 | 4; reviewedAt: Date };
export type StoredCardState = { id: string; lastReview: Date | null; /* FSRS columns */ };
export type EventOutcome =
  | { id: string; status: 'apply'; cardId: string }
  | { id: string; status: 'stale' | 'already_applied' | 'not_found' };
/** Orders events per card by reviewedAt; stale = reviewedAt <= stored lastReview (ADR-018). */
export function reconcileReviewEvents(
  events: ReadonlyArray<ReviewEvent>,
  cards: ReadonlyMap<string, StoredCardState>,
  existingLogIds: ReadonlySet<string>,
): ReadonlyArray<EventOutcome>;

// review/actions/review-sync-schema.ts
export const reviewSyncSchema = z.strictObject({
  events: z.array(z.strictObject({
    id: z.uuid(), cardId: z.uuid(), rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    reviewedAt: z.iso.datetime(),
  })).min(1).max(200),
});
export type SyncResponse = { results: ReadonlyArray<{ id: string; status: 'applied' | 'stale' | 'already_applied' | 'not_found' }> };
```
O servidor, para cada evento `apply`, calcula o novo estado com `ts-fsrs` (mesmo domínio do módulo 3, `now` = `reviewedAt`, teto da SPEC-010) e envia à função o log e o estado já calculados.

### 5.3 Banco
Sem tabela nova. Migração `<timestamp>_review_sync.sql`:
- Função `apply_review_events(p_events jsonb) returns table (id uuid, status text)` (ADR-015, `security invoker`): por evento, `insert into review_logs (id, …) values (…) on conflict (id) do nothing`; se inseriu, `update cards set … where id = card_id and (last_review is null or last_review < reviewed_at)`; se o `update` não atingiu linha, desfaz aquele log e devolve `stale`. Toda a chamada numa transação.
- `review_logs.id` já é uuid com padrão; o cliente passa o próprio. A RLS `owner_review_logs` (via `cards`) e `owner_cards` valem.
- pgTAP: permissão, idempotência, `stale`, cartão alheio invisível, desfazer tudo em erro.

### 5.4 Interface e marca
- **Ícones:** `public/brand/` tem só `gabarita-app-icon-512.png` e SVGs; o ícone tem cantos arredondados (`rx=14`) com fundo transparente fora deles, o que não serve como *maskable* (a máscara do sistema mostraria os cantos vazios). Faltam: PNG 192 × 192 e PNG 512 × 512 *maskable* com fundo `#22309A` sangrando até a borda e o símbolo dentro da zona segura (círculo central de 80%). Feitos em `design/` antes do código (doc 05).
- **Cores do manifesto:** `theme_color` = token `ink` do tema claro (`#22309a`, a cor da marca e do ícone), `background_color` = token `paper` do tema claro (`#fcfcfa`). O manifesto não acompanha o tema escuro (limitação do formato); a barra do sistema no tema escuro usa `<meta name="theme-color" media="(prefers-color-scheme: dark)">` com o `paper` escuro.
- **Tela `/review`:** a mesma do módulo 3, mais `PendingSyncNotice` ("3 revisões aguardando envio" com "Enviar agora") e `OfflineNotice` ("Sem conexão: revisando o que foi baixado em <hora>"); resultado da sincronização em `role="status"`.
- **Checklist manual (no PR):** instalar no Android (Chrome) e no iOS (Safari, "Adicionar à Tela de Início"); abrir instalado em modo avião; revisar; reconectar; conferir.

### 5.5 Mudanças propostas nos docs (aplicadas só após aprovação)
- **Doc 02:** linha na tabela de camadas "Uso no celular: PWA instalável; offline só da fila de revisão (ADR-018)"; § Segurança: "Sair da conta apaga os dados offline do aparelho".
- **Doc 03:** função `apply_review_events`; `review_logs.id` pode vir do cliente (idempotência).
- **Doc 04, § Revisão (FSRS):** "Revisões feitas sem conexão valem como as demais e são enviadas ao reconectar. Se o cartão tiver sido revisado depois em outro aparelho, a revisão offline é ignorada e o dono é avisado."
- **Doc 06:** em § Estrutura de pastas, `public/sw.js` e Route Handlers de sincronização; regra "nada de cliente do Supabase no navegador; sincronização pelo servidor".
- **Doc 07:** jornada 11 (revisão offline); o que o Playwright verifica e o que fica no checklist manual (§ 6).
- **Doc 08:** retrato offline → offline snapshot; evento de revisão → review event; revisão pendente → pending review; sincronização → sync; revisão ignorada (conflito) → stale review; service worker; manifesto → manifest.

## 6. Plano de testes
| Nível | O que cobre | Critérios |
|---|---|---|
| Unitário | `reconcileReviewEvents` (ordem, `stale`, repetido, alheio), fila local, Zod, `decideAccess` com as rotas do PWA | CA-1, CA-6, CA-7, CA-10 |
| Integração | `POST /review/sync` e retrato contra o Supabase local (aplica, idempotente, 401, alheio) | CA-4, CA-5, CA-7 |
| pgTAP | `review_sync.test.sql` | CA-5, CA-6 |
| E2E (Chromium) | Jornada 11: manifesto e ícones; SW registrado (`page.evaluate(() => navigator.serviceWorker.ready)`); `context.setOffline(true)`, recarregar, revisar, ver pendentes; reconectar e conferir `review_logs` pelo banco; logout limpa IndexedDB e caches; Cache Storage sem rotas pessoais | CA-1 a CA-4, CA-8, CA-9 |
| Manual | Instalação real (Android e iOS), modo avião | — |

**O que o Playwright consegue sobre "instalar":** verifica os pré-requisitos (manifesto válido servido, ícones com os tamanhos, service worker ativo controlando a página, contexto seguro em `localhost`) e o comportamento offline no Chromium. Não verifica o aviso de instalação do navegador (`beforeinstallprompt` não é disparado de forma confiável em modo automatizado), a instalação de fato nem o Safari do iOS (o WebKit do Playwright não instala PWAs). Por isso o checklist manual.

## 7. Riscos e alternativas descartadas
- **Safari apaga armazenamento** de sites pouco usados: eventos pendentes se perderiam; envio ao reconectar e ao abrir, contador visível.
- **Sessão expira offline:** os eventos ficam pendentes até o novo login do mesmo usuário (CA-7, CA-8).
- **Retrato desatualizado:** cartões revisados em outro aparelho depois do retrato viram `stale` (aviso); o retrato é refeito a cada abertura com rede.
- **Casca em cache com dado pessoal:** o documento `/review` guardado não pode trazer dado do usuário no HTML (a fila vem do IndexedDB); o `revisor-codigo` confere; CA-9 testa as outras rotas.
- **Versão do domínio diferente** entre o cliente offline e o servidor: o servidor recalcula, então só a tela pode ficar diferente do gravado.
- Descartadas (ver ADR-018): Serwist, `next-pwa`, só `useOffline`, cliente do Supabase no navegador, cliente como autoridade, último a chegar vence, mesclagem completa.

## 8. Perguntas em aberto

> **Respondidas pelo dono em 2026-11-30.** Vale a recomendação em todas. Pela Q1, o offline só começa depois do módulo 3; a entrega antecipada só do manifesto não foi pedida.
| # | Pergunta | Opções | Recomendação | Bloqueia? |
|---|---|---|---|---|
| Q1 | Esta spec depende do módulo 3, que não está na ordem pedida. Quando? | (a) especificar o módulo 3 antes e implementar esta spec depois dele; (b) entregar agora só manifesto e ícones (instalável, sem offline) | **(a)** para o offline; **(b)** pode ser uma entrega pequena e imediata se o dono quiser o ícone na tela inicial já | **Sim** (ordem) |
| Q2 | Tamanho do retrato? | 50, 100, 200 cartões | **100**, até o fim de amanhã: cobre um dia de fila com folga | Não |
| Q3 | `start_url` do app instalado? | `/` ou `/review` | **`/review`**: o motivo de instalar é revisar | Não |
| Q4 | Eventos pendentes de outro usuário ao trocar de conta: descartar? | (a) descartar com aviso; (b) guardar até o dono voltar | **(a)**: uso pessoal; guardar dados de outra conta no aparelho é pior | Não |

## 9. Histórico
| Data | Mudança |
|---|---|
| 2026-11-30 | Criação (rascunho) pelo `arquiteto`. |
| 2026-11-30 | Perguntas respondidas e spec aprovada pelo dono. |
