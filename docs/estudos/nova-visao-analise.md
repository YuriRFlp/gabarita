# Nova visão: planejador de estudos multiusuário para técnico e analista de TI em tribunais — análise da fase 1

**Status:** proposta para aprovação do dono · **Data:** 2026-12-03 · **Branch:** `docs/nova-visao-multiusuario`

Este documento é a primeira entrega do prompt "transformar o Gabarita em planejador de estudos multiusuário". Nesta fase não há código, migração nem mudança em dado. Ele reúne o inventário do que existe, as lacunas e contradições, as mudanças propostas nos docs, o plano de execução, as perguntas em aberto e os riscos. As decisões formais estão nos ADRs 014 a 019, em status `proposto`. Os planos por funcionalidade estão nas SPECs 007 a 014, em `rascunho`. O estudo da TEC Concursos está em [viabilidade-tec-concursos.md](viabilidade-tec-concursos.md).

## 0. Achados que mudam premissas do prompt

| # | Premissa do prompt | O que existe de fato | Consequência |
|---|---|---|---|
| A-1 | "O banco de 900 questões foi tirado do repositório público"; "como o pipeline da SPEC-006 o importa" | Não há banco de questões em nenhum dos 65 commits do histórico (`git log --all`, árvores de todos os commits), em nenhum dos 8 PRs, em nenhuma branch remota nem nesta máquina. A [SPEC-006](../specs/SPEC-006-banco-de-questoes.md) é um esqueleto (objetivo, regras de origem e perguntas P1 a P3). Ela não tem pipeline, esquema de importação nem script. As tabelas `papers`, `questions` e `question_topics` existem vazias desde a migração inicial. | **Pergunta Q-1.** O CHANGELOG registra que o projeto foi desenvolvido no WSL, numa máquina Windows. O banco pode estar lá ou numa conversa do Claude. Enquanto ele não aparecer, o plano trata o banco de questões como inexistente e não depende dele. |
| A-2 | "Trabalho em andamento de um prompt anterior: agentes de estudo, questão desatualizada, data da prova e reta final (B2), chute no Cebraspe, PWA" | Nada disso existe no repositório. A data da prova foi adiada de propósito na SPEC-005 (P-3: "não agora"). PWA está na lista "fora" da SPEC-001. "Chute" existe só como confiança `guess` (doc 04). | Não há o que integrar. As regras de reta final que o prompt manda seguir "se já existirem" **não existem**: a SPEC-010 propõe uma versão mínima e a marca como pergunta (Q-14). |
| A-3 | "A IA não inventa conteúdo de estudo" | A SPEC-006 (P2, opção B) recomenda **questões inéditas geradas por IA** para lacunas. O doc 01 (módulo 9) prevê **resumo gerado por IA** de qualquer assunto, e o doc 04 prevê **cartões de conceito gerados por IA** a partir do resumo. | Contradição registrada (C-8, C-9). A regra nova vence onde o dono confirmar (Q-12): inéditas por IA saem, e resumo só a partir de fonte oficial ou aberta (ADR-017). |
| A-4 | Reaproveitar a RLS | Na migração inicial, as 10 tabelas de referência e conteúdo têm a política `authenticated_*` com `using (true) with check (true)`. **Qualquer usuário autenticado pode inserir, alterar e apagar** taxonomia, concursos, incidências e questões. | **Bloqueante absoluto** para abrir o cadastro. É a primeira migração do plano (SPEC-007). |
| A-5 | Excluir conta (LGPD) | Nenhuma coluna `user_id` tem chave estrangeira para `auth.users`, só `default auth.uid()`. Apagar o usuário no Auth deixaria órfãos todos os dados dele. | A SPEC-007 acrescenta as FKs com `on delete cascade` e uma função de exclusão da própria conta. |

## 1. Inventário de reaproveitamento

Situações: **serve** (como está), **ajuste** (serve com ajuste), **refazer** (precisa ser refeita), **nova**.

### 1.1 Produto, documentos e decisões

| Parte | Situação | Arquivos | Motivo |
|---|---|---|---|
| Stack de custo zero | **ajuste** | ADR-001, `docs/02-arquitetura.md` | A decisão continua válida. O contexto "uso pessoal" muda. A Vercel Hobby exige "personal or non-commercial use" (termos, seção 4): o Gabarita gratuito e sem monetização cabe nisso. O Supabase Free precisa de SMTP próprio para o cadastro (o e-mail embutido manda 2 por hora e só para a equipe do projeto). Novo limite a vigiar: banco de 500 MB para todos os usuários. Ver ADR-014. |
| Modos de IA | **ajuste** | ADR-002, `docs/02` § Modos de IA | O modo manual funciona por usuário: cada um cola no próprio chat. Duas regras novas: (1) a IA não gera conteúdo de estudo (questão, resumo de material protegido); (2) o que a IA de um usuário produz é dado **pessoal** dele e nunca vira referência compartilhada. A extração de prova por IA (SPEC-006) fica restrita ao administrador. Ver ADR-017 e ADR-018. |
| FSRS | **serve** (o algoritmo) · **ajuste** (o teto) | ADR-003; tabelas `cards` e `review_logs` | A biblioteca e as colunas servem. Muda o teto do intervalo: o parâmetro `maximum_interval` da `ts-fsrs` passa a ser limitado pelos dias até a prova (SPEC-010). O ADR-003 cita a tabela pelo nome antigo (`revisoes`), um ajuste trivial. |
| Taxonomia como JSON versionado | **ajuste** | ADR-004, `data/seed/court_it_taxonomy_v0.2.json`, `scripts/generate_seed.py` | O princípio (JSON no Git como fonte da verdade, seed idempotente) é exatamente o que o catálogo e os materiais precisam. Ajustes: (1) dividir o arquivo único em `data/catalog/` (tribunais, concursos por arquivo) e `data/taxonomy/`; (2) registrar fonte e data de conferência em cada concurso; (3) as bancas saem da constante Python e vão para o JSON; (4) o gerador deixa de gravar `target_weight` e passa a gravar cargos e incidência por cargo. Ver ADR-015 e ADR-016. |
| RLS de uso pessoal | **refazer** | ADR-005, `supabase/migrations/20261116000000_initial_schema.sql` § 8, `supabase/tests/rls.test.sql` | A escrita autenticada nas tabelas de referência (A-4) e o cadastro desligado são incompatíveis com multiusuário. A parte pessoal (`owner_*`, `user_id = auth.uid()`) e o teste de isolamento entre A e B **servem**. Substituído pelo ADR-014. |
| Qualidade e testes | **serve** | ADR-006, docs 06 e 07 | Ferramentas e pirâmide continuam. Entram casos obrigatórios novos (planejador, replanejamento, isolamento multiusuário, exclusão de conta). |
| Código em inglês | **serve** | ADR-007, doc 08 | Os termos novos entram no glossário antes do código (seção 4 deste documento). |
| Implantação e backup locais | **ajuste** | ADR-008, ADR-009 (proposto), SPEC-003 (adiada), `docs/operacao/` | Migração aplicada pela máquina do dono continua. O backup passa a conter dados pessoais de terceiros (e-mail, histórico): a política de privacidade precisa declarar a retenção de 8 cópias semanais, e a conta excluída some dos backups só quando a última cópia sai da retenção. O backup semanal manual vira um risco maior (R-3). O `check:prod` e o teste `public-signup.int.test.ts` verificam "cadastro desligado" e continuam assim enquanto o cadastro estiver fechado (SPEC-007, que só acrescenta a escrita anônima negada); passam a verificar o contrário (cadastro ligado, com CAPTCHA e confirmação) só na abertura do cadastro (SPEC-015, adiada). |
| Direção visual e casca | **serve** | ADR-010, ADR-012, ADR-013, `design/`, `src/shared/ui/` | Os componentes servem para as telas novas. **Ajuste pontual:** a linha de marca do login ("Analista Judiciário · Tecnologia da Informação", ADR-013) passa a incluir o técnico. Telas novas (onboarding, calendário, painel) precisam de componentes novos registrados antes em `design/`. |
| Valores do usuário sobre referência | **ajuste** | ADR-011, `exam_weights` | O padrão "sobreposição pessoal com RLS de dono e regra no `domain/`" continua certo. O que muda: (1) não existe mais peso padrão de produto (padrão = 0); (2) a sobreposição passa a apontar para o **cargo no concurso**, não para o concurso; (3) "restaurar padrão" perde o sentido. Revisto pelo ADR-015. |
| Spec do banco de questões | **refazer** | SPEC-006 | Ela parte de uso pessoal ("com uso pessoal, o banco não é redistribuído; se virar multiusuário, rever"), dos 14 concursos e de inéditas por IA. Precisa esperar a decisão de licença (ADR-018) e ser reescrita. |
| Spec de backup na nuvem | **ajuste** | SPEC-003 (adiada) | Continua válida. Ganha prioridade com dados de terceiros (R-3). |

