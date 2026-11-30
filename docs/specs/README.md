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
| [SPEC-007](SPEC-007-extracao-e-importacao-de-arquivos-de-prova.md) | Skill `exam-extractor` (Claude Code) e importação dos arquivos de prova (`exam_paper` 1.1 em Zod, conversão para o lote da SPEC-006, atualização por reimportação com recorreção das respostas); ADR-016, ADR-017, ADR-019 | aprovada |
| [SPEC-008](SPEC-008-correcao-de-discursivas-por-skill.md) | Skill `essay-grader` (texto ou foto com transcrição conferida, regras contra nota inflada), `skills:pack` e fatia mínima do módulo 6 (`/essays`) | aprovada |
| [SPEC-009](SPEC-009-tutor-de-erros-por-skill.md) | Skill `error-tutor`: explicação com fonte de questões erradas ou duvidosas, comentário da questão e 1 a 3 cartões `concept`; sugestão de desatualizada | aprovada |
| [SPEC-010](SPEC-010-data-da-prova-e-reta-final.md) | Data da prova em `settings`, teto de intervalo do FSRS, reta final e aviso depois da prova (campo e domínio; uso nos módulos 3, 4 e 5) | aprovada |
| [SPEC-011](SPEC-011-quando-vale-chutar.md) | Quando vale chutar no Certo/Errado com desconto: taxa por confiança e banca com intervalo de Wilson (domínio; bloco no módulo 7) | aprovada |
| [SPEC-012](SPEC-012-revisao-no-celular-pwa.md) | PWA instalável e revisão offline com sincronização idempotente (depende do módulo 3); ADR-018 | aprovada |
