# 02 — Arquitetura

## Visão geral

```mermaid
flowchart LR
  U[Navegador] --> N[Next.js na Vercel]
  N -->|supabase-js + RLS| S[(Supabase Postgres)]
  N -->|modo API, futuro| F[Função serverless]
  F -->|chave em variável de ambiente| A[API do Claude]
  U -. modo manual: copiar/colar .-> C[Chat do Claude]
```

| Camada | Escolha | Observação |
|---|---|---|
| Front-end e servidor | Next.js na Vercel (plano Hobby) | Custo zero |
| Banco e autenticação | Supabase (plano gratuito) | Postgres + Auth + RLS |
| Revisão espaçada | `ts-fsrs` | Implementação de referência do FSRS em TypeScript |
| Uso no celular | PWA instalável; offline só da fila de revisão | ADR-024, ADR-027 |
| Mapas mentais | Markmap | Gera o mapa a partir do Markdown do resumo |
| IA | Modo manual por padrão | Ver ADR-002 |

## Celular e revisão sem conexão (SPEC-021)

- **Instalação:** `src/app/manifest.ts` (servido em `/manifest.webmanifest`) com início em `/review` e ícones em `public/brand/`.
- **Service worker** (`public/sw.js`, escrito à mão, registrado só no build de produção): guarda num cache versionado `gabarita-offline-<carimbo>` apenas o documento `/review/offline` e os arquivos de `/_next/static/` que ele referencia. Navegação sem rede redireciona para essa casca (`?from=other` fora de `/review`). Nada de `/review`, `/api/*` ou de outra tela é guardado. Sai com `Cache-Control: no-cache` e CSP própria.
- **Casca offline** (`/review/offline`): sem dado pessoal no HTML. A fila vem do retrato guardado no IndexedDB (até o fim de amanhã em Brasília, no máximo 100 cartões) e usa o mesmo domínio da revisão online.
- **Rotas** (`src/app/api/review/`): `GET /api/review/snapshot` e `POST /api/review/sync`. São Route Handlers, e não Server Actions, porque a URL sobrevive a uma implantação e uma casca antiga continua podendo chamá-las. O navegador não usa o cliente do Supabase.
- O servidor é a autoridade: recalcula o FSRS e só grava se o cartão não mudou desde o retrato.

## Restrições do plano gratuito do Supabase

- Projeto pausa após 7 dias sem uso. Com estudo diário, isso não ocorre; se ocorrer, o runbook de implantação descreve a reativação.
- Sem backup automático e sem download de backup pelo painel. **Ação:** rotina semanal manual com `npm run backup` (`supabase db dump`), mais um backup antes de cada migração aplicada no remoto, com cópia criptografada no Google Drive e ensaio de restauração periódico. Ver [operacao/backup-e-restauracao.md](operacao/backup-e-restauracao.md) e o ADR-008.
- Limites do plano: 500 MB de banco e 2 projetos ativos no Supabase; uso não comercial na Vercel Hobby. Para um usuário, a folga é grande.

## Implantação