### 1.2 Banco de dados

| Parte | Situação | Arquivos | Motivo |
|---|---|---|---|
| `exam_boards` | **ajuste** | migração inicial; `generate_seed.py` (constante `EXAM_BOARDS`) | Serve. Precisa ganhar as bancas dos tribunais novos (Cebraspe, FCC, FGV, Vunesp, Quadrix, Consulplan, Instituto AOCP, IBFC, Ibade etc.) a partir do JSON, não da constante Python. |
| `exams` (um edital, um cargo) | **refazer** | migração inicial; JSON `exams[]` | Hoje uma linha é um edital lido para **um** cargo de analista (`position` texto, `court` texto). O modelo novo separa **tribunal** (`courts`), **concurso** (`exams`: ano, banca, situação, link do edital) e **cargo no concurso** (`exam_positions`: nível, especialidade, remuneração, data e turno da prova, formato objetivo e discursivo). Um concurso pode cobrir vários tribunais (concurso unificado da Justiça Eleitoral). Feito por expansão e contração (ADR-015, ADR-016). |
| `exams.target_weight`, `meta.target_weights`, `meta.priority_tiers` | **refazer** | migração inicial, JSON, doc 01 | Deixam de ser padrão do produto. Os valores atuais viram o perfil de pesos do dono, gravado como dado da conta dele por um script único, fora do seed (ADR-015). O campo `priority` de cada assunto e `meta.priority_formula` no JSON também foram calculados com esses pesos e saem junto. Os pesos vão de 0,015 a 0,28 (cerca de 19 para 1) e não cabem numa escala inteira de 0 a 10 sem perder parte da ordem (Q-6). A coluna e a visão `v_topic_priority` saem na contração. |
| `topics`, `subtopics` | **serve** | migração inicial | A taxonomia de 38 assuntos e 218 subtópicos continua. Ganha assuntos novos só quando um programa de técnico lido no edital trouxer conteúdo que não cabe nos 38. |
| `subtopics` (chave) | **ajuste** | migração inicial; `generate_seed.py` | O id é `uuid` gerado no banco, e o seed casa por `(topic_id, name)`. Renomear um subtópico no JSON cria outro e deixa órfãos os materiais, os cartões de conceito e o mapa de assuntos externos que apontam para ele. O ADR-004 só garante id estável para assunto. Pré-requisito da SPEC-008 e da SPEC-012: chave textual estável por subtópico no JSON (ADR-017, ADR-019). Proposta: coluna `subtopics.key`, criada na SPEC-008 (SPEC-012 D-3 e P-M9); a SPEC-014 já usa `subtopic_key`. |
| `topics.profile` (`systems`, `infra`, `common`) | **serve** | migração inicial | Passa a ser usado no ponto de partida (área de experiência → domínio inicial). |
| `topics.phase` | **serve** | migração inicial | A exceção 1 do doc 04 passa a ler a situação do concurso no catálogo, não a marcação do usuário. |
| `incidences` (assunto × concurso) | **refazer** | migração inicial | A incidência passa a ser **por cargo no concurso** (`position_incidences`), porque o programa do técnico difere do do analista. Ganha a **base** da incidência (edital próprio ou edital anterior do mesmo tribunal), para nunca inventar (ADR-016). |
| `materials` | **refazer** | migração inicial | Hoje é tabela **pessoal** (`user_id`, `owner_materials`), com resumo gerado e `verified` booleano. Na visão nova, material curado é **dado de referência** (JSON versionado → seed), com fonte, licença, data de conferência e situação de curadoria. A anotação pessoal vira tabela própria (`notes`). Ver ADR-017. |
| `papers`, `questions`, `question_topics` | **ajuste** (estrutura) · **bloqueado** (uso) | migração inicial | A estrutura serve (`content_hash`, `base_text`, coerência formato × gabarito). A política de escrita precisa sair (A-4). Mostrar questões a outros usuários depende do ADR-018. |
| `essay_prompts`, `rubrics` | **serve** (estrutura) · **ajuste** (RLS) | migração inicial | Só leitura para autenticados. |
| `settings` | **ajuste** | migração inicial; `20261117000000`, `20261119000000` | `hours_per_day` (horas inteiras) vira minutos por dia. Entram janela preferida, duração da sessão, área de experiência, formato de material e meta de questões. `target_exam_id` e `target_notice_published` saem na contração: o alvo vira uma lista (`user_targets`) e a publicação do edital vem do catálogo. `infra_quota_min_per_week` era regra do perfil do dono e vira cota opcional por perfil (SPEC-010). |
| `exam_weights` | **refazer** | `20261119000000_exam_weights_and_target_notice.sql` | Vira `user_targets(user_id, exam_position_id, weight, enrolled, estimated_exam_date)`. O mesmo padrão do ADR-011 continua, com outro alvo. |
| `schedule_items`, `study_sessions` | **ajuste** | migração inicial | Servem como base do calendário. Precisam de: origem do item (regra que o gerou), trava do dia, revisão do plano a que pertence, quantidade planejada de questões e resultado registrado. Entram `plan_revisions` e `day_locks` (SPEC-010, SPEC-011). |
| `answers` | **ajuste** | migração inicial | Serve para respostas dadas no Gabarita. As respostas de fora (TEC e outras) entram **agregadas** numa tabela própria (`external_practice`), sem cópia de questão (SPEC-014). |
| `cards`, `review_logs` | **serve** | migração inicial | O espelho do `Card` e do `ReviewLog` da `ts-fsrs` continua. |
| `mock_exams`, `mock_exam_questions` | **serve** (adiado) | migração inicial | Fora desta fase. Dependem do banco de questões. |
| `ai_requests` | **serve** | migração inicial | Continua pessoal. |
| `v_topic_priority` | **refazer** | migração inicial | Calcula com `target_weight`, que deixa de existir como padrão. Sai na contração, junto com a parte dela no `topic_views.test.sql`. |
| `v_topic_performance` | **ajuste** | migração inicial | Continua para respostas internas. A combinação com o dado externo fica no `domain/` (ADR-011: regra no domínio). |
| Tabelas novas | **nova** | — | `courts`, `exam_courts`, `positions`, `exam_positions`, `position_incidences`, `user_targets`, `unavailability_periods`, `self_assessments`, `plan_revisions`, `day_locks`, `consents`, `notes`, `external_practice`, `external_subject_map`; `materials` reestruturada. Detalhe nas specs. |
| FKs de `user_id` para `auth.users` | **nova** | — | A-5. |
| pgTAP | **ajuste** | `supabase/tests/*.sql` | `rls.test.sql` serve como base. Precisa testar **ausência de escrita** nas tabelas de referência e o isolamento nas tabelas novas. `topic_views.test.sql` perde a parte de `v_topic_priority`. `exam_weights.test.sql` é substituído. |

