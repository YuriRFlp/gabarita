<img src="public/brand/gabarita-logo.svg" alt="Gabarita" width="280">

# Gabarita

**Plataforma de estudos para concursos de TI em tribunais.**

O Gabarita é uma plataforma web para preparação para concursos de **Analista Judiciário — Tecnologia da Informação**, com foco nos tribunais de Minas Gerais (TRT-3, TRF-6, TJMG) e depois do Sudeste. A estrutura já é multiusuário (cada conta isolada pela RLS, com exclusão em cascata), mas o cadastro continua fechado: as contas são criadas só pelo dono (ADR-014).

O princípio central: em concurso, o que conta é **o quanto você lembra na hora da prova**. Por isso a plataforma combina questões, revisão espaçada (FSRS) e um cronograma que se ajusta ao seu desempenho.

## Estado atual

Fundação da aplicação concluída ([SPEC-001](docs/specs/SPEC-001-fundacao-da-aplicacao.md)); implantação concluída ([SPEC-002](docs/specs/SPEC-002-implantacao.md), runbooks em `docs/operacao/`); três módulos do MVP em uso: Mapa do edital, Banco de questões e Revisão espaçada. Próximos passos: demais módulos.

| Item | Situação |
|---|---|
| Taxonomia e matriz de incidência (14 editais) | ✅ `data/catalog/` e `data/taxonomy/` |
| Schema do banco, RLS e testes pgTAP | ✅ `supabase/` |
| Identidade visual e design system (direção "Folha de prova", ADR-010) | ✅ `public/brand/`, `design/` |
| Fundação: Next.js, login, tema, casca, CI | ✅ SPEC-001 |
| Implantação (Vercel + Supabase remoto), backup e runbooks | ✅ SPEC-002 |
| Mapa do edital (módulo 01): lista, matriz de incidência e detalhe do assunto, com prioridade, domínio e urgência | ✅ SPEC-004 |
| Configurações: concurso-alvo, edital publicado, tema e pesos dos concursos na prioridade dos assuntos | ✅ SPEC-005 |
| Banco de questões (módulo 02): prática por assunto, resultados externos, cobertura e carga por script local | ✅ SPEC-006 e SPEC-022 |
| Revisão espaçada (módulo 03): cartões dos erros e fila diária em `/review` com FSRS | ✅ SPEC-023 |
| Revisão no celular: app instalável (PWA) e revisão sem conexão | ✅ SPEC-021 |
| Data da prova e reta final: aviso da fase e uma revisão garantida por cartão nas 4 semanas antes da prova | ✅ SPEC-019 |
| Tutor de erros: explicação das questões erradas e cartões de conceito, por skill do Claude | ✅ SPEC-018 |
| Preparação dos arquivos de prova (skill `exam-extractor` no Claude Code) | ✅ SPEC-016 |
| Demais módulos do MVP | ⏳ próximas specs |

## Conta de demonstração

Para conhecer as telas, acesse <https://gabarita-three.vercel.app> e entre com:

| E-mail | Senha |
|---|---|
| `test@gabarita.local` | `Teste@123456` |

É uma conta compartilhada: o que um visitante registra, os outros veem. Não guarde nela nada pessoal.

## Estrutura do repositório

```
src/app/              Rotas do Next.js (App Router)
src/modules/          Módulos por funcionalidade (domain, data, actions, components)
src/shared/           Design system (ui), clientes Supabase e utilitários
tests/                E2E (Playwright), regras de lint, segurança e CI
data/catalog/         Tribunais, concursos, cargos, bancas e rubricas em JSON (SPEC-008)
data/taxonomy/        Assuntos e subtópicos em JSON
design/               Tokens e estilos dos componentes
docs/                 Documentação do projeto (comece por docs/README.md)
public/brand/         Logo, símbolo e ícone do app
scripts/              Utilitários (seed, tokens, usuário de teste, migração, backup, checagem de produção)
supabase/             Configuração local, migrações, seed e testes pgTAP
```

## Como rodar localmente

Pré-requisitos: Node 26 (`nvm use`) e Docker.

```bash
npm ci
npm run db:start        # sobe o Supabase local (migrações + seed)
npm run env:local       # cria .env.local com a URL e a chave publicável locais
npm run e2e:user          # cria o usuário local test@gabarita.local
npm run dev               # http://localhost:3000
```

Variáveis de ambiente: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, ambas públicas e sujeitas à RLS, e `CRON_SECRET`, só no servidor (na Vercel; localmente só se for testar `/api/keepalive`), que protege a rota do ping diário. Nenhuma chave do Supabase com poder de administrador entra no código ou no `.env`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run lint` / `typecheck` / `format:check` | Qualidade estática |
| `npm test` | Testes unitários e de componente (sem Docker) |
| `npm run test:coverage` | Idem, com limite de 90% em `domain/` |
| `npm run test:int` | Integração contra o Supabase local |
| `npm run db:test` | Testes pgTAP (RLS, restrições, visões) |
| `npm run test:e2e` | Reseta o banco e roda o Playwright (desktop e celular) |
| `npm run env:local` | Cria `.env.local` a partir do Supabase local; não altera um que já exista |
| `npm run db:types` | Regenera os tipos do banco |
| `npm run tokens` | Regenera `tokens.css` a partir de `design/tokens.json` |
| `npm run seed:generate` | Regenera `supabase/seed.sql` a partir do JSON |
| `npm run catalog:check` | Confere os links e as datas de conferência do catálogo (com rede) |
| `npm run owner:targets -- --file <caminho>` | Grava os cargos-alvo do dono a partir de um arquivo local; `--dry-run` só mostra as fatias |
| `npm run agent:login` | Faz o `gh` e o `git` usarem o GitHub App do agente por 1 hora (precisa da configuração da seção 10 do runbook) |
| `npm run db:link -- <ref>` | Liga o repositório ao projeto Supabase remoto (uma vez por máquina) |
| `npm run db:push` | Aplica migrações e seed no remoto, com guardas e confirmação (precisa de `SUPABASE_DB_PASSWORD` na sessão) |
| `npm run db:test:remote` | pgTAP contra o remoto, depois do `db:push` |
| `npm run backup` | Exporta papéis, schema e dados do remoto para fora do repositório, com cópia criptografada |
| `npm run backup:verify -- <diretório>` | Ensaio de restauração de um backup no Supabase local |
| `npm run check:prod` | Checagem sem credenciais contra a produção |

Os comandos de implantação e backup rodam só na máquina do dono do projeto e exigem Docker. Procedimentos: [implantação](docs/operacao/implantacao.md), [catálogo](docs/operacao/catalogo.md) e [backup e restauração](docs/operacao/backup-e-restauracao.md). A URL de produção aparece neste repositório só na seção [Conta de demonstração](#conta-de-demonstração).

## Documentação

Veja [docs/README.md](docs/README.md). Runbooks de operação em [docs/operacao/](docs/operacao/).