- **Regiões:** Supabase em `sa-east-1` (São Paulo) e funções da Vercel em `gru1` (`vercel.json`), juntos, para o banco ficar perto da função. Se o plano Hobby não permitir escolher a região, o plano B é Supabase em `us-east-1` e funções em `iad1` (SPEC-002, P-1).
- **Código:** a Vercel implanta automaticamente só a `main`, pela integração Vercel–GitHub; não há previews por PR. A `main` só recebe merge por pull request com o check `verify` verde, que reúne análise estática, testes unitários, build, pgTAP, integração e E2E, os três últimos com um Supabase local criado no runner (ADR-029). Reversão pelo "Promote" da implantação anterior no painel da Vercel.
- **Banco:** as migrações são aplicadas no remoto pelo dono do projeto, da máquina local, com `npm run db:push` (guardas e confirmação digitando o identificador do projeto), antes do merge, e conferidas com `npm run db:test:remote`. O GitHub Actions não aplica migração nem tem segredo de banco (repositório público). A homologação é o Supabase local.
- **Variáveis:** na Vercel entram `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (públicas) e `CRON_SECRET` (só servidor, sem `NEXT_PUBLIC_`; a Vercel a envia como `Authorization: Bearer` nas chamadas do cron). A senha do banco remoto vive no gerenciador de senhas e na sessão do terminal.
- **Ping diário:** o cron do `vercel.json` (`0 9 * * *`) chama `/api/keepalive`, rota aberta que exige `CRON_SECRET` e executa `keepalive()` no banco com a chave publicável, para o Supabase Free não pausar o projeto por 7 dias sem uso (SPEC-007).
- **Verificação:** `npm run check:prod` confere, sem credenciais, redirecionamento, cabeçalhos, cadastro desligado, leitura anônima negada nas tabelas e escrita anônima negada nas de referência. Roda sozinho depois de cada publicação (`.github/workflows/check-production.yml`) e abre a issue "Falha em produção" se algo falhar (SPEC-025, ADR-030).
- **Aprovação:** mudança em código que roda com privilégio (workflows, scripts, dependências, migrações, pgTAP) tem o dono no `.github/CODEOWNERS`. O agente usa um GitHub App sem administração, com token de 1 hora (`npm run agent:login`, SPEC-025, ADR-030). A exigência passa a valer com a configuração da seção 10 do runbook.
- Passo a passo em [operacao/implantacao.md](operacao/implantacao.md); decisão em [ADR-008](adr/ADR-008-implantacao-e-backup-locais.md).

## Modos de IA

Toda funcionalidade de IA passa por uma interface única, e o modo configurado escolhe a implementação (ver ADR-002):

| Modo | Comportamento |
|---|---|
| `desligado` | Funções de IA ficam ocultas |
| `manual` | A plataforma gera o prompt; o usuário cola no chat do Claude e importa a resposta |
| `api` | Função serverless chama a API do Claude (não implementado no MVP) |

Cada interação fica registrada em `ai_requests`, com prompt, resposta bruta e status.

No modo `manual`, as instruções podem vir de uma skill versionada em `ai/skills/` (ADR-022): a plataforma gera o pacote de entrada e importa a saída, validada como qualquer resposta colada. O tutor de erros (SPEC-018) funciona assim.

A extração de provas é a exceção: skill do Claude Code em `.claude/skills/exam-extractor/`, que só prepara arquivos na pasta privada do banco, sem registro em `ai_requests`; a carga é pelo script do dono (SPEC-016, ADR-026, ADR-028).

## Segurança

- **Chaves de API** nunca no front-end nem no repositório; apenas em variável de ambiente do servidor.
- **RLS** ativa em todas as tabelas (ver ADR-014, que substitui o ADR-005).
- **Rotas `/api/*`:** sem sessão respondem 401 em JSON, sem redirecionar para o login (exceto as de `OPEN_ROUTES`); com o Supabase Auth fora (falha de rede ou erro 5xx), o proxy responde 503 em vez de 401, para uma falha do servidor não parecer sessão encerrada (SPEC-021, Emenda 2). As de `/api/review/*` e `/api/auth/logout` usam `Cache-Control: no-store`; o `POST` recusa `Origin` ausente ou de outro site (403). `/api/review/sync` também recusa tipo que não seja `application/json` (415); `/api/auth/logout` não exige, porque não tem corpo.
- **Dados no aparelho:** só o retrato e as revisões pendentes, no IndexedDB. Sair da conta apaga os dados offline do aparelho (IndexedDB e caches `gabarita-*`) **depois de o servidor confirmar o fim da sessão** (`POST /api/auth/logout`, com conferência de origem); sem conexão com o servidor, a saída é recusada com aviso e nada é apagado (SPEC-021, Emenda 2). Antes, tenta enviar as revisões pendentes e, se sobrar alguma, pede confirmação (Emenda 1). Sem JavaScript, o formulário posta na Server Action `logout`. Dados de outra conta são apagados ao abrir a revisão com rede.
- **Senha do banco** usada só na sessão do terminal, por scripts locais (migração, backup e carga do banco de questões, ADR-008 e ADR-026). A chave `service_role` do Supabase não é usada, na aplicação nem nos scripts.