### 1.3 Código

| Parte | Situação | Arquivos | Motivo |
|---|---|---|---|
| Prioridade | **ajuste** | `src/modules/topics/domain/priority.ts` | A fórmula Σ peso × incidência continua, com aritmética exata em milésimos. Muda a unidade: soma sobre **cargos-alvo** com peso relativo **normalizado** (ADR-015). Precisa de um caso explícito "nenhum peso > 0 → sem prioridade", que hoje não existe. |
| Domínio | **ajuste** | `src/modules/topics/domain/mastery.ts` | A fórmula continua. Entram (1) o domínio inicial da autoavaliação, que se dilui conforme chegam respostas, e (2) as respostas externas com peso λ (SPEC-009, SPEC-014). |
| Urgência | **serve** | `src/modules/topics/domain/urgency.ts` | `prioridade × (1 − domínio)` continua sendo o critério do ciclo. |
| Pesos | **ajuste** | `src/modules/topics/domain/exam-weights.ts` | Reaproveita o método do maior resto (`rebalanceWeights`) para mostrar as fatias em % que somam exatamente 100,0%, e o `weightsFingerprint`. Saem `validateWeightSet` (soma 100% na gravação) e `isDefaultWeightSet`, porque o peso passa a ser relativo. |
| Mapa do edital | **ajuste** | `src/modules/topics/` (domain, data, components), rotas `/topics` | Serve como base do "mapa do programa". A matriz passa de assunto × concurso para assunto × cargo-alvo do usuário, mostrando só os alvos dele (não os ~100 concursos do catálogo). |
| Configurações | **ajuste** | `src/modules/settings/`, `src/modules/topics/components/ExamWeights*`, `RestoreDefaultWeights.tsx`, `/settings` | A página em seções (`PageSection`) é o lugar certo para o perfil editável. `ExamWeightsForm` vira o editor de alvos com peso relativo. `RestoreDefaultWeights` sai. `StudyTargetForm` sai (alvo único e edital publicado pelo usuário). |
| Autenticação | **ajuste** | `src/modules/auth/`, `src/proxy.ts`, `src/app/(public)/login` | Login, proteção de rotas, `?next=` e logout servem. Com a abertura do cadastro (SPEC-015, adiada), entram cadastro, confirmação de e-mail, recuperação de senha, CAPTCHA (Turnstile, nativo no Supabase), aceite dos termos e exclusão de conta pela interface, e `PUBLIC_ROUTES` ganha as páginas de cadastro, privacidade, termos e recuperação de senha. Até lá, nada muda na autenticação. |
| `ensureSettings` no primeiro login | **ajuste** | `src/modules/settings/data/settings-repository.ts` | Serve. O primeiro login passa a levar ao onboarding enquanto ele não estiver concluído. |
| Design system | **serve** | `src/shared/ui/`, `design/` | `PageSection`, `Field`, `SelectField`, `CheckboxField`, `Notice`, `EmptyState`, `MasteryMeter` e `Tag` servem. Entram: assistente em etapas, calendário semanal, cartão de dia, linha do tempo de mudanças do plano e gráficos do painel. |
| Scripts | **ajuste** | `scripts/check-production.ts` (+ teste), `scripts/backup-db.ts`, `scripts/generate_seed.py` | `check:prod` inverte a checagem do cadastro. O gerador muda (catálogo, cargos, materiais). Entram `materials:check` (links quebrados) e `catalog:check` (link do edital, data de conferência vencida). |
| Testes E2E | **ajuste** | `tests/e2e/` | As jornadas 1, 7, 8 e 9 continuam. A 9 muda bastante (alvos e pesos). Entram jornadas de cadastro, onboarding, plano do dia, replanejamento e exclusão de conta. O usuário fixo `test@gabarita.local` continua para a jornada 1. As demais usam usuários descartáveis (já é o padrão da 9). |
| Agentes e skill | **ajuste** | `.claude/agents/*.md`, `CLAUDE.md` | Citam "plataforma pessoal" e "uso pessoal". O `especialista-banco` repete a regra do ADR-005 ("referência/conteúdo: autenticados"), que passa a ser "referência: só leitura". O `revisor-codigo` ganha itens de checklist: isolamento por usuário, nenhuma escrita em referência, dado pessoal fora de logs. |

### 1.4 Itens nomeados no prompt

| Item | Situação | Onde e por quê |
|---|---|---|
| Taxonomia | **serve** (assuntos) · **ajuste** (estrutura do JSON) | §§ 1.1 e 1.2 |
| Incidência e prioridade | **ajuste** | Incidência por cargo; prioridade com pesos relativos normalizados e o caso "todos zero" |
| Pesos por concurso | **refazer** | Padrão zero, alvo = cargo no concurso, peso relativo (ADR-015) |
| Configurações | **ajuste** | A página continua e vira o perfil editável |
| Design system | **serve** | Só a linha de marca do login muda |
| Autenticação | **ajuste** | Cadastro, confirmação, CAPTCHA, exclusão |
| RLS | **refazer** (referência) · **serve** (pessoal) | A-4, ADR-014 |
| FSRS | **serve** com teto pela prova | ADR-003, SPEC-010 |
| Regras de ciclo do doc 04 | **ajuste** | Urgência, exceções e teto de 40% continuam. "Leitura 15 min → questões" se inverte no método reverso. A cota de infra deixa de ser fixa. |
| Modos de IA | **ajuste** | ADR-002 com as regras novas |
| Banco de questões | **refazer** + **bloqueado** | A-1, ADR-018 |
| Pipeline de importação | **nova** | Não existe (A-1). O fluxo de edital novo (PDF → mapeamento → incidência) também é novo como processo documentado (ADR-015) |

## 2. Contradições entre a nova visão e o que está escrito

Nenhuma foi resolvida em silêncio. Cada uma tem um ADR ou uma pergunta.

