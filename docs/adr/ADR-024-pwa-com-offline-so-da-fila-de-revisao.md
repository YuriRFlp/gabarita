# ADR-024 — PWA com offline só da fila de revisão e sincronização idempotente

**Status:** aceito, substituído em parte pelo [ADR-027](ADR-027-casca-offline-e-trava-pela-base-na-fila-offline.md) (itens 2, 4 e 6) · **Data:** 2026-11-30 · **Origem:** [SPEC-021](../specs/SPEC-021-revisao-no-celular-pwa.md)

## Contexto
O dono quer revisar cartões no celular, inclusive sem conexão (ônibus, metrô), com o Gabarita instalado na tela inicial. A aplicação é Next.js 16 (App Router), renderizada no servidor, com sessão do Supabase em cookies (`@supabase/ssr`), `proxy.ts` que barra quem não tem sessão e RLS como única autorização (ADR-005). Não há cliente do Supabase no navegador. O ADR-001 descartou IndexedDB como **armazenamento principal**; aqui ele seria só um cache temporário.

A documentação do Next 16 (`node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md` e `offline-support.md`) diz: o manifesto sai de `app/manifest.ts`; `experimental.useOffline` só cobre navegação suave e Server Actions (recarregar a página sem rede falha); para offline completo é preciso service worker, e a própria documentação cita o Serwist como opção.

## Decisão
1. **Escopo do offline:** só a fila de revisão (`/review`). O resto da aplicação exige rede e mostra o aviso de sem conexão.
2. **Service worker escrito à mão** (`public/sw.js`, poucas dezenas de linhas), com três regras: arquivos de `/_next/static/` com *cache-first* (são imutáveis); o documento de `/review` com *network-first* e cópia em cache; nada mais é guardado (nenhuma resposta de rota de dados, nenhuma página com dado pessoal). Cabeçalho `Cache-Control: no-cache` para `/sw.js`.
3. **Dados offline em IndexedDB**, não no Cache Storage: um retrato da fila (próximos cartões vencidos, com frente, verso ou questão, e os parâmetros FSRS do usuário), o `userId` dono do retrato e a fila de eventos pendentes.
4. **Servidor como autoridade do FSRS.** Offline, o cliente calcula o próximo estado só para a tela, com o mesmo domínio puro. Ao reconectar, envia **eventos** (`id` uuid gerado no cliente, `cardId`, `rating`, `reviewedAt`) para um Route Handler (`POST /review/sync`) que valida com Zod, recalcula o estado com `ts-fsrs` a partir do estado gravado e escreve `review_logs` e `cards` numa função SQL `security invoker` (ADR-021).
5. **Idempotência:** o `id` do evento é o `review_logs.id`; reenviar o mesmo evento não grava nada de novo (`on conflict (id) do nothing`) e devolve o mesmo resultado.
6. **Regra de conflito:** por cartão, os eventos são aplicados em ordem de `reviewedAt`. Evento com `reviewedAt` menor ou igual ao `cards.last_review` gravado (o cartão foi revisado depois, em outro aparelho) é **recusado**: não grava log nem muda o cartão, e volta como "revisão ignorada" na resposta, contada na tela. Sem "último a chegar vence" e sem mesclagem.
7. **Segurança:** nenhuma chave além da publicável chega ao navegador (e a fila nem a usa: sincroniza pelo servidor, com a sessão em cookie e a RLS de `cards` e `review_logs`). Sair da conta apaga o IndexedDB e o Cache Storage do Gabarita; retrato de outro `userId` é apagado ao abrir. `/manifest.webmanifest`, `/sw.js` e os ícones ficam fora do `proxy.ts`.

## Alternativas consideradas
- **Serwist** (`@serwist/next`): pré-cache gerado no build, estratégias prontas, citado na documentação do Next. Custa uma dependência com integração própria no build (Turbopack e webpack têm caminhos diferentes) e um pré-cache que tende a guardar mais do que a fila; para duas regras de cache, o ganho não paga o acoplamento. Reavaliar se o offline crescer para além da revisão.
- **`next-pwa`:** sem manutenção ativa e preso ao webpack.
- **Só `experimental.useOffline` do Next:** sem service worker, recarregar ou abrir o app instalado sem rede falha; não atende ao pedido. Pode complementar (aviso de conexão) no resto da aplicação.
- **Sincronizar pelo cliente do Supabase no navegador** (chave publicável + cookie de sessão): funcionaria com a RLS, mas cria um segundo caminho de escrita fora de `data/` e põe o cálculo do FSRS no cliente como autoridade.
- **Cliente como autoridade do estado** (envia o cartão já recalculado): mais simples no servidor, mas confia em dado do cliente e diverge se a versão do domínio mudar entre o offline e a sincronização.
- **"Último a chegar vence" no conflito:** perde a revisão mais recente feita no outro aparelho.
- **Mesclar reaplicando todos os eventos em ordem cronológica a partir do último estado comum:** correto em teoria, mas exige reconstruir o cartão a partir do histórico; para um usuário com dois aparelhos, o conflito é raro e recusar com aviso basta.

## Consequências
- Primeira rota com Route Handler de escrita e primeira lógica no navegador além de componentes; o doc 06 ganha a regra de que a sincronização passa por `actions/`/rota e `data/`, nunca por cliente do Supabase no navegador.
- A fila offline só existe depois do módulo 3 (revisão espaçada); esta decisão espera por ele.
- O Playwright testa registro do service worker, offline e sincronização no Chromium; a instalação na tela inicial (prompt do sistema) não é verificável por ele e fica no checklist manual.
- Safari pode apagar dados de sites não usados por dias; eventos não sincronizados se perderiam. Mitigação: sincronizar ao reconectar e ao abrir, e mostrar "N revisões aguardando envio".
