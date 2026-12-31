# Specs — planos técnicos por funcionalidade

Cada funcionalidade do Gabarita tem uma spec registrada aqui **antes** de ser implementada. A spec é o contrato entre o que se pediu, o que se constrói e o que se testa.

## Convenções

- Arquivo: `SPEC-NNN-nome-da-funcionalidade.md` (numeração sequencial, nome em kebab-case, sem acento).
- Partir sempre do [modelo](_modelo.md).
- Redigida pelo agente `arquiteto`; aprovada pelo dono do projeto.
- Spec nunca é apagada. Funcionalidade abandonada recebe o status `cancelada`; mudança grande de rumo gera uma nova spec que substitui a anterior.
- Mudança de escopo durante a implementação **atualiza a spec primeiro** e registra a alteração no histórico dela.
- Decisão com alternativas razoáveis que vale para além da funcionalidade vira ADR (`docs/adr/`); a spec apenas o cita.

## Ciclo de vida

| Status | Significado | Quem muda |
|---|---|---|
| `rascunho` | Em elaboração ou aguardando aprovação | arquiteto |
| `aprovada` | Pode ser implementada | dono do projeto |
| `em-implementacao` | Código em andamento | quem começa a implementar |
| `concluida` | Definição de pronto cumprida e revisão aprovada | quem fecha a tarefa |
| `cancelada` | Não será feita (motivo no histórico) | dono do projeto |

Código só começa com a spec `aprovada`.

## Índice