| # | Onde está escrito | O que diz | O que a visão nova pede | Resolução proposta |
|---|---|---|---|---|
| C-1 | `docs/01` § Usuário; § Fora do MVP; `README.md`; `CLAUDE.md` ("Plataforma pessoal") | "Uso pessoal, um único usuário"; "Multiusuário" fora do MVP | Qualquer pessoa que se cadastrar | ADR-014; docs 01, README e CLAUDE.md revistos (§ 3) |
| C-2 | `docs/01` § Objetivo; `README.md`; linha de marca do login (ADR-013) | Só "Analista Judiciário — TI", foco em MG | Técnico e analista, todos os tribunais | ADR-016; texto do login (ajuste pontual) |
| C-3 | ADR-005 | Referência com escrita para autenticados; cadastro desligado | Só o administrador edita referência; cadastro aberto | ADR-014 substitui o ADR-005 |
| C-4 | ADR-008 e SPEC-002 (CA-7, `check:prod`) | Um único usuário; "cadastro desligado" verificado em produção; "se virar multiusuário, reavaliar" | Cadastro aberto, dados de terceiros nos backups | ADR-014 substitui o ADR-008 em parte: agora só a premissa de usuário único (SPEC-007; cadastro continua desligado e verificado); o cadastro verificado e o conteúdo do backup mudam só com a SPEC-015 |
| C-5 | ADR-011; SPEC-005 (CA-1, CA-24, CA-28); doc 01 (tabela de pesos); JSON `meta.target_weights` | O peso do seed é o padrão; "Restaurar padrão" volta a ele | Padrão zero para todos; plano só com algum peso > 0 | ADR-015 revê o ADR-011 em parte e a SPEC-005 |
| C-6 | SPEC-005 (P-1, CA-4, CA-22) e SPEC-004 (P-10) | Pesos absolutos que somam 100% na gravação; prioridade sem normalização | "Defina se os pesos são normalizados ou relativos" | Pesos **relativos**, normalizados no cálculo (ADR-015, Q-6) |
| C-7 | SPEC-005; `settings.target_exam_id`, `settings.target_notice_published` | Um concurso-alvo; o **usuário** marca o edital como publicado | Vários alvos; a publicação vem do catálogo | ADR-015; contração das duas colunas |
| C-8 | SPEC-006 § 8, P2 opção B | Inéditas geradas por IA para lacunas | A IA não inventa conteúdo de estudo | Inéditas por IA saem (Q-12). A SPEC-006 é reescrita depois do ADR-018 |
| C-9 | `docs/01` módulo 9; `docs/04` § Criação automática de cartões ("gerar cartões", via IA) | Resumo em Markdown gerado; cartões de conceito por IA | Só material real com referência; resumo só de fonte oficial ou aberta | ADR-017. Cartões de conceito por IA só a partir de resumo **aprovado** (Q-13) |
| C-10 | `docs/04` § Sessão diária | "Leitura [15 min] → questões" | Método reverso: questões primeiro, teoria só para fechar lacuna | Doc 04 revisto (SPEC-010) |
| C-11 | `docs/04` § Escolha do assunto, exceção 2; `settings.infra_quota_min_per_week` | Cota fixa de infra de 180 min por semana (perfil do dono) | Prioridade inicial ajustada pela experiência de cada usuário | Cota vira opcional e derivada da autoavaliação (SPEC-010, Q-15) |
| C-12 | `docs/04` § Sessão diária | "Disponibilidade [3 h por dia, todos os dias]" | Disponibilidade por dia, janela, sessão, folgas | Doc 04 passa a ler o perfil (SPEC-009) |
| C-13 | ADR-002 § Consequências | "Todo conteúdo gerado por IA é armazenado e reutilizado" | Multiusuário | O que a IA de um usuário gera é pessoal e não é reutilizado por outros (ADR-017) |
| C-14 | `docs/03` § Decisões de modelagem | "`user_id` com padrão `auth.uid()`… multiusuário possível sem migração grande" | Exclusão de conta | Verdade só em parte: faltam FKs (A-5) |
| C-15 | Prompt, item 7 (b) e (c) | Claude no navegador lendo as páginas e criando cadernos | Termos da TEC, cláusula 18.8 | (b) e (c) violam os termos ("inclusive quando a ferramenta for acionada diretamente pelo próprio usuário"). Ver o relatório da TEC |
| C-16 | Prompt, item 2, "Situação de cada alvo" | "Inscrito ou não. Se o edital foi publicado, isso vem do catálogo e não do usuário" | — | Interpretação: a **publicação do edital** vem do catálogo; a **inscrição** é sempre do usuário e só fica disponível depois da publicação (Q-8) |
| C-17 | ADR-017 × SPEC-012 | O `generate_seed.py` lê os materiais | O script Python não tem teste e o CI não roda Python | A SPEC-012 propõe um gerador em TypeScript para os materiais (P-M8). Decidir antes de aprovar as duas |
| C-18 | SPEC-012/013 × SPEC-009 | A preferência de formato `pdf`/`video`/`both` | O ADR-017 tem o tipo `page` (página web) | Incluir `page` na preferência ou tratá-lo como sempre visível (P-M2) |

### 2.1 Divergências entre as specs em rascunho

As SPECs 007 a 014 foram escritas em paralelo. Os pontos abaixo precisam ser alinhados antes de cada uma ir para `aprovada`; nenhum muda decisão de ADR.

| # | Specs | Divergência | Proposta |
|---|---|---|---|
| D-1 | 008 × 012 × 014 | A SPEC-012 (D-3) e a SPEC-014 dependem de `subtopics.key`, mas a SPEC-008 não a cria | Incluir a chave estável de subtópico no escopo da SPEC-008 |
| D-2 | 008 × 012 × ADR-004/017 | Gerador do seed em TypeScript (SPEC-008 P-3, SPEC-012 P-M8) no lugar do `generate_seed.py` | Uma decisão só para as duas; nota no ADR-004 ou no ADR-015 trocando o script (C-17) |
| D-3 | 006 (doc) × 010 × 011 × 013 | Nome do módulo: `schedule` (doc 06), `planner` (SPECs 010 e 011), `replanning` (SPEC-013) | `planner`, com o replanejamento em `src/modules/planner/domain/replanning/`; corrigir caminhos na SPEC-013 e o doc 06 (SPEC-010 P-8) |
| D-4 | 010 × 013 | `isCovered` (SPEC-010) e `isTopicCovered` (SPEC-013) são a mesma regra | Um nome só, definido na SPEC-010 |
| D-5 | 010 × 013 | Duas projeções de cobertura com o mesmo nome (`projectCoverage`): simulação dia a dia (010) e esforço estimado (013) | A SPEC-013 usa a da SPEC-010 |
| D-6 | 011 × 013 | Fila de revisões: a SPEC-013 cria `review_queue_snapshots`; a SPEC-011 usa o `due_cards` do item de revisão do dia (Q-24). Tempo por cartão: 30 s (013) ou 1 min (010) | Um mecanismo e um valor só |
| D-7 | 011 × 013 | Sinais S-1 e S-3 entregues na SPEC-011 (fase 4); S-2 e S-4 ficam na SPEC-013 (fase 6). O modo recuperação da SPEC-011 tem limite de 7 dias que a SPEC-013 não tem | Atualizar a SPEC-013 |
| D-8 | 010 × 011 | A SPEC-011 estende contratos da SPEC-010 (`PlannerInput.carried`, reabertura em `deriveTopicStage`, valores de `plan_trigger`) que a SPEC-010 não cita | Citar as extensões na SPEC-010 |
| D-9 | 009 × 010 | Contração de `settings.infra_quota_min_per_week`: a SPEC-009 deixa para a SPEC-010 (Q-15) | Fica na SPEC-010 |
| D-10 | 007 × ADR-014 | Senha mínima: 10 (ADR-014) ou 12 (produção hoje, SPEC-007 P-3); rotas em inglês ou português (SPEC-007 P-1) | 12 caracteres; rotas em inglês (ADR-007) |

