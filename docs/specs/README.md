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
| [SPEC-006](SPEC-006-banco-de-questoes.md) | Banco de questões (módulo 2): importação de provas reais oficiais com extração pelo modo de IA manual (lote atômico, validação, duplicatas, amostra de conferência), inéditas revisadas só para lacunas, prática por assunto técnico em camadas (tribunais; outros órgãos) com registro de confiança, registro de resultados externos por assunto (sem copiar enunciado) somado ao domínio e ao volume, cobertura assunto × banca e exportação; assuntos gerais e importação de plataformas fora; módulo `ai` mínimo; ADR-014 e ADR-015 aceitos. **Emenda 1 (proposta, § 10):** questão desatualizada por mudança de norma, gabarito preliminar por prova, detalhe da prova, auditoria de candidatas | em-implementacao (Emenda 1 aprovada) |
| [SPEC-007](SPEC-007-estrutura-multiusuario-e-isolamento.md) | Estrutura multiusuário e isolamento de dados: RLS só de leitura na referência, FKs para `auth.users` com cascata, teste de catálogo e isolamento A/B no pgTAP, `delete_my_account()` como estrutura, escrita anônima negada no `check:prod`, ping diário contra a pausa do Supabase; cadastro continua desligado (ADR-014, Parte A) | em-implementacao |
| [SPEC-008](SPEC-008-catalogo-de-tribunais-cargos-e-incidencia.md) | Catálogo de tribunais, concursos e cargos (técnico e analista), incidência por cargo, lote 0 e lotes de pesquisa (ADR-015, ADR-016) | rascunho |
| [SPEC-009](SPEC-009-perfil-e-onboarding.md) | Perfil e onboarding: alvos com peso relativo começando em 0, disponibilidade, ponto de partida, preferências (ADR-015) | rascunho |
| [SPEC-010](SPEC-010-planejador-e-calendario.md) | Planejador e calendário: método reverso, ciclo, distribuição semanal, FSRS limitado pela data da prova, reta final | rascunho |
| [SPEC-011](SPEC-011-replanejamento.md) | Replanejamento: eventos, orçamento de atraso, ordem de sacrifício, "o que mudou e por quê", travar e desfazer | rascunho |
| [SPEC-012](SPEC-012-materiais-de-estudo.md) | Materiais de estudo curados com referência e resumos de fonte oficial ou aberta (ADR-017) | rascunho |
| [SPEC-013](SPEC-013-painel-de-desempenho-unificado.md) | Painel de desempenho com dado do Gabarita e externo, e as regras que alimentam o replanejamento | rascunho |
| [SPEC-014](SPEC-014-importacao-de-pratica-externa.md) | Importação de prática externa (TEC e outras) como agregado por assunto e período, sem acesso automatizado (ADR-019) | rascunho |
| [SPEC-015](SPEC-015-abertura-do-cadastro.md) | Abertura do cadastro: cadastro com confirmação e CAPTCHA, SMTP próprio, termos e privacidade com consentimento versionado, exportação e exclusão de conta pela interface, `check:prod` invertido (ADR-014, Parte B) | rascunho (adiada) |