| Spec | Funcionalidade | Status |
|---|---|---|
| [SPEC-001](SPEC-001-fundacao-da-aplicacao.md) | Fundação da aplicação (scaffold, ferramentas, CI, Supabase local, autenticação, design system com tema sincronizado, casca) | concluida |
| [SPEC-002](SPEC-002-implantacao.md) | Implantação (Supabase remoto, Vercel, migrações com guardas, cadastro desligado, usuário real, cabeçalhos de segurança, backup e ensaio de restauração, runbooks) | concluida |
| [SPEC-003](SPEC-003-backup-chave-publica-e-copia-na-nuvem.md) | Backup com chave pública do gpg (sem senha ao fazer backup) e cópia automática do `.gpg` para a pasta sincronizada do Google Drive, com guardas e retenção; `backup:verify` a partir do `.gpg` | rascunho (adiada) |
| [SPEC-004](SPEC-004-mapa-do-edital.md) | Mapa do edital (módulo 1): taxonomia, incidência por concurso, prioridade e domínio por assunto, matriz de incidência, detalhe do assunto; redesenho da casca e do login na direção visual "Folha de prova" (ADR-010); perguntas respondidas, implementado e revisado | concluida |
| [SPEC-005](SPEC-005-configuracoes-e-pesos-dos-concursos.md) | Configurações (página extensível em seções): pesos dos concursos por usuário com soma de 100%, redistribuição e restauração do padrão (tabela `exam_weights`, ADR-011), concurso-alvo e "edital publicado", efeito no mapa do edital; plano de implantação com o seed da SPEC-004 | concluida |
| [SPEC-006](SPEC-006-banco-de-questoes.md) | Banco de questões (módulo 2): importação de provas reais oficiais com extração pelo modo de IA manual (lote atômico, validação, duplicatas, amostra de conferência), inéditas revisadas só para lacunas, prática por assunto técnico em camadas (tribunais; outros órgãos) com registro de confiança, registro de resultados externos por assunto (sem copiar enunciado) somado ao domínio e ao volume, cobertura assunto × banca e exportação; assuntos gerais e importação de plataformas fora; módulo `ai` mínimo; ADR-014 e ADR-015 aceitos. **Emenda 1 (proposta, § 10):** questão desatualizada por mudança de norma, gabarito preliminar por prova, detalhe da prova, auditoria de candidatas | concluida (Emendas 1 a 3) |
| [SPEC-007](SPEC-007-estrutura-multiusuario-e-isolamento.md) | Estrutura multiusuário e isolamento de dados: RLS só de leitura na referência, FKs para `auth.users` com cascata, teste de catálogo e isolamento A/B no pgTAP, `delete_my_account()` como estrutura, escrita anônima negada no `check:prod`, ping diário contra a pausa do Supabase; cadastro continua desligado (ADR-014, Parte A) | concluida |
| [SPEC-008](SPEC-008-catalogo-de-tribunais-cargos-e-incidencia.md) | Catálogo de tribunais, concursos e cargos (técnico e analista), incidência por cargo, lote 0 e lotes de pesquisa (ADR-015, ADR-016) | em-implementacao |
| [SPEC-009](SPEC-009-perfil-e-onboarding.md) | Perfil e onboarding: alvos com peso relativo começando em 0, disponibilidade, ponto de partida, preferências (ADR-015) | rascunho |
| [SPEC-010](SPEC-010-planejador-e-calendario.md) | Planejador e calendário: método reverso, ciclo, distribuição semanal, FSRS limitado pela data da prova, reta final | rascunho |
| [SPEC-011](SPEC-011-replanejamento.md) | Replanejamento: eventos, orçamento de atraso, ordem de sacrifício, "o que mudou e por quê", travar e desfazer | rascunho |
| [SPEC-012](SPEC-012-materiais-de-estudo.md) | Materiais de estudo curados com referência e resumos de fonte oficial ou aberta (ADR-017) | rascunho |
| [SPEC-013](SPEC-013-painel-de-desempenho-unificado.md) | Painel de desempenho com dado do Gabarita e externo, e as regras que alimentam o replanejamento | rascunho |
| [SPEC-014](SPEC-014-importacao-de-pratica-externa.md) | Importação de prática externa (TEC e outras) como agregado por assunto e período, sem acesso automatizado (ADR-019) | rascunho |
| [SPEC-015](SPEC-015-abertura-do-cadastro.md) | Abertura do cadastro: cadastro com confirmação e CAPTCHA, SMTP próprio, termos e privacidade com consentimento versionado, exportação e exclusão de conta pela interface, `check:prod` invertido (ADR-014, Parte B) | rascunho (adiada) |
| [SPEC-016](SPEC-016-extracao-e-importacao-de-arquivos-de-prova.md) | Skill de extração, conferência e classificação dos arquivos de prova; revista em 2026-12-21 antes do código: a importação e a atualização pela aplicação deixaram de valer (SPEC-006 Emenda 2; carga e esquema 1.1 entregues pela SPEC-022); resta a skill `exam-extractor` no Claude Code (modos conferir e classificar; extrair em emenda), os scripts Python em `tools/question-bank/` com `--bank` e a guarda `bank:compare`; sem migração nem tela; atualização de prova carregada fora (Q4); ADR-028 aceito (Zod como validação única, sai o `flatten.py`); perguntas Q1 a Q8 | concluida |
| [SPEC-017](SPEC-017-correcao-de-discursivas-por-skill.md) | Correção de discursivas por skill; revisar antes de implementar: `essay_prompts` ficou só de leitura na SPEC-007 (Q6, bloqueante) | rascunho |
| [SPEC-018](SPEC-018-tutor-de-erros-por-skill.md) | Tutor de erros por skill; revista em 2026-12-21 antes do código: explicação na conta do usuário (referência só de leitura, SPEC-007), sem marcação de desatualizada pela aplicação (Emenda 2 da SPEC-006), módulo novo `error-tutor`, cartões `concept` com a fonte no verso pela fila existente (SPEC-023/021/019 sem mudança), exceção do tutor à regra do ADR-017 § 6 e da SPEC-010 Q-13; perguntas Q5 a Q13 respondidas em 2026-12-21, aprovada em 2026-12-21 | concluida |
| [SPEC-019](SPEC-019-data-da-prova-e-reta-final.md) | Data da prova e reta final; revista em 2026-12-17 depois das SPEC-023 e SPEC-021: regra ao avaliar dentro de `scheduleReview` (online, offline e sincronização), antecipação dos já agendados ao abrir `/review` (`set_card_dues`), data no retrato (versão 2); uma revisão garantida na reta final, espalhada pelo cartão (reta final de 4 semanas, até a véspera); decisões Q6 a Q12 aprovadas em 2026-12-17 (revêem SPEC-023 Q10 e a SPEC-010 Q-14 e P-6) | concluida |
| [SPEC-020](SPEC-020-quando-vale-chutar.md) | Quando vale chutar no Certo/Errado | aprovada |
| [SPEC-021](SPEC-021-revisao-no-celular-pwa.md) | Revisão no celular como PWA, com fila offline; revista em 2026-12-15 para o módulo 3 real (reaproveita `apply_review_events`, casca `/review/offline`, trava pela base, ADR-027 aceito). **Emenda 1 (aprovada, § 10):** "Sair" com revisões não enviadas tenta enviá-las e pede confirmação antes de apagar. **Emenda 2 (aprovada, § 11):** sem conexão com o servidor, "Sair" não apaga nada e avisa; o aparelho só apaga depois de o servidor encerrar a sessão (`POST /api/auth/logout`) | concluida (Emenda 2) |
| [SPEC-022](SPEC-022-carga-do-banco-de-questoes.md) | Carga do banco de questões por script local (`questions:load`): arquivo de prova 1.1, conversão e plano de carga no domínio, função `load_exam_paper` só do dono do banco, `papers.source_key`, alvo local por padrão e remoto com senha na sessão e confirmação (ADR-026); substitui a importação pela aplicação da SPEC-016; atualização de prova já carregada fica para a fase 2 | concluida |
| [SPEC-023](SPEC-023-revisao-espacada.md) | Revisão espaçada (módulo 3): cartão `question` automático na prática (erro, chute, dúvida; nada em anulada, desatualizada ou preliminar), reconciliação idempotente dos pendentes (respostas antigas, prova que passou a definitiva), fila diária em `/review` com `ts-fsrs`, limite de novos e suspensão derivada, gravação atômica e idempotente (`apply_review_events`, reaproveitada pela SPEC-021), retenção média no domínio; teto pela data da prova (SPEC-019) na entrega seguinte | concluida |
| [SPEC-024](SPEC-024-ci-completo.md) | CI completo: pgTAP, integração e E2E no GitHub Actions com Supabase local no runner, agregados no check `verify` (o ruleset não muda); fim da execução duplicada, verificação de deriva dos tipos do banco, artefatos do Playwright e política de testes instáveis; revê a D-5 da SPEC-001 (ADR-029) | concluida |
| [SPEC-025](SPEC-025-implantacao-automatica.md) | Implantação automática em produção, em quatro fases: `check:prod` depois de cada publicação; identidade própria do agente e aprovação por CODEOWNERS; publicação na Vercel só depois do banco; backup criptografado, migração, seed com papel limitado e pgTAP remoto no ambiente protegido `production` (ADR-030) | em-implementacao |