Também apareceu nas specs: a dependência `ts-fsrs` (ADR-003, aceito) **não está instalada** no `package.json`; a SPEC-010 manda instalá-la com versão exata. O doc 04 e o prompt divergem na exceção 3 ("urgência > 0,2" contra "o único com urgência acima de 0,2"); a SPEC-010 segue o doc 04.

## 3. Mudanças propostas nos docs 01, 03, 04 e 08

São propostas. Entram nos arquivos só na implementação de cada spec, para os docs não descreverem o que ainda não existe (regra do `docs/README.md`).

### 3.1 Doc 01 — Visão e escopo
- **Objetivo:** "apoia a preparação para os cargos de **Técnico e Analista Judiciário da área de TI** em qualquer tribunal que tenha esses cargos". As três prioridades (retenção, direção, prática no formato real) ganham uma quarta: **planejamento que se reajusta**.
- **Usuário:** troca "uso pessoal, um único usuário… 3 horas por dia" por "qualquer pessoa cadastrada; cada usuário define disponibilidade, alvos e ponto de partida no onboarding (SPEC-009)". O perfil do dono deixa de estar no doc.
- **Concursos-alvo e pesos:** a tabela de 14 concursos com faixas sai. Entra "o Gabarita mantém o catálogo de tribunais, concursos e cargos (ADR-015); o usuário escolhe os alvos e dá a cada um um peso relativo de 0 a 10, que começa em 0". A tabela atual não é reproduzida em nenhum doc nem no ADR-015 (R-2): ela fica no histórico do Git, no JSON v0.2, e vira o perfil de pesos do dono, gravado por script local.
- **Módulos:** entram **0 — Conta e onboarding**, **4 — Planejador e calendário** (substitui "Ciclo e cronograma") e **4b — Replanejamento**. O módulo 9 (material) passa a "material curado com referência; resumo só de fonte oficial ou aberta". O módulo 7 (painel) inclui o dado externo.
- **Fora do MVP:** sai "Multiusuário". Entram: acesso automatizado a sites de terceiros; questões inéditas por IA; aplicativo nativo (PWA continua fora até spec própria).
- **Riscos:** a linha "Resumos gerados por IA" muda para a política do ADR-017. Entram R-1 a R-12 deste documento.

### 3.2 Doc 03 — Modelo de dados
- **Blocos:** Referência (`exam_boards`, `rubrics`, `courts`, `exams`, `exam_courts`, `positions`, `exam_positions`, `topics`, `subtopics`, `position_incidences`, `materials`, `external_subject_map`), Conteúdo (`papers`, `questions`, `question_topics`, `essay_prompts`), Usuário (`settings`, `user_targets`, `unavailability_periods`, `self_assessments`, `consents`, `notes`), Planejamento (`schedule_items`, `study_sessions`, `plan_revisions`, `day_locks`), Prática (`answers`, `external_practice`, `mock_exams`, `mock_exam_questions`), Memorização, Discursivas, IA.
- **Regra de RLS por bloco** (ADR-014): referência e conteúdo só com `select`, sem política de escrita, gravados pelo seed; usuário com `owner_*` e FK `on delete cascade` para `auth.users`.
- **Seções novas:** `courts`, `exams` (situação, banca anulável), `exam_positions`, `position_incidences` (com `basis`), `user_targets`, `materials` (curadoria), `external_practice`.
- **Saem:** `exam_weights`, `exams.target_weight`, `settings.target_exam_id`, `settings.target_notice_published`, `incidences`, `v_topic_priority`. Cada uma sai na contração da spec dona, depois do código que a lia.
- **Carga inicial:** os arquivos de `data/catalog/`, `data/taxonomy/` e `data/materials/`, o gerador e as contagens novas.
- **Decisões de modelagem:** a linha "multiusuário possível sem migração grande" é corrigida (A-5). Entram "concurso ≠ cargo" e "incidência com base declarada".

### 3.3 Doc 04 — Regras de estudo
- **Prioridade:** `prioridade(a) = Σ_c fatia(c) × incidência(a, c)` sobre os cargos-alvo `c` com peso > 0 e prova ainda não realizada. A fatia é `peso(c) / Σ pesos`. Se a soma for 0, **não há prioridade**: o planejador não gera plano e a interface orienta a configurar os pesos.
- **Domínio:** acrescenta o domínio inicial da autoavaliação como `k` respostas virtuais [k = 10], que se diluem com as respostas reais, e as respostas externas com peso λ [0,5] (SPEC-014).
- **Escolha do assunto:** a exceção 1 lê "algum cargo-alvo com edital publicado e inscrição", não `target_notice_published`. A exceção 2 vira "cota por perfil fraco", opcional. A exceção 3 continua.
- **Sessão diária:** revisões vencidas até 40% (continua); depois os blocos do ciclo no **método reverso** (abertura com questões → teoria só se a taxa de erro passar do limite → cartões dos erros). As regras numéricas estão na SPEC-010.
- **Seções novas:** "Método reverso", "Cobertura de assunto", "Calendário e horizonte", "Data da prova e teto do FSRS", "Reta final", "Replanejamento" (eventos, orçamento de atraso, ordem de sacrifício, revisões nunca somem, trava e desfazer).
- **Criação de cartões:** "gerar cartões no resumo" só para resumo aprovado na curadoria (Q-13).

### 3.4 Doc 08 — Glossário (termos novos, antes do código)

| Português | Inglês | Observação |
|---|---|---|
| tribunal | court / `courts` | Hoje `exams.court` é texto. Vira tabela |
| esfera (federal, estadual) | sphere (`federal`, `state`) | |
| ramo da Justiça | justice branch (`labor`, `federal`, `electoral`, `military`, `state`, `superior`) | |
| região judiciária | judicial region | Ex.: TRT da 3ª Região |
| sede | seat city | |
| cargo (nível + especialidade) | position / `positions` | Já existe `position` como texto em `exams` e `papers` |
| nível do cargo (técnico, analista) | position level (`technician`, `analyst`) | |
| especialidade | specialty | |
| cargo no concurso | exam position / `exam_positions` | Unidade de incidência e de alvo |
| situação do concurso | exam status (`expected`, `authorized`, `board_defined`, `notice_published`, `exam_taken`, `result_published`) | |
| sem edital de TI conhecido | no known IT notice | Situação de catálogo do tribunal |
| base da incidência | incidence basis (`own_notice`, `previous_notice`) | |
| alvo (do usuário) | target / `user_targets` | Substitui concurso-alvo e `exam_weights` |
| peso relativo | relative weight | 0 a 10 |
| fatia (do peso) | share | peso / soma dos pesos |
| inscrito | enrolled | |
| data estimada da prova | estimated exam date | |
| disponibilidade | availability | |
| janela preferida | preferred window | |
| período de folga | unavailability period / `unavailability_periods` | |
| autoavaliação | self-assessment / `self_assessments` | |
| macrorregião | macro region / `macro_region` | Filtro do catálogo (ADR-015) |
| família da especialidade | specialty family / `specialty_family` (`development`, `infrastructure`, `data`, `security`, `general_it`) | ADR-016 |
| turno da prova | exam shift / `exam_shift` | ADR-016; conflito de turno é aviso, não bloqueio |
| título do edital | notice title / `notice_title` | ADR-015 |
| domínio inicial | prior mastery | |
| área de experiência | experience area | |
| onboarding | onboarding | Igual nos dois idiomas |
| método reverso | reverse method | |
| abertura do assunto | topic opening | Lote de questões que abre o assunto |
| taxa de erro ou dúvida | miss rate | |
| assunto coberto | covered topic | |
| manutenção | maintenance | Assunto coberto que volta em lotes curtos |
| plano, revisão do plano | plan, plan revision / `plan_revisions` | Não confundir com revisão FSRS (`review`) |
| replanejamento | replanning | |
| evento de replanejamento | replanning event | |
| orçamento de atraso | carryover budget | |
| dia travado | locked day / `day_locks` | |
| reta final | final stretch | |
| consentimento | consent / `consents` | |
| anotação | note / `notes` | Hoje é `material_type = note`. Vira tabela pessoal |
| situação de curadoria (pendente, aprovado, rejeitado) | curation status (`pending`, `approved`, `rejected`) | |
| sem material | no material | Registro explícito de lacuna |
| prática externa | external practice / `external_practice` | Agregado por assunto e período |
| mapa de assuntos externos | external subject map / `external_subject_map` | Assunto da TEC → assunto do Gabarita |
| administrador | admin | |

