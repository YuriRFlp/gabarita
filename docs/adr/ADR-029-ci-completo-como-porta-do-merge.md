# ADR-029 — CI completo, com Supabase local no runner, como porta do merge

**Status:** aceito em 2026-12-30 · **Data:** 2026-12-30 · **Origem:** [SPEC-024](../specs/SPEC-024-ci-completo.md) · **Revê:** decisão D-5 da [SPEC-001](../specs/SPEC-001-fundacao-da-aplicacao.md), que fica como registro histórico

## Contexto
A `main` só recebe merge por PR com o check `verify` verde (ADR-008), e cada merge vai para a produção pela Vercel. Pela D-5 da SPEC-001, o `verify` cobre só o que não precisa de Docker. pgTAP, integração e E2E dependem de alguém rodá-los na máquina do dono, e nada no GitHub prova que rodaram. Isso impede um fluxo de desenvolvimento autônomo.

O ADR-006 (ferramentas) e o ADR-008 (migração e backup pela máquina do dono, nenhum segredo de banco no GitHub Actions) continuam valendo sem mudança.

## Decisão
1. **Todas as suítes automatizadas rodam no GitHub Actions** em cada PR e em cada commit da `main`: estáticas, unitárias, build, pgTAP, integração e E2E.
2. **O banco do CI é sempre um Supabase local descartável**, criado no runner. O CI não conhece URL, chave nem senha de produção e não usa segredo do repositório.
3. **`verify` é o único check obrigatório e o nome é um contrato.** Ele agrega os demais jobs e só passa se todos terminarem com sucesso; job que falhou, foi cancelado ou foi pulado reprova. Suíte nova entra como dependência dele, sem mexer no ruleset.
4. **Teste não é repetido automaticamente** (`retries: 0`). Instabilidade é defeito a registrar e corrigir.

## Alternativas consideradas
- **Manter as suítes de banco locais (D-5):** o PR termina em cerca de 2 minutos, mas a garantia depende de disciplina e da máquina do dono.
- **Exigir cada job no ruleset:** mostra a suíte que falta na própria regra, mas renomear ou dividir um job deixa os PRs esperando um check que não existe mais, e cada mudança pede edição do ruleset pelo dono.
- **Projeto Supabase remoto só para o CI:** dispensa o Docker no runner, mas exige segredo num repositório público, ocupa um dos 2 projetos gratuitos e faz execuções simultâneas dividirem o mesmo banco.
- **Runner próprio na máquina do dono:** contraria o objetivo, e em repositório público permitiria a um PR executar código nela.
- **Repetir automaticamente o teste que falha:** deixa o CI verde mais vezes, mas esconde corrida e dependência de ordem.

## Consequências
- O PR passa a esperar mais que os 2 minutos atuais (alvo na SPEC-024).
- O merge passa a depender também do registro de imagens do Supabase e do download do navegador do Playwright. Se um deles cair, o merge espera.
- O check não protege contra um PR que altere o próprio workflow. Essa mudança continua exigindo atenção na revisão e confirmação do dono no Claude Code (`.claude/settings.json`).
- O pgTAP contra o remoto (`db:test:remote`) e o `check:prod` continuam manuais.
- Se o repositório ficar privado, os minutos do GitHub Actions deixam de ser gratuitos sem limite (a confirmar) e esta decisão precisa ser reavaliada.