## Renumeração de 2026-12-11

Duas linhas de trabalho paralelas usaram os mesmos números. A linha de 2026-11-30 foi renumerada. Migrações já aplicadas e o histórico do Git continuam com os números antigos.

| Antes | Agora |
|---|---|
| ADR-014 (tipo do órgão em `papers`) | [ADR-020](../adr/ADR-020-tipo-do-orgao-em-papers.md) |
| ADR-015 (escrita em lote por função SQL) | [ADR-021](../adr/ADR-021-escrita-em-lote-por-funcao-sql.md) |
| ADR-016 (skills de estudo) | [ADR-022](../adr/ADR-022-skills-de-estudo-no-modo-manual.md) |
| ADR-017 (arquivos de prova) | [ADR-023](../adr/ADR-023-arquivos-de-prova-como-area-de-preparacao.md) |
| ADR-018 (PWA) | [ADR-024](../adr/ADR-024-pwa-com-offline-so-da-fila-de-revisao.md) |
| ADR-019 (banco fora do repositório) | [ADR-025](../adr/ADR-025-banco-de-questoes-fora-do-repositorio-publico.md) |
| SPEC-007 a SPEC-012 (as seis `aprovada` de 2026-11-30) | SPEC-016 a SPEC-021, na mesma ordem |

Nas migrações `20261123000000` e `20261130000000`, `ADR-014` é o atual ADR-020 e `ADR-015` é o atual ADR-021.