## 4. Plano de execução

Uma spec, uma branch e um PR por vez, no fluxo do `CLAUDE.md`. As fases 3 e 4 podem andar em paralelo à fase 2 depois que a fase 1 estiver em produção. A fase 6 depende da sua decisão sobre a TEC.

```mermaid
flowchart TD
  F0[Fase 0: decisões sobre ADRs 014–019 e perguntas] --> F1[Fase 1: SPEC-007 estrutura multiusuário e isolamento — cadastro desligado]
  F1 --> F2a[Fase 2a: SPEC-008 catálogo, cargos e incidência — modelo e lote 0]
  F2a --> F2b[Fase 2b: SPEC-009 perfil e onboarding]
  F2a --> F2c[Lotes 1–4 do catálogo, dado sem código novo]
  F2b --> F3[Fase 3: SPEC-010 planejador e calendário — domínio primeiro]
  F3 --> F4[Fase 4: SPEC-011 replanejamento — domínio primeiro]
  F2a --> F5[Fase 5: SPEC-012 materiais — pesquisa e curadoria em lotes]
  F3 --> F6[Fase 6: SPEC-013 painel unificado]
  F4 --> F6
  F6 --> F7[Fase 7: SPEC-014 importação TEC, conforme a decisão]
  F0 -.-> Q[ADR-018 licença → reescrever SPEC-006]
  F2b -.-> FC[Fase futura: SPEC-015 abertura do cadastro — quando o dono decidir]
```

| Fase | Spec | Agentes e modelo | Entregas | Depende de | Abre o cadastro? |
|---|---|---|---|---|---|
| 0 | — | dono | Responder as perguntas da § 5; aceitar ou recusar os ADRs 014 a 019 | — | — |
| 1 | SPEC-007 | `especialista-banco` (opus): migração que remove a escrita em referência (sem mudar a estrutura das tabelas do módulo de questões, Q-1), FKs para `auth.users`, `account_deletions`, função `delete_my_account`, pgTAP de catálogo e isolamento; `engenheiro-testes` (sonnet) para `check:prod` e fábricas; `revisor-codigo` (opus) | RLS de referência só leitura, FKs com cascata, isolamento A/B provado, exclusão de conta como estrutura, escrita anônima negada no `check:prod` | Fase 0 | **Não.** O cadastro continua desligado; o dono pode criar uma conta de teste pelo painel |
| 2a | SPEC-008 | `especialista-banco` (opus); pesquisa e lote 0 com `sonnet` mais conferência minha | Tabelas `courts`, `exams` novo, `exam_positions`, `position_incidences`; JSON dividido; gerador; lote 0 (os 14 editais já lidos, remodelados, mais o técnico de TI dos mesmos editais quando existir); script do perfil de pesos do dono | 1 | — |
| 2c | (dado) | `sonnet` com pesquisa web, conferência por amostragem minha | Lotes 1 a 4 do catálogo (ADR-015 § Lotes) | 2a | — |
| 2b | SPEC-009 | `especialista-frontend` (opus no assistente); `especialista-banco` (sonnet) | Onboarding em 4 etapas; perfil editável em Configurações; `user_targets` com peso relativo; contração de `exam_weights` e das colunas de alvo de `settings` | 2a | — |
| 3 | SPEC-010 | domínio com `opus`; testes com `engenheiro-testes` (sonnet); telas com `especialista-frontend` (sonnet) | Funções puras (método reverso, ciclo, distribuição semanal, teto do FSRS, reta final) com os testes; calendário de 14 dias; plano do dia | 2b | — |
| 4 | SPEC-011 | domínio com `opus`; testes e telas com `sonnet` | Eventos, orçamento de atraso, ordem de sacrifício, "o que mudou e por quê", trava e desfazer; os 4 cenários do prompt como testes | 3 | — |
| 5 | SPEC-012 | `especialista-banco` (sonnet) para o JSON e o seed; pesquisa com `sonnet` e conferência minha | Material curado por assunto, em lotes por prioridade; `materials:check` agendado; "sem material" explícito | 2a | — |
| 6 | SPEC-013 | `opus` nas regras que alimentam o replanejamento; `sonnet` nas telas | Painel com as duas origens | 3, 4 (e 7 para o dado externo) | — |
| 7 | SPEC-014 | conforme a decisão | Importação manual de agregados | 6 e a decisão sobre a TEC | — |
| — | SPEC-006 (reescrita) | `arquiteto` (opus) | Banco de questões conforme o ADR-018 | ADR-018 e Q-1 | — |
| futura | SPEC-015 (adiada) | `especialista-frontend` (sonnet) para cadastro, termos, privacidade, exportação e exclusão; `especialista-banco` (sonnet) para `consents`; `engenheiro-testes` e `engenheiro-e2e` (sonnet) em paralelo; `revisor-codigo` (opus) | Cadastro com confirmação, CAPTCHA, SMTP próprio, aceite versionado, exportação em JSON, exclusão de conta pela interface, ping diário; `check:prod` invertido | 1, 2b e a decisão do dono de abrir; provedor de SMTP (Q-3); política com conferência jurídica (Q-4) | **Sim**, no fim, depois dos gatilhos do ADR-014 § B.1 |

**O que fica no ar enquanto isso:** o Gabarita continua com o cadastro desligado em todas as fases numeradas; só a SPEC-015, quando o dono decidir, abre o cadastro. Depois da fase 1, o dono pode criar uma conta de teste pelo painel para avaliação do portfólio. As fases que mudam o mapa e as Configurações (2a e 2b) usam expansão e contração (doc 06 § Banco), para o dono continuar usando a versão atual em produção entre os PRs.

## 5. Perguntas em aberto

As marcadas **B** bloqueiam a aprovação da spec indicada.

**Respostas do dono (2026-12-03):**
- **Q-1:** o banco de questões e o módulo de questões inteiro estão no computador pessoal do dono, ainda não enviados. O código entra no repositório quando o computador voltar; as questões em si continuam fora do repositório público (ADR-018). Até o merge, nada mexe em `questions`, `papers`, `question_topics`, `exams` e `subtopics`.
- **Q-2:** só e-mail e senha. Senha mínima de 12 caracteres, como em produção. A administração do catálogo, dos editais e do banco de questões é feita pelo dono, pelo Claude Code no repositório, sem tela de administração.
- **Q-3:** o cadastro **continua desligado** por enquanto. Contas novas só criadas pelo dono (no máximo uma conta de teste para avaliação do portfólio). A plataforma fica estruturada para receber cadastros no futuro; SMTP próprio, Turnstile e a escolha do provedor ficam para a spec que abrir o cadastro.
- **Q-4:** o dono, pessoa física, é o controlador por enquanto, com o e-mail pessoal dele como contato.
- **Q-6:** (a) pesos relativos, inteiros de 0 a 10, com a fatia em % ao lado; a aproximação do perfil atual do dono para 0 a 10 está aceita.
- **Q-7:** (a) "Restaurar padrão" sai; entram "Distribuir igualmente" e "Remover alvo".
- **Q-8:** interpretação C-16 confirmada: a publicação do edital vem do catálogo; a inscrição é do usuário e só aparece depois da publicação; antes disso o alvo é "pretendido".
- **Q-9:** (a) + (b): programa do último edital de TI do mesmo tribunal e cargo, marcado como "programa do edital anterior"; sem edital anterior, o alvo fica sem incidência, com aviso, e fora do denominador das fatias.
- **Q-10, Q-11 e Q-22 (2026-12-28, ao aceitar o ADR-015):** recomendação (a) na Q-10 e na Q-22; ordem dos lotes como proposta na Q-11.
- **Q-14:** reta final mínima aceita (últimos 14 dias, sem abrir assunto novo, teto de revisão de 60%, só para alvo com fatia ≥ 25%).
- **Q-16:** parâmetros do método reverso aceitos como propostos na SPEC-010.
- **Q-17:** (a) o plano propõe a mudança de peso e o usuário confirma.
- **Q-18:** opção (A) do ADR-018, texto integral de provas oficiais com atribuição. ADR-018 aceito.
- **Q-19:** recomendação do relatório da TEC aceita. ADR-019 aceito.

| # | Pergunta | Opções | Recomendação | Bloqueia |
|---|---|---|---|---|
| Q-1 | Onde está o banco de 900 questões? | (a) na máquina Windows/WSL; (b) numa conversa do Claude; (c) não existe | Me diga onde está. Ele **não volta** para o repositório público em nenhum caso. Se for importado, fica fora do Git (ADR-018) | SPEC-006 **B** |
| Q-2 | Aceita o modelo multiusuário do ADR-014: e-mail e senha com confirmação, Turnstile, administrador = repositório + `db:push` (sem tela de admin por enquanto)? | (a) só e-mail e senha; (b) e-mail e senha + login com Google; (c) link mágico | (a) agora; (b) numa spec futura | SPEC-007 (respondida) |
| Q-3 | Provedor de SMTP gratuito | Resend (3.000/mês, 100/dia, domínio próprio exigido); Brevo; Gmail SMTP com senha de app | Resend, com um domínio seu (custo do domínio fica fora do custo zero; um subdomínio gratuito não serve para verificar o envio) | SPEC-015 **B** (adiada) |
| Q-4 | Quem é o controlador dos dados na política de privacidade? | (a) você, pessoa física, com e-mail de contato; (b) uma entidade | (a). A LGPD se aplica, porque o serviço é oferecido a terceiros, mesmo sem fim econômico | SPEC-015 **B** (respondida em parte; falta a conferência jurídica) |
| Q-5 | Conta inativa: apagar depois de quanto tempo? | nunca; 12 meses com aviso; 24 meses | 12 meses sem login, com aviso por e-mail 30 dias antes (protege os 500 MB e reduz dado guardado) | SPEC-015 |
| Q-6 | Pesos relativos ou absolutos? | (a) relativos de 0 a 10, com a fatia em % mostrada ao lado e normalização no cálculo; (b) absolutos somando 100% (como hoje) | (a): somar 100% a cada alvo novo é atrito, e o maior resto já garante fatias exatas na tela. Ressalva: o perfil atual do dono (0,015 a 0,28) perde parte da ordem entre faixas ao ser arredondado para 0 a 10; se isso importar, a alternativa é a escala de 0 a 100 (ADR-015) | SPEC-009 **B** |
| Q-7 | O que acontece com "Restaurar padrão"? | (a) sai; (b) vira "Zerar pesos"; (c) vira "Distribuir igualmente" | (a) sai e entram "Distribuir igualmente entre os alvos" e "Remover alvo". Não há padrão de produto para restaurar | SPEC-009 **B** |
| Q-8 | "Inscrito": confirma a interpretação C-16? | — | A publicação vem do catálogo. A inscrição é sua e só aparece depois da publicação. Antes disso o alvo é "pretendido" | SPEC-009 **B** |
| Q-9 | Concurso previsto sem edital novo: qual incidência usar? | (a) a do último edital de TI do mesmo tribunal e cargo, marcada como "programa anterior"; (b) nenhuma, e o alvo não pesa até sair o edital; (c) média dos editais do mesmo cargo em outros tribunais | (a) quando existir; senão (b), com aviso, e o cargo sem incidência fica fora do denominador das fatias, para não diluir os outros alvos (ADR-016). (c) é derivado de dado real, mas mistura programas de bancas diferentes; fica como opção posterior | SPEC-008 **B** |
| Q-10 | Abrangência do catálogo além dos tribunais listados | (a) só tribunais (inclui STF e TJMs de MG, SP e RS); (b) também CNJ, CJF e CSJT (conselhos) | (a) agora; (b) depois, se você quiser | SPEC-008 |
| Q-11 | Ordem dos lotes do catálogo | ver ADR-015 § Lotes | Lote 0 (14 editais já lidos) → 1 (concursos autorizados ou com banca definida em 2026–2027) → 2 (TRTs e TRFs restantes) → 3 (Justiça Eleitoral: concurso unificado de 2024 e TREs) → 4 (superiores, TJDFT, TJs, TJMs) | SPEC-008 |
| Q-12 | Inéditas por IA saem de vez (C-8)? | (a) saem; (b) ficam, marcadas e revisadas | (a), pela regra "a IA não inventa conteúdo" | SPEC-006 |
| Q-13 | Cartões de conceito por IA (doc 04)? | (a) só a partir de resumo aprovado na curadoria, com a referência da página; (b) saem | (a) | SPEC-010 |
| Q-14 | Reta final (não existe "B2"): aceita a regra mínima da SPEC-010? | — | Últimos 14 dias: nenhum assunto novo é aberto; o teto de revisão sobe para 60%; o tempo livre vai para manutenção dos assuntos de maior prioridade | SPEC-010 **B** |
| Q-15 | Cota de infra (doc 04, exceção 2) | (a) sai; (b) vira cota opcional para o perfil mais fraco da autoavaliação | (b), desligada por padrão. Para você, ligada em infra com 180 min, como hoje | SPEC-010 |
| Q-16 | Parâmetros do método reverso | ver SPEC-010 | Abertura com 20 questões; taxa de erro ou dúvida ≥ 40% → teoria; coberto com ≥ 30 respostas e acerto firme ≥ 70% nas últimas 20 | SPEC-010 **B** |
| Q-17 | Edital publicado para alvo inscrito: o peso muda sozinho? | (a) o plano propõe e você confirma com um clique; (b) muda automaticamente | (a). Mudança silenciosa de peso fere o "previsível" | SPEC-011 **B** |
| Q-18 | Licença das questões (ADR-018) | ver o ADR | Opção C (questão por referência, sem texto) até haver base mais segura; depois avaliar a A para provas de banca sem cláusula proibitiva | SPEC-006 **B** |
| Q-19 | TEC: aceita a recomendação do relatório? | ver o relatório | Opção (a) em formato de digitação assistida (sem exportação oficial); (b) e (c) descartadas pelos termos; cadernos criados por você, com a "receita" de filtros gerada pelo Gabarita | SPEC-014 **B** |
| Q-20 | Peso do dado externo no domínio | λ = 0; 0,5; 1 | λ = 0,5, porque o dado externo não traz confiança (chute) | SPEC-014 |
| Q-21 | Ponto de partida com diagnóstico de questões reais | (a) só autoavaliação agora; (b) diagnóstico curto já no onboarding | (a). O diagnóstico depende do banco de questões e do ADR-018 | SPEC-009 |
| Q-22 | Remuneração inicial no catálogo: valor do edital ou atualizado? | (a) só o do edital, com o ano; (b) atualizado por lei de reajuste | (a). Atualizar exige outra fonte a manter | SPEC-008 |
| Q-23 a Q-28 | Replanejamento: gatilho e efeitos do modo recuperação, fonte da fotografia da fila, peso proposto quando sai edital, base do orçamento de atraso, alcance do desfazer | Ver a SPEC-011 § 8 | Recomendações na SPEC-011; nenhuma bloqueia as fases 0 a 3 | SPEC-011 |

## 6. Riscos que não estão no prompt

| # | Risco | Impacto | Mitigação |
|---|---|---|---|
| R-1 | **Escrita aberta nas tabelas de referência** (A-4) | Qualquer conta autenticada (já a de teste) poderia apagar a taxonomia | Fase 1 corrige a RLS antes de qualquer conta nova e muito antes de abrir o cadastro (SPEC-015); pgTAP de escrita negada; `check:prod` tenta escrever como anônimo e falha |
| R-2 | **Repositório público** com dados de catálogo, materiais e perfil de pesos do dono | O perfil de pesos e o histórico de decisões pessoais ficam públicos; o banco de questões não pode entrar | Perfil de pesos fora do seed (script local, não versionado com valores); o banco de questões fica fora do Git (ADR-018) |
| R-3 | **Sem backup automático** no Supabase Free, com dados de terceiros | Perder dados de usuários por esquecer o backup semanal | Prioridade à SPEC-003; aviso no runbook; a política de privacidade não promete o que não há |
| R-4 | **Cota de 500 MB** para todos os usuários; estouro devolve HTTP 402 (não fica só leitura) | O serviço para para todos | Estimativa: ~5 MB por usuário ativo por ano (respostas, cartões, logs). O calendário guarda só 14 dias materializados; o resto é calculado. Consulta de tamanho no `check:prod`; exclusão de contas inativas (Q-5); limite de cadastros abertos se passar de 70% |
| R-5 | **E-mails transacionais limitados** (100 por dia no Resend Free; 30 por hora pelo Supabase com SMTP próprio, ajustável) | Pico de cadastros sem e-mail de confirmação | Avisar na tela de cadastro; Turnstile reduz robôs; a confirmação reenvia só a cada 60 s |
| R-6 | **Pausa após 7 dias sem uso** | Com mais usuários, quase não acontece, mas um período parado derruba todos | Ping diário por cron da Vercel (1 por dia no Hobby) |
| R-7 | **Vercel Hobby só para uso não comercial** | Qualquer monetização (anúncio, doação com contrapartida, curso) quebra os termos | Registrado no ADR-014; mudar exige ADR novo (plano pago) |
| R-8 | **Conteúdo do catálogo envelhece** (editais novos, retificações, remunerações) | Plano montado sobre programa velho | `verified_at` em cada concurso; `catalog:check` lista o que não é conferido há mais de 90 dias; radar mensal no runbook |
| R-9 | **Proteção de senha vazada só no plano pago** | Contas com senha fraca ou vazada | Senha mínima de 12 caracteres (Q-2); aviso de boas práticas; login com Google numa fase futura (Q-2) |
| R-10 | **Responsabilidade legal pessoal** do dono como controlador de dados e por conteúdo exibido (questões, links) | Notificação da ANPD ou de banca | Política e termos claros; canal de contato; retirada de conteúdo mediante pedido (ADR-018); só links, nunca cópia de material de terceiros |
| R-11 | **Tamanho do trabalho de pesquisa** (~100 tribunais e ~218 subtópicos de material) | O produto fica meses "quase pronto" | Lotes com critério de pronto por lote; o produto funciona com o catálogo parcial ("sem edital de TI conhecido" é um estado válido) |
| R-12 | **Determinismo do planejador com dados mutáveis** (catálogo e histórico mudam) | O plano "pula" sem o usuário entender | Toda geração grava uma `plan_revision` com o evento e o diff; os dias travados nunca mudam; testes de propriedade (mesma entrada → mesmo plano) |
| R-13 | **Fuso e virada do dia** (usuário estuda às 5h; servidor em UTC) | Dia "perdido" contado errado | Fuso do usuário no perfil (padrão `America/Sao_Paulo`); o domínio recebe a data local, nunca `Date.now()` (doc 06) |
| R-14 | **Abuso por usuário autenticado** (importação gigante, muitas gravações) | Encher o banco | Limite de tamanho por importação; limite de linhas por usuário em `notes` e `external_practice`; validação Zod em toda entrada |
| R-15 | **Texto de IA exibido a todos** (resumo "da IA a partir de <fonte>") contra a regra "o que a IA de um usuário gera é pessoal" | Conteúdo gerado sem revisão vira referência | Resolução proposta no ADR-017: o que a IA gera dentro do app é sempre pessoal; texto de IA só vira referência por curadoria, num PR aprovado pelo dono. **Confirme** |

## 7. Onde estão as outras entregas

| Entrega | Arquivo |
|---|---|
| ADRs propostos | [ADR-014](../adr/ADR-014-multiusuario-e-lgpd.md) (multiusuário e LGPD; substitui o ADR-005 e parte do ADR-008), [ADR-015](../adr/ADR-015-catalogo-de-tribunais-e-pesos-zerados.md) (catálogo e pesos zerados; revê a SPEC-005 e parte do ADR-011), [ADR-016](../adr/ADR-016-tecnico-e-analista-na-taxonomia.md) (técnico e analista), [ADR-017](../adr/ADR-017-politica-de-materiais-e-resumos.md) (materiais e resumos), [ADR-018](../adr/ADR-018-licenca-do-banco-de-questoes.md) (licença das questões), [ADR-019](../adr/ADR-019-integracao-com-a-tec-concursos.md) (TEC) |
| Specs em rascunho | SPEC-007 (estrutura multiusuário e isolamento de dados), SPEC-015 (abertura do cadastro, adiada), SPEC-008 (catálogo, cargos e incidência), SPEC-009 (perfil e onboarding), SPEC-010 (planejador e calendário), SPEC-011 (replanejamento), SPEC-012 (materiais), SPEC-013 (painel unificado), SPEC-014 (importação de prática externa) |
| Relatório da TEC | [viabilidade-tec-concursos.md](viabilidade-tec-concursos.md) |
